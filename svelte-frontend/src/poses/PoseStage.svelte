<!-- The stage: the picked pose over a ghost of the reference pose. Drag = move the pose, two fingers / wheel = zoom and pan,
     arrow keys = 1 px (Shift: 10 px). While dragging, only the canvas is redrawn; the position is stored on release. -->
<script lang="ts">
    import { createEventDispatcher, onMount } from 'svelte';
    import { liveMove, patchPose } from './model';
    import type { Pose } from './model';
    import { boxOf, getSprite, shift, spritesReady, union } from './sprites';
    import type { Box } from './sprites';
    import { recordHistory } from '../history';
    import { cssVar, drawSprite, fitView, floorLine, frameAt, lengthMs, reducedMotion, sizeCanvas, spriteAt } from './draw';
    import type { View } from './draw';

    export let active: Pose;
    export let ref: Pose;
    export let ghost = 40;          // 0..100
    export let playing = true;
    export let pixel = false;
    export let padBottom = 56;      // room for the overlay bar
    export let padTop = 44;
    /** a window that lies on the stage: the pose is framed in the free space beside it */
    export let cover: { x: number; y: number; w: number; h: number } | null = null;

    const dispatch = createEventDispatcher<{ zoom: number }>();
    type Pt = { x: number; y: number };
    const ptrs = new Map<number, Pt>();
    let host: HTMLDivElement, cv: HTMLCanvasElement;
    let cw = 0, ch = 0, raf = 0, dirty = true;
    let t0 = performance.now();
    let view: View | null = null;           // what is on screen
    let target: View | null = null;         // what it glides to (fit); null = the user is in control
    let own = false;                        // the user zoomed / panned: keep that view until Fit or another pose
    let floor = false;                      // snapped to the floor right now
    let colors = { line: '#666', snap: '#4fcb8d' };

    const at = (p: Pose, l = $liveMove) => l && l.prefix === p.prefix ? l : p.set;

    // another pose, new pixels, another setting: draw again (and frame it if the pose changed)
    let shown = '';
    $: if(active.prefix !== shown) { shown = active.prefix; t0 = performance.now(); target = null; own = false; needFit = true; dirty = true; }
    let needFit = true;
    $: { active; ref; ghost; pixel; $spritesReady; $liveMove; dirty = true; }
    $: { cover; if(!own) { needFit = true; dirty = true; } }
    // frames of the two visible poses that are ready: when more arrive, the box around them grows, so frame it again
    let have = 0;
    $: { $spritesReady; const n = [ ...active.frames, ...ref.frames ].filter((f) => getSprite(f)).length; if(n !== have) { have = n; if(!own && !ptrs.size) needFit = true; } }
    let refWas = '';
    $: if(ref.prefix !== refWas) { refWas = ref.prefix; needFit = true; }

    function content(): Box | null
    {
        const a = boxOf(active.frames), r = boxOf(ref.frames), pa = at(active), pr = at(ref);
        return union(a && shift(a, pa.dx, pa.dy), r && shift(r, pr.dx, pr.dy));
    }
    export function fit(glide = true)
    {
        const b = content();
        if(!b || cw < 10) { needFit = true; return; }
        let v = fitView(b, cw, ch, 20, padTop, padBottom);
        if(cover && cover.x < cw && cover.y < ch)
        {
            // free space left / right / below / above the window: use the best one unless the pose gets much smaller there
            const areas = [ [ 0, 0, cover.x, ch ], [ cover.x + cover.w, 0, cw, ch ], [ 0, cover.y + cover.h, cw, ch ], [ 0, 0, cw, cover.y ] ];
            let best: View | null = null;
            for(const [ l, t, r, bt ] of areas)
            {
                if(r - l < 90 || bt - t < 120) continue;
                const top = t === 0 ? padTop : 10, bottom = bt === ch ? padBottom : 10;
                const q = fitView(b, r - l, bt - t, 14, top, bottom);
                if(!best || q.zoom > best.zoom) best = { zoom: q.zoom, ox: q.ox + l, oy: q.oy + t };
            }
            if(best && best.zoom > v.zoom * 0.5) v = best;
        }
        needFit = false; own = false;
        if(!glide || !view || reducedMotion()) { view = v; target = null; dispatch('zoom', v.zoom); } else target = v;
        dirty = true;
    }
    export function zoomBy(k: number, ax = cw / 2, ay = ch / 2)
    {
        if(!view) return;
        const from = target ?? view;
        own = true;
        const zoom = Math.min(16, Math.max(0.02, from.zoom * k)), q = zoom / from.zoom;
        const v = { zoom, ox: ax - (ax - from.ox) * q, oy: ay - (ay - from.oy) * q };
        if(ptrs.size || reducedMotion()) { view = v; target = null; } else target = v;
        dispatch('zoom', zoom); dirty = true;
    }

    function draw(now: number)
    {
        const c = sizeCanvas(cv, cw, ch);
        c.clearRect(0, 0, cw, ch);
        if(!view) return;
        const pa = at(active), pr = at(ref), smooth = !pixel, same = active.prefix === ref.prefix;
        const rs = spriteAt(ref, 0);
        if(rs) floorLine(c, (rs.t + rs.h + pr.dy) * view.zoom + view.oy, cw, floor ? colors.snap : colors.line, !floor);
        // still picture while it is being moved (last frame = the pose that is held), otherwise it plays and rests
        const hold = !!drag || !playing;
        const i = hold ? Math.max(0, active.frames.length - 1) : frameAt(active, (now - t0) % (lengthMs(active) + 650), active.set.loop && active.frames.length > 1);
        if(!same) drawSprite(c, rs, view, pr.dx, pr.dy, ghost / 100, smooth);
        drawSprite(c, spriteAt(active, i), view, pa.dx, pa.dy, 1, smooth);
    }
    let lastI = -1;
    function loop(now: number)
    {
        raf = requestAnimationFrame(loop);
        if(cw < 10) return;
        if(needFit && boxOf(active.frames)) fit(true);
        if(target && view)
        {
            const k = 0.22;
            view = { zoom: view.zoom + (target.zoom - view.zoom) * k, ox: view.ox + (target.ox - view.ox) * k, oy: view.oy + (target.oy - view.oy) * k };
            if(Math.abs(target.zoom - view.zoom) < 0.0005 * target.zoom && Math.abs(target.ox - view.ox) + Math.abs(target.oy - view.oy) < 0.3) { view = target; target = null; dispatch('zoom', view.zoom); }
            dirty = true;
        }
        if(playing && !drag)
        {
            const i = Math.floor((now - t0) / 1000 * active.set.fps);
            if(i !== lastI) { lastI = i; dirty = true; }
        }
        if(dirty) { dirty = false; draw(now); }
    }

    // ---------- moving the pose ----------
    let drag: { px: number; py: number; dx: number; dy: number; moved: boolean } | null = null;
    let pinch: { d: number; cx: number; cy: number; v: View } | null = null;
    const local = (e: PointerEvent | WheelEvent): Pt => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    function down(e: PointerEvent)
    {
        if(e.button > 1 || ptrs.size >= 2 || !view) return;
        e.preventDefault();
        host.focus({ preventScroll: true });
        try { host.setPointerCapture(e.pointerId); } catch (err) { /* gone */ }
        const p = local(e);
        ptrs.set(e.pointerId, p);
        if(target) { view = { ...view }; target = null; }
        if(ptrs.size === 1)
        {
            if(e.button === 1) { pinch = { d: 0, cx: p.x, cy: p.y, v: view }; return; }   // middle button: pan
            drag = { px: p.x, py: p.y, dx: active.set.dx, dy: active.set.dy, moved: false };
        }
        else
        {
            // second finger: this is a zoom, not a move. A pose that was barely touched goes back.
            if(drag?.moved) commit(); else liveMove.set(null);
            drag = null;
            const [ a, b ] = Array.from(ptrs.values());
            pinch = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, v: view };
        }
    }
    function move(e: PointerEvent)
    {
        if(!ptrs.has(e.pointerId)) return;
        const p = local(e);
        ptrs.set(e.pointerId, p);
        if(pinch)
        {
            const l = Array.from(ptrs.values());
            const cx = l.length > 1 ? (l[0].x + l[1].x) / 2 : p.x, cy = l.length > 1 ? (l[0].y + l[1].y) / 2 : p.y;
            const k = l.length > 1 && pinch.d ? Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) / pinch.d : 1;
            const zoom = Math.min(16, Math.max(0.02, pinch.v.zoom * k)), q = zoom / pinch.v.zoom;
            view = { zoom, ox: cx - (pinch.cx - pinch.v.ox) * q, oy: cy - (pinch.cy - pinch.v.oy) * q };
            own = true; dirty = true; return;
        }
        if(!drag) return;
        const mx = p.x - drag.px, my = p.y - drag.py;
        if(!drag.moved && Math.hypot(mx, my) < 4) return;
        drag.moved = true;
        const dx = Math.round(drag.dx + mx / view.zoom);
        let dy = Math.round(drag.dy + my / view.zoom);
        // feet close to the floor line: snap to it (hold Alt to move freely)
        const f = floorDy();
        floor = !e.altKey && f !== null && active.prefix !== ref.prefix && Math.abs(dy - f) * view.zoom < 6;
        if(floor) dy = f;
        liveMove.set({ prefix: active.prefix, dx, dy });
    }
    /** vertical position where the held frame stands on the same floor as the reference */
    function floorDy(): number | null
    {
        const a = spriteAt(active, active.frames.length - 1), r = spriteAt(ref, 0);
        return a && r ? Math.round(r.t + r.h + at(ref).dy - a.t - a.h) : null;
    }
    function up(e: PointerEvent)
    {
        if(!ptrs.delete(e.pointerId)) return;
        if(ptrs.size)
        {
            // one finger left after a pinch: go on panning from here, without a jump
            const r = Array.from(ptrs.values())[0];
            if(pinch) pinch = { d: 0, cx: r.x, cy: r.y, v: view };
            return;
        }
        if(pinch) { pinch = null; dispatch('zoom', view.zoom); }
        if(drag?.moved) commit();
        drag = null; floor = false; t0 = performance.now(); dirty = true;
    }
    function commit()
    {
        const l = $liveMove;
        if(l && l.prefix === active.prefix && (l.dx !== active.set.dx || l.dy !== active.set.dy))
        {
            recordHistory('Move ' + active.name);
            patchPose(l.prefix, { dx: l.dx, dy: l.dy });
        }
        liveMove.set(null);
    }

    let burst = 0;
    /** Moves by whole pixels. Quick repeats are one undo step. */
    export function nudge(x: number, y: number)
    {
        const now = performance.now();
        if(now - burst > 900) recordHistory('Move ' + active.name);
        burst = now;
        patchPose(active.prefix, { dx: active.set.dx + x, dy: active.set.dy + y });
    }
    /** Stands the held frame on the reference's feet. Returns false when it already does. */
    export function alignFeet(): boolean
    {
        const a = spriteAt(active, active.frames.length - 1), r = spriteAt(ref, 0), dy = floorDy();
        if(!a || !r || dy === null) return false;
        const dx = Math.round(r.footX + at(ref).dx - a.footX);
        if(dx === active.set.dx && dy === active.set.dy) return false;
        recordHistory('Align ' + active.name);
        patchPose(active.prefix, { dx, dy });
        return true;
    }

    function wheel(e: WheelEvent) { e.preventDefault(); const p = local(e); zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y); }
    function keys(e: KeyboardEvent)
    {
        const d = e.shiftKey ? 10 : 1;
        if(e.key === 'ArrowLeft') nudge(-d, 0); else if(e.key === 'ArrowRight') nudge(d, 0);
        else if(e.key === 'ArrowUp') nudge(0, -d); else if(e.key === 'ArrowDown') nudge(0, d);
        else if(e.key === '0') fit(); else if(e.key === '+' || e.key === '=') zoomBy(1.25); else if(e.key === '-') zoomBy(0.8);
        else return;
        e.preventDefault();
    }

    onMount(() => {
        const theme = () => { colors = { line: cssVar(cv, '--stage-line'), snap: cssVar(cv, '--success') }; dirty = true; };
        theme();
        const mo = new MutationObserver(theme);
        mo.observe(document.documentElement, { attributes: true, attributeFilter: [ 'class' ] });
        const ro = new ResizeObserver(() => {
            const r = host.getBoundingClientRect();
            if(r.width < 10) { cw = 0; return; }
            const first = cw < 10;
            // the middle of the picture stays in the middle
            if(!first && view) { view = { ...view, ox: view.ox + (r.width - cw) / 2, oy: view.oy + (r.height - ch) / 2 }; if(!own) needFit = true; }
            cw = r.width; ch = r.height;
            if(first) needFit = true;
            draw(performance.now());
        });
        ro.observe(host);
        raf = requestAnimationFrame(loop);
        return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); liveMove.set(null); };
    });
</script>

<!-- svelte-ignore a11y-no-noninteractive-tabindex a11y-no-noninteractive-element-interactions -->
<div class="stage" bind:this={host} tabindex="0" role="application" aria-label="Stage: drag to move {active.name}, arrow keys move it by 1 pixel"
    on:pointerdown={down} on:pointermove={move} on:pointerup={up} on:pointercancel={up} on:lostpointercapture={up} on:wheel|nonpassive={wheel} on:keydown={keys} on:dblclick={() => fit()}>
    <canvas bind:this={cv}></canvas>
</div>

<style>
    .stage {
        position: absolute; inset: 0; overflow: hidden; touch-action: none; cursor: move; outline: none;
        user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
        background: repeating-conic-gradient(var(--stage-b) 0 25%, var(--stage-a) 0 50%) 0 0 / 24px 24px;
    }
    .stage:focus-visible { box-shadow: inset 0 0 0 2px var(--accent-line); }
    canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; }
</style>
