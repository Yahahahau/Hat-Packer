<!-- Settings of the picked pose: name in the game, position, speed. PC / Tablet side panel, phone sheet. -->
<script lang="ts">
    import Picker from '../components/Picker.svelte';
    import { noteOf } from '../notes';
    import Check from '../components/Check.svelte';
    import Icon from '../components/Icon.svelte';
    import { recordHistory } from '../history';
    import { NAME_GROUPS, activePrefix, isKnownName, liveMove, patchChar, patchPose } from './model';
    import type { Pose } from './model';

    export let pose: Pose;
    export let ref: Pose;
    export let list: Pose[];

    $: pos = $liveMove && $liveMove.prefix === pose.prefix ? $liveMove : pose.set;
    $: isRef = pose.prefix === ref.prefix;
    let custom = false;
    let forPrefix = '';
    $: if(pose.prefix !== forPrefix) { forPrefix = pose.prefix; custom = false; }
    $: known = isKnownName(pose.name);
    $: takenBy = (n: string) => list.find((p) => p.name === n && p.prefix !== pose.prefix);

    $: names = [
        ...NAME_GROUPS.flatMap(([ group, list ]) => list.map((n) => ({ value: n, label: n, group, note: noteOf(n), hint: takenBy(n) ? 'used' : '' }))),
        { value: '*', label: 'Other name...', group: 'Your own' },
    ];

    function pick(v: string)
    {
        if(v === '*') { custom = true; return; }
        custom = false;
        activePrefix.set(pose.prefix);   // the list is sorted by name: stay on this pose
        recordHistory('Name pose');
        // the pose that had this name goes back to its own prefix, so a name is never used twice
        const other = takenBy(v);
        if(other) patchPose(other.prefix, { name: other.prefix });
        patchPose(pose.prefix, { name: v });
    }
    function typed(v: string) { v = v.trim(); if(v && v !== pose.name) { activePrefix.set(pose.prefix); recordHistory('Name pose'); patchPose(pose.prefix, { name: v }); } }
    function setNum(k: 'dx' | 'dy' | 'fps', v: string)
    {
        const n = Math.round(parseFloat(v));
        if(!isFinite(n) || n === pose.set[k]) return;
        recordHistory(k === 'fps' ? 'Pose speed' : 'Move ' + pose.name);
        patchPose(pose.prefix, { [k]: k === 'fps' ? Math.min(60, Math.max(1, n)) : Math.min(20000, Math.max(-20000, n)) });
    }
    const val = (e: Event) => (e.currentTarget as HTMLInputElement).value;
</script>

<div class="pp">
    <div class="field">
        <span class="lbl">Name in the game</span>
        <Picker label="Name in the game" value={custom || !known ? '*' : pose.name} on:change={(e) => pick(e.detail)} options={names} />
        {#if custom || !known}
            <input type="text" value={pose.name} autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Own animation name" on:change={(e) => typed(val(e))} />
        {/if}
        <p class="sub"><span class="mono">{pose.prefix}</span>, {pose.frames.length} frame{pose.frames.length === 1 ? '' : 's'}</p>
    </div>

    <div class="field">
        <span class="lbl">Position</span>
        <div class="pair">
            <label><span>Right</span><input type="number" inputmode="numeric" value={pos.dx} on:change={(e) => setNum('dx', val(e))} /></label>
            <label><span>Down</span><input type="number" inputmode="numeric" value={pos.dy} on:change={(e) => setNum('dy', val(e))} /></label>
        </div>
    </div>

    <div class="field">
        <span class="lbl">Speed</span>
        <div class="pair">
            <label><span>FPS</span><input type="number" inputmode="numeric" min="1" max="60" value={pose.set.fps} on:change={(e) => setNum('fps', val(e))} /></label>
            <label class="check" for="pose-loop"><Check id="pose-loop" checked={pose.set.loop} on:change={(e) => { recordHistory('Pose loop'); patchPose(pose.prefix, { loop: e.currentTarget.checked }); }} /> Loop</label>
        </div>
    </div>

    <label class="check" for="pose-export"><Check id="pose-export" checked={!pose.set.skip} on:change={(e) => { recordHistory('Pose export'); patchPose(pose.prefix, { skip: !e.currentTarget.checked }); }} /> Include in the export</label>

    <button type="button" class="with-icon" disabled={isRef} on:click={() => { recordHistory('Reference pose'); patchChar({ ref: pose.prefix }); }}>
        <Icon name="layers" size={18} /> {isRef ? 'This is the reference pose' : 'Use as reference (ghost)'}
    </button>
</div>

<style>
    .pp { display: flex; flex-direction: column; gap: var(--sp-3); }
    .field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .lbl { font-size: var(--fs-ctl); font-weight: 600; }
    .field input[type="text"], .field input[type="number"] { width: 100%; min-width: 0; }
    .sub { margin: 0; font-size: 0.8rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; }
    .mono { color: var(--text); }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sp-2); }
    .pair label { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: var(--fs-ctl); }
    .pair label:not(.check) > span { color: var(--text-muted); flex: none; }
    .check { display: flex; align-items: center; gap: 8px; font-size: var(--fs-ctl); min-height: var(--tap); }
    .with-icon { justify-content: center; }
</style>
