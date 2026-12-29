<!-- Choose one value: a button that shows it and a Bubble with the choices (instead of the browser's own list).
     Keyboard like a native list: arrows, Home / End, letters, Enter, Esc. -->
<script lang="ts" context="module">
    export interface Choice { value: string; label: string; group?: string; note?: string; hint?: string }
    let uid = 0;
</script>
<script lang="ts">
    import { createEventDispatcher, tick } from 'svelte';
    import Bubble from './Bubble.svelte';
    import Icon from './Icon.svelte';
    import { playUiSound } from '../sounds';

    export let options: Choice[];
    export let value: string;
    export let id = 'pick-' + ++uid;
    export let name: string | undefined = undefined;
    export let label: string | undefined = undefined;
    export let small = false;

    const dispatch = createEventDispatcher<{ change: string }>();
    let btn: HTMLButtonElement;
    let shown = false;
    let at = -1;
    $: current = options.find((o) => o.value === value);

    function open() { at = Math.max(0, options.findIndex((o) => o.value === value)); shown = true; }
    function choose(o: Choice)
    {
        shown = false;
        playUiSound('menu');
        if(o.value === value) return;
        value = o.value;
        dispatch('change', o.value);
    }
    async function go(i: number)
    {
        at = Math.min(options.length - 1, Math.max(0, i));
        await tick();
        document.getElementById(`${id}-o${at}`)?.scrollIntoView({ block: 'nearest' });
    }
    let typed = '', typedAt = 0;
    function key(e: KeyboardEvent)
    {
        if(e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key;
        if(!shown)
        {
            if(k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); open(); }
            return;
        }
        if(k === 'Tab') { shown = false; return; }
        e.stopPropagation();   // the arrows must not move the pose or the selection behind the list
        if(k === 'Escape') shown = false;
        else if(k === 'ArrowDown') go(at + 1);
        else if(k === 'ArrowUp') go(at - 1);
        else if(k === 'Home') go(0);
        else if(k === 'End') go(options.length - 1);
        else if(k === 'Enter' || k === ' ') { if(options[at]) choose(options[at]); }
        else if(k.length === 1)
        {
            typed = (e.timeStamp - typedAt < 700 ? typed : '') + k.toLowerCase();
            typedAt = e.timeStamp;
            const i = options.findIndex((o) => o.label.toLowerCase().startsWith(typed));
            if(i >= 0) go(i);
        }
        else return;
        e.preventDefault();
    }
</script>

<button type="button" class="picker" class:small {id} {name} bind:this={btn} role="combobox" aria-haspopup="listbox" aria-expanded={shown}
    aria-controls="{id}-list" aria-label={label ? `${label}: ${current?.label ?? ''}` : undefined} aria-activedescendant={shown && at >= 0 ? `${id}-o${at}` : undefined}
    on:click={() => { if(shown) shown = false; else open(); }} on:keydown={key}>
    <span class="t">{current?.label ?? value ?? ''}</span>
    <span class="chev" class:open={shown}><Icon name="chevron-down" size={small ? 14 : 16} /></span>
</button>
{#if shown}
    <Bubble anchor={btn} minWidth={Math.min(280, btn.offsetWidth)} on:close={() => { shown = false; }}>
        <div role="listbox" id="{id}-list" aria-label={label}>
            {#each options as o, i (o.value)}
                {#if o.group && o.group !== options[i - 1]?.group}<div class="bubble-row group" aria-hidden="true">{o.group}</div>{/if}
                <!-- svelte-ignore a11y-click-events-have-key-events -->
                <div class="bubble-row opt" class:at={i === at} id="{id}-o{i}" role="option" tabindex="-1" aria-selected={o.value === value} data-value={o.value} data-note={o.note}
                    on:click={() => choose(o)} on:pointermove={(e) => { if(e.pointerType === 'mouse') at = i; }}>
                    {#if o.note}<span class="note-dot"></span>{/if}
                    <span class="t">{o.label}</span>
                    {#if o.hint}<span class="hint">{o.hint}</span>{/if}
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.2 15.6 6.6 12M10.2 15.6 17.4 8.4" /></svg>
                </div>
            {/each}
        </div>
    </Bubble>
{/if}

<style>
    .picker {
        display: inline-flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        min-width: 0;
        min-height: var(--tap);
        padding: 0 10px 0 12px;
        font-weight: 500;
        text-align: left;
    }
    .picker.small { min-height: 30px; padding: 0 5px 0 8px; gap: 3px; font-size: 0.78rem; }
    .t { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: inherit; color: inherit; }
    .chev { flex: none; display: inline-flex; color: var(--text-muted); transition: transform 0.26s cubic-bezier(0.34, 1.3, 0.64, 1); }
    .chev.open { transform: scaleY(-1); }

    .opt { display: flex; align-items: center; gap: 10px; min-height: max(38px, var(--tap)); padding: 4px 8px 4px 11px; border-radius: 10px; cursor: pointer; outline: none; }
    .opt .t { white-space: normal; overflow-wrap: anywhere; }
    .opt.at { background: var(--bubble-hover); }
    .opt:active { background: var(--bubble-hover); }
    .opt[aria-selected="true"] { color: var(--accent-text); font-weight: 600; }
    .hint { flex: none; font-size: 0.76rem; font-weight: 400; color: var(--text-muted); }
    .opt svg { flex: none; width: 22px; height: 22px; opacity: 0; }
    .opt[aria-selected="true"] svg { opacity: 1; }
    .opt path { fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
    .group { padding: 10px 11px 3px; font-size: 0.76rem; color: var(--text-muted); }
    .group:first-child { padding-top: 4px; }
    @media (prefers-reduced-motion: reduce) { .chev { transition: none; } }
</style>
