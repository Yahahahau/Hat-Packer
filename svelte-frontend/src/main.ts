import App from './App.svelte';
import wasm from '../../rust-img-lib/Cargo.toml';
import './styles.css';
import { initUiSounds } from './sounds';
import { initLayout } from './device';
import { initAnimatedChecks } from './animcheck';
import { initTheme } from './theme';

// iOS Safari only triggers :active (the pressed-button look) when some touch listener exists.
document.addEventListener('touchstart', () => {}, { passive: true });

initTheme();
initUiSounds();
initLayout();
initAnimatedChecks();

const bootFail = (e: unknown) => {
	const msg = e instanceof Error ? e.message : String(e);
	console.error(e);
	(window as any).__bootFail?.('Hat Packer could not start (' + msg + '). Reloading usually fixes an out-of-date cached copy.');
};

const init = async () => {
	try {
		const helloWorldWasm = await wasm();
		helloWorldWasm.init_panic_hook();
		const app = new App({
			target: document.body,
			props: {
				wasm: helloWorldWasm
			}
		});
		document.getElementById('boot')?.remove();
		return app;
	} catch (e) {
		bootFail(e);
		return undefined;
	}
};

export default init();
// export default app;
