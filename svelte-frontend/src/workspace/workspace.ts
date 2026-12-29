import { writable } from 'svelte/store';
import { persisted } from '../persist';
import type { CharResult } from '../poses/charexport';

// The workspace API: SpritesheetGenControls owns the real logic (import, edit, export, dialogs) and
// publishes it here. The three device layouts (PC / Tablet / Mobile) only build their own UI on top
// of it, so the business logic exists exactly once and survives layout switches and rotation.
export interface WsApi {
    frameCount: number;
    selectedCount: number;
    busy: boolean;
    importing: boolean;

    addPNGs(): void;
    addZip(): void;
    addSpritesheet(): void;

    selectAll(value: boolean): void;
    selectRange(): void;
    openPrefix(): void;
    cloneSelection(): void;
    deleteSelection(): void;
    /** frames waiting in the in-app clipboard (Copy) */
    clipboardCount: number;
    copySelection(): void;
    /** paste after the last selected frame (or at the end); pasted frames become the selection */
    paste(): void;
    /** short message in the status toast */
    notify(msg: string): void;
    move(mode: 'start' | 'left' | 'right' | 'end'): void;
    sortByName(): void;

    openXML(): void;
    openAnimation(): void;
    openSettings(): void;

    exportXML(): void;
    exportSequence(): void;

    /** project: autosaved on this device, or kept as a file */
    newProject(): void;
    openProject(): void;
    saveProject(): void;
    /** PNG + XML + character file for an engine (Pose Studio). null = failed, the reason is in the status toast */
    exportCharacter(): Promise<CharResult | null>;

    undo(): void;
    redo(): void;
}

const noop = () => {};
export const wsApi = writable<WsApi>({
    frameCount: 0, selectedCount: 0, busy: false, importing: false, clipboardCount: 0,
    copySelection: noop, paste: noop, notify: noop,
    addPNGs: noop, addZip: noop, addSpritesheet: noop,
    selectAll: noop, selectRange: noop, openPrefix: noop, cloneSelection: noop, deleteSelection: noop,
    move: noop, sortByName: noop, openXML: noop, openAnimation: noop, openSettings: noop,
    exportXML: noop, exportSequence: noop, undo: noop, redo: noop,
    newProject: noop, openProject: noop, saveProject: noop, exportCharacter: async () => null,
});

// ---- window / panel state, remembered per layout ----
// PC: docked tool windows beside the frames
export const pcWindows = persisted('pc.windows', { preview: true, inspector: true, previewCollapsed: false, inspectorCollapsed: false });
// Tablet: one side (landscape) / bottom (portrait) panel with tabs
export const tabletPanel = persisted<{ open: boolean; tab: 'preview' | 'selection'; large?: boolean }>('tablet.panel', { open: true, tab: 'preview', large: false });
// PC: width of the docked tool windows (dragged with the splitter); null = default
export const pcDockWidth = persisted<number | null>('pc.dockWidth', null);
// Preview: smooth (bilinear) or hard-edged (pixel art) scaling. Display only, shared by every preview.
export const previewSmooth = persisted<boolean>('preview.smooth', true);

// Pose Studio: view options, remembered
export const poseView = persisted<{ ghost: number; mini: boolean; mode: 'game' | 'side' | 'over'; play: boolean }>('pose.view', { ghost: 40, mini: true, mode: 'game', play: true });

/** Ask the app to show another tab. */
export const tabRequest = writable<'spsh' | 'poses' | 'icongrid' | null>(null);
