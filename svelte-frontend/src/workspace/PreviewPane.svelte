<script lang="ts">
    import Picker from '../components/Picker.svelte';
    import { noteOf } from '../notes';
    import Check from '../components/Check.svelte';
    import { AnimationController } from '../animationcontroller';
    import { onMount, tick } from "svelte";
    import Icon from "../components/Icon.svelte";
    import type { SpriteFrameData } from "../spriteframedata";
    import { spriteframes } from '../stores'
    import { persisted } from '../persist';
    import { previewSmooth } from './workspace';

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
            ro = new ResizeObserver(() => { if(active) redraw(); });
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
            tick().then(() => requestAnimationFrame(() => { if(!prefixArray.includes(selectedOption)) selectedOption = prefixArray[0]; zoomMode = 'fit'; boxPrefix = null; fitCanvasToStage(); loadPrefix(selectedOption); }));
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

    // ---------- view: scale to fit, zoom, pan (display only: pixels, sheet layout and XML are never touched) ----------
    // `zoom` = screen pixels per sprite pixel. In 'fit' mode it follows the stage size; zoom / pan switch to 'manual'.
    let zoomMode: 'fit' | 'manual' = 'fit';
    let zoom = 1;
    let panX = 0, panY = 0;
    let cssW = 0, cssH = 0, dpr = 1;
    // box around every frame of the animation (frame canvas + drawn pixels), so the whole animation stays
    // centred on one fixed point and nothing jumps between frames
    let box = { x: 0, y: 0, w: 1, h: 1 };
    const ZOOMS = [0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32];
    const ZMIN = 0.05, ZMAX = 32;

    function measureBox(frames: SpriteFrameData[])
    {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for(const f of frames)
        {
            // only what is visible counts: empty canvas around the drawing must not make it small
            const dx = -f.frameRect.frameX, dy = -f.frameRect.frameY;
            const dw = f.transform.newWidth || f.rect.width, dh = f.transform.newHeight || f.rect.height;
            x0 = Math.min(x0, dx); y0 = Math.min(y0, dy);
            x1 = Math.max(x1, dx + dw); y1 = Math.max(y1, dy + dh);
        }
        if(!isFinite(x0)) return { x: 0, y: 0, w: 1, h: 1 };
        return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
    }

    // room kept free for the chips on top (prefix) and the zoom bar below, so the fitted sprite is never under them
    function pads()
    {
        const roomy = cssH >= 260 && cssW >= 260;
        return { x: compact ? 14 : 20, top: roomy ? 42 : 12, bottom: roomy ? 50 : 12 };
    }
    // centre of the free area (stage pixels)
    function viewCentre() { const p = pads(); return { x: cssW / 2, y: p.top + (cssH - p.top - p.bottom) / 2 }; }

    function fitZoom()
    {
        const p = pads();
        const k = Math.min((cssW - p.x * 2) / box.w, (cssH - p.top - p.bottom) / box.h);
        return Math.min(ZMAX, Math.max(ZMIN, isFinite(k) && k > 0 ? k : 1));
    }

    // match the drawing buffer to the stage in device pixels (sharp on retina screens)
    function fitCanvasToStage()
    {
        if(!canvasElement || !stageElement) return false;
        const w = stageElement.clientWidth, h = stageElement.clientHeight;
        if(w <= 0 || h <= 0) return false;
        cssW = w; cssH = h;
        dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
        const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
        if(canvasElement.width !== bw) canvasElement.width = bw;
        if(canvasElement.height !== bh) canvasElement.height = bh;
        return true;
    }

    function clampPan()
    {
        const mx = (box.w * zoom + cssW) / 2 - 32, my = (box.h * zoom + cssH) / 2 - 32;
        panX = Math.max(-mx, Math.min(mx, panX));
        panY = Math.max(-my, Math.min(my, panY));
    }

    // place the animation and draw the frame that is on screen again (same task: no blank frame, no flicker)
    function applyView()
    {
        if(!animController) return;
        if(zoomMode === 'fit') { zoom = fitZoom(); panX = 0; panY = 0; }
        clampPan();
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        animController.animationScale = zoom * dpr;
        const c = viewCentre();
        animController.originX = Math.round((c.x + panX - cx * zoom) * dpr);
        animController.originY = Math.round((c.y + panY - cy * zoom) * dpr);
        animController.smoothing = $previewSmooth;
        animController.redrawShown();
    }

    function redraw() { if(fitCanvasToStage()) applyView(); }

    // zoom keeping the point under (ax, ay) (stage pixels) where it is; default = stage centre
    function zoomTo(z: number, ax = viewCentre().x, ay = viewCentre().y)
    {
        z = Math.min(ZMAX, Math.max(ZMIN, z));
        const k = z / zoom;
        const c = viewCentre();
        panX = ax - c.x - (ax - c.x - panX) * k;
        panY = ay - c.y - (ay - c.y - panY) * k;
        zoom = z;
        zoomMode = 'manual';
        applyView();
    }
    function zoomIn() { zoomTo(ZOOMS.find((z) => z > zoom * 1.08) ?? ZMAX); }
    function zoomOut() { zoomTo([...ZOOMS].reverse().find((z) => z < zoom * 0.93) ?? ZMIN); }
    function fitView() { zoomMode = 'fit'; applyView(); }
    function actualSize() { panX = 0; panY = 0; zoom = 1; zoomMode = 'manual'; applyView(); }
    $: zoomPct = Math.round(zoom * 100);
    $: applySmooth($previewSmooth);
    function applySmooth(on: boolean) { if(animController) { animController.smoothing = on; animController.redrawShown(); } }

    // drag to pan, pinch / wheel to zoom, double-click / double-tap to switch Fit <-> 100%
    const pointers = new Map<number, { x: number, y: number }>();
    let pinch: { d: number, z: number } | null = null;
    function local(e: PointerEvent | WheelEvent | MouseEvent)
    {
        const r = stageElement.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function onPointerDown(e: PointerEvent)
    {
        if(!stripFrames.length || (e.target as HTMLElement).closest('.stage-ui')) return;
        stageElement.setPointerCapture?.(e.pointerId);
        pointers.set(e.pointerId, local(e));
        if(pointers.size === 2)
        {
            const [a, b] = [...pointers.values()];
            pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: zoom };
        }
    }
    function onPointerMove(e: PointerEvent)
    {
        const prev = pointers.get(e.pointerId);
        if(!prev) return;
        const p = local(e);
        pointers.set(e.pointerId, p);
        if(pointers.size >= 2 && pinch)
        {
            const [a, b] = [...pointers.values()];
            const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            zoomTo(pinch.z * d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
        else if(pointers.size === 1)
        {
            const dx = p.x - prev.x, dy = p.y - prev.y;
            if(dx || dy) { panX += dx; panY += dy; zoomMode = 'manual'; applyView(); }
        }
    }
    function onPointerUp(e: PointerEvent)
    {
        pointers.delete(e.pointerId);
        if(pointers.size < 2) pinch = null;
    }
    function onWheel(e: WheelEvent)
    {
        if(!stripFrames.length) return;
        const p = local(e);
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        zoomTo(zoom * Math.exp(-dy * 0.0015), p.x, p.y);
    }
    function onDblClick(e: MouseEvent)
    {
        if(!stripFrames.length || (e.target as HTMLElement).closest('.stage-ui')) return;
        if(zoomMode === 'fit') { const p = local(e); zoomTo(Math.max(1, zoom * 2), p.x, p.y); } else fitView();
    }
    function onKey(e: KeyboardEvent)
    {
        if(!stripFrames.length || e.altKey || e.ctrlKey || e.metaKey) return;
        const k = e.key;
        if(k === '+' || k === '=') zoomIn();
        else if(k === '-' || k === '_') zoomOut();
        else if(k === '0' || k === 'f' || k === 'F') fitView();
        else if(k === '1') actualSize();
        else if(k === ' ' || k === 'k') togglePlay();
        else if(k === 'ArrowLeft' || k === ',') pickFrame(curIdx - 1);
        else if(k === 'ArrowRight' || k === '.') pickFrame(curIdx + 1);
        else return;
        e.preventDefault();
    }

    // size of the frame on screen (original frame size, as in the XML)
    $: curFrame = stripFrames[curIdx] || null;
    $: frameSize = curFrame ? `${curFrame.frameRect.frameWidth || curFrame.rect.width} \u00d7 ${curFrame.frameRect.frameHeight || curFrame.rect.height}` : '';

    let boxPrefix: string | null = null;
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
            const newBox = measureBox(frames);
            // a different animation starts fitted; a live edit of the same one keeps the user's zoom
            if(prefix !== boxPrefix) zoomMode = 'fit';
            box = newBox; boxPrefix = prefix;
            animController.showFrame(0);
            redraw();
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
        <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
        <div class="stage" class:pannable={stripFrames.length > 0} class:loading={loadedPrefix !== null && !stripFrames.length} bind:this={stageElement} tabindex="0" role="img"
             aria-label={loadedPrefix ? 'Animation preview: ' + loadedPrefix : 'Animation preview'}
             on:pointerdown={onPointerDown} on:pointermove={onPointerMove} on:pointerup={onPointerUp} on:pointercancel={onPointerUp}
             on:wheel|preventDefault|nonpassive={onWheel} on:dblclick={onDblClick} on:keydown={onKey}>
            <canvas bind:this={canvasElement}></canvas>
            {#if loadedPrefix !== null && stripFrames.length}
                <!-- which animation is on screen and whether it plays: visible also when Controls is collapsed -->
                <div class="now-prefix stage-ui" title={'Animation prefix: ' + loadedPrefix}>
                    <span class="play-dot" class:live={animController?.isPlaying} aria-hidden="true"></span>
                    <span class="np-name">{loadedPrefix}</span>
                    <span class="np-n">{stripFrames.length}f</span>
                </div>
                <div class="frame-meta stage-ui num" title="Frame size (as written in the XML)">{frameSize}</div>
                <div class="zoom-bar stage-ui" role="group" aria-label="Zoom">
                    <button type="button" class="btn-flat zb" aria-label="Zoom out" title="Zoom out (-)" disabled={zoom <= ZMIN} on:click={zoomOut}><Icon name="zoom-out" size={18} /></button>
                    <button type="button" class="btn-flat zb pct num" title="Actual size (1)" aria-label={'Zoom ' + zoomPct + '%. Set to 100%'} on:click={actualSize}>{zoomPct}%</button>
                    <button type="button" class="btn-flat zb" aria-label="Zoom in" title="Zoom in (+)" disabled={zoom >= ZMAX} on:click={zoomIn}><Icon name="zoom-in" size={18} /></button>
                    <span class="zsep" aria-hidden="true"></span>
                    <button type="button" class="btn-flat zb" class:on={zoomMode === 'fit'} aria-pressed={zoomMode === 'fit'} aria-label="Fit to view" title="Fit to view (0)" on:click={fitView}><Icon name="fit" size={16} /></button>
                </div>
            {/if}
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
            <button class="play-btn" class:btn-primary={!compact} disabled={stripFrames.length < 1} on:click={togglePlay}>
                <Icon name={(animController?.isPlaying) ? 'pause' : 'play'} />
                { (animController?.isPlaying) ? 'Pause' : 'Play' }
            </button>
            <button type="button" aria-label="Next frame" disabled={stripFrames.length < 2} on:click={() => pickFrame(curIdx + 1)}><Icon name="chevron-right" /></button>
            <span class="pos num">{stripFrames.length ? curIdx + 1 : 0} / {stripFrames.length}</span>
            <button type="button" class="ctl-toggle" aria-expanded={$controlsOpen} aria-controls="{idp}anim-controls" on:click={() => controlsOpen.update((v) => !v)}>
                <Icon name={$controlsOpen ? 'chevron-down' : 'chevron-up'} /> <span>Controls</span>
            </button>
        </div>

        <div class="ctl-wrap" class:open={$controlsOpen} aria-hidden={!$controlsOpen}>
        <div id="{idp}anim-controls" class="anim-view-container">
            <label class="field grow" for="{idp}anim-prefix">
                <span>Animation prefix</span>
                <Picker name="anim-prefix" id="{idp}anim-prefix" label="Animation prefix" bind:value={selectedOption} options={prefixArray.map((p) => ({ value: p, label: p, note: noteOf(p) }))} />
            </label>
            {#if animController}
                <label class="field" for="{idp}fps">
                    <span>FPS</span>
                    <input type="number" name="fps" id="{idp}fps" min="1" max="120" bind:value={animController.fps} />
                </label>
                <label class="check" for="{idp}smooth" title="Off: hard pixel edges (pixel art). Display only.">
                    <Check id="{idp}smooth" bind:checked={$previewSmooth} />
                    <span>Smooth scaling</span>
                </label>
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

    .field > span {
        font-size: 0.8rem;
        color: var(--text-muted);
    }

    .field.grow {
        flex: 1 1 200px;
        min-width: 0;
    }

    .field input {
        width: 96px;
    }
    .check { display: inline-flex; align-items: center; gap: 8px; min-height: var(--tap); font-size: var(--fs-body); color: var(--text); cursor: pointer; }

    .play-btn {
        display: inline-flex;
        align-items: center;
        gap: 8px;
    }

    /* the stage: the biggest area of the preview. Checkerboard is quiet so the sprite reads first. */
    .stage {
        position: relative;
        flex: 1 1 auto;
        min-height: 160px;
        overflow: hidden;
        border-radius: var(--r-window);
        background-color: var(--checker-a);
        background-image:
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%),
            linear-gradient(45deg, var(--checker-b) 25%, transparent 25%, transparent 75%, var(--checker-b) 75%);
        background-size: 16px 16px;
        background-position: 0 0, 8px 8px;
        touch-action: none;           /* drag pans and pinch zooms the preview, not the page */
        outline: none;
    }
    .stage:focus-visible { box-shadow: inset 0 0 0 2px var(--accent-line); }
    .stage.pannable { cursor: grab; }
    .stage.pannable:active { cursor: grabbing; }

    .stage canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
    }

    /* overlays on the stage: small, quiet, out of the sprite's way */
    .stage-ui {
        position: absolute;
        z-index: 1;
        background: var(--overlay-bg);
        border-radius: var(--r-ctl);
    }
    .zoom-bar {
        right: 8px;
        bottom: 8px;
        display: flex;
        align-items: center;
        padding: 2px;
        gap: 0;
    }
    .zb.zb {
        min-height: 30px;
        min-width: 30px;
        padding: 0 6px;
        border-radius: 6px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--text);
        font-size: var(--fs-mono);
        font-weight: 500;
    }
    .zb.pct { min-width: 54px; }
    .zb.on { background: var(--accent-soft); }
    .zsep { width: 1px; height: 18px; background: var(--border); margin: 0 2px; }
    .frame-meta {
        left: 8px;
        bottom: 8px;
        padding: 3px 8px;
        font-size: var(--fs-mono);
        color: var(--text-muted);
        pointer-events: none;
        white-space: nowrap;
    }
    :global(html[data-layout="phone"]) .zb.zb, :global(html[data-device="tablet"]) .zb.zb { min-height: 38px; min-width: 38px; }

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
        border: 2px solid transparent;
        border-radius: var(--radius-sm);
        background: var(--cel);
        contain: layout style;
    }
    .strip-item.strip-item { transition: transform var(--dur-press) var(--glide); }   /* the marker moves with every frame that plays: no colour fades */
    .strip-item.strip-item.on { border-color: var(--accent-line); background: var(--accent-soft); }
    .strip-item.strip-item:not(.on), .strip-item.strip-item:not(.on):hover { background: var(--cel); }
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
            grid-template-rows 280ms var(--glide),
            margin-top 280ms var(--glide),
            opacity 120ms var(--ease-std),
            transform 280ms var(--glide),
            visibility 0s linear 280ms;
    }
    .ctl-wrap.open {
        grid-template-rows: 1fr;
        margin-top: 0;
        opacity: 1;
        transform: none;
        visibility: visible;
        transition:
            grid-template-rows 280ms var(--glide),
            margin-top 280ms var(--glide),
            opacity 200ms var(--ease-std) 30ms,
            transform 280ms var(--glide),
            visibility 0s;
    }
    .ctl-wrap > .anim-view-container { min-height: 0; overflow: hidden; padding: 2px; }
    @media (prefers-reduced-motion: reduce) { .ctl-wrap, .ctl-wrap.open { transition: none; } }
    /* docked windows: shorter strip, smaller transport */
    .anim-layout.compact { gap: var(--sp-2); }
    .compact .strip { min-height: 50px; padding-bottom: 2px; }
    .compact .strip-item { width: 46px; height: 46px; padding: 2px; }
    .compact .strip-item canvas { max-height: 28px; }
    .compact .strip-item span { font-size: 0.62rem; }
    /* docked: the controls are one compact row (labels beside the fields) so the stage keeps its height */
    .compact .anim-view-container { gap: 6px 12px; align-items: center; }
    .compact .field { flex-direction: row; align-items: center; gap: 6px; }
    .compact .field.grow { flex: 1 1 160px; }
    .compact .field.grow > span { flex: none; }
    .compact .field input { width: 64px; }
    .compact .transport .play-btn { min-width: 0; }
    .compact .ctl-wrap { margin-top: -8px; }
    .compact .ctl-wrap.open { margin-top: 0; }
    .compact .stage { min-height: 140px; }
    /* which prefix is on screen, always visible (also when Controls is collapsed) */
    .now-prefix {
        top: 8px;
        left: 8px;
        max-width: calc(100% - 16px);
        display: inline-flex;
        align-items: center;
        gap: 6px;
        pointer-events: none;
        padding: 4px 11px;
        font-size: 0.82rem;
        font-weight: 500;
        color: var(--text);
        white-space: nowrap;
    }
    .np-name { overflow: hidden; text-overflow: ellipsis; }
    .np-n { color: var(--text-muted); }
    .play-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--text-muted); flex: none; }
    .play-dot.live { background: var(--success); }
    .compact .transport { flex-wrap: wrap; row-gap: 6px; }
    :global(html[data-layout="phone"]) .transport { gap: 6px; }
    :global(html[data-layout="phone"]) .transport .play-btn { min-width: 92px; padding: 0 12px; }
    :global(html[data-layout="phone"]) .transport > button:not(.play-btn):not(.ctl-toggle) { width: 40px; }
    :global(html[data-layout="phone"]) .ctl-toggle { padding: 0 10px; }
    .transport > button:not(.play-btn):not(.ctl-toggle) { flex: none; }
</style>
