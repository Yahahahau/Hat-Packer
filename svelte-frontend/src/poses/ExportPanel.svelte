<!-- Engine export: checks, V-Slice optimization, then one button. PC / Tablet side panel, phone sheet. -->
<script lang="ts">
    import Icon from '../components/Icon.svelte';
    import { segPill } from '../morph';
    import { recordHistory } from '../history';
    import { wsApi } from '../workspace/workspace';
    import { patchChar, poseState } from './model';
    import type { CharSettings, Engine, Pose, TextureChoice } from './model';
    import { boxOf, spritesReady } from './sprites';
    import { BF_HEIGHT, ENGINE_NAMES, autoQuality, charId, checkCharacter, estimateSide } from './charexport';
    import type { CharResult } from './charexport';

    export let list: Pose[];
    export let ref: Pose;
    export let charname: string;

    const ENGINES: Engine[] = [ 'vslice', 'psych', 'codename' ];
    const SHORT: Record<Engine, string> = { vslice: 'V-Slice', psych: 'Psych', codename: 'Codename' };
    const TEX: [TextureChoice, string][] = [ [ 'auto', 'Auto' ], [ '1', '100%' ], [ '0.75', '75%' ], [ '0.5', '50%' ] ];
    const PAD = 2;

    $: c = $poseState.char;
    $: frames = list.filter((p) => !p.set.skip).flatMap((p) => p.frames);
    $: refH = ($spritesReady, (() => { const b = boxOf(ref.frames); return b ? b.b - b.t : 0; })());
    $: quality = ($spritesReady, c.pixel ? 1 : c.texture === 'auto' ? autoQuality(frames, c, PAD) : parseFloat(c.texture));
    $: side = ($spritesReady, estimateSide(frames, quality, PAD));
    $: checks = checkCharacter(list, c, side);
    $: blocked = checks.some((k) => k.level === 'error') || !charId(charname);
    $: tall = Math.round(refH * (drag ?? c.scale));
    $: if(result && charId(charname) + c.engine !== resultFor) result = null;

    function set(p: Partial<CharSettings>, what: string) { recordHistory(what); patchChar(p); }
    // the slider moves freely, the value is stored on release (one undo step)
    let drag: number | null = null;
    const toScale = (v: number) => Math.round(v) / 100;
    $: maxScale = Math.max(200, Math.ceil(c.scale * 100), c.pixel ? 800 : 200);

    let result: CharResult | null = null, resultFor = '';
    async function run() { const r = await $wsApi.exportCharacter(); if(r) { result = r; resultFor = charId(charname) + c.engine; } }
    const mb = (n: number) => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
</script>

<div class="ep">
    <div class="seg eng" role="group" aria-label="Engine" use:segPill={c.engine}>
        {#each ENGINES as e (e)}<button type="button" aria-pressed={c.engine === e} on:click={() => { if(c.engine !== e) set({ engine: e }, 'Engine'); }}>{SHORT[e]}</button>{/each}
    </div>

    <label class="field"><span class="lbl">Character name</span>
        <input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="My character" bind:value={charname} />
        {#if charId(charname)}<span class="sub">ID in the game: <span class="mono">{charId(charname)}</span></span>
        {:else if (charname ?? '').trim()}<span class="sub bad">Use at least one English letter or number (the game needs it for the file name).</span>{/if}
    </label>

    <ul class="checks" aria-label="Checks">
        {#each checks as k (k.text)}<li class={k.level}><Icon name={k.level === 'ok' ? 'check' : 'alert'} size={18} /><span>{k.text}</span></li>{/each}
    </ul>

    <div class="field">
        <div class="row"><span class="lbl">Size in the game</span><span class="num val">{Math.round((drag ?? c.scale) * 100)}%</span></div>
        <input type="range" min="10" max={maxScale} step="1" value={Math.round((drag ?? c.scale) * 100)} aria-label="Size in the game (percent)"
            on:input={(e) => { drag = toScale(+e.currentTarget.value); }} on:change={(e) => { const v = toScale(+e.currentTarget.value); drag = null; if(v !== c.scale) set({ scale: v }, 'Character size'); }} />
        <div class="sizes" aria-hidden="true">
            <i style="height:{Math.min(100, 100 * BF_HEIGHT / Math.max(BF_HEIGHT, tall, 1))}%"><b>BF</b></i>
            <i class="me" style="height:{Math.min(100, 100 * tall / Math.max(BF_HEIGHT, tall, 1))}%"></i>
        </div>
        <div class="row"><span class="sub"><span class="num">{tall}</span> px tall. Boyfriend is <span class="num">{BF_HEIGHT}</span>.</span>
            <button type="button" class="small" disabled={!refH || tall === BF_HEIGHT} on:click={() => set({ scale: Math.round(BF_HEIGHT / refH * 1000) / 1000 }, 'Character size')}>Match BF</button></div>
    </div>

    <div class="field">
        <span class="lbl">Texture quality</span>
        <div class="seg" role="group" aria-label="Texture quality" use:segPill={c.texture + c.pixel}>
            {#each TEX as [ v, t ] (v)}<button type="button" disabled={c.pixel} aria-pressed={c.texture === v} on:click={() => { if(c.texture !== v) set({ texture: v }, 'Texture quality'); }}>{t}</button>{/each}
        </div>
        <span class="sub">{#if side > 0}{c.pixel ? 'Pixel art stays at 100%.' : c.texture === 'auto' ? `Auto picks ${Math.round(quality * 100)}%.` : ''} Sheet about <span class="num">{Math.round(side / 10) * 10}</span> px, same size in the game.{:else}Reading the poses...{/if}</span>
    </div>

    <div class="field">
        <span class="lbl">The drawing looks to the</span>
        <div class="seg" role="group" aria-label="Facing" use:segPill={c.faces}>
            <button type="button" aria-pressed={c.faces === 'left'} on:click={() => { if(c.faces !== 'left') set({ faces: 'left' }, 'Facing'); }}><Icon name="arrow-left" size={16} /> Left (like BF)</button>
            <button type="button" aria-pressed={c.faces === 'right'} on:click={() => { if(c.faces !== 'right') set({ faces: 'right' }, 'Facing'); }}>Right (like Dad) <Icon name="arrow-right" size={16} /></button>
        </div>
    </div>

    <label class="check" for="char-pixel"><input type="checkbox" id="char-pixel" checked={c.pixel} on:change={(e) => set({ pixel: e.currentTarget.checked }, 'Pixel art')} /> Pixel art (hard edges)</label>

    <label class="field"><span class="lbl">Health icon</span>
        <input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="face (default icon)" value={c.icon} on:change={(e) => set({ icon: e.currentTarget.value.trim() }, 'Health icon')} />
    </label>

    <div class="go">
        <button type="button" class="btn-primary with-icon" disabled={blocked || $wsApi.busy} on:click={run}><Icon name="download" size={18} /> Export for {ENGINE_NAMES[c.engine]}</button>
        {#if !charId(charname)}<span class="sub">Type a character name to enable export.</span>{/if}
        {#if result}
            <div class="done" role="status">
                <strong>{result.fileName}</strong>
                <span>Sheet <span class="num">{result.sheet[0]} x {result.sheet[1]}</span>, texture {Math.round(result.quality * 100)}%, PNG {mb(result.png)}, video memory {mb(result.sheet[0] * result.sheet[1] * 4)}.</span>
                {#if result.unique < result.frames}<span><span class="num">{result.frames}</span> frames share <span class="num">{result.unique}</span> images.</span>{/if}
                <span>Unzip it into the game's <span class="mono">mods</span> folder.</span>
            </div>
        {/if}
    </div>
</div>

<style>
    .ep { display: flex; flex-direction: column; gap: var(--sp-4); }
    .field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .lbl { font-size: var(--fs-ctl); font-weight: 600; font-family: var(--font-ui); letter-spacing: 0; color: var(--text); }
    .sub { font-size: 0.8rem; color: var(--text-muted); font-family: var(--font-ui); letter-spacing: 0; line-height: 1.4; }
    .bad { color: var(--danger); }
    .mono { font-family: var(--font-mono); }
    .row { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); }
    .val { font-size: var(--fs-ctl); }
    input[type="text"] { width: 100%; }
    input[type="range"] { width: 100%; accent-color: var(--accent); min-height: 32px; margin: 0; touch-action: pan-y; }
    .seg { display: flex; }
    .seg > button { flex: 1 1 0; min-width: 0; padding: 0 6px; font-size: var(--fs-ctl); position: relative; isolation: isolate; display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; }
    .small { min-height: 34px; padding: 0 12px; font-size: 0.8rem; flex: none; }
    .checks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .checks li { display: flex; gap: 8px; align-items: flex-start; font-size: 0.84rem; line-height: 1.35; }
    .checks li :global(svg) { margin-top: 1px; }
    .ok :global(svg) { color: var(--success); }
    .error, .error :global(svg) { color: var(--danger); }
    .warn :global(svg) { color: var(--mark); }
    .sizes { height: 64px; display: flex; align-items: flex-end; gap: 8px; padding: 0 2px; border-bottom: 1px solid var(--border-strong); }
    .sizes i { position: relative; width: 34px; border-radius: 6px 6px 0 0; background: var(--surface-3); transition: height 120ms linear; font-style: normal; }
    .sizes i.me { background: var(--accent); background-image: var(--btn-grad-primary); }
    .sizes b { position: absolute; inset: auto 0 3px; text-align: center; font-size: 0.68rem; font-weight: 600; color: var(--text-muted); }
    .check { display: flex; align-items: center; gap: 8px; font-size: var(--fs-ctl); min-height: var(--tap); }
    .go { display: flex; flex-direction: column; gap: 8px; }
    .go .btn-primary { justify-content: center; min-height: max(44px, var(--tap)); }
    .done { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: var(--line); border-radius: var(--r-inner); background: var(--surface-2); font-size: 0.82rem; line-height: 1.4; animation: hp-card-pop 0.45s var(--ease-spring) backwards; }
    .done strong { overflow-wrap: anywhere; }
</style>
