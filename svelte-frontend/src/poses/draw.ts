import type { Pose } from './model';
import { getSprite } from './sprites';
import type { Box, Sprite } from './sprites';

// Shared drawing helpers of the stage and the mini preview.
export interface View { zoom: number; ox: number; oy: number }   // screen = world * zoom + o (CSS pixels)

/** Frame of a pose at a time: plays once, then loops or stays on the last frame. */
export function frameAt(p: Pose, ms: number, loop: boolean): number
{
    const n = p.frames.length;
    const i = Math.floor(ms / 1000 * p.set.fps);
    return loop ? i % n : Math.min(n - 1, i);
}
export const lengthMs = (p: Pose) => p.frames.length / p.set.fps * 1000;

export function drawSprite(c: CanvasRenderingContext2D, s: Sprite | null | undefined, v: View, dx: number, dy: number, alpha = 1, smooth = true)
{
    if(!s || alpha <= 0) return;
    c.globalAlpha = alpha;
    c.imageSmoothingEnabled = smooth;
    if(smooth) c.imageSmoothingQuality = 'high';
    c.drawImage(s.bmp, (s.l + dx) * v.zoom + v.ox, (s.t + dy) * v.zoom + v.oy, s.w * v.zoom, s.h * v.zoom);
    c.globalAlpha = 1;
}
export const spriteAt = (p: Pose, i: number) => getSprite(p.frames[Math.max(0, Math.min(p.frames.length - 1, i))]);

export function floorLine(c: CanvasRenderingContext2D, y: number, w: number, color: string, dash = true)
{
    c.save();
    c.strokeStyle = color; c.lineWidth = 1;
    if(dash) c.setLineDash([ 5, 5 ]);
    c.beginPath(); c.moveTo(0, Math.round(y) + 0.5); c.lineTo(w, Math.round(y) + 0.5); c.stroke();
    c.restore();
}

/** View that shows a box centred in a w x h area. */
export function fitView(b: Box, w: number, h: number, padX: number, padTop: number, padBottom: number, max = 8): View
{
    const bw = Math.max(1, b.r - b.l), bh = Math.max(1, b.b - b.t);
    const aw = Math.max(20, w - padX * 2), ah = Math.max(20, h - padTop - padBottom);
    const zoom = Math.min(max, aw / bw, ah / bh);
    return { zoom, ox: padX + (aw - bw * zoom) / 2 - b.l * zoom, oy: padTop + (ah - bh * zoom) / 2 - b.t * zoom };
}

/** Canvas buffer that follows its CSS size in device pixels. Returns the 2D context, already scaled. */
export function sizeCanvas(cv: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D
{
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(w * dpr)), bh = Math.max(1, Math.round(h * dpr));
    if(cv.width !== bw) cv.width = bw;
    if(cv.height !== bh) cv.height = bh;
    const c = cv.getContext('2d');
    c.setTransform(bw / Math.max(1, w), 0, 0, bh / Math.max(1, h), 0, 0);
    return c;
}
export const cssVar = (el: Element, n: string) => getComputedStyle(el).getPropertyValue(n).trim() || '#888';
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
