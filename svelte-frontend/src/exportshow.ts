// What the export window (components/ExportShow.svelte) shows, and the small steps an export takes to drive it.
//   openJob -> stepJob (frames are read) -> packJob (one long calculation) -> doneJob / failJob
// The long calculation keeps the page's script busy for a moment. Everything that must keep moving meanwhile is a
// transform / opacity animation that the browser runs on its own, so packJob first waits until those are on their way.
import { get, writable } from 'svelte/store';
import type { SpriteFrameData } from './spriteframedata';
import { noteOf } from './notes';
import type { Note } from './notes';
import { getSprite } from './poses/sprites';

export interface Cell { note: Note | ''; draw: (cv: HTMLCanvasElement) => Promise<void> }
export interface Job
{
    id: number; title: string; cells: Cell[];
    phase: 'work' | 'done' | 'fail';
    part: number;               // 0..1 of the whole job; frames are read until PLACE
    text: string;
    file: string; size: string; note: string;
}
export const PLACE = 0.8;
/** Work this long before the screen gets a turn: the falling frames are animated by the browser, so they stay smooth. */
export const SLICE = 130;
export const MAX_CELLS = 18;
export const job = writable<Job | null>(null);
let ids = 0;
let pictures: Promise<unknown> = Promise.resolve();
export function setPictures(p: Promise<unknown>) { pictures = p; }

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Resolves once the screen shows the current state (or soon, when the page is in the background). */
const painted = () => Promise.race([ new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))), wait(150) ]);

export async function openJob(title: string, cells: Cell[])
{
    job.set({ id: ++ids, title, cells, phase: 'work', part: 0, text: 'Getting ready', file: '', size: '', note: '' });
    await painted();
}
export function stepJob(part: number, text: string) { job.update((j) => j && { ...j, part: Math.max(j.part, Math.min(1, part)), text }); }
/** The export is about to calculate without a pause. */
export async function packJob(text: string)
{
    stepJob(PLACE + 0.02, text);
    await Promise.race([ pictures, wait(300) ]);
    await painted();
}
export function doneJob(file: string, bytes: number, note = '')
{
    const mb = bytes / 1048576;
    job.update((j) => j && { ...j, phase: 'done', part: 1, file, size: mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`, note });
}
export function failJob(message: string) { job.update((j) => j && { ...j, phase: 'fail', text: message }); }
export const jobRunning = () => get(job)?.phase === 'work';

// ---------- the little pictures ----------
function paint(cv: HTMLCanvasElement, src: CanvasImageSource, x: number, y: number, w: number, h: number, flipX = false, flipY = false)
{
    const c = cv.getContext('2d', { willReadFrequently: true }), k = Math.min(cv.width * 0.84 / w, cv.height * 0.84 / h, 4), dw = w * k, dh = h * k;
    c.clearRect(0, 0, cv.width, cv.height);
    c.imageSmoothingQuality = 'high';
    c.setTransform(flipX ? -1 : 1, 0, 0, flipY ? -1 : 1, cv.width / 2, cv.height / 2);
    c.drawImage(src, x, y, w, h, -dw / 2, -dh / 2, dw, dh);
    c.setTransform(1, 0, 0, 1, 0, 0);
}
// one decoded image at a time (large PNGs), kept while the next picture comes from the same file
let open: { file: File; bmp: ImageBitmap } | null = null;
async function decode(file: File): Promise<ImageBitmap>
{
    if(open?.file === file) return open.bmp;
    freePictures();
    open = { file, bmp: await createImageBitmap(file) };
    return open.bmp;
}
export function freePictures() { open?.bmp.close(); open = null; }

async function small(cv: HTMLCanvasElement, f: SpriteFrameData): Promise<boolean>
{
    try {
        const { x, y, width: w, height: h } = f.rect, k = Math.min(1, cv.width / Math.max(w, h));
        const b = await createImageBitmap(f.imgfileref, x, y, w, h, { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: 'medium' });
        paint(cv, b, 0, 0, b.width, b.height, f.transform.flipX, f.transform.flipY);
        b.close();
        return true;
    } catch (e) { return false; }
}

const spread = <T>(list: T[]): T[] => list.length <= MAX_CELLS ? list : Array.from({ length: MAX_CELLS }, (_, i) => list[Math.floor(i * list.length / MAX_CELLS)]);
export const frameCells = (frames: SpriteFrameData[]): Cell[] => spread(frames).map((f) => ({
    note: noteOf(f.animationPrefix),
    draw: async (cv) => {
        const s = getSprite(f);
        if(s) { const b = s.bmp as ImageBitmap; paint(cv, b, 0, 0, b.width, b.height); return; }
        // a picture of its own: the browser crops and shrinks it beside the page (less work while the export runs)
        if(f.type === 'single_frame' && await small(cv, f)) return;
        paint(cv, await decode(f.imgfileref), f.rect.x, f.rect.y, f.rect.width, f.rect.height, f.transform.flipX, f.transform.flipY);
    },
}));
export const fileCells = (files: File[]): Cell[] => spread(files).map((f) => ({ note: '' as const, draw: async (cv) => { const b = await decode(f); paint(cv, b, 0, 0, b.width, b.height); } }));
