<script lang="ts">
    import Modal from '../components/Modal.svelte';
    import { fly, fade } from 'svelte/transition';
    import { glideOut, reduced, roll } from '../motion';
    import { sortFilesNaturally, yieldToUI, naturalCompare, findOpaqueBounds } from '../importutils';
    import { readZip, matchAtlas, ZipImportError } from '../zipimport';
    import { badFilenameChars, deferTask, getImageDimensions, hashImage, isPngFile, openFileDialog, removeNumericSuffix, saveFile, toSafeFilename, uidgen } from '../utils'
    import AnimationView from './AnimationView.svelte';
    import XmlTableView from './XMLTableView.svelte';
    import { SpriteFrameData } from '../spriteframedata';
    import { spriteframes, spritesheet_map } from '../stores';
    import { arrayBufferToBase64, base64DecToArr } from '../b64utils';
    import type { Wasm_T } from '../global';
    import SettingsModal from './SettingsModal.svelte';
    import Icon from './Icon.svelte';
    import { wsApi } from '../workspace/workspace';
    import { recordHistory, beginPending, endPending, undo, redo } from '../history';
    import { onMount } from 'svelte';
    import { get } from 'svelte/store';
    import { clearProject, makeProjectFile, openProjectFile, restoreAutosave, scheduleSave } from '../project/project';
    import { carryPose, poses, poseState, refOf } from '../poses/model';
    import { buildCharacter } from '../poses/charexport';
    import type { GrowingPacker } from '../../../rust-img-lib/Cargo.toml';

    export let wasm: Wasm_T;
    export let charname: string;

    export let rangeSelectionMode = false;

    let imgSettings = {
        padding: 2,
        prefixType: 'no-prefix',
        usePrefixOnXMLFrames: false,
        customPrefix: '',
        uniqueFramesOnly: false,
        clipToBoundingBox: true, // derived from autoTrim below (kept because the generate code reads it)
        sequenceFullCanvas: false, // PNG sequence: false = real trimmed images (+ offsets.csv), true = original-size canvas
        autoTrim: 'import',      // 'import' = trim right after import, 'generate' = trim when generating, 'off'
        xmlAnimPrefixTrimChars: -1,
        importOrder: 'natural', // 'natural' = natural numeric sort of file names, 'browser' = order given by the file picker
    };

    // ---------- importing images (PNG picker + ZIP) ----------
    const IMPORT_BATCH = 8;      // images read per slice of work before the UI gets a turn
    const MAX_PNG_PER_PICK = 1000;
    let importing = false;       // only the "Add ..." buttons are disabled while this is true

    function fileKey(f: File)
    {
        return `${f.name}|${f.size}|${f.lastModified}`;
    }

    function summarize(skipped: string[])
    {
        if(skipped.length === 0) return '';
        console.warn('[import] skipped:', skipped);
        const shown = skipped.slice(0, 3).join('; ');
        return ` Skipped ${skipped.length}: ${shown}${skipped.length > 3 ? '; ...' : ''}.`;
    }

    /**
     * Adds PNG files as frames, in the order given, appended after the existing frames.
     * Existing frames are never re-sorted or moved. Files are read in small batches so the
     * page keeps responding (important on iOS/Android with many images).
     */
    // toast / status message: soft slide-in, quick fade-out (no motion when reduced motion is on)
    const toastIn = (node: Element) => fly(node, { y: 14, duration: reduced() ? 0 : 260, easing: glideOut });
    const toastOut = (node: Element) => fade(node, { duration: reduced() ? 0 : 120 });

    let trimmedCount = 0;
    $: imgSettings.clipToBoundingBox = imgSettings.autoTrim !== 'off';

    async function addPngFiles(files: File[], skipped: string[], skipDuplicates = true): Promise<number>
    {
        if(files.length > 0) recordHistory('Add images');
        const existing = new Set($spriteframes.filter((f) => f.type === 'single_frame').map((f) => fileKey(f.imgfileref)));
        let added = 0;
        trimmedCount = 0;
        const trimOnImport = imgSettings.autoTrim === 'import';
        for(let i = 0; i < files.length; i += IMPORT_BATCH)
        {
            const addedPngs = [];
            for(const f of files.slice(i, i + IMPORT_BATCH))
            {
                // the same file picked again (name + size + modified time) is skipped, not duplicated
                if(skipDuplicates && f.lastModified > 0 && existing.has(fileKey(f)))
                {
                    skipped.push(`${f.name} (already added)`);
                    continue;
                }
                if(!(await isPngFile(f)))
                {
                    skipped.push(`${f.name} (not a PNG)`);
                    continue;
                }
                let dims: number[];
                try {
                    dims = await getImageDimensions(f);
                } catch (err) {
                    skipped.push(`${f.name} (not a readable PNG)`);
                    continue;
                }
                const [ imgWidth, imgHeight ] = dims;
                const newFrame = new SpriteFrameData(f.name + '::' + uidgen.getNewId(), 'single_frame', f, null, null);
                newFrame.rect.width = imgWidth;
                newFrame.rect.height = imgHeight;
                newFrame.transform.newWidth = imgWidth;
                newFrame.transform.newHeight = imgHeight;
                newFrame.frameRect.frameWidth = imgWidth;
                newFrame.frameRect.frameHeight = imgHeight;
                // same rule as frames from an existing spritesheet: "idle0003.png" -> animation "idle",
                // so numbered PNGs form ONE animation (preview and XML names match what the user expects)
                const baseName = f.name.replace(/\.png$/i, '');
                newFrame.animationPrefix = removeNumericSuffix(baseName, imgSettings.xmlAnimPrefixTrimChars) || baseName;

                // Auto-Trim on import: only the visible box is recorded (the file is never modified).
                //   rect            = trimmed area inside the original image
                //   frameX/frameY   = -left/-top  (offset that puts the trimmed area back in place)
                //   frameWidth/Height = ORIGINAL size, so every frame keeps its own anchor
                if(trimOnImport)
                {
                    const b = await findOpaqueBounds(f, imgWidth, imgHeight);
                    if(b !== null && b !== 'skip')
                    {
                        const tw = b.right - b.left;
                        const th = b.bottom - b.top;
                        newFrame.trim = { left: b.left, top: b.top, origWidth: imgWidth, origHeight: imgHeight };
                        newFrame.rect = { x: b.left, y: b.top, width: tw, height: th };
                        newFrame.transform.newWidth = tw;
                        newFrame.transform.newHeight = th;
                        newFrame.frameRect.frameX = -b.left;
                        newFrame.frameRect.frameY = -b.top;
                        if(tw !== imgWidth || th !== imgHeight) trimmedCount++;
                    }
                }

                if(f.lastModified > 0) existing.add(fileKey(f));
                addedPngs.push(newFrame);
            }
            if(addedPngs.length > 0)
            {
                spriteframes.update((prev) => [...prev, ...addedPngs]);
                added += addedPngs.length;
            }
            setStatus('info', `${trimOnImport ? 'Reading and trimming' : 'Reading'} images... ${Math.min(i + IMPORT_BATCH, files.length)} / ${files.length}`);
            await yieldToUI();
        }
        return added;
    }

    async function onPNGAdd(e: Event)
    {
        const target = e.target as HTMLInputElement;
        // snapshot the FileList right away (the picker input is discarded after the change event)
        let picked = Array.from(target.files || []);
        if(picked.length === 0) return;
        // a ZIP chosen here is imported like one chosen with "Add ZIP"
        if(picked.length === 1 && /\.zip$/i.test(picked[0].name)) return onZipAdd(e);
        if(importing)
        {
            setStatus('error', 'An import is already running - please wait for it to finish.');
            return;
        }
        importing = true;
        try {
            const skipped: string[] = [];
            if(picked.length > MAX_PNG_PER_PICK)
            {
                skipped.push(`${picked.length - MAX_PNG_PER_PICK} files over the limit of ${MAX_PNG_PER_PICK}`);
                picked = picked.slice(0, MAX_PNG_PER_PICK);
            }
            // default: natural numeric order (frame2 before frame10), identical on every device.
            // 'browser' keeps the order handed over by the picker (not guaranteed by browsers).
            const ordered = (imgSettings.importOrder === 'browser') ? picked : sortFilesNaturally(picked);
            const n = await addPngFiles(ordered, skipped);
            setStatus(n > 0 ? 'info' : 'error', (n > 0 ? `Added ${n} image${n === 1 ? '' : 's'} at the end of the list${trimmedCount > 0 ? ` (${trimmedCount} auto-trimmed)` : ''}.` : 'No images were added.') + summarize(skipped));
        } catch (err) {
            console.error(err);
            setStatus('error', 'Could not import the images: ' + err);
        } finally {
            importing = false;
        }
    }

    async function onZipAdd(e: Event)
    {
        const zipFile = (e.target as HTMLInputElement).files?.[0];
        if(!zipFile) return;
        if(importing)
        {
            setStatus('error', 'An import is already running - please wait for it to finish.');
            return;
        }
        importing = true;
        try {
            // a saved project is a ZIP too: open it as a project instead of importing its images as new frames
            if(await tryOpenProject(zipFile)) return;
            const res = await readZip(zipFile, (m) => setStatus('info', m));
            const notes = [ ...res.warnings ];
            const skipped = [ ...res.skipped ];

            // XML files are optional: use one only when it describes an image that is in the ZIP
            const usedImages = new Set<any>();
            let atlasFrames = 0;
            for(const x of res.xmls)
            {
                const sheet = matchAtlas(x, res.images);
                if(sheet === null || usedImages.has(sheet))
                {
                    notes.push(`${x.path}: XML ignored (no matching spritesheet PNG in the ZIP).`);
                    continue;
                }
                const before = $spriteframes.length;
                const failed = await addSpritesheetAndXML(null, sheet.file, new File([x.text], x.name, { type: 'text/xml' }));
                if(failed)
                {
                    notes.push(`${x.path}: XML could not be used.`);
                    continue;
                }
                usedImages.add(sheet);
                atlasFrames += $spriteframes.length - before;
            }

            // every other PNG becomes a frame, in path order (folders first, numbers numeric)
            const singles = res.images.filter((im) => !usedImages.has(im)).map((im) => im.file);
            // ZIP entries are identified by their path, not by name/size, so no duplicate check here
            const n = await addPngFiles(singles, skipped, false);
            const parts = [];
            if(n > 0) parts.push(`${n} image${n === 1 ? '' : 's'}${trimmedCount > 0 ? ` (${trimmedCount} auto-trimmed)` : ''}`);
            if(atlasFrames > 0) parts.push(`${atlasFrames} frame${atlasFrames === 1 ? '' : 's'} from the XML spritesheet`);
            setStatus(parts.length > 0 ? 'info' : 'error',
                (parts.length > 0 ? `Imported ${parts.join(' + ')} from ${zipFile.name}.` : 'Nothing was imported from the ZIP.') + ' ' + notes.join(' ') + summarize(skipped));
        } catch (err) {
            if(err instanceof ZipImportError)
            {
                console.warn('[zip import]', err.message);
                setStatus('error', err.message);
            }
            else
            {
                console.error(err);
                setStatus('error', 'Could not import the ZIP: ' + err);
            }
        } finally {
            importing = false;
        }
    }

    // ---------- manual frame order (the list is never re-sorted automatically) ----------
    function moveSelection(mode: 'start' | 'left' | 'right' | 'end')
    {
        const arr = [ ...$spriteframes ];
        if(!arr.some((f) => f.selected)) return;
        recordHistory('Move frames');
        if(mode === 'start' || mode === 'end')
        {
            const sel = arr.filter((f) => f.selected);
            const rest = arr.filter((f) => !f.selected);
            spriteframes.set(mode === 'start' ? [ ...sel, ...rest ] : [ ...rest, ...sel ]);
            return;
        }
        if(mode === 'left')
        {
            for(let i = 1; i < arr.length; i++)
            {
                if(arr[i].selected && !arr[i - 1].selected) [ arr[i - 1], arr[i] ] = [ arr[i], arr[i - 1] ];
            }
        }
        else
        {
            for(let i = arr.length - 2; i >= 0; i--)
            {
                if(arr[i].selected && !arr[i + 1].selected) [ arr[i + 1], arr[i] ] = [ arr[i], arr[i + 1] ];
            }
        }
        spriteframes.set(arr);
    }

    // explicit, user-triggered only: natural numeric sort of all frames by file / animation name
    function sortAllByName()
    {
        recordHistory('Sort by name');
        const nameOf = (f: SpriteFrameData) => (f.type === 'single_frame') ? f.imgfileref.name : f.animationPrefix;
        spriteframes.set([ ...$spriteframes ].sort((a, b) => naturalCompare(nameOf(a), nameOf(b))));
    }

    async function addSpritesheetAndXML(e: Event, curSpritesheet: File, curXML: File)
    {
        if(curSpritesheet == null)
        {
            spritesheetModalError = 'Please select a spritesheet (.png)';
            return true;
        }
        if(curXML == null)
        {
            spritesheetModalError = 'Please select an XML file (.xml)';
            return true;
        }

        let spshArrayBuf = await curSpritesheet.arrayBuffer();
        const imgHash = await hashImage(new Uint8Array(spshArrayBuf))
        const spshData = arrayBufferToBase64(spshArrayBuf);
        spritesheet_map.update((prev) => {
            if(!prev.has(imgHash))
            {
                prev.set(imgHash, [spshData, 0]);
            }
            return prev;
        });

        const xmlstr = await curXML.text();
        const xmlparser = new DOMParser();
        const xmldoc = xmlparser.parseFromString(xmlstr, "text/xml");
        const subtextures = xmldoc.getElementsByTagName("SubTexture");
        const addedTextures = [];
        for(let tex of subtextures)
        {
            const texname = tex.getAttribute('name');

            const newFrame = new SpriteFrameData(curSpritesheet.name + '::' + uidgen.getNewId(), 'spritesheet_frame', curSpritesheet, curXML, imgHash);
            newFrame.animationPrefix = removeNumericSuffix(texname, imgSettings.xmlAnimPrefixTrimChars);
            newFrame.rect = {
                x: parseInt(tex.getAttribute('x')),
                y: parseInt(tex.getAttribute('y')),
                width: parseInt(tex.getAttribute('width')),
                height: parseInt(tex.getAttribute('height')),
            };
            newFrame.frameRect = {
                frameX: parseInt(tex.getAttribute('frameX')) || 0,
                frameY: parseInt(tex.getAttribute('frameY')) || 0,
                frameWidth: parseInt(tex.getAttribute('frameWidth')) || newFrame.rect.width,
                frameHeight: parseInt(tex.getAttribute('frameHeight')) || newFrame.rect.height
            };
            newFrame.transform.newWidth = newFrame.rect.width;
            newFrame.transform.newHeight = newFrame.rect.height;

            addedTextures.push(newFrame);
        }

        recordHistory('Add spritesheet');
        spriteframes.update((prev) => [...prev, ...addedTextures]);
        spritesheet_map.update((prev) => {
            const [data, count] = prev.get(imgHash);
            prev.set(imgHash, [data, count + subtextures.length]);
            return prev;
        });

        curSpritesheet = null;
        curXML = null;
        spritesheetModalError = '';
        return false;
    }

    function setAnimationPrefix(prefix: string)
    {
        // for each selected, change it's animation prefix
        if(!$spriteframes.some((f) => f.selected)) return;
        recordHistory('Set animation prefix');
        // a whole animation that only gets a new name keeps its Pose Studio position
        const olds = new Set($spriteframes.filter((f) => f.selected).map((f) => f.animationPrefix));
        if(olds.size === 1)
        {
            const old = Array.from(olds)[0];
            if($spriteframes.every((f) => f.selected || f.animationPrefix !== old)) carryPose(old, prefix);
        }
        for(let i = 0; i < $spriteframes.length; i++)
        {
            let spr = $spriteframes[i];
            if(spr.selected)
            {
                spr.animationPrefix = prefix;
                spr.selected = false;
            }
        }
        spriteframes.set($spriteframes);
    }

    $: {
        if(selectAllCheckbox != null)
        {
            selectAllCheckbox.checked = ($spriteframes.length > 0 && $spriteframes.every((sprf) => sprf.selected)) || false;
        }
    }

    $: frameCount = $spriteframes.length;
    $: selectedCount = $spriteframes.filter((sprf) => sprf.selected).length;

    // status line shown above the bottom bar (errors / info); replaces blocking alert() popups
    let statusKind: 'error' | 'info' | '' = '';
    let statusMsg = '';
    let busy = false;
    function setStatus(kind: 'error' | 'info' | '', msg: string)
    {
        statusKind = kind;
        statusMsg = msg;
        // confirmations clear themselves; errors stay until dismissed
        if(statusTimer) clearTimeout(statusTimer);
        statusTimer = kind === 'info' ? setTimeout(() => { if(statusKind === 'info') { statusKind = ''; statusMsg = ''; } }, 5000) : null;
    }
    let statusTimer: ReturnType<typeof setTimeout> | null = null;

    let spritesheetXMLModalShown = false;
    let animationPrefixModalShown = false;
    let settingsModalShown = false;
    let animationViewShown = false;
    let xmlViewShown = false;

    let curSpritesheet = null;
    let curXML = null;
    let spritesheetModalError = '';
    
    let animPrefixInput = null;
    let selectAllCheckbox = null;

    async function onSpritesheetAdd(e)
    {
        const f = e.target.files[0];
        if(!f) return;
        if(!(await isPngFile(f)))
        {
            spritesheetModalError = `"${f.name}" is not a PNG. Choose the spritesheet picture (.png).`;
            return;
        }
        curSpritesheet = f;
        spritesheetModalError = '';
    }

    function onXMLAdd(e)
    {
        curXML = e.target.files[0];
        spritesheetModalError = '';
    }

    function onSelectAll(value: boolean)
    {
        spriteframes.update((prev) => prev.map((sprf) => { sprf.selected = value; return sprf }));
    }

    function deleteSelection()
    {
        if(!$spriteframes.some((f) => f.selected)) return;
        recordHistory('Delete frames');
        // backward iteration cuz indices get messed up if we don't do that
        for (let i = $spriteframes.length - 1; i >= 0; i--)
        {
            const elem = $spriteframes[i];

            if(elem.selected)
            {
                $spriteframes.splice(i, 1);
                if(elem.type === 'spritesheet_frame')
                {
                    const hash = elem.spritesheetId;
                    const [spshdata, count] = $spritesheet_map.get(hash);
                    const newCount = count - 1;
                    if(newCount > 0)
                    {
                        spritesheet_map.update((prev) => {
                            prev.set(hash, [spshdata, newCount])
                            return prev;
                        });
                    }
                    else
                    {
                        spritesheet_map.update((prev) => {
                            prev.delete(hash);
                            return prev;
                        });
                    }
                }
            }
        }
        spriteframes.set($spriteframes);
    }

    // a spritesheet frame shares its sheet image with the other frames of that sheet: keep the usage count right
    function addSheetUse(f: SpriteFrameData, sheetData: string | null = null)
    {
        if(f.type !== 'spritesheet_frame' || !f.spritesheetId) return;
        spritesheet_map.update((prev) => {
            const cur = prev.get(f.spritesheetId);
            if(cur) prev.set(f.spritesheetId, [ cur[0], cur[1] + 1 ]);
            else if(sheetData !== null) prev.set(f.spritesheetId, [ sheetData, 1 ]);   // sheet was deleted meanwhile
            return prev;
        });
    }

    function cloneSelection()
    {
        if(!$spriteframes.some((f) => f.selected)) return;
        recordHistory('Clone frames');
        for (let i = 0; i < $spriteframes.length; i++)
        {
            const elem = $spriteframes[i];

            if(elem.selected)
            {
                const elemClone = elem.clone();
                elemClone.selected = false;
                elemClone.sprId += '-copy' + uidgen.getNewId();
                addSheetUse(elemClone);
                spriteframes.update((prev) => [...prev, elemClone]);
                elem.selected = false;
            }
        }
    }

    // ---- Copy & Paste (in-app clipboard: frame data + the sheet images they need) ----
    let clipboard: { frames: SpriteFrameData[]; sheets: Map<string, string> } = { frames: [], sheets: new Map() };
    let clipboardCount = 0;
    const plural = (n: number) => n + ' frame' + (n === 1 ? '' : 's');
    function copySelection()
    {
        const sel = $spriteframes.filter((f) => f.selected);
        if(!sel.length) { setStatus('info', 'Select frames to copy first.'); return; }
        const sheets = new Map<string, string>();
        for(const f of sel) if(f.type === 'spritesheet_frame' && f.spritesheetId && $spritesheet_map.has(f.spritesheetId)) sheets.set(f.spritesheetId, $spritesheet_map.get(f.spritesheetId)[0]);
        clipboard = { frames: sel.map((f) => { const c = f.clone(); c.selected = false; return c; }), sheets };
        clipboardCount = clipboard.frames.length;
        setStatus('info', `Copied ${plural(clipboardCount)}. Paste puts them after the selected frames.`);
    }
    function pasteClipboard()
    {
        if(!clipboard.frames.length) { setStatus('info', 'Nothing copied yet.'); return; }
        recordHistory('Paste frames');
        let lastSel = -1;
        $spriteframes.forEach((f, i) => { if(f.selected) lastSel = i; });
        const at = lastSel >= 0 ? lastSel + 1 : $spriteframes.length;
        const items = clipboard.frames.map((f) => {
            const c = f.clone();
            c.sprId = f.sprId.replace(/-copy\d+$/, '') + '-copy' + uidgen.getNewId();
            c.selected = true;
            addSheetUse(c, f.spritesheetId ? clipboard.sheets.get(f.spritesheetId) ?? null : null);
            return c;
        });
        spriteframes.update((prev) => {
            prev.forEach((f) => { f.selected = false; });
            prev.splice(at, 0, ...items);
            return prev;
        });
        setStatus('info', `Pasted ${plural(items.length)} ${lastSel >= 0 ? 'after frame ' + (lastSel + 1) : 'at the end'}.`);
    }

    let exportName = '';   // character name made safe for file names
    let exportNote = '';
    let genPercent = 0;
    let progTxt = 'Adding images: 0%';
    let progDlg: HTMLDialogElement = null;
    async function addImagesToPacker(postAdd: (gp: GrowingPacker) => void)
    {
        console.log(imgSettings);
        if(busy)
        {
            // a generation is already running - ignore repeated clicks
            return;
        }

        // the character name is also the file name: characters a file system rejects (? * : / ...) are dropped
        // instead of refusing the export (the typed name is still used as the frame prefix)
        const safeName = toSafeFilename(charname);
        if(!safeName)
        {
            setStatus('error', (charname ?? '').trim() === ''
                ? 'Please type a character name first - it is used as the file name.'
                : 'This name cannot be used as a file name. Try letters or numbers.');
            return;
        }
        exportName = safeName;
        const dropped = badFilenameChars(charname);
        const nameNote = dropped.length ? ` ("${dropped.join(' ')}" removed from the file name)` : '';
        exportNote = nameNote;

        if($spriteframes.length <= 0)
        {
            setStatus('error', 'Please add some images/spritesheets!');
            return;
        }
        setStatus('', '');
        busy = true;
        progTxt = 'Adding images: 0%';
        genPercent = 0;
        progDlg.showModal();
        const { GrowingPacker } = wasm;
        const growingpacker = GrowingPacker.new(exportName, imgSettings.padding);

        const n_steps = Array.from($spritesheet_map.entries()).length + $spriteframes.length;
        let curStepNumber = 0;
        
        deferTask(()=>{
            for(const items of $spritesheet_map)
            {
                const key = items[0];
                const data = items[1][0];
                console.log("adding " + key + " to store!");
                growingpacker.add_image_to_store(key, base64DecToArr(data, null));
                curStepNumber++;
                genPercent = curStepNumber/n_steps;
                progTxt = `Adding images: ${Math.round(genPercent * 100)}%`;
            }
        });
        deferTask(async ()=>{
            let perFramePrefix = '';
            switch (imgSettings.prefixType) {
                case 'character-name':
                    perFramePrefix = charname + ' ';
                    break;
                case 'custom-prefix':
                    perFramePrefix = imgSettings.customPrefix + ' ';
                    break;
                default:
                    break;
            }
            for(const sprdat of $spriteframes)
            {
                switch (sprdat.type) {
                    case 'single_frame':
                        console.log("Reading single frame" + sprdat.sprId);
                        const abuf = await sprdat.imgfileref.arrayBuffer();
                        if(sprdat.trim !== null)
                        {
                            // already trimmed at import: hand over the crop rectangle, the packer must not trim again
                            growingpacker.add_single_frame_cropped(
                                new Uint8Array(abuf),
                                perFramePrefix + sprdat.animationPrefix,
                                sprdat.rect.x,
                                sprdat.rect.y,
                                sprdat.rect.width,
                                sprdat.rect.height,
                                sprdat.transform.newWidth,
                                sprdat.transform.newHeight,
                                sprdat.transform.flipX,
                                sprdat.transform.flipY,
                                BigInt(sprdat.frameRect.frameX),
                                BigInt(sprdat.frameRect.frameY),
                                BigInt(sprdat.frameRect.frameWidth),
                                BigInt(sprdat.frameRect.frameHeight),
                                imgSettings.clipToBoundingBox
                            );
                            break;
                        }
                        growingpacker.add_single_frame(
                            // sprdat.sprId,
                            new Uint8Array(abuf),
                            perFramePrefix + sprdat.animationPrefix,
                            sprdat.transform.newWidth,
                            sprdat.transform.newHeight,
                            sprdat.transform.flipX,
                            sprdat.transform.flipY,
                            BigInt(sprdat.frameRect.frameX),
                            BigInt(sprdat.frameRect.frameY),
                            BigInt(sprdat.frameRect.frameWidth),
                            BigInt(sprdat.frameRect.frameHeight),
                            imgSettings.clipToBoundingBox
                        );
                        break;
                    case 'spritesheet_frame':
                        console.log("Putting spritesheet frame" + sprdat.sprId);
                        deferTask(()=>{
                            growingpacker.add_spritesheet_frame(
                                // sprdat.sprId,
                                sprdat.spritesheetId,
                                ((imgSettings.usePrefixOnXMLFrames) ? perFramePrefix : '') + sprdat.animationPrefix,
                                sprdat.rect.x,
                                sprdat.rect.y,
                                sprdat.rect.width,
                                sprdat.rect.height,
                                sprdat.transform.newWidth,
                                sprdat.transform.newHeight,
                                sprdat.transform.flipX,
                                sprdat.transform.flipY,
                                BigInt(sprdat.frameRect.frameX),
                                BigInt(sprdat.frameRect.frameY),
                                BigInt(sprdat.frameRect.frameWidth),
                                BigInt(sprdat.frameRect.frameHeight),
                                imgSettings.clipToBoundingBox
                            )
                        });
                        break;
                    default:
                        break;
                }
                curStepNumber++;
                genPercent = curStepNumber/n_steps;
                progTxt = `Adding images: ${Math.round(genPercent * 100)}%`;
            }

            postAdd(growingpacker);
        });
    }

    async function generateSpritesheetXML(growingpacker: GrowingPacker)
    {
        deferTask(()=>{
            progTxt = 'Generating spritesheet and XML....';
            deferTask(()=>{
                try {
                    const finalImage = growingpacker.make_packed_image();
                    saveFile(finalImage, exportName + '.zip');
                    setStatus('info', 'Done - ' + exportName + '.zip was downloaded.' + exportNote);
                } catch (err) {
                    console.error(err);
                    setStatus('error', 'Could not generate the spritesheet: ' + err);
                } finally {
                    progDlg.close();
                    busy = false;
                }
            });
        });
    }

    async function generateImageSequence(growingpacker: GrowingPacker)
    {
        deferTask(()=>{
            progTxt = 'Zipping individual frames....';
            deferTask(()=>{
                try {
                    const finalImage = growingpacker.make_img_sequence(imgSettings.uniqueFramesOnly, imgSettings.sequenceFullCanvas);
                    saveFile(finalImage, exportName + '.zip');
                    setStatus('info', 'Done - ' + exportName + '.zip was downloaded.' + exportNote);
                } catch (err) {
                    console.error(err);
                    setStatus('error', 'Could not generate the PNG sequence: ' + err);
                } finally {
                    progDlg.close();
                    busy = false;
                }
            });
        });
    }


    function doUndo() { const l = undo(); if(l) setStatus('info', `Undid: ${l}`); }
    function doRedo() { const l = redo(); if(l) setStatus('info', `Redid: ${l}`); }

    // edits made in the XML Inspector are one undo step (kept only if something really changed)
    let xmlWasOpen = false;
    $: {
        if(xmlViewShown && !xmlWasOpen) beginPending('Edit in XML Inspector');
        if(!xmlViewShown && xmlWasOpen) endPending();
        xmlWasOpen = xmlViewShown;
    }


    // ---------- project: autosave, project file, new ----------
    let restored = false;
    onMount(async () => {
        const r = await restoreAutosave();
        if(r)
        {
            // frames added while the saved project was still loading win (nothing is replaced behind the user's back)
            if(r.name && !charname) charname = r.name;
            applySettings(r.settings);
            if(r.frames > 0) setStatus('info', `Welcome back! Your last project is open again (${plural(r.frames)}).` + (r.lost ? ` ${r.lost} could not be read.` : ''));
        }
        restored = true;
    });
    function applySettings(o: any)
    {
        if(!o || typeof o !== 'object') return;
        const next = { ...imgSettings };
        for(const k of Object.keys(next)) if(typeof o[k] === typeof next[k]) next[k] = o[k];
        imgSettings = next;
    }
    // every change is written to this device shortly after it happened
    $: if(restored) { $spriteframes; $poseState; scheduleSave(charname, { ...imgSettings }); }

    function newProject()
    {
        if($spriteframes.length === 0 && !charname) { setStatus('info', 'This is already an empty project.'); return; }
        recordHistory('New project');
        clearProject();
        charname = '';
        setStatus('info', 'New project started. Undo brings the frames back.');
    }
    async function saveProject()
    {
        if($spriteframes.length === 0) { setStatus('error', 'There is nothing to save yet.'); return; }
        try {
            setStatus('info', 'Saving the project file...');
            const { bytes, fileName } = await makeProjectFile(charname, { ...imgSettings }, toSafeFilename(charname));
            saveFile(bytes, fileName);
            setStatus('info', `${fileName} was downloaded. "Open project" brings everything back on any device.`);
        } catch (err) { console.error(err); setStatus('error', 'Could not save the project file: ' + err); }
    }
    async function tryOpenProject(f: File): Promise<boolean>
    {
        const r = await openProjectFile(f, () => { if($spriteframes.length) recordHistory('Open project'); });
        if(!r) return false;
        charname = r.name;
        applySettings(r.settings);
        setStatus(r.lost ? 'error' : 'info', `Opened ${f.name} (${plural(r.frames)}).` + (r.lost ? ` ${r.lost} could not be read.` : ''));
        return true;
    }
    async function onProjectPicked(e: Event)
    {
        const f = (e.target as HTMLInputElement).files?.[0];
        if(!f || importing) return;
        importing = true;
        try { if(!(await tryOpenProject(f))) setStatus('error', 'This is not a Hat Packer project file. Use "Add ZIP" for a ZIP of images.'); }
        catch (err) { console.error(err); setStatus('error', err instanceof Error ? err.message : String(err)); }
        finally { importing = false; }
    }

    // ---------- character export (Pose Studio) ----------
    async function exportCharacter()
    {
        if(busy) return null;
        const list = get(poses), st = get(poseState), ref = refOf(list, st);
        if(!ref) { setStatus('error', 'Please add some images/spritesheets!'); return null; }
        if(!(charname ?? '').trim()) { setStatus('error', 'Please type a character name first - it is used as the file name.'); return null; }
        busy = true;
        genPercent = 0; progTxt = 'Preparing...';
        setStatus('', '');
        progDlg.showModal();
        try {
            const res = await buildCharacter(wasm, list, ref, $spritesheet_map, { ...st.char, title: charname, padding: imgSettings.padding }, $spriteframes, (p, t) => { genPercent = p; progTxt = t; });
            saveFile(res.zip, res.fileName);
            setStatus('info', `Done - ${res.fileName} was downloaded.`);
            return res;
        } catch (err) {
            console.error(err);
            setStatus('error', 'Could not export the character: ' + (err instanceof Error ? err.message : err));
            return null;
        } finally {
            progDlg.close();
            busy = false;
        }
    }

    // publish the workspace API: the device layouts call these, the logic stays here
    const ZIP_ACCEPT = '.zip,application/zip,application/x-zip-compressed';
    $: wsApi.set({
        frameCount, selectedCount, busy, importing,
        addPNGs: () => openFileDialog(onPNGAdd, 'image/png', true),
        addZip: () => openFileDialog(onZipAdd, ZIP_ACCEPT, false),
        addSpritesheet: () => { spritesheetXMLModalShown = true; },
        selectAll: onSelectAll,
        selectRange: activateSelectRange,
        openPrefix: () => { animationPrefixModalShown = true; },
        cloneSelection, deleteSelection,
        clipboardCount, copySelection, paste: pasteClipboard,
        notify: (msg: string) => setStatus('info', msg),
        move: moveSelection,
        sortByName: sortAllByName,
        openXML: () => { xmlViewShown = true; },
        openAnimation: () => { animationViewShown = true; },
        openSettings: () => { settingsModalShown = true; },
        exportXML: () => { addImagesToPacker(generateSpritesheetXML).then(() => {}); },
        exportSequence: () => { addImagesToPacker(generateImageSequence).then(() => {}); },
        newProject, saveProject, exportCharacter,
        openProject: () => openFileDialog(onProjectPicked, ZIP_ACCEPT, false),
        undo: doUndo, redo: doRedo,
    });

    function activateSelectRange()
    {
        rangeSelectionMode = true;
    }
</script>

<dialog bind:this={progDlg} id="progress-dialog">
	<div class="progress-box">
        <label for="gen-progress">
            {progTxt}
        </label>
        <progress id="gen-progress" value={Math.round(genPercent * 100)} max="100">
        </progress>
	</div>
</dialog>

<Modal bind:showModal={spritesheetXMLModalShown}>
    <p slot="header">Add Spritesheet + XML</p>
    <div class="file-pick">
        <button on:click={()=>{ openFileDialog(onSpritesheetAdd, 'image/png', false) }}><Icon name="sheet" /> Spritesheet (.png)</button>
        <span class="file-name">{(curSpritesheet !== null) ? curSpritesheet.name : 'No file selected'}</span>
    </div>
    <div class="file-pick">
        <button on:click={()=>{ openFileDialog(onXMLAdd, '.xml,text/xml,application/xml', false) }}><Icon name="code" /> XML File (.xml)</button>
        <span class="file-name">{(curXML !== null) ? curXML.name : 'No file selected'}</span>
    </div>
    {#if spritesheetModalError}
        <p class="modal-error" role="alert">{spritesheetModalError}</p>
    {/if}
    <button slot="accept-btn" on:click={async (e)=>{
        let keepModal = await addSpritesheetAndXML(e, curSpritesheet, curXML);
        if(!keepModal)
            spritesheetXMLModalShown=false;
    }}>Add Spritesheet and XML</button>
</Modal>

<Modal bind:showModal={animationPrefixModalShown}>
    <p slot="header">Set animation prefix</p>
    <label class="field" for="anim-prefix-input">
        <span>Animation prefix for {selectedCount} selected frame{selectedCount === 1 ? '' : 's'}</span>
        <input bind:this={animPrefixInput} type="text" name="anim-prefix" id="anim-prefix-input" value="name"/>
    </label>
    <button slot="accept-btn" on:click={()=>{ setAnimationPrefix(animPrefixInput.value); animationPrefixModalShown=false }}>Set animation prefix</button>
</Modal>

<SettingsModal bind:showView={settingsModalShown} bind:settings={imgSettings} />
<AnimationView bind:showView={animationViewShown} />
<XmlTableView bind:showView={xmlViewShown} />

{#if statusMsg}
    <div id="status-line" in:toastIn out:toastOut class="status-{statusKind}" role={statusKind === 'error' ? 'alert' : 'status'}>
        <Icon name={statusKind === 'error' ? 'alert' : 'check'} size={18} />
        <span use:roll={statusMsg}>{statusMsg}</span>
        <button type="button" class="status-close btn-flat" aria-label="Dismiss" on:click={() => setStatus('', '')}><Icon name="x" size={16} /></button>
    </div>
{/if}


<style>
    .menu-danger {
        color: var(--danger);
    }

    /* floating status toast: never takes room from the workspace; each layout sets --toast-bottom */
    #status-line {
        position: fixed;
        z-index: 40;
        left: 50%;
        bottom: calc(var(--toast-bottom, 20px) + env(safe-area-inset-bottom));
        translate: -50% 0;
        width: max-content;
        max-width: min(560px, calc(100vw - 24px));
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 6px 6px 14px;
        border-radius: var(--r-cel);
        background: var(--text);          /* ink chip on paper: stands out without a frame */
        color: var(--bg);
        box-shadow: var(--shadow-2);
        font-size: var(--fs-body);
    }

    #status-line span {
        flex: 1 1 auto;
    }

    #status-line.status-error {
        background: var(--danger);
        color: var(--bg);
    }

    .status-close {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        min-height: 36px;
        height: 36px;
        padding: 0;
        color: inherit;
    }

    dialog#progress-dialog {
        border: 0;
        border-radius: var(--r-dialog);
        background-color: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow);
        width: min(420px, calc(100vw - 32px));
        padding: 20px;
    }

    @media (prefers-reduced-motion: no-preference) {
        dialog#progress-dialog[open] { animation: hp-rise 260ms var(--glide); }
        dialog#progress-dialog[open]::backdrop { animation: hp-fade 200ms var(--ease-std); }
    }

    .progress-box {
        display: flex;
        flex-direction: column;
        gap: 12px;
    }

    .file-pick {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px 14px;
        margin-bottom: 12px;
    }

    .file-pick button {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex: none;
    }

    .file-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--text-muted);
        font-size: 0.92rem;
    }

    .modal-error {
        margin: 0;
        padding: 8px 12px;
        border-radius: var(--radius-sm);
        background: var(--danger-soft);
        color: var(--danger);
    }

    .field {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .field span {
        font-size: 0.9rem;
        color: var(--text-muted);
    }


</style>
