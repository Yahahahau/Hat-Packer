<!-- Preview before anything was imported: the same stage area, quiet, with one instruction and the import action. -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
</script>

<div class="pv-empty">
    <div class="pv-stage">
        <span class="pv-icon" aria-hidden="true"><Icon name="film" size={20} /></span>
        <p class="pv-title">No animation to preview</p>
        <p class="pv-text">Import frames to see the animation play here.</p>
    </div>
</div>

<style>
    .pv-empty { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
    .pv-stage {
        flex: 1 1 auto;
        min-height: 180px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        padding: var(--sp-4);
        text-align: center;
        border: 1px dashed var(--border);
        border-radius: var(--r-inner);
        background: var(--surface-2);
    }
    .pv-icon { color: var(--text-muted); margin-bottom: 4px; }
    .pv-title { margin: 0; font-weight: 600; color: var(--text); font-size: var(--fs-body); }
    .pv-text { margin: 0; color: var(--text-muted); font-size: 0.82rem; }
</style>
