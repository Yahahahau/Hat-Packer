<!-- Inspector for the current selection. Used in the PC window, the Tablet panel and the Mobile "Edit" sheet.
     `onDone` lets a sheet close itself after actions that change the view (delete, prefix, range). -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
    import { spriteframes } from '../stores';
    import { wsApi } from './workspace';

    export let onDone: () => void = () => {};
    export let touch = false;   // bigger targets (tablet / phone)

    $: api = $wsApi;
    $: none = api.selectedCount < 1;
    // what the selection holds: the animation prefixes in it
    $: selPrefixes = Array.from(new Set($spriteframes.filter((f) => f.selected).map((f) => f.animationPrefix)));

    function after(fn: () => void) { return () => { fn(); onDone(); }; }
</script>

<div class="sel" class:touch>
    <div class="summary">
        <div>
            <span class="eyebrow">Selection</span>
            <p class="big"><span class="num">{api.selectedCount}</span> <span class="of">of <span class="num">{api.frameCount}</span> frames</span></p>
        </div>
        <div class="seg" role="group" aria-label="Select">
            <button type="button" disabled={api.frameCount < 1} on:click={() => api.selectAll(true)}>All</button>
            <button type="button" disabled={none} on:click={() => api.selectAll(false)}>None</button>
            <button type="button" disabled={api.frameCount < 1} on:click={after(api.selectRange)}>Range</button>
        </div>
    </div>

    {#if selPrefixes.length}
        <div class="prefixes" aria-label="Animation prefixes in the selection">
            {#each selPrefixes.slice(0, 6) as p (p)}<span class="tag">{p}</span>{/each}
            {#if selPrefixes.length > 6}<span class="tag more">+{selPrefixes.length - 6}</span>{/if}
        </div>
    {/if}

    <span class="eyebrow sec">Edit</span>
    <div class="grid">
        <button type="button" class="with-icon" disabled={none} on:click={after(api.openPrefix)}><Icon name="tag" size={18} /> Prefix</button>
        <button type="button" class="with-icon" disabled={none} on:click={api.cloneSelection} title="Duplicate the selected frames at the end of the list"><Icon name="copy" size={18} /> Clone</button>
        <button type="button" class="with-icon" disabled={none} on:click={api.copySelection} title="Copy (Ctrl/Cmd+C)"><Icon name="clipboard" size={18} /> Copy</button>
        <button type="button" class="with-icon" disabled={api.clipboardCount < 1} on:click={after(api.paste)} title={api.clipboardCount ? `Paste ${api.clipboardCount} after the selected frames (Ctrl/Cmd+V)` : 'Copy frames first'}><Icon name="paste" size={18} /> Paste{#if api.clipboardCount}<span class="badge num">{api.clipboardCount}</span>{/if}</button>
        <button type="button" class="with-icon btn-danger wide" disabled={none} on:click={after(api.deleteSelection)}><Icon name="trash" size={18} /> Delete selected</button>
    </div>

    <span class="eyebrow sec">Order</span>
    <div class="order">
        <button type="button" class="icon-only" disabled={none} aria-label="Move selection to start" title="Move to start" on:click={() => api.move('start')}><Icon name="chevrons-left" size={18} /></button>
        <button type="button" class="icon-only" disabled={none} aria-label="Move selection earlier" title="Move earlier" on:click={() => api.move('left')}><Icon name="arrow-left" size={18} /></button>
        <button type="button" class="icon-only" disabled={none} aria-label="Move selection later" title="Move later" on:click={() => api.move('right')}><Icon name="arrow-right" size={18} /></button>
        <button type="button" class="icon-only" disabled={none} aria-label="Move selection to end" title="Move to end" on:click={() => api.move('end')}><Icon name="chevrons-right" size={18} /></button>
    </div>
    <button type="button" class="with-icon sort" disabled={api.frameCount < 2} on:click={after(api.sortByName)}><Icon name="sort" size={18} /> Sort all by name <span class="hint">1, 2, 10</span></button>
</div>

<style>
    .sel { display: flex; flex-direction: column; gap: var(--sp-2); }
    .summary { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--sp-3); flex-wrap: wrap; }
    .big { margin: 2px 0 0; font-family: var(--font-serif); font-size: var(--fs-display); line-height: 1.1; }
    .of { font-family: var(--font-ui); font-size: var(--fs-body); color: var(--text-muted); }
    .seg > button { padding: 0 12px; font-size: var(--fs-ctl); }
    .prefixes { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag { padding: 3px 10px; border: var(--line); border-radius: var(--r-pill); font-family: var(--font-mono); font-size: var(--fs-mono); color: var(--text); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tag.more { color: var(--text-muted); }
    .sec { margin-top: var(--sp-2); }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sp-2); }
    .grid button { justify-content: center; }
    .grid .wide { grid-column: 1 / -1; }
    .order { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--sp-2); }
    .order .icon-only { width: auto; }
    .sort { justify-content: center; }
    .hint { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-mono); font-weight: 400; }
    .touch button { min-height: 48px; }
    .touch .seg > button { min-height: 40px; }
    .badge { margin-left: 2px; padding: 0 6px; border-radius: var(--r-pill); background: var(--accent-soft); font-size: 0.72rem; line-height: 1.5; }
</style>
