<script lang="ts">
    import Check from './Check.svelte';
    import { onMount } from 'svelte';
    import type { SpriteFrameData } from '../spriteframedata';
    import { AnimationController } from '../animationcontroller';
    import { spriteframes, spritesheet_map } from '../stores';
    import Icon from './Icon.svelte';
    import { tick } from 'svelte';
    import { playCheck } from '../animcheck';
    import { noteOf } from '../notes';
    import { recordHistory } from '../history';
    let frameCanvas: HTMLCanvasElement;
    let frameDiv: HTMLDivElement;
    export let frameInfo: SpriteFrameData;
    // the grid decides what a click means (toggle, Shift range, Range mode); see workspace/FrameGrid.svelte
    export let onPick: (e: MouseEvent | KeyboardEvent) => void;
    export let onHover: (inside: boolean) => void = () => {};
    export let rangeSelectionMode: boolean;
    // range preview: '' | 'start' (anchor of the range) | 'in' (would be changed) ; rangeAction = what the range does
    export let rangeState: '' | 'start' | 'in' = '';
    export let rangeAction: 'select' | 'deselect' = 'select';
    // position of this frame inside its animation (1-based), as the preview and the XML count it
    export let animIndex = 0;
    // the picture is framed on what is visible in its whole animation (not on empty canvas), so cels are
    // large and all frames of one animation share one scale
    export let view: { l: number; t: number; r: number; b: number } | null = null;
    // the coloured line under the frames: starts at the first frame of a run and connects to the next one
    export let runStart = true;
    export let runEnd = true;

    const spriteframesize = 260;   // canvas pixels; the cel scales it to its size
    let showImage = false;

    // the card toggles the checkbox from code (no 'change' event), so play its animation here
    let checkEl: HTMLInputElement;
    let prevSelected: boolean | null = null;
    $: if(frameInfo.selected !== prevSelected) {
        const first = prevSelected === null;
        prevSelected = frameInfo.selected;
        if(!first) tick().then(() => playCheck(checkEl));
    }

    // visible (trimmed) size = the rect that gets packed; original = frameWidth/frameHeight
    $: shownW = frameInfo.rect.width;
    $: shownH = frameInfo.rect.height;
    $: wasTrimmed = frameInfo.frameRect.frameWidth !== shownW || frameInfo.frameRect.frameHeight !== shownH;

    let animController: AnimationController;
    onMount(()=>{
        const obs = new IntersectionObserver(async (entries, observer)=>{
            const canv = entries[0];
            if(canv.isIntersecting && canv.intersectionRatio >= 0.20)
            {
                if(!showImage)
                {
                    // showing image
                    await loadImage();
                }
            }
            else
            {
                showImage = false;
            }
        }, {
            root: document.getElementById('sprite-frames'),
            rootMargin: "0px",
            threshold: [0.1, 0.2] // [0.25, 0.5, 0.75]
        });
        obs.observe(frameDiv);


        // set up animation controller to draw the frame
        animController = new AnimationController(frameCanvas.getContext('2d'));
    });

    $: {
        if(showImage && frameInfo._changed)
        {
            loadImage().then(()=>{});
            frameInfo._changed = false;
        }

        if(frameDiv)
        {
            if(frameInfo.selected)
            {
                frameDiv.classList.add('frame-selected');
            }
            else
            {
                frameDiv.classList.remove('frame-selected');
            }
        }
    }

    // the animation got larger / smaller frames: draw again with the new framing
    $: viewKey = view ? [ view.l, view.t, view.r, view.b ].join() : '';
    let drawnKey = '';
    $: if(showImage && viewKey !== drawnKey) loadImage();

    async function loadImage() {
        drawnKey = viewKey;
        if(!(await animController.initFrames([ frameInfo ]))) return;
        animController.clearCanvas();
        const v = view ?? { l: 0, t: 0, r: frameInfo.frameRect.frameWidth, b: frameInfo.frameRect.frameHeight };
        const w = Math.max(1, v.r - v.l), h = Math.max(1, v.b - v.t);
        const k = Math.min(4, spriteframesize * 0.84 / Math.max(w, h));
        animController.animationScale = k;
        animController.originX = (spriteframesize - w * k) / 2 - v.l * k;
        animController.originY = (spriteframesize - h * k) / 2 - v.t * k;
        animController.drawImage(animController.curImgs[0], frameInfo, false);
        showImage = true;
    }

    function handleClick(e: MouseEvent)
    {
        onPick(e);
    }
    function handleKey(e: KeyboardEvent)
    {
        if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(e); }
    }

    function onDelete(sprframe: SpriteFrameData)
    {
        const ind = $spriteframes.indexOf(sprframe);
        if(ind !== -1)
        {
            recordHistory('Delete frame');   // so Undo brings this frame back (and not the step before it)
            $spriteframes.splice(ind, 1);
            spriteframes.set($spriteframes);

            if(frameInfo.type === 'spritesheet_frame')
            {
                const hash = frameInfo.spritesheetId;
                const [spshdata, count] = $spritesheet_map.get(hash);
                const newCount = count - 1;
                if(newCount > 0)
                {
                    spritesheet_map.update((prev) => {
                        prev.set(hash, [spshdata, newCount])
                        return prev;
                    });
                }
                else
                {
                    spritesheet_map.update((prev) => {
                        prev.delete(hash);
                        return prev;
                    });
                }
            }
        }
        else
        {
            console.log("[ERROR] Could not find element: " + sprframe);
        }
    }
</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<div
    on:click={handleClick}
    on:keydown={handleKey}
    on:pointerenter={() => onHover(true)}
    on:pointerleave={() => onHover(false)}
    bind:this={frameDiv}
    class="frame-container frame-selected"
    class:range-start={rangeState === 'start'}
    class:range-in={rangeState === 'in'}
    class:range-desel={rangeAction === 'deselect'}
    class:picking={rangeSelectionMode}
    role="button"
    tabindex="0"
    aria-pressed={frameInfo.selected}
    title={frameInfo.animationPrefix}
    data-note={noteOf(frameInfo.animationPrefix)}
    class:run-start={runStart}
    class:run-end={runEnd}
>
    <div class="frame-preview">
        <canvas style="display: {(showImage) ? 'block' : 'none'};" width="{spriteframesize}px" height="{spriteframesize}px" bind:this={frameCanvas}>
            Rendering Error!
            Please use a browser that supports canvas rendering! (like Chrome or Firefox)
        </canvas>
        <span class="frame-check" class:on={frameInfo.selected}><Check bind:el={checkEl} name="selected-chkbox" checked={frameInfo.selected} tabindex={-1} /></span>
        <button type="button" class="frame-delete" title="Delete frame" aria-label="Delete frame" on:click|stopPropagation={()=>{ onDelete(frameInfo) }}>
            <Icon name="trash" size={17} />
        </button>
    </div>
    <span class="run" aria-hidden="true"></span>
    <p class="frame-name" title="Animation prefix {frameInfo.animationPrefix}, frame {animIndex}"><span class="nm">{frameInfo.animationPrefix}</span>{#if animIndex}<span class="anim-idx num">{animIndex}</span>{/if}</p>
    <p class="frame-size num" title={wasTrimmed ? `Packed size after trimming. Original canvas: ${frameInfo.frameRect.frameWidth} x ${frameInfo.frameRect.frameHeight}` : 'Packed size'}>{shownW} &times; {shownH}</p>
</div>

<style>
    .frame-container {
        position: relative;
        display: flex;
        flex-direction: column;
        min-width: 0;
        contain: layout style;   /* a change inside one card never makes the others lay out again */
        border-radius: var(--r-cel);
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        transition: transform var(--dur-press) var(--glide);
    }
    .frame-container:active { transform: scale(0.975); transition-duration: 60ms; }
    .frame-container:focus-visible { outline: none; }
    .frame-container:focus-visible .frame-preview { outline: 2px solid var(--accent-line); outline-offset: 3px; }

    /* the cel: the only surface in the grid */
    .frame-preview {
        position: relative;
        flex: none;
        width: 100%;
        aspect-ratio: 1 / 1;
        border-radius: var(--r-cel);
        background-color: var(--cel);
        overflow: hidden;
        transition: box-shadow var(--dur-hover) var(--ease-std), background-color var(--dur-hover) var(--ease-std);
    }
    .frame-preview canvas { width: 100%; height: 100%; }
    @media (hover: hover) {
        .frame-container:not(.picking):hover .frame-preview { box-shadow: 0 0 0 2px var(--border-strong); }
    }
    .frame-selected .frame-preview,
    .frame-container.frame-selected:hover .frame-preview {
        box-shadow: 0 0 0 3px var(--accent-line);
        background-image: linear-gradient(var(--accent-soft), var(--accent-soft));
    }

    /* the animation line: one colour per direction; frames that belong together are joined across the gap */
    .run {
        height: 4px;
        margin: 9px 0 6px;
        background: var(--note);
        width: calc(100% + var(--grid-gap, 12px) + 1px);   /* 1px over: no hairline where two frames meet */
    }
    .run-start .run { border-radius: 4px 0 0 4px; }
    .run-end .run { width: 100%; border-radius: 0 4px 4px 0; }
    .run-start.run-end .run { border-radius: 4px; }

    .frame-name {
        display: flex;
        align-items: baseline;
        gap: 6px;
        margin: 0;
        font-size: 0.88rem;
        line-height: 1.25;
        color: var(--text-muted);
    }
    .run-start .frame-name { color: var(--text); font-weight: 600; }
    .nm { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .anim-idx { flex: none; font-weight: 400; color: var(--text-muted); }
    .frame-size { margin: 1px 0 0; font-size: 0.76rem; line-height: 1.3; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* range preview: the anchor gets a "Start" tag, the frames the range would change get a dashed ring.
       Red when the range deselects. */
    .frame-container.picking { cursor: crosshair; }
    .frame-container.range-in .frame-preview,
    .frame-container.range-start .frame-preview {
        outline: 2px dashed var(--range-c, var(--accent-line));
        outline-offset: 2px;
    }
    .frame-container.range-in .frame-preview { background-image: linear-gradient(var(--accent-soft), var(--accent-soft)); }
    .frame-container.range-desel { --range-c: var(--danger); }
    .frame-container.range-start::after {
        content: 'Start';
        position: absolute;
        left: 50%;
        top: -10px;
        transform: translateX(-50%);
        padding: 2px 9px;
        border-radius: var(--r-pill);
        background: var(--accent);
        color: var(--accent-contrast);
        font: 600 0.72rem/1.4 var(--font-ui);
        pointer-events: none;
        z-index: 2;
        animation: tag-in 200ms var(--glide);
    }
    @keyframes tag-in { from { opacity: 0; transform: translate(-50%, 6px); } }
    @media (prefers-reduced-motion: reduce) { .frame-container.range-start::after { animation: none; } }
    .frame-container.range-desel.range-start::after { background: var(--danger); color: var(--bg); }

    /* the whole cel is the click target; the checkbox only shows the state, so it steps back until it is on */
    .frame-check {
        position: absolute;
        top: 9px;
        left: 9px;
        z-index: 1;
        --ck: 21px;
        margin: 0;
        pointer-events: none;
        opacity: 0.7;
        transition: opacity var(--dur-hover) var(--ease-std) 0.2s;   /* fades back only after the tick has gone */
    }
    .frame-container:hover .frame-check { opacity: 1; transition-delay: 0s; }
    .frame-check.on, .frame-container:hover .frame-check.on { opacity: 1; transition-delay: 0s; }

    /* delete: just the icon. Mouse: appears with the pointer. Touch: always there, quiet. */
    .frame-delete.frame-delete {
        position: absolute;
        top: 3px;
        right: 3px;
        z-index: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 34px;
        height: 34px;
        min-height: 34px;
        padding: 0;
        border-radius: 10px;
        background: transparent;
        color: var(--text-muted);
        opacity: 0;
        transition: opacity var(--dur-hover) var(--ease-std), color var(--dur-hover) var(--ease-std), background-color var(--dur-hover) var(--ease-std), transform var(--dur-press) var(--glide);
    }
    .frame-container:hover .frame-delete, .frame-delete.frame-delete:focus-visible { opacity: 1; }
    .frame-delete.frame-delete:enabled:hover,
    .frame-delete.frame-delete:enabled:active { color: var(--danger); background: var(--danger-soft); }
    @media (pointer: coarse) {
        .frame-delete.frame-delete { opacity: 0.6; width: 38px; height: 38px; }
    }
</style>
