<!-- A docked tool window: eyebrow + serif title, collapse and close. Collapsing reuses the existing
     Controls collapse motion (same timings / easing as the Preview controls). -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';

    export let eyebrow = '';
    export let title: string;
    export let collapsed = false;
    export let closable = true;
    export let fill = false;     // take the remaining height of the dock
    export let id = '';

    import { createEventDispatcher } from 'svelte';
    const dispatch = createEventDispatcher<{ close: void }>();
</script>

<section class="tool-window" class:collapsed class:fill {id} aria-label={title}>
    <header>
        <div class="tw-heading">
            {#if eyebrow}<span class="eyebrow">{eyebrow}</span>{/if}
            <h3 class="ws-title">{title}</h3>
        </div>
        <slot name="actions" />
        <button type="button" class="btn-flat icon-only tw-btn" aria-expanded={!collapsed} aria-label={collapsed ? 'Expand ' + title : 'Collapse ' + title} on:click={() => { collapsed = !collapsed; }}>
            <Icon name={collapsed ? 'chevron-down' : 'chevron-up'} size={18} />
        </button>
        {#if closable}
            <button type="button" class="btn-flat icon-only tw-btn" aria-label={'Close ' + title} on:click={() => dispatch('close')}>
                <Icon name="x" size={18} />
            </button>
        {/if}
    </header>
    <div class="tw-wrap" aria-hidden={collapsed}>
        <div class="tw-body"><slot /></div>
    </div>
</section>

<style>
    .tool-window {
        display: flex;
        flex-direction: column;
        min-height: 0;
        background: var(--surface);
        border: var(--line);
        border-radius: var(--r-window);
        overflow: hidden;
        flex: none;
    }
    .tool-window.fill:not(.collapsed) { flex: 1 1 auto; }

    header {
        display: flex;
        align-items: center;
        gap: var(--sp-1);
        padding: var(--sp-2) var(--sp-1) var(--sp-2) var(--sp-4);
        border-bottom: var(--line);
        flex: none;
    }
    .collapsed header { border-bottom-color: transparent; }
    .tw-heading { flex: 1 1 auto; min-width: 0; }
    .tw-heading .ws-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tw-btn { width: 34px; min-height: 34px; color: var(--text-muted); }

    /* same collapse motion as the Preview "Controls" panel */
    .tw-wrap {
        display: grid;
        grid-template-rows: 1fr;
        min-height: 0;
        flex: 1 1 auto;
        transition: grid-template-rows 320ms cubic-bezier(0.65, 0, 0.35, 1), opacity 280ms var(--ease-std) 40ms;
    }
    .collapsed .tw-wrap {
        grid-template-rows: 0fr;
        flex: 0 0 auto;
        opacity: 0;
        visibility: hidden;
        transition: grid-template-rows 320ms cubic-bezier(0.65, 0, 0.35, 1), opacity 240ms var(--ease-std), visibility 0s linear 320ms;
    }
    .tw-body {
        min-height: 0;
        overflow: auto;
        padding: var(--sp-3) var(--sp-4) var(--sp-4);
        display: flex;
        flex-direction: column;
    }
    @media (prefers-reduced-motion: reduce) { .tw-wrap, .collapsed .tw-wrap { transition: none; } }
</style>
