# Professional Visual Output Layout Designer (1.38.0): implementation

This document was written before the code (phase 1) and updated as each phase landed. Section 10 records what shipped
and where it differs from the plan.

## 1. What exists today (the starting point, 1.37.4)

| Piece | Where | What it does |
|---|---|---|
| Outputs as data | `app/js/output/outputs.js` | `db.outputs` (the four built-in screens + the church's own), presets, `outRender` (what an output window needs), `outPublicSlide` / `outScrub` / `outPublicLive` (the public live state), `outPrivatePayload` |
| Drawing a screen | `app/js/output/stage.js` | `createStage(host, mediaURL)`: background (picture, video, YouTube, camera, camera layout), words (theme, auto-fit), lower third, alert, ticker, timer, brand mark, logo, black. Keys per layer, so nothing is redrawn that did not change |
| Output windows | `app/js/output/receivers.js` | `screenState(L, variant, oc)` turns the live state into what one screen shows (layer switches, Privacy Lock, Output off, cameras); `runOutput` (audience and livestream), `runStageDisplay` (confidence monitors, with the private part from `host.onPrivate`) |
| Foldback boxes | `app/js/output/foldback-layout.js` | A small designer: nine parts of a confidence screen placed in % boxes (`fb.boxes`) |
| Display Manager | `app/js/output/display-manager.js`, `desktop/display-manager.js`, `desktop/display-plan.js`, `desktop/windows.js` | Which display shows which output; "May show" authorization; private outputs fail closed; Foldbacks open hidden (`showWhenSafe`) |
| Private routing | `desktop/private-state.js`, `desktop/windows.js` `routePrivate` / `sendPrivateTo` | Sermon notes, stage messages and speaker notes reach only a confidence output's windows that pass `mayShow()` |
| Live state | `app/js/live/live.js` | `livePayload()`, `broadcast()`, `sendLive()` (public part to every window; private part to the main process) |
| Camera layouts | `app/js/video/layouts.js` (`db.layouts`) | Picture-in-picture of cameras and the slide. **Not** this feature; the name `layouts` is taken, so screen layouts live in `db.screenLayouts` |
| Studio | `app/js/studio/` | A graphics editor that makes pictures (`db.designs`). Its QR encoder (`QR.encode`) is reused |

## 2. Architecture

```
            Library (localStorage, backed up)                Console window (operator)
   db.screenLayouts  ── custom layouts (published + draft)   ┌───────────────────────────────┐
   db.outputs[i].layoutId / screens[role].layoutId           │ Layout Designer (#laydes)     │
                         │                                   │  edits the DRAFT only         │
                         ▼                                   │  preview = sample/public data │
   livePayload() ─► L.lays = {byOut: {outId: layoutId},      └──────────────┬────────────────┘
                              defs: {layoutId: public copy}}               │ Apply to Live
                         │  (published versions only, slPublic per kind)  ▼ (draft → published)
                         ▼
   sendLive: outPublicLive(L) ─ BroadcastChannel ─► every output window
                                                     runOutput / runStageDisplay
                                                       └─ createLayoutView (layouts/render.js)
                                                           elements bound to the public S
   main process routePrivate ─ private-state ─► confidence windows that pass mayShow()
                                                       └─ private elements read only `priv`
```

- New code is in `app/js/layouts/`, one concern per file (no file over ~400 lines):
  - `model.js`: schema, limits, validation (`slClean`), migration (`slMigrate`), duplicate / rename / delete, the
    public copy sent to screens (`slPublic`), the file format (`slExportFile`, `slImportFile`). No DOM: unit tested.
  - `templates.js`: the 16 built-in templates (data only).
  - `bindings.js`: what each element shows, from the live state (`slBind`). No DOM: unit tested.
  - `geometry.js`: snapping, smart guides, align, distribute, proportional resize, rotation, coordinates. Unit tested.
  - `history.js`: the designer's undo / redo stack. Unit tested.
  - `render.js`: `createLayoutView(host, opts)`, the DOM renderer used by output windows, the designer canvas and the
    Display Manager preview. It reuses `createStage` (the current-slide element and the live background), `srcPicture`
    (cameras), `receiverMedia` / `opMediaURL` (pictures and videos), `chordHTML`, `QR.encode`.
  - `designer.js` (shell, top bar, keyboard), `designer-canvas.js` (selection, drag, resize, rotate, zoom, pan,
    guides), `designer-panels.js` (left panel, properties, layers), `library.js` (drafts, publishing, versions,
    import / export, assigning to outputs).
  - `app/css/layouts.css` for the designer's styles.

## 3. Data model

### 3.1 Layout (`db.screenLayouts[i]`, schema 1)

| Field | Type | Notes |
|---|---|---|
| `id` | `l` + 8 base-36 | unique in the library |
| `schema` | 1 | `SL_SCHEMA` |
| `name`, `description`, `category` | text (60 / 300 / one of `SL_CATEGORIES`) | |
| `canvas` | `{w, h}` integers 160–7680 | the design's pixel space; aspect is `w:h` (1:5 to 6:1) |
| `background` | `{kind: 'live' \| 'color' \| 'media' \| 'none', color, mediaId, fit}` | `live` = what the output would show behind the words (theme / item / camera layer) |
| `safeArea` | `{x, y}` 0–20 (% inset) | guides only; never clips |
| `elements` | ordered list (back to front), at most `SL_LIMITS.elements` (150) | see 3.2 |
| `created`, `modified` | ISO time | |
| `rev` | integer | number of times applied to live |
| `draft` | `{canvas, background, safeArea, elements, modified}` or `null` | unpublished edits (section 6) |
| `history` | last 5 published versions `{rev, at, canvas, background, safeArea, elements}` | for revert |

Built-in templates are the same shape with `builtin: true` and `id` `t-…`; they live in code and are never stored.
Using one makes a custom copy.

### 3.2 Element

| Field | Notes |
|---|---|
| `id` | `e` + 8 base-36, unique in the layout |
| `type` | one of the 21 types (section 4) |
| `name` | layer name (40) |
| `x`, `y`, `w`, `h` | canvas pixels; `w`, `h` ≥ 4; positions within −canvas … 2×canvas |
| `rot` | degrees, −360…360 |
| `z` | integer, kept equal to the element's index (the list order is the z-order) |
| `opacity` | 0–1 |
| `hidden`, `locked` | booleans |
| `group` | `''` or a group id (`g…`). Groups are one level deep: a group cannot contain a group |
| `style` | per type: font, size (max), minSize, color, align, valign, bold, italic, upper, shadow, outline, lineHeight, fill, radius, padding, border, stroke, shape, fit, speed, format … (whitelisted, each checked) |
| `bind` | per type: what live data it shows (section 4); never the data itself |
| `outputs` | which output kinds it appears on: any of `audience`, `confidence`, `stream`. Private types are forced to `['confidence']` |

### 3.3 Limits (`SL_LIMITS`)

elements 150 per layout · custom layouts 100 · groups 40 · text 2,000 characters per element · canvas 160–7,680 px ·
current-slide elements 2, video elements 4, camera elements 4 per layout · history 5 versions · import file 2 MB ·
nesting: groups one level; JSON depth 40 (`cleanJSON`); the cleaner whitelists every field, so unknown or deeper
data is dropped.

### 3.4 Outputs

- Church's own outputs: `db.outputs[i].layoutId` (`''` = the existing rendering).
- Built-in outputs: `db.settings.screens[role].layoutId` (`output`, `alt`, `foldback`, `foldback2`).
- 1.37 ignores both fields; a library opened in 1.37 keeps working with the existing rendering.

## 4. The 21 element types and their bindings

| Type | Shows | Private |
|---|---|---|
| `lyrics` | the live slide's words when it is not Scripture (two-column for side-by-side Bibles) | |
| `scripture` | the live slide's words when it is Scripture (has a reference) | |
| `scriptureRef` | the reference ("John 3:16 (KJV)") | |
| `scriptureVersion` | the translation in the reference's brackets, or the side-by-side names | |
| `text` | the layout's own text | |
| `image` | a picture from Media (`bind.mediaId`) | |
| `video` | a video from Media, muted, looping | |
| `camera` | a live camera: the Output's, Alternate's or Stream's (`bind.cam`), reusing `srcPicture` | |
| `logo` | the church's logo (Settings) or its name | |
| `countdown` | the live timer, a time of day, or the live countdown slide | |
| `clock` | the time (12 / 24 hour, seconds optional) | |
| `lowerThird` | the live lower third (two lines) | |
| `shape` | rectangle, ellipse or line | |
| `announcement` | the live audience alert, or its own text when none is showing | |
| `ticker` | the live scrolling ticker, or its own text | |
| `currentSlide` | the slide as the audience sees it (createStage: theme, background, words) | |
| `nextSlide` | the next slide's words | |
| `sermonNotes` | the sermon notes, a page at a time | **yes** |
| `stageMessage` | the stage message | **yes** |
| `chords` | the live slide's chords above the words | |
| `qr` | a QR code for the layout's own link or text | |

Text elements auto-fit between `style.minSize` and `style.size` (largest size that fits; below the minimum the text
is clipped rather than shrunk further). Font and colour left empty follow the output's theme.

## 5. Privacy boundaries (phase 8: nothing from 1.37.0–1.37.4 is weakened)

1. **Layouts carry no live data.** A layout is a design: positions, styles and bindings (`bind.cam = 'main'`), never
   notes, messages or slide text. The screens get the live data only the way they did before: the public live state
   (`outPublicLive`: `OUT_SLIDE_KEYS` + `outScrub`) and, for confidence outputs, `private-state` from the main process.
2. **Public copy per output kind.** `slPublic(layout, kind)` is what goes into `L.lays`: whitelisted fields only,
   elements not meant for that kind removed, and `sermonNotes` / `stageMessage` removed for any kind but
   `confidence`. `L.lays` passes through `outScrub` like the rest of the live state.
3. **Private elements read only the private part.** In `createLayoutView`, `sermonNotes` and `stageMessage` read
   `S.notes` / `S.stageMsg`, which in an audience or livestream window are always `null` / `''` (`outPublicLive`,
   `screenState`), and the renderer additionally refuses to draw them unless the view was made with
   `allowPrivate: true`, which only `runStageDisplay` passes. A malformed layout that names a private type on an
   audience output draws nothing there (tested).
4. **Authorization unchanged.** Which windows get `private-state` is still decided only in the main process
   (`routePrivate`, `mayShow`, display "May show" uses). Layouts add no IPC channel and no main-process code path for
   content. A confidence output's own switches (Sermon notes off for a choir) still apply: the element is empty.
5. **Privacy Lock wins.** A livestream output with a layout shows the privacy screen exactly as before: the layout view
   is removed (cameras and videos released) while the lock is on, so no camera, background or element of the layout
   can show.
6. **Black and Output off win** over every layout element on audience outputs.
7. **Draft / published.** The designer edits `draft`; outputs only ever get the published version. Apply to Live is
   the one action that changes what the screens show. Previews are drawn locally in the console from sample text and
   the public live state, and send nothing to any window; private elements show a placeholder ("Sermon notes appear
   here on confidence monitors").
8. **Foldback startup, display recovery, group copies**: untouched (no change in `desktop/`, other than nothing).
   The Foldbacks still open hidden and are shown by `showWhenSafe`.
9. The main-process memory growth stays tracked in issue #13.

## 6. Draft, publish, versions, storage (phase 9)

- Every edit in the designer updates `layout.draft` and is autosaved to the library (the library's own save, at most
  every 400 ms). Closing and reopening keeps the draft.
- **Apply to Live** copies the draft into the published fields, bumps `rev`, keeps the previous published version in
  `history` (5), clears `draft` and broadcasts. **Discard draft** drops it. **Versions** restores an older published
  version into the draft (applied with Apply to Live).
- Backups: layouts are part of the library and travel with every backup and restore; `migrate()` cleans them on load.
- Export / import: section 7. No display ids, display names or computer settings are ever written (the cleaner keeps
  only layout fields); outputs' assignments are not exported.

## 7. File format (`.sclayout`)

```json
{ "format": "sanctuarycue-layouts", "version": 1, "app": "1.38.0", "exported": "2026-12-19T10:00:00.000Z",
  "layouts": [ { "id": "l…", "schema": 1, "name": "…", "canvas": {"w": 1920, "h": 1080}, "elements": [ … ] } ],
  "media": [ { "id": "…", "name": "logo.png", "type": "image" } ] }
```

- Import: at most 2 MB; parsed with `cleanJSON` (no prototype keys, depth 40); `format` must match; every layout must be an object with `elements` (or `boxes`), else the whole file is refused; `version` above 1
  is refused ("made by a newer version"); each layout goes through `slMigrate` then `slClean`; ids are renewed when
  they clash; names made unique. Media referenced but not in the library is matched by name, otherwise the element
  is kept and marked missing (the designer shows "Missing picture"; screens draw nothing).
- Schema migration: schema 0 is the 1.37 Foldback box layout (`{boxes: [{k, x, y, w, h, fs}]}` in %); `slMigrate`
  turns it into schema 1 elements (`current` → `lyrics`… see `SL_FB_MAP`). Missing `schema` = 1 if `elements` is
  present.
- Missing fonts: the designer warns when a font is not installed; the browser's fallback is used.

## 8. Precedence (documented for users in USER-GUIDE.md)

1. **Black / Output off** (audience) and **Privacy Lock** (livestream) win over everything.
2. **Output layer switches** (Words, Backgrounds, Audience alerts, Logo, Timer) still apply inside a layout: Words off
   empties lyrics / scripture / current-slide elements; Alerts off empties announcement, ticker and lower-third
   elements bound to the live state; Backgrounds off makes a `live` layout background black.
3. **Canvas vs output resolution**: the canvas is scaled to fit the output window, keeping its aspect ratio
   (letterboxed). The Display Manager warns when the layout's aspect differs from the output's and offers to match.
4. **Element styling over the theme**: an element's font, size and colour win; left empty they follow the output's
   theme (output theme > item theme), as the existing rendering does.
5. **Independent content**: an output showing its own item (`source: own`) feeds that item to its layout's bindings.

## 9. Phases and tests (phase 11)

Unit (`tests/unit/layouts-*.test.mjs`): schema and limits, migration (schema 0 and older fields), each element type
cleaned, z-order, grouping, undo / redo, coordinates (snap, guides, align, distribute, proportional resize, rotation),
bindings, aspect, export / import round trip, private-element restrictions, malformed and oversized rejection,
no display data in files.

e2e (`tests/e2e.mjs`, "layout designer …"): open the designer; create a layout; add and edit elements; layers;
save and reopen; apply to outputs; draft editing during a live service (screens unchanged until Apply); several
layouts at once; Privacy Lock; unauthorized private elements; display disconnect and reconnect; renderer crash
recovery; backup and restore; Foldback startup protections.

## 10. What shipped (updated with the code)

See section 12 of `docs/DISPLAY_MANAGER_IMPLEMENTATION.md` for the Display Manager side, and the CHANGELOG.

**As planned:** the data model, limits, 21 element types, 16 templates, draft / Apply to Live / five versions, the
public copy per kind of output, the `.sclayout` file, schema-0 migration, the precedence above, and no change in
`desktop/` (placement, authorization, `private-state` routing and the Foldbacks' hidden start are untouched).

**Different from the plan, or settled while building:**
- **Names.** `lay*` was taken by the camera layouts (`app/js/video/layouts.js`): the model's names start `sl` / `SL_`
  and the designer's `ld` / `LD` (the sections above use the shipped names).
- **A layout never applied isn't used.** `slPayload` skips a layout with `rev` 0, so a new layout, a template copy or
  an imported layout is a draft until its first Apply to Live; the Display Manager lists it greyed out until then
  (*New from a template* there copies, applies and chooses it in one step). The first Apply keeps no "version 0" in
  `history`.
- **Two cleaning passes on the way to a screen.** `slPublic` cleans the layout again (`slCleanBody`) before making the
  public copy, so a layout put into `db.screenLayouts` without `migrate()` (a script, a damaged restore) is still
  whitelisted, its private types still forced to confidence monitors, and its non-objects dropped (e2e "…even from a
  malformed layout").
- **Import is all or nothing.** A file whose layouts aren't all objects with `elements` (or an old Foldback's `boxes`)
  is refused whole ("some of its layouts are damaged"), as are files over 2 MB, of another format, of a newer file
  version, too deeply nested, or with more than 100 layouts. Prototype keys are dropped by `cleanJSON`.
- **Background media type.** An output window can't look up whether a background's media is a video, so the designer
  stores `background.video` when the media is chosen.
- **The designer and other dialogs.** The designer is a full-window layer; dialogs and messages opened from it go
  above it (`body:has(#laydes.open) #modal`). Opened from the Display Manager, the Display Manager's dialog is closed
  while designing and opened again on the same output afterwards, so the designer's keys work.
- **Stress test.** `npm run test:stress -- --outputs N` puts a layout on every other output (one per kind) and edits
  and applies one every ten cycles; `--no-layouts` turns that off. The thresholds are unchanged.

**1.38.1 (reliability):**
- `render.js`: media requests carry a token (`n.tok`, bumped by `releaseNode`), so a late answer is dropped whatever
  the content key looks like (the preview's `|p` suffix had made every preview drop its media). `fetchURL` turns a
  failing media store into "missing". Fit and looping are applied in place (`present`, `presKey`); the background's
  file is reloaded only when its media changes. `slDrawKey` adds the settings an element's drawing depends on (QR
  colours, ticker speed / size / width, lower-third accent, sermon-notes size and box) to its content key; the look
  key includes the theme's font and colour for text types.
- Shared video: `videos` holds `{v, owner, mirrors}` per media id; `releaseNode` on the owner hands the `<video>` to
  a mirror (`handOver`: moved, same position, played) instead of freezing it. A mirror's draw loop reads the group's
  current video and has a timer watchdog beside `requestVideoFrameCallback` (a moved, paused or uncomposited video
  gives no callbacks). An element hidden on a screen releases its media (and hands its video on). `destroy()` stops
  every loop and releases every video.
- `receivers.js`: `slCovered` (Output off covers every output's layout; Black, the global one or a camera's, covers
  every audience output's, own item included) and `slLayoutState` (`S.brand`: the logo for logo elements unless the
  output's Logo layer is off). `bindings.js`: the live-timer countdown needs `showOnOutput` on audience and livestream
  outputs (a confidence monitor passes `timer: null` when its Timer switch is off); `nextSlide` is a word type; a
  confidence monitor's word elements ignore Clear text, as the standard Foldback does.
- Tests: unit `layouts-editing` (timer, next slide, logo), `outputs` (`slCovered`, `slLayoutState`, Privacy Lock);
  e2e "layouts 1.38.1: …" (three tests, each failing on 1.38.0).

**1.38.2 (performance and stability):**
- `render.js`: a mirror (a copy drawing a shared video) keeps one `requestVideoFrameCallback` id and one watchdog
  timer; both are cancelled (`cancelVideoFrameCallback`, `clearTimeout`) before the next is asked for and when the
  mirror stops (hand-over, deletion, hiding, replacement, preview closed, `destroy`). Before, a watchdog that fired
  first left the frame callback waiting and added another, so on a video that isn't composited they piled up. A
  paused video is checked every 250 ms and drawn only when its frame (time or size) changed (before: drawn 25 times
  a second). Videos that go are unloaded; `releaseNode` destroys a current-slide element's stage. The background has
  its own token (`bgTok`): only the latest choice is drawn, with the fit chosen when it arrives. A view removed from
  the page without `destroy()` (`orphaned()`) destroys itself. `SL_VIEWS` / `slViewStats()` count views, elements,
  decoding videos, mirrors, waiting frame callbacks and timers.
- `stage.js`: `destroy()` (interval, ResizeObserver, videos). `display-manager.js`: `dmPreviewRelease()` and
  `dmStop()` replace the scattered `DM.pv = null` (which left the old layout view and stage running): selecting
  another output, adding, duplicating or deleting one, previewing the draft, a redrawn panel, reopening and closing.
- Livestream timer: a countdown's `bind.onStream` (default off; only `true` turns it on) shows the live timer on a
  livestream output. The livestream's state carries `timer.onStream` (not under Output off or Privacy Lock);
  `showOnOutput` stays off there, so the Stream window's and the OBS page's own stages never draw the timer.
- Tests: unit `layouts-editing`, `outputs` (livestream timer); e2e "layouts 1.38.2: …" (frame callbacks and cleanup,
  background races, Display Manager preview lifecycle, livestream timer). The stress test records `slViewStats` in
  the outputs and checks that views, frame callbacks and timers don't pile up.

**Known limitations (1.38.0, still true in 1.38.2):**
- Resizing a rotated element uses the pointer's movement in the element's own frame; the opposite corner can drift a
  few pixels at large angles. Typing X, Y, width and height in the properties is exact.
- The Stream window and the OBS page have no layouts (a *Livestream* output does).
- Cameras show a placeholder in the designer and the Display Manager preview; they open only on the screens.
- Group nesting is one level; multi-select resize isn't offered (align, distribute and numeric sizes are).
- Fonts: a layout names fonts; a computer without them uses a similar one (the designer says which are missing).
- Tested with simulated displays only; the hardware checks are in the release checklist, §5.

