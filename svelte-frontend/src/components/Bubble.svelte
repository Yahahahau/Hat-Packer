<!-- A speech bubble that comes out of the button that opened it. Body and tail are ONE drawn outline (SVG path) that is
     tweened like a shape tween: a drop leaves the middle of the button, opens to both sides at the same time, then
     unfolds; the rows follow one after the other, starting at the tail. Used by Picker and DropUpMenu.
     It lives in the browser's top layer, so windows and sheets can never cut it off. -->
<script lang="ts">
    import { createEventDispatcher, onDestroy, onMount } from 'svelte';

    export let anchor: HTMLElement;
    export let prefer: 'down' | 'up' = 'down';
    export let minWidth = 0;
    export let maxHeight = 400;

    const dispatch = createEventDispatcher();
    const IN = 520, OUT = 190, TAIL = 9, EDGE = 8;
    const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    let root: HTMLDivElement, list: HTMLDivElement, path: SVGPathElement;
    let above = false;
    let tx = 0, W = 0, H = 0;          // tail tip (from the left edge), body size
    let rows: HTMLElement[] = [];
    let moreUp = false, moreDown = false;

    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    const back = (p: number, s: number) => { const q = clamp(p, 0, 1) - 1; return 1 + (s + 1) * q * q * q + s * q * q; };
    const ease = (p: number) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);

    /** Outline with the tail tip at (tx, 0): l / r = reach to each side, t = tail length, h = body height. */
    function outline(l: number, r: number, t: number, h: number): string
    {
        const y = (v: number) => (above ? H + TAIL - v : v).toFixed(2), x = (v: number) => (tx + v).toFixed(2);
        const rad = Math.max(0, Math.min(16, h / 2, (l + r) / 2)), k = rad * 0.45, b = Math.max(0, Math.min(10, l - rad, r - rad));
        return `M${x(0)} ${y(0)}C${x(b * 0.22)} ${y(0)} ${x(b * 0.6)} ${y(t)} ${x(b)} ${y(t)}`
            + `H${x(r - rad)}C${x(r - k)} ${y(t)} ${x(r)} ${y(t + k)} ${x(r)} ${y(t + rad)}V${y(t + h - rad)}`
            + `C${x(r)} ${y(t + h - k)} ${x(r - k)} ${y(t + h)} ${x(r - rad)} ${y(t + h)}H${x(rad - l)}`
            + `C${x(k - l)} ${y(t + h)} ${x(-l)} ${y(t + h - k)} ${x(-l)} ${y(t + h - rad)}V${y(t + rad)}`
            + `C${x(-l)} ${y(t + k)} ${x(k - l)} ${y(t)} ${x(rad - l)} ${y(t)}H${x(-b)}`
            + `C${x(-b * 0.6)} ${y(t)} ${x(-b * 0.22)} ${y(0)} ${x(0)} ${y(0)}Z`;
    }

    function drawIn(ms: number)
    {
        if(!path || !root) return;   // the button went away together with its bubble
        const w = back((ms - 40) / 230, 1.3), h = back((ms - 110) / 250, 1);
        path.setAttribute('d', outline(8 + (tx - 8) * w, 8 + (W - tx - 8) * w, TAIL * ease(ms / 130), 16 + (H - 16) * h));
        root.style.opacity = String(clamp(ms / 50, 0, 1));
        const step = Math.min(26, 150 / Math.max(1, rows.length - 1));
        rows.forEach((el, i) => {
            const p = ease((ms - 160 - i * step) / 200);
            el.style.opacity = String(p);
            el.style.transform = p < 1 ? `translateY(${((1 - p) * (above ? 8 : -8)).toFixed(2)}px)` : '';
        });
    }
    function drawOut(ms: number)
    {
        if(!path || !root) return;   // the button went away together with its bubble
        const q = (a: number, d: number) => { const p = clamp((ms - a) / d, 0, 1); return 1 - p * p; };
        const w = q(50, 130), h = q(20, 130);
        path.setAttribute('d', outline(8 + (tx - 8) * w, 8 + (W - tx - 8) * w, TAIL * q(110, 80), 16 + (H - 16) * h));
        list.style.opacity = String(1 - clamp(ms / 70, 0, 1));
        root.style.opacity = String(1 - clamp((ms - 150) / 40, 0, 1));
    }

    function place()
    {
        const a = anchor.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
        list.style.width = 'max-content';
        list.style.height = 'auto';
        list.style.minWidth = Math.min(Math.max(minWidth, 150), vw - EDGE * 2) + 'px';
        list.style.maxWidth = Math.min(340, vw - EDGE * 2) + 'px';
        W = Math.ceil(list.getBoundingClientRect().width);
        const need = Math.min(maxHeight, list.scrollHeight);
        const below = vh - a.bottom - TAIL - EDGE - 2, over = a.top - TAIL - EDGE - 2;
        above = prefer === 'up' ? (over >= need || over >= below) : (below < need && over > below);
        H = Math.max(56, Math.min(need, above ? over : below));
        const mid = a.left + a.width / 2;
        const left = clamp(mid - W / 2, EDGE, Math.max(EDGE, vw - EDGE - W));
        tx = clamp(mid - left, 28, W - 28);
        list.style.width = W + 'px';
        list.style.height = H + 'px';
        list.style.top = above ? '0' : TAIL + 'px';
        root.style.width = W + 'px';
        root.style.height = H + TAIL + 'px';
        const x = left, y = above ? a.top - 2 - H - TAIL : a.bottom + 2;
        root.style.left = x + 'px';
        root.style.top = y + 'px';
        // browsers without a top layer: a moved ancestor shifts fixed boxes, so put it right by measuring
        const r = root.getBoundingClientRect();
        if(Math.abs(r.left - x) > 0.5 || Math.abs(r.top - y) > 0.5) { root.style.left = 2 * x - r.left + 'px'; root.style.top = 2 * y - r.top + 'px'; }
    }

    function edges() { moreUp = list.scrollTop > 2; moreDown = list.scrollTop + list.clientHeight < list.scrollHeight - 2; }

    function open(_: Element)
    {
        root.style.pointerEvents = list.style.opacity = '';   // opened again while it was still closing
        // out of windows and scrolling panels; inside an open dialog it has to stay in that dialog to be usable
        (anchor.closest('dialog') ?? document.body).appendChild(root);
        try { (root as any).showPopover?.(); } catch(e) { /* plain fixed box */ }
        place();
        const cur = list.querySelector('[aria-selected="true"]') as HTMLElement | null;
        if(cur) list.scrollTop = cur.offsetTop - (H - cur.offsetHeight) / 2;
        edges();
        const box = list.getBoundingClientRect();
        rows = (Array.from(list.querySelectorAll('.bubble-row, button')) as HTMLElement[])
            .filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; });
        if(above) rows.reverse();
        const d = reduced() ? 0 : IN;
        return { duration: d, tick: (t: number) => drawIn(t * IN) };
    }
    function leave(_: Element)
    {
        rows.forEach((el) => { el.style.opacity = ''; el.style.transform = ''; });
        return { duration: reduced() ? 0 : OUT, tick: (_t: number, u: number) => { if(root) root.style.pointerEvents = 'none'; drawOut(u * OUT); } };
    }

    onMount(() => {
        const close = () => dispatch('close');
        const outside = (e: Event) => {
            const t = e.target as Node;
            if(root.contains(t) || anchor.contains(t)) return;
            close();
            // the tap that closes the bubble does nothing else (like a system menu)
            const eat = (c: Event) => { c.preventDefault(); c.stopPropagation(); };
            window.addEventListener('click', eat, { capture: true, once: true });
            const free = () => window.setTimeout(() => window.removeEventListener('click', eat, true), 60);
            window.addEventListener('pointerup', free, { once: true, capture: true });
            window.addEventListener('pointercancel', free, { once: true, capture: true });
        };
        const scrolled = (e: Event) => { if(!root.contains(e.target as Node)) close(); };
        window.addEventListener('pointerdown', outside, true);
        window.addEventListener('scroll', scrolled, true);
        window.addEventListener('resize', close);
        // Android's back gesture closes the bubble, not the page or the sheet under it
        let watcher: any = null;
        try { const CW = (window as any).CloseWatcher; if(CW) { watcher = new CW(); watcher.onclose = close; } } catch(e) { /* optional */ }
        return () => {
            window.removeEventListener('pointerdown', outside, true);
            window.removeEventListener('scroll', scrolled, true);
            window.removeEventListener('resize', close);
            watcher?.destroy();
        };
    });
    onDestroy(() => root?.remove());
</script>

<!-- svelte-ignore a11y-no-static-element-interactions -->
<div class="bubble" popover="manual" bind:this={root} in:open out:leave>
    <svg aria-hidden="true"><path bind:this={path} /></svg>
    <div class="list" class:up={moreUp} class:down={moreDown} bind:this={list} on:scroll={edges} on:mousedown|preventDefault={() => {}}><slot /></div>
</div>

<style>
    .bubble {
        position: fixed;
        inset: auto;
        z-index: 1000;
        margin: 0;
        padding: 0;
        border: 0;
        overflow: visible;
        background: none;
        color: var(--text);
        font: 500 var(--fs-ctl)/1.35 var(--font-ui);
        text-align: left;
    }
    svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; filter: drop-shadow(0 8px 18px var(--bubble-shadow)); }
    path { fill: var(--bubble); stroke: var(--bubble-line); stroke-width: 1; }
    .list {
        position: absolute;
        left: 0;
        box-sizing: border-box;
        padding: 7px;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        border-radius: 16px;
        scrollbar-width: thin;
    }
    /* more rows above / below: the edge fades */
    .list.down { -webkit-mask-image: linear-gradient(#000 calc(100% - 34px), transparent); mask-image: linear-gradient(#000 calc(100% - 34px), transparent); }
    .list.up { -webkit-mask-image: linear-gradient(transparent, #000 34px); mask-image: linear-gradient(transparent, #000 34px); }
    .list.up.down { -webkit-mask-image: linear-gradient(transparent, #000 34px calc(100% - 34px), transparent); mask-image: linear-gradient(transparent, #000 34px calc(100% - 34px), transparent); }
</style>
