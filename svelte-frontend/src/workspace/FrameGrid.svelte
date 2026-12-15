<!-- The asset view shared by all layouts: every frame as a card, range selection, empty state.
     `density` only changes card size; the logic is identical everywhere. -->
<script lang="ts">
    import SpriteFrame from '../components/SpriteFrame.svelte';
    import Icon from '../components/Icon.svelte';
    import { spriteframes } from '../stores';
    import { wsApi } from './workspace';

    export let rangeSelectionMode = false;
    export let density: 'comfortable' | 'compact' = 'comfortable';

    let rangeStartIdx: number | null = null;

    function onRangeClick(index: number)
    {
        if(!rangeSelectionMode) return;
        if(rangeStartIdx === null) { rangeStartIdx = index; return; }
        const start = Math.min(rangeStartIdx, index), end = Math.max(rangeStartIdx, index);
        rangeSelectionMode = false;
        rangeStartIdx = null;
        spriteframes.update((prev) => {
            for(let i = start; i <= end; i++) prev[i].selected = !prev[i].selected;
            return prev;
        });
    }
    $: if(!rangeSelectionMode) rangeStartIdx = null;

    // number every frame inside its animation prefix, in list order (same order the preview and XML use)
    $: animIdx = (() => {
        const seen = new Map<string, number>();
        const out = new Map<string, number>();
        for(const f of $spriteframes) { const n = (seen.get(f.animationPrefix) || 0) + 1; seen.set(f.animationPrefix, n); out.set(f.sprId, n); }
        return out;
    })();
</script>

<div class="frame-area">
    {#if rangeSelectionMode}
        <div id="range-hint" role="status">
            <span>{rangeStartIdx === null ? 'Range select: tap the first frame of the range' : 'Range select: now tap the last frame of the range'}</span>
            <button type="button" class="btn-flat" on:click={() => { rangeSelectionMode = false; }}>Cancel</button>
        </div>
    {/if}

    <div id="sprite-frames" class:range-mode={rangeSelectionMode} class:compact={density === 'compact'}>
        {#each $spriteframes as dat, idx (dat.sprId)}
            <SpriteFrame {rangeSelectionMode} animIndex={animIdx.get(dat.sprId) || 0} onRangeClick={() => { onRangeClick(idx); }} bind:frameInfo={dat} />
        {/each}
        {#if $spriteframes.length === 0}
            <!-- clean empty workspace: one short instruction and the import actions, no artwork -->
            <div id="empty-state">
                <span class="es-icon" aria-hidden="true"><Icon name="image-plus" size={22} /></span>
                <h2 class="ws-title">No frames yet</h2>
                <p>Import PNG frames, a ZIP of frames, or a spritesheet with its XML to start.</p>
                <div class="empty-actions">
                    <button class="btn-primary with-icon" disabled={$wsApi.importing} on:click={$wsApi.addPNGs}><Icon name="image-plus" size={16} /> Add PNGs</button>
                    <button class="with-icon" disabled={$wsApi.importing} on:click={$wsApi.addZip}><Icon name="archive" size={16} /> ZIP</button>
                    <button class="with-icon" on:click={$wsApi.addSpritesheet}><Icon name="sheet" size={16} /> Spritesheet + XML</button>
                </div>
            </div>
        {/if}
    </div>
</div>

<style>
    .frame-area {
        display: flex;
        flex-direction: column;
        gap: var(--sp-2);
        min-height: 0;
        min-width: 0;
        height: 100%;
    }

    #sprite-frames {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-y;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(var(--frame-min), 1fr));
        grid-auto-rows: max-content;
        align-content: start;
        gap: var(--sp-2);
        padding: var(--sp-2);
    }
    #sprite-frames.compact { gap: 6px; padding: 6px; }

    #sprite-frames.range-mode {
        border-radius: var(--r-inner);
        box-shadow: inset 0 0 0 2px var(--accent);
    }

    #range-hint {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--sp-2);
        padding: 4px 4px 4px 12px;
        border-radius: var(--r-inner);
        background: var(--accent-soft);
        border: 1px solid var(--border-strong);
        font-size: var(--fs-body);
    }

    #empty-state {
        grid-column: 1 / -1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--sp-1);
        min-height: 100%;
        padding: var(--sp-5) var(--sp-4);
        text-align: center;
        color: var(--text-muted);
    }
    .es-icon {
        display: inline-flex; align-items: center; justify-content: center;
        width: 44px; height: 44px; margin-bottom: var(--sp-2);
        border: var(--line); border-radius: var(--r-window);
        background: var(--surface-2); color: var(--text-muted);
    }
    #empty-state .ws-title { font-size: 1.1rem; }
    #empty-state p { margin: 2px 0 var(--sp-3); max-width: 28rem; font-size: var(--fs-body); line-height: 1.5; }
    .empty-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--sp-2); }
</style>
