<!-- PC: a workspace. Toolbar on top, the frames (assets) in the centre, docked tool windows on the right
     (live Animation Preview + Selection inspector) that can be closed, collapsed and reopened from the toolbar.
     Window state is remembered. -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
    import DropUpMenu from '../components/DropUpMenu.svelte';
    import FrameGrid from '../workspace/FrameGrid.svelte';
    import ToolWindow from '../workspace/ToolWindow.svelte';
    import PreviewPane from '../workspace/PreviewPane.svelte';
    import SelectionPanel from '../workspace/SelectionPanel.svelte';
    import { wsApi, pcWindows } from '../workspace/workspace';
    import { historyState } from '../history';

    export let rangeSelectionMode = false;

    $: api = $wsApi;
    $: dockOpen = $pcWindows.preview || $pcWindows.inspector;
    function toggle(k: 'preview' | 'inspector') { pcWindows.update((w) => ({ ...w, [k]: !w[k] })); }
</script>

<div class="pc" class:no-dock={!dockOpen}>
    <div class="toolbar ws-card" role="toolbar" aria-label="Workspace">
        <div class="tb-group">
            <div class="tb-title">
                <span class="eyebrow">Assets</span>
                <span class="ws-title"><span class="num">{api.frameCount}</span> frame{api.frameCount === 1 ? '' : 's'}</span>
            </div>
            <span class="vsep"></span>
            <button class="with-icon" disabled={api.importing} on:click={api.addPNGs}><Icon name="image-plus" size={18} /> Add PNGs</button>
            <button class="with-icon" disabled={api.importing} on:click={api.addZip}><Icon name="archive" size={18} /> ZIP</button>
            <button class="with-icon" on:click={api.addSpritesheet}><Icon name="sheet" size={18} /> Spritesheet</button>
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
            <DropUpMenu buttonText={api.busy ? 'Working...' : 'Export'} icon="download" primary={true} disabled={api.busy || api.frameCount < 1} direction="down" align="right">
                <button on:click={api.exportXML}><Icon name="code" /> Spritesheet + XML</button>
                <button on:click={api.exportSequence}><Icon name="film" /> PNG sequence</button>
                <button on:click|stopPropagation={api.openSettings}><Icon name="settings" /> Export settings</button>
            </DropUpMenu>
        </div>
    </div>

    <main class="stage-area ws-card" aria-label="Frames">
        <FrameGrid bind:rangeSelectionMode />
    </main>

    {#if dockOpen}
        <aside class="dock" aria-label="Tool windows">
            {#if $pcWindows.preview}
                <ToolWindow id="win-preview" eyebrow="Animation" title="Preview" fill={api.frameCount > 0} bind:collapsed={$pcWindows.previewCollapsed} on:close={() => toggle('preview')}>
                    <button slot="actions" class="btn-flat icon-only tw-open" title="Open large preview" aria-label="Open large preview" disabled={api.frameCount < 1} on:click={api.openAnimation}><Icon name="eye" size={18} /></button>
                    {#if api.frameCount > 0}
                        <PreviewPane active={!$pcWindows.previewCollapsed} idp="dock-" controlsKey="pc.previewControls" controlsDefault={false} compact />
                    {:else}
                        <p class="muted">Add frames to preview their animation here.</p>
                    {/if}
                </ToolWindow>
            {/if}
            {#if $pcWindows.inspector}
                <ToolWindow id="win-inspector" eyebrow="Inspector" title="Selection" bind:collapsed={$pcWindows.inspectorCollapsed} on:close={() => toggle('inspector')}>
                    <SelectionPanel />
                </ToolWindow>
            {/if}
        </aside>
    {/if}
</div>

<style>
    .pc {
        flex: 1 1 auto;
        min-height: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr) var(--dock-w, 340px);
        grid-template-rows: auto minmax(0, 1fr);
        gap: var(--sp-3);
    }
    .pc.no-dock { grid-template-columns: minmax(0, 1fr); }
    @media (min-width: 1500px) { .pc { --dock-w: 400px; } }

    .toolbar {
        grid-column: 1 / -1;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--sp-2) var(--sp-4);
        padding: var(--sp-2) var(--sp-2) var(--sp-2) var(--sp-4);
        border-radius: var(--r-window);
    }
    .tb-group { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; min-width: 0; }
    .tb-title { display: flex; flex-direction: column; margin-right: var(--sp-1); }
    .tb-title .ws-title { font-size: var(--fs-title); white-space: nowrap; }
    .seg > button { padding: 0 12px; }

    .stage-area {
        min-height: 0;
        min-width: 0;
        padding: var(--sp-2);
        border-radius: var(--r-window);
        overflow: hidden;
    }

    .dock {
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: var(--sp-3);
        overflow-y: auto;
    }
    .dock :global(#win-preview .tw-body) { padding: var(--sp-3); }
    .dock :global(#win-preview:not(.collapsed)) { min-height: 360px; }
    .tw-open { width: 34px; min-height: 34px; color: var(--text-muted); }
    .muted { margin: 0; color: var(--text-muted); font-size: var(--fs-body); }
</style>
