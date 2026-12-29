import { get, writable } from 'svelte/store';
import { strFromU8, strToU8, unzipSync, zip } from 'fflate';
import { SpriteFrameData } from '../spriteframedata';
import { spriteframes, spritesheet_map } from '../stores';
import { poseState, sanitizePoseState, emptyPoseState } from '../poses/model';
import type { PoseState } from '../poses/model';
import { arrayBufferToBase64 } from '../b64utils';
import { hashImage, uidgen } from '../utils';

// Autosave + project files.
// Autosave keeps the whole project (images included) in IndexedDB on this device, a moment after every change.
// A project file is a ZIP (project.json + the original images) that can be moved to another device or shared.
// Nothing is ever uploaded.

export type SaveState = { kind: 'idle' | 'saving' | 'saved' | 'error' | 'elsewhere'; note?: string };
export const saveState = writable<SaveState>({ kind: 'idle' });

type FrameRec = {
    id: string; type: 'single_frame' | 'spritesheet_frame'; img: string; xml: string | null; sheet: string | null; prefix: string;
    rect: SpriteFrameData['rect']; transform: SpriteFrameData['transform']; frameRect: SpriteFrameData['frameRect']; trim: SpriteFrameData['trim'];
};
type Doc = { app: 'hat-packer'; v: 1; savedAt: number; name: string; uid: number; settings: any; poses: PoseState; frames: FrameRec[] };
export type Loaded = { name: string; settings: any; frames: number; savedAt: number };

// ---------- IndexedDB (tiny promise wrapper) ----------
const DB = 'hatpacker', FILES = 'files', META = 'meta';
let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase>
{
    dbp = dbp ?? new Promise((res, rej) => {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => { r.result.createObjectStore(FILES); r.result.createObjectStore(META); };
        r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; r.result.onclose = () => { dbp = null; }; res(r.result); };
        r.onerror = () => { dbp = null; rej(r.error); };
        r.onblocked = () => { dbp = null; rej(new Error('blocked')); };
    });
    return dbp;
}
async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined>
{
    const d = await db();
    return new Promise((res, rej) => {
        const t = d.transaction(stores, mode);
        const r = fn(t);
        t.oncomplete = () => res(r ? r.result : undefined);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error ?? new Error('aborted'));
    });
}

// ---------- document <-> stores ----------
// every image / XML gets a stable id, so it is written once and only the small list changes afterwards
let ids = new WeakMap<File, string>();
let seq = 0;
const newId = () => Date.now().toString(36) + '-' + (seq++).toString(36);
function idOf(f: File): string { let i = ids.get(f); if(!i) { i = newId(); ids.set(f, i); } return i; }

function makeDoc(name: string, settings: any): { doc: Doc; files: Map<string, File> }
{
    const files = new Map<string, File>();
    const add = (f: File | null) => { if(!f) return null; const i = idOf(f); files.set(i, f); return i; };
    const frames = get(spriteframes).map((f): FrameRec => ({
        id: f.sprId, type: f.type, img: add(f.imgfileref), xml: add(f.xmlfileref), sheet: f.spritesheetId, prefix: f.animationPrefix,
        rect: { ...f.rect }, transform: { ...f.transform }, frameRect: { ...f.frameRect }, trim: f.trim ? { ...f.trim } : null,
    }));
    return { doc: { app: 'hat-packer', v: 1, savedAt: Date.now(), name: name ?? '', uid: uidgen._val, settings, poses: get(poseState), frames }, files };
}

const num = (v: any, d = 0) => typeof v === 'number' && isFinite(v) ? v : d;
/** Puts a saved document into the stores. `file(id)` returns the image; frames whose image is gone are skipped. */
async function applyDoc(doc: Doc, file: (id: string) => Promise<File | null>): Promise<{ frames: number; lost: number }>
{
    const got = new Map<string, File | null>();
    const load = async (id: any) => {
        if(typeof id !== 'string') return null;
        if(!got.has(id)) { const f = await file(id); if(f) ids.set(f, id); got.set(id, f); }
        return got.get(id);
    };
    const sheets = new Map<string, [string, number]>();
    const hashes = new Map<string, string>();   // image id -> hash (sheets are rebuilt from the image itself)
    const out: SpriteFrameData[] = [];
    const seen = new Set<string>();
    let lost = 0, maxUid = num(doc.uid, -1);
    for(const r of Array.isArray(doc.frames) ? doc.frames : [])
    {
        const img = await load(r?.img);
        if(!img || !(num(r.rect?.width) > 0) || !(num(r.rect?.height) > 0)) { lost++; continue; }
        const isSheet = r.type === 'spritesheet_frame';
        let sheet: string | null = null;
        if(isSheet)
        {
            sheet = hashes.get(r.img) ?? null;
            if(!sheet)
            {
                const buf = await img.arrayBuffer();
                sheet = await hashImage(new Uint8Array(buf));
                hashes.set(r.img, sheet);
                if(!sheets.has(sheet)) sheets.set(sheet, [ arrayBufferToBase64(buf), 0 ]);
            }
            sheets.get(sheet)[1]++;
        }
        let id = typeof r.id === 'string' ? r.id : img.name + '::' + (++maxUid);
        if(seen.has(id)) id += '-r' + (++maxUid);
        seen.add(id);
        const f = new SpriteFrameData(id, isSheet ? 'spritesheet_frame' : 'single_frame', img, await load(r.xml), sheet);
        f.animationPrefix = typeof r.prefix === 'string' ? r.prefix : '';
        f.rect = { x: Math.max(0, num(r.rect.x)), y: Math.max(0, num(r.rect.y)), width: r.rect.width, height: r.rect.height };
        f.transform = { newWidth: num(r.transform?.newWidth, r.rect.width), newHeight: num(r.transform?.newHeight, r.rect.height), flipX: !!r.transform?.flipX, flipY: !!r.transform?.flipY };
        f.frameRect = { frameX: num(r.frameRect?.frameX), frameY: num(r.frameRect?.frameY), frameWidth: num(r.frameRect?.frameWidth, r.rect.width), frameHeight: num(r.frameRect?.frameHeight, r.rect.height) };
        f.trim = r.trim ? { left: num(r.trim.left), top: num(r.trim.top), origWidth: num(r.trim.origWidth, r.rect.width), origHeight: num(r.trim.origHeight, r.rect.height) } : null;
        out.push(f);
    }
    uidgen._val = Math.max(uidgen._val, maxUid);
    spritesheet_map.set(sheets);
    poseState.set(sanitizePoseState(doc.poses));
    spriteframes.set(out);
    return { frames: out.length, lost };
}

export function clearProject()
{
    spritesheet_map.set(new Map());
    poseState.set(emptyPoseState());
    spriteframes.set([]);
}

// ---------- autosave ----------
const LAST = 'hatpacker.last';           // newest list of frames, written while the page closes
let stored: Set<string> | null = null;   // image ids that are already in the database
let owner = false;                       // only the newest tab saves, two tabs would overwrite each other
let timer: ReturnType<typeof setTimeout> | null = null;
let busy: Promise<void> | null = null, again = false;
let latest: { name: string; settings: any } = { name: '', settings: {} };

function takeOver()
{
    const locks = (navigator as any).locks;
    owner = true;
    if(!locks?.request) return;
    // "steal": this tab becomes the saving tab; the older one is told and stops
    locks.request('hatpacker-autosave', { steal: true }, () => new Promise(() => {})).catch(() => {
        owner = false;
        if(timer) { clearTimeout(timer); timer = null; }
        saveState.set({ kind: 'elsewhere', note: 'Hat Packer is open in a newer tab. Autosave is off in this one.' });
    });
}

/** Loads the last project of this device. null = nothing saved. Call once at start. */
export async function restoreAutosave(): Promise<(Loaded & { lost: number }) | null>
{
    try {
        takeOver();
        let doc = await tx<Doc>([ META ], 'readonly', (t) => t.objectStore(META).get('current'));
        try {
            const last = JSON.parse(localStorage.getItem(LAST) ?? 'null') as Doc | null;
            if(last?.app === 'hat-packer' && last.v === 1 && num(last.savedAt) > num(doc?.savedAt)) doc = last;
            localStorage.removeItem(LAST);
        } catch (e) { /* use the database copy */ }
        const keys = await tx<IDBValidKey[]>([ FILES ], 'readonly', (t) => t.objectStore(FILES).getAllKeys());
        stored = new Set((keys ?? []).map(String));
        if(!doc || doc.app !== 'hat-packer' || !doc.frames?.length)
        {
            if(doc) latest = { name: doc.name ?? '', settings: doc.settings };
            return doc && doc.name ? { name: doc.name, settings: doc.settings, frames: 0, savedAt: doc.savedAt, lost: 0 } : null;
        }
        const res = await applyDoc(doc, async (id) => (await tx<File>([ FILES ], 'readonly', (t) => t.objectStore(FILES).get(id))) ?? null);
        saveState.set({ kind: 'saved' });
        return { name: doc.name ?? '', settings: doc.settings, frames: res.frames, savedAt: doc.savedAt, lost: res.lost };
    } catch (e) {
        console.warn('[autosave] not available:', e);
        saveState.set({ kind: 'error', note: 'This browser does not allow saving (private window?). Use "Save project file".' });
        return null;
    }
}

/** Call after any change; the write happens shortly after the last one. */
export function scheduleSave(name: string, settings: any)
{
    latest = { name, settings };
    if(!owner || stored === null) return;
    saveState.set({ kind: 'saving' });
    if(timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; saveNow(); }, 400);
}

export function saveNow(): Promise<void>
{
    if(!owner || stored === null) return Promise.resolve();
    if(timer) { clearTimeout(timer); timer = null; }
    if(busy) { again = true; return busy; }
    busy = write().finally(() => { busy = null; if(again) { again = false; saveNow(); } });
    return busy;
}

let askedPersist = false;
async function write()
{
    try {
        const { doc, files } = makeDoc(latest.name, latest.settings);
        const fresh = Array.from(files.entries()).filter(([ id ]) => !stored.has(id));
        // images first, a few per transaction, then the list that refers to them, then the clean-up
        for(let i = 0; i < fresh.length; i += 6)
        {
            const part = fresh.slice(i, i + 6);
            await tx([ FILES ], 'readwrite', (t) => { for(const [ id, f ] of part) t.objectStore(FILES).put(f, id); });
            part.forEach(([ id ]) => stored.add(id));
        }
        if(!owner) return;
        await tx([ META ], 'readwrite', (t) => { t.objectStore(META).put(doc, 'current'); });
        const dead = Array.from(stored).filter((id) => !files.has(id));
        if(dead.length)
        {
            await tx([ FILES ], 'readwrite', (t) => { for(const id of dead) t.objectStore(FILES).delete(id); });
            dead.forEach((id) => stored.delete(id));
        }
        if(!timer && !again) saveState.set({ kind: 'saved' });
        if(!askedPersist && doc.frames.length) { askedPersist = true; (navigator as any).storage?.persist?.().catch?.(() => {}); }
    } catch (e: any) {
        console.warn('[autosave] failed:', e);
        const full = e?.name === 'QuotaExceededError';
        saveState.set({ kind: 'error', note: full ? 'Not saved: the storage of this device is full. Use "Save project file".' : 'Autosave failed. Use "Save project file" to keep your work.' });
    }
}

if(typeof document !== 'undefined')
{
    // leaving the page / switching apps: write at once (phones may close the tab without another event)
    const flush = () => {
        if(!timer && !busy) return;
        // the database works in the background and may not finish while the page closes; the list of frames
        // (small, without images) is therefore also written the immediate way
        if(owner && stored !== null) { try { localStorage.setItem(LAST, JSON.stringify(makeDoc(latest.name, latest.settings).doc)); } catch (e) { /* full or blocked: the database copy is still there */ } }
        saveNow();
    };
    document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') flush(); });
    window.addEventListener('pagehide', flush);
}

// ---------- project file ----------
const EXT = '.hatpacker.zip';
export async function makeProjectFile(name: string, settings: any, safe: string): Promise<{ bytes: Uint8Array; fileName: string }>
{
    const { doc, files } = makeDoc(name, settings);
    const entries: Record<string, any> = {};
    const names: Record<string, { path: string; name: string; type: string; mod: number }> = {};
    let i = 0;
    for(const [ id, f ] of Array.from(files.entries()))
    {
        const path = `files/${String(i++).padStart(4, '0')}${/xml/i.test(f.type) || /\.xml$/i.test(f.name) ? '.xml' : '.png'}`;
        names[id] = { path, name: f.name, type: f.type, mod: f.lastModified };
        entries[path] = [ new Uint8Array(await f.arrayBuffer()), { level: 0 } ];   // PNGs are already compressed
    }
    entries['project.json'] = strToU8(JSON.stringify({ ...doc, files: names }));
    const bytes = await new Promise<Uint8Array>((res, rej) => zip(entries, { level: 6 }, (e, d) => e ? rej(e) : res(d)));
    return { bytes, fileName: (safe || 'project') + EXT };
}

const LIMIT_FILE = 400 * 1024 * 1024, LIMIT_OUT = 900 * 1024 * 1024;
/** Opens a project file. null = this ZIP is not a Hat Packer project. Throws when it is one but is damaged. */
export async function openProjectFile(file: File, before: () => void = () => {}): Promise<(Loaded & { lost: number }) | null>
{
    if(file.size > LIMIT_FILE) return null;
    const buf = new Uint8Array(await file.arrayBuffer());
    let head: Record<string, Uint8Array>;
    try { head = unzipSync(buf, { filter: (f) => f.name === 'project.json' && f.originalSize < 50e6 }); } catch (e) { return null; }
    if(!head['project.json']) return null;
    let doc: any;
    try { doc = JSON.parse(strFromU8(head['project.json'])); } catch (e) { throw new Error('The project file is damaged (project.json).'); }
    if(doc?.app !== 'hat-packer' || !Array.isArray(doc.frames)) return null;
    if(doc.v !== 1) throw new Error('This project was made with a newer version of Hat Packer. Reload the page and try again.');
    let total = 0;
    const data = unzipSync(buf, { filter: (f) => { total += f.originalSize; return f.name.startsWith('files/') && total < LIMIT_OUT; } });
    before();
    const res = await applyDoc(doc, async (id) => {
        const n = doc.files && Object.prototype.hasOwnProperty.call(doc.files, id) ? doc.files[id] : null;
        const d = n && data[n.path];
        return d ? new File([ d ], String(n.name || 'image.png'), { type: String(n.type || 'image/png'), lastModified: num(n.mod, Date.now()) }) : null;
    });
    // opened images are new files for the autosave database
    ids = new WeakMap();
    return { name: typeof doc.name === 'string' ? doc.name : '', settings: doc.settings, frames: res.frames, savedAt: num(doc.savedAt), lost: res.lost };
}
