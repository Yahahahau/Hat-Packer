// Shape-tween style transitions (like a shape tween in Adobe Animate): when a panel / window / pill changes
// size or place, the browser takes a picture of the "before" and "after" layout and morphs every named box
// (view-transition-name) from its old shape to its new one. Uses the View Transitions API
// (Chrome / Edge 111+, Safari 18+); where it is missing, or with reduced motion, the change is applied at once.
import { tick } from 'svelte';
import { reduced } from './motion';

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
 * one highlight for the group. Its leading edge moves faster than the trailing one (styles.css .has-pill).
 * Pass anything that changes with the choice as the parameter.
 */
const LEAD = '200ms', TRAIL = '380ms';
export function segPill(node: HTMLElement, _key: unknown)
{
    node.classList.add('has-pill');
    let was = { x: 0, y: 0, w: -1, W: -1, H: -1 };
    const set = (k: string, v: string) => node.style.setProperty(k, v);
    function measure()
    {
        const el = node.querySelector<HTMLElement>(':scope > [aria-selected="true"], :scope > [aria-pressed="true"], :scope > .on');
        if(!el || el.offsetWidth === 0) { set('--pill-o', '0'); was.w = -1; return; }
        const x = el.offsetLeft, y = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight, W = node.clientWidth, H = node.clientHeight;
        // the group itself changed size, or nothing was chosen before: be there at once instead of sliding
        const jump = was.w < 0 || W !== was.W || H !== was.H;
        if(jump) node.classList.remove('pill-ready');
        else if(x !== was.x || y !== was.y)
        {
            const right = x > was.x, down = y > was.y, sideways = x !== was.x, upright = y !== was.y;
            set('--pill-dl', sideways && right ? TRAIL : LEAD); set('--pill-dr', sideways && !right ? TRAIL : LEAD);
            set('--pill-dt', upright && down ? TRAIL : LEAD); set('--pill-db', upright && !down ? TRAIL : LEAD);
        }
        was = { x, y, w, W, H };
        set('--pill-l', x + 'px'); set('--pill-r', W - x - w + 'px');
        set('--pill-t', y + 'px'); set('--pill-b', H - y - h + 'px');
        set('--pill-o', '1');
        if(jump) requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('pill-ready')));
    }
    measure();
    let ro: ResizeObserver | null = null;
    if(typeof ResizeObserver !== 'undefined')
    {
        ro = new ResizeObserver(measure);
        ro.observe(node);
        Array.from(node.children).forEach((c) => ro.observe(c));
    }
    if(document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    return {
        update() { requestAnimationFrame(measure); },
        destroy() { if(ro) ro.disconnect(); node.classList.remove('has-pill', 'pill-ready'); }
    };
}
