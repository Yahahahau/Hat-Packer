<!-- Floating mini preview: pops up with the pose that was picked and compares it with another pose, live.
     Game = idle, then the pose, then idle again (a wrong position shows up as a jump), Side = next to each other on the
     same floor, Overlay = on top of each other. Follows the pose while it is being dragged on the stage. -->
<script lang="ts">
    import { onMount } from 'svelte';
    import FloatWindow from './FloatWindow.svelte';
    import Icon from '../components/Icon.svelte';
    import { segPill } from '../morph';
    import { poseView } from '../workspace/workspace';
    import { liveMove } from './model';
    import type { Pose } from './model';
    import { boxOf, shift, spritesReady, union } from './sprites';
    import type { Box } from './sprites';
    import { cssVar, drawSprite, fitView, floorLine, frameAt, lengthMs, reducedMotion, sizeCanvas, spriteAt } from './draw';

    export let list: Pose[];
    export let active: Pose;
    export let other: Pose;                     // what it is compared with
    export let pixel = false;
    export let layout: 'phone' | 'tablet' | 'desktop' = 'desktop';
    export let onClose: () => void;
    export let onOther: (prefix: string) => void;
    /** where the window rests on the stage (the stage frames the pose beside it) */
    export let onPlace: (r: { x: number; y: number; w: number; h: number }) => void = () => {};

    /** the window is being moved / resized (the stage pauses its own animation meanwhile) */
    export let busy = false;

    const START = { phone: { w: 196, h: 212, fx: 1, fy: 0 }, tablet: { w: 280, h: 300, fx: 1, fy: 0 }, desktop: { w: 300, h: 320, fx: 1, fy: 0 } };
    const MODES: ['game' | 'side' | 'over', string][] = [ [ 'game', 'Game' ], [ 'side', 'Side' ], [ 'over', 'Overlay' ] ];

    let cv: HTMLCanvasElement, host: HTMLDivElement;
    let cw = 0, ch = 0;
    let raf = 0, t0 = performance.now();
    let paused = reducedMotion();
    let cam: Box | null = null;                 // smoothed view box: the picture glides instead of jumping
    let showing = '';                           // name of the pose on screen (Game mode)
    let colors = { line: '#666' };

    // a newly picked pose starts from the beginning; the camera glides over
    let was = '';
    $: { const k = active.prefix + '|' + other.prefix + '|' + $poseView.mode; if(k !== was) { was = k; t0 = performance.now(); } }

    function posOf(p: Pose) { const l = $liveMove; return l && l.prefix === p.prefix ? l : p.set; }

    function measure() { if(!host) return; const r = host.getBoundingClientRect(); cw = r.width; ch = r.height; }
    function draw(now: number)
    {
        if(!cv || cw < 10 || ch < 10) return;
        const c = sizeCanvas(cv, cw, ch);
        c.clearRect(0, 0, cw, ch);
        const a = active, b = other, pa = posOf(a), pb = posOf(b);
        const ba = boxOf(a.frames), bb = boxOf(b.frames);
        if(!ba && !bb) return;
        const wa = ba && shift(ba, pa.dx, pa.dy), wb = bb && shift(bb, pb.dx, pb.dy);
        const smooth = !pixel, side = $poseView.mode === 'side' && a.prefix !== b.prefix;
        const t = now - t0;
        // side by side: both keep their height on the shared floor, only x is separated
        let target = side && wa && wb ? { l: 0, r: (wb.r - wb.l) + (wa.r - wa.l) + Math.max(wa.r - wa.l, wb.r - wb.l) * 0.12, t: Math.min(wa.t, wb.t), b: Math.max(wa.b, wb.b) } : union(wa, wb);
        if(!cam || reducedMotion()) cam = { ...target };
        else for(const k of [ 'l', 't', 'r', 'b' ] as const) cam[k] += (target[k] - cam[k]) * 0.2;
        const v = fitView(cam, cw, ch, 10, 10, 12);
        const foot = spriteAt(b, 0) ?? spriteAt(a, 0);
        if(foot) floorLine(c, (foot.t + foot.h + (spriteAt(b, 0) ? pb.dy : pa.dy)) * v.zoom + v.oy, cw, colors.line);

        if(side && wa && wb)
        {
            const vb = { ...v, ox: v.ox - wb.l * v.zoom }, gap = Math.max(wa.r - wa.l, wb.r - wb.l) * 0.12;
            const va = { ...v, ox: v.ox + ((wb.r - wb.l) + gap - wa.l) * v.zoom };
            drawSprite(c, spriteAt(b, frameAt(b, t, true)), vb, pb.dx, pb.dy, 1, smooth);
            drawSprite(c, spriteAt(a, frameAt(a, t % (lengthMs(a) + 500), false)), va, pa.dx, pa.dy, 1, smooth);
        }
        else if($poseView.mode === 'over' || a.prefix === b.prefix)
        {
            const m = Math.max(lengthMs(a), lengthMs(b)) + 400;
            if(a.prefix !== b.prefix) drawSprite(c, spriteAt(b, frameAt(b, t % m, false)), v, pb.dx, pb.dy, 0.45, smooth);
            drawSprite(c, spriteAt(a, frameAt(a, t % m, false)), v, pa.dx, pa.dy, a.prefix !== b.prefix ? 0.8 : 1, smooth);
        }
        else
        {
            // like in a song: the other pose for a beat, then the picked pose held for a moment
            const bl = Math.max(700, Math.min(1400, lengthMs(b))), al = Math.max(750, Math.min(1800, lengthMs(a) + 250));
            const u = (t + bl * 0.55) % (bl + al), first = u < bl;
            const p = first ? b : a, q = first ? pb : pa;
            drawSprite(c, spriteAt(p, frameAt(p, first ? u : u - bl, first)), v, q.dx, q.dy, 1, smooth);
            if(showing !== p.name) showing = p.name;
        }
    }
    let frozen = 0;
    function loop(now: number)
    {
        raf = requestAnimationFrame(loop);
        if(paused) { t0 += now - frozen; frozen = now; }
        // already drawn for this screen frame while resizing: once is enough
        if(drawn) { drawn = false; return; }
        draw(now);
    }
    let drawn = false;
    function togglePlay() { paused = !paused; frozen = performance.now(); }

    onMount(() => {
        frozen = performance.now();
        const theme = () => { colors = { line: cssVar(cv, '--stage-line') }; };
        theme();
        const mo = new MutationObserver(theme);
        mo.observe(document.documentElement, { attributes: true, attributeFilter: [ 'class' ] });
        // size and picture change in the same frame, so resizing never flashes
        const ro = new ResizeObserver(() => { measure(); draw(performance.now()); drawn = true; });
        ro.observe(host);
        measure();
        raf = requestAnimationFrame(loop);
        return () => { cancelAnimationFrame(raf); mo.disconnect(); ro.disconnect(); };
    });
    $: $spritesReady;
</script>

<FloatWindow key="pose.mini.{layout}" label="Mini preview: {active.name} compared with {other.name}" start={START[layout]} minW={164} bind:active={busy} on:place={(e) => onPlace(e.detail)}>
    <div class="bar">
        <span class="name" title="{active.prefix}">{active.name}</span>
        <label class="vs"><span>vs</span>
            <select value={other.prefix} on:change={(e) => onOther(e.currentTarget.value)} aria-label="Compare with">
                {#each list as p (p.prefix)}<option value={p.prefix}>{p.name}</option>{/each}
            </select>
        </label>
        <button type="button" class="btn-flat b" aria-label="Close mini preview" on:click={onClose}><Icon name="x" size={16} /></button>
    </div>
    <div class="view" bind:this={host}>
        <canvas bind:this={cv}></canvas>
        {#if $poseView.mode === 'game' && active.prefix !== other.prefix}<span class="now" class:pose={showing === active.name}>{showing}</span>{/if}
        <button type="button" class="b play" aria-label={paused ? 'Play mini preview' : 'Pause mini preview'} on:click={togglePlay}><Icon name={paused ? 'play' : 'pause'} size={15} /></button>
    </div>
    <div class="foot">
        <div class="seg modes" role="group" aria-label="Compare as" use:segPill={$poseView.mode + layout}>
            {#each MODES as [ id, text ] (id)}
                <button type="button" aria-pressed={$poseView.mode === id} on:click={() => poseView.update((s) => ({ ...s, mode: id }))}>{text}</button>
            {/each}
        </div>
    </div>
</FloatWindow>

<style>
    .bar { flex: none; display: flex; align-items: center; gap: 5px; padding: 2px 2px 2px 10px; min-height: 36px; border-bottom: var(--line); }
    .name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-ctl); font-weight: 600; }
    .b { flex: none; width: 34px; height: 34px; min-height: 34px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
    .view {
        position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden;
        background: repeating-conic-gradient(var(--stage-b) 0 25%, var(--stage-a) 0 50%) 0 0 / 16px 16px;
    }
    canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; }
    .now { position: absolute; left: 8px; top: 8px; max-width: calc(100% - 16px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 8px; border-radius: var(--r-chip); background: var(--overlay-bg); border: var(--line); font-size: 0.72rem; color: var(--text-muted); }
    .now.pose { color: var(--accent-contrast); background: var(--accent); border-color: transparent; }
    .play { position: absolute; right: 6px; bottom: 6px; border: var(--line); background: var(--overlay-bg); border-radius: var(--r-chip); }
    .foot { flex: none; display: flex; padding: 4px 18px 4px 4px; border-top: var(--line); }
    .modes { flex: 1 1 auto; min-width: 0; padding: 2px; }
    .modes > button { flex: 1 1 0; min-width: 0; padding: 0 2px; min-height: 30px; font-size: 0.74rem; position: relative; isolation: isolate; }
    .vs { flex: 1 1 60px; min-width: 0; display: flex; align-items: center; gap: 5px; font-size: 0.74rem; color: var(--text-muted); }
    .vs select { flex: 1 1 auto; min-width: 0; width: 100%; min-height: 30px; padding: 0 4px; font-size: 0.78rem; }
    @media (pointer: coarse) { .foot { padding-right: 24px; } }
    /* small window: names and buttons stay readable instead of being cut */
    .bar, .foot { container-type: inline-size; }
    @container (max-width: 230px) {
        .modes { gap: 0; }
        .modes > button { flex: 1 1 auto; padding: 0; font-size: 0.68rem; letter-spacing: -0.01em; }
        .name { font-size: 0.78rem; }
        .vs span { display: none; }
        .vs select { padding: 0 0 0 4px; font-size: 0.74rem; }
        .b:not(.play) { width: 30px; }
    }
</style>
