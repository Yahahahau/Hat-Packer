<!-- Tablet: touch-first split workspace. Landscape: frames left, a side panel right.
     Portrait: frames on top, the panel docked at the bottom. The panel has two tabs (Preview / Selection),
     can be hidden, and remembers its tab and state. Large (44-48 px) targets for finger and pencil. -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
    import DropUpMenu from '../components/DropUpMenu.svelte';
    import FrameGrid from '../workspace/FrameGrid.svelte';
    import PreviewPane from '../workspace/PreviewPane.svelte';
    import PreviewEmpty from '../workspace/PreviewEmpty.svelte';
    import SelectionPanel from '../workspace/SelectionPanel.svelte';
    import { wsApi, tabletPanel, tabRequest } from '../workspace/workspace';
    import { historyState } from '../history';
    import { orient } from '../device';
    import { morph, segPill } from '../morph';
    import { roll } from '../motion';

    export let rangeSelectionMode = false;

    $: api = $wsApi;
    $: portrait = $orient === 'portrait';
    // every change of the panel's shape (show / hide / tab / size) is a shape tween
    // switching tabs in an open panel only slides the pill; opening a hidden panel morphs its shape
    function setTab(tab: 'preview' | 'selection')
    {
        if($tabletPanel.open && $tabletPanel.tab === tab) return;
        const apply = () => tabletPanel.update((p) => ({ ...p, open: true, tab }));
        if($tabletPanel.open) apply(); else morph(apply);
    }
    function togglePanel() { morph(() => tabletPanel.update((p) => ({ ...p, open: !p.open }))); }
    // bigger Preview: the panel takes most of the screen (frames stay visible and scrollable)
    function toggleLarge() { morph(() => tabletPanel.update((p) => ({ ...p, large: !p.large }))); }
    $: large = !!$tabletPanel.large && $tabletPanel.open && $tabletPanel.tab === 'preview';
</script>

<div class="tablet" class:portrait class:large class:panel-closed={!$tabletPanel.open}>
    <div class="actionbar ws-card" role="toolbar" aria-label="Workspace">
        <DropUpMenu buttonText="Add" icon="plus" direction="down" disabled={api.importing}>
            <button on:click={api.addPNGs}><Icon name="image-plus" /> PNG frames</button>
            <button on:click={api.addZip}><Icon name="archive" /> ZIP of frames</button>
            <button on:click={api.addSpritesheet}><Icon name="sheet" /> Spritesheet + XML</button>
            <button on:click={api.openProject}><Icon name="folder" /> Open project file</button>
            <button on:click={api.newProject}><Icon name="file-new" /> New project</button>
        </DropUpMenu>
        <div class="count" aria-live="polite">{#if api.selectedCount}<strong class="num" use:roll={api.selectedCount}>{api.selectedCount}</strong> of <span class="num">{api.frameCount}</span> selected{:else}<strong class="num" use:roll={api.frameCount}>{api.frameCount}</strong> frame{api.frameCount === 1 ? '' : 's'}{/if}</div>
        <div class="right">
            <button class="btn-flat icon-only" disabled={!$historyState.canUndo} aria-label="Undo" on:click={api.undo}><Icon name="undo" size={20} /></button>
            <button class="btn-flat icon-only" disabled={!$historyState.canRedo} aria-label="Redo" on:click={api.redo}><Icon name="redo" size={20} /></button>
            <span class="vsep"></span>
            <button class="with-icon" disabled={api.frameCount < 1} on:click={api.openXML}><Icon name="code" size={20} /> XML</button>
            <button class="btn-flat icon-only" aria-label="Settings" on:click={api.openSettings}><Icon name="settings" size={20} /></button>
            <DropUpMenu buttonText={api.busy ? 'Working' : 'Export'} icon="download" primary={true} disabled={api.busy || api.frameCount < 1} direction="down">
                <button on:click={api.exportXML}><Icon name="code" /> Spritesheet + XML</button>
                <button on:click={api.exportSequence}><Icon name="film" /> PNG sequence</button>
                <button on:click={() => tabRequest.set('poses')}><Icon name="pose" /> Character for V-Slice, Psych...</button>
                <button on:click={api.saveProject}><Icon name="save" /> Save project file</button>
                <button on:click|stopPropagation={api.openSettings}><Icon name="settings" /> Export settings</button>
            </DropUpMenu>
        </div>
    </div>

    <main class="frames ws-card" aria-label="Frames">
        <FrameGrid bind:rangeSelectionMode />
    </main>

    <section class="panel ws-card" id="tablet-panel" aria-label="Tools">
        <div class="panel-head">
            <div class="seg" role="tablist" aria-label="Panel" use:segPill={$tabletPanel.tab + $tabletPanel.open + portrait}>
                <button type="button" role="tab" class="with-icon" aria-selected={$tabletPanel.open && $tabletPanel.tab === 'preview'} on:click={() => setTab('preview')}><Icon name="film" size={18} /> <span class="lbl">Preview</span></button>
                <button type="button" role="tab" class="with-icon" aria-selected={$tabletPanel.open && $tabletPanel.tab === 'selection'} on:click={() => setTab('selection')}><Icon name="layers" size={18} /> <span class="lbl">Selection</span></button>
            </div>
            <span class="ph-spacer"></span>
            {#if $tabletPanel.open && $tabletPanel.tab === 'preview'}
                <button type="button" class="btn-flat icon-only" aria-pressed={large} aria-label={large ? 'Smaller preview' : 'Larger preview'} title={large ? 'Smaller preview' : 'Larger preview'} on:click={toggleLarge}>
                    <Icon name={large ? 'minimize' : 'maximize'} size={19} />
                </button>
            {/if}
            <button type="button" class="btn-flat icon-only" aria-expanded={$tabletPanel.open} aria-label={$tabletPanel.open ? 'Hide panel' : 'Show panel'} on:click={togglePanel}>
                <Icon name={$tabletPanel.open ? (portrait ? 'chevron-down' : 'chevron-right') : (portrait ? 'chevron-up' : 'chevron-left')} size={20} />
            </button>
        </div>
        {#if $tabletPanel.open}
            <div class="panel-body">
                {#if $tabletPanel.tab === 'preview'}
                    {#if api.frameCount > 0}
                        <PreviewPane active={true} idp="tab-" controlsKey="tablet.previewControls" controlsDefault={false} compact />
                    {:else}
                        <PreviewEmpty />
                    {/if}
                {:else}
                    <SelectionPanel touch />
                {/if}
            </div>
        {/if}
    </section>
</div>

<style>
    .tablet {
        flex: 1 1 auto;
        min-height: 0;
        display: grid;
        gap: var(--sp-4) 28px;
        /* landscape: split, panel on the right */
        grid-template-columns: minmax(0, 1fr) minmax(320px, 36%);
        grid-template-rows: auto minmax(0, 1fr);
        grid-template-areas: "bar bar" "frames panel";
    }
    .tablet.large:not(.portrait) { grid-template-columns: minmax(240px, 1fr) minmax(320px, 62%); }
    .tablet.panel-closed:not(.portrait) { grid-template-columns: minmax(0, 1fr) auto; }
    /* portrait: frames on top, panel docked at the bottom */
    .tablet.portrait {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr) auto;
        grid-template-areas: "bar" "frames" "panel";
    }

    .actionbar {
        grid-area: bar;
        display: flex;
        align-items: center;
        gap: var(--sp-2);
        min-width: 0;
    }
    .count { flex: 1 1 auto; min-width: 0; padding: 0 var(--sp-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: var(--fs-body); color: var(--text-muted); }
    .count strong { display: inline-block; color: var(--text); font-weight: 600; }
    .right { display: flex; align-items: center; gap: var(--sp-2); flex: none; }

    .frames { grid-area: frames; min-height: 0; min-width: 0; overflow: hidden; }

    .panel {
        grid-area: panel;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }
    /* portrait: one line tells where the frames end and the tools begin */
    .portrait .panel { border-top: 1px solid var(--hair); padding-top: var(--sp-3); }
    .portrait:not(.panel-closed) .panel { height: min(50vh, 560px); }
    .portrait.large .panel { height: 66vh; }
    .ph-spacer { flex: 1 1 auto; }
    .panel-closed .ph-spacer { display: none; }
    .panel-head { display: flex; align-items: center; gap: var(--sp-2); flex: none; }
    /* landscape, hidden: the panel shrinks to a slim icon rail */
    .tablet.panel-closed:not(.portrait) .panel-head { flex-direction: column-reverse; justify-content: flex-end; }
    .tablet.panel-closed:not(.portrait) .seg { flex-direction: column; }
    .tablet.panel-closed:not(.portrait) .seg > button { padding: 0; width: var(--tap); justify-content: center; }
    .tablet.panel-closed:not(.portrait) .lbl { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .seg > button { padding: 0 14px; position: relative; isolation: isolate; }
    .frames { view-transition-name: tab-frames; }
    .panel { view-transition-name: tab-panel; }
    @media (prefers-reduced-motion: no-preference) { .panel-body > :global(*) { animation: hp-fade 180ms var(--ease-std); } }
    .panel-body { flex: 1 1 auto; min-height: 0; overflow: auto; padding: var(--sp-3) 2px 4px; display: flex; flex-direction: column; }
</style>
