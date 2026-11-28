<script lang="ts">
    import { AnimationController } from '../animationcontroller';
    import { onMount, tick } from "svelte";
    import Icon from "../components/Icon.svelte";
    import type { SpriteFrameData } from "../spriteframedata";
    import { spriteframes } from '../stores'
    import { persisted } from '../persist';

    // the preview is live while `active` (dialog open, or the docked window visible)
    export let active = false;
    // id prefix so two previews (dialog + docked window) never share element ids
    export let idp = '';
    // each place remembers its own Controls open/closed state
    export let controlsKey = 'animControlsOpen';
    export let controlsDefault = typeof window === 'undefined' || (window.innerWidth >= 640 && window.innerHeight > 480);
    // docked windows have less room: smaller strip
    export let compact = false;

    let canvasElement:HTMLCanvasElement = null;
    let stageElement:HTMLDivElement = null;

    let selectedOption: string;
    
    let prefixes = new Map<string, SpriteFrameData[]>();
    let prefixArray = [];

    let animController:AnimationController = null;
    // the controls panel (prefix / FPS / scale) is collapsible and remembers its state
    const controlsOpen = persisted<boolean>(controlsKey, controlsDefault);
    let stripFrames: SpriteFrameData[] = [];
    let curIdx = 0;
    let stripElement: HTMLDivElement = null;

    onMount(()=>{
        animController = new AnimationController(canvasElement.getContext('2d'));
        animController.onFrame = (i) => { curIdx = i; };
        // keep the preview fitted when the window rotates / resizes while it is open
        let ro: ResizeObserver | null = null;
        if(typeof ResizeObserver !== 'undefined')
        {
            ro = new ResizeObserver(() => { if(active) { fitCanvasToStage(); redraw(); } });
            ro.observe(stageElement);
        }
        return () => { ro && ro.disconnect(); };
    });

    // react only to the dialog opening / closing (never to animController changes: loadPrefix assigns it)
    let wasShown = false;
    $: onShownChange(active, animController);
    function onShownChange(shown: boolean, _c: unknown = null)
    {
        if(shown === wasShown || animController === null) return;
        wasShown = shown;
        if(shown)
        {
            animController.clearCanvas();
            // the dialog has to be laid out before we can measure the stage
            tick().then(() => requestAnimationFrame(() => { if(!prefixArray.includes(selectedOption)) selectedOption = prefixArray[0]; fitCanvasToStage(); loadPrefix(selectedOption); }));
        }
        else
        {
            animController.stopAnimation();
            stripFrames = [];
            loadedSig = '';
            loadedPrefix = null;
        }
    }

    $: {
        if(active)
        {
            prefixes = new Map();
            prefixArray = [];
            for(let spr of $spriteframes)
            {
                if(!prefixes.has(spr.animationPrefix))
                {
                    prefixes.set(spr.animationPrefix, [ spr ]);
                }
                else
                {
                    let frames = prefixes.get(spr.animationPrefix);
                    prefixes.set(spr.animationPrefix, [ ...frames, spr ]);
                }
                
            }
            for(let k of prefixes.keys())
            {
                prefixArray = [ ...prefixArray, k ];
            }
        }
    }

    // the prefix that is on screen; switching the dropdown reloads right away
    let loadedPrefix: string | null = null;
    $: if(active && wasShown && animController && selectedOption !== undefined && loadedPrefix !== null && selectedOption !== loadedPrefix)
    {
        if(reloadTimer) { clearTimeout(reloadTimer); reloadTimer = null; }
        loadPrefix(selectedOption);
    }

    // live: frames edited / reordered / re-prefixed while visible -> reload (debounced, only when the set changed)
    let loadedSig = '';
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    function sigOf(frames: SpriteFrameData[] | undefined)
    {
        return (frames || []).map((f) => f.sprId + ':' + f.rect.x + ',' + f.rect.y + ',' + f.rect.width + ',' + f.rect.height + ':' + f.frameRect.frameX + ',' + f.frameRect.frameY + ':' + (f.transform.flipX ? 1 : 0) + (f.transform.flipY ? 1 : 0)).join('|');
    }
    $: if(active && wasShown && animController)
    {
        if(selectedOption === undefined || !prefixArray.includes(selectedOption)) selectedOption = prefixArray[0];
        const sig = sigOf(prefixes.get(selectedOption));
        if(sig !== loadedSig)
        {
            if(reloadTimer) clearTimeout(reloadTimer);
            reloadTimer = setTimeout(() => { reloadTimer = null; if(active && sigOf(prefixes.get(selectedOption)) !== loadedSig) loadPrefix(selectedOption); }, 200);
        }
    }

    // size the drawing buffer to the preview area so the canvas never overflows the dialog
    // (display only: the real image size and the exported data are never touched)
    function fitCanvasToStage()
    {
        if(canvasElement && stageElement && stageElement.clientWidth > 0 && stageElement.clientHeight > 0)
        {
            if(canvasElement.width !== stageElement.clientWidth) canvasElement.width = stageElement.clientWidth;
            if(canvasElement.height !== stageElement.clientHeight) canvasElement.height = stageElement.clientHeight;
        }
    }

    // after the buffer was resized the canvas is blank: draw the current frame again
    function redraw()
    {
        if(animController && !animController.isPlaying && animController.curFrames.length > 0) animController.showFrame(animController.curFrameIndex);
    }

    // scale so that the biggest frame fits the stage (never enlarges above 100%); preview only
    function fitScale()
    {
        if(!animController || !stageElement || animController.curFrames.length === 0) return;
        let w = 1, h = 1;
        for(const f of animController.curFrames) { w = Math.max(w, f.frameRect.frameWidth || f.rect.width); h = Math.max(h, f.frameRect.frameHeight || f.rect.height); }
        const k = Math.min(1, (stageElement.clientWidth - 16) / w, (stageElement.clientHeight - 16) / h);
        animController.animationScale = Math.max(0.01, Math.floor(k * 100) / 100);
        redraw();
        animController = animController;
    }

    async function loadPrefix(prefix: string)
    {
        if(!animController) return;
        animController.stopAnimation();
        const frames = prefixes.get(prefix) || [];
        loadedSig = sigOf(frames);
        loadedPrefix = prefix;
        stripFrames = [];
        curIdx = 0;
        if(frames.length > 0)
        {
            // a newer load (another prefix) won the race: leave everything to it
            if(!(await animController.initFrames(frames))) return;
            stripFrames = frames; // after the images are loaded, so the thumbnails can be drawn
            fitScale();
            animController.showFrame(0);
        }
        animController = animController;
    }

    async function togglePlay()
    {
        if(!animController) return;
        if(animController.isPlaying)
        {
            animController.pause();
        }
        else
        {
            if(animController.curFrames.length === 0) await loadPrefix(selectedOption);
            if(animController.curFrames.length > 0) animController.play();
        }
        animController = animController; // update ui
    }

    function pickFrame(i: number)
    {
        if(!animController) return;
        animController.pause();
        animController.showFrame(i);
        curIdx = animController.curFrameIndex;
        animController = animController;
    }

    // small picture of each frame for the strip (display only)
    function thumb(node: HTMLCanvasElement, args: { frame: SpriteFrameData, ctrl: AnimationController, index: number })
    {
        function paint(a: typeof args)
        {
            const img = a.ctrl && a.ctrl.curImgs[a.index];
            const r = a.frame.rect;
            if(!img || !r.width || !r.height) return;
            const k = Math.min(1, 64 / Math.max(r.width, r.height));
            node.width = Math.max(1, Math.round(r.width * k));
            node.height = Math.max(1, Math.round(r.height * k));
            const c = node.getContext('2d');
            c.clearRect(0, 0, node.width, node.height);
            if(a.frame.transform.flipX || a.frame.transform.flipY)
            {
                c.translate(a.frame.transform.flipX ? node.width : 0, a.frame.transform.flipY ? node.height : 0);
                c.scale(a.frame.transform.flipX ? -1 : 1, a.frame.transform.flipY ? -1 : 1);
            }
            c.drawImage(img, r.x, r.y, r.width, r.height, 0, 0, node.width, node.height);
        }
        paint(args);
        return { update(a: typeof args) { paint(a); } };
    }

    // keep the selected strip item in view after taps / prefix changes (not while playing: no scroll fighting)
    $: if(stripElement && animController && !animController.isPlaying)
    {
        const el = stripElement.querySelector<HTMLElement>(`[data-i="${curIdx}"]`);
        if(el) stripElement.scrollTo({ left: el.offsetLeft - (stripElement.clientWidth - el.clientWidth) / 2, behavior: 'auto' });
    }
</script>

<div class="anim-layout" class:compact>
        <div class="stage" bind:this={stageElement}>
            <canvas bind:this={canvasElement}></canvas>
            <!-- which animation prefix is on screen: always visible, also when Controls is collapsed -->
            {#if loadedPrefix !== null && stripFrames.length}<span class="now-prefix" title={'Playing prefix: ' + loadedPrefix}>{loadedPrefix} <span class="np-n">{stripFrames.length}f</span></span>{/if}
        </div>

        <!-- frame strip: swipe sideways, tap a frame to look at it -->
        <div class="strip" bind:this={stripElement} role="listbox" aria-label="Frames of this animation">
            {#each stripFrames as fr, i (fr.sprId)}
                <button type="button" class="strip-item btn-flat" class:on={i === curIdx} data-i={i} role="option" aria-selected={i === curIdx} aria-label={'Frame ' + (i + 1)} on:click={() => pickFrame(i)}>
                    <canvas use:thumb={{ frame: fr, ctrl: animController, index: i }}></canvas>
                    <span>{i + 1}</span>
                </button>
            {/each}
        </div>

        <div class="transport">
            <button type="button" aria-label="Previous frame" disabled={stripFrames.length < 2} on:click={() => pickFrame(curIdx - 1)}><Icon name="chevron-left" /></button>
            <button class="btn-primary play-btn" disabled={stripFrames.length < 1} on:click={togglePlay}>
                <Icon name={(animController?.isPlaying) ? 'stop' : 'play'} />
                { (animController?.isPlaying) ? 'Pause' : 'Play' }
            </button>
            <button type="button" aria-label="Next frame" disabled={stripFrames.length < 2} on:click={() => pickFrame(curIdx + 1)}><Icon name="chevron-right" /></button>
            <span class="pos">{stripFrames.length ? curIdx + 1 : 0} / {stripFrames.length}</span>
            <button type="button" class="ctl-toggle" aria-expanded={$controlsOpen} aria-controls="{idp}anim-controls" on:click={() => controlsOpen.update((v) => !v)}>
                <Icon name={$controlsOpen ? 'chevron-down' : 'chevron-up'} /> <span>Controls</span>
            </button>
        </div>

        <div class="ctl-wrap" class:open={$controlsOpen} aria-hidden={!$controlsOpen}>
        <div id="{idp}anim-controls" class="anim-view-container">
            <label class="field grow" for="{idp}anim-prefix">
                <span>Animation Prefix</span>
                <select name="anim-prefix" id="{idp}anim-prefix" bind:value={selectedOption}>
                    {#each prefixArray as prefix (prefix)}
                        <option value="{prefix}">{prefix}</option>
                    {/each}
                </select>
            </label>
            {#if animController}
                <label class="field" for="{idp}fps">
                    <span>FPS</span>
                    <input type="number" name="fps" id="{idp}fps" min="1" max="120" bind:value={animController.fps} />
                </label>
                <label class="field" for="{idp}anim-scale">
                    <span>Preview scale</span>
                    <input type="number" name="anim-scale" id="{idp}anim-scale" min="0.01" max="4" bind:value={animController.animationScale} step="0.01" on:change={redraw} />
                </label>
                <button type="button" on:click={fitScale}>Fit</button>
            {/if}
        </div>
        </div>
    </div>

<style>
    .anim-layout {
        display: flex;
        flex-direction: column;
        gap: 12px;
        flex: 1 1 auto;
        min-height: 0;
    }

    .anim-view-container {
        flex: none;
        display: flex;
        flex-wrap: wrap;
        align-items: flex-end;
        gap: 10px 14px;
    }

    .field {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .field span {
        font-size: 0.8rem;
        color: var(--text-muted);
    }

    .field.grow {
        flex: 1 1 200px;
        min-width: 0;
    }

    .field input {
        width: 110px;
    }

    .play-btn {
        display: inline-flex;
        align-items: center;
        gap: 8px;
    }

    .stage {
        position: relative;
        flex: 1 1 auto;
        min-height: 120px;
        overflow: hidden;
        border: 1px solid var(--border);
        border-radius: var(--radius);
        background-color: var(--checker-a);
        background-image:
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%),
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%);
        background-size: 20px 20px;
        background-position: 0 0, 10px 10px;
    }

    .stage canvas {
        position: absolute;
        inset: 0;
        display: block;
    }

    .strip {
        flex: none;
        display: flex;
        gap: 6px;
        overflow-x: auto;
        overflow-y: hidden;
        overscroll-behavior-x: contain;   /* sideways swipes stay inside the strip */
        touch-action: pan-x;
        -webkit-overflow-scrolling: touch;
        scroll-snap-type: x proximity;
        padding: 2px 2px 6px;
        min-height: 78px;
    }
    .strip-item {
        flex: none;
        scroll-snap-align: center;
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
        width: 72px; height: 72px; padding: 3px; min-height: 0;
        border: 2px solid var(--border);
        border-radius: var(--radius-sm);
        background: var(--surface);
    }
    .strip-item.on { border-color: var(--accent); background: var(--accent-soft); }
    .strip-item canvas { position: static; max-width: 100%; max-height: 48px; width: auto; height: auto; image-rendering: auto; }
    .strip-item span { font-size: 0.68rem; color: var(--text-muted); }
    .transport { flex: none; display: flex; align-items: center; gap: 8px; }
    .transport > button:not(.play-btn):not(.ctl-toggle) { width: 44px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
    .transport .play-btn { flex: 0 0 auto; min-width: 110px; justify-content: center; }
    .pos { color: var(--text-muted); font-size: 0.85rem; white-space: nowrap; }
    .ctl-toggle { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; }
    /* controls slide open / closed (height, fade and a small rise); the stage above grows / shrinks with it */
    .ctl-wrap {
        flex: none;
        display: grid;
        grid-template-rows: 0fr;
        margin-top: -12px;            /* cancels the layout gap while collapsed */
        opacity: 0;
        transform: translateY(10px);
        visibility: hidden;
        transition:
            grid-template-rows 320ms cubic-bezier(0.65, 0, 0.35, 1),
            margin-top 320ms cubic-bezier(0.65, 0, 0.35, 1),
            opacity 240ms var(--ease-std),
            transform 320ms cubic-bezier(0.65, 0, 0.35, 1),
            visibility 0s linear 320ms;
    }
    .ctl-wrap.open {
        grid-template-rows: 1fr;
        margin-top: 0;
        opacity: 1;
        transform: none;
        visibility: visible;
        transition:
            grid-template-rows 320ms cubic-bezier(0.65, 0, 0.35, 1),
            margin-top 320ms cubic-bezier(0.65, 0, 0.35, 1),
            opacity 280ms var(--ease-std) 40ms,
            transform 320ms cubic-bezier(0.65, 0, 0.35, 1),
            visibility 0s;
    }
    .ctl-wrap > .anim-view-container { min-height: 0; overflow: hidden; padding: 2px; }
    @media (prefers-reduced-motion: reduce) { .ctl-wrap, .ctl-wrap.open { transition: none; } }
    /* docked windows: shorter strip, smaller transport */
    .anim-layout.compact { gap: var(--sp-2); }
    .compact .strip { min-height: 58px; padding-bottom: 4px; }
    .compact .strip-item { width: 52px; height: 52px; }
    .compact .strip-item canvas { max-height: 32px; }
    .compact .transport .play-btn { min-width: 0; }
    .compact .ctl-wrap { margin-top: -8px; }
    .compact .ctl-wrap.open { margin-top: 0; }
    .compact .stage { min-height: 110px; }
    /* which prefix is on screen, always visible (also when Controls is collapsed) */
    .now-prefix {
        position: absolute;
        top: 8px;
        left: 8px;
        max-width: calc(100% - 16px);
        background: var(--surface);
        pointer-events: none;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding: 2px 10px;
        border: var(--line);
        border-radius: var(--r-pill);
        font-family: var(--font-mono);
        font-size: var(--fs-mono);
        color: var(--text);
    }
    .np-n { color: var(--text-muted); }
    .compact .transport { flex-wrap: wrap; row-gap: 6px; }
    .transport > button:not(.play-btn):not(.ctl-toggle) { flex: none; }
</style>
