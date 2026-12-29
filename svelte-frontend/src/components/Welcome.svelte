<script lang="ts">
    import Icon from './Icon.svelte';
    import { APP_NAME, LOGO_URL } from '../branding';
    import { deviceChoice } from '../device';
    import type { DeviceChoice } from '../device';

    const devices: { id: DeviceChoice, icon: string, title: string, text: string }[] = [
        { id: 'phone', icon: 'phone', title: 'Phone', text: 'For mobile phones and portrait screens.' },
        { id: 'tablet', icon: 'tablet', title: 'Tablet', text: 'For iPad and tablets.' },
        { id: 'desktop', icon: 'desktop', title: 'Desktop', text: 'For computers and large screens.' },
    ];

    function choose(id: DeviceChoice) { $deviceChoice = id; }
</script>

<div id="welcome">
    <div id="welcome-inner">
        <header class="w-head">
            <img class="w-logo" src={LOGO_URL} alt="" width="160" height="94" draggable="false" />
        </header>
        <div class="w-text">
            <h1>{APP_NAME} <span class="beta">Beta</span></h1>
            <p>Choose the device you are using now. You can change this later in Settings.</p>
        </div>
        <div class="w-cards" role="group" aria-label="Device">
            {#each devices as d, i}
                <button type="button" class="device-card" style="--i: {i}" on:click={() => choose(d.id)}>
                    <span class="dc-icon"><Icon name={d.icon} size={44} /></span>
                    <span class="dc-title">{d.title}</span>
                    <span class="dc-text">{d.text}</span>
                    <span class="dc-pick">Use {d.title}</span>
                </button>
            {/each}
        </div>
        <button type="button" class="btn-flat w-auto" on:click={() => choose('auto')}>Not sure? Match my screen automatically</button>
    </div>
</div>

<style>
    #welcome {
        position: fixed;
        inset: 0;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        display: flex;
        padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
    }

    #welcome-inner {
        margin: auto;
        width: min(860px, 100%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--gap-lg);
        text-align: center;
    }

    .w-head {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        animation: hp-rise 360ms var(--glide) backwards;
    }

    .w-logo {
        width: clamp(96px, 28vw, 160px);
        height: auto;
    }

    h1 {
        margin: 0 0 6px;
        font-weight: 600;
        font-size: clamp(1.8rem, 6vw, 2.6rem);
        letter-spacing: -0.02em;
    }

    .w-text {
        animation: hp-rise 360ms var(--glide) 50ms backwards;
    }

    .w-text p {
        margin: 0;
        color: var(--text-muted);
    }

    .w-cards {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--gap-lg);
        width: 100%;
    }

    .device-card {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        min-height: 0;
        padding: 20px 14px 16px;
        border-radius: var(--r-dialog);
        background: var(--cel);
        text-align: center;
        /* 'backwards' only: after the intro the normal hover / press transforms take over */
        animation: hp-rise 360ms var(--glide) backwards;
        animation-delay: calc(100ms + var(--i) * 45ms);
    }

    /* hover (mouse/pencil hover) lifts the card; pressing sinks it into the page like the other chunky buttons */
    @media (hover: hover) {
        .device-card:enabled:hover {
            transform: translateY(-4px);
        }
    }
    .device-card:enabled:active {
        transform: translateY(var(--btn-press));
    }

    .dc-icon { color: var(--accent-text); display: inline-flex; }
    .dc-title { font-size: 1.15rem; font-weight: 600; }
    .dc-text { font-family: var(--font-read); font-size: 0.88rem; color: var(--text-muted); letter-spacing: 0; }
    .dc-pick {
        margin-top: 8px;
        padding: 7px 16px;
        border-radius: var(--r-ctl);
        background: var(--bg);
        color: var(--accent-text);
        font-weight: 600;
        font-size: 0.9rem;
    }

    .w-auto {
        animation: hp-rise 360ms var(--glide) 240ms backwards;
    }

    /* phone: cards stack in one column, each as a wide tappable row */
    @media screen and (max-width: 640px) {
        .w-cards { grid-template-columns: 1fr; gap: 10px; }
        .device-card {
            display: grid;
            grid-template-columns: auto 1fr;
            grid-template-areas: "icon title" "icon text";
            column-gap: 14px;
            row-gap: 0;
            align-items: center;
            text-align: left;
            padding: 12px 14px;
        }
        .dc-icon { grid-area: icon; }
        .dc-title { grid-area: title; }
        .dc-text { grid-area: text; }
        .dc-pick { display: none; }
    }

    @media (prefers-reduced-motion: reduce) {
        .w-head, .w-text, .device-card, .w-auto { animation: none; }
    }
</style>
