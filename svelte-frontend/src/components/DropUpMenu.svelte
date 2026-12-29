<!-- A button with a menu of actions in a Bubble. -->
<script lang="ts">
    import Bubble from "./Bubble.svelte";
    import Icon from "./Icon.svelte";

    export let buttonText: string;
    export let icon = '';
    export let primary = false;
    export let disabled = false;
    // where the menu opens when there is room on both sides
    export let direction: 'up' | 'down' = 'up';

    let menuShown = false;
    let btn: HTMLButtonElement;

    function key(e: KeyboardEvent)
    {
        if(!menuShown) return;
        if(e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); menuShown = false; btn.focus(); return; }
        if(e.key === 'Tab') { menuShown = false; return; }
        const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if(!d) return;
        e.preventDefault();
        e.stopPropagation();
        const items = Array.from(menu?.querySelectorAll('button:not(:disabled)') ?? []) as HTMLElement[];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[i < 0 ? (d > 0 ? 0 : items.length - 1) : (i + d + items.length) % items.length]?.focus();
    }
    let menu: HTMLDivElement;
</script>

<div class="dropup">
    <button
        type="button"
        class:btn-primary={primary}
        {disabled}
        bind:this={btn}
        aria-haspopup="menu"
        aria-expanded={menuShown}
        on:click={() => { menuShown = !menuShown }}
        on:keydown={key}
    >
        {#if icon}<Icon name={icon} />{/if}
        <span>{buttonText}</span>
        <Icon name={direction === 'up' ? 'chevron-up' : 'chevron-down'} size={16} />
    </button>
    {#if menuShown}
        <Bubble anchor={btn} prefer={direction} minWidth={210} on:close={() => { menuShown = false; }}>
            <!-- svelte-ignore a11y-interactive-supports-focus -->
            <div bind:this={menu} role="menu" class="drop-up-menu" on:keydown={key} on:click|capture={() => { menuShown = false; }}><slot /></div>
        </Bubble>
    {/if}
</div>

<style>
    .dropup { position: relative; display: inline-flex; }
    .dropup > button { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
    .drop-up-menu { display: flex; flex-direction: column; gap: 2px; }
    /* menu entries are flat (see .drop-up-menu button in styles.css) */
    .drop-up-menu :global(button) {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        min-height: max(40px, var(--tap));
        justify-content: flex-start;
        text-align: left;
        white-space: nowrap;
    }
</style>
