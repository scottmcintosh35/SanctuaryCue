# SanctuaryCue architecture

SanctuaryCue is an Electron app for Windows. The pages (`app/`) are plain HTML, CSS and scripts with no build step; they run sandboxed and context-isolated and reach the computer only through the bridge in `preload.js` (`window.sanctuaryHost`). The desktop shell (Node: `main.js` and `desktop/`) owns windows, files, the remote server, FFmpeg and everything else outside the pages.

`docs/BASELINE_1.34.md` records the shell as it was before 1.35 split and hardened it.

## Desktop shell

`main.js` is only the application lifecycle: the single-instance lock, permission handlers (camera and microphone for SanctuaryCue's own pages only; screen capture only for a recording window capturing itself), start-up logging, the menu, stopping every child program on quit, and registering each module.

| Module | What it does | Electron? |
|---|---|---|
| `context.js` | Shared state: the main, Stream and Output windows, closing flags. The register of SanctuaryCue's own windows and their roles (`main`, `output`, `alt`, `foldback`, `foldback2`, `stream`, `prod`, and `screen` for the church's own outputs, 1.37), and the sender checks built on it | – |
| `app-page.js` | Is a URL SanctuaryCue's own `app/index.html`? Node's `fileURLToPath` and Windows or POSIX path rules (1.35.2) | no |
| `ipc-schema.js` | The argument types of every IPC channel (1.35.2) | no |
| `ipc.js` | `handle(channel, from, fn, deny)` / `on(channel, from, fn)`. `from` is `'main'` (only the operator console), `'app'` (any registered SanctuaryCue window), a list of roles, or a function of the event (also limited to registered windows). Arguments over the channel's size limit (`MAX_BYTES`: 256 KB unless the channel carries files or recordings), or not matching the channel's schema (`ipc-schema.js`), are refused. Refused calls get `deny` and are logged once a minute per channel; errors are logged. | yes |
| `payload.js` | Checks a call's arguments without copying them: UTF-8 bytes, at most 200,000 values and 32 levels, no cycles, only plain data (objects, arrays, Maps, Sets, dates, binary) | no |
| `http-util.js` | The remote server's shared pieces: responses, Host and Origin checks, the credential header, reading request bodies | no |
| `log.js` | The diagnostic log: rate-limited, rotated at 2 MB, never song words or secrets | yes |
| `settings.js` | `remote.json`: remote server, OBS overlay, control links, FFmpeg location. The PIN and keys are stored encrypted with Windows' data protection; the file is written to a temporary file and renamed | yes |
| `windows.js` | Main window, screens on their displays, Stream and Production windows, raising dialogs, identifying displays, the close handshake (last backup before closing); screens put back after display changes and waking up, a stuck screen reloaded | yes |
| `windows.js` → `openRehearsal` | 1.43: the rehearsal window, with its own small bridge (`preload-rehearsal.js`), role `rehearsal` and process | yes |
| `display-plan.js` | Which display each screen belongs on, and what to do with an open screen when displays change (1.35.2); 1.37: `resolve` (every output, with groups, sticky Auto and ambiguous displays), `planTo`, `estimateLoad` | no |
| `display-registry.js` | 1.37: recognising physical displays again (label, size, position), names, identical displays, operator confirmation | no |
| `displays-store.js` | 1.37: `displays.json` (this computer's displays, assignments, groups): validated, written atomically, a damaged file kept aside; adopting 1.36's screen settings | no |
| `display-manager.js` | 1.37: the Display Manager's main-process side: matches displays, resolves where each output goes, its IPC (all `'main'` only), warnings; 1.37.1: operator confirmation (`vouch`), fallbacks for deleted groups and forgotten displays, per-window load | yes |
| `private-state.js` | 1.37.1: what each output may be sent of the private live state (sermon notes, stage messages, speaker notes): only the Foldbacks and confidence outputs, by their own switches | no |
| `remote-server.js` | The HTTP server (below) | yes |
| `auth.js` | Credentials, `remote.json` migration, wrong-credential tracking | no |
| `control-api.js` | Remote command schema and checks | no |
| `obs-server.js` | The OBS Browser Source page and its event stream | – |
| `netcams.js` | Network cameras through FFmpeg (below) | yes |
| `frame-gate.js` | Per-window picture flow for network cameras: numbered pictures, matched answers, suspension (1.35.2) | no |
| `mjpeg.js` | Splitting FFmpeg's MJPEG output into pictures | no |
| `procs.js` | Every child program: one ending each, all stopped on quit | no |
| `ffmpeg.js` | Finding the church's FFmpeg | yes |
| `secrets.js` | Camera passwords (Windows data protection), redaction for logs | yes |
| `recording.js`, `mp4-finish.js` | Recording the Stream window and/or the Output (below) | yes |
| `files.js` | Opening schedules, Save dialogs, run sheet, built-in Bible, stock backgrounds, EasyWorship | yes |
| `backups.js` | Automatic backups into folders the user picked: the IPC side | yes |
| `backup-store.js` | The backup folder: verified writes, checksums, manifests, one operation at a time (1.35.2; see BACKUP_RECOVERY.md) | no |
| `updates.js` | electron-updater (installed copy only; the portable copy just reports) | yes |
| `update-install.js` | Restart and install (1.36): SanctuaryCue closes the usual way first (last backup, recordings finished), and the installer starts at `will-quit` | no |
| `diagnostics.js` | The Diagnostics window's measurements (see DIAGNOSTICS.md; 1.36: event-loop delay and resources in use) and the log commands | yes |
| `media-tools.js` | Installed fonts, audio conversion, PowerPoint import | yes |
| `web-windows.js` | SongSelect and YouTube in their own sessions, no bridge, permissions denied | yes |

**Who may call the bridge (1.35.1, 1.35.2).** A call is accepted only from a window SanctuaryCue registered when it opened it (with its role), only from that window's main frame (never an embedded or detached frame), and only while it shows SanctuaryCue's own `app/index.html`, recognised by `app-page.js` (drive letters and case on Windows, `%`-encoding, UNC paths; encoded separators and NUL refused). Any `file://` page is not enough. The registration holds the window's `webContents` itself, not only its id, and ends when the window is destroyed. Its arguments must then pass `payload.js` and the channel's schema; refusals are logged with which window sent them. The end-to-end suite ends by checking that no call the app made during the whole run was refused.

Modules marked "no" have no Electron dependency and are covered by `node --test` unit tests in `tests/unit/`.

## Display Manager (1.37)

Two kinds of output:

- **The four built-in screens** (Output, Alternate output, Foldback, Foldback 2) are opened as before: `window.open`
  from the console under their frame names, sharing the console's renderer process, settings in
  `db.settings.screens`. Remotes, control links, scenes, recordings and the OBS page address them as before.
- **The church's own outputs** (`db.outputs`, made from ten presets in the Display Manager) are `BrowserWindow`s the
  main process creates (`windows.js` `outputWindow`), each loading `index.html?view=out&id=<id>` **in its own renderer
  process**, registered with the role `screen` (only the IPC channels every SanctuaryCue window may use). They get the
  live state and media over the `BroadcastChannel` the screens already use. A stuck output is reloaded after 15 s
  without touching the console (`hookScreen`); its camera pictures go through its own picture gate.

What each output shows is in the library (`app/js/output/outputs.js` validates it: `outClean`, `outNormalize`, at most
64, ids `^[a-z0-9]{2,24}$`, sizes 160–7680). `screenState(L, 'custom', oc)` in `receivers.js` draws it with the same
stage renderer as the screens: audience outputs take the Alternate output's path (own theme, aspect, layers, an item of
their own on a loop), livestream outputs the Stream window's path (so **Privacy Lock covers them**), confidence outputs
the foldback renderer (with sermon notes and stage messages each switchable). Notes and stage messages are removed from
every audience and livestream output's state.

Where each output goes belongs to the computer: `displays.json` in the app data folder (never backed up or exported)
holds the display identities and names, the assignments (`auto`, `window`, `none`, `{identity}`, `{group}`), the
groups and the sticky Auto picks. `display-registry.js` matches identities to the displays connected now (one to one;
label + size + position first, then looser rules); when identical displays can't be told apart, the identity is
**ambiguous** and no confidence, livestream or foldback output is placed on any of its candidates until the operator
confirms which is which (Identify, then *It is display N*). An assigned display that is missing shows the output as a
window on the main monitor (as 1.36), or hides it if the output asks to. The first time 1.37 runs, the four screens'
1.36 display settings are adopted (`adoptScreens`), and changes from the Displays dialog are adopted again; the
Display Manager writes the 1.36 value back to `db.settings.screens`, so a library opened in 1.36 keeps its screens.

### Fail-closed private outputs (1.37.1)

**Sensitive outputs** are the two Foldbacks and every output of kind *confidence* or *stream*
(`display-manager.js` `sensitive`). They are placed by stricter rules:

- **Trust** (`display-registry.js` `match` → `sure`, `twin`, `confirmed`; `trustedKey`). An identity is *sure* unless it
  is a **twin** (another saved or connected display has the same label and resolution) whose current Electron id or
  position differs from the ones it had when SanctuaryCue was last sure of it (`lastId`, `pos`). Renumbered, swapped or
  rearranged identical monitors are therefore matched (by position, for audience outputs, as 1.37.0) but not sure;
  `learn` does not update `lastId`/`pos` of an unsure twin, so a guess never becomes sure by itself. An identity is
  *confirmed* when the operator vouched for it: chose it for an output (`display-assign`, also from the Displays
  dialog), put it in a group, or confirmed it (`display-confirm`, after Identify). A 1.37.0 `displays.json` is migrated
  once (`displays-store.js` `migrateTrust`, `trust: 1`): identities already assigned, grouped or Auto-picked are confirmed.
- **Placement** (`display-plan.js` `resolve`). A sensitive output is put on a display only if that display's identity
  is connected, sure and confirmed; otherwise its state is `unconfirmed` (or `ambiguous` / `missing`). This applies to
  chosen displays, 1.36 display numbers, group members (untrusted ones are left out) and Auto (the sticky pick if
  trusted, else the next free trusted display). A deleted group resolves to `missing` ("its group no longer exists"),
  and the Display Manager re-assigns its outputs (`fallback`: sensitive → `window`, audience → `auto`); so does
  forgetting a display.
- **Windows** (`windows.js`). `guardSensitive` runs synchronously on `display-added`, `display-removed`,
  `display-metrics-changed` (bounds or scale), `suspend`, `resume`, every Display Manager change and every
  `outputs-config` that changes an output's kind: any visible sensitive window that is full screen anywhere but on a
  display it is trusted on (or the operator's monitor) is **hidden at once** (`display-plan.js` `exposed`, by the
  window's centre, so a pixel's difference never makes it flicker). Each sensitive window also checks itself on `move`
  and `enter-full-screen`, so a window Windows relocates is hidden in the same event. The full placement still runs
  after the displays settle (`placeSoon`); a sensitive window is moved only while hidden and shown again only after a
  check 250 ms later (`showChecked`, three tries; it stays hidden and logs if it cannot be placed safely). Without a
  trusted display it becomes a window in the middle of the operator's monitor (`planAway`, `windowBounds`), never left
  full screen elsewhere. New windows of sensitive outputs open on the operator's monitor and are shown only if still
  safe when ready (`showWhenSafe`); `closeGently` hides a window before its page stops.

### Display authorization and whole-window checks (1.37.2)

1.37.1 made *confirmed* (the operator vouched for which display is which) the condition for private content. That is
identity, not permission: a private output on Auto whose display was unplugged could take another confirmed display,
including a public one. 1.37.2 separates them.

- **Use** (`displays-store.js`, identity field `use`, file flag `auth: 1`): `operator`, `audience`, `confidence`,
  `stream`, or none. Set by the operator (Display Manager → *May show*, IPC `display-use`), and by choosing a display or
  a group for an output (`display-assign` sets the use of the display, or of every member, to that output's kind:
  `display-manager.js` `setUse`, logged). A 1.37.1 file is migrated once, after the console has sent the outputs (their
  kinds are known only then: `setOutputs` → `migrateAuth`): a display chosen for, grouped for, or kept by Auto for one
  kind of output gets that kind; a display used by two kinds gets none (its private outputs wait for the operator);
  displays only seen get none. Until the migration runs, `resolve` gets no use information and applies the 1.37.1 rules,
  so nothing moves while the app starts.
- **Placement** (`display-plan.js` `resolve`, with `ident.use`): a private output goes only on a trusted display whose
  use is its kind (Foldbacks: `confidence`). A trusted display with another use makes it `unauthorized` (handled like
  `unconfirmed`: a window on the operator's monitor, or hidden). On Auto it keeps its `autoPick` and is **never moved to
  another display by itself**: if that display is gone it is `missing`, whatever else is free. Only an Auto output that
  never had a display takes the first free display set for its kind. Audience outputs on Auto skip displays set for
  `operator`, `confidence` or `stream`.
- **Whole-window exposure** (`exposed`, `planAway`): the window's rectangle is compared with every display, not its
  centre. Exposed when more than `EDGE` (8) pixels of it overlap, both ways, a display it may not be on (full screen or
  not), when it is full screen and not on an allowed display, or when it is on no display. Allowed: the displays it was
  resolved to, the operator's monitor, and displays whose use is `operator` (`dm.operatorIds`). `planAway` keeps a
  window only when it is wholly on those. `windows.js` checks on `move`, `resize`, `enter-full-screen` and
  `leave-full-screen`; a private window with a custom size larger than the operator's monitor opens scaled to fit it.
- **Delayed callbacks** (`windows.js`): every decision about a private window (a guard hiding it, a placement, a move)
  bumps its generation (`gen`). `showChecked` and its retries carry the generation they were made for and do nothing
  once it changed; before showing, `mayShow` checks again, at that moment, that the output is open, not switched off,
  not held, not set to stay hidden while its display is missing, and not exposed. Windows hidden on purpose (closing, or
  *hide while its display is missing*) are `held`. 1.37.1 could show a window set to stay hidden, if the setting changed
  while a show was pending (e2e "displays 1.37.2…" fails without this).

### The operator's display (1.37.3)

Until 1.37.2, `safeIds` counted the display Windows calls primary as the operator's monitor, always. When the
operator's monitor is unplugged, Windows makes another display primary, often the projector; a private output with no
display of its own then fell back to a window on the projector (e2e "displays 1.37.3…" shows it with the old rule).

- `display-plan.js` `safeIds` holds only the ids in `opts.operator`; `operatorDisplay` / `operatorBounds` choose the
  display for a private window with nowhere else to go (the primary if it is one of them, else the first), or none;
  `planAway` returns `{action: 'hide'}` when there is none, and `exposed` then finds a visible private window exposed
  wherever it is.
- `display-manager.js` `operatorIds`: connected identities whose use is `operator` and that are sure and confirmed
  (`display-registry.js` `trustedKey`): an identical monitor that was renumbered or moved does not count until it is
  confirmed again. Setting a display's use to `operator` vouches for it, as choosing it for an output does.
- `displays-store.js` `migrateOperator` (`op: 1`), run once after the uses (`auth: 1`): if no display is set for the
  operator, the primary display is set for it, and confirmed, only when the console is on it (`setConsoleDisplay`,
  from `windows.js`), SanctuaryCue is sure of it, it has no use, and no output, group or Auto choice uses it. Otherwise
  none is set; the Display Manager and the Sunday check say so, and private outputs with no display of their own stay
  hidden until the operator sets one.
- `windows.js` `placeScreens`: a private output with no display goes to `operatorBounds`, or is hidden ("kept hidden (no
  display is set for the operator)"); `outputWindow` opens a new private window there, or where Windows puts it and does
  not show it (`mayShow`).

### Group copies after a guard (1.37.3)

`copiesFor` showed a copy window again only when it had to be moved. A private copy hidden by `guardSensitive` (a
resolution change, sleep) whose display came back where it was stayed hidden. Now any copy that is not visible and not
`held` is shown again through `showChecked` (generation, `mayShow`, whole-window check), so a copy closing, a copy
whose display is no longer set for it, or one that would be exposed, is not.

### Live state: public and private parts (1.37.1)

The console's `livePayload()` is unchanged, and stays the console's (its preview, the Display Manager preview, the
phone remote). What leaves the console is split (`outputs.js` `outPublicLive`, `outPrivatePayload`; `live.js`
`sendLive`, `pushPrivate`):

- **Public** (`BroadcastChannel 'sanctuary-live'` and `postMessage` to the windows the console opened, which every
  screen, the Stream and Production windows and the church's own outputs receive; and the OBS page): the live state
  with `notes: null`, `stageMsg: ''` and no `notes` on the live or next slide (PowerPoint speaker notes). Before 1.37.1
  the OBS page's payload carried the slide's speaker notes; it is now built from the public payload.
- **Private** (IPC `private-state`, from the console only, then `windows.js` `routePrivate`): one entry per confidence
  output (`fb1`, `fb2`, and each enabled confidence output of the church's own), following its switches. The main
  process checks each entry again (`private-state.js` `entryFor`: only the Foldbacks and confidence outputs, notes only
  if the output's *Sermon notes* is on, stage messages unless switched off) and sends it with
  `webContents.send('private-state')` only to that output's windows (its copies included); a window that (re)loads is
  sent its entry again. `receivers.js` keeps the private part from the moment the page starts (`PRIV`) and merges it
  into the live state in `runStageDisplay`; speaker notes are used only for the slide they belong to (`pk`).
- **1.37.2: explicit public shape.** `outPublicLive` no longer deletes known fields from a copy. Every slide it sends
  (live, next, the Alternate output's own item `altOwn.slide`, each own-item output's `outs[id].own.slide`) is built
  field by field from `OUT_SLIDE_KEYS`, the fields screens draw; then `outScrub` removes, at any depth, any field named
  in `OUT_PRIVATE_KEYS` whose value is text or an object (a true/false switch of that name is a setting and is kept).
  1.37.1 sent the Alternate output's own item and own-item outputs the whole slide, PowerPoint speaker notes included.
- **1.37.3: nothing past the depth limit.** `outScrub` returned content deeper than its limit unfiltered. Now anything
  deeper than `OUT_MAX_DEPTH` (16), and any object inside itself, is dropped (counted in `outScrub.dropped`); the live
  state is well within it, so nothing is dropped in normal use (e2e "displays 1.37.3…" checks a margin of 4 levels and
  that nothing is dropped).
- Privacy Lock, remotes, control links, scenes, OBS, Stream Deck and Companion are unchanged: none of them read notes
  or stage messages (the phone remote shows the notes' page number, as before).

## Screen layouts (1.38)

A screen layout is a design an output draws instead of its standard rendering. The plan, data model, file format and
privacy boundaries are in [LAYOUT_DESIGNER_IMPLEMENTATION.md](LAYOUT_DESIGNER_IMPLEMENTATION.md); in short:

- **Code** (`app/js/layouts/`, classic scripts like the rest of the page; names start `sl` / `SL_` for the model and
  `ld` / `LD` for the designer, because `lay*` belongs to the camera layouts in `app/js/video/layouts.js`):
  `model.js` (schema 1, limits, `slClean` / `slCleanBody` / `slMigrate`, drafts and versions, `slPublic`,
  `slPayload`, the `.sclayout` file), `templates.js` (16 built-in templates), `bindings.js` (what each element shows,
  from the live state: `slBind`), `geometry.js` (snap, guides, align, distribute, resize, z-order, groups),
  `history.js` (undo), `render.js` (`createLayoutView`: the one DOM renderer for output windows, the designer canvas
  and the Display Manager preview), `library.js` (the library, assigning, Apply to Live, files), `designer*.js` (the
  designer window, canvas and panels). `model.js`, `bindings.js`, `geometry.js` and `history.js` have no DOM and are
  unit tested in `node:vm`.
- **Data:** `db.screenLayouts` (cleaned by `migrate()` in every window, checked by `validate.js` in backups);
  `db.outputs[i].layoutId` and `db.settings.screens[role].layoutId` say which output shows which ('' = standard).
- **To the screens:** `livePayload()` adds `lays = {byOut: {outputId: key}, defs: {key: public copy}}`, made by
  `slPayload` from **published** versions only (never a draft, never a layout not yet applied), one public copy per
  layout and kind of output (`slPublic`: cleaned again, hidden elements and elements not for that kind removed,
  sermon notes and stage messages removed for anything but a confidence monitor; cached by id, kind, version and
  modification time). It then goes through `outPublicLive` / `outScrub` with the rest of the live state.
- **Output windows:** `runOutput` (audience and livestream outputs: Output, Alternate output, the church's own) draws
  the standard stage underneath (only its background: `slUnderLayout`) and the layout view above. Black and Output
  off hide the layout (`slCovered`: on every audience output, one showing its own item included; 1.38.1); Privacy Lock on a livestream output destroys the layout view (its cameras and videos are
  released) and draws the privacy screen as before. `runStageDisplay` (Foldbacks and confidence outputs) makes its
  layout view with `allowPrivate: true`; its private elements read only what the main process sent that window
  through `private-state` (`routePrivate` / `mayShow`, unchanged). The Stream window and the OBS page have no layouts.
- **Resources (1.38.2):** a layout view (and a stage, `createStage().destroy()`) releases its timer, ResizeObserver,
  videos (unloaded: `src` removed, `load()`), frame callbacks and watchdogs in `destroy()`; a view whose page part was
  removed without it destroys itself the next time its timer, observer, draw loop or `render` runs. The Display
  Manager releases its preview in one place (`dmPreviewRelease`, `dmStop`). `slViewStats()` counts what the views in a
  window hold; the stress test records it for the outputs.
- **Rendering cost:** each element keeps a look key and a data key and is redrawn only when one changes; text is fitted
  only when its words or box change; one video element per media file is decoded per window, others mirror it
  through a canvas; one timer per view, only while a clock, countdown or `{plan}` / `{date}` text needs it; one
  ResizeObserver; `destroy()` releases them, and camera pictures let go of their feed. The main process's load
  estimate counts a layout's videos and cameras (`slOutputNeeds`).

## Planning and rehearsal (1.43)
- `planning/model.js` (pure, loaded before `core/data.js`): `service.plan` (status, team, notes, tasks), `item.plan / at /
  who / tech`, `service.archived`, `db.people`, `db.recur`; everything read from a file or an older library goes through
  `planCleanService`, `peopleClean` and `recurClean`. `planTimes` is the one place that works out when an item starts.
- `planning/window.js` is the plan window and `recurAhead()`, which makes the regular services (at start-up and every half
  hour). `recurDate` and `skip` keep it from making one twice, or one that was deleted.
- `rehearsal/guard.js` is the **first script of every page** and does nothing unless `?view=rehearse`. There it replaces
  what a page can reach out with, for the whole console: `localStorage` writes go to memory (the OBS password and the
  crash-recovery record are hidden), IndexedDB opens read-only, `BroadcastChannel` works for `sanctuary-rehearsal` only,
  `window.open` and `WebSocket` are refused. The main process enforces the rest by role: log, fonts, displays, network
  cameras. So a new feature of the console is isolated in a rehearsal without knowing about it.
- `rehearsal/window.js`: the bar, clock, report and simulated OBS (`rhObsReq` answers instead of `obsReq`), and the
  console's side, which checks the measured times and asks before using them.
- `features/readiness.js`: files that open, OBS, cameras, disk and memory, for ✓ Check and ☀ Sunday check.

## Volunteers and accessibility (1.45)
- `volunteer/model.js` (pure, before `core/data.js`): `settings.vol` = `view`, `perms`, `quick`, `call`; `volClean` checks
  it. No `settings.vol` in a library that used volunteer mode before means Classic with every set-up button, as it was.
- `volMay(key)` is the one question "may this be done now?" (always yes outside volunteer mode). Hiding is only the look:
  every window that sets something up starts with `if (volNo('setup')) return`, and keys and drops ask as well.
- `volunteer/workspace.js` **moves** the console's own preview, next slide and time bar into the simple screen and back;
  it never makes a second one, so there is one renderer and one state.
- `volunteer/training.js` runs in the rehearsal window (`training=1`), so `rehearsal/guard.js` isolates it. The coach only
  looks at the live state; an exercise is done when the state says so.
- `control/topbar.js` (1.47): the four tabs of the top bar. `HM` lists the buttons; their ids and handlers (`screens.js`) are
  the ones from before. The lists are popovers under their tab (CSS anchor). `hmKey` listens first on the window, so Esc with
  a list open never clears the screens; a tab never keeps the focus after the mouse, so Space stays the next slide.
  `hmPlace` puts the buttons in the bar itself for volunteer mode and rehearsals.
- `control/access.js`: `A11Y` is in `localStorage` (`sanctuary-a11y`), per computer, never in the library. A
  `MutationObserver` gives names to controls and makes things with a click handler reachable (`data-ak`, one Tab stop in
  each list). `a11yKey` acts only while the focus ring shows, so Space after a click is still the next slide.
- **Text size** is CSS `zoom` on the console's page. Mouse positions are then in screen pixels but `clientWidth` and styles
  are not: divide by `uiz()`, or use ratios of `getBoundingClientRect`. Heights in `vh` need `/ var(--uiz)`.
- `tests/a11y-audit.mjs` finds controls without a name, things only a mouse reaches, and contrast below 4.5:1.

## Designed presentations (1.39)

- **Files** (`app/js/presentations/`): `model.js` (the deck: canvas, defaults, masters with placeholders, slides,
  11 element types, structured rich text; `pdClean` checks everything on load, import, restore and paste; pure, unit
  tested), `store.js` (storage, drafts, publish, versions, recovery, backups), `render.js` (`createDeckView`, loaded in
  every window), `designer*.js`, `richtext.js`, `templates.js`, `library.js` and `files.js` (exchange file, pictures, PDF).
- **Storage:** decks are not in the `sanctuary-db` library JSON (it stays small): they are in their own IndexedDB
  database `sanctuary-decks`, keyed `<id>` (published), `<id>:draft`, `<id>:v:<rev>` (the last 10) and `<id>:gone`
  (removed, kept 30 days). The library keeps a small entry (`kind: 'visual'`, title, rev, slide count, tags, folder,
  favourite, last used, template). Publishing writes the version and the published deck and deletes the draft in one
  transaction, and only then updates the entry: a failed publish leaves the screens and the draft as they were.
- **One write at a time (1.39.2):** every deck write goes through `pdQueue`, in the order asked. The designer never changes
  `PD.deck` in place, so the object is the revision: what is being published (`publishing`), what is stored (`stored`).
  Publishing takes the object it was asked for; if `PD.deck` is another one when it has finished, that is still a draft.
- **The library and its decks stay together (1.39.2):** `db.deckGen` names the set of decks a library goes with, `~gen` in
  `sanctuary-decks` the set stored. Replacing the library (`pdReplaceLibrary`: a restore, an import) writes the new
  decks, the records they replace (`~set:<before>`) and `~gen` in one transaction, then the library; a failure, an undo
  and a start after an interruption swap the sets back (`pdSwitchGen`, `pdReconcile`). The sets go at the next start,
  when nothing can be undone. Undo never takes back a publish: entries are set from what is published (`pdSyncEntries`).
- **Media (1.39.2, in `library/uses.js` since 1.46):** `mediaUses` finds what needs a file: published decks, drafts, versions, removed ones (30 days), masters,
  templates, brand, themes, layouts and the rest. Pictures of a removed PowerPoint are noted (`mediaTrash`) and deleted
  at the next start if nothing needs them. Imports (`planImportMedia`) check every file's CRC and compare contents
  before writing: the same id with other contents gets a new id, changed everywhere in the import (`mediaRemap`).
- **Live:** `slidesFor` gives each visible slide `{id, text, notes, adv, tr, vis}`. The public payload whitelists `id`
  and `vis` and never carries notes (`outPrivatePayload` sends notes to the Foldbacks and enabled confidence outputs
  only); the stream and OBS states drop `vis`, so they show words only. The stage draws `vis.background` in its
  background layer (an identical background is left alone, so its video carries on) and the elements in the text
  layer with the slide's transition. Republishing while live follows the slide by its id; a deleted live slide stays
  (`live.pdStale`) until the operator moves on.
- **Animations, tables, charts (1.44):** `pdClean` writes `schema: 2` only for a deck that uses something 1.43 can't draw
  (`pdNeeds2`), so other decks still open in older versions. `pdAnimPlan` turns `anim` (`in`, `out`, `order`) into
  delays; `createDeckView().play()` runs them with the Web Animations API and `halt()` ends them. The stage plays *in*
  after the slide's transition, only when the slide's id changes; it holds the next *designed* slide while the old one
  goes *out* (three seconds at most), and any other state cancels the hold at once. `draw.js` makes tables, charts
  (SVG) and shapes with DOM calls: nothing typed is ever parsed as HTML. `designer-tools.js` has the designer's side.
  My elements are `db.pdParts`, cleaned in `migrate()`, counted by `mediaUses`.
- **Views are let go:** every `createDeckView` is in `PD_VIEWS`; the designer, the slide strip, cards and template
  thumbnails destroy theirs (the strip and the designer's thumbnails draw only what is in sight), and a view whose
  host leaves the page destroys itself. Tests and the stress run check the count.
- **Export:** pictures and PDF are drawn by `createDeckView` in the console, copied as plain HTML with media as files,
  and loaded by the main process (`pd-render`) from a temporary folder in a hidden window with JavaScript off and every
  request outside that folder refused; then `capturePage` (PNG/JPEG) or `printToPDF`.

## Remote server

One HTTP server, off until something is switched on, port 18080 by default.

| Client | Paths | Credential | Can do |
|---|---|---|---|
| Phone remote | `GET /` (page, no credential), `GET /state`, `POST /cmd` | PIN (`x-pin` header) | Only the commands its page offers (slides, clear/black/logo, alerts, timer, notes, items) |
| OBS Browser Source | `GET /obs`, `GET /obs/events` | OBS key (`?key=`; OBS can't send headers) | Read the live slides |
| Control links | `POST /api/<command>` (and `GET` while *Also accept GET* is on), `GET /api/state` | Control-link key: `Authorization: Bearer`, `x-key`, or `?key=` | Every command; cameras/production, stream privacy and recording only with permission |

A key in a header is preferred: a wrong one is refused even if the address also carries a right one. `GET` commands are on for installs updated from before 1.35.1 and off for new ones (405 with `Allow: POST`).

- PIN: 6 digits from `crypto.randomInt` (installs from before 1.35 keep their 4-digit PIN). Keys: 144 bits from `crypto.randomBytes`. Compared in constant time.
- Compatibility: an install from before 1.35 keeps accepting `?pin=` on `/obs` and `/api` (setting "Old addresses with the PIN still work") until the operator turns it off; its control links keep all permissions. New installs: no old addresses; control links may change production but not privacy or recording.
- Migration (1.35.1): the server remembers the last use of an old PIN address per client type (time, address, count; not saved). The Phone remote window and the Sunday check warn while old addresses or a 4-digit PIN are in use; the assistant shows the new OBS address and what to change in Companion, and finishing turns old addresses off and makes a new 6-digit PIN (`remote-retire-pin`). Details and the remaining risks of plain HTTP: [REMOTE_SECURITY.md](REMOTE_SECURITY.md).
- Network: every network, this computer only (`127.0.0.1`), or one interface's address. If that address isn't on the computer, the server stays off.
- Every request: try/catch (500, logged without credentials); method checks (405); a `Host` that isn't an IP address, `localhost` or a plain computer name is refused (403: stops DNS rebinding); no CORS headers, `OPTIONS` refused; any request with a credential is refused (403) if the browser says it comes from another site (`Sec-Fetch-Site`), its `Origin` is `null`, or its `Origin` isn't this address; commands and parameters checked against `control-api.js` (404 / 400 / 403); 423 for turning off a locked stream privacy.
- Request bodies (`readBody`): `application/json` only (an empty body may have no type), a `Content-Length` that is a number and at most 4 KB, the bytes counted as they arrive (413 and the connection closed when over), UTF-8 checked strictly (400), flat JSON objects only (400). A body that is cut off or a connection that drops is logged quietly; an error while handling a complete body gives 500 and is logged.
- Limits: 50 connections, 10 OBS overlays, 10 s for headers, 15 s per request, 30 s idle; 8 wrong credentials lock an address out for 60 s, tracking at most 500 addresses.

## Network cameras

A window showing a network camera subscribes (`netcam-sub`). The first subscriber starts FFmpeg (the church's own copy) reading the camera and writing MJPEG to a pipe; whole pictures go to the subscribed windows (only the newest of each piece; unfinished data capped at 8 MB). Five seconds after the last window stops showing it, FFmpeg is stopped. Each window has exactly one `destroyed` listener.

**Backpressure (1.35.2: `frame-gate.js`):** pictures to each window are numbered, and the window answers each number (`netcam-ack id seq`). An answer frees only its own picture; answers for pictures never sent, already answered, or from before the window subscribed again are counted (`badAcks`) and free nothing. At most two pictures are unanswered; pictures that arrive meanwhile replace each other (only the newest waits), so a slow or busy window never builds up a queue of old pictures. A picture unanswered for 2 s counts as late and makes room for the newest; when both are unanswered for 10 s the window is **suspended** for that camera: nothing more is sent except a probe every 15 s (at most three), and the first answer resumes it. Before 1.35.2 any answer freed the window and each timeout sent another picture, so a frozen window's pictures were unbounded. A window that is closed, crashes or reloads is released at once (its subscriptions end and nothing waits for it). **Subscribing again (1.35.3)** starts a new round for the window, but pictures still on their way from earlier rounds keep counting: all rounds together never have more than 2 + 3 unanswered, however often a window subscribes (before 1.35.3 each subscription forgot them, so a stalled page that kept subscribing could be sent a picture per subscription). Answers for an earlier round are *stale*: they free only their own slots and don't resume or time the new round; an answer in the new round clears what is left of earlier ones. Hiding a camera keeps the window's gate while pictures are on their way to it. Numbers are never reused. Diagnostics shows per camera: pictures received, sent, skipped, waiting, the bytes waiting and pieces dropped while splitting, the windows' answer time (smoothed and slowest), late and invalid answers, suspensions, probes, the FFmpeg process state and reconnect attempts (totals kept after a window lets go); the window shows the pictures it skipped and any it couldn't read. `tests/e2e.mjs` "network cameras over time" checks this over a long run (`SANCTUARYCUE_SOAK_SECS`).

FFmpeg's ending is handled once, however it ends: could not start (a plain message), refused credentials, no stream at that address, connection dropped (reconnecting), unreadable format. A camera that stops sending while connected is restarted after 8 s; one that never sends is retried after 20 s. Reconnection backs off to 10 s. Everything stops on quit.

## Recording

The main window starts a recording (`rec-start`); the Stream window and/or the Output capture themselves (`MediaRecorder`, MP4 with H.264 and AAC; MKV where Windows can't encode AAC) and send pieces (`rec-chunk`, accepted only from that window) that the shell writes to `Videos\SanctuaryCue Recordings`. Stopping asks each window to finish; the file is closed after its last piece, and `mp4-finish.js` gives it one index, so it is an ordinary MP4 (1.46.2; see [LIVE_VIDEO_ARCHITECTURE](LIVE_VIDEO_ARCHITECTURE.md)). An MKV is copied to MP4 if FFmpeg is there.

- Needs 2 GB free to start; checks every 10 s and stops cleanly below 500 MB.
- Write errors in plain words (disk full, no permission); the window's recorder is stopped and the file closed.
- Closing the app while recording: the windows finish first (up to 8 s), then the app closes. No MP4 copy is started while closing; one already running is stopped and its partial MP4 removed (the MKV stays).
- A recording window that crashes or reloads: its file is closed at once with what was recorded, and the operator is told. No pieces for 20 s while recording: marked as stalled (⚠ next to the recording clock, and in the log).
- The Stream window is opened from the console page and shares its renderer process, so a crash of one ends both; the console reloads and its screens close. The recording up to then is kept.

## Stream privacy

Privacy replaces the livestream (the Stream window, therefore its recordings, and the OBS page) with a privacy screen and can mute the stream's sound; the room's screens, and an Output recording, carry on. While an Output recording runs with privacy on, the Live cameras box shows "⚠ Room recording continues: privacy does not cover it", the Production window's recording clock says so, and turning privacy on says it in a message (1.35.2). Crash recovery restores privacy only if the console itself did not close cleanly; closing a screen or the Stream window doesn't count as a clean close (fixed in 1.35.2). **Privacy Lock** keeps it on: only the main window can unlock it; remotes, control links (HTTP 423), scenes and the Production window cannot turn it off. Locked privacy always mutes the stream's sound. The lock survives a console reload or crash (within 6 hours).

## Library data

The library lives in the page's `localStorage` (`sanctuary-db`), media in IndexedDB. `migrate()` (`app/js/core/data.js`) brings any older library up to the current format (`dbv`); `tests/fixtures/libraries/` holds libraries in earlier versions' shapes, and the end-to-end tests check each one loads, keeps everything and migrates the same twice. A stored library that can't be read is kept under `sanctuary-db-damaged-<time>` before the app starts with a fresh one, and the operator is told how to restore.

### Media library (1.46)
- `library/model.js` (pure, before `core/data.js`): folders, tags, search (`mlQuery`, `mlMatch`), order, the bin's days,
  duplicate groups, media files' lists, `songsPlan`, `libraryRepair`. New in the library: `folder`, `cat`, `fav`, `used`,
  `added`, `licence` on an entry; `mediaFolders`, `mediaCols`, `mediaBin`; `settings.binDays`. All optional: a library
  without them is unchanged, and an older version ignores them (it would show binned files as missing).
- `uses.js`: **`mediaUseIndex()` is the one answer to "what needs this file?"**. A new place that holds a media id must be
  read there. If it throws, nothing may be deleted.
- `info.js`: size, length, kind, checksum and a small picture of each file, in an IndexedDB of its own
  (`sanctuary-media-info`). It can be thrown away: it is made again. One file is read at a time, only for cards in sight;
  at most 120 small pictures have an address at once. `idb.put` forgets what was known of a file.
- **Pictures in lists:** use `mediaPic(id)` (320 pixels wide, also for a video). `opMediaURL(id)` is the file itself, for
  previews and screens. Both keep a bounded number of addresses (`urlTrim`, `core/basics.js`), never dropping one an
  element still shows. No `<video>` in a list: each one is a decoder.
- `media-manage.js`: the bin. `mediaDelete` moves the entry to `mediaBin` and leaves the file; `mediaPurge` removes the file
  and every link to it; `mediaBinSweep` purges what is over its days **and** not in the index.
- `media-pack.js`: `.sancuemedia` files (ZIP with `media.json`, each file's CRC checked before anything is written) and
  the packs, drawn on a canvas.

Backups, schedule files (`.sancue`) and dropped library files are checked by `app/js/core/validate.js` before use (shape, sizes, no prototype keys, kinds of schedule item this version knows). Imports read whole are limited (`IMPORT_MAX`: text 5 MB, JSON and XML 100 MB), as is what a zip entry may unpack to; a zip whose directory claims more than the file holds is refused. Backups: see [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md) (verified writes, checksums, manifests, one operation at a time, verification before restore).

**Parts stored on their own (1.46).** In a library over 1 MB, what changes all through a service (`settings.mix`, `settings.sg`, `songUse`, `ccliLog`: the `ASIDE` table in `core/data.js`) is stored in `sanctuary-db-aside` with `savePart()`, because writing the whole library keeps Electron's I/O thread busy for up to half a second. That key carries the mark (length and hash) of the library it belongs to: at the start it is read over that library only, and the next `storeLibrary()` takes it in and removes it.

**Only what changed (1.46.1).** In a library over 1 MB a change no longer stores all of it. `core/library-parts.js` takes a
picture of the library as text per record (`lpSnap`; what didn't change is shared with the picture before, also in the undo
steps), finds the records that changed (`lpDelta`) and puts them back (`lpApply`). The changes stand beside the
library as a chain of pieces of about 48,000 characters: `sanctuary-db-aside` is the current one, `sanctuary-db-aside-1`, `-2` … are
closed. Each is `{v: 2, of: <mark of the stored library>, n: <pieces before it>, delta}`, written whole or not at all, and a save writes
only the current one, so a save late in a long day costs no more than an early one. The library is put together again
(`saveWhole`) when nothing is on the screens or recorded, when the changes pass 1.5 M characters (up to 6 M while something is
on, so that it doesn't happen during a service), and when the app closes. The mark covers every character. Only the console reads the library; the other windows live on
messages. An older version ignores a newer aside, which is why closing always stores the whole library.

**Windows that aren't drawn (1.46).** `requestAnimationFrame`, `ResizeObserver` and `IntersectionObserver` don't call back while a window is minimized or the screen is asleep. Whatever lets go of memory must not wait for them: use `whenDrawn()` (`core/basics.js`), which also has a timer.

**Storage errors (1.35.2).** Every library write goes through `storeLibrary()`: if the page storage is full, the previous library stays stored, the operator is told once, Diagnostics and the Sunday check say so, and it is retried every 30 s and on every change. IndexedDB transactions settle on abort as well as on error (a full disk used to leave an import or backup waiting for ever), and a closed connection is reopened.

`libraryIntegrity()` (same file) finds what doesn't add up without blocking anything: ids used twice, schedule items, songs, presentations, scenes and settings that point at songs, presentations, media, audio, themes, cameras or layouts that aren't there, and unknown kinds of item. It is logged at start-up, shown in Diagnostics (*Library*) and listed before a restore.

Damaged data can't silently replace good backups:
- While the stored library couldn't be read, automatic backups don't run (a manual one asks first).
- If a library with less than half the songs and schedules of the day's backup is written over it, the earlier file is kept beside it as `library-<day>-kept-<time>.json` (with its checksum) and offered for restoring.
- Before a restore, the backup folder is checked for every media, audio and Bible file the backup needs (`backup-missing`); missing ones are named before anything changes. If the safety copy of the current library can't be written, the restore asks before going on.

## OBS connections and media (1.46.1)

- `obs-clients.js`: at most 10 connections. Each holds one connection buffer; beyond that **only the newest state** waits.
  A connection that takes nothing for 15 s, or a page that doesn't answer a sign of life (`/obs/alive`) for 45 s, is
  closed. A state that hides something (Privacy, black) never waits behind an older one: the slow connection is cut, and
  the next one begins with the hidden picture. The page (`output/receivers.js`) connects again after 1 to 10 s.
- `obs-media.js`: `LIMITS` has them all: 4 GB for the cache and for one file, 1 GB of the disk left free, 3 files coming
  at once, 24 waiting requests, 32 open downloads, a time for each step. What is live is never thrown out; when it doesn't
  fit, the request is refused, the console says why and the words go on. Privacy closes every open download at once.
  Folders left by a crash are removed at the next start.

## Releases

The Release workflow (pushing a `v*` tag) lints, tests, builds, writes a CycloneDX SBOM (`scripts/sbom.mjs`: the shipped npm packages and the Electron runtime) and `SHA256SUMS.txt`, checks them with `scripts/verify-release.mjs` (latest.yml's version, path, SHA-512 and size; every checksum; the SBOM), attests build provenance (`gh attestation verify`), and creates a **draft**. Actions are pinned to commit hashes. Code-signing steps are present but do nothing unless the repository is configured for them ([CODE_SIGNING.md](CODE_SIGNING.md)). [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) is the list to go through before publishing, including the hardware tests.

## Tests

`npm run test:security` runs the security unit tests (`auth`, `http-util`, `payload`, `ipc-path`, `control-api`) and the remote, IPC, Privacy Lock and OBS end-to-end tests; `npm run test:release` the release-file checks.

`npm test` runs, in order: the unit tests (`npm run test:unit`: `scripts/test-unit.mjs` passes each `tests/unit/*.test.mjs` to `node --test` by path, because a directory argument isn't read the same way by every Node version), the QR code check, and the end-to-end suite (`tests/e2e.mjs`), which starts the real app with a throwaway profile, its own ports, a simulated camera and microphone, and drives the pages over DevTools and the main process over the inspector.

`npm run test:stress` (1.36, `tests/stress.mjs`, not part of `npm test`) runs a long, busy service the same way, with simulated network cameras, remote clients, network loss and low disk, samples CPU, memory, event-loop delay, timers, each window's JavaScript memory, DOM nodes and event listeners, camera pictures and remote response times, closes everything and counts what is left, and writes a report with PASS or CHECK for each measure (`--minutes`, `--cameras`, `--clients`, `--out`; 1.37: `--outputs N` opens N of the church's own outputs, blocks one now and then and measures the console's answer time). `--livestream` (1.46) adds a sound mix with processing, livestream graphics and work in the media library; `npm run test:endurance` is eight hours with six outputs.

Since 1.46.1 `--full` adds everything of 1.41–1.46 (`tests/stress-full.mjs`): five simulated OBS pages (two that keep up,
one slow, one that freezes, one that comes and goes), an 80 MB video, malformed requests, Privacy Lock and livestream black
with a check that nothing gets out under them, crashed outputs, backups, changes in the big library, the Alternate output
and the foldback; and it compares the first with the last hour. `npm run test:endurance` runs it for eight hours.
`npm run test:library` measures the pauses in libraries of 1,000 to 20,000 songs. `tests/memory-probe.cjs` measures the
main process's memory for one activity at a time.

`npm run guides` (1.46, `scripts/guides-pdf.js`) prints the guides in `docs/*.md` to `docs/pdf` with the Electron that is installed.
