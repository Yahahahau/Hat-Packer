import { derived, get, writable } from 'svelte/store';
import type { SpriteFrameData } from '../spriteframedata';
import { spriteframes } from '../stores';

// Pose Studio data: one entry per animation prefix, plus the settings of the whole character.
// Positions are stored the way they look on screen: dx > 0 = moved right, dy > 0 = moved down (sprite pixels).
// (Engines store the opposite sign as "offsets"; that is converted once, at export.)
export type Engine = 'vslice' | 'psych' | 'codename';
export type TextureChoice = 'auto' | '1' | '0.75' | '0.5';

export interface PoseSettings {
    name: string | null;   // name of the animation in the game; null = detected from the prefix
    dx: number;
    dy: number;
    fps: number;
    loop: boolean;
    skip: boolean;         // not exported
}
export interface CharSettings {
    engine: Engine;
    ref: string | null;    // prefix of the reference pose; null = idle / first
    faces: 'right' | 'left';
    scale: number;         // size in the game (1 = as drawn)
    texture: TextureChoice;
    pixel: boolean;
    icon: string;
}
export interface PoseState { poses: Record<string, PoseSettings>; char: CharSettings }

export const DEFAULT_POSE: PoseSettings = { name: null, dx: 0, dy: 0, fps: 24, loop: false, skip: false };
export const DEFAULT_CHAR: CharSettings = { engine: 'vslice', ref: null, faces: 'right', scale: 1, texture: 'auto', pixel: false, icon: '' };
export const emptyPoseState = (): PoseState => ({ poses: {}, char: { ...DEFAULT_CHAR } });

export const poseState = writable<PoseState>(emptyPoseState());
/** Position while a pose is being dragged (committed to poseState when the finger / mouse is released). */
export const liveMove = writable<{ prefix: string; dx: number; dy: number } | null>(null);
/** The pose that is being edited. */
export const activePrefix = writable<string | null>(null);

// ---------- names used by the engines (V-Slice, Psych and Codename share these) ----------
export const REQUIRED = ['idle', 'singLEFT', 'singDOWN', 'singUP', 'singRIGHT'];
export const NAME_GROUPS: [string, string[]][] = [
    ['Basic', REQUIRED],
    ['Miss', ['singLEFTmiss', 'singDOWNmiss', 'singUPmiss', 'singRIGHTmiss']],
    ['Dance (left / right)', ['danceLeft', 'danceRight']],
    ['Extra', ['hey', 'cheer', 'scared', 'hurt', 'dodge', 'attack']],
    ['Game over', ['firstDeath', 'deathLoop', 'deathConfirm']],
];
const KNOWN = new Set(NAME_GROUPS.flatMap((g) => g[1]));
export const isKnownName = (n: string) => KNOWN.has(n);

/** Animation name for a prefix: "BF NOTE LEFT MISS" -> singLEFTmiss, "Dad idle dance" -> idle. null = no idea. */
export function detectName(prefix: string): string | null
{
    if(KNOWN.has(prefix)) return prefix;
    // words: split camelCase (singLEFTmiss, danceLeft), digits and separators
    const w = prefix
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/(LEFT|DOWN|UP|RIGHT)(?=[a-z]|$)/g, ' $1 ')
        .toLowerCase().split(/[^a-z]+/).filter(Boolean);
    const has = (...x: string[]) => x.some((v) => w.includes(v));
    if(has('dead', 'death', 'dies', 'die', 'gameover'))
    {
        if(has('confirm', 'retry')) return 'deathConfirm';
        if(has('loop')) return 'deathLoop';
        return 'firstDeath';
    }
    if(has('dance', 'dancing') && has('left')) return 'danceLeft';
    if(has('dance', 'dancing') && has('right')) return 'danceRight';
    if(has('idle')) return 'idle';
    const miss = has('miss', 'missed', 'misses') ? 'miss' : '';
    for(const d of ['left', 'down', 'up', 'right']) if(has(d)) return 'sing' + d.toUpperCase() + miss;
    if(has('hey')) return 'hey';
    if(has('cheer')) return 'cheer';
    if(has('scared', 'shaking', 'fear')) return 'scared';
    if(has('hit', 'hurt')) return 'hurt';
    if(has('dodge')) return 'dodge';
    if(has('attack', 'shoot')) return 'attack';
    return null;
}

export interface Pose {
    prefix: string;
    frames: SpriteFrameData[];
    set: PoseSettings;
    /** name in the game (detected or chosen) */
    name: string;
    auto: boolean;
}

function buildPoses(frames: SpriteFrameData[], st: PoseState): Pose[]
{
    const m = new Map<string, SpriteFrameData[]>();
    for(const f of frames) { const a = m.get(f.animationPrefix); if(a) a.push(f); else m.set(f.animationPrefix, [ f ]); }
    const out: Pose[] = [];
    // names picked by hand are taken first, so a detected name never collides with them
    const used = new Set<string>();
    m.forEach((_v, k) => { const n = st.poses[k]?.name; if(n) used.add(n); });
    // detected names: the shortest prefix wins ("idle" before "idle alt"), the others keep their own prefix
    const found = new Map<string, string>();
    Array.from(m.keys()).filter((k) => !st.poses[k]?.name).sort((a, b) => a.length - b.length).forEach((k) => {
        const d = detectName(k), own = k.trim() || 'pose';
        let name = d && !used.has(d) ? d : own;
        for(let i = 2; used.has(name); i++) name = own + ' ' + i;
        used.add(name);
        found.set(k, name);
    });
    m.forEach((fr, prefix) => {
        const set = { ...DEFAULT_POSE, ...(st.poses[prefix] ?? {}) };
        const name = set.name || found.get(prefix);
        out.push({ prefix, frames: fr, set, name, auto: !set.name });
    });
    // the order of the game: idle, left, down, up, right, misses, ... then everything else as it was added
    const order = Array.from(KNOWN), rank = (p: Pose) => { const i = order.indexOf(p.name); return i < 0 ? order.length : i; };
    return out.map((p, i) => [ p, i ] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
}
export const poses = derived([ spriteframes, poseState ], ([ $f, $s ]) => buildPoses($f, $s));

/** The pose everything is compared with: the chosen one, else idle / danceLeft, else the first. */
export function refOf(list: Pose[], st: PoseState): Pose | null
{
    return list.find((p) => p.prefix === st.char.ref)
        ?? list.find((p) => p.name === 'idle')
        ?? list.find((p) => p.name === 'danceLeft')
        ?? list[0] ?? null;
}

export function patchPose(prefix: string, patch: Partial<PoseSettings>)
{
    poseState.update((s) => ({ ...s, poses: { ...s.poses, [prefix]: { ...DEFAULT_POSE, ...(s.poses[prefix] ?? {}), ...patch } } }));
}
export function patchChar(patch: Partial<CharSettings>)
{
    poseState.update((s) => ({ ...s, char: { ...s.char, ...patch } }));
}
/** Frames got a new prefix: a pose that is renamed as a whole keeps its position and timing. */
export function carryPose(from: string, to: string)
{
    const s = get(poseState);
    if(from === to || !s.poses[from] || s.poses[to]) return;
    const poses = { ...s.poses, [to]: { ...s.poses[from] } };
    delete poses[from];
    poseState.set({ poses, char: { ...s.char, ref: s.char.ref === from ? to : s.char.ref } });
}

/** Reads untrusted data (project file, storage) into a valid state. */
export function sanitizePoseState(raw: any): PoseState
{
    const num = (v: any, d: number, lo: number, hi: number) => (typeof v === 'number' && isFinite(v)) ? Math.min(hi, Math.max(lo, v)) : d;
    const out = emptyPoseState();
    const c = raw?.char ?? {};
    out.char = {
        engine: ['vslice', 'psych', 'codename'].includes(c.engine) ? c.engine : 'vslice',
        ref: typeof c.ref === 'string' ? c.ref : null,
        faces: c.faces === 'left' ? 'left' : 'right',
        scale: num(c.scale, 1, 0.05, 20),
        texture: ['auto', '1', '0.75', '0.5'].includes(c.texture) ? c.texture : 'auto',
        pixel: !!c.pixel,
        icon: typeof c.icon === 'string' ? c.icon.slice(0, 80) : '',
    };
    if(raw?.poses && typeof raw.poses === 'object')
    {
        for(const k of Object.keys(raw.poses).slice(0, 2000))
        {
            if(k === '__proto__') continue;
            const p = raw.poses[k] ?? {};
            out.poses[k] = {
                name: typeof p.name === 'string' && p.name ? p.name.slice(0, 80) : null,
                dx: num(p.dx, 0, -20000, 20000), dy: num(p.dy, 0, -20000, 20000),
                fps: num(p.fps, 24, 1, 60), loop: !!p.loop, skip: !!p.skip,
            };
        }
    }
    return out;
}
