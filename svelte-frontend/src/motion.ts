// "Glide": the one motion system of the app. Everything starts at once, never overshoots and lands softly.
// The CSS half (curves, times) is in styles.css under "motion tokens"; this file holds what CSS cannot do.
// Only transform and opacity are animated here, so the browser can run them without redoing the layout.

export const GLIDE = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Same feel as GLIDE for Svelte transitions. */
export const glideOut = (t: number) => 1 - Math.pow(1 - t, 4);

export function play(el: Element, frames: Keyframe[], opt: KeyframeAnimationOptions): Animation | null
{
    if(reduced() || typeof el.animate !== 'function') return null;
    try { return el.animate(frames, { easing: GLIDE, fill: 'backwards', ...opt }); } catch (e) { return null; }
}

/** A value that changes in place: the new one slides in from the side it comes from (numbers) or from below (text). */
export function roll(node: HTMLElement, value: unknown)
{
    let prev = value;
    return {
        update(v: unknown)
        {
            if(v === prev) return;
            const up = !(typeof v === 'number' && typeof prev === 'number' && v < prev);
            prev = v;
            play(node, [ { opacity: 0, transform: `translateY(${up ? 45 : -45}%)` }, { opacity: 1, transform: 'none' } ], { duration: 200 });
        }
    };
}

// ---------- the frame grid ----------
interface Spot { x: number; y: number; w: number }
export interface GridShot { spots: Map<HTMLElement, Spot>; box: DOMRect }

/** Where every card on screen is right now (cards outside the view are skipped, so a big list costs the same). */
export function shoot(grid: HTMLElement | null | undefined): GridShot | null
{
    if(!grid || !grid.offsetParent || reduced()) return null;
    const box = grid.getBoundingClientRect(), spots = new Map<HTMLElement, Spot>();
    for(const el of Array.from(grid.children) as HTMLElement[])
    {
        if(!el.classList.contains('frame-container')) continue;
        const r = el.getBoundingClientRect();
        if(r.bottom < box.top) continue;
        if(r.top > box.bottom) break;      // the list runs top to bottom
        spots.set(el, { x: r.left, y: r.top, w: r.width });
    }
    return { spots, box };
}

const seen = new WeakSet<Element>();
const moving = new Map<Element, Animation>();

/** After the list changed: cards glide to their new place, new ones rise in, removed ones fade where they were. */
export function settleGrid(grid: HTMLElement, before: GridShot | null)
{
    moving.forEach((a) => a.cancel());
    moving.clear();
    const now = shoot(grid);
    if(!now) { for(const el of Array.from(grid.children)) seen.add(el); return; }
    let fresh = 0;
    now.spots.forEach((s, el) => {
        const was = before?.spots.get(el);
        let a: Animation | null = null;
        if(!seen.has(el)) a = play(el, [ { opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' } ], { duration: 320, delay: Math.min(fresh++, 14) * 16 });
        else if(!was) a = play(el, [ { opacity: 0 }, { opacity: 1 } ], { duration: 180 });
        // to another row: slide in at the new place (flying there would cross the other cards)
        else if(Math.abs(was.y - s.y) > s.w / 2)
            a = play(el, [ { opacity: 0, transform: `translateX(${was.y > s.y ? 24 : -24}px)` }, { opacity: 1, transform: 'none' } ], { duration: 320 });
        else if(Math.abs(was.x - s.x) > 0.5 || Math.abs(was.y - s.y) > 0.5)
            a = play(el, [ { transform: `translate(${was.x - s.x}px, ${was.y - s.y}px)` }, { transform: 'none' } ], { duration: 320 });
        if(a) { moving.set(el, a); a.onfinish = () => { if(moving.get(el) === a) moving.delete(el); }; }
    });
    for(const el of Array.from(grid.children)) seen.add(el);
    if(before) fadeRemoved(grid, before);
}

function fadeRemoved(grid: HTMLElement, before: GridShot)
{
    const gone = Array.from(before.spots).filter(([ el ]) => !el.isConnected).slice(0, 40);
    if(!gone.length || !grid.parentElement) return;
    // the card itself is reused (it still holds its picture), in a layer over the grid that takes no clicks
    const layer = document.createElement('div');
    layer.className = 'frame-ghosts';
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('inert', '');
    const o = grid.parentElement.getBoundingClientRect();
    for(const [ el, s ] of gone)
    {
        el.classList.remove('frame-container');
        el.classList.add('frame-ghost');
        el.style.cssText = `left:${s.x - o.left}px;top:${s.y - o.top}px;width:${s.w}px`;
        el.removeAttribute('role');
        el.removeAttribute('tabindex');
        layer.appendChild(el);
        play(el, [ { opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.94)' } ], { duration: 150, easing: 'ease-out', fill: 'forwards' });
    }
    grid.parentElement.appendChild(layer);
    window.setTimeout(() => layer.remove(), 150);
}
