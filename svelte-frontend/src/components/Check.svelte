<script lang="ts">
    // The app's checkbox: a real <input> (keyboard, labels, screen readers) with a drawn SVG on top of it.
    // Everything is built around the middle of a 24 x 24 grid: the box is a true square, the tick is two 45 degree
    // strokes (short : long = 1 : 2) whose left/right and top/bottom margins are equal.
    // The drawing follows the input's own :checked state, so it can never disagree with it; turning off is the
    // same movement backwards, and clicking half-way simply turns it around.
    import { playCheck } from '../animcheck';

    export let id: string | undefined = undefined;
    export let name: string | undefined = undefined;
    export let checked = false;
    export let disabled = false;
    export let tabindex: number | undefined = undefined;
    export let el: HTMLInputElement | null = null;
</script>

<span class="ck">
    <input bind:this={el} type="checkbox" {id} {name} {disabled} {tabindex} bind:checked on:change={() => playCheck(el)} on:change on:input />
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect class="box" x="2" y="2" width="20" height="20" rx="6" />
        <rect class="hole" x="3.75" y="3.75" width="16.5" height="16.5" rx="4.25" />
        <g class="tick">
            <!-- both strokes start in the corner of the tick and open to the two ends together -->
            <path d="M10.2 15.6 6.6 12" pathLength="1" />
            <path d="M10.2 15.6 17.4 8.4" pathLength="1" />
        </g>
    </svg>
</span>

<style>
    .ck {
        position: relative;
        display: inline-block;
        flex: none;
        width: var(--ck);
        height: var(--ck);
        vertical-align: middle;
        line-height: 0;
    }
    input {
        position: absolute;
        inset: 0;
        z-index: 1;
        width: 100%;
        height: 100%;
        min-height: 0;
        margin: 0;
        padding: 0;
        opacity: 0;
        cursor: pointer;
    }
    input:disabled { cursor: default; }
    svg {
        display: block;
        width: 100%;
        height: 100%;
        overflow: visible;
        border-radius: 25%;
        transition: transform 220ms var(--glide);
    }
    input:focus-visible + svg { outline: 2px solid var(--accent-line); outline-offset: 2px; }
    input:disabled + svg { opacity: 0.4; }

    /* ---- drawing, and the way back to "off" ---- */
    .box { fill: var(--ck-line); transition: fill 0.12s linear 0.1s; }
    .hole { fill: var(--ck-face); transform-origin: 12px 12px; transition: transform 0.24s var(--glide) 0.09s; }
    .tick { opacity: 0; transition: opacity 0s linear 0.1s; }
    path {
        fill: none;
        stroke: #fff;
        stroke-width: 2.8;
        stroke-linecap: round;
        stroke-linejoin: round;
        stroke-dasharray: 1 2;
        stroke-dashoffset: 1;
        transition: stroke-dashoffset 0.11s cubic-bezier(0.7, 0, 0.8, 0.4);
    }

    /* ---- on: blue closes in from all four sides, then the tick opens from its corner ---- */
    input:checked + svg .box { fill: var(--ck-on); transition: fill 0.1s linear; }
    input:checked + svg .hole { transform: scale(0); transition: transform 0.14s cubic-bezier(0.4, 0, 0.5, 1); }
    input:checked + svg .tick { opacity: 1; transition: opacity 0s linear 0.1s; }
    input:checked + svg path { stroke-dashoffset: 0; transition: stroke-dashoffset 0.26s var(--glide) 0.1s; }

    /* ---- the whole box: sinks while pressed, opens to full size when it turns on, one short squeeze when it turns off ---- */
    @media (hover: hover) and (pointer: fine) {
        input:enabled:hover + svg { transform: scale(1.06); }
    }
    input:enabled:active + svg, :global(.frame-container:active) .ck svg {
        transform: scale(0.86);
        transition-duration: 60ms;
    }
    /* .ck-play-on / .ck-play-off are set by animcheck.ts for one run */
    :global(input.ck-play-on) + svg { animation: ck-pop-on 0.32s var(--glide) var(--ck-delay, 0ms) both; }
    :global(input.ck-play-off) + svg { animation: ck-pop-off 0.26s var(--ease-std) var(--ck-delay, 0ms) both; }
    @keyframes ck-pop-on {
        0%   { transform: scale(0.84); }
        100% { transform: scale(1); }
    }
    @keyframes ck-pop-off {
        0%   { transform: scale(1); }
        40%  { transform: scale(0.92); }
        100% { transform: scale(1); }
    }

    @media (prefers-reduced-motion: reduce) {
        svg, .box, .hole, .tick, path,
        input:checked + svg .box, input:checked + svg .hole, input:checked + svg .tick, input:checked + svg path { transition: none; }
        :global(input.ck-play-on) + svg, :global(input.ck-play-off) + svg { animation: none; }
    }
</style>
