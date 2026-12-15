// Plays the checkbox animation (CSS in public/global.css) when a checkbox changes.
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Many boxes changing together (Select all / None / Range, undo) play as a short wave in screen order
// instead of all at once: each one starts WAVE_STEP ms after the previous, the whole wave is capped.
const WAVE_STEP = 22;
const WAVE_MAX = 360;
let batch: HTMLInputElement[] = [];
let batchQueued = false;

function start(el: HTMLInputElement, delay = 0) {
    el.classList.remove('ck-play-on', 'ck-play-off');
    // waiting boxes hold the first frame of their animation (fill-mode both), so nothing flashes
    el.style.animationDelay = delay ? delay + 'ms' : '';
    void el.offsetWidth; // restart the animation if it was still running
    el.classList.add(el.checked ? 'ck-play-on' : 'ck-play-off');
    // safety net: whatever happens, go back to the still image (checked / unchecked) after the animation
    window.setTimeout(() => { el.classList.remove('ck-play-on', 'ck-play-off'); el.style.animationDelay = ''; }, 800 + delay);
}

function flush() {
    batchQueued = false;
    const list = batch;
    batch = [];
    if(list.length === 1) { start(list[0]); return; }
    // reading order: top to bottom, then left to right
    const pos = new Map(list.map((el) => [el, el.getBoundingClientRect()]));
    list.sort((a, b) => (Math.round(pos.get(a).top) - Math.round(pos.get(b).top)) || (pos.get(a).left - pos.get(b).left));
    const step = Math.min(WAVE_STEP, WAVE_MAX / Math.max(1, list.length - 1));
    list.forEach((el, i) => start(el, Math.round(i * step)));
}

export function playCheck(el: HTMLInputElement) {
    if(!el || reduced()) return;
    const r = el.getBoundingClientRect();
    if(r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) return; // hidden / off-screen: just snap
    if(!batch.includes(el)) batch.push(el);
    if(!batchQueued) { batchQueued = true; requestAnimationFrame(flush); }
}

export function initAnimatedChecks() {
    document.addEventListener('change', (e) => {
        const t = e.target as HTMLInputElement | null;
        if(t && t.tagName === 'INPUT' && t.type === 'checkbox') playCheck(t);
    }, true);
    document.addEventListener('animationend', (e) => {
        const t = e.target as HTMLElement;
        // two animations run together (sprite strip + pop); clean up when the longer pop has finished
        if(t && t.classList && (t.classList.contains('ck-play-on') || t.classList.contains('ck-play-off')) && (e as AnimationEvent).animationName.startsWith('ck-pop')) {
            t.classList.remove('ck-play-on', 'ck-play-off');
            t.style.animationDelay = '';
        }
    }, true);
}
