<!-- Spritesheet mode: the layout for the current device class. The controller (logic, dialogs) is mounted in App.svelte.
     The layouts are separate components with their own structure; switching (resize / rotate) keeps
     all project data because it lives in the stores and in the controller, which is never unmounted. -->
<script lang="ts">
    import PCLayout from '../layouts/PCLayout.svelte';
    import TabletLayout from '../layouts/TabletLayout.svelte';
    import MobileLayout from '../layouts/MobileLayout.svelte';
    import { layoutClass } from '../device';

    export let charname: string;

    export let rangeSelectionMode = false;
</script>

{#if $layoutClass === 'desktop'}
    <PCLayout bind:rangeSelectionMode />
{:else if $layoutClass === 'tablet'}
    <TabletLayout bind:rangeSelectionMode />
{:else}
    <MobileLayout bind:rangeSelectionMode bind:charname />
{/if}
