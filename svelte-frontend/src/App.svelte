<script lang="ts">
	import { APP_NAME, APP_SUBTITLE, LOGO_URL } from './branding';
	import { deviceChoice } from './device';
	import Welcome from './components/Welcome.svelte';
    import AppTab from "./components/AppTab.svelte";
    import Icon from "./components/Icon.svelte";
    import IcongridGenerator from "./tabs/IcongridGenerator.svelte";
    import SpritesheetGenerator from "./tabs/SpritesheetGenerator.svelte";
    import SpritesheetGenControls from "./components/SpritesheetGenControls.svelte";
    import PoseStudio from "./poses/PoseStudio.svelte";
	import { saveState } from './project/project';
	import { tabRequest } from './workspace/workspace';
	import type { Wasm_T } from './global';
	import { APP_VERSION } from 'virtual:app-version';
	import { getTheme, applyTheme } from './theme';

	export let wasm: Wasm_T;
	let characterName: string;

	let curChoice = "spsh";
	let rangeSelectionMode = false;
	// other screens can ask for a tab (Export menu -> Pose Studio)
	$: if($tabRequest) { curChoice = $tabRequest; tabRequest.set(null); }
	const SAVE_TEXT = { idle: '', saving: 'Saving...', saved: 'Saved', error: 'Not saved', elsewhere: 'Not saved' };
	let darkMode = getTheme() === 'dark';

	// sliding highlight behind the mode tabs: measured from the selected tab and tweened to the next one
	function tabIndicator(node: HTMLElement, _choice: string)
	{
		function measure()
		{
			const el = node.querySelector<HTMLElement>('.app-tab.selected');
			if(!el) return;
			node.style.setProperty('--ind-x', el.offsetLeft + 'px');
			node.style.setProperty('--ind-w', el.offsetWidth + 'px');
		}
		measure();
		// no tween for the very first placement
		requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('ind-ready')));
		let ro: ResizeObserver | null = null;
		if(typeof ResizeObserver !== 'undefined')
		{
			ro = new ResizeObserver(measure);
			ro.observe(node);
			node.querySelectorAll('.app-tab').forEach((t) => ro.observe(t));
		}
		if(document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
		return {
			update() { requestAnimationFrame(measure); },
			destroy() { if(ro) ro.disconnect(); }
		};
	}

	function toggleTheme()
	{
		applyTheme(darkMode ? 'dark' : 'light');
	}

	// let test = wasm.greet("Friend!!");
</script>

{#if $deviceChoice === null}
<Welcome />
{:else}
<main id="app-shell" class:mode-icongrid={curChoice === "icongrid"}>
	<header id="app-header">
		<div id="brand">
			<img id="brand-logo" src={LOGO_URL} alt="" width="52" height="30" draggable="false" />
			<div id="brand-text">
				<h1 id="title">{APP_NAME} <span id="version">v{APP_VERSION}</span></h1>
				<div id="brand-sub">
					<span id="subtitle">{APP_SUBTITLE}</span>
					{#if $saveState.kind !== 'idle'}
						<span id="save-state" class={$saveState.kind} role="status" title={$saveState.note ?? 'The project is kept on this device'}>{SAVE_TEXT[$saveState.kind]}</span>
					{/if}
				</div>
			</div>
		</div>

		<div id="app-tabs" role="tablist" aria-label="Mode" use:tabIndicator={curChoice}>
			<span id="tab-indicator" aria-hidden="true"></span>
			<AppTab id="spsh" icon="sheet" bind:curChoice={curChoice} text="Spritesheet Generation" shortText="Spritesheet" />
			<AppTab id="poses" icon="pose" bind:curChoice={curChoice} text="Pose Studio" shortText="Poses" />
			<AppTab id="icongrid" icon="grid" bind:curChoice={curChoice} text="Icongrid Generation" shortText="Icongrid" />
		</div>

		<div id="header-tools">
			<div id="character-name-control">
				<label for="char-name">Character Name</label>
				<input type="text" name="char-name" id="char-name" placeholder="Character Name" autocomplete="off" autocapitalize="off" spellcheck="false" bind:value={characterName} />
			</div>

			<label for="dark-mode" id="theme-toggle" title="Toggle dark / light mode">
				<input type="checkbox" name="dark-mode" id="dark-mode" bind:checked={darkMode} on:change={toggleTheme}>
				<span class="switch-icon"><Icon name={darkMode ? 'moon' : 'sun'} size={18} /></span>
				<span class="switch-text">Dark Mode</span>
			</label>
		</div>
	</header>

	<!-- both modes stay mounted so switching tabs never discards what the user already added -->
	<div id="tab-container">
		<div class="pane pane-spsh" hidden={curChoice !== "spsh"}>
			<SpritesheetGenerator bind:charname={characterName} bind:rangeSelectionMode />
		</div>
		<div class="pane pane-poses" hidden={curChoice !== "poses"}>
			<PoseStudio shown={curChoice === "poses"} bind:charname={characterName} goSprites={() => { curChoice = 'spsh'; }} />
		</div>
		<div class="pane pane-icon" hidden={curChoice !== "icongrid"}>
			<IcongridGenerator bind:charname={characterName} wasm={wasm} />
		</div>
	</div>
	<!-- logic + dialogs + status toast: outside the panes, so they work in every tab -->
	<SpritesheetGenControls bind:rangeSelectionMode bind:charname={characterName} wasm={wasm} />
</main>
{/if}

<style>
	#app-shell {
		display: flex;
		flex-direction: column;
		height: 100vh;
		height: 100dvh;
		min-height: 520px;
		padding: var(--pad) var(--pad-x) var(--pad);
		padding-left: max(var(--pad-x), env(safe-area-inset-left));
		padding-right: max(var(--pad-x), env(safe-area-inset-right));
		padding-top: max(var(--pad), env(safe-area-inset-top));
		padding-bottom: max(var(--pad), env(safe-area-inset-bottom));
		gap: var(--gap);
	}

	#app-header {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 12px;
		padding: 8px 12px;
		background-color: var(--surface);
		border: 1px solid var(--outline);
		border-radius: var(--r-window);
		box-shadow: var(--shadow-1);
	}

	#brand {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	#brand-logo {
		display: block;
		height: 30px;
		width: auto;
		flex: none;
		object-fit: contain;
	}

	#brand-text {
		display: flex;
		flex-direction: column;
		line-height: 1.15;
	}

	#title {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		letter-spacing: -0.005em;
	}

	#version {
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--text-muted);
		vertical-align: middle;
		padding: 1px 6px;
		border: 1px solid var(--border);
		border-radius: 999px;
	}

	#subtitle {
		font-size: 0.78rem;
		color: var(--text-muted);
	}

	#brand-sub { display: flex; align-items: center; gap: 10px; white-space: nowrap; }
	#save-state { font-size: 0.72rem; color: var(--text-muted); display: inline-flex; align-items: center; gap: 5px; }
	#save-state::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--success); transition: background-color 200ms; }
	#save-state.saving::before { background: var(--border-strong); }
	#save-state.error, #save-state.elsewhere { color: var(--danger); }
	#save-state.error::before, #save-state.elsewhere::before { background: var(--danger); }

	#app-tabs {
		position: relative;
		display: flex;
		gap: 0;
		padding: 4px;
		background-color: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: var(--r-ctl);
		flex: 0 1 auto;
		max-width: 640px;
	}

	#tab-indicator {
		position: absolute;
		top: 4px;
		bottom: 4px;
		left: 0;
		width: var(--ind-w, 0px);
		transform: translateX(var(--ind-x, 0px));
		border-radius: 6px;
		background-color: var(--accent);
		background-image: var(--tab-grad);
		box-shadow: var(--shadow-1);
		pointer-events: none;
	}
	/* smooth slide to the other tab (position and width tween together) */
	:global(#app-tabs.ind-ready) #tab-indicator {
		transition: transform 420ms cubic-bezier(0.65, 0, 0.35, 1), width 420ms cubic-bezier(0.65, 0, 0.35, 1);
	}
	@media (prefers-reduced-motion: reduce) {
		:global(#app-tabs.ind-ready) #tab-indicator { transition: none; }
	}

	#header-tools {
		display: flex;
		align-items: flex-start;
		align-items: center;
		gap: 12px;
		margin-left: auto;
		flex: 0 1 auto;
		min-width: 0;
	}

	#character-name-control {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	#character-name-control > label {
		font-size: 0.85rem;
		color: var(--text-muted);
		white-space: nowrap;
	}

	#char-name {
		width: 220px;
		max-width: 100%;
		min-width: 0;
	}

	#theme-toggle {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 0 12px;
		white-space: nowrap;
	}

	#theme-toggle input {
		/* the native checkbox stays for accessibility/state, visually replaced by the icon */
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}

	#theme-toggle:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.switch-icon {
		display: inline-flex;
		color: var(--accent-text);
	}

	.switch-text {
		font-size: 0.9rem;
	}

	#tab-container {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	.pane {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.pane[hidden] {
		display: none;
	}

	/* switching tabs: short fade (opacity only, no layout change) */
	.pane:not([hidden]) {
		animation: pane-in var(--dur-tab) var(--ease-in);
	}

	@keyframes pane-in {
		from { opacity: 0; transform: translateY(4px); }
		to { opacity: 1; transform: none; }
	}

	/* 10-11 inch tablets in landscape: keep everything on one header row */
	@media screen and (max-width: 1100px) {
		#character-name-control > label,
		.switch-text {
			display: none;
		}
		#char-name {
			width: 170px;
		}
	}

	/* tablet portrait and below: tabs take their own row */
	@media screen and (max-width: 900px) {
		#app-tabs {
			order: 3;
			min-width: 0;
			flex: 1 1 100%;
			max-width: none;
		}
		#subtitle {
			display: none;
		}
	}

	@media screen and (max-width: 560px) {
		#character-name-control > label,
		.switch-text {
			display: none;
		}
		#header-tools {
			flex: 1 1 auto;
		}
		#character-name-control {
			flex: 1 1 auto;
		}
		#char-name {
			width: 100%;
		}
	}
</style>
