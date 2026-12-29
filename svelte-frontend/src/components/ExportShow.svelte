<!-- The export window. While the files are made, the user's own frames drop into a small sheet, one slot after another; when
     the ZIP is ready they all jump into the hat, which gets its tick and a splash in the four arrow colours.
     The download starts at once; the last second is only for the eye and any tap skips it. State: src/exportshow.ts -->
<script lang="ts">
    import { onDestroy, tick } from 'svelte';
    import Icon from './Icon.svelte';
    import { LOGO_URL } from '../branding';
    import { GLIDE, play, reduced } from '../motion';
    import { PLACE, freePictures, job, setPictures } from '../exportshow';
    import type { Job } from '../exportshow';

    let dlg: HTMLDialogElement, stage: HTMLDivElement, hat: HTMLDivElement;
    let j: Job | null = null;             // stays while the window fades out
    let shownId = 0, openedAt = 0;
    let end = false;                      // the frames are in the hat
    let closing = false;
    let cols = 6, size = 40;
    let timers: number[] = [];
    const later = (fn: () => void, ms: number) => { timers.push(window.setTimeout(fn, ms)); };
    const stopTimers = () => { timers.forEach(clearTimeout); timers = []; };
    onDestroy(() => { stopTimers(); document.body.classList.remove('exporting'); });

    $: follow($job);
    function follow(n: Job | null)
    {
        if(!n) return;
        const was = j;
        j = n;
        // the pictures behind the window rest while the export runs (styles.css, body.exporting)
        document.body.classList.toggle('exporting', n.phase === 'work');
        if(n.id !== shownId) { shownId = n.id; start(n); }
        else if(was && was.phase === 'work' && n.phase === 'done') later(gather, reduced() ? 0 : Math.max(120, 720 - (performance.now() - openedAt)));
        else if(was && was.phase === 'work' && n.phase === 'fail') stopTimers();
    }

    // ---------- slots: how many are filled, and the pause of each one inside its batch ----------
    let filled = 0, delays: number[] = [];
    $: if(j && j.id === shownId) fill(j.cells.length ? Math.min(j.cells.length, Math.ceil(Math.min(1, j.part / PLACE) * j.cells.length)) : 0);
    function fill(n: number)
    {
        if(n <= filled) return;
        const step = Math.min(34, 420 / (n - filled));
        for(let i = filled; i < n; i++) delays[i] = Math.round((i - filled) * step);
        delays = delays;
        filled = n;
    }

    async function start(n: Job)
    {
        stopTimers();
        filled = 0; delays = []; end = false; closing = false;
        openedAt = performance.now();
        await tick();
        if(!dlg) return;
        if(!dlg.open) dlg.showModal();
        const c = n.cells.length, W = stage.clientWidth - 28, H = stage.clientHeight - 28, GAP = 6;
        // the number of columns that gives the largest slots
        size = 0;
        for(let k = 1; k <= Math.max(1, c); k++)
        {
            const s = Math.floor(Math.min((W - GAP * (k - 1)) / k, (H - GAP * (Math.ceil(c / k) - 1)) / Math.ceil(c / k), 72));
            if(s > size) { size = s; cols = k; }
        }
        await tick();
        setPictures(draw(n));
    }
    async function draw(n: Job)
    {
        const cvs = Array.from(stage.querySelectorAll('canvas'));
        for(let i = 0; i < n.cells.length && i < cvs.length && n.id === shownId; i++)
        {
            cvs[i].width = cvs[i].height = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
            try { await n.cells[i].draw(cvs[i]); cvs[i].classList.add('ready'); } catch (e) { /* the slot keeps its plain colour */ }
        }
        freePictures();
    }

    // ---------- the end ----------
    function gather()
    {
        if(!j || !dlg?.open) return;
        const h = hat.getBoundingClientRect(), x = h.left + h.width * 0.62, y = h.top + h.height * 0.5;   // the open side of the hat
        const list = Array.from(stage.querySelectorAll<HTMLElement>('.slot')).map((el) => { const r = el.getBoundingClientRect(); return { el, dx: x - r.left - r.width / 2, dy: y - r.top - r.height / 2 }; });
        list.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
        list.forEach(({ el, dx, dy }, i) => play(el, [
            { transform: 'none', opacity: 1 },
            { opacity: 1, offset: 0.7 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.12)`, opacity: 0 },
        ], { duration: 300, delay: i * 11, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)', fill: 'both' }));
        end = true;
        later(close, 2300);
    }
    function close()
    {
        if(!dlg?.open || closing || j?.phase === 'work') return;
        stopTimers();
        if(reduced()) { dlg.close(); return; }
        closing = true;
        later(() => dlg.close(), 140);
    }
    function closed()
    {
        // Esc pressed twice can close a dialog by force: the export still runs, so the window comes back
        if(j?.phase === 'work') { dlg.showModal(); return; }
        closing = false;
        j = null;
        job.set(null);
    }

    $: packing = !!j && j.phase === 'work' && j.part > PLACE;
    $: name = !j ? '' : j.phase === 'fail' ? 'Export stopped' : end ? 'Done' : j.title;
</script>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<dialog id="export-show" bind:this={dlg} class:closing class:end class:fail={j?.phase === 'fail'} aria-labelledby="xs-title" aria-busy={j?.phase === 'work'}
    on:cancel|preventDefault={close} on:close={closed} on:click={() => { if(j?.phase === 'done') close(); }}>
    {#if j}
        <div class="stage" class:packing bind:this={stage} aria-hidden="true">
            <div class="sheet" style="--cols:{cols};--s:{size}px">
                {#each j.cells as c, i (j.id + '-' + i)}
                    <span class="slot" class:in={i < filled} style="--d:{delays[i] ?? 0}ms" data-note={c.note || null}><span class="cel"><canvas></canvas><i></i></span></span>
                {/each}
            </div>
            <b class="sweep"></b>
            <div class="hat" bind:this={hat}>
                <span class="splash"><i data-note="left"></i><i data-note="down"></i><i data-note="up"></i><i data-note="right"></i></span>
                <img src={LOGO_URL} alt="" width="120" height="70" draggable="false" />
                <svg class="ok" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" /><path d="M10.4 16 6.9 12.5M10.4 16 17.2 9.2" pathLength="1" /></svg>
            </div>
            <span class="bad"><Icon name="alert" size={40} /></span>
        </div>

        <div class="info">
            {#key name}<h2 id="xs-title">{name}</h2>{/key}
            {#if j.phase === 'fail'}
                <p class="line err" role="alert">{j.text}</p>
                <button type="button" on:click={close}>Close</button>
            {:else if end}
                <p class="line got" role="status"><strong>{j.file}</strong> <span class="num">{j.size}</span></p>
                <p class="line sub">{j.note || 'Downloaded to this device'}</p>
            {:else}
                <p class="line now" role="status"><span>{j.text}</span>{#if !packing && j.phase === 'work'}<span class="num pc">{Math.round(j.part * 100)}%</span>{/if}</p>
                <div class="bar" class:packing role="progressbar" aria-labelledby="xs-title" aria-valuemin="0" aria-valuemax="100" aria-valuenow={packing ? undefined : Math.round(j.part * 100)}>
                    <i style="transform:scaleX({j.part})"></i><b></b>
                </div>
            {/if}
        </div>
    {/if}
</dialog>

<style>
    dialog {
        width: min(372px, calc(100vw - 32px)); max-height: calc(100dvh - 16px); padding: 12px; overflow: hidden;
        border: 0; border-radius: var(--r-dialog); background: var(--surface); color: var(--text); box-shadow: var(--shadow);
        user-select: none; -webkit-user-select: none;
    }
    .stage { position: relative; height: min(188px, 44dvh); overflow: hidden; border-radius: calc(var(--r-dialog) - 8px); background: var(--cel); display: grid; place-items: center; }

    /* the sheet: empty slots first, then the frames drop in */
    .sheet { grid-area: 1 / 1; display: grid; grid-template-columns: repeat(var(--cols), var(--s)); gap: 6px; }
    .slot { width: var(--s); height: var(--s); border-radius: 8px; box-shadow: inset 0 0 0 1.5px var(--border-input); }
    .slot .cel { position: relative; display: block; width: 100%; height: 100%; border-radius: 8px; background: var(--surface); box-shadow: 0 1px 3px var(--bubble-shadow); opacity: 0; overflow: hidden; }
    .slot.in .cel { opacity: 1; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
    canvas:global(.ready) { opacity: 1; }
    .cel i { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--note, var(--accent-line)); }

    /* one long calculation: a light runs over the finished sheet */
    .sweep { position: absolute; top: 0; bottom: 0; left: 0; width: 34%; opacity: 0; background: linear-gradient(100deg, transparent, var(--sheen, rgba(255, 255, 255, 0.16)) 50%, transparent); pointer-events: none; }
    :global(.light-mode) .sweep { --sheen: rgba(255, 255, 255, 0.85); }

    /* the hat */
    .hat { grid-area: 1 / 1; position: relative; width: 120px; height: 70px; opacity: 0; pointer-events: none; }
    .hat img { display: block; width: 120px; height: auto; }
    .end .hat { opacity: 1; }
    .end .sheet { opacity: 0; }
    .ok { position: absolute; right: -10px; bottom: -14px; width: 36px; height: 36px; overflow: visible; }
    .ok circle { fill: var(--ck-on); stroke: var(--cel); stroke-width: 3; }
    .ok path { fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1 2; }
    .splash i { position: absolute; left: 50%; top: 50%; width: 5px; height: 16px; margin: -8px -2.5px; border-radius: 3px; background: var(--note); opacity: 0; }
    .splash i[data-note="left"] { --r: -90deg; --o: -92px; } .splash i[data-note="right"] { --r: 90deg; --o: -92px; }
    .splash i[data-note="up"] { --r: 0deg; --o: -66px; } .splash i[data-note="down"] { --r: 180deg; --o: -66px; }

    .bad { grid-area: 1 / 1; display: none; color: var(--danger); }
    .fail .sheet, .fail .hat, .fail .sweep { display: none; }
    .fail .bad { display: inline-flex; }

    .info { min-height: 88px; padding: 14px 8px 6px; }
    h2 { margin: 0; font-size: 1.12rem; font-weight: 600; line-height: 1.3; }
    .line { margin: 2px 0 0; font-size: 0.88rem; line-height: 1.45; color: var(--text-muted); overflow-wrap: anywhere; }
    .now { display: flex; justify-content: space-between; gap: 12px; }
    .got strong { color: var(--text); font-weight: 600; }
    .err { color: var(--danger); margin-bottom: 12px; max-height: 30dvh; overflow: auto; }
    .fail button { width: 100%; }
    .bar { position: relative; height: 6px; margin-top: 12px; border-radius: 6px; overflow: hidden; background: var(--surface-3); }
    .bar i { position: absolute; inset: 0; border-radius: 6px; background: var(--accent-line); transform-origin: 0 50%; }
    .bar b { position: absolute; top: 0; bottom: 0; left: 0; width: 34%; opacity: 0; background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.75), transparent); }

    @media (prefers-reduced-motion: no-preference) {
        dialog[open] { animation: xs-in 280ms var(--glide); }
        dialog[open]::backdrop { animation: hp-fade 200ms var(--ease-std); }
        dialog.closing { animation: xs-out 140ms var(--leave) forwards; }
        dialog.closing::backdrop { animation: xs-dim 140ms linear forwards; }
        .slot.in .cel { animation: xs-drop 360ms var(--glide) var(--d) backwards; }
        canvas { transition: opacity 160ms var(--ease-std); }
        .bar i { transition: transform 300ms var(--glide); }
        /* transform only: these two keep running while the export calculates */
        .stage.packing .sweep { opacity: 1; animation: xs-run 1.25s cubic-bezier(0.45, 0, 0.55, 1) 420ms infinite backwards; }
        .bar.packing b { opacity: 1; animation: xs-run 1.25s cubic-bezier(0.45, 0, 0.55, 1) infinite backwards; }
        h2 { animation: hp-rise 260ms var(--glide); }
        .got { animation: hp-rise 300ms var(--glide) 60ms backwards; }
        .sub { animation: hp-rise 300ms var(--glide) 110ms backwards; }
        .end .sheet { opacity: 1; }
        .end .sheet .slot { box-shadow: none; }
        .end .hat { animation: xs-hat 320ms var(--glide) 170ms backwards; }
        .end .hat img { animation: xs-gulp 380ms var(--ease-std) 390ms; transform-origin: 50% 100%; }
        .end .ok { animation: xs-badge 300ms var(--glide) 600ms backwards; }
        .end .ok path { animation: xs-tick 260ms var(--glide) 700ms backwards; }
        .end .splash i { animation: xs-splash 460ms var(--glide) 580ms; }
        .bad { animation: hp-rise 280ms var(--glide); }
    }
    @keyframes xs-in { from { opacity: 0; transform: translateY(12px) scale(0.975); } to { opacity: 1; transform: none; } }
    @keyframes xs-out { to { opacity: 0; transform: scale(0.98); } }
    @keyframes xs-dim { to { opacity: 0; } }
    @keyframes xs-drop { from { opacity: 0; transform: translateY(-22px) scale(1.18); } 45% { opacity: 1; } to { opacity: 1; transform: none; } }
    @keyframes xs-run { from { transform: translateX(-110%); } to { transform: translateX(310%); } }
    @keyframes xs-hat { from { opacity: 0; transform: translateY(10px) scale(0.86); } to { opacity: 1; transform: none; } }
    @keyframes xs-gulp { 0%, 100% { transform: none; } 40% { transform: scale(1.07, 0.92); } }
    @keyframes xs-badge { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: none; } }
    @keyframes xs-tick { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
    @keyframes xs-splash { from { opacity: 1; transform: rotate(var(--r)) translateY(-28px) scaleY(0.4); } 60% { opacity: 1; } to { opacity: 0; transform: rotate(var(--r)) translateY(var(--o)) scaleY(1); } }
</style>
