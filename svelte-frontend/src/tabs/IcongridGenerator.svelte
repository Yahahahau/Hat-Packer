<script lang="ts">
    import Check from '../components/Check.svelte';
    import { isPngFile, openFileDialog, saveFile, toSafeFilename } from '../utils'
    import { arrayBufferToBase64, base64EncArr } from '../b64utils';
    import { onDestroy } from 'svelte';
    import { yieldToUI } from '../importutils';
    import { PLACE, doneJob, failJob, fileCells, openJob, packJob, stepJob } from '../exportshow';
    import type { Wasm_T } from '../global';
    import Icon from '../components/Icon.svelte';
    export let wasm: Wasm_T;
    export let charname: string; // name of character

    let isLegacy = false;
    let selectedFiles: File[] = [];
    let displayImg: HTMLImageElement = null;
    let hasPreview = false; // true once an icongrid image has been put in the preview

    let controlsDiv: HTMLDivElement = null;

    // for legacy version
    let curIcongrid: File = null;

    $: {
        if(controlsDiv)
        {
            if(isLegacy)
            {
                controlsDiv.classList.add('layout-legacy');
                controlsDiv.classList.remove('layout-normal');
            }
            else
            {
                controlsDiv.classList.remove('layout-legacy');
                controlsDiv.classList.add('layout-normal');
            }
        }
    }

    function stopped(err: unknown) { console.error(err); failJob('Could not make the icongrid: ' + (err instanceof Error ? err.message : err)); }
    async function makeIcongrid()
    {
        if(!isLegacy)
        {
            const { IconPacker } = wasm;
            const iconPacker = IconPacker.new();
    
            if(selectedFiles.length > 0)
            {
                try {
                    await openJob('Making the icongrid', fileCells(selectedFiles));
                    for(let i = 0; i < selectedFiles.length; i++)
                    {
                        iconPacker.add_image(await selectedFiles[i].arrayBuffer());
                        stepJob(PLACE * (i + 1) / selectedFiles.length, `Placing icon ${i + 1} of ${selectedFiles.length}`);
                        await yieldToUI();
                    }
                    await packJob('Putting the icons side by side');
                    let finalImageBytes = iconPacker.make_packed_image();
                    displayImg.setAttribute('src', 'data:image/png;base64,' + base64EncArr(finalImageBytes))
                    hasPreview = true;

                    let iconFilename = `icon-${toSafeFilename(charname) || 'character'}.png`;
                    saveFile(finalImageBytes, iconFilename);
                    doneJob(iconFilename, finalImageBytes.length);
                } catch (err) { stopped(err); }
            }
            else
            {
                alert("No icons selected! Please select some icons");
            }
        }
        else
        {
            if(selectedFiles.length > 0)
            {
                if(curIcongrid !== null)
                {
                    try {
                        await openJob('Making the icongrid', fileCells(selectedFiles));
                        const icongridBytes = new Uint8Array(await curIcongrid.arrayBuffer());
                        const imgBytesArray = [];
                        for(let f of selectedFiles)
                        {
                            imgBytesArray.push(arrayBufferToBase64(await f.arrayBuffer()));
                        }
                        await packJob('Putting the icons in the grid');
                        const finalBytes = wasm.make_icongrid_legacy(icongridBytes, imgBytesArray);
                        displayImg.setAttribute('src', 'data:image/png;base64,' + base64EncArr(finalBytes));
                        hasPreview = true;
                        saveFile(finalBytes, 'iconGrid.png');
                        doneJob('iconGrid.png', finalBytes.length);
                    } catch (err) { stopped(err); }
                }
                else
                {
                    alert("No Icongrid selected! Please select an icongrid");
                }
            }
            else
            {
                alert("No icons selected! Please select some icons");
            }
        }
    }

    async function onIcongridAdd(e: Event)
    {
        const f = (e.target as HTMLInputElement).files[0];
        if(!f) return;
        if(!(await isPngFile(f))) { alert(`"${f.name}" is not a PNG. Choose the icongrid picture (.png).`); return; }
        curIcongrid = f;
        displayImg.setAttribute('src', 'data:image/png;base64,' + arrayBufferToBase64(await curIcongrid.arrayBuffer()));
                hasPreview = true;
    }

    function clearFiles(_:any)
    {
        selectedFiles = [];
    }

    onDestroy(()=>{
        document.removeEventListener('clearIcons', clearFiles);
    });

    document.addEventListener('clearIcons', clearFiles);


    async function onFileSelection(e:Event)
    {
        const picked = [ ...(e.target as HTMLInputElement).files ];
        const png = await Promise.all(picked.map(isPngFile));
        const bad = picked.filter((_, i) => !png[i]);
        if(bad.length < picked.length) selectedFiles = picked.filter((_, i) => png[i]);
        if(bad.length > 0) alert(`Not a PNG, left out: ${bad.map((f) => f.name).join(', ')}`);
    }
</script>

<div id="preview-div">
    <img bind:this={displayImg} src="" alt={"The " + ((isLegacy) ? "" : "final") + " icongrid will be displayed here."}>
    {#if !hasPreview}
        <div id="preview-empty">
            <Icon name="grid" size={24} />
            <h2 class="ws-title">Nothing to preview yet</h2>
            <p>
                {#if isLegacy}
                    Legacy Mode: add an existing icongrid, add the icons you want to put in it, then generate.
                {:else}
                    Add two 150 &times; 150 icon PNGs, then press <em>Generate Icongrid</em>.
                {/if}
            </p>
        </div>
    {/if}
</div>

<div bind:this={controlsDiv} id="controls" class="layout-normal layout-legacy">
    <div class="group">
        <label for="legacy-mode" id="legacy-mode-label" class="chip">
            <Check bind:checked={isLegacy} name="legacy-mode" id="legacy-mode" />
            Legacy Mode
        </label>
        {#if isLegacy}
            <button id="add-icongrid" on:click={(_) => openFileDialog(onIcongridAdd, 'image/png', false) }><Icon name="grid" /> Add Icongrid</button>
            <button id="clear-icongrid" on:click={()=>{ curIcongrid = null; }}><Icon name="x" /> Clear Icongrid</button>
        {/if}
    </div>
    <div class="counts" aria-live="polite"><strong>{selectedFiles.length}</strong> icon{selectedFiles.length === 1 ? '' : 's'} added</div>
    <div class="group">
        <button on:click={clearFiles}><Icon name="trash" /> Clear Icons</button>
        <button id="add-icons" on:click={(_)=>openFileDialog(onFileSelection, 'image/png')}><Icon name="image-plus" /> Add Icons</button>
        <button id="generate-grid" class="btn-primary" on:click={makeIcongrid}><Icon name="download" /> Generate Icongrid</button>
    </div>
</div>

<style>
    #preview-div {
        position: relative;
        flex: 1 1 auto;
        min-height: 160px;
        overflow: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        padding: 16px;
        background-color: var(--cel);
        border-radius: var(--r-window);
    }

    #preview-div img {
        display: block;
        max-width: none;
        background-color: var(--checker-a);
        background-image:
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%),
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%);
        background-size: 16px 16px;
        background-position: 0 0, 8px 8px;
    }

    /* an <img> without src is hidden so no broken-image icon / alt text shows */
    #preview-div img:not([src]),
    #preview-div img[src=""] {
        display: none;
    }

    #preview-empty {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 16px;
        text-align: center;
        color: var(--text-muted);
        pointer-events: none;
    }

    #preview-empty p {
        margin: 4px 0 0;
        max-width: 34rem;
    }

    #preview-empty strong {
        color: var(--text);
    }

    #controls {
        flex: none;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px 12px;
        padding: 4px 0;
    }

    .group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
    }

    #controls button {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
    }

    .counts {
        flex: 1 1 auto;
        text-align: center;
        color: var(--text-muted);
        font-size: 0.92rem;
    }

    .counts strong {
        color: var(--text);
    }

    .chip {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 0 12px;
        white-space: nowrap;
    }

    @media screen and (max-width: 720px) {
        .group { flex: 1 1 100%; }
        .group button, .group .chip { flex: 1 1 40%; justify-content: center; }
        .group #generate-grid { flex-basis: 100%; }
        .counts {
            order: 3;
            flex: 1 1 100%;
            text-align: left;
        }
    }
</style>
