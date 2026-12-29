<!-- Pose Studio: pick a pose, see it over the reference pose, drag it into place, compare it live in the floating mini
     preview, export it for an engine. One component, three arrangements:
     PC / Tablet landscape = pose list, stage, panel. Tablet portrait = stage, pose strip, panel below.
     Phone = stage, pose strip, thumb row; settings and export are sheets. -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
    import Modal from '../components/Modal.svelte';
    import PoseStage from './PoseStage.svelte';
    import MiniPreview from './MiniPreview.svelte';
    import PosePanel from './PosePanel.svelte';
    import ExportPanel from './ExportPanel.svelte';
    import PoseThumb from './PoseThumb.svelte';
    import { fade } from 'svelte/transition';
    import { spriteframes } from '../stores';
    import { poseView, wsApi } from '../workspace/workspace';
    import { historyState, recordHistory } from '../history';
    import { layoutClass, orient } from '../device';
    import { segPill } from '../morph';
    import { activePrefix, liveMove, patchPose, poses, poseState, refOf } from './model';
    import type { Pose } from './model';
    import { keepSprites, loadSprites } from './sprites';
    import { noteOf } from '../notes';

    export let shown = false;               // the tab is open (nothing is decoded or drawn otherwise)
    export let charname: string;
    export let goSprites: () => void;

    let stage: PoseStage;
    let tab: 'pose' | 'export' = 'pose';
    let poseSheet = false, exportSheet = false;
    let studio: HTMLElement;
    let otherPick: string | null = null;    // pose chosen by hand in the mini preview

    $: phone = $layoutClass === 'phone';
    $: portrait = $orient === 'portrait';
    $: list = $poses;
    $: ref = refOf(list, $poseState);
    $: active = list.find((p) => p.prefix === $activePrefix) ?? list.find((p) => ref && p.prefix !== ref.prefix) ?? list[0] ?? null;
    $: other = list.find((p) => p.prefix === otherPick && p.prefix !== active?.prefix) ?? (ref && active && ref.prefix !== active.prefix ? ref : list.find((p) => p.prefix !== active?.prefix) ?? ref);

    // decode what is needed first: the reference and the picked pose, then one picture per pose, then the rest
    let asked = '';
    $: if(shown && active && ref && other)
    {
        const sig = $spriteframes.length + '|' + active.prefix + '|' + ref.prefix + '|' + other.prefix;
        keepSprites($spriteframes);
        loadSprites(list.flatMap((p) => p.frames), false);
        if(sig !== asked) { asked = sig; loadSprites(list.map((p) => p.frames[p.frames.length - 1])); }
        loadSprites([ ...ref.frames, ...active.frames, ...other.frames ]);
    }

    function pick(p: Pose, el?: HTMLElement)
    {
        activePrefix.set(p.prefix);
        // picking a pose brings the mini preview up
        if(!$poseView.mini) poseView.update((v) => ({ ...v, mini: true }));
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    function step(d: number) { const i = list.findIndex((p) => p.prefix === active.prefix); pick(list[(i + d + list.length) % list.length]); }
    let cover: { x: number; y: number; w: number; h: number } | null = null;   // where the mini preview lies
    let miniBusy = false;
    $: if(!$poseView.mini) { cover = null; miniBusy = false; }
    const toggle = (k: 'mini' | 'play') => poseView.update((v) => ({ ...v, [k]: !v[k] }));

    $: pos = active ? ($liveMove && $liveMove.prefix === active.prefix ? $liveMove : active.set) : { dx: 0, dy: 0 };
    $: where = [ pos.dx ? `${Math.abs(pos.dx)} px ${pos.dx > 0 ? 'right' : 'left'}` : '', pos.dy ? `${Math.abs(pos.dy)} px ${pos.dy > 0 ? 'down' : 'up'}` : '' ].filter(Boolean).join(', ') || 'not moved';
    $: movedAny = !!active && (active.set.dx !== 0 || active.set.dy !== 0);

    function align() { if(stage.alignFeet()) $wsApi.notify(`${active.name}: feet lined up with ${ref.name}.`); else $wsApi.notify(`${active.name} already stands like ${ref.name}.`); }
    function reset() { recordHistory('Reset ' + active.name); patchPose(active.prefix, { dx: 0, dy: 0 }); }

    // hold an arrow to keep moving
    let rep: ReturnType<typeof setTimeout> | null = null;
    function holdStart(e: PointerEvent, x: number, y: number)
    {
        if(e.button > 0) return;
        holdEnd(); stage.nudge(x, y);
        let n = 0;
        const go = () => { n++; const k = n > 25 ? 5 : 1; stage.nudge(x * k, y * k); rep = setTimeout(go, 50); };
        rep = setTimeout(go, 380);
    }
    function holdEnd() { if(rep) { clearTimeout(rep); rep = null; } }
    // keyboard users get click events without a pointer (detail 0)
    const keyNudge = (e: MouseEvent, x: number, y: number) => { if(e.detail === 0) stage.nudge(x, y); };

    function winKeys(e: KeyboardEvent)
    {
        if(!shown || !active || document.querySelector('dialog[open]')) return;
        const t = e.target as HTMLElement;
        if(t.closest?.('input, select, textarea')) return;
        if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if(e.shiftKey) $wsApi.redo(); else $wsApi.undo(); }
        else if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); $wsApi.redo(); }
        else if(e.key === '[' || e.key === 'PageUp') { e.preventDefault(); step(-1); }
        else if(e.key === ']' || e.key === 'PageDown') { e.preventDefault(); step(1); }
    }
    const ARROWS: [string, number, number, string][] = [ [ 'left', -1, 0, '' ], [ 'right', 1, 0, '' ], [ 'up', 0, -1, 'up' ], [ 'down', 0, 1, 'down' ] ];
</script>

<svelte:window on:keydown={winKeys} on:pointerup={holdEnd} on:pointercancel={holdEnd} on:blur={holdEnd} />

{#if !active || !ref}
    <div class="empty ws-card">
        <Icon name="pose" size={34} />
        <h2>No poses yet</h2>
        <p>Add frames in the Spritesheet tab. Every animation prefix (idle, left, down, ...) becomes a pose you can line up here.</p>
        <button type="button" class="btn-primary with-icon" on:click={goSprites}><Icon name="image-plus" size={18} /> Go to Spritesheet</button>
    </div>
{:else if shown}
    <div class="studio" class:phone class:portrait bind:this={studio}>
        <div class="list ws-card" role="listbox" aria-label="Poses" use:segPill={active.prefix + $layoutClass + portrait + list.length}>
            {#each list as p (p.prefix)}
                <button type="button" role="option" class="pose" class:on={p.prefix === active.prefix} class:off={p.set.skip} aria-selected={p.prefix === active.prefix} title={p.prefix} data-note={noteOf(p.name)} on:click={(e) => pick(p, e.currentTarget)}>
                    <span class="cel"><PoseThumb pose={p} size={phone ? 38 : 44} /><i></i></span>
                    <span class="txt"><span class="nm">{p.name}</span>
                        <span class="meta">{p.prefix === ref.prefix ? 'Reference' : p.set.skip ? 'Not exported' : p.set.dx || p.set.dy ? 'Moved' : `${p.frames.length} frame${p.frames.length === 1 ? '' : 's'}`}</span></span>
                </button>
            {/each}
        </div>

        <section class="center ws-card" aria-label="Stage">
            <PoseStage bind:this={stage} {active} {ref} ghost={$poseView.ghost} playing={$poseView.play && !miniBusy && !$wsApi.busy} pixel={$poseState.char.pixel} padTop={phone ? 40 : 48} padBottom={phone ? 16 : 60} {cover} />
            <div class="tag" data-note={noteOf(active.name)}><span class="note-dot"></span><strong>{active.name}</strong> <span class="num">{where}</span></div>
            {#if !phone}
                <div class="tools" role="toolbar" aria-label="Stage tools">
                    <button type="button" class="btn-flat icon-only" aria-label={$poseView.play ? 'Pause' : 'Play'} title={$poseView.play ? 'Pause' : 'Play'} on:click={() => toggle('play')}><Icon name={$poseView.play ? 'pause' : 'play'} size={18} /></button>
                    <button type="button" class="btn-flat icon-only" aria-label="Fit to stage" title="Fit to stage (0)" on:click={() => stage.fit()}><Icon name="fit" size={18} /></button>
                    <span class="vsep"></span>
                    <label class="ghost" title="How visible the reference pose is"><Icon name="layers" size={18} /><input type="range" min="0" max="100" value={$poseView.ghost} aria-label="Ghost of the reference pose" on:input={(e) => { const g = +e.currentTarget.value; poseView.update((v) => ({ ...v, ghost: g })); }} /></label>
                    <span class="vsep"></span>
                    <button type="button" class="btn-flat with-icon tl" disabled={active.prefix === ref.prefix} on:click={align} title="Stand this pose on the feet of the reference pose"><Icon name="align-feet" size={18} /> Align feet</button>
                    <button type="button" class="btn-flat icon-only" disabled={!movedAny} aria-label="Reset position" title="Reset position" on:click={reset}><Icon name="restart" size={18} /></button>
                    <span class="vsep"></span>
                    <button type="button" class="btn-flat icon-only" disabled={!$historyState.canUndo} aria-label="Undo" title="Undo {$historyState.undoLabel}" on:click={$wsApi.undo}><Icon name="undo" size={18} /></button>
                    <button type="button" class="btn-flat icon-only" disabled={!$historyState.canRedo} aria-label="Redo" title="Redo {$historyState.redoLabel}" on:click={$wsApi.redo}><Icon name="redo" size={18} /></button>
                </div>
                <button type="button" class="icon-only pip" aria-pressed={$poseView.mini} aria-label="Mini preview" title="Mini preview" on:click={() => toggle('mini')} class:hide={$poseView.mini}><Icon name="pip" size={20} /></button>
            {/if}
            {#if $poseView.mini && other}
                <div class="float" out:fade={{ duration: 120 }}>
                    <MiniPreview bind:busy={miniBusy} {list} {active} {other} pixel={$poseState.char.pixel} layout={$layoutClass} onClose={() => toggle('mini')} onOther={(p) => { otherPick = p; }} onPlace={(r) => { cover = r; }} />
                </div>
            {/if}
        </section>

        {#if phone}
            <div class="thumbs ws-card" role="toolbar" aria-label="Move the pose">
                {#each ARROWS as [ n, x, y, cls ] (n)}
                    <button type="button" class="icon-only" aria-label="Move {n}" on:pointerdown={(e) => holdStart(e, x, y)} on:click={(e) => keyNudge(e, x, y)} on:contextmenu|preventDefault><span class={cls}><Icon name={n === 'right' ? 'arrow-right' : 'arrow-left'} size={20} /></span></button>
                {/each}
                <button type="button" class="icon-only" disabled={active.prefix === ref.prefix} aria-label="Align feet" on:click={align}><Icon name="align-feet" size={20} /></button>
                <button type="button" class="icon-only" disabled={!$historyState.canUndo} aria-label="Undo" on:click={$wsApi.undo}><Icon name="undo" size={20} /></button>
                <button type="button" class="icon-only" disabled={!$historyState.canRedo} aria-label="Redo" on:click={$wsApi.redo}><Icon name="redo" size={20} /></button>
            </div>
            <nav class="nav" aria-label="Pose tools">
                <button type="button" on:click={() => { poseSheet = true; }}><Icon name="edit" size={22} /><span>Pose</span></button>
                <button type="button" class:on={$poseView.mini} aria-pressed={$poseView.mini} on:click={() => toggle('mini')}><Icon name="pip" size={22} /><span>Compare</span></button>
                <button type="button" on:click={() => toggle('play')}><Icon name={$poseView.play ? 'pause' : 'play'} size={22} /><span>{$poseView.play ? 'Pause' : 'Play'}</span></button>
                <button type="button" class="nav-export" on:click={() => { exportSheet = true; }}><Icon name="download" size={22} /><span>Export</span></button>
            </nav>
        {:else}
            <aside class="panel ws-card" aria-label="Pose and export">
                <div class="seg tabs" role="tablist" aria-label="Panel" use:segPill={tab + $layoutClass + portrait}>
                    <button type="button" role="tab" class="with-icon" aria-selected={tab === 'pose'} on:click={() => { tab = 'pose'; }}><Icon name="pose" size={18} /> Pose</button>
                    <button type="button" role="tab" class="with-icon" aria-selected={tab === 'export'} on:click={() => { tab = 'export'; }}><Icon name="download" size={18} /> Export</button>
                </div>
                <div class="body" class:is-pose={tab === 'pose'}>
                    {#if tab === 'pose'}
                        <PosePanel pose={active} {ref} {list} />
                        <div class="pad" role="group" aria-label="Move the pose">
                            {#each ARROWS as [ n, x, y, cls ] (n)}
                                <button type="button" class="icon-only a-{n}" aria-label="Move {n}" on:pointerdown={(e) => holdStart(e, x, y)} on:click={(e) => keyNudge(e, x, y)} on:contextmenu|preventDefault><span class={cls}><Icon name={n === 'right' ? 'arrow-right' : 'arrow-left'} size={18} /></span></button>
                            {/each}
                        </div>
                    {:else}
                        <ExportPanel {list} {ref} bind:charname />
                    {/if}
                </div>
            </aside>
        {/if}
    </div>

    {#if phone}
        <Modal bind:showModal={poseSheet} sheet>
            <p slot="header">{active.name}</p>
            <PosePanel pose={active} {ref} {list} />
            <label class="ghost wide"><Icon name="layers" size={20} /><span>Ghost</span><input type="range" min="0" max="100" value={$poseView.ghost} aria-label="Ghost of the reference pose" on:input={(e) => { const g = +e.currentTarget.value; poseView.update((v) => ({ ...v, ghost: g })); }} /></label>
        </Modal>
        <Modal bind:showModal={exportSheet} sheet>
            <p slot="header">Export character</p>
            {#if exportSheet}<ExportPanel {list} {ref} bind:charname />{/if}
        </Modal>
    {/if}
{/if}

<style>
    .empty { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; text-align: center; color: var(--text-muted); border-radius: var(--r-window); }
    .empty h2 { margin: 6px 0 0; color: var(--text); font-size: 1.15rem; }
    .empty p { margin: 0 0 8px; max-width: 44ch; line-height: 1.5; }

    .studio {
        flex: 1 1 auto; min-height: 0; display: grid; gap: 12px 24px;
        grid-template-columns: 188px minmax(0, 1fr) 312px;
        grid-template-rows: minmax(0, 1fr);
        grid-template-areas: "list center panel";
    }
    .studio.portrait:not(.phone) {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr) auto minmax(220px, 34%);
        grid-template-areas: "center" "list" "panel";
    }
    .studio.phone { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto auto auto; gap: 8px; grid-template-areas: "center" "list" "thumbs" "nav"; }

    .list { grid-area: list; min-height: 0; min-width: 0; overflow: auto; display: flex; flex-direction: column; gap: 2px; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--surface-3) transparent; }
    .portrait .list { flex-direction: row; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
    .portrait .list::-webkit-scrollbar { display: none; }
    .pose { flex: none; display: flex; align-items: center; gap: 10px; min-height: 60px; padding: 5px 12px 5px 6px; text-align: left; background: transparent; border-radius: var(--r-cel); }
    .pose:enabled:hover { background: var(--surface-2); }
    .pose.on.on, .pose.on.on:enabled:hover { background: transparent; }
    .list:global(.has-pill)::before { border-radius: var(--r-cel); background-color: var(--accent-soft); box-shadow: none; }
    /* same language as the frame grid: a cel with the animation's line under it */
    .cel { flex: none; display: flex; flex-direction: column; gap: 3px; }
    .cel i { height: 3px; border-radius: 3px; background: var(--note); }
    .pose.off { opacity: 0.55; }
    .txt { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; font-size: var(--fs-ctl); }
    .meta { font-size: 0.74rem; font-weight: 400; color: var(--text-muted); white-space: nowrap; }
    .portrait .txt { max-width: 130px; }
    .phone .pose { min-height: 52px; gap: 8px; }

    .center { grid-area: center; position: relative; min-width: 0; min-height: 0; overflow: hidden; border-radius: var(--r-window); }
    .float { position: absolute; inset: 0; pointer-events: none; }
    .float > :global(*) { pointer-events: auto; }
    .tag { position: absolute; left: 10px; top: 10px; max-width: calc(100% - 20px); padding: 5px 12px; border-radius: var(--r-ctl); background: var(--overlay-bg); font-size: 0.84rem; pointer-events: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tag .note-dot { margin-right: 7px; }
    .tag .num { color: var(--text-muted); margin-left: 6px; }
    .phone .tag { max-width: calc(100% - 224px); white-space: normal; }
    .phone .tag .num { display: block; margin: 0; font-size: 0.72rem; }
    .tools { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); max-width: calc(100% - 20px); display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: var(--r-cel); background: var(--overlay-bg); }
    .tools .tl { padding: 0 10px; }
    .ghost { display: flex; align-items: center; gap: 8px; padding: 0 8px; color: var(--text-muted); min-width: 0; }
    .ghost input { width: 92px; min-width: 40px; accent-color: var(--accent); margin: 0; }
    .ghost.wide { padding: 14px 0 4px; }
    .ghost.wide input { flex: 1 1 auto; width: auto; }
    .pip { position: absolute; right: 10px; top: 10px; transition: opacity 160ms var(--ease-std), transform var(--dur-press) var(--ease-std); }
    .pip.hide { opacity: 0; pointer-events: none; visibility: hidden; }

    .panel { grid-area: panel; min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
    .tabs { display: flex; flex: none; }
    .tabs > button { flex: 1 1 0; justify-content: center; position: relative; isolation: isolate; }
    .body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 18px 4px 18px 2px; scrollbar-width: thin; scrollbar-color: var(--surface-3) transparent; overscroll-behavior: contain; }
    .pad { display: grid; grid-template-columns: repeat(3, var(--tap)); grid-template-areas: ". up ." "left down right"; gap: 6px; justify-content: center; margin-top: var(--sp-4); }
    /* wide panel (tablet portrait): settings in two columns, the arrows beside them */
    .portrait .body.is-pose { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 24px; align-items: start; align-content: start; }
    .portrait .pad { margin: 0; }
    .portrait .body :global(.pp) { display: grid; grid-template-columns: 1fr 1fr; align-items: start; }
    .portrait .body :global(.ep) { display: block; columns: 2; column-gap: 24px; }
    .portrait .body :global(.ep > *) { break-inside: avoid; margin: 0 0 16px; }
    .portrait .body :global(.ep > .eng) { column-span: all; }
    @media (prefers-reduced-motion: no-preference) { .body > :global(*), .empty { animation: hp-rise 260ms var(--glide) backwards; } }
    .a-left { grid-area: left; } .a-right { grid-area: right; } .a-up { grid-area: up; } .a-down { grid-area: down; }
    .up, .down { display: inline-flex; transform: rotate(90deg); }
    .down { transform: rotate(-90deg); }

    .thumbs { grid-area: thumbs; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
    .thumbs .icon-only { width: auto; min-height: 44px; border-color: transparent; background: transparent; box-shadow: none; touch-action: none; }
    .nav { grid-area: nav; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; padding-top: 6px; border-top: 1px solid var(--hair); }
    .nav button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 52px; padding: 4px 2px; font-size: 0.74rem; line-height: 1.1; background: transparent; border-radius: var(--r-card); }
    .nav .on { background: var(--accent-soft); background-image: none; color: var(--accent-text); }
    .nav .nav-export { background: var(--accent); background-image: var(--btn-grad-primary); color: var(--accent-contrast); }

    /* phone held sideways: stage left, everything else in one column on the right */
    .studio.phone:not(.portrait) { grid-template-columns: minmax(0, 1fr) 216px; grid-template-rows: minmax(0, 1fr) auto auto; grid-template-areas: "center list" "center thumbs" "center nav"; }
    .studio.phone:not(.portrait) .thumbs { gap: 0; padding: 2px; }
    .studio.phone:not(.portrait) .thumbs .icon-only { min-height: 36px; }
    .studio.phone:not(.portrait) .nav { gap: 3px; padding: 4px 0 0; }
    .studio.phone:not(.portrait) .nav button { min-height: 42px; font-size: 0.64rem; }

    /* 11 inch tablet in landscape */
    @media (max-width: 1240px) {
        .studio:not(.portrait):not(.phone) { gap: 12px 18px; grid-template-columns: 164px minmax(0, 1fr) 288px; }
        .tools .tl { font-size: 0; gap: 0; padding: 0 12px; }
        .ghost input { width: 70px; }
    }
</style>
