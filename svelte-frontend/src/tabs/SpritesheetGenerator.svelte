<!-- Spritesheet mode: one controller (logic, dialogs) + the layout for the current device class.
     The layouts are separate components with their own structure; switching (resize / rotate) keeps
     all project data because it lives in the stores and in the controller, which is never unmounted. -->
<script lang="ts">
    import SpritesheetGenControls from '../components/SpritesheetGenControls.svelte';
    import PCLayout from '../layouts/PCLayout.svelte';
    import TabletLayout from '../layouts/TabletLayout.svelte';
    import MobileLayout from '../layouts/MobileLayout.svelte';
    import { layoutClass } from '../device';
    import type { Wasm_T } from '../global';

    export let wasm: Wasm_T;
    export let charname: string;

    let rangeSelectionMode = false;
</script>

{#if $layoutClass === 'desktop'}
    <PCLayout bind:rangeSelectionMode />
{:else if $layoutClass === 'tablet'}
    <TabletLayout bind:rangeSelectionMode />
{:else}
    <MobileLayout bind:rangeSelectionMode bind:charname />
{/if}

<SpritesheetGenControls bind:rangeSelectionMode bind:charname wasm={wasm} />
