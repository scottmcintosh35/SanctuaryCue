# Presentation Designer (1.39.0): implementation plan

Status: **plan**, written before any 1.39.0 code, from a review of the 1.38.2 code base. Sections marked
*(decision)* are choices the rest depends on. This file becomes the implementation guide as the work lands; each
phase is ticked off here with its tests.

## 1. What exists, and what is reused

| Need | Already in 1.38.2 | Reuse |
|---|---|---|
| Element geometry: snap, smart guides, align, distribute, resize from handles, rotate, z-order, groups, zoom/pan maths | `layouts/geometry.js` (pure, unit tested) | As is |
| Undo / redo with merged steps | `layouts/history.js` `slHistory` (pure) | As is, one per open deck (bounded: 80 steps) |
| Canvas interaction: select, box-select, move, 8 handles, rotate, zoom, pan, grid, safe area, guides | `layouts/designer-canvas.js`, tied to the `LD` global | **Refactor** into a shared controller with an adapter (document, selection, change, zoom), used by both designers; the Layout Designer's e2e tests guard the refactor |
| Drawing elements, shared video decoders, frame-callback and decoder clean-up, latest-request-wins media, fit modes, text fitting, QR, logo, countdown, clock | `layouts/render.js` `createLayoutView`, `bindings.js` `slFitSize` | Slides render **through `createLayoutView`**: one renderer, so 1.38.2's clean-up stays the only clean-up. New element type `rich` (structured rich text) and shape variants `arrow` and `decor` are added to it |
| The slide on a screen, transitions, motion background continuity, Black / Clear / Output off / Privacy Lock | `output/stage.js` `createStage`, `receivers.js` `screenState` | A visual slide is drawn by the stage: background in the stage's `bg` layer (so a background shared by consecutive slides keeps playing), elements in a layout view in the `txt` layer. The Layout Designer's **Current slide** element already draws a stage, so designed slides appear there with no extra work |
| Speaker notes only on confidence monitors | `outPublicLive` strips `slide.notes`; main process `private-state.js` routes `slideNotes` only to Foldbacks and enabled confidence outputs | As is: a visual slide's notes use the same `notes` field. No change to authorization |
| Auto-advance, loop | PowerPoint decks: `slide.adv`, `pptx.loop`, `live/timing.js` | Visual slides set `adv` the same way; deck end behaviour generalised (stop, loop, return to first) |
| Transitions | `TRANSITIONS`, stage `swap()` (cut, fade, push, rise, zoom, blur, wipe; mix/dip for cameras) | Add per-slide transitions and `dissolve`, `slide-left/right/up/down` (push/rise kept as aliases, so old items behave as before) |
| Brand kit (colours, heading and body font, logo) | `studio/templates.js` `brand()` | Masters and templates can be made from it |
| Media library, blobs in IndexedDB, object-URL cache | `idb`, `opMediaURL`, receivers' cache | Elements store media **ids** only |
| Large data beside the library | Bibles: metadata in `db.bibles`, payload in IndexedDB store `bibles`, copied by backups | Same pattern for decks |
| Schedule files (.sancue): stored zip with media | `features/schedule-files.js` `zipStore`, `inflateEntry` | Same container for the presentation exchange file |
| PDF from HTML | `desktop/files.js` run sheet: scripts-off window, `printToPDF` | Same approach for PDF and slide images (`capturePage`) |
| Missing fonts | `layouts/library.js` `slMissingFonts` | Reused by the designer and the Pre-service Check |
| Pre-service Check | `features/service-check.js` | Gains deck checks |

Not reused: the Graphic Studio canvas (`studio/draw.js`) draws designs to a `<canvas>` for still pictures; it is not a
live renderer and does not handle video, so slides use the layout renderer instead.

## 2. Storage *(decision)*

The whole library is one JSON string in `localStorage`, which holds about 10 MB (`LIB_WARN_BYTES` warns at 7 MB).
A 500-slide deck with drafts and a version history would not fit. So, as Bibles already do:

- `db.presentations[]` keeps a small **entry** per presentation. Existing text decks and PowerPoint decks are unchanged.
  A visual deck's entry is `{id, title, kind: 'visual', rev, slides (count), canvas, tags, folder, fav, usedAt, created, modified}`.
- The deck itself is in IndexedDB, new store `decks` (database version 2 → 3), keys:
  - `<id>`: the **published** deck (what the screens show), with its `rev`;
  - `<id>:draft`: the draft (autosaved, debounced 800 ms);
  - `<id>:v:<rev>`: earlier published versions, the last 10 kept.
- Published decks are held in memory (`PD_PUB`, loaded at start before the first render) so `slidesFor()` stays
  synchronous. A deck not yet loaded shows as "loading" and redraws when it arrives.
- **Atomic publish:** one IndexedDB transaction writes the new published record and the version record; only after it
  commits are the entry's `rev` and the in-memory copy swapped (one assignment). If the app stops in between, the next
  start finds the IndexedDB record newer than the entry and adopts it.
- A deleted presentation's records stay 30 days (so the library's undo can bring it back), then are removed at start.
- Backups copy the `decks` store (published and draft; versions too, they are small); restore puts them back.
  Schedule files carry the published deck of each visual presentation they use, and its media.

## 3. The deck model (`presentations/model.js`, pure, unit tested)

```
{format: 'sanctuarycue-presentation', schema: 1, id, title, canvas: {w, h},
 defaults: {transition: {mode, ms}, advance: {auto: 0}, end: 'stop'|'loop'|'first', fonts: {head, body}, colors: [...]},
 masters: [{id, name, background, elements: [... element, with optional ph: 'title'|'body'|'scripture'|'logo'|'decor']}],
 slides:  [{id, title, masterId, hidden, section, background (null = the master's), elements: [...], notes, transition, advance: {auto}}]}
```

- **Elements** share the layout element's base (`id, type, x, y, w, h, rot, opacity, hidden, locked, group, z`) and are
  checked by the same rules (`slCleanEl` style), with presentation types: `rich` (text and rich text), `image`,
  `video`, `shape` (rectangle, rounded rectangle via radius, ellipse, line, arrow), `decor` (original preset shapes),
  `qr`, `logo`, `scripture` and `scriptureRef` (the words captured when inserted, editable, with their reference),
  `countdown`, `clock`.
- **Rich text** is structured, never HTML: `{paras: [{align, list: 'none'|'bullet'|'number', runs: [{t, b, i, u, color, size, font, case}]}]}`,
  plus box styles (vertical align, padding, letter and line spacing, shadow, outline, auto-fit with min and max size).
  It is drawn with `textContent` and style properties only. The editor converts what is typed into this structure on
  every change and keeps nothing else; pasting is plain text.
- **Placeholders:** a slide element with `ph` takes its geometry and style from the master's placeholder of the same
  role and stores only what was changed on the slide (its overrides). Changing the master changes every slide using it,
  except the overridden fields. Masters are edited only in a separate *Edit masters* mode.
- **Backgrounds:** colour, linear and radial gradient, transparent, picture, video (motion backgrounds are videos), with
  fit (cover, contain, fill, crop by focal point), dim, blur, brightness, opacity, loop and mute.
- **Limits** (checked on load, import and paste): 500 slides, 120 elements a slide, 10 masters, 5,000 characters a text
  element, canvas 160–7680 px a side, deck JSON 16 MB, exchange file 2 GB with media.
- `pdClean(deck)` returns a valid deck or null; unknown fields are dropped; schema migration is a function per version.
- Legacy decks are not converted. *Convert to visual…* makes a **new** visual deck and leaves the original:
  a text deck becomes one text element a slide with the theme's font, colour and background; a PowerPoint deck becomes
  one full-slide picture a slide with its notes and timing (the pictures are what PowerPoint exported: not editable
  text, and the conversion says so).

## 4. On the screens

- `slidesFor()` for a visual presentation returns the published deck's visible slides, each
  `{id, label, text (plain words of its text elements, for search, the remote and words-only screens), notes, adv,
  tr (its transition), vis: {canvas, background, elements} (master merged)}`. Hidden slides are skipped live.
- `live` remembers the live slide's **id**. When a live deck is republished, the live index is found again by id; if
  the live slide was deleted, the screen keeps it until the operator moves (nothing jumps). Reordering never moves
  the output.
- The stage draws `vis` (elements in a layout view at the slide's canvas; mismatched aspect is letterboxed, and the
  designer warns when the deck's canvas differs from the output's aspect).
- **Words-only screens:** in a screen layout, the *Lyrics* element (every slide) shows a visual slide's plain words;
  *Lyrics (songs only)* and *Scripture* show nothing for it unless the slide is a scripture element (then Scripture
  shows its words); *Current slide* shows the designed slide. The OBS Browser Source and the Stream window's own stage
  get the plain words only, as they do for PowerPoint slides. Notes never travel in the public state.
- Black, Clear text (hides the slide's elements, keeps its background), Output off and Privacy Lock work as for every
  slide, since they act on the stage.

## 5. The designer (`presentations/` files)

`model.js` (data, checks, migration) · `resolve.js` (masters and placeholders → what is drawn) · `store.js`
(IndexedDB, drafts, versions, recovery) · `designer.js` (window, state, keyboard, actions) · `slides-panel.js`
(thumbnails: lazy, virtualised, drag to reorder, multi-select, sections, hidden) · `props-panel.js` (element, slide,
background, layers, transition, timing, notes) · `richtext.js` (the text editor) · `templates.js` (20 original
templates) · `exchange.js` (import and export) · `library.js` (the Presentations library changes) · CSS in
`app/css/presentations.css`. The shared canvas controller moves to `layouts/canvas-control.js`.

- Top bar: Save draft, Apply changes, Discard draft, undo/redo, Add element, copy/paste, Preview, deck settings,
  version history, unsaved-changes marker, and a **live** marker when the deck is on screen.
- Keyboard shortcuts work only while the designer has focus and stop there, so they never reach the live controls.
- Usable at 1280 × 720 and 1366 × 768 and with Windows scaling (panels collapse, as in the Layout Designer).

## 6. Import and export

- **Exchange file** `.sancuepres`: the stored-zip container of `.sancue`, with `presentation.json`
  (`{format, version: 1, deck, media: [{id, name, type, size, sha256}]}`) and `media/<id>`. On import every entry is
  checked (names, sizes, counts, JSON size, `pdClean`), media are matched by hash to what is already in the library
  or added with new ids, and references are remapped. Anything malformed is refused whole, with the reason.
- **Pictures and PDF:** the console turns slides into a static, script-free HTML page (pure function, every value
  escaped, media as data URLs); the main process loads it in a hidden window with JavaScript off and saves PNG/JPEG
  (`capturePage`) or PDF (`printToPDF`, a page per slide). The export dialog says that videos, live countdowns and
  transitions are not kept. New IPC calls are added to `ipc-schema.js` with their checks.
- PowerPoint and EasyWorship import are unchanged.

## 7. Library and schedule

Search (title, words, notes), tags, folders, favourites, recently used, sort, multi-select, duplicate, rename,
delete with confirmation, thumbnails; drag into the schedule as today. The Pre-service Check adds missing pictures,
videos and fonts, presentations that are missing or cannot be read, and unsupported media. Media-usage checks count
deck references so used media are not offered for removal.

## 8. Order of work (each step ends with the whole suite passing)

1. Model, resolve, limits, migration, legacy conversion: unit tests.
2. Storage: IndexedDB store, drafts, publish, versions, recovery, backups, schedule files: unit + e2e.
3. Renderer: `rich`, `arrow`, `decor`, backgrounds; stage draws `vis`; transitions; e2e incl. clean-up counters.
4. Live: `slidesFor`, slide ids, republish while live, auto-advance and end behaviour, notes routing: unit + e2e.
5. Canvas controller refactor (Layout Designer tests must pass unchanged), then the Presentation Designer shell,
   slide panel, properties, layers.
6. Rich text editor, fonts, overflow warning.
7. Masters, placeholders, brand kit.
8. Templates (20) and the church's own templates.
9. Library features, Pre-service Check, media usage.
10. Exchange file, pictures and PDF.
11. Performance: 10–500-slide decks in e2e (open, scroll, apply, go live, move); stress test `--presentations`
    (a deck with video and motion backgrounds on the audience outputs); 60-minute comparisons with and without
    layouts and decks; 4-hour run; 8 hours if there is time.
12. Docs (README, user guide, architecture, release checklist, this guide, in-app help), version 1.39.0, builds.

## 9. Not in 1.39.0 (said plainly in the release notes)

- Element entrance and exit animations: only if the core is finished and stable; no animation timeline.
- Editable PowerPoint content: PowerPoint slides stay pictures; conversion makes picture slides, not editable text.
- Physical hardware checks: done by the church with the release checklist; tests use simulated displays.

## 10. What 1.39.0 has, against this plan

Built and tested as planned: the model and its checks; storage apart from the library with drafts, atomic publish,
10 versions, recovery, removal kept 30 days, backups; drawing on every screen with backgrounds, transitions, words only
on the stream and OBS, notes only on confidence screens; republish while live; timing and end behaviour; the designer
(slides, masters and placeholders, properties, layers, rich text, notes, preview, check, versions, slide size); 20
original templates and the church's own; library search, tags, folders, favourites, recently used; the slide strip;
the Pre-service Check; the exchange file, PNG, JPEG and PDF; schedule files; performance with 500 slides; the stress
run's designed presentation.

Done differently from the plan:
- **Files:** `resolve.js`, `slides-panel.js`, `props-panel.js` and `exchange.js` became `model.js` (resolving),
  `designer-panels.js` and `files.js`. The Layout Designer's canvas code was **not** moved to a shared
  `canvas-control.js`: the Presentation Designer has its own `designer-canvas.js` on the same pure `geometry.js`
  helpers, so the Layout Designer is untouched.
- **Exchange file:** media keep their ids. One already here (the same id) is used as it is; the others are added.
  There is no matching by hash and no remapping. (Changed in 1.39.2, below.)
- **Pictures and PDF:** media go beside the page as files in a temporary folder (not data URLs), and the hidden
  window may load nothing outside that folder.
- **Library:** no multi-select and no sort control (the order is the library's own; *recently used* sorts by last use).

Not in 1.39.0: element entrance and exit animations; editable PowerPoint content; unsupported-media detection in the
Pre-service Check (missing files are found); any physical hardware check (the release checklist's manual section).

## 11. 1.39.2: data integrity

What 1.39.0 and 1.39.1 got wrong, and what is done now (how: ARCHITECTURE.md, *Designed presentations*;
BACKUP_RECOVERY.md):

| Before | Now |
|---|---|
| A backup left out a presentation it couldn't read, and was called healthy | Recovered from memory or its versions; else the backup is *not complete* and names it |
| A restore replaced the library first; slides that couldn't be written were only logged | All or nothing, taken back after an interruption, and what isn't back is named |
| A change made while publishing was marked as published, and its draft deleted | It stays a draft; a second click does nothing; a failed publish keeps the draft |
| Closing, discarding or opening a version didn't wait for a save on its way, and closing lost a change that couldn't be saved | Each waits; closing asks when the last change can't be stored |
| Renaming from the card deleted the draft | The draft stays, with the new name |
| Undo of a restore brought back the library, not the slides | Both, or neither |
| An imported picture with the number of another one here was replaced by the one here | Contents are compared; the import gets its own copy |
| Removing media named only published presentations; removing a PowerPoint deleted pictures a draft used | Drafts, versions, removed presentations, templates and brand count too |

Limits: earlier versions (⋯ → Earlier versions) stay on this computer and are not in backups. A publish is not undone with the
console's Ctrl+Z: use Earlier versions. A file removed from Media after the warning is deleted at once; Ctrl+Z brings
back its entry, not the file. The tests make storage fail by aborting real transactions; a failing disk and a power cut were not tried.
