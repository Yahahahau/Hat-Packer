<!-- Mobile: mobile-first, one column. Status row (counts, undo/redo, settings), the frames, and a bottom
     navigation that is part of the layout (never covers the frames). Extra tools open as bottom sheets;
     Preview and XML open as full-screen pages with a Back button. Landscape phones get a side rail. -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
    import Modal from '../components/Modal.svelte';
    import FrameGrid from '../workspace/FrameGrid.svelte';
    import SelectionPanel from '../workspace/SelectionPanel.svelte';
    import { wsApi, tabRequest } from '../workspace/workspace';
    import { historyState } from '../history';
    import { segPill } from '../morph';
    import { roll } from '../motion';

    export let rangeSelectionMode = false;
    export let charname: string;

    $: api = $wsApi;
    $: hasName = !!charname && charname.trim() !== '';

    let addSheet = false;
    let editSheet = false;
    let exportSheet = false;
    function closeSheets() { addSheet = false; editSheet = false; exportSheet = false; }
    function openSheet(which: 'add' | 'edit' | 'export')
    {
        // (no shape tween here: the sheet covers the nav, and it has its own slide-up)
        closeSheets(); addSheet = which === 'add'; editSheet = which === 'edit'; exportSheet = which === 'export';
    }
    // run an action after the sheet has closed, so dialogs never stack on top of a sheet
    function fromSheet(fn: () => void) { closeSheets(); setTimeout(fn, 0); }
</script>

<div class="mobile">
    <div id="phone-bar" role="toolbar" aria-label="Status and history">
        <div class="counts" aria-live="polite">
            {#if api.busy}<span class="busy-dot" aria-hidden="true"></span>Working... {:else}
            {#if api.selectedCount}<strong class="num" use:roll={api.selectedCount}>{api.selectedCount}</strong> of <span class="num">{api.frameCount}</span> selected{:else}<strong class="num" use:roll={api.frameCount}>{api.frameCount}</strong> frame{api.frameCount === 1 ? '' : 's'}{/if}{/if}
        </div>
        <button type="button" class="btn-flat tool-btn" disabled={!$historyState.canUndo} aria-label="Undo{$historyState.undoLabel ? ': ' + $historyState.undoLabel : ''}" on:click={api.undo}><Icon name="undo" size={20} /></button>
        <button type="button" class="btn-flat tool-btn" disabled={!$historyState.canRedo} aria-label="Redo{$historyState.redoLabel ? ': ' + $historyState.redoLabel : ''}" on:click={api.redo}><Icon name="redo" size={20} /></button>
        <button type="button" class="btn-flat tool-btn" aria-label="Settings" on:click={api.openSettings}><Icon name="settings" size={20} /></button>
    </div>

    <main class="frames ws-card" aria-label="Frames">
        <FrameGrid bind:rangeSelectionMode density="compact" />
    </main>

    <nav id="phone-nav" aria-label="Main tools" use:segPill={String(addSheet) + editSheet + exportSheet}>
        <button type="button" class:on={addSheet} on:click={() => openSheet('add')} disabled={api.importing}><Icon name="plus" size={22} /><span>Add</span></button>
        <button type="button" class:on={editSheet} on:click={() => openSheet('edit')} disabled={api.frameCount < 1}><Icon name="edit" size={22} /><span>Edit</span></button>
        <button type="button" on:click={() => { closeSheets(); api.openAnimation(); }} disabled={api.frameCount < 1}><Icon name="play" size={22} /><span>Preview</span></button>
        <button type="button" on:click={() => { closeSheets(); api.openXML(); }} disabled={api.frameCount < 1}><Icon name="code" size={22} /><span>XML</span></button>
        <button type="button" class="nav-export" class:on={exportSheet} on:click={() => openSheet('export')} disabled={api.busy}><Icon name="download" size={22} /><span>{api.busy ? 'Working' : 'Export'}</span></button>
    </nav>
</div>

<!-- Assets: where frames come from -->
<Modal bind:showModal={addSheet} sheet>
    <p slot="header">Add frames</p>
    <div class="sheet-list">
        <button class="btn-primary" on:click={() => fromSheet(api.addPNGs)}><Icon name="image-plus" /> Add PNGs</button>
        <button on:click={() => fromSheet(api.addZip)}><Icon name="archive" /> Add ZIP</button>
        <button on:click={() => fromSheet(api.addSpritesheet)}><Icon name="sheet" /> Add Spritesheet + XML</button>
        <button on:click={() => fromSheet(api.openProject)}><Icon name="folder" /> Open project file</button>
        <button on:click={() => fromSheet(api.newProject)}><Icon name="file-new" /> New project</button>
    </div>
</Modal>

<!-- Inspector: act on the selected frames -->
<Modal bind:showModal={editSheet} sheet>
    <p slot="header">Edit frames</p>
    <SelectionPanel touch onDone={closeSheets} />
</Modal>

<!-- Export options fit the screen; the heavy work starts from here -->
<Modal bind:showModal={exportSheet} sheet>
    <p slot="header">Export</p>
    <label class="field" for="export-char-name">
        <span>Character name (used for the file names)</span>
        <input id="export-char-name" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Character Name" bind:value={charname} />
    </label>
    {#if !hasName}
        <p class="sheet-hint" role="status">Type a character name to enable export.</p>
    {/if}
    <div class="sheet-list">
        <button class="btn-primary" disabled={api.frameCount < 1 || api.busy || !hasName} on:click={() => fromSheet(api.exportXML)}><Icon name="code" /> Generate spritesheet + XML</button>
        <button disabled={api.frameCount < 1 || api.busy || !hasName} on:click={() => fromSheet(api.exportSequence)}><Icon name="film" /> Generate PNG sequence</button>
        <button disabled={api.frameCount < 1} on:click={() => fromSheet(() => tabRequest.set('poses'))}><Icon name="pose" /> Character for V-Slice, Psych...</button>
        <button disabled={api.frameCount < 1} on:click={() => fromSheet(api.saveProject)}><Icon name="save" /> Save project file</button>
        <button on:click={() => fromSheet(api.openSettings)}><Icon name="settings" /> Export settings (trim, padding, ...)</button>
    </div>
</Modal>

<style>
    .mobile {
        flex: 1 1 auto;
        min-height: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr) auto;
        gap: var(--gap);
    }
    .frames { min-height: 120px; min-width: 0; overflow: hidden; border-radius: var(--r-window); }

    #phone-bar { display: flex; align-items: center; gap: 2px; min-height: 40px; }
    #phone-bar .counts { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.85rem; color: var(--text-muted); }
    #phone-bar strong { display: inline-block; color: var(--text); }
    .tool-btn { width: 44px; min-height: 40px; height: 40px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
    .tool-btn:disabled { opacity: 0.35; }
    .busy-dot { display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: var(--accent); animation: busy-pulse 0.9s ease-in-out infinite alternate; }
    @keyframes busy-pulse { from { opacity: 0.3; } to { opacity: 1; } }

    #phone-nav {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 4px;
        padding-top: 6px;
        border-top: 1px solid var(--hair);
    }
    #phone-nav button {
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 2px; min-height: 52px; padding: 4px 2px; font-size: 0.72rem; line-height: 1.1;
        background: transparent;
        border-radius: var(--r-card);
        position: relative;
        isolation: isolate;
    }
    /* the nav pill is a soft highlight here (not the dark primary fill); Export keeps its own fill */
    #phone-nav:global(.has-pill)::before { background: var(--accent-soft); background-image: none; box-shadow: none; border-radius: var(--r-card); }
    #phone-nav:global(.has-pill) > .nav-export { background: var(--accent); background-image: var(--btn-grad-primary); }
    #phone-nav button.on { color: var(--accent-text); }
    #phone-nav .nav-export { background: var(--accent); background-image: var(--btn-grad-primary); color: var(--accent-contrast); }

    /* landscape phone: tool rail on the right instead of a bottom bar (keeps the frames tall) */
    :global(html[data-orient="landscape"]) .mobile {
        grid-template-columns: minmax(0, 1fr) 72px;
        grid-template-rows: auto minmax(0, 1fr);
        column-gap: var(--gap);
        row-gap: 0;
    }
    :global(html[data-orient="landscape"]) #phone-bar { grid-column: 1; grid-row: 1; }
    :global(html[data-orient="landscape"]) .frames { grid-column: 1; grid-row: 2; min-height: 0; }
    :global(html[data-orient="landscape"]) #phone-nav { grid-column: 2; grid-row: 1 / -1; grid-template-columns: 1fr; grid-auto-rows: minmax(0, 1fr); padding: 0 0 0 6px; gap: 4px; border-top: 0; border-left: 1px solid var(--hair); }
    :global(html[data-orient="landscape"]) #phone-nav button { min-height: 0; font-size: 0.66rem; }

    .sheet-list { display: flex; flex-direction: column; gap: 8px; margin: 10px 0 4px; }
    .sheet-list button { display: flex; align-items: center; justify-content: flex-start; gap: 12px; min-height: 54px; padding: 0 16px; font-size: 1rem; text-align: left; border-radius: var(--r-cel); }
    .sheet-hint { margin: 8px 0 0; font-size: 0.85rem; color: var(--text-muted); }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field span { font-size: 0.8rem; color: var(--text-muted); }
</style>
