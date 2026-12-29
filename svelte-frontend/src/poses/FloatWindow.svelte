<!-- A small window that floats over its parent. Drag it anywhere (the whole window is the handle), resize it from any
     edge or corner, pinch it with two fingers, double-tap the bar for big / small. Position and size are written straight
     to the element once per screen frame (no re-rendering), so it follows the finger without stutter. It keeps its
     place relative to the parent when the screen rotates, and is remembered per layout. -->
<script lang="ts">
    import { onMount, createEventDispatcher } from 'svelte';
    import { persisted } from '../persist';
    import { get } from 'svelte/store';
    import { reducedMotion } from './draw';

    export let key: string;                 // storage key
    export let label: string;
    export let start: { w: number; h: number; fx: number; fy: number };   // fx / fy: 0 = left / top, 1 = right / bottom
    export let minW = 148;
    export let minH = 148;
    const GAP = 8, SNAP = 28;

    /** true while the window is being moved or resized */
    export let active = false;

    const dispatch = createEventDispatcher<{ place: { x: number; y: number; w: number; h: number } }>();
    const store = persisted(key, start);
    let el: HTMLDivElement;
    let W = 0, H = 0;                       // parent size
    let x = 0, y = 0, w = 200, h = 200;     // live geometry
    let raf = 0;

    const clamp = (v: number, a: number, b: number) => Math.min(Math.max(a, b), Math.max(a, v));
    function paint() { raf = 0; if(!el) return; el.style.transform = `translate3d(${x}px, ${y}px, 0)`; el.style.width = w + 'px'; el.style.height = h + 'px'; }
    function queue() { if(!raf) raf = requestAnimationFrame(paint); }
    function limits() { w = clamp(w, minW, W - GAP * 2); h = clamp(h, minH, H - GAP * 2); x = clamp(x, GAP, W - w - GAP); y = clamp(y, GAP, H - h - GAP); }
    function save() { store.set({ w, h, fx: (x - GAP) / Math.max(1, W - w - GAP * 2), fy: (y - GAP) / Math.max(1, H - h - GAP * 2) }); }
    function place()
    {
        const s = get(store);
        w = clamp(+s.w || start.w, minW, W - GAP * 2); h = clamp(+s.h || start.h, minH, H - GAP * 2);
        x = GAP + clamp(+s.fx || 0, 0, 1) * (W - w - GAP * 2); y = GAP + clamp(+s.fy || 0, 0, 1) * (H - h - GAP * 2);
        limits(); paint();
        dispatch('place', { x, y, w, h });
    }

    onMount(() => {
        const p = el.parentElement;
        const ro = new ResizeObserver((list) => {
            for(const e of list)
            {
                if(e.target === p) { const r = p.getBoundingClientRect(); if(r.width > 0 && (r.width !== W || r.height !== H)) { W = r.width; H = r.height; if(!ptrs.size) place(); } }
            }
        });
        const r = p.getBoundingClientRect(); W = r.width; H = r.height; place();
        ro.observe(p);
        return () => { ro.disconnect(); if(raf) cancelAnimationFrame(raf); };
    });

    // ---------- pointers ----------
    type Pt = { x: number; y: number };
    const ptrs = new Map<number, Pt>();
    let grip = '';                                       // '' = move, else edges ("se", "n", ...)
    let from = { x: 0, y: 0, w: 0, h: 0, px: 0, py: 0 };
    let pinch: { d: number; cx: number; cy: number; x: number; y: number; w: number; h: number } | null = null;
    let trail: { t: number; x: number; y: number }[] = [];
    let moved = false;
    let lastTap = 0;

    // take over from a running settle animation exactly where it is
    function grab()
    {
        const r = el.getBoundingClientRect(), p = el.parentElement.getBoundingClientRect();
        if(el.classList.contains('settle')) { x = r.left - p.left; y = r.top - p.top; w = r.width; h = r.height; }
        el.classList.remove('settle');
        paint();
    }
    function anchor(e: Pt) { from = { x, y, w, h, px: e.x, py: e.y }; trail = [ { t: performance.now(), x: e.x, y: e.y } ]; }

    function down(e: PointerEvent)
    {
        if(e.button > 0 || (e.target as HTMLElement).closest('button, select, input, a')) return;
        if(ptrs.size >= 2) return;
        e.preventDefault(); e.stopPropagation();
        el.focus({ preventScroll: true });
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if(ptrs.size === 1)
        {
            grab(); moved = false; active = true;
            grip = (e.target as HTMLElement).dataset?.grip ?? '';
            anchor({ x: e.clientX, y: e.clientY });
        }
        else
        {
            const [ a, b ] = Array.from(ptrs.values());
            pinch = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, x, y, w, h };
        }
    }
    const soft = (v: number, a: number, b: number) => v < a ? a - (a - v) * 0.3 : v > b ? b + (v - b) * 0.3 : v;   // rubber band
    function move(e: PointerEvent)
    {
        if(!ptrs.has(e.pointerId)) return;
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if(pinch && ptrs.size === 2)
        {
            const [ a, b ] = Array.from(ptrs.values());
            const k = Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
            w = clamp(pinch.w * k, minW, W - GAP * 2); h = clamp(pinch.h * k, minH, H - GAP * 2);
            const pr = el.parentElement.getBoundingClientRect();
            // the point between the fingers stays under them
            x = (cx - pr.left) - (pinch.cx - pr.left - pinch.x) * (w / pinch.w);
            y = (cy - pr.top) - (pinch.cy - pr.top - pinch.y) * (h / pinch.h);
            moved = true; queue(); return;
        }
        const dx = e.clientX - from.px, dy = e.clientY - from.py;
        if(!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        if(grip)
        {
            if(grip.includes('e')) w = clamp(from.w + dx, minW, W - from.x - GAP);
            if(grip.includes('s')) h = clamp(from.h + dy, minH, H - from.y - GAP);
            if(grip.includes('w')) { w = clamp(from.w - dx, minW, from.x + from.w - GAP); x = from.x + from.w - w; }
            if(grip.includes('n')) { h = clamp(from.h - dy, minH, from.y + from.h - GAP); y = from.y + from.h - h; }
        }
        else
        {
            x = soft(from.x + dx, GAP, W - w - GAP); y = soft(from.y + dy, GAP, H - h - GAP);
            const t = performance.now();
            trail.push({ t, x: e.clientX, y: e.clientY });
            while(trail.length > 2 && t - trail[0].t > 90) trail.shift();
        }
        queue();
    }
    function up(e: PointerEvent)
    {
        if(!ptrs.delete(e.pointerId)) return;
        if(ptrs.size === 1) { pinch = null; grip = ''; anchor(Array.from(ptrs.values())[0]); return; }   // one finger left: keep moving
        if(ptrs.size) return;
        pinch = null; active = false;
        if(!moved)
        {
            const now = performance.now();
            if(now - lastTap < 320) { lastTap = 0; toggleSize(); } else lastTap = now;
            return;
        }
        if(!grip)
        {
            // let it glide a little in the throw direction, then rest; near an edge it settles against it
            const a = trail[0], b = trail[trail.length - 1], dt = Math.max(16, performance.now() - a.t);
            x += clamp((b.x - a.x) / dt * 130, -W, W); y += clamp((b.y - a.y) / dt * 130, -H, H);
            limits();
            if(x < GAP + SNAP) x = GAP; else if(x > W - w - GAP - SNAP) x = W - w - GAP;
            if(y < GAP + SNAP) y = GAP; else if(y > H - h - GAP - SNAP) y = H - h - GAP;
        }
        settle();
    }
    function settle()
    {
        limits();
        if(!reducedMotion()) { el.classList.add('settle'); void el.offsetWidth; }
        if(raf) { cancelAnimationFrame(raf); raf = 0; }
        paint(); save();
        dispatch('place', { x, y, w, h });
    }
    function settled(e: TransitionEvent) { if(e.target === el && !ptrs.size) el.classList.remove('settle'); }

    /** big <-> small, growing out of the nearest corner */
    export function toggleSize()
    {
        const big = w > W * 0.62 || h > H * 0.62;
        const nw = big ? Math.max(minW, Math.min(start.w, W * 0.5)) : W * 0.78, nh = big ? Math.max(minH, Math.min(start.h, H * 0.5)) : H * 0.78;
        const right = x + w / 2 > W / 2, bottom = y + h / 2 > H / 2;
        if(right) x += w - nw;
        if(bottom) y += h - nh;
        w = nw; h = nh;
        settle();
    }
    function keys(e: KeyboardEvent)
    {
        if(e.target !== el || !e.key.startsWith('Arrow')) return;
        const d = 16, sx = e.key === 'ArrowRight' ? d : e.key === 'ArrowLeft' ? -d : 0, sy = e.key === 'ArrowDown' ? d : e.key === 'ArrowUp' ? -d : 0;
        if(e.shiftKey) { w += sx; h += sy; } else { x += sx; y += sy; }
        e.preventDefault(); e.stopPropagation();
        settle();
    }
</script>

<!-- svelte-ignore a11y-no-noninteractive-tabindex -->
<div class="fw" class:active bind:this={el} role="group" tabindex="0" aria-label="{label}. Arrow keys move it, Shift + arrow keys resize it."
    on:pointerdown={down} on:pointermove={move} on:pointerup={up} on:pointercancel={up} on:lostpointercapture={up} on:keydown={keys} on:transitionend={settled}>
    <div class="card">
        <slot />
    </div>
    <i class="g n" data-grip="n"></i><i class="g s" data-grip="s"></i><i class="g e" data-grip="e"></i><i class="g w" data-grip="w"></i>
    <i class="g nw" data-grip="nw"></i><i class="g ne" data-grip="ne"></i><i class="g sw" data-grip="sw"></i><i class="g se" data-grip="se"></i>
    <svg class="mark" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M12.5 4.5V8a4.5 4.5 0 0 1-4.5 4.5H4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
</div>

<style>
    .fw {
        position: absolute;
        left: 0;
        top: 0;
        z-index: 5;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        cursor: grab;
        will-change: transform;
        contain: layout style;
        outline: none;
    }
    .fw.active { cursor: grabbing; }
    .fw:global(.settle) {
        transition: transform 380ms cubic-bezier(0.22, 1, 0.36, 1), width 380ms cubic-bezier(0.22, 1, 0.36, 1), height 380ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .card {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid var(--border-strong);
        border-radius: var(--r-card);
        background: var(--surface);
        box-shadow: var(--shadow-2);
        transition: border-color var(--dur-hover) var(--ease-std);
        animation: fw-in 420ms var(--ease-spring) backwards;
    }
    .active .card { border-color: var(--accent); }
    .fw:focus-visible .card { outline: 2px solid var(--accent); outline-offset: 2px; }
    @keyframes fw-in { from { opacity: 0; transform: scale(0.82) translateY(10px); } to { opacity: 1; transform: none; } }

    /* invisible resize zones: 12 px inside + 8 px outside the edge, 30 px at the corners (finger size) */
    .g { position: absolute; z-index: 2; }
    .n, .s { left: 22px; right: 22px; height: 14px; cursor: ns-resize; }
    .e, .w { top: 22px; bottom: 22px; width: 14px; cursor: ew-resize; }
    .n { top: -9px; } .s { bottom: -8px; } .e { right: -8px; } .w { left: -8px; }
    .nw, .ne, .sw, .se { width: 30px; height: 30px; }
    .nw { left: -10px; top: -10px; cursor: nwse-resize; }
    .ne { right: -10px; top: -10px; cursor: nesw-resize; width: 20px; height: 20px; }
    .sw { left: -10px; bottom: -10px; cursor: nesw-resize; }
    .se { right: -10px; bottom: -10px; cursor: nwse-resize; }
    @media (pointer: coarse) {
        /* the bottom right corner is the big one (visible mark); the left one must not cover the first button */
        .se { width: 42px; height: 42px; right: -14px; bottom: -14px; }
        .sw { width: 26px; height: 26px; left: -15px; bottom: -15px; }
        .n, .s { height: 18px; }
        .e, .w { width: 18px; }
    }
    .mark { position: absolute; right: 5px; bottom: 5px; color: var(--text-muted); pointer-events: none; }
</style>
