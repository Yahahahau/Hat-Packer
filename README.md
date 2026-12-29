# Hat Packer

> ## 🌐 เปิดใช้งานได้เลย / Open the app: **https://yahahahau.github.io/Hat-Packer/**
> Source code: https://github.com/Yahahahau/Hat-Packer

| | |
|---|---|
| **Website (live)** | https://yahahahau.github.io/Hat-Packer/ |
| **Repository** | https://github.com/Yahahahau/Hat-Packer |
| **What it is** | Friday Night Funkin' spritesheet + XML (Sparrow / TextureAtlas) maker. Import PNGs or a ZIP, Auto-Trim, check frames, preview the animation, edit XML, export. Runs fully in your browser; nothing is uploaded. |
| **Devices** | Phone (bottom navigation + sheets), tablet, desktop. Chosen on first visit, changeable in Settings. |
| **Deploy** | Every push to `main` is built and published by GitHub Actions (Settings > Pages > Source = *GitHub Actions*). |
| **Browsers** | Tested mainly on Chrome / Firefox. If you see an old version, hard-refresh (Ctrl+Shift+R / clear site data); the version is shown next to the name in the header. |
| **License / credit** | MIT. Based on [UncertainProd/FNF-Spritesheet-XML-generator-Web](https://github.com/UncertainProd/FNF-Spritesheet-XML-generator-Web). |

---

# FnF-Spritesheet-and-XML-Maker-Web
An (experimental) online version of the [FnF-Spritesheet-and-XML-Maker](https://github.com/UncertainProd/FnF-Spritesheet-and-XML-Maker), A Friday Night Funkin' mod making helper tool that allows you to generate XML files and spritesheets from individual pngs. This is a free and open-source mini-replacement tool to the "Generate Spritesheet" functionality in Adobe Animate/Flash

### Upstream project: the original (non-redesigned) online tool is [here](https://uncertainprod.github.io/FNF-Spritesheet-XML-generator-Web).



---
## Hat Packer (UI redesign)
This copy is a tablet-first UI/UX redesign of [UncertainProd/FNF-Spritesheet-XML-generator-Web](https://github.com/UncertainProd/FNF-Spritesheet-XML-generator-Web) (MIT, see `LICENSE`). The Rust/WASM image processing, the PNG/XML generation and the data model are unchanged; only the interface layer (`svelte-frontend/src` components, `src/styles.css`, `public/global.css`, `public/index.html`) was reworked:

- app shell sized to the viewport (no page scroll, only the panels scroll), safe for iPad portrait + landscape
- one set of design tokens for Dark / Light mode (`src/styles.css`), a shared inline SVG icon set (`components/Icon.svelte`)
- header with app name, character name, mode tabs and theme toggle; both modes stay mounted so switching tabs keeps your frames
- frame grid with selection state, frame/selection counts, an empty state, and a per-card delete button that does not interfere with selecting
- inline error / status messages instead of `alert()` popups, and a guard against starting a second generation while one is running
- responsive modals: Animation Preview (canvas is sized to its area) and XML Inspector (table + grouped fields)

### v1.1.0 - import, ordering and auto-trim
- **Add ZIP**: import PNGs from a `.zip` (sub-folders are searched; an XML is used only if it matches a PNG inside the ZIP, otherwise ignored). Limits: ZIP 150 MB, 5000 entries, 1000 images per import, 25 MB per image, 600 MB inflated in total. Everything is processed in memory; nothing is written to the file system.
- **Order**: new images are natural-sorted (frame2 before frame10; ZIPs by path) and appended after the existing frames. Existing frames are never re-sorted automatically; use the *Order* menu to move frames or to sort all by name on request. Settings let you use the picker's own order instead.
- **Auto-Trim** (mode: *on Generate*, Settings > Image): transparent borders are cut at export on a copy of each image, original size/offset are kept in the XML (frameX/frameY/frameWidth/frameHeight). Fixed: with the option *off*, frame offsets were shifted by the bounding-box position.
- Mobile file picking: PNG sizes are read from the file header, images are read in small batches, object URLs are released.
- The version is read from `svelte-frontend/package.json` and shown next to the app name.

### v1.2.0 - Chunky 3D buttons
- Buttons use a thick solid bottom edge and sink on press (CSS `transform` + `box-shadow` only, `prefers-reduced-motion` respected). Styles live in `svelte-frontend/src/styles.css` (`--btn-*` tokens, `.btn-primary`, `.btn-danger`, `.btn-flat`).
- Two font roles: the custom UI font `public/fonts/PhantomMuff.ttf` (titles, labels, buttons; Latin only, Thai falls back to the system font) and `system-ui` for text, inputs, tables and XML values.

### v1.2.1 - faster Netlify builds
`netlify.toml` now keeps the Rust toolchain, compiled dependencies and the wasm-bindgen CLI under `/opt/build/cache` so only the first build compiles everything; later builds reuse the cache.

Build/run instructions below are unchanged.

---

![Inital Screen](imgdocs/initScreen.png)

## How to generate spritesheet and XML files for your character:

First, the name of your character goes into the textbox at the top. This is necessary as the final xml and png files will be named accordingly.
Eg: If you name you character <b>Pixel-GF</b> the files generated will be named <b>Pixel-GF.png</b> and <b>Pixel-GF.xml</b>
If this box is blank, you will be prompted for a name when generating the spritesheet.

### Adding sprite frames
To add a frames from PNG images, click on `Add PNGs`, and then select all the PNG images you want to insert as frames. 

If you want to extract and add frames from a pre-existing Spritesheet and XML, click on `Add Spritesheet`. It will then prompt you to insert your spritesheet and your XML and extract the frames from it.

Once you have added some frames it will look like this:

![Added some example frames](imgdocs/addedFrames.png)
<br />
<br />
Click on some frames whose animation prefix you want to set and then click the `Set animation prefix` button as shown below:

![Animation prefix button](imgdocs/settingAnimPrefix.png)
![Setting Animation Prefix](imgdocs/addAnimPrefix.png)

Once you click the `Set animation prefix` button in the dialog, it will set that animation name for all the frames that are selected.

### Previewing The Animations
By click on `View` > `View Animation`, you can select the name of the animation you want to see and click the play button to play that animation. In case the animation is too big (usually on phone screens), you can change the `Animation Scale` to reduce the size of the animation for better visibility.
![Animation View](imgdocs/animationView.png)

### Tweaking the sprite frames
By going into `View` > `View XML structure`, you can change the appearance of each sprite frame. It supports scaling, flipping and changing the values of `frameX`, `frameY`, `frameWidth` and `frameHeight`.

![XML Table View](imgdocs/xmlViewTable.png)
![Frame Preview](imgdocs/xmlViewFrame.png)

### Generating the final XML and PNG files
When you're done adding all the frames and giving them animation names, it's time to generate the final PNG and XML files!
To do so, just click the "Generate XML" button. This will download a zip file containing the final Spritesheet and the XML. This could take a while depending on how large the input spritesheets/frames are.
<br />

### Important thing to know when uploading large spritesheets:
Since the app runs entirely in the browser, all images are that are loaded are kept in memory by the browser. So expect the memory usage of your browser to increase (sometimes by a _lot_) when using this app.

Also try not to upload spritesheets that are too big (aka several gigabytes) in size, as there is a chance that it might _really_ slow down (or worse, crash) your browser while the frames are being processed, or while the final spritesheet is being generated.
<br/><br/>


## Making Icons / Icongrids
You can create icons by just clicking on `Add Icons`, then selecting 2 icon png files of size 150 x 150 and then clicking `Generate Icongrid`. This generates an icongrid that can be used.

The app also supports making Icongrids (mainly only used by the pre-week 7 base engine), where you can upload an icongrid, then choose the icons you wish to add and then click `Generate Icongrid`. This legacy feature can be enabled by checking the `Legacy Mode` checkbox.
<br />
<br />

## Building the app:
Since this is a web app, there is no need to build this from source if all you intend on doing is using the app. Just use the app [here](https://uncertainprod.github.io/FNF-Spritesheet-XML-generator-Web)

But for developers, you need the [Rust](https://www.rust-lang.org/tools/install) toolchain as well as [Node.js (and npm)](https://nodejs.org/en/download) installed. You also need `wasm-pack` to compile Rust into Webassmebly, follow the instructions [here](https://rustwasm.github.io/docs/book/game-of-life/setup.html) for setting that up.

- To build the app go into the `svelte-frontend` folder and open a command prompt/terminal window in that folder
- Type in `npm install` to automatically install all the dependencies needed for both the Javascript code
- Then type `npm run dev` to start the app in debug mode. In order to build in release mode use `npm run build` instead. The first build will take a while as all the Rust dependencies will have to get downloaded and compiled before building the app.

<small>Note: This app is still in a WIP phase and is not fully fleshed out yet (especially the UI) but it supports pretty much everything that the older application supported</small>

#### Side note: Credit this repo if you are going to make your own fork and stuff :)

## v1.3.0 - Hat Packer
- Renamed to **Hat Packer** (title, header, XML comments only; tags/attributes unchanged). Original credit to UncertainProd (MIT) kept.
- Icons/logo PNGs live in `svelte-frontend/public/assets/icons/` (`favicon.png`, `hat-packer-logo.png`); names/paths are centralized in `svelte-frontend/src/branding.ts`. Replace a file with the same name to change it.
- Auto-Trim now has 3 modes (On import [default] / On Generate / Off). Files are never modified; trimmed frames keep their offsets (`frameX/frameY`) and original size (`frameWidth/frameHeight`). Frame sizes are real pixels.
- Smaller, more compact UI on mouse devices; touch devices keep 44px targets.

## v1.4.0
- More compact modals/menus/frame cards (modals scroll inside; preview areas take the freed space).
- Fade + slide transitions for modals, menus and tab switches (150-250 ms); respects `prefers-reduced-motion`.
- Each frame card shows its size: `62 x 46 px - from 101 x 83` (trimmed vs. original). The XML Inspector shows width/height, frameX/frameY and frameWidth/frameHeight separately.
- Soft blue background (static gradients).
- Button click sounds (`svelte-frontend/public/assets/sounds/ui/`, wired in `src/sounds.ts`); can be turned off in Settings.

## v1.5.0 - Device selection & responsive layout
- **Welcome page** on first visit: pick Phone, Tablet or Desktop (or "match my screen automatically"). The choice is remembered in `localStorage` and can be changed any time in Settings > Device layout. If storage is unavailable the app still works (automatic layout).
- The device choice only affects density (spacing, button size). It never hides a tool and never touches your frames, animation data or XML.
- **Layout follows the real window width** (`src/device.ts`): phone < 640 px, tablet 640-1023 px, desktop >= 1024 px (tool panel on the left, frames/preview on the right). Layout tokens (padding, gaps, panel width, modal sizes) live in `src/styles.css`.
- Modals use the layout tokens: full-width on phones, scroll inside, never overflow the screen.
- Welcome page uses staggered intro animations (respects `prefers-reduced-motion`).
- Dropdown menus now close after choosing an entry.

### v1.5.1
- Phone layout reworked: compact header, icon-over-label toolbar buttons, one wide Generate button, menus as a bottom sheet, frame cards that scale to the column width.

### v1.5.2
- Device choice is also saved in a cookie (fallback when localStorage is blocked), so the Welcome page is not shown again on later visits.

## v1.6.0 - Animated checkboxes
- All checkboxes use the supplied on/off animation (turn-on frames + turn-off frames). White off-box in dark mode, black off-box in light mode. Respects `prefers-reduced-motion`.
- Sprite strips: `svelte-frontend/public/assets/icons/checkbox/`; the original atlas (PNG + XML) is kept in `svelte-frontend/assets-src/checkbox/`. Logic: `src/animcheck.ts` + CSS at the end of `public/global.css`.

### v1.6.1
- Checkbox resting states are now plain still images from the atlas (checked = last "turn on" frame, unchecked = "turn off idle", white or black by theme). They stay until the next click; the sprite strip is only used while the transition plays.

### v4.4.0 - a new export window
- While an export runs, your own frames drop into a small sheet, slot by slot, with the line colour of their animation. When the ZIP is ready they all jump into the hat, which gets its tick and a splash in the four arrow colours. File name and size are shown; it closes by itself, any tap skips it (the download has already started).
- Used by every export: Spritesheet + XML, PNG sequence, characters for V-Slice / Psych / Codename, Icongrid (`src/components/ExportShow.svelte`, `src/exportshow.ts`).
- The bar shows real progress while frames are read. During the one long calculation there is no percentage to know, so a light runs over the sheet instead; it keeps moving while the page is busy.
- Fixed: an export that failed half-way left the window open for good. It now says what went wrong and can be closed.
- The exported files are unchanged.

### v4.3.0 - Glide: one new motion system, letters that rise as you type, Beta
- **One feel everywhere** (tokens in `src/styles.css`, script half in `src/motion.ts`): motion starts at once, never overshoots and lands softly. Presses 60 ms, colours 130 ms, menus / dialogs 280-380 ms, leaving 90-220 ms. The bouncing cards, hopping logo and hopping strip items are gone.
- **Frame grid**: deleted frames fade where they were, the others glide into the gap, new frames rise in, undo plays the same way. Only cards on screen are animated.
- **Tabs, switches, pose list**: one highlight whose front edge leaves first and whose back edge follows. Tabs come in from their own side. Phone sheets slide up, full pages slide in from the right.
- **Typing** (`src/typing.ts`): new letters rise in, in every text and number field. The field's value, caret and Thai / IME input stay the browser's own; the effect is a short-lived copy on top.
- Icons answer a press in the direction of what they do; play / pause and sun / moon change in place; counters roll; progress bars and the light / dark change are smooth.
- Everything is off with "reduce motion". Nothing keeps running while the app is idle.
- **Beta** mark beside the name.
- Fixed: deleting one frame with its trash button was not part of Undo (Undo jumped to the step before it). Thai tone marks were cut off at the top of text fields.

## v4.2.0 - Lists that come out of their button

- The browser's own lists (*Name in the game*, *Compare with*, *Animation prefix*) are replaced by a speech bubble that points at the button you pressed. Its outline is one SVG path that is tweened like a shape tween: a drop leaves the middle of the button, opens to both sides evenly, unfolds, and the rows follow one after the other. Closing runs it back.
- *Add*, *Project* and *Export* menus use the same bubble. Poses show the colour of their arrow, names that are taken say "used".
- Always inside the screen (opens upwards when there is more room), never cut off by windows or sheets. A tap outside only closes it; arrows, Home / End, typing a name, Enter and Esc work; reduced motion shows it at once.
- Fixed: renaming a pose before any pose had been picked jumped to another pose.
- Code: `src/components/Bubble.svelte` (shape and motion), `Picker.svelte`, `DropUpMenu.svelte`.

## v4.1.1 - Browse files on Android

- *Add PNGs*, *Spritesheet (.png)*, *Add Icons* and *Add Icongrid* open the file browser on Android instead of the photo picker, which has no folders and no Browse. iPad and computers are unchanged.
- The file browser can offer other files too, so picked files are checked: anything that is not a PNG is left out with a message, and a ZIP chosen with *Add PNGs* is imported as a ZIP.

## v4.1.0 - New checkbox, drawn in SVG

- The sprite-strip checkbox is replaced by an SVG one (`src/components/Check.svelte`), sharp at every size. The box is a true square; the tick is made of two 45 degree strokes and sits exactly in the middle.
- On: blue closes in evenly from all four sides, then the tick opens from its corner to both ends at once. Off: the same movement backwards. Clicking half-way turns the movement around instead of restarting it.
- Same drawing everywhere: frames, Preview, Pose Studio, Settings, XML View, Icongrid. *All / None / Range* still play as a wave, and reduced motion still turns the animation off.
- The original atlas stays in `svelte-frontend/assets-src/checkbox/`; the app no longer loads the PNG strips.

## v4.0.0 - New look: "Cel"

- **Nothing but your art has a background.** Header, toolbars and panels sit directly on the page; the boxes, outlines and most checkerboards are gone. Frames are plain tinted cels, framed on what is visible in the animation, so drawings on a large empty canvas are shown big and centred (also in the Preview).
- **Animations have the colours of their arrows**: left purple, down cyan, up green, right red, idle grey, everything else amber. A line under the frames joins the frames of one animation like a layer in a timeline. The same colours mark the poses in Pose Studio.
- One blue, taken from the hand-drawn check mark, for the selection and the main action.
- Shorter texts: the packed size stands on one line (the original canvas size is in the tooltip and in the Selection panel when one frame is selected); counts read "3 of 32 selected".
- New typeface Bai Jamjuree for English and Thai (SIL OFL, bundled). IBM Plex Mono stays for code.
- Light and dark have their own palettes. Motion, layouts, sounds, the check mark and all functions are unchanged.

## v3.4.1 / v3.4.0 - Pose Studio, V-Slice export, autosave

**Pose Studio** (new tab, phone / tablet / PC)
- Every animation prefix becomes a pose; its name in the game (`idle`, `singLEFT`, `singUPmiss`, ...) is detected and can be changed.
- The picked pose is shown over a ghost of the reference pose. Drag it into place, nudge it by 1 px, or use **Align feet**. All of it can be undone.
- **Mini preview**: a floating window that pops up with the picked pose and follows it live. Drag it anywhere, resize it from any edge or corner, pinch it, double-tap for big / small. *Game* plays idle, pose, idle (a wrong position shows as a jump), *Side* puts two poses on the same floor, *Overlay* stacks them.

**Character export** for V-Slice, Psych Engine and Codename Engine: PNG + XML + character file in the right folders.
- Empty canvas around the character is cut off, so V-Slice stands it on its feet (V-Slice uses the bottom centre of the frame canvas). The cut distance goes into the offsets, so poses stay where they were.
- Texture quality *Auto* keeps the sheet within 4096 px where possible and raises `scale` by the same factor: same size in the game, less memory. Scaling is sub-pixel exact and alpha-weighted (`resample` in `rust-img-lib/src/utils.rs`).
- A prefix that is also the start of another one (`idle` / `idle alt`) is written as `idle0`, so frames never mix.
- Checks for missing poses, double names and sheets that are too large.
- Formats follow the engine sources: V-Slice `CharacterData.hx` (1.0.x), Psych `Character.hx`, Codename `Character.hx`.

**Autosave and project files**
- The project (frames, order, prefixes, poses, settings) is saved on this device a moment after every change and opens again next time. Nothing is uploaded. If two tabs are open, only the newer one saves.
- *Save project file* / *Open project file* (`.hatpacker.zip`) moves a project to another device or a teammate. *New project* can be undone.

## v3.3.1 - Character name with special characters

- A name such as `body??` no longer blocks export with "Please enter a valid filename". Characters a file system rejects (`? * : / \ | < > "`) are removed from the file name (`body??` becomes `body.zip`), and the "Done" message says what was removed. The typed name is still used as the frame prefix.
- If nothing usable is left (for example `???`) or the name is empty, the message now says why instead of a generic error.
- The Icongrid export file name uses the same rule.

## v3.3.0 - Shape-tween transitions, better Range selection, Copy & Paste
- **Shape tween** (like a shape tween in Adobe Animate): when a panel or window changes size or place, its box morphs from the old shape to the new one while the content cross-fades (View Transitions API: Chrome / Edge 111+, Safari 18+; older browsers simply switch). Used for: Tablet panel hide / show / larger preview, PC tool windows open / close and the splitter's double-click. Reduced motion turns it off.
- **Sliding pill**: every "one of several" control uses one highlight that tweens position and size to the new item: Tablet Preview / Selection tabs, phone bottom navigation, Range Select / Deselect (same curve as the Spritesheet / Icongrid tabs).
- **Selection**: click toggles a frame; **Shift+click** applies the clicked-from frame's state to the whole run (select or deselect, like Finder / Explorer). **Range** mode: step hint (1/2, 2/2), the first frame gets a *Start* tag, on PC the frames between are previewed live as you point (count shown), and the hint has a *Select / Deselect* switch. Range no longer flips frames (the old XOR behaviour). Keys on the frames: Ctrl/Cmd+A all, Esc cancels Range or clears the selection.
- **Copy & Paste**: *Copy* / *Paste* in the Selection panel (and the phone Edit sheet), or Ctrl/Cmd+C / Ctrl/Cmd+V. Paste inserts the copied frames after the last selected frame (or at the end), in their order, and selects them. Undo removes a paste. Copied frames keep working even if the originals (or their spritesheet) were deleted. Clone and Paste now keep the spritesheet usage count right.

## v3.2.2 - Calmer delete button, soft gradients
- **Delete (trash) on frame cards**: smaller (28 px, 32 px on touch), neutral grey at rest, turns red only on hover / focus / press. No more red button on every card.
- **Soft gradients**: buttons get a gentle top-to-bottom shading; the primary button (Export, Play), the selected tab and pressed toggles use a darker / lighter gradient; *Delete selected* has a light red gradient. Flat icon buttons, menus and segmented controls stay flat. Motion unchanged.

## v3.2.1 - Checkbox animation polish
- The checkbox artwork (sprite strip from the atlas) is unchanged; motion is added around it: the box sinks while pressed, pops with a small overshoot when it turns on, gives a short squeeze when it turns off, and lifts slightly on mouse hover.
- Many boxes changing together (Select all / None / Range, undo) now play as a quick wave in reading order (22 ms apart, whole wave at most 360 ms) instead of all at the same instant.
- Same behaviour for every checkbox in the app (frame cards, Preview *Smooth scaling*, Settings, XML Inspector, Icongrid). Reduced-motion turns all of it off.

## v3.2.0 - New icon set (Solar Linear, via SVG Repo)
- Every icon in the app was replaced by **Solar Linear** icons from SVG Repo: one collection, one 1.5px line style (41 icons). Colours follow the theme.
- Zoom buttons in the Preview now use magnifier zoom in / zoom out icons.
- Credit: Settings (About) shows "Icons: Solar Icons (CC BY 4.0) · Icons from SVG Repo". The full list of icons and their SVG Repo ids is in [`ICONS.md`](ICONS.md).

## v3.1.0 - Preview redesign, clean workspace, light mode, IBM Plex
- **Preview scales to fit**: the animation is drawn as large as the area allows, centred, always at its own aspect ratio (no stretching). It refits when the window, panel or device rotation changes. Display only: pixels, sheet layout and XML are never changed (export data checked identical before / after zooming).
- **Sharp**: the canvas is drawn at the screen's real pixel density (Retina / iPad). *Smooth scaling* (Controls) can be switched off for hard pixel-art edges.
- **Zoom tools** on the stage: zoom out / percentage (click = 100%) / zoom in / Fit. Drag to pan, wheel or pinch to zoom, double-click toggles Fit and a close-up. Keys on the focused stage: `+` `-` `0` (fit) `1` (100%) `Space` (play) `←` `→`.
- One fixed anchor for the whole animation (box around every frame), so frames do not jump. A resize redraws the current frame in the same step: no blank frame or flicker while playing.
- Stage chips: prefix with a play dot and frame count (top-left), frame size as in the XML (bottom-left).
- **PC**: drag the splitter between frames and tool windows to make the Preview wider (double-click: wide / default, remembered). The Selection window keeps to about a third of the height. **Tablet**: a *Larger preview* button in the panel; controls are one compact row. **Mobile**: full-screen preview with the transport fitted to the width.
- **Empty states**: no illustrations. Short instruction + import buttons; the Preview shows a quiet placeholder.
- **Visual system**: neutral "workbench" look, small radii (8-12 px), hairline borders with fine shadows, no decorative gradients. Light mode has its own palette (soft grey page, white windows with border + shadow, visible input borders, darker muted text, gentle checkerboard), not an inversion of dark.
- **Typography**: IBM Plex Sans + IBM Plex Sans Thai (Thai and English) and IBM Plex Mono for XML and numbers (SIL OFL, bundled in `public/fonts`). Libre Baskerville, Inter and the geometric artwork were removed.
- UI motion (open / close, slide, hover, press, easing, durations) is unchanged.

## v3.0.2 - No more blank black page after an update
- **Cause (most likely):** after a deploy the browser can keep an old `bundle.js` while the old WASM file it asks for no longer exists on the server. The app waits for the WASM, so you got an empty dark page with no message. I could not open the live site from here, so this is the leading explanation, not a confirmed reproduction.
- A boot screen ("Hat Packer" + loading bar) now shows until the app has started.
- If start-up fails (file missing, WASM error, error while building the UI) or takes more than 15 s, it shows the reason and a **Reload** button that fetches a fresh copy.
- `bundle.js`, `bundle.css` and `global.css` are versioned per deploy (`?v=<commit>`), so new deploys are not served from an old cache.
- If you still see a blank page on an old cached copy: close the tab and open the site again, or clear the site's data.

## v3.0.1 - Preview now matches the animation prefix
- **Numbered PNGs form one animation**: importing `idle0001.png ... idle0008.png` (PNG or ZIP) now gives all of them the prefix `idle`, the same rule already used for frames from an existing spritesheet (Settings: digits to trim, -1 = all). Before, every PNG kept its full name as its own prefix, so the Preview list showed `idle0001`, `idle0002`, ... as separate one-frame animations. Names without trailing digits are unchanged.
- Frame cards show the prefix plus the frame's number inside that animation (`idle #3`), the same order the Preview and the XML use.
- The Preview shows which prefix is on screen and how many frames it has (top-left of the stage), also when *Controls* is collapsed.
- Fixed a race when switching prefixes quickly or while a live reload ran: frames and images of two prefixes could get mixed. Loading is now all-or-nothing and the newest choice always wins (also for the XML Inspector and frame thumbnails). The dropdown handler that loaded the *previous* prefix first was removed.

## v3.0.0 - Workspace overhaul: three real device layouts
The Spritesheet workspace was rebuilt. PC, Tablet and Mobile are now separate layout components (`src/layouts/PCLayout.svelte`, `TabletLayout.svelte`, `MobileLayout.svelte`) on top of one shared controller and shared workspace components; switching size or rotating keeps all project data.
- **Architecture**: the import / edit / export logic stays in one place (`SpritesheetGenControls.svelte`) and is published as a small workspace API (`src/workspace/workspace.ts`). Shared pieces: `FrameGrid` (assets), `PreviewPane` (animation preview, also used by the full-screen Preview dialog), `SelectionPanel` (inspector), `ToolWindow` (docked window chrome).
- **PC**: toolbar (assets count, import, undo/redo, window toggles, XML, settings, Export menu), the frames in the centre, and docked tool windows on the right: a **live Animation Preview** (updates when frames change) and the **Selection inspector**. Windows can be closed, collapsed and reopened; their state is remembered.
- **Tablet** (also wide touch tablets such as iPad landscape, or when *Tablet* is chosen): touch-sized action bar; landscape = frames + side panel, portrait = frames + bottom panel. The panel has Preview / Selection tabs, hides to a slim rail, and remembers its tab and state.
- **Mobile**: one column (status row, frames, bottom navigation inside the layout), bottom sheets for Add / Edit / Export, full-screen Preview and XML with Back; side rail in landscape.
- **Design system**: shared tokens for spacing, radii (pill / card / window / inner / chip), surfaces, type roles (serif titles, tracked small-caps labels, sans UI, mono for XML and numbers) and shared primitives (`.eyebrow`, `.ws-title`, `.seg`, `.icon-only`, `.num`).
- Status messages are a floating toast that never takes room from the workspace; confirmations clear after 5 s, errors stay until dismissed.
- Existing motion (timings, easing, open / close, hover, press, draw-on and spring animations, Controls collapse, sliding mode switch) is unchanged; docked windows reuse the existing Controls collapse motion.
- Functionality, XML format, trim / offset / packing / export code are unchanged (no Rust changes).
- Limits: checked with Playwright (Chromium) at 1440x900, 1024x700, 1180x820 and 820x1180 (tablet), 390x844 and 844x390 (phone), dark and light, against a stubbed WASM module; not on real devices.

## v2.1.0 - Windows, preview controls, sliding mode switch
- **Windows** (dialogs, sheets, XML Inspector, Settings, Preview) are squarer: 12 px corners and 8-10 px inner radii instead of the large page-card rounding, with tidier header / body / footer spacing and a serif title.
- **Preview Animation**: the *Controls* panel now animates open and closed (height, fade and a small rise) and the preview stage resizes together with it, so the picture always uses the space that is left. Closed panels are hidden from keyboard / screen readers.
- **Mode switch** (Spritesheet / Icongrid) is a pill switch like the reference buttons: the white highlight slides and resizes smoothly to the other mode (about 0.4 s), follows window resizes and font loading, and is not animated with *reduce motion*.

## v2.0.0 - "Monochrome Editorial" redesign
Complete visual redesign following the dark black/white editorial reference (cards on near-black, white pill buttons, serif headlines, geometric artwork). Dark is the default; light is the same design inverted. Functionality and the existing motion system (timings, easing, open/close, hover, press, draw-on and spring animations) are unchanged.
- **Buttons**: the 3D look is removed everywhere. Flat pills: outlined by default, filled white (black in light mode) for the primary action, red-tinted outline for delete. The press feedback is a small scale instead of a sink.
- **Surfaces**: header, toolbars, frame grid, frame cards, menus, sheets, dialogs and the XML Inspector are rounded hairline cards; the selected frame gets a white outline.
- **Typography** (v2.0.0, replaced in v3.1.0 by IBM Plex): Libre Baskerville for headlines, Inter for UI text, system monospace for XML and numbers.
- **Artwork**: original black/white geometric composition (speckled triangle, concentric arcs, striped and dotted fields) on the Welcome screen and the empty workspace, with a single red detail like the reference.
- Phone / tablet / desktop layouts are unchanged. Limits: checked with Playwright at desktop, tablet and phone sizes (stubbed WASM); not on real devices.

## v1.9.0 - "Lavender Desk" skin + playful motion
New look based on the workspace-booking reference you sent: lavender `#b08df5` accents, pink panels, white cards with ink outlines. Light is now the default theme (dark = the same design on ink; the choice is remembered). Chunky 3D buttons, the two-font system, sounds and animated checkboxes are kept.
- Header, toolbars, frame grid, sheets, menus and dialogs are outlined cards; selected frames fill with lavender (ink text, because white on lavender is hard to read).
- **Draw-on illustration** (original: desk, monitor with sprite frames, hat, map pin) on the Welcome screen and in the empty workspace: lines draw themselves, frames pop in with a spring, then the pin floats and the hat wobbles now and then.
- **Motion**: frame cards spring in one after another, hover tilts them, the selected mode gets a hand-drawn squiggle underline that draws on, bottom-nav icons hop when chosen, sheets bounce in, header drops in, the logo hops. All of this is switched off with *reduce motion*.
- Limits: checked with Playwright at desktop, tablet and phone sizes in light and dark; not on real devices.

## v1.8.0 - Mobile UI, usability first
Phone layout (width < 640 px, or a phone held sideways: height <= 480 px) was rebuilt as a one-column workspace. Tablet and desktop keep every feature.
- **Workspace**: slim status row (frame / selected counts, **Undo / Redo**, Settings) on top, the frame grid takes all remaining height, **bottom navigation** (Add / Edit / Preview / XML / Export) sits *in* the layout, so it never covers the frames; safe areas respected. Landscape phones get the same tools as a rail on the right.
- **Bottom sheets** instead of large dialogs: Add (PNGs / ZIP / spritesheet = asset browser), Edit (selection, prefix, clone, delete, order = inspector), Export (character name, XML / PNG sequence, export settings), Settings and the small prompts. Each fits the screen and scrolls inside.
- **Preview** is a full-screen page with a **Back** button: big stage, a horizontal swipeable **frame strip** (tap = show that frame), Prev / Play-Pause / Next, and a collapsible **Controls** panel (prefix, FPS, preview scale, Fit). Open/closed state is remembered (`localStorage`, optional). The preview scale only changes how the preview is drawn, never the image or export size.
- **XML Inspector** is full screen on phones with a Back button.
- **Undo / Redo** (new, all layouts): add images / ZIP / spritesheet, delete, clone, move, sort, set prefix and XML Inspector edits (up to 40 steps). Selection changes are not part of the history.
- Export needs a character name; the sheet says so and enables the buttons once it is filled.
- The site address is also in *Settings*.
- Limits: tested with Playwright (Chromium, touch + mobile emulation) at 390x844, 360x740, 844x390 and 667x375 against a stubbed WASM module; not tested on real devices, and the real WASM export is only built by GitHub Actions.
- Animation preview default speed is now 18 FPS (was 24); still adjustable in Controls.

## v1.7.0 - Real trimmed exports, size labels, motion system
- **Fix:** *Generate PNG sequence* re-created every frame at the original canvas (e.g. 512 x 512) even after Auto-Trim. It now exports the real trimmed pixels (e.g. 180 x 240) plus an `offsets.csv` (file, width, height, frameX, frameY, frameWidth, frameHeight) so no position data is lost. Settings > *PNG sequence export* can switch back to full-size frames. The sprite sheet atlas (PNG + XML) already used the trimmed pixels; both are now covered by tests that read the real PNG sizes from the generated ZIP. Frames in the sequence are written in the order they were added.
- Frame cards show `Trimmed: w x h px` and `Original: W x H px` separately. The XML Inspector preview shows the frame (solid line) and the real pixels (dashed blue line) and an Original / Trimmed caption.
- Fixed: Escape / Tab did not work while a row of the XML Inspector table had focus.
- Motion tokens (`--ease-std`, `--ease-in`, `--ease-out`, `--dur-*`) used by buttons, modals, menus, tabs and status messages; status messages slide/fade in and out; checkbox animation is faster. All respect `prefers-reduced-motion`.
- Slightly smaller type scale on desktop/tablet (15px base) and tighter toolbar padding.

## Credits
- Icons: [Solar Icons](https://www.figma.com/community/file/1166831539721848736) (Solar Linear, CC BY 4.0) - [Icons from SVG Repo](https://www.svgrepo.com). Details in [`ICONS.md`](ICONS.md).
- Fonts: Bai Jamjuree, IBM Plex Mono (SIL OFL 1.1).
