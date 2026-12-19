# Professional Display Manager: implementation plan for the next release

**Status: implemented in 1.37.0**, with the differences listed in section 8 (what was built, and why it differs
where it does), and hardened in 1.37.1 (section 9). The rest of this document is the plan as it was written before the work started. It turns `DISPLAY_MANAGER_PLAN.md` (the architecture and
its review against 1.35.3, section 10) into work items, data models, migrations and tests for the release after
1.36. It was written after reading the code as of 1.36: `desktop/display-plan.js`, `desktop/windows.js`,
`app/js/output/*` (screens, receivers, stage, alternate, foldback layout, stream overlay), the Production and Stream
windows, `db.settings.screens`, the OBS Browser Source and the camera picture gates.

## 1. What exists today (the starting point)

| Piece | Where | What it does | Limits that matter for the Display Manager |
|---|---|---|---|
| Four screen roles | `app/js/output/screens.js` (`SCREEN_WIN`), `desktop/windows.js` (`ROLE`, `FRAME_ROLE`) | Output, Alternate output, Foldback, Foldback 2; each opened by the console with `window.open(?view=…)` under a fixed frame name | the roles are hard-coded in four places (frame names, IPC roles, placement, settings) |
| Screen settings | `db.settings.screens` (`app/js/core/data.js` `freshDB`/`migrate`) | display (`auto`/`window`/id), aspect, Alternate theme and its show flags, foldback layout, scale, boxes | inside the library: travels with backups to computers where display ids mean nothing |
| Placement | `desktop/display-plan.js` (pure, unit tested) | `targetFor`, `planScreen`, `windowBounds`; Auto takes the next free external display in role order | fixed `ROLES` list; identity is the Electron display id, which Windows renumbers |
| Recovery | `desktop/windows.js` `watchDisplays`, `placeScreens` | display added/removed/metrics changed and resume → screens back on their display, or a window if it is gone | no names; two identical monitors can swap after a renumbering |
| Rendering | `app/js/output/receivers.js` `screenState(L, variant)` + `stage.js` `createStage` | one stage renderer; per variant (`main`, `alt`, `stream`, `obs`) a pure transform of the live state | variants are an `if` chain on a string; an output can't be "Main with its own theme" without a new variant |
| Foldback layouts | `foldback-layout.js` (`FB_PARTS`, `FB_PRESETS`, boxes in % of the screen) | current, next, clock, timer, message, notes, mirror, info | the box model is exactly what a general layout needs; only foldback uses it |
| Stream / OBS | Stream window (`variant 'stream'`), OBS page (`variant 'obs'` over the remote server) | key colour or transparent, privacy screen, lower thirds | separate code paths that are, in effect, two more outputs |
| Production video | `live.cams.{main,alt,stream}` from the Production window | a camera or camera layout behind the words per screen | keyed by the three fixed names |
| Live state transport | `BroadcastChannel` + `postMessage` to `window.opener` | every window gets the whole live state | fine for 10 windows; each extra window costs a structured clone per change |
| Process model | `window.open` from the console | screens share the console's renderer process by default | one stuck screen can stall the console; the 15 s unresponsive reload can't reload just it |

## 2. Data models

Versioned, validated on load, unknown fields kept (forward compatibility), every id a short random string.

### 2.1 In the library (`db.outputs`, `db.outputGroups`; travels with backups)

```js
// db.outputs: what to show. A predefined output can be renamed and changed but not deleted.
{ id: 'main',                     // predefined: 'main' | 'alt' | 'fb1' | 'fb2'; others: uid()
  name: 'Main projector',          // operator's name, unique, 1–40 characters
  kind: 'audience',                // 'audience' | 'confidence' | 'stream' | 'lobby' | 'nursery' (a template, not a type check)
  source: 'live',                  // 'live' (follows the live slide) | 'own' (its own item, as the Alternate output's ➜) | 'playlist:<id>' (lobby)
  aspect: '16:9',                  // one of ASPECTS, or 'custom'
  size: null,                      // {w, h} when the window must render at a fixed size (custom resolution), else the display's
  themeId: '',                     // '' = the item's own theme
  layoutId: '',                    // '' = the kind's default layout; else db.layouts entry of kind 'output'
  layers: { slide: true, bg: true, logo: true, bug: true, alerts: true, ticker: true, lowerThird: true, timer: true, camera: 'main' },
  camera: 'main',                  // which Production target drives its camera layer: 'main' | 'alt' | 'stream' | 'none' | an output id
  safeMode: false,                 // no motion backgrounds, no transitions (weak computers)
  sink: 'display',                 // 'display' only, for now. See DISPLAY_MANAGER_PLAN.md section 7
  v: 1 }

// db.outputGroups: one output on several displays (two side projectors)
{ id, name: 'Side screens', outputId: 'main', v: 1 }

// db.layouts gains kind 'output' (it already holds camera layouts): the foldback box model, generalised
{ id, kind: 'output', name: 'Nursery', boxes: [{ k: 'current' | 'next' | 'clock' | 'timer' | 'message' | 'notes' | 'mirror' | 'info' | 'alerts' | 'camera' | 'media',
    x, y, w, h /* % of the output */, style: {} }], v: 1 }
```

### 2.2 On this computer (`displays.json` in the app data folder; never backed up, never in an export)

```js
{ format: 'sanctuarycue-displays', v: 1,
  identities: [{ key: 'd1', name: 'Main projector',          // operator's name for the physical display
      label: 'EPSON PJ', size: [1920, 1080], scale: 1, pos: [1920, 0],   // what Electron reports; position is a fallback
      lastSeen: 1797500000000 }],
  assignments: [{ outputId: 'main', target: { identity: 'd1' } | 'window' | 'none' | 'auto' }],
  groupMembers: [{ groupId, identity }],
  migratedFrom: 'db.settings.screens@1.36' }
```

**Why two places:** what to show belongs to the church (restored on a new computer from a backup); which physical
display shows it belongs to this computer.

## 3. Migration and compatibility

1. **First start of the new version:** if `db.outputs` is missing, create the four predefined outputs from
   `db.settings.screens`: `main` from `output`, `alt` (with `source: 'live'`, and its theme and show flags mapped to
   `themeId` and `layers`), `fb1`/`fb2` from `foldback`/`foldback2` (layout, scale, boxes into a `kind: 'output'`
   layout). Then create `displays.json` from the same settings: a display id becomes an identity matched to the
   display connected now with that id (its label, size, position); `auto` and `window` stay as they are.
2. **Leave `db.settings.screens` in place** and keep writing it from the four predefined outputs, so a library opened
   again in 1.36 (a backup restored on another computer, or a downgrade) still has its screens.
3. Migrations run once, are idempotent (run twice = same result: the existing migration test pattern), and are
   unit tested from libraries saved by 1.30, 1.35 and 1.36.
4. **IPC roles:** `output`, `alt`, `foldback`, `foldback2` stay valid; new outputs get the role `output:<id>`, with the
   same permissions (`desktop/context.js` role table gains a prefix rule; `ipc-schema.js` unchanged).
5. **Frame names** `sanctuary-output` etc. stay for the predefined outputs, so remotes, Companion buttons, scenes and
   tests that address them keep working. New outputs: `sanctuary-out-<id>`.
6. **Remote and control links:** commands that name screens (`screens`, `alt …`) keep their meaning; new optional
   `output=<name or id>` parameters, refused when unknown.
7. **Scenes** (`db.scenes[].targets`) keep `main`/`alt`/`stream`; a scene may also list output ids.
8. **No behaviour change for a church that never opens the Display Manager:** same windows, same placement, same
   Displays dialog (it gains a "Display Manager…" button).

## 4. Work items, in order (each ships behind the previous behaviour)

| # | Work | Files | Done when |
|---|---|---|---|
| 1 | **Roles as data in placement.** `targetFor`/`planScreen` take the list of outputs (id, enabled, target) instead of `ROLES`; Auto order = list order | `desktop/display-plan.js`, its tests | all existing display-plan tests pass unchanged with the four roles passed in; new tests with six outputs |
| 2 | **Display registry.** `desktop/display-registry.js` (no Electron): match saved identities to connected displays: label + size, then position, then size alone; never by display number; ties → ask (Identify) | new module + `windows.js` | unit: renumbering, an identical pair (the development PC has three identical DELL P2719H), a display replaced by another model, a display moved, a dock that comes back with different ids |
| 3 | **`displays.json`** read/write (atomic, as `settings.js` writes `remote.json`), validated; migration from `db.settings.screens` | `desktop/displays-store.js` | unit: migration, a damaged file falls back to Auto and is reported, never throws |
| 4 | **Outputs as data** (`db.outputs`, migration, the four predefined) and `screenState` driven by the output (`kind`, `source`, `layers`, `themeId`) instead of the variant string; `main`/`alt`/`stream`/`obs` become four outputs of the same function | `app/js/core/data.js`, `app/js/output/receivers.js` | the existing e2e screen tests pass unchanged; unit: `screenState` table tests for each predefined output give the same result as today's variants |
| 5 | **Screen windows from the main process.** `BrowserWindow` per output (loading `index.html?view=out&id=…`), own renderer process for outputs with video layers; the console asks over IPC instead of `window.open`; the live state reaches them over the existing BroadcastChannel | `desktop/windows.js`, `screens.js`, `preload.js` | e2e: a frozen output is reloaded after 15 s and the console never stops; the console's memory and listener counts don't change when outputs open and close (the stress test's measures) |
| 6 | **Display Manager window**: list of displays (name, resolution, connected or not, Identify), outputs (add, rename, kind, theme, layout, aspect, custom size), assign by drag or menu, groups | new `app/js/output/display-manager.js` | e2e: add an output, assign it, group two, unassign; the Displays dialog still works |
| 7 | **Layouts for output kinds**: the foldback designer generalised (`kind: 'output'`), shipped layouts: Main, Confidence, Livestream, Nursery/overflow, Lobby (playlist on a loop) | `foldback-layout.js` → `output-layout.js` | e2e: each layout renders its regions; the existing foldback custom layout opens unchanged |
| 8 | **Disconnect behaviour**: an assigned display missing → the output keeps rendering hidden, the console shows "Main projector disconnected"; back within 2 s on reconnect with the live slide drawn before it is shown | `windows.js` | e2e (simulated displays, below); manual hardware checklist |
| 9 | **Load estimate and limits**: outputs × pixels × video layers against a budget measured by the stress test on a weak and a strong PC; a warning before assigning; Diagnostics per output (name, fps, dropped frames, memory, process) | `desktop/display-plan.js` (estimate), `diagnostics.js` | unit: the estimate; stress test with 6 outputs |
| 10 | **Docs, Help, release checklist** | `docs/`, `help.js` | |

Items 1–4 are the next release's core. 5–10 may be split over two releases. Each item is one commit with its tests.

## 5. Concerns and how they are handled

- **Identical monitors** (confirmed on the development PC). Electron gives no serial or connector on Windows. Rule:
  label + size + position; if two candidates remain, the output goes to neither and the console asks the operator to
  click Identify. Never guess onto an audience display.
- **Renderer processes and memory.** Every output with its own process costs roughly 60–120 MB. The load estimate
  (item 9) must include it; outputs without video stay in a shared process.
- **Broadcasting the live state to many windows.** Today every window gets the full state on every change. With
  10+ outputs, send each output only what its layers use (a per-output projection in the console), measured with
  the stress test before and after.
- **Camera pictures.** Each output window that shows a network camera gets its own picture gate (1.35.3); each is
  bounded, so more outputs means more pictures sent, not unbounded queues. Budget them in the load estimate.
- **Privacy Lock** applies by output kind: `stream` outputs (and any output marked "livestream") show the privacy
  screen; room outputs don't. The lock's tests run for every stream-kind output.
- **Remote, OBS and Companion** keep their URLs. The OBS Browser Source becomes the `obs` output and can be given its
  own layout later.
- **Backups:** `db.outputs` and output layouts are in the library and backed up; `displays.json` is not (per
  computer). A restore on another computer keeps outputs and asks for assignments (Auto until then).
- **Custom resolutions:** an output with a fixed `size` renders at that size and is scaled to its display (letterbox),
  as the Stream window does for recordings. No change to the display's own mode (Windows' job).
- **Future NDI/SDI:** only the `sink` field. NDI stays NDI Tools' Webcam Input; no SDK or native sink is planned.

## 6. Automated tests required

| Level | What | How |
|---|---|---|
| unit | placement with N outputs, groups, Auto order; identity matching (renumbered, identical, replaced, moved, missing); `displays.json` parse/validate/migrate; `screenState` per output kind; load estimate | `tests/unit/display-*.test.mjs`, no Electron |
| unit | migrations from 1.30/1.35/1.36 libraries, twice | existing migration test pattern |
| e2e | the four predefined outputs open exactly as today (all existing screen tests unchanged) | `tests/e2e.mjs` |
| e2e | add, assign, group, rename, delete outputs; an output with its own theme and layout; a lobby playlist output | new tests |
| e2e | simulated display changes: the display list comes from a test seam (`SANCTUARYCUE_TEST_DISPLAYS`, a JSON file read instead of `screen.getAllDisplays()` only when set), then added/removed/renumbered events emitted from the test | new seam in `windows.js` |
| e2e | a frozen output reloaded on its own; the console unaffected | blocks one output's renderer, as the stress test does |
| e2e | Privacy Lock on every stream-kind output; remotes can't turn it off | extends the existing Privacy Lock test |
| stress | 6 outputs (2 with motion backgrounds, 1 camera layout, 1 confidence, 1 lobby, 1 stream) for 4 hours: memory, listeners, frames, windows back to baseline | `tests/stress.mjs --outputs 6` (an option to add) |
| manual | the hardware checklist in DISPLAY_MANAGER_PLAN.md section 9, plus three identical monitors | release blocker for item 2 |

## 7. Out of scope for this work

Edge blending, projection mapping, video-wall bezels, colour calibration, changing the display's own resolution,
native NDI or SDI output, sending outputs to other computers.

## 8. What 1.37.0 implemented, and where it differs from this plan

| Item | Status | Where | Differs from the plan |
|---|---|---|---|
| 1 Roles as data in placement | done | `desktop/display-plan.js` `resolve`, `planTo`, `estimateLoad` | `targetFor`/`planScreen`/`ROLES` kept unchanged next to the new `resolve` (the four screens' 1.36 placement is unit tested to be identical) |
| 2 Display registry | done | `desktop/display-registry.js` (no Electron) | matching order: label + size + position, label + size, label + position, label alone; one to one; an identity matched by several displays is **ambiguous** and its candidate displays are held back from the other identities |
| 3 `displays.json` | done | `desktop/displays-store.js` | groups live here too (members are physical displays, so they belong to the computer); `autoPicks` keeps Auto sticky by display; `legacy` records the 1.36 setting last adopted |
| 4 Outputs as data | done | `app/js/output/outputs.js`, `data.js` migrate, `receivers.js` | `db.outputs` holds the four built-in outputs as `{id, builtin, name}` only: their settings stay in `db.settings.screens`, read and written where 1.36 does (no copy to keep in step). `screenState` gained a `'custom'` variant driven by the output; the four variants are unchanged (checked by an equivalence script over 80,000 states) |
| 5 Output windows from the main process | done for the church's own outputs | `desktop/windows.js` `outputWindow`, `display-manager.js` | the four built-in screens keep `window.open` and their frame names (remotes, scenes, tests and the OBS page address them). Every output of the church's own is a `BrowserWindow` in **its own process** (not only video ones: isolation was worth the ~120 MB), IPC role `'screen'` with the same narrow permissions as the screens |
| 6 Display Manager window | done | `app/js/output/display-manager.js`, `app.css` | assignment by menu, not drag (one control that works the same with a mouse, a touch screen and the keyboard) |
| 7 Layouts | done by reuse | `foldback-layout.js` | confidence outputs use the foldback layouts and designer (generalised to an output); audience outputs choose layers. No `db.layouts` kind `'output'` and no `output-layout.js` yet |
| 8 Disconnect behaviour | done | `windows.js` `place()` | default stays as 1.36 (a window on the main monitor); "hide until it comes back" is an option per output. A sensitive output (confidence, livestream, the foldbacks) is **never** placed on an ambiguous display |
| 9 Load estimate | done | `display-plan.js` `estimateLoad`, Display Manager warnings | Diagnostics shows each output's process by its name (the window title); no per-output frame counter yet |
| 10 Docs, Help, release checklist | done | `docs/`, `README.md`, `CHANGELOG.md` | |

Also as planned: remotes, control links and the OBS page are unchanged (no new parameters were needed); scenes keep
`main`/`alt`/`stream`, and an output's camera layer follows one of those three Production targets.

Not done, and why:
- **Per-output projection of the live state** (section 5, third concern): every output still gets the whole live
  state. The stress test with 6 outputs (`tests/stress.mjs --outputs 6`) measures the cost; it is left until a
  measurement says it matters.
- **Simulated displays through a `SANCTUARYCUE_TEST_DISPLAYS` file** (section 6): not added. The e2e tests replace
  Electron's `screen.getAllDisplays` inside the test's own app instance through the inspector instead, so the shipped
  app has no switch that changes what displays it believes are connected.
- **`safeMode` and `sink` fields**: not added; nothing uses them yet. Outputs carry `v: 1`, and unknown fields are
  kept, so they can be added later without a migration.
- **Hardware checks** (DISPLAY_MANAGER_PLAN.md section 9): not run for this change. Everything above is tested with
  simulated displays; see the release checklist.

## 9. 1.37.1: reliability and privacy hardening

What changed after 1.37.0, and why. Everything below is tested with **simulated** displays (unit tests, and e2e tests
that replace Electron's display list and a window's reported bounds inside the test's own app). None of it was checked
on physical monitors: see RELEASE_CHECKLIST.md §5 for the hardware checks that remain.

| Concern found in 1.37.0 | 1.37.1 | Where |
|---|---|---|
| A sensitive output on Auto took "the next free display", including one only just seen | Auto gives a sensitive output only a **trusted** display (matched, sure, confirmed by the operator); otherwise `unconfirmed` (a window on the operator's monitor, or hidden) | `display-plan.js` `resolve`; `display-registry.js` `match` (`sure`, `confirmed`), `trustedKey` |
| Identical monitors matched by position only: renumbered or swapped, the pastor's notes could follow the wrong one | A twin is sure only if both its Electron id and its position are the ones last confirmed; otherwise audience outputs follow by position and private ones wait for *It is display N* | `display-registry.js` (`lastId`, `learn` never makes a guess sure) |
| `planTo` kept a full-screen window where it was when it had no target but sat on some display | Sensitive windows: never full screen anywhere but a trusted display or the operator's monitor (`exposed`, `planAway`) | `display-plan.js`, `windows.js` `place` |
| Placement waited 0.8–1.5 s after a display change: a window Windows moved stayed visible meanwhile | `guardSensitive` hides exposed sensitive windows synchronously on every topology event, suspend/resume, Display Manager change, and on the window's own `move` / `enter-full-screen` | `windows.js` |
| Windows were moved while visible; copies closed after their page stopped (up to 0.8 s) | Sensitive windows are moved only while hidden and shown after a delayed check; every window is hidden before it closes | `windows.js` `showChecked`, `showWhenSafe`, `closeGently` |
| Deleting a group or forgetting a display sent its outputs to Auto | Sensitive outputs go to a window; audience outputs to Auto; windows re-placed at once | `display-manager.js` `fallback`, `onChanged` |
| A 1.36 display number for a Foldback was trusted as it was | Used only when that display's identity is trusted | `resolve` |
| Every window got the whole live state; "notes removed" happened only when drawing | Public payload without notes, stage messages or speaker notes; the private part routed by the main process to confidence windows only (§5's "per-output projection", for the private fields) | `outputs.js` `outPublicLive`, `outPrivatePayload`; `private-state.js`; `windows.js` `routePrivate` |
| The OBS page's payload carried the live slide's PowerPoint speaker notes | Built from the public payload | `live.js` `pushObs` |
| A custom stream output's privacy screen was always 16:9; an "own" output's item aspect and theme beat the output's own | Documented precedence (USER-GUIDE "Output settings: which wins"), applied in `screenState` | `receivers.js` |
| The Output's video controls paused and sought an own output's video, or an output theme's own video | Applied only while the screen shows the same video as the Output | `receivers.js` `runOutput`, `sameVideo` |
| *Words* off still showed words inside a camera layout's slide box | Emptied too | `receivers.js` |
| The load estimate counted one window per output (no group copies, no Stream or Production window, no cameras) | Counts every physical window by its real pixels and process, camera layers, Stream and Production windows; per-output figures in the Display Manager | `display-plan.js` `estimateLoad`, `windows.js` `windowInfo` |

Still not done: a per-output frame counter in Diagnostics (it still lists each window's process by name); projecting
the rest of the live state per output (only the private fields are split; the public state is the same for every
screen). Electron on Windows reports no monitor serial number or connector, so identical monitors whose cables are
swapped while Windows keeps both ids and positions cannot be detected by any software check (RELEASE_CHECKLIST §5).

## 10. 1.37.2: display authorization, whole-window checks, delayed recovery

| Finding | What changed | Where | Tested |
|---|---|---|---|
| A private Auto output whose display was unplugged could take another *confirmed* display, a public one included | Each display has a use (operator / audience / confidence / livestream); a private output goes only on a trusted display set for its kind, and on Auto keeps its display, never moving to another by itself | `display-plan.js` `resolve`; `displays-store.js` `use`, `migrateAuth`; `display-manager.js` `setUse`, `display-use` | unit `display-auth`; e2e "displays 1.37.2…" |
| Exposure was judged by the window's centre: a window half over a projector was "on the operator's monitor" | The whole rectangle is compared with every display (8-pixel tolerance for Windows' invisible border); also on `resize` and `leave-full-screen` | `display-plan.js` `exposed`, `planAway`; `windows.js` | unit `display-auth`; e2e (simulated moves) |
| A pending delayed show could show a window that had been set to stay hidden, or was closing | Generation counter per private window; `mayShow` re-checks at the moment of showing; `held` windows | `windows.js` | e2e "displays 1.37.2…" (fails without the fix) |
| Nested slides (Alternate output's own item, own-item outputs) carried PowerPoint speaker notes to public windows | Explicit public slide fields, then a deep scrub of private fields | `outputs.js` `outPublicLive`, `outPublicSlide`, `outScrub` | unit `outputs` |
| The Choir Monitor preset let stage messages through, unlike its description | Preset fixed; saved Choir Monitors corrected once (`pv: 2`) | `outputs.js` | unit `outputs` |

All of it was tested with simulated displays only; section 5 of the release checklist lists the checks on real hardware.

## 11. 1.37.3: the operator's display, group copy recovery, the scrub's depth limit

| Finding | What changed | Where | Tested |
|---|---|---|---|
| Windows' primary display was always safe for private windows: with the operator's monitor unplugged and the projector made primary, a private window fell back onto the projector | Only a connected, sure, confirmed display set for the operator is safe; with none, private windows with nowhere to go are hidden; the operator's monitor is set once when SanctuaryCue can be sure | `display-plan.js` `safeIds`, `operatorDisplay`, `planAway`; `display-manager.js` `operatorIds`; `displays-store.js` `migrateOperator`; `windows.js` | unit `display-operator`; e2e "displays 1.37.3…" (shows the window on the projector with the 1.37.2 rule) |
| A group copy hidden by a guard stayed hidden when its display came back unchanged | Hidden copies are shown again through the checked, generation-bound path | `windows.js` `copiesFor` | e2e "displays 1.37.3…" (fails without the fix) |
| `outScrub` passed content deeper than its limit unfiltered | Dropped past `OUT_MAX_DEPTH`, loops dropped | `outputs.js` | unit `outputs` |

All with simulated displays; the checks on real monitors are in the release checklist, §5.

## 12. 1.38.0: screen layouts on outputs

The Layout Designer (`docs/LAYOUT_DESIGNER_IMPLEMENTATION.md`) adds one setting to every output and nothing to the
display side.

| Area | What changed | Where | Tested |
|---|---|---|---|
| Which layout an output shows | `layoutId` on the church's own outputs (checked by `outClean` with `OUT_LAYOUT_RE`) and on `db.settings.screens[role]` for the four built-in screens ('' = the standard rendering, as before). Libraries from 1.37 load unchanged; 1.37 ignores the field | `outputs.js`, `data.js` `migrate()` | unit `layouts-model`, e2e "library migrations" (unchanged) |
| The output editor | **Layout**: Standard, an applied layout, or *New from a template*; Edit…, New…, Duplicate, Preview draft, Revert to standard; notes for a pending draft, a different shape (*Make a copy in this output's shape*) and private elements on a public output | `display-manager.js` `dmLayoutBlock` / `dmLayoutWire` | e2e "layout designer: layouts on outputs…" |
| The preview | Draws the output's published layout (or its draft with *Preview draft*) over the background only, from the public live state; never private content | `dmPreview`, `dmPreviewLayout` | e2e (draft previewed, the screen unchanged) |
| Opening the designer from the Display Manager | The Display Manager's dialog is closed while designing (dialogs from the designer go above it; its keys work) and opened again on the same output after | `designer.js` `openLayoutDesigner` / `ldClose` | e2e "layout designer: opens…" |
| Load estimate | A layout's videos, current-slide elements and cameras count like the output's own (`slOutputNeeds` in `syncScreens`) | `screens.js` | |
| Display placement, authorization, group copies, Foldback startup | **Unchanged.** No code in `desktop/` changed. A confidence output with a layout is placed, hidden, shown and sent `private-state` exactly as before | | e2e "layout designer: …a Foldback with a Pastor layout…", and every "displays 1.37…" test |

**Precedence** (for users: USER-GUIDE, *Which wins*): Black / Output off, and Privacy Lock on livestream outputs, win
over every element; the output's layer switches still apply inside its layout; the layout's canvas is scaled to fit
the output's shape (its resolution or aspect, decided as in 1.37.1), keeping its own shape; an element's styling wins
over the theme, and empty styling follows the output's theme; an output showing its own item feeds that item to its
layout.
