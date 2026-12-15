<script lang="ts">
    import { onMount } from 'svelte';
    import type { SpriteFrameData } from '../spriteframedata';
    import { AnimationController } from '../animationcontroller';
    import { spriteframes, spritesheet_map } from '../stores';
    import Icon from './Icon.svelte';
    import { tick } from 'svelte';
    import { playCheck } from '../animcheck';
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

    let spriteframesize = 120;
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

    async function loadImage() {
        if(!(await animController.initFrames([ frameInfo ]))) return;
        animController.clearCanvas();
        animController.animationScale = spriteframesize/Math.max(frameInfo.frameRect.frameWidth, frameInfo.frameRect.frameHeight);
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
>
    <input bind:this={checkEl} class="frame-check" type="checkbox" name="selected-chkbox" id="selected-chkbox" checked={frameInfo.selected} tabindex="-1" />
    <button type="button" class="frame-delete" title="Delete frame" aria-label="Delete frame" on:click|stopPropagation={()=>{ onDelete(frameInfo) }}>
        <Icon name="trash" size={15} />
    </button>
    <div class="frame-preview" style="width: 100%; max-width: {spriteframesize}px; aspect-ratio: 1 / 1;">
        <canvas style="display: {(showImage) ? 'block' : 'none'};" width="{spriteframesize}px" height="{spriteframesize}px" bind:this={frameCanvas}>
            Rendering Error!
            Please use a browser that supports canvas rendering! (like Chrome or Firefox)
        </canvas>
    </div>
    <p class="frame-name" title="Animation prefix {frameInfo.animationPrefix}, frame {animIndex}">{frameInfo.animationPrefix}{#if animIndex}<span class="anim-idx">#{animIndex}</span>{/if}</p>
    <p class="frame-size" title="Packed size{wasTrimmed ? ' (after trim) / original size' : ''}">{#if wasTrimmed}Trimmed: {shownW} &times; {shownH} px<span class="frame-orig">Original: {frameInfo.frameRect.frameWidth} &times; {frameInfo.frameRect.frameHeight} px</span>{:else}{shownW} &times; {shownH} px{/if}</p>
</div>

<style>
    .frame-container {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        min-width: 0;
        padding: 36px 6px 6px;
        border: 1px solid var(--outline);
        border-radius: var(--r-window);
        background-color: var(--surface);
        transition: transform var(--dur-hover) var(--ease-spring), box-shadow var(--dur-hover) var(--ease-std), background-color var(--dur-hover) var(--ease-std);
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
    }

    @media (hover: hover) {
        .frame-container:hover { transform: translateY(-3px) rotate(-0.6deg); border-color: var(--border-strong); }
    }
    .frame-container:active { transform: translateY(2px) scale(0.985); }

    .frame-container:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
    }

    .frame-selected {
        background-color: var(--surface-3);
        border-color: var(--accent);
        box-shadow: inset 0 0 0 1px var(--accent);
    }

    /* range preview: the anchor gets a "Start" tag, the frames the range would change get a dashed ring.
       Red-tinted when the range deselects. */
    .frame-container.picking { cursor: crosshair; }
    .frame-container.range-in,
    .frame-container.range-start {
        outline: 2px dashed var(--range-c, var(--accent));
        outline-offset: 2px;
    }
    .frame-container.range-in { background-color: var(--accent-soft); }
    .frame-container.range-desel { --range-c: var(--danger); }
    .frame-container.range-start::after {
        content: 'Start';
        position: absolute;
        left: 50%;
        top: -10px;
        transform: translateX(-50%);
        padding: 1px 8px;
        border-radius: var(--r-pill);
        background: var(--range-c, var(--accent));
        color: var(--accent-contrast);
        font: 600 0.66rem/1.5 var(--font-ui);
        letter-spacing: 0.04em;
        pointer-events: none;
        z-index: 2;
    }
    .frame-container.range-desel.range-start::after { color: #fff; }

    .frame-preview {
        flex: none;
        border-radius: var(--radius-sm);
        background-color: var(--checker-a);
        background-image:
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%),
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%);
        background-size: 16px 16px;
        background-position: 0 0, 8px 8px;
        overflow: hidden;
    }

    .frame-preview canvas {
        width: 100%;
        height: 100%;
    }

    /* the whole card is the click target; the checkbox is just the state indicator */
    .frame-check {
        position: absolute;
        top: 9px;
        left: 10px;
        z-index: 1;
        --ck: 22px;
        margin: 0;
        pointer-events: none;
    }

    /* delete: a small, calm icon button. Neutral at rest (it no longer shouts in red on every card),
       red only when you point at it or press it. Soft vertical gradient like the other buttons. */
    .frame-delete.frame-delete {
        position: absolute;
        top: 7px;
        right: 7px;
        z-index: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        min-height: 28px;
        padding: 0;
        border-radius: 7px;
        border: 1px solid var(--outline);
        background-color: var(--surface);
        background-image: var(--btn-grad);
        color: var(--text-muted);
        box-shadow: var(--shadow-1);
        opacity: 0.85;
        transition:
            transform var(--dur-press) var(--ease-std),
            background-color var(--dur-hover) var(--ease-std),
            color var(--dur-hover) var(--ease-std),
            border-color var(--dur-hover) var(--ease-std),
            opacity var(--dur-hover) var(--ease-std);
    }
    .frame-container:hover .frame-delete { opacity: 1; }
    .frame-delete.frame-delete:enabled:hover,
    .frame-delete.frame-delete:focus-visible,
    .frame-delete.frame-delete:enabled:active {
        opacity: 1;
        color: var(--danger);
        border-color: var(--btn-danger-edge);
        background-color: var(--btn-danger-face);
        background-image: var(--btn-grad-danger);
    }
    /* touch: a bigger target, same look */
    :global(html[data-device="phone"]) .frame-delete.frame-delete,
    :global(html[data-device="tablet"]) .frame-delete.frame-delete,
    :global(html[data-layout="phone"]) .frame-delete.frame-delete { width: 32px; height: 32px; min-height: 32px; opacity: 1; }

    .frame-size {
        width: 100%;
        margin: -4px 0 0;
        font-size: 0.72rem;
        color: var(--text-muted);
        text-align: center;
        line-height: 1.25;
    }

    .frame-orig {
        display: block;
    }

    .anim-idx { margin-left: 6px; font-family: var(--font-mono); font-size: 0.85em; color: var(--text-muted); }
    .frame-name {
        width: 100%;
        margin: 0;
        font-size: 0.85rem;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
</style>
