<!-- The asset view shared by all layouts: every frame as a card, range selection, empty state.
     `density` only changes card size; the logic is identical everywhere. -->
<script lang="ts">
    import SpriteFrame from '../components/SpriteFrame.svelte';
    import Icon from '../components/Icon.svelte';
    import { spriteframes } from '../stores';
    import { wsApi } from './workspace';
    import { segPill } from '../morph';
    import { afterUpdate } from 'svelte';
    import { settleGrid, shoot } from '../motion';
    import type { GridShot } from '../motion';

    export let rangeSelectionMode = false;
    export let density: 'comfortable' | 'compact' = 'comfortable';

    // ---- selection model ----
    // click / tap         : toggle one frame, it becomes the anchor
    // Shift + click       : apply the anchor's state (selected / not) to every frame between anchor and click
    // Range (button)      : tap the first frame, then the last; the frames in between are previewed live
    //                       (hover on PC) and get selected - or deselected, switchable in the hint bar
    // keys (frames area)  : Ctrl/Cmd+A all, Esc cancel range / clear, Ctrl/Cmd+C copy, Ctrl/Cmd+V paste
    let anchorIdx: number | null = null;
    let rangeStartIdx: number | null = null;
    let hoverIdx: number | null = null;
    let rangeAction: 'select' | 'deselect' = 'select';
    let gridEl: HTMLDivElement;

    function applyRange(a: number, b: number, value: boolean)
    {
        const start = Math.min(a, b), end = Math.max(a, b);
        spriteframes.update((prev) => {
            for(let i = start; i <= end && i < prev.length; i++) prev[i].selected = value;
            return prev;
        });
        const n = end - start + 1;
        $wsApi.notify(`${value ? 'Selected' : 'Deselected'} frames ${start + 1}\u2013${end + 1} (${n}).`);
    }

    function pick(idx: number, e: MouseEvent | KeyboardEvent)
    {
        if(rangeSelectionMode)
        {
            if(rangeStartIdx === null)
            {
                rangeStartIdx = idx;
                // starting on a selected frame while selecting would change nothing there: keep the user's choice
                return;
            }
            applyRange(rangeStartIdx, idx, rangeAction === 'select');
            anchorIdx = idx;
            rangeSelectionMode = false;
            return;
        }
        if(e.shiftKey && anchorIdx !== null && anchorIdx < $spriteframes.length)
        {
            applyRange(anchorIdx, idx, $spriteframes[anchorIdx].selected);
            return;
        }
        spriteframes.update((prev) => { prev[idx].selected = !prev[idx].selected; return prev; });
        anchorIdx = idx;
    }

    $: if(!rangeSelectionMode) { rangeStartIdx = null; hoverIdx = null; }
    $: if(rangeSelectionMode && rangeStartIdx === null) rangeAction = 'select';
    // preview of the range while picking (PC: follows the pointer; touch: only the start is marked)
    $: rangeLo = rangeStartIdx === null ? -1 : Math.min(rangeStartIdx, hoverIdx ?? rangeStartIdx);
    $: rangeHi = rangeStartIdx === null ? -1 : Math.max(rangeStartIdx, hoverIdx ?? rangeStartIdx);
    function rangeStateOf(i: number, lo: number, hi: number, startI: number | null): '' | 'start' | 'in'
    {
        if(startI === null) return '';
        if(i === startI) return 'start';
        return i >= lo && i <= hi ? 'in' : '';
    }

    function typing(t: EventTarget | null)
    {
        const el = t as HTMLElement | null;
        return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'checkbox');
    }
    function onKey(e: KeyboardEvent)
    {
        // only when the frames are on screen and no dialog is open
        if(!gridEl || !gridEl.offsetParent || document.querySelector('dialog[open]') || typing(e.target)) return;
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();
        if(e.key === 'Escape')
        {
            if(rangeSelectionMode) { rangeSelectionMode = false; e.preventDefault(); }
            else if($wsApi.selectedCount > 0) { $wsApi.selectAll(false); e.preventDefault(); }
        }
        else if(mod && !e.shiftKey && !e.altKey && k === 'a' && $spriteframes.length) { $wsApi.selectAll(true); e.preventDefault(); }
        else if(mod && !e.shiftKey && !e.altKey && k === 'c')
        {
            // leave normal text copy alone
            const txt = window.getSelection && String(window.getSelection() || '');
            if(txt) return;
            if($wsApi.selectedCount > 0) { $wsApi.copySelection(); e.preventDefault(); }
        }
        else if(mod && !e.shiftKey && !e.altKey && k === 'v' && $wsApi.clipboardCount > 0) { $wsApi.paste(); e.preventDefault(); }
    }

    // visible area of every animation (all its frames together): the cels are framed on it
    $: views = (() => {
        const m = new Map<string, { l: number; t: number; r: number; b: number }>();
        for(const f of $spriteframes)
        {
            const l = -f.frameRect.frameX, t = -f.frameRect.frameY, r = l + f.transform.newWidth, b = t + f.transform.newHeight;
            const v = m.get(f.animationPrefix);
            if(!v) m.set(f.animationPrefix, { l, t, r, b });
            else { v.l = Math.min(v.l, l); v.t = Math.min(v.t, t); v.r = Math.max(v.r, r); v.b = Math.max(v.b, b); }
        }
        return m;
    })();

    // frames added, removed or put in another order: note where the cards are before the page changes, then let them glide
    let order = '', before: GridShot | null = null, changed = false;
    $: {
        const now = $spriteframes.map((f) => f.sprId).join('|');
        if(now !== order) { order = now; if(!changed) before = shoot(gridEl); changed = true; }
    }
    afterUpdate(() => { if(!changed || !gridEl) return; changed = false; settleGrid(gridEl, before); before = null; });

    // number every frame inside its animation prefix, in list order (same order the preview and XML use)
    $: animIdx = (() => {
        const seen = new Map<string, number>();
        const out = new Map<string, number>();
        for(const f of $spriteframes) { const n = (seen.get(f.animationPrefix) || 0) + 1; seen.set(f.animationPrefix, n); out.set(f.sprId, n); }
        return out;
    })();
</script>

<svelte:window on:keydown={onKey} />

<div class="frame-area">
    {#if rangeSelectionMode}
        <div id="range-hint" role="status" class:desel={rangeAction === 'deselect'}>
            <span class="rh-step num">{rangeStartIdx === null ? '1' : '2'}/2</span>
            <span class="rh-text">
                {#if rangeStartIdx === null}Tap the <strong>first</strong> frame of the range
                {:else}Now tap the <strong>last</strong> frame{#if hoverIdx !== null && hoverIdx !== rangeStartIdx}{" "}<span class="num">({rangeLo + 1}&ndash;{rangeHi + 1}, {rangeHi - rangeLo + 1} frames)</span>{:else}{" "}<span class="num">(from {rangeStartIdx + 1})</span>{/if}{/if}
            </span>
            <div class="seg rh-mode" role="group" aria-label="Range does" use:segPill={rangeAction}>
                <button type="button" aria-pressed={rangeAction === 'select'} on:click={() => { rangeAction = 'select'; }}>Select</button>
                <button type="button" aria-pressed={rangeAction === 'deselect'} on:click={() => { rangeAction = 'deselect'; }}>Deselect</button>
            </div>
            <button type="button" class="btn-flat" on:click={() => { rangeSelectionMode = false; }}>Cancel</button>
        </div>
    {/if}

    <div id="sprite-frames" bind:this={gridEl} class:range-mode={rangeSelectionMode} class:compact={density === 'compact'}>
        {#each $spriteframes as dat, idx (dat.sprId)}
            <SpriteFrame {rangeSelectionMode} animIndex={animIdx.get(dat.sprId) || 0} view={views.get(dat.animationPrefix) ?? null}
                runStart={idx === 0 || $spriteframes[idx - 1].animationPrefix !== dat.animationPrefix}
                runEnd={idx === $spriteframes.length - 1 || $spriteframes[idx + 1].animationPrefix !== dat.animationPrefix}
                rangeState={rangeStateOf(idx, rangeLo, rangeHi, rangeStartIdx)} {rangeAction}
                onPick={(e) => pick(idx, e)} onHover={(inside) => { if(rangeSelectionMode) hoverIdx = inside ? idx : (hoverIdx === idx ? null : hoverIdx); }}
                bind:frameInfo={dat} />
        {/each}
        {#if $spriteframes.length === 0}
            <!-- clean empty workspace: one short instruction and the import actions, no artwork -->
            <div id="empty-state">
                <span class="es-icon" aria-hidden="true"><Icon name="image-plus" size={28} /></span>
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
        position: relative;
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
        --grid-gap: 14px;
        gap: 20px var(--grid-gap);
        /* room for the selection ring; the soft edges tell that the list goes on */
        padding: 10px 6px 18px 4px;
        -webkit-mask-image: linear-gradient(transparent, #000 10px, #000 calc(100% - 18px), transparent);
        mask-image: linear-gradient(transparent, #000 10px, #000 calc(100% - 18px), transparent);
        scrollbar-width: thin;
        scrollbar-color: var(--surface-3) transparent;
    }
    #sprite-frames:has(> #empty-state) { align-content: center; }
    #sprite-frames.compact { --grid-gap: 10px; gap: 14px var(--grid-gap); padding: 8px 4px 16px; }

    #sprite-frames.range-mode {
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
        font-size: var(--fs-body);
        flex-wrap: wrap;
    }
    #range-hint.desel { background: var(--danger-soft); }
    .rh-step { flex: none; padding: 1px 8px; border-radius: var(--r-pill); background: var(--bg); font-size: 0.72rem; color: var(--text-muted); }
    .rh-text { flex: 1 1 200px; min-width: 0; }
    .rh-text .num { color: var(--text-muted); }
    .rh-mode > button { padding: 0 10px; font-size: 0.8rem; }
    /* the frames get a little room so the dashed range ring and the Start tag are not clipped */
    #sprite-frames.range-mode { padding-top: 18px; }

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
        width: 72px; height: 72px; margin-bottom: var(--sp-3);
        border-radius: var(--r-window);
        background: var(--cel); color: var(--text-muted);
    }
    #empty-state .ws-title { font-size: 1.25rem; }
    #empty-state p { margin: 2px 0 var(--sp-3); max-width: 28rem; font-size: 0.95rem; line-height: 1.5; text-wrap: balance; }
    .empty-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--sp-2); }
</style>
