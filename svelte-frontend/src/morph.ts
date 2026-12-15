// Shape-tween style transitions (like a shape tween in Adobe Animate): when a panel / window / pill changes
// size or place, the browser takes a picture of the "before" and "after" layout and morphs every named box
// (view-transition-name) from its old shape to its new one. Uses the View Transitions API
// (Chrome / Edge 111+, Safari 18+); where it is missing, or with reduced motion, the change is applied at once.
import { tick } from 'svelte';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let running: { skipTransition?: () => void } | null = null;

export function canMorph(): boolean
{
    return typeof document !== 'undefined' && typeof (document as any).startViewTransition === 'function' && !reduced();
}

/** Run `update` (which changes Svelte state) inside a morph. */
export function morph(update: () => void): void
{
    if(!canMorph()) { update(); return; }
    // a second click while one morph runs: finish the first at once, then morph again
    try { running?.skipTransition?.(); } catch (e) { /* ignore */ }
    const root = document.documentElement;
    root.classList.add('morphing');
    const t = (document as any).startViewTransition(async () => { update(); await tick(); });
    running = t;
    const done = () => { if(running === t) { running = null; root.classList.remove('morphing'); } };
    t.finished.then(done, done);
}

/**
 * Sliding pill for a group of buttons where one is chosen ([aria-selected=true], [aria-pressed=true] or .on):
 * one highlight that tweens its position AND size from the old item to the new one (shape tween), instead of
 * each button switching its own background. Pass anything that changes with the choice as the parameter.
 */
export function segPill(node: HTMLElement, _key: unknown)
{
    node.classList.add('has-pill');
    function measure()
    {
        const el = node.querySelector<HTMLElement>(':scope > [aria-selected="true"], :scope > [aria-pressed="true"], :scope > .on');
        if(!el || el.offsetWidth === 0) { node.style.setProperty('--pill-o', '0'); return; }
        node.style.setProperty('--pill-o', '1');
        node.style.setProperty('--pill-x', el.offsetLeft + 'px');
        node.style.setProperty('--pill-y', el.offsetTop + 'px');
        node.style.setProperty('--pill-w', el.offsetWidth + 'px');
        node.style.setProperty('--pill-h', el.offsetHeight + 'px');
    }
    measure();
    requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('pill-ready')));   // no tween on first paint
    let ro: ResizeObserver | null = null;
    if(typeof ResizeObserver !== 'undefined')
    {
        ro = new ResizeObserver(measure);
        ro.observe(node);
        Array.from(node.children).forEach((c) => ro.observe(c));
    }
    if(document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    return {
        update() { measure(); requestAnimationFrame(measure); },
        destroy() { if(ro) ro.disconnect(); node.classList.remove('has-pill', 'pill-ready'); }
    };
}
