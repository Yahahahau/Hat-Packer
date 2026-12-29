// Light ("Lavender Desk") is the default look; dark is the same design on ink. The choice is remembered.
import { play } from './motion';

const KEY = 'hatpacker.theme';
export type Theme = 'light' | 'dark';

export function getTheme(): Theme
{
    try { if(localStorage.getItem(KEY) === 'dark') return 'dark'; } catch (e) { /* blocked storage */ }
    return 'light';
}

export function applyTheme(t: Theme)
{
    // body + html both carry the class so the page background never mismatches
    document.documentElement.classList.toggle('light-mode', t === 'light');
    document.body.classList.toggle('light-mode', t === 'light');
    try { localStorage.setItem(KEY, t); } catch (e) { /* optional */ }
}

/** Change the look: every colour swaps in the same frame (no button fading on its own), then the page comes up once. */
export function switchTheme(t: Theme)
{
    const root = document.documentElement, page = document.getElementById('app-shell');
    root.classList.add('theming');
    applyTheme(t);
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theming')));
    shade?.cancel();
    shade = page ? play(page, [ { opacity: 0.4 }, { opacity: 1 } ], { duration: 260, easing: 'ease-out' }) : null;
}
let shade: Animation | null = null;

export function initTheme() { applyTheme(getTheme()); }
