import { writable } from 'svelte/store';
import type { SpriteFrameData } from '../spriteframedata';
import { yieldToUI } from '../importutils';

// Light-weight drawable copies of the frames for Pose Studio. A 2560 x 1440 PNG needs 14 MB once decoded, so
// 100 of them would crash a phone. Each frame is decoded once, cropped to its visible pixels, scaled to what a
// screen needs and kept as a small bitmap; only one full-size image is ever in memory.
export interface Sprite {
    bmp: CanvasImageSource;
    /** visible pixels inside the frame canvas (sprite pixels) */
    l: number; t: number; w: number; h: number;
    /** horizontal middle of the lowest visible part (where the character stands) */
    footX: number;
}

const BUDGET_BYTES = 110 * 1024 * 1024;   // all bitmaps together
const cache = new Map<string, Sprite | null>();   // null = nothing visible / unreadable
/** Changes whenever a bitmap becomes ready: views redraw. */
export const spritesReady = writable(0);

const fileIds = new WeakMap<File, number>();
let nextFile = 1;
function fileId(f: File): number { let n = fileIds.get(f); if(!n) { n = nextFile++; fileIds.set(f, n); } return n; }

export function spriteKey(f: SpriteFrameData): string
{
    const r = f.rect, t = f.transform, q = f.frameRect;
    return `${fileId(f.imgfileref)}|${r.x},${r.y},${r.width},${r.height}|${t.newWidth},${t.newHeight},${t.flipX ? 1 : 0}${t.flipY ? 1 : 0}|${q.frameX},${q.frameY}`;
}
export function getSprite(f: SpriteFrameData | undefined): Sprite | null | undefined { return f ? cache.get(spriteKey(f)) : null; }

let maxDim = 640;
let queue: SpriteFrameData[] = [];
let running: Promise<void> | null = null;

/** Drops bitmaps of frames that no longer exist and sets how large the copies may be. */
export function keepSprites(all: SpriteFrameData[])
{
    maxDim = Math.round(Math.min(720, Math.max(180, Math.sqrt(BUDGET_BYTES / 4 / Math.max(1, all.length)))));
    const alive = new Set(all.map(spriteKey));
    cache.forEach((v, k) => {
        if(alive.has(k)) return;
        cache.delete(k);
        try { (v?.bmp as ImageBitmap)?.close?.(); } catch (e) { /* already closed */ }
    });
    queue = queue.filter((f) => alive.has(spriteKey(f)));
}

/** Loads these frames next (before anything already waiting). Resolves when the whole queue is done. */
export function loadSprites(frames: SpriteFrameData[], urgent = true): Promise<void>
{
    const want = frames.filter((f) => !cache.has(spriteKey(f)));
    if(want.length)
    {
        const s = new Set(want);
        const rest = queue.filter((f) => !s.has(f));
        queue = urgent ? [ ...want, ...rest ] : [ ...rest, ...want ];
    }
    if(!running && queue.length) running = run().finally(() => { running = null; });
    return running ?? Promise.resolve();
}

let scratch: HTMLCanvasElement | null = null;
async function decode(file: File): Promise<{ src: CanvasImageSource; free: () => void } | null>
{
    try {
        if(typeof createImageBitmap === 'function') { const b = await createImageBitmap(file); return { src: b, free: () => b.close() }; }
    } catch (e) { /* fall through to <img> */ }
    const url = URL.createObjectURL(file);
    try { const img = new Image(); img.src = url; await img.decode(); return { src: img, free: () => {} }; }
    catch (e) { return null; }
    finally { URL.revokeObjectURL(url); }
}

async function run()
{
    let cur: { file: File; src: CanvasImageSource; free: () => void } | null = null;
    let sinceYield = performance.now();
    while(queue.length)
    {
        // frames of the image that is already decoded come first (a sheet is decoded once for all its frames)
        let i = cur ? queue.findIndex((f) => f.imgfileref === cur.file) : 0;
        if(i < 0 || i > 400) i = 0;
        const f = queue.splice(i, 1)[0];
        const key = spriteKey(f);
        if(cache.has(key)) continue;
        if(!cur || cur.file !== f.imgfileref)
        {
            cur?.free(); cur = null;
            const d = await decode(f.imgfileref);
            if(d) cur = { file: f.imgfileref, ...d };
        }
        let sp: Sprite | null = null;
        if(cur) { try { sp = await build(f, cur.src); } catch (e) { console.warn('[pose sprites]', f.sprId, e); } }
        cache.set(key, sp);
        spritesReady.update((n) => n + 1);
        if(performance.now() - sinceYield > 24) { await yieldToUI(); sinceYield = performance.now(); }
    }
    cur?.free();
    if(scratch) { scratch.width = scratch.height = 1; }   // give the memory back (iOS counts canvas memory)
}

const ALPHA = 0;
async function build(f: SpriteFrameData, src: CanvasImageSource): Promise<Sprite | null>
{
    const rw = f.rect.width, rh = f.rect.height;
    if(!(rw > 0 && rh > 0)) return null;
    scratch = scratch ?? document.createElement('canvas');
    // visible box inside the frame's rectangle; frames trimmed at import are already tight
    let b = { l: 0, t: 0, r: rw, b: rh };
    if(!f.trim)
    {
        scratch.width = rw; scratch.height = rh;
        const c = scratch.getContext('2d', { willReadFrequently: true });
        c.drawImage(src, f.rect.x, f.rect.y, rw, rh, 0, 0, rw, rh);
        const d = c.getImageData(0, 0, rw, rh).data;
        let l = rw, t = -1, r = -1, bt = -1;
        for(let y = 0; y < rh; y++)
        {
            const row = y * rw * 4 + 3;
            for(let x = 0; x < rw; x++) if(d[row + x * 4] > ALPHA) { if(x < l) l = x; if(x > r) r = x; if(t < 0) t = y; bt = y; }
        }
        if(r < 0) return null;
        b = { l, t, r: r + 1, b: bt + 1 };
    }
    const sx = f.transform.newWidth / rw, sy = f.transform.newHeight / rh;
    const vw = b.r - b.l, vh = b.b - b.t;
    const w = vw * sx, h = vh * sy;
    const k = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    scratch.width = cw; scratch.height = ch;
    const c = scratch.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingEnabled = k < 1;
    c.imageSmoothingQuality = 'high';
    c.setTransform(f.transform.flipX ? -1 : 1, 0, 0, f.transform.flipY ? -1 : 1, f.transform.flipX ? cw : 0, f.transform.flipY ? ch : 0);
    c.drawImage(src, f.rect.x + b.l, f.rect.y + b.t, vw, vh, 0, 0, cw, ch);
    c.setTransform(1, 0, 0, 1, 0, 0);
    // feet: middle of the visible pixels in the lowest 6 % of the drawing
    const fh = Math.max(1, Math.round(ch * 0.06));
    const fd = c.getImageData(0, ch - fh, cw, fh).data;
    let f0 = cw, f1 = -1;
    for(let i = 3, n = 0; i < fd.length; i += 4, n++) if(fd[i] > 40) { const x = n % cw; if(x < f0) f0 = x; if(x > f1) f1 = x; }
    // flipped frames: the crop moves to the other side of the rectangle
    const left = (f.transform.flipX ? rw - b.r : b.l) * sx, top = (f.transform.flipY ? rh - b.b : b.t) * sy;
    const l = -f.frameRect.frameX + left, t = -f.frameRect.frameY + top;
    let bmp: CanvasImageSource;
    if(typeof createImageBitmap === 'function') bmp = await createImageBitmap(scratch);
    else { const o = document.createElement('canvas'); o.width = cw; o.height = ch; o.getContext('2d').drawImage(scratch, 0, 0); bmp = o; }
    return { bmp, l, t, w, h, footX: l + (f1 < 0 ? w / 2 : ((f0 + f1 + 1) / 2) / cw * w) };
}

export interface Box { l: number; t: number; r: number; b: number }
/** Box around every (loaded) frame, frame-canvas coordinates. null = nothing loaded yet. */
export function boxOf(frames: SpriteFrameData[]): Box | null
{
    let o: Box | null = null;
    for(const f of frames)
    {
        const s = getSprite(f);
        if(!s) continue;
        if(!o) o = { l: s.l, t: s.t, r: s.l + s.w, b: s.t + s.h };
        else { o.l = Math.min(o.l, s.l); o.t = Math.min(o.t, s.t); o.r = Math.max(o.r, s.l + s.w); o.b = Math.max(o.b, s.t + s.h); }
    }
    return o;
}
export const shift = (b: Box, dx: number, dy: number): Box => ({ l: b.l + dx, t: b.t + dy, r: b.r + dx, b: b.b + dy });
export const union = (a: Box | null, b: Box | null): Box | null => !a ? b : !b ? a : { l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) };
