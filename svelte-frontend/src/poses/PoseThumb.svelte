<script lang="ts">
    import type { Pose } from './model';
    import { spritesReady } from './sprites';
    import { drawSprite, fitView, sizeCanvas, spriteAt } from './draw';
    export let pose: Pose;
    export let size = 40;
    let cv: HTMLCanvasElement;
    let done: unknown = null;
    $: if(cv) { $spritesReady; const s = spriteAt(pose, pose.frames.length - 1) ?? spriteAt(pose, 0); if(s && s !== done) { done = s; const c = sizeCanvas(cv, size, size); c.clearRect(0, 0, size, size); drawSprite(c, s, fitView({ l: s.l, t: s.t, r: s.l + s.w, b: s.t + s.h }, size, size, 2, 2, 2, 4), 0, 0); } }
</script>
<canvas bind:this={cv} style="width:{size}px;height:{size}px" aria-hidden="true"></canvas>
<style>canvas { flex: none; display: block; border-radius: var(--r-chip); background: repeating-conic-gradient(var(--stage-b) 0 25%, var(--stage-a) 0 50%) 0 0 / 10px 10px; }</style>
