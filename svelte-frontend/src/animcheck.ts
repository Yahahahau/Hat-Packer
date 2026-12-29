// The checkbox itself is components/Check.svelte: its SVG follows the input's :checked state with CSS transitions.
// This file adds what CSS alone cannot do: the pop of the whole box, and the wave when many boxes change together.
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Many boxes changing together (Select all / None / Range, undo) play as a short wave in screen order
// instead of all at once: each one starts WAVE_STEP ms after the previous, the whole wave is capped.
const WAVE_STEP = 22;
const WAVE_MAX = 360;
let batch: HTMLInputElement[] = [];
let batchQueued = false;
const cleanup = new WeakMap<HTMLInputElement, number>();

function done(el: HTMLInputElement) {
    el.classList.remove('ck-play-on', 'ck-play-off');
    el.parentElement?.style.removeProperty('--ck-delay');
}

function start(el: HTMLInputElement, delay: number) {
    const svg = el.nextElementSibling;
    if(!svg) return;
    // the transitions of this box have just begun: let them wait for their turn in the wave
    if(delay && typeof svg.getAnimations === 'function') {
        for(const a of svg.getAnimations({ subtree: true })) {
            const t = a.effect?.getTiming();
            if(t && 'transitionProperty' in a) a.effect.updateTiming({ delay: (t.delay || 0) + delay });
        }
    }
    done(el);
    if(delay) el.parentElement.style.setProperty('--ck-delay', delay + 'ms');
    void (svg as SVGElement).getBoundingClientRect(); // restart the pop if it was still running
    el.classList.add(el.checked ? 'ck-play-on' : 'ck-play-off');
    window.clearTimeout(cleanup.get(el));
    cleanup.set(el, window.setTimeout(() => done(el), 520 + delay));
}

function flush() {
    batchQueued = false;
    // hidden / off-screen boxes just change
    const pos = new Map(batch.map((el) => [el, el.getBoundingClientRect()] as const));
    const list = batch.filter((el) => { const r = pos.get(el); return r.width > 0 && r.bottom >= 0 && r.top <= window.innerHeight; });
    batch = [];
    // reading order: top to bottom, then left to right
    list.sort((a, b) => (Math.round(pos.get(a).top) - Math.round(pos.get(b).top)) || (pos.get(a).left - pos.get(b).left));
    const step = Math.min(WAVE_STEP, WAVE_MAX / Math.max(1, list.length - 1));
    list.forEach((el, i) => start(el, Math.round(i * step)));
}

export function playCheck(el: HTMLInputElement | null) {
    if(!el || reduced()) return;
    if(!batch.includes(el)) batch.push(el);
    if(!batchQueued) { batchQueued = true; requestAnimationFrame(flush); }
}
