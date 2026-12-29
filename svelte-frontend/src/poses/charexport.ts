import { strToU8, unzipSync, zipSync } from 'fflate';
import type { Wasm_T } from '../global';
import type { SpriteFrameData } from '../spriteframedata';
import { base64DecToArr } from '../b64utils';
import { readPngSize, yieldToUI } from '../importutils';
import { boxOf, getSprite, keepSprites, loadSprites } from './sprites';
import type { Box } from './sprites';
import { REQUIRED } from './model';
import type { CharSettings, Engine, Pose } from './model';

// Builds a ready-to-use character: PNG + XML + the character file of the engine, in the folders the engine reads.
//
// What "optimized" means here (the drawing itself never changes place):
//  1. every pose gets a frame canvas that hugs its visible pixels. V-Slice stands a character on the bottom centre of
//     its frame canvas, so leftover empty canvas (a 1080p artboard, say) makes it float and shifts the camera.
//     The distance that is cut off goes into the pose's offsets, so all poses stay exactly where they were.
//  2. identical frames share one image in the sheet (done by the packer).
//  3. the texture can be stored smaller; the character's scale is raised by the same factor, so it keeps its size in
//     the game while using far less video memory.
//  4. a prefix that is also the start of another prefix ("idle" / "idle alt") is written as "idle0", otherwise the
//     engine would mix the frames of both animations.
export const ENGINE_NAMES: Record<Engine, string> = { vslice: 'V-Slice', psych: 'Psych Engine', codename: 'Codename Engine' };
export const BF_HEIGHT = 412;      // idle frame height of the official BOYFRIEND.xml
const FLOOR = 762;                 // y of the feet in Psych / Codename: BF position 350 + 412
export const SAFE_SHEET = 4096;    // every phone GPU can load this
const MAX_SHEET = 8192;            // most phones from the last years, every PC
const LEVELS = [1, 0.75, 0.6, 0.5, 0.4, 0.33, 0.25];

export interface CharOptions extends CharSettings { title: string; padding: number }
export interface CharResult {
    zip: Uint8Array; fileName: string; id: string;
    sheet: [number, number]; png: number; quality: number; frames: number; unique: number;
    data: string;   // the character file, for checks
}

/** File / folder id: lower case, no spaces (engines are case sensitive on phones). */
export function charId(name: string): string
{
    return (name ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80);
}

/** XML prefix the engine should search for, so it never catches the frames of another animation. */
export function safePrefix(prefix: string, count: number, all: string[]): { prefix: string; clash: string | null }
{
    // names in the XML are prefix + 4 digits
    const clash = all.find((o) => o !== prefix && o.startsWith(prefix)) ?? null;
    if(!clash) return { prefix, clash: null };
    let p = prefix;
    // "0000".."0999" all start with "0", "0000".."0099" with "00" ...
    for(let z = 1, max = 1000; z <= 3 && count <= max; z++, max /= 10)
    {
        p = prefix + '0'.repeat(z);
        const q = p;
        if(!all.some((o) => o !== prefix && (o + '0000').startsWith(q))) return { prefix: p, clash: null };
    }
    return { prefix, clash };
}

/** Rough sheet side for a texture scale (visible areas + padding, 12 % lost between the rectangles). */
export function estimateSide(frames: SpriteFrameData[], f: number, padding: number): number
{
    let area = 0, longest = 0;
    const seen = new Set<unknown>();
    for(const fr of frames)
    {
        const s = getSprite(fr);
        if(!s || seen.has(s)) continue;
        seen.add(s);
        const w = s.w * f + padding * 2, h = s.h * f + padding * 2;
        area += w * h; longest = Math.max(longest, w, h);
    }
    return Math.max(longest, Math.sqrt(area * 1.12));
}

/** Texture scale for "Auto": as sharp as a 1080p screen can show, then small enough for a phone GPU. */
export function autoQuality(frames: SpriteFrameData[], c: CharSettings, padding: number): number
{
    if(c.pixel) return 1;
    const useful = Math.min(1, c.scale * 1.5);
    const fit = LEVELS.find((l) => l <= useful + 0.13 && estimateSide(frames, l, padding) <= SAFE_SHEET);
    return fit ?? LEVELS[LEVELS.length - 1];
}

export interface Check { level: 'ok' | 'warn' | 'error'; text: string }
/** Things that commonly break a character in the game, checked before exporting. */
export function checkCharacter(list: Pose[], c: CharSettings, side: number): Check[]
{
    const out: Check[] = [];
    const on = list.filter((p) => !p.set.skip);
    const names = on.map((p) => p.name);
    const dances = names.includes('danceLeft') && names.includes('danceRight');
    const missing = REQUIRED.filter((r) => !names.includes(r) && !(r === 'idle' && dances));
    if(!on.length) out.push({ level: 'error', text: 'No pose is switched on for export.' });
    else if(missing.length === 0) out.push({ level: 'ok', text: 'Idle and all 4 sing poses are there.' });
    else out.push({ level: 'warn', text: `Missing: ${missing.join(', ')}. Pick the name of a pose to assign it.` });
    const dup = names.filter((n, i) => names.indexOf(n) !== i);
    if(dup.length) out.push({ level: 'error', text: `Two poses are both called ${Array.from(new Set(dup)).join(', ')}.` });
    const all = on.map((p) => p.prefix);
    const clash = on.filter((p) => safePrefix(p.prefix, p.frames.length, all).clash);
    if(clash.length) out.push({ level: 'warn', text: `The prefix "${clash[0].prefix}" is too close to "${safePrefix(clash[0].prefix, clash[0].frames.length, all).clash}". Rename one of them.` });
    if(side > MAX_SHEET) out.push({ level: 'error', text: `The sheet would be about ${Math.round(side)} px wide. Most phones cannot load that; choose a lower texture quality.` });
    else if(side > SAFE_SHEET * 1.02) out.push({ level: 'warn', text: `The sheet will be larger than ${SAFE_SHEET} px. Older phones may show nothing; Auto avoids this.` });
    else if(side > 0) out.push({ level: 'ok', text: 'The sheet fits every phone.' });
    return out;
}

const r2 = (n: number) => { const v = Math.round(n * 100) / 100; return v === 0 ? 0 : v; };
const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function buildCharacter(
    wasm: Wasm_T, list: Pose[], ref: Pose, sheets: Map<string, [string, number]>, o: CharOptions,
    allFrames: SpriteFrameData[], progress: (part: number, text: string) => void, beforePack: (text: string) => Promise<void>,
): Promise<CharResult>
{
    const id = charId(o.title);
    if(!id) throw new Error('Please type a character name with letters or numbers first.');
    const on = list.filter((p) => !p.set.skip);
    const frames = on.flatMap((p) => p.frames);
    if(!frames.length) throw new Error('No pose is switched on for export.');

    progress(0.02, 'Measuring the poses');
    keepSprites(allFrames);
    await loadSprites([ ...ref.frames, ...frames ]);

    const refBox = boxOf(ref.frames);
    if(!refBox) throw new Error('The reference pose is empty.');
    const auto = o.texture === 'auto';
    let q = auto ? autoQuality(frames, o, o.padding) : (o.pixel ? 1 : parseFloat(o.texture));
    let packed: { png: Uint8Array; xml: Uint8Array; size: [number, number] };
    for(;;)
    {
        packed = await pack(wasm, id, on, sheets, o, q, progress, beforePack);
        const next = LEVELS.find((l) => l < q);
        // Auto is a promise: if the real sheet came out larger than the estimate, go one step down
        if(auto && !o.pixel && next && Math.max(...packed.size) > SAFE_SHEET) { q = next; continue; }
        break;
    }

    progress(0.95, 'Writing the character file');
    await yieldToUI();
    const scale = o.scale / q;                         // same size in the game, whatever the texture size
    const all = on.map((p) => p.prefix);
    const anims = on.map((p) => {
        const b = boxOf(p.frames) ?? refBox;
        // top left of this pose, relative to the reference pose (drawing pixels, + = right / down)
        const x = (b.l + p.set.dx) - (refBox.l + ref.set.dx), y = (b.t + p.set.dy) - (refBox.t + ref.set.dy);
        return { name: p.name, prefix: safePrefix(p.prefix, p.frames.length, all).prefix, x: r2(-x * q) , y: r2(-y * q), sx: Math.round(-x * o.scale), sy: Math.round(-y * o.scale), fps: Math.round(p.set.fps), loop: p.set.loop };
    });
    const start = (on.find((p) => p.prefix === ref.prefix) ?? on.find((p) => p.name === 'idle') ?? on[0]).name;
    const flip = o.faces === 'left';
    const icon = o.icon.trim();
    // Psych / Codename place the unscaled frame box and scale it around its centre
    const bw = (refBox.r - refBox.l) * q, bh = (refBox.b - refBox.t) * q;
    const px = Math.round(205 - bw / 2), py = Math.round(FLOOR - bh / 2 - bh * scale / 2);

    const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
    let data = '';
    if(o.engine === 'vslice')
    {
        const json: any = {
            version: '1.0.1', name: o.title.trim(), renderType: 'sparrow', assetPath: `shared:characters/${id}`,
            scale: Math.round(scale * 10000) / 10000,
            flipX: flip, isPixel: o.pixel, offsets: [0, 0], cameraOffsets: [0, 0],
            healthIcon: { id: icon || 'face' },
            singTime: 8, danceEvery: 1, startingAnimation: start,
            animations: anims.map((a) => ({ name: a.name, prefix: a.prefix, offsets: [a.x, a.y], frameRate: a.fps, looped: a.loop })),
        };
        data = JSON.stringify(json, null, 2);
        const meta = { title: o.title.trim(), description: `${o.title.trim()} character, made with Hat Packer.`, contributors: [], api_version: '0.8.0', mod_version: '1.0.0', license: '' };
        files[`${id}/_polymod_meta.json`] = strToU8(JSON.stringify(meta, null, 2));
        files[`${id}/data/characters/${id}.json`] = strToU8(data);
        files[`${id}/shared/images/characters/${id}.png`] = [ packed.png, { level: 0 } ];
        files[`${id}/shared/images/characters/${id}.xml`] = packed.xml;
    }
    else if(o.engine === 'psych')
    {
        const json: any = {
            animations: anims.map((a) => ({ offsets: [a.sx, a.sy], loop: a.loop, fps: a.fps, anim: a.name, indices: [], name: a.prefix })),
            no_antialiasing: o.pixel, image: `characters/${id}`, position: [px, py], healthicon: icon || 'face', flip_x: flip,
            healthbar_colors: [161, 161, 161], camera_position: [0, 0], sing_duration: 4, scale: Math.round(scale * 10000) / 10000, vocals_file: '',
        };
        data = JSON.stringify(json, null, '\t');
        files[`${id}/pack.json`] = strToU8(JSON.stringify({ name: o.title.trim(), description: 'Made with Hat Packer', restart: false, runsGlobally: false }, null, '\t'));
        files[`${id}/characters/${id}.json`] = strToU8(data);
        files[`${id}/images/characters/${id}.png`] = [ packed.png, { level: 0 } ];
        files[`${id}/images/characters/${id}.xml`] = packed.xml;
    }
    else
    {
        const at: string[] = [ `sprite="${id}"`, `icon="${xmlEsc(icon || 'face')}"`, `x="${px}"`, `y="${py}"` ];
        if(Math.abs(scale - 1) > 1e-4) at.push(`scale="${Math.round(scale * 10000) / 10000}"`);
        if(o.pixel) at.push('antialiasing="false"');
        if(flip) at.push('flipX="true"', 'isPlayer="true"');   // same pair as the engine's own bf.xml
        data = `<!DOCTYPE codename-engine-character>\n<character ${at.join(' ')} holdTime="4">\n`
            + anims.map((a) => `\t<anim name="${xmlEsc(a.name)}" anim="${xmlEsc(a.prefix)}" x="${a.x}" y="${a.y}" fps="${a.fps}" loop="${a.loop}"/>`).join('\n')
            + '\n</character>\n';
        files[`${id}/data/characters/${id}.xml`] = strToU8(data);
        files[`${id}/images/characters/${id}.png`] = [ packed.png, { level: 0 } ];
        files[`${id}/images/characters/${id}.xml`] = packed.xml;
    }
    files['HOW TO INSTALL.txt'] = strToU8(howTo(o.engine, id));
    const zip = zipSync(files as any, { level: 6 });
    const text = new TextDecoder().decode(packed.xml);
    const cells = new Set(Array.from(text.matchAll(/<SubTexture [^>]*? x="(\d+)" y="(\d+)"/g)).map((m) => m[1] + ',' + m[2]));
    progress(1, 'Done');
    return { zip, fileName: `${id}-${o.engine === 'vslice' ? 'v-slice' : o.engine}.zip`, id, sheet: packed.size, png: packed.png.length, quality: q, frames: frames.length, unique: cells.size, data };
}

function howTo(e: Engine, id: string): string
{
    const where = { vslice: 'mods', psych: 'mods', codename: 'mods' }[e];
    return `${ENGINE_NAMES[e]} character "${id}"\r\n\r\n1. Copy the folder "${id}" into the "${where}" folder of the game.\r\n`
        + (e === 'codename' ? '   (Or merge its "data" and "images" folders into your own mod.)\r\n' : '')
        + `2. Use the character id "${id}" in your song${e === 'vslice' ? ' (Chart Editor: character = ' + id + ')' : ''}.\r\n\r\nMade with Hat Packer - https://yahahahau.github.io/Hat-Packer/\r\n`;
}

async function pack(wasm: Wasm_T, id: string, on: Pose[], sheets: Map<string, [string, number]>, o: CharOptions, q: number, progress: (n: number, t: string) => void, beforePack: (t: string) => Promise<void>)
{
    const gp = wasm.GrowingPacker.new(id, o.padding);
    try {
        const used = new Set(on.flatMap((p) => p.frames).filter((f) => f.type === 'spritesheet_frame').map((f) => f.spritesheetId));
        sheets.forEach((v, k) => { if(used.has(k)) gp.add_image_to_store(k, base64DecToArr(v[0], null)); });
        const total = on.reduce((n, p) => n + p.frames.length, 0);
        let done = 0, last = performance.now();
        for(const p of on)
        {
            const box: Box = boxOf(p.frames) ?? { l: 0, t: 0, r: 1, b: 1 };
            const fw = Math.max(1, Math.round((box.r - box.l) * q)), fh = Math.max(1, Math.round((box.b - box.t) * q));
            for(const f of p.frames)
            {
                // where the frame's rectangle starts inside the tight canvas of the pose. The part that is smaller than a
                // texture pixel is drawn into the picture, so the animation does not shiver at 50 %.
                const fx = (-f.frameRect.frameX - box.l) * q, fy = (-f.frameRect.frameY - box.t) * q;
                let x = Math.round(fx), y = Math.round(fy);
                let nw = Math.max(1, Math.round(f.transform.newWidth * q)), nh = Math.max(1, Math.round(f.transform.newHeight * q));
                if(!o.pixel)
                {
                    x = Math.floor(fx + 1e-6); y = Math.floor(fy + 1e-6);
                    const sx = Math.max(0, fx - x), sy = Math.max(0, fy - y);
                    nw = Math.max(1, Math.ceil(sx + f.transform.newWidth * q - 1e-6)); nh = Math.max(1, Math.ceil(sy + f.transform.newHeight * q - 1e-6));
                    gp.set_placement(f.transform.newWidth * q / f.rect.width, f.transform.newHeight * q / f.rect.height, sx, sy);
                }
                const tail = [ nw, nh, f.transform.flipX, f.transform.flipY, BigInt(-x), BigInt(-y), BigInt(fw), BigInt(fh), true ] as const;
                if(f.type === 'spritesheet_frame')
                    gp.add_spritesheet_frame(f.spritesheetId, p.prefix, f.rect.x, f.rect.y, f.rect.width, f.rect.height, ...tail);
                else
                    gp.add_single_frame_cropped(new Uint8Array(await f.imgfileref.arrayBuffer()), p.prefix, f.rect.x, f.rect.y, f.rect.width, f.rect.height, ...tail);
                done++;
                if(performance.now() - last > 130) { progress(0.05 + 0.75 * done / total, `Placing frame ${done} of ${total}`); await yieldToUI(); last = performance.now(); }
            }
        }
        await beforePack('Packing the spritesheet');
        const files = unzipSync(gp.make_packed_image());
        const png = files[id + '.png'], xml = files[id + '.xml'];
        return { png, xml, size: readPngSize(png) };
    } finally { gp.free(); }
}
