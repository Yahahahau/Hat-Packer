<script lang="ts">
    import Modal from "./Modal.svelte";
    import PreviewPane from "../workspace/PreviewPane.svelte";

    export let showView = false;
</script>

<!-- the full animation workspace (full screen on phones); the docked PC / Tablet windows use the same PreviewPane -->
<Modal bind:showModal={showView} size="lg" full>
    <h4 slot="header">Animation Preview</h4>
    <PreviewPane active={showView} />
</Modal>
