<!-- PC: a workspace. Toolbar on top, the frames (assets) in the centre, docked tool windows on the right
     (live Animation Preview + Selection inspector) that can be closed, collapsed and reopened from the toolbar.
     Window state is remembered. -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
    import DropUpMenu from '../components/DropUpMenu.svelte';
    import FrameGrid from '../workspace/FrameGrid.svelte';
    import ToolWindow from '../workspace/ToolWindow.svelte';
    import PreviewPane from '../workspace/PreviewPane.svelte';
    import PreviewEmpty from '../workspace/PreviewEmpty.svelte';
    import SelectionPanel from '../workspace/SelectionPanel.svelte';
    import { wsApi, pcWindows, pcDockWidth, tabRequest } from '../workspace/workspace';
    import { historyState } from '../history';
    import { morph } from '../morph';
    import { roll } from '../motion';

    export let rangeSelectionMode = false;

    $: api = $wsApi;
    $: dockOpen = $pcWindows.preview || $pcWindows.inspector;
    function toggle(k: 'preview' | 'inspector') { morph(() => pcWindows.update((w) => ({ ...w, [k]: !w[k] }))); }

    // splitter between the frames and the docked windows: drag (or arrow keys) to give the Preview more room.
    // Double-click switches between the default width and a wide preview. The width is remembered.
    let root: HTMLDivElement;
    const DOCK_MIN = 300;
    function dockMax() { return root ? Math.max(DOCK_MIN, root.clientWidth - 360) : 900; }
    function setDock(w: number | null) { pcDockWidth.set(w === null ? null : Math.round(Math.min(dockMax(), Math.max(DOCK_MIN, w)))); }
    let dragging = false;
    function splitDown(e: PointerEvent) { dragging = true; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); e.preventDefault(); }
    function splitMove(e: PointerEvent) { if(!dragging) return; const r = root.getBoundingClientRect(); setDock(r.right - e.clientX - 18); }
    function splitUp() { dragging = false; }
    function splitKey(e: KeyboardEvent)
    {
        const cur = $pcDockWidth ?? dockEl?.clientWidth ?? 340;
        if(e.key === 'ArrowLeft') setDock(cur + 24);
        else if(e.key === 'ArrowRight') setDock(cur - 24);
        else if(e.key === 'Home') setDock(null);
        else return;
        e.preventDefault();
    }
    function splitReset() { morph(() => setDock($pcDockWidth === null ? root.clientWidth * 0.55 : null)); }
    let dockEl: HTMLElement;
    $: dockStyle = $pcDockWidth ? `--dock-w: ${$pcDockWidth}px` : '';
</script>

<div class="pc" class:no-dock={!dockOpen} class:dragging bind:this={root} style={dockStyle}>
    <div class="toolbar ws-card" role="toolbar" aria-label="Workspace">
        <div class="tb-group">
            <button class="with-icon" disabled={api.importing} on:click={api.addPNGs}><Icon name="image-plus" size={18} /> Add PNGs</button>
            <button class="with-icon" disabled={api.importing} on:click={api.addZip}><Icon name="archive" size={18} /> ZIP</button>
            <button class="with-icon" on:click={api.addSpritesheet}><Icon name="sheet" size={18} /> Spritesheet</button>
            <div class="proj"><DropUpMenu buttonText="Project" icon="folder" direction="down">
                <button on:click={api.openProject}><Icon name="folder" /> Open project file</button>
                <button disabled={api.frameCount < 1} on:click={api.saveProject}><Icon name="save" /> Save project file</button>
                <button on:click={api.newProject}><Icon name="file-new" /> New project</button>
            </DropUpMenu></div>
            {#if api.frameCount}<span class="count" aria-live="polite">{#if api.selectedCount}<strong class="num" use:roll={api.selectedCount}>{api.selectedCount}</strong> of <span class="num">{api.frameCount}</span> selected{:else}<strong class="num" use:roll={api.frameCount}>{api.frameCount}</strong> frame{api.frameCount === 1 ? '' : 's'}{/if}</span>{/if}
        </div>

        <div class="tb-group">
            <button class="btn-flat icon-only" disabled={!$historyState.canUndo} title={'Undo' + ($historyState.undoLabel ? ': ' + $historyState.undoLabel : '')} aria-label="Undo" on:click={api.undo}><Icon name="undo" size={18} /></button>
            <button class="btn-flat icon-only" disabled={!$historyState.canRedo} title={'Redo' + ($historyState.redoLabel ? ': ' + $historyState.redoLabel : '')} aria-label="Redo" on:click={api.redo}><Icon name="redo" size={18} /></button>
            <span class="vsep"></span>
            <!-- window toggles: the pressed state shows which tool windows are open -->
            <div class="seg" role="group" aria-label="Tool windows">
                <button type="button" class="with-icon" aria-pressed={$pcWindows.preview} on:click={() => toggle('preview')}><Icon name="film" size={16} /> Preview</button>
                <button type="button" class="with-icon" aria-pressed={$pcWindows.inspector} on:click={() => toggle('inspector')}><Icon name="layers" size={16} /> Selection</button>
            </div>
            <button class="with-icon" disabled={api.frameCount < 1} on:click={api.openXML}><Icon name="code" size={18} /> XML</button>
            <button class="btn-flat icon-only" title="Settings" aria-label="Settings" on:click={api.openSettings}><Icon name="settings" size={18} /></button>
            <DropUpMenu buttonText={api.busy ? 'Working...' : 'Export'} icon="download" primary={true} disabled={api.busy || api.frameCount < 1} direction="down">
                <button on:click={api.exportXML}><Icon name="code" /> Spritesheet + XML</button>
                <button on:click={api.exportSequence}><Icon name="film" /> PNG sequence</button>
                <button on:click={() => tabRequest.set('poses')}><Icon name="pose" /> Character for V-Slice, Psych...</button>
                <button on:click|stopPropagation={api.openSettings}><Icon name="settings" /> Export settings</button>
            </DropUpMenu>
        </div>
    </div>

    <main class="stage-area ws-card" aria-label="Frames">
        <FrameGrid bind:rangeSelectionMode />
    </main>

    {#if dockOpen}
        <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
        <div class="splitter" role="separator" aria-orientation="vertical" aria-label="Resize tool windows" tabindex="0"
             aria-valuenow={$pcDockWidth ?? undefined} title="Drag to resize. Double-click: wide preview / default"
             on:pointerdown={splitDown} on:pointermove={splitMove} on:pointerup={splitUp} on:pointercancel={splitUp}
             on:dblclick={splitReset} on:keydown={splitKey}><span></span></div>
        <aside class="dock" aria-label="Tool windows" bind:this={dockEl}>
            {#if $pcWindows.preview}
                <ToolWindow id="win-preview" eyebrow="Animation" title="Preview" fill bind:collapsed={$pcWindows.previewCollapsed} on:close={() => toggle('preview')}>
                    <button slot="actions" class="btn-flat icon-only tw-open" title="Open large preview" aria-label="Open large preview" disabled={api.frameCount < 1} on:click={api.openAnimation}><Icon name="maximize" size={17} /></button>
                    {#if api.frameCount > 0}
                        <PreviewPane active={!$pcWindows.previewCollapsed} idp="dock-" controlsKey="pc.previewControls" controlsDefault={false} compact />
                    {:else}
                        <PreviewEmpty />
                    {/if}
                </ToolWindow>
            {/if}
            <!-- nothing to edit yet: an empty project does not show a panel of greyed-out buttons -->
            {#if $pcWindows.inspector && (api.frameCount > 0 || api.clipboardCount > 0)}
                <ToolWindow id="win-inspector" eyebrow="Inspector" title="Selection" bind:collapsed={$pcWindows.inspectorCollapsed} on:close={() => toggle('inspector')}>
                    <SelectionPanel />
                </ToolWindow>
            {/if}
        </aside>
    {/if}
</div>

<style>
    /* narrow windows: the Project menu shrinks to its icon, so the toolbar stays on one row */
    @media (max-width: 1240px) { .proj :global(.dropup > button > span) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
    .pc {
        flex: 1 1 auto;
        min-height: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr) 36px var(--dock-w, 380px);
        grid-template-rows: auto minmax(0, 1fr);
        gap: var(--sp-4) 0;
    }
    .pc.no-dock { grid-template-columns: minmax(0, 1fr); }
    @media (min-width: 1500px) { .pc { --dock-w: 440px; } }
    .pc.dragging { cursor: col-resize; user-select: none; -webkit-user-select: none; }

    .splitter {
        display: flex;
        justify-content: center;
        cursor: col-resize;
        touch-action: none;
        outline: none;
    }
    .splitter span { width: 2px; margin: var(--sp-5) 0; border-radius: 2px; background: transparent; transition: background-color var(--dur-hover) var(--ease-std); }
    .splitter:hover span, .splitter:focus-visible span, .pc.dragging .splitter span { background: var(--border-strong); }

    .toolbar {
        grid-column: 1 / -1;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--sp-2) var(--sp-4);
    }
    .tb-group { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; min-width: 0; }
    .count { margin-left: var(--sp-2); color: var(--text-muted); font-size: var(--fs-body); white-space: nowrap; }
    .count strong { display: inline-block; color: var(--text); font-weight: 600; }
    .seg > button { padding: 0 12px; }

    /* shape-tween names: these boxes morph when windows open / close or the dock is resized */
    .stage-area { view-transition-name: pc-stage; }
    .dock :global(#win-preview) { view-transition-name: pc-win-preview; }
    .dock :global(#win-inspector) { view-transition-name: pc-win-inspector; }
    .stage-area {
        min-height: 0;
        min-width: 0;
        overflow: hidden;
    }

    .dock {
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: var(--sp-5);
        overflow-y: auto;
    }
    /* the Preview takes the height; the inspector keeps to its content and scrolls past ~38% of the dock */
    .dock :global(#win-preview:not(.collapsed)) { min-height: 420px; }
    .dock :global(#win-inspector:not(.collapsed)) { flex: 0 1 auto; max-height: 34%; min-height: 150px; }
    .dock :global(#win-preview.collapsed ~ #win-inspector:not(.collapsed)) { max-height: none; }
    .tw-open { width: 34px; min-height: 34px; color: var(--text-muted); }
</style>
