# Release readiness checklist

Go through this list before a release is published. The Release workflow builds a **draft** when a version tag is pushed. Nobody gets the new version (downloads, automatic updates, the website's buttons) until the draft is published by hand.

Mark each line, or write down why it was skipped. A skipped hardware check goes in the release notes as "not tested on hardware this release".

## 1. Source

- [ ] `package.json` and `package-lock.json` have the new version (`npm install --package-lock-only --ignore-scripts` after editing).
- [ ] The branch is merged into `main`, and main's checks are green: Build check, CodeQL, Dependencies.
- [ ] `npm audit --omit=dev` shows no advisories in what ships. Build-tool advisories are written down with the reason they don't reach users.
- [ ] Open Dependabot pull requests are merged or have a reason to wait (Electron major versions are tested by hand first).
- [ ] No new action in `.github/workflows` is referenced by tag: each one is pinned to a full commit hash, with the version in a comment.

## 2. Automated tests (on a Windows PC)

- [ ] `npm run lint`: no problems.
- [ ] `npm test`: the unit tests, the QR tests and the end-to-end suite all pass. (`npm run test:security` and `npm run test:release` run subsets on their own.)
- [ ] Camera soak: `$env:SANCTUARYCUE_SOAK_SECS = 3600; node tests/e2e.mjs "network cameras over time"`. It passes, and the logged frames waiting, dropped and memory stay flat.
- [ ] Production stress test (1.36): `npm run test:stress -- --minutes 240` (four hours; `--minutes 30` for a quicker
  run, `--cameras` and `--clients` to change the load). Every line says PASS. The report is written to
  `stress-results/` (`stress-report-<time>.md` and the samples as JSON); keep it with the release notes. It drives the
  real app with **simulated** cameras, remotes, network loss and low disk: it measures memory, CPU, timers, event
  listeners, camera pictures, remote response times and what is left over after closing, not real hardware.
- [ ] Outputs stress (1.37): `npm run test:stress -- --minutes 60 --outputs 6`. The outputs' lines (stayed open, memory
  and elements steady, the console answers while an output is busy) say PASS.
- [ ] Sound and livestream load (1.46): `--minutes 60 --outputs 6 --livestream`.
- [ ] Endurance (1.46.1): `npm run test:endurance`, eight hours with everything (`--full`), on the final code and on a
  computer that does nothing else. Compare the first with the last hour in the report.
- [ ] Large libraries (1.46.1): `npm run test:library`: publishing and layouts take as long with 20,000 songs as with 1,000.
- [ ] `npm run guides`: the PDFs in `docs/pdf` are made again when a guide or a screenshot changed.

What the automated tests cover, so it isn't repeated by hand (and what they can't):

| Scenario | Automated (test) | Still needs a person or hardware |
|---|---|---|
| Displays renumbered, identical displays, a display unplugged and rearranged, groups (1.37) | unit `display-registry`, `display-outputs`, `displays-store`; e2e "displays 1.37…" (**simulated** displays) | real identical monitors, a dock, a DisplayLink display (§5) |
| Outputs of the church's own: presets, themes, layers, sizes, own items, the Display Manager window, a 1.36 library (1.37) | unit `outputs`; e2e "outputs 1.37…", "Display Manager window…", "library migrations" | |
| A frozen output reloaded on its own, the console unaffected, Privacy Lock back first (1.37) | e2e "outputs 1.37: a frozen output…"; stress `--outputs` | |
| Private outputs fail closed (1.37.1): a sensitive output losing its display, a sensitive Auto output meeting unconfirmed or ambiguous displays, a full-screen window losing its trusted display, identical monitors renumbered or swapping places, groups changed or deleted, a 1.37.0 `displays.json` migrated | unit `display-failclosed`; e2e "displays 1.37.1…" (**simulated** displays, and a window's reported bounds replaced to stand for Windows putting it full screen) | real monitors, a real unplug, a dock, swapped cables (§5 "Private outputs") |
| Public outputs never sent sermon notes, stage messages or speaker notes; confidence monitors still get theirs; the OBS page (1.37.1) | unit `outputs` (payload, every screen variant), `display-failclosed` (main-process routing); e2e "live state 1.37.1…" (records everything each window receives) | |
| Each output's own theme, aspect ratio, size, layers and video controls (1.37.1) | unit `outputs` (precedence table, all 64 layer and camera combinations, camera layout words, video follow); e2e "outputs 1.37.1: each output keeps…" | how it looks on a real projector |
| Load estimate counts group copies, the Stream and Production windows, cameras and processes (1.37.1) | unit `display-failclosed`; e2e group test (`load.windows`) | the estimate against a real weak and strong PC |
| Display authorization (1.37.2): a private Auto output losing its display while a confirmed public display is free; confirmed is not authorized; uses set once from how displays were used | unit `display-auth` (resolve, migrateAuth); e2e "displays 1.37.2…" and the updated "displays 1.37.1…" | real displays (§5, *Private outputs 1.37.2*) |
| Whole-window checks (1.37.2): a private window on a public display, spanning the operator's monitor and a public display, a full-screen window larger than its display; Windows' invisible border | unit `display-auth` (exposed, planAway); e2e "displays 1.37.2…" (simulated `move` events) | real dragging, resizing and DPI scaling on real displays (§5) |
| Delayed recovery (1.37.2): a pending show after the output was set to stay hidden, or while it closes | e2e "displays 1.37.2…" (fails without the fix) | sleep / wake and cable pulls on real displays (§5) |
| Public payloads (1.37.2): nested presentation content (the Alternate output's own item, own-item outputs, camera layouts, production state); Choir Monitor defaults | unit `outputs` (nested payload, Choir Monitor) | |
| Network camera back-pressure (1.37.2): never more than 2 + 3 pictures unanswered, measured as the gate's own peak | unit `frame-gate` (the e2e race reproduced; 50 randomized runs); e2e "network cameras: a window that stops answering…" | real cameras over a congested network |
| Recordings are MP4 (1.46.2): in pieces while they are written, ordinary when they end or after a crash; in step after the sound was away; damaged or finished files left alone | unit `mp4-finish`; e2e "recording 1.46.2…" (a simulated microphone) | a long recording with a real sound desk (§5) |
| The livestream keeps going (1.46.3): a Program camera that stops with nothing to take its place; cameras and windows after a crash; a slow camera and the Preview camera opened ahead; a scene’s lower third; OBS that stops, reconnects or goes away; FFmpeg 4’s RTSP option | e2e "1.46.3: …" (**simulated** cameras and OBS), unit `ffmpeg-options` | real cameras unplugged, the church’s OBS, an RTSP camera with FFmpeg 4 and a later one (§5) |
| Tabs at the top (1.47): every button in its list, Esc closes only the list, the keyboard, the red number, larger text, small windows, volunteer mode without tabs | e2e "1.47: the tabs of the top bar…", "the console fits common Windows sizes…", "accessibility 1.45: the whole console by keyboard…" | |
| The library’s left box (1.48): dragged wider and narrower in every tab, its limits, remembered, a small window, larger text, double-click | e2e "1.48: the left box of the library…" | |
| Recording MP4 copy of an MKV on a nearly full disk (1.37.2): not started without room for it | stress test (low-disk stop, counted apart from camera FFmpeg) | a really full disk (§5 *Low disk*) |
| The operator's display (1.37.3): Windows makes a projector primary; no display set for the operator; an identical operator monitor that moved; the operator's monitor set once | unit `display-operator`; e2e "displays 1.37.3…" (fails with the 1.37.2 rule) | real displays (§5, *Private outputs 1.37.3*) |
| Group copies recover after a guard, never when closing or no longer allowed (1.37.3) | e2e "displays 1.37.3…" (fails without the fix) | sleep / wake and resolution changes on real displays (§5) |
| Public payloads past the depth limit, and loops, dropped (1.37.3) | unit `outputs`; e2e "displays 1.37.3…" (the live state's depth, nothing dropped) | |
| Foldback and Foldback 2 open hidden, go only to a display set for the operator, are shown and sent private content only where they may be seen (1.37.4) | e2e "displays 1.37.4…" (fails with 1.37.3: both shown on the projector; fails without the private-content check) | real displays (§5, *Foldback 1.37.4*) |
| Screen layouts (1.38): schema, limits, migration of a Foldback's boxes, every element type cleaned, z-order, groups, undo / redo, snapping, guides, align, distribute, resize, rotation, bindings, auto-fit, aspect, the 16 templates, export / import, malformed and hostile files | unit `layouts-model`, `layouts-editing` | |
| The console (1.39.1): at 1280 × 720, 1366 × 768 (also at 125% scaling) and 1920 × 1080 nothing scrolls sideways; every header button is in view and named, its words dropping to an icon only as needed | e2e "the console fits common Windows sizes…" | real 125% / 150% Windows scaling on a laptop (§5) |
| The Layout Designer (1.38): opened from the header, the Display Manager and Themes; 1280 × 720, 1366 × 768, 125% scaling; mouse, keys (not in text fields; live keys still work), layers, reload | e2e "layout designer: opens…", "…make a layout…" | real 125% / 150% Windows scaling on a laptop; a touch screen (§5) |
| Layouts on outputs (1.38): drafts during a service stay off the screens until Apply; several layouts at once; Display Manager preview and revert | e2e "layout designer: layouts on outputs…"; stress `--outputs` (layouts on every other output, applied again every ten cycles) | |
| Layout rendering (1.38.1): pictures and videos in the designer and Display Manager previews, missing files, quick changes; fit, looping, QR, ticker, accent, notes size and theme updated in place; a shared video surviving its decoder's removal or hiding; Black / Output off over every audience layout (own item included); Words, alerts, logo and timer switches inside layouts | unit `layouts-editing`, `outputs`; e2e "layouts 1.38.1: …" (each fails on 1.38.0) | a projector with Black during a lobby loop (§5) |
| Layout resources (1.38.2): frame callbacks cancelled and at most one per copy; paused videos not redrawn; videos unloaded on deletion, hiding, replacement, orphaning and destroy; background races (A-B-A, missing, fit while loading); the Display Manager's preview released on every path; the livestream timer opt-in | unit `layouts-editing`, `outputs`; e2e "layouts 1.38.2: …"; stress `--outputs` (layout views, callbacks, timers) | |
| Designed presentations (1.39): the deck model, limits, element types as own keys only, placeholders, duplicate / move / delete, conversions | unit `presentations-model` | |
| Decks apart from the library; drafts never on the screens; atomic publish, 10 versions; republish while live follows the slide; deleted live slide kept; backups and restore | e2e "presentations 1.39: decks are kept apart…", "…the slide strip…" | |
| Designed slides on the screens: every element type, background kept (video carries on), own transitions, words only on the stream and OBS; timing, stop / loop / first; notes only on confidence screens | e2e "presentations 1.39: a visual slide is drawn…", "…times its slides…" | a real projector and confidence monitor (§5) |
| The designer: templates, editing, rich text read back as structure (never HTML), placeholders, slides, notes, draft, publish; 500 slides (open, move, edit); views let go | e2e "presentations 1.39: the designer…" | 1280 × 720 and 125 % scaling on a real PC |
| Exchange file, PNG / JPEG / PDF from a scripts-off window, schedule files with decks, own templates, used media named before removal | e2e "presentations 1.39: a designed presentation saves…", "…used as a template…" | opening the exported PDF and pictures in other programs |
| Presentation backups (1.39.2): slides that can't be read, missing or damaged records, PowerPoint pictures; failed, partial and interrupted restores; undo and redo across a restore; Export and Import | unit `presentations-model`, `backup-store`; e2e "presentations 1.39.2: a backup that could not read…", "…PowerPoint slide pictures…", "…a restore brings back…", "…stopped half way…", "…undo and redo…", "…Export has…" | a restore on a second computer; the power cut during one |
| Publishing (1.39.2): edits meanwhile, double clicks, overlapping, failed and cancelled publishes, autosaves, closing, discarding, renaming; closing the app with the designer open | e2e "presentations 1.39.2: publishing takes exactly…", "…closing, discarding…", "closing the app…" | |
| Media (1.39.2): the same number with other contents in .sancuepres and .sancue files, damaged and failed imports, themes and YouTube in schedule files; what needs a file before it is removed | e2e "presentations 1.39.2: an imported file…", "…schedule files keep…", "…removing a picture…" | a schedule saved on one computer and opened on another |
| Full service on the Stream window (1.40): the same picture as the Output for a song, picture, video, designed slide, alert, lower third, timer, logo and Black; silent; Output OFF black; Privacy first; a camera still wins; remembered | unit `outputs`; e2e "Full service: chosen in Stream Overlay…" | OBS capturing it; PowerPoint and YouTube items; a projector beside it |
| Livestream graphics (1.41): own lower thirds, reference, branding, tickers and alerts left out; stream black and standby screens leave the room alone; Privacy above them all; presets; timed lower thirds; a crash keeps the stream's state | unit `stream-graphics`; e2e "livestream graphics 1.41…" | how it looks on the real platform |
| OBS (1.41): found, connected, password asked for, Browser Source added, scenes by kind of item, Preview and Take, lost and hung OBS found again; the full-service page gives only files that are live, none under Privacy | unit `obs-media`; e2e "OBS 1.41…", "full-service OBS page 1.41…" (**simulated** OBS server) | a real OBS, on this and another computer (§5) |
| Sound mixer (1.42): gain, channels, balance, equalizer, compressor, gate, limiter, delay, room, headphones; presets; meters and warnings; lost and returned devices | unit `audio`; e2e "sound mixer 1.42…" (measured, **simulated** microphone) | X32, SSL 2, capture devices, cameras' microphones (§5) |
| Planning (1.43): times, team, notes, to-dos, templates, regular services, archive, calendar, printing, files | unit `planning`; e2e "service planning 1.43…" | the printed page on the church's printer |
| Rehearsal (1.43): nothing reaches the screens, the stored library, OBS or the stream; OBS for real only when switched on | unit `planning`; e2e "rehearsal 1.43…" | a real rehearsal beside a running stream (§5) |
| Presentation Designer (1.44): elements coming in and going out, never holding up black, Clear or Privacy; tables, charts, crop, looks, groups, keys, templates, overflow | unit `presentations-model`; e2e "designer 1.44…" | smooth movement on the church's computer |
| Volunteers (1.45): the simple screen at every size, what is not allowed can't be done with a key, a click or a file; practice; set-up guides; printed guide | unit `volunteer`; e2e "volunteer 1.45…", "practice 1.45…", "guides 1.45…" | a touch screen; a volunteer who hasn't seen it before |
| Accessibility (1.45): keyboard only, names, contrast 4.5:1, larger text, reduced motion | e2e "accessibility 1.45…" | a screen reader (Narrator or NVDA), Windows contrast themes |
| Media (1.46): folders, collections, tags, search, bin, check, double files, collections as a file; versions and the bin in backups; library check | unit `media-library`, `library-load`; e2e "media 1.46…", "library 1.46…", "backups 1.46…" | a church's own library, copied first |
| Names with HTML in them are text in every window and on printed pages (1.46) | e2e "security 1.46…" | |
| 500 slides, 1500 pictures, no video players in lists, bounded caches (1.46) | e2e "performance 1.46…", "media 1.46: 1500 pictures…"; stress `--livestream` | the church's computer |
| Private elements (1.38): sermon notes and stage messages only on a confidence monitor that may show them, even from a malformed layout; Privacy Lock covers a livestream layout; a Foldback with a layout stays hidden without the operator's display | unit `layouts-model` (public copies); e2e "layout designer: sermon notes…", "…a Foldback with a Pastor layout…" | real displays (§5) |
| An output with a layout through a display change and a crashed page; layouts in backups, restored; layout files | e2e "layout designer: an output showing a layout…", "…in backups and restored…" | |
| A camera window that is slow, frozen or answers twice | e2e "a window that stops answering…", unit `frame-gate` | a real camera on a slow PC |
| Camera freeze and reconnect, FFmpeg that can't start | e2e "network cameras recover…" | pulling a real camera's cable |
| Subscriptions released, FFmpeg stopped, no listener build-up | e2e "network cameras over time…" | |
| A window subscribing again and again while stalled; a second camera window closed | unit `frame-gate`, e2e "a window that stops answering…" (1.35.3) | |
| Several cameras at once | stress test (simulated MJPEG cameras, 1.36) | real cameras (§5) |
| A four-hour service: songs, Scripture, motion background, cameras, recording, scenes, windows closed and opened, remotes, a camera unplugged, a stalled window, offline, low disk | stress test `npm run test:stress -- --minutes 240` (1.36, simulated) | a real rehearsal on the church's computer (§5) |
| A picture changed in the library under the same id; older backups that list it; files sent outside a backup; links and junctions in the backup folder | unit `backup-store`, e2e "backups 1.36…" | |
| Restart to install an update while recording | unit `update-install` (1.36: closes the usual way first) | installing a real update over an installed copy (§4) |
| Interrupted backup, damaged or missing checksum, damaged media, concurrent backups, full drive, old backup formats | unit `backup-store`, e2e "backup transactions…", "backups are checked…" | a USB stick pulled out mid-backup |
| Corrupted backup restore | e2e "backups are checked…", "backup transactions…" | |
| Same-size damage in the backup folder and its repair; overlapping and abandoned backups; manifest paths outside the folder; the full check | unit `backup-store`, e2e "backups 1.35.3…" | a real failing USB stick; Check the whole backup on a large folder (time it) |
| Remote credentials: encryption failing, settings that can't be saved, camera passwords | e2e "credential storage 1.35.3…", "remote credentials when Windows cannot encrypt…" | a real Windows account where encryption isn't available |
| Library migration from older versions; a stored library that can't be read | e2e "library migrations…", "a stored library that cannot be read…" | an upgrade over a real installed copy (§4) |
| Storage full while saving; media storage errors; oversized imports | e2e "library storage…" | |
| Restart during Privacy Lock; screens closing; a locked stream with nothing changing for hours | e2e "Privacy Lock…", "closing a screen…" | |
| Unauthorised remote attempts, other sites, wrong keys, lock-outs | e2e "remote server…", unit `auth`, `http-util`, `control-api` | a real phone and Companion (§5) |
| Remote credentials not encrypted; strict security | e2e "remote credentials when Windows cannot encrypt…" | a Windows account where encryption really is unavailable |
| Recording interruption (window crash, reload, stall) | e2e "recording recovery…" | a real hour-long recording (§5) |
| Display placement after unplug, reconnect, resolution change, renumbering | unit `display-plan` | real displays (§5) |
| IPC: unauthorised windows, malformed arguments | unit `ipc-path`, `payload`; e2e "IPC: …" | |
| Release files, checksums, SBOM | `npm run test:release`, `verify-release` (§3) | |

## 3. Build and release files

- [ ] Push the tag (`git tag vX.Y.Z && git push origin vX.Y.Z`) and watch the Release workflow: `gh run watch`.
- [ ] The draft has six files: the installer, its `.blockmap`, the portable copy, `latest.yml`, `SHA256SUMS.txt` and `SanctuaryCue-X.Y.Z-sbom.cdx.json`.
- [ ] Download the draft's files into an empty folder and check them:

  ```powershell
  gh release download vX.Y.Z --dir $env:TEMP\sc-check
  node scripts/verify-release.mjs $env:TEMP\sc-check X.Y.Z
  gh attestation verify $env:TEMP\sc-check\SanctuaryCue-Setup-X.Y.Z.exe --repo scottmcintosh35/SanctuaryCue
  ```

- [ ] The SBOM names SanctuaryCue X.Y.Z, its shipped packages, and the Electron version in `package-lock.json`.

## 4. Install and upgrade (a Windows PC that isn't the build machine)

- [ ] A fresh install from the draft's installer starts, shows the sample library, and Diagnostics shows "✓" for the Library.
- [ ] The portable copy starts from a USB stick.
- [ ] Upgrade: install the previous release, add a song, a schedule, a picture, a theme and a camera, then install the new one over it. Everything is still there, and the phone remote's address and PIN are unchanged.
- [ ] Backups: back up to a folder, delete a song, restore. The song is back, and *before-restore* is listed.

## 5. Hardware and network (written down per release: what was used)

These can't be checked by the automated tests. None of them may be marked as passed unless the real device was used.

- [ ] Projector or second screen: Output, Alt and Foldback screens on real displays, display unplugged and replugged during a service.
- [ ] Phone remote from a real phone on the church Wi-Fi: open, next and previous, blank, the PIN prompt. Windows Firewall prompt answered on a fresh PC.
- [ ] Stream Deck or Bitfocus Companion: buttons sending POST with the key in a `Authorization: Bearer` header, and the old GET form while "Also accept GET" is on.
- [ ] OBS on another PC: the Browser Source overlay with the key, and the OBS connection for scene switching (if used).
- [ ] USB camera, and a Mevo Start through NDI Tools' Webcam Input, for at least an hour of the Stream window (preview, scenes, lower thirds).
- [ ] A network camera (RTSP or SRT) for at least an hour: no growing delay; reconnects after its network cable is pulled and put back.
- [ ] Recording for at least an hour to the real recording drive. The file plays in VLC with sound in sync. A recording stopped by closing SanctuaryCue is still playable.
- [ ] Disk space: a recording on a nearly full USB drive stops with a message and keeps what was recorded.

Service scenarios (each one a rehearsal on the real system, written down with what was used):

- [ ] **A four-hour service:** console, Output, Foldback, Stream window and two cameras for four hours. Diagnostics at the end: memory near where it started, no frames dropped in steady periods, cameras answering in under 100 ms.
- [ ] **Several cameras:** three or more (USB, Webcam Input, network) on Program in turn, in scenes and picture-in-picture.
- [ ] **A camera that freezes and comes back:** unplug a USB camera and a network camera's cable for a minute each; the backup camera takes over and the camera returns by itself.
- [ ] **A slow renderer:** run a 4K motion background on the Output while the Stream window records; Diagnostics shows the windows' frames a second.
- [ ] **FFmpeg missing or failing to start:** rename ffmpeg.exe while a network camera is set up; the camera says so, and works again when it is back.
- [ ] **Display Manager (1.37), on real displays:** name every display; restart the PC: the names are on the right displays. With two **identical** monitors: swap their cables (or rearrange them in Windows' display settings) and restart SanctuaryCue: it asks which is which (⚠ Identical displays), no confidence or livestream output appears on either until confirmed, and after **It is display N** each output is back on its own display. A group of two projectors shows the Output on both. An output set to *hide* while its display is unplugged stays hidden and comes back on it. Six outputs open for an hour: Diagnostics shows each by name with steady memory.
- [ ] **Private outputs (1.37.1), on real displays** (write down the monitors, cables, dock and graphics driver used):
  - [ ] A pastor monitor full screen on its confirmed display: pull its cable during a song. It disappears at once
    (not seen on the projector or any other display, not even for a moment; watch every display, or film them), then
    appears as a window on the operator's monitor. Plug it back: it returns full screen on its own display.
  - [ ] The same with the Foldback set to *Hide it until it comes back*: it never appears anywhere until its display is back.
  - [ ] Two **identical** monitors, a confidence monitor on one, an audience output on the other: (a) swap them in
    Windows' display settings (drag the arrangement); (b) swap their cables; (c) unplug and replug the dock; (d) sleep
    and wake the PC. Each time: the confidence monitor never shows on the audience monitor; either it is on its own
    display or the Display Manager asks (⚠ Identical displays were renumbered or moved) and it waits as a window. Note
    for (b) whether Windows reported anything different: if it kept both ids and positions, SanctuaryCue cannot tell
    (write that down; it is the known limit).
  - [ ] A brand-new monitor plugged in while a Livestream output is on Auto: the livestream does not move onto it.
  - [ ] A group of two stage monitors showing a choir monitor: take one out of the group, then delete the group, during
    a song. The removed monitor goes dark at once; after the delete the choir monitor is a window on the operator's monitor.
  - [ ] With an Output, an overflow output and the OBS page open, sermon notes on and a stage message shown: none of
    them shows any of it; the pastor monitor does.
- [ ] **Private outputs (1.37.2), on real displays** (write down the monitors, cables, dock, graphics driver and each
  display's Windows scaling):
  - [ ] Set *May show* on every display. A livestream output on Auto on its display; a projector (audience) and a
    stage monitor (confidence) also connected. Pull the livestream display's cable: the livestream never appears on
    the projector or the stage monitor, only as a window on the operator's monitor.
  - [ ] A Foldback on a display set for *Audience screens only*: it does not go full screen there (Display Manager:
    ⚠ not set for it); set the display for confidence monitors: it goes there.
  - [ ] A private output's window on the operator's monitor: drag it slowly onto the projector beside it. It disappears
    as soon as a strip of it is over the projector (not when half of it is), and comes back on the operator's monitor.
    The same by resizing its edge across, and with the projector at a different Windows scaling (100 % / 150 %).
  - [ ] Windows key + Shift + arrow (move to the next monitor) on a private output's window: hidden, then back.
  - [ ] A private output set to *Hide it until it comes back*: pull its display's cable, sleep and wake the PC, plug the
    display back: it never appears anywhere until its own display is back.
  - [ ] After updating a church's real 1.37.1 setup: each display's *May show* matches what it was used for.
  - [ ] A Choir Monitor made in 1.37.1: after the update it shows no stage messages.
- [ ] **Private outputs (1.37.3), on real displays** (write down the monitors, cables, dock, graphics driver and each
  display's Windows scaling):
  - [ ] After updating, the Display Manager shows the operator's own monitor as *May show: The operator* (or says that no
    display is set for the operator). The log has "is set for the operator" or why none was set.
  - [ ] A pastor monitor set to *Shown in a window* (or its display unplugged) is a window on the operator's monitor.
    Unplug the **operator's monitor** (laptop lid closed, or the cable) so Windows makes the projector the main display:
    the pastor window disappears at once and never appears on the projector (watch it, or film it). Plug the monitor
    back: the window returns on it.
  - [ ] In Windows' display settings, make the projector the main display while the operator's monitor stays connected:
    private windows stay on the operator's monitor, never move to the projector.
  - [ ] Set a second monitor of the operator's to *The operator*; unplug the main one: private windows go to the second.
    With two **identical** operator monitors, swap their cables: private windows wait (hidden) until confirmed.
  - [ ] A choir monitor on a group of two stage monitors: sleep and wake the PC, and change one stage monitor's
    resolution and back. Both stage monitors show it again afterwards (the copy too); set one of them to *Audience
    screens only*: the copy there goes dark and stays dark.
- [ ] **Foldback (1.37.4), on real displays:** with Foldback and Foldback 2 switched on and set to *In a window*, unplug the
  operator's monitor (or close the laptop lid) so the projector becomes the main display, then press **▶ Screens** (and
  each Foldback's *Open / move*). Neither Foldback appears anywhere, not even for a moment (watch the projector, or film
  it). Plug the monitor back: both appear as windows on it, with their notes and stage messages.
- [ ] **Screen layouts (1.38), on real displays:** put *Classic Worship* on the Output (projector), *Pastor Confidence*
  on a Pastor Monitor and *Livestream Lower Third* on a Livestream output; run a song, Scripture and the sermon with
  notes and a stage message. The projector never shows the notes or the message; the pastor's screen does. Edit the
  Output's layout during the song (move the words): the projector doesn't change until **✓ Apply to Live**, then
  changes at once. Lock privacy: the livestream output shows the privacy screen, with no camera. Unplug the pastor's
  monitor and plug it back: it comes back with its layout and notes.
- [ ] **Layouts, 1.38.1:** on the projector, a layout with a picture and a video shown twice (two video elements):
  delete the first video element and apply: the other keeps playing, not frozen. Give a Lobby Announcements output
  (its own item) a layout and press **B** (Black): the lobby screen goes black too. Turn the timer's *Show on output*
  off: a countdown on the live timer in an audience layout empties; the Foldback's still shows it.
- [ ] **Layouts, 1.38.2:** give a Livestream output a layout with a countdown on the live timer; tick *Show the timer
  on livestream outputs too*: the stream shows the timer; untick it: it doesn't. The Stream window and the OBS page
  show no timer either way. Open and close the Display Manager on an output with a video layout a few times during a
  service: the console stays responsive and Task Manager's memory for SanctuaryCue doesn't keep climbing.
- [ ] **Full service on the stream:** **Stream Overlay → Full service**, open the Stream window and capture it in OBS.
  Run a schedule with a song, a picture, a video, a PowerPoint and a YouTube item: OBS shows what the projector shows.
  Logo shows; Output OFF is black, never green; Privacy shows the privacy screen. Restart SanctuaryCue: still Full
  service. Listen for a video's sound arriving once, not twice.
- [ ] **Designed presentations, 1.39:** make one from a template with a picture background, a muted video background
  on two slides next to each other, and speaker notes. Put it live on the projector: the video carries on from one
  slide to the next; the notes show on the Foldback / confidence monitor and never on the projector, the Stream
  window or OBS. While it is live, change a slide in the designer: the projector doesn't change until **✓ Publish**,
  then the slide showing updates in place. Export it as a PDF and as pictures and open them; save a `.sancuepres` and
  double-click it on a second PC.
- [ ] **Layouts at other shapes (1.38):** a portrait TV (*Vertical Display*, Windows display orientation *Portrait*) and
  an ultra-wide or two side-by-side projectors (*Ultra-Wide Display*): the layout fills the screen, sharp, without
  bars; a 4K display with a 4K canvas: text and pictures sharp.
- [ ] **The designer on a laptop (1.38):** at 1366 × 768 with Windows scaling at 125% and 150%: every button, the canvas
  and the panels in reach; dragging, resizing and rotating with a touchpad, and (if it has one) the touch screen.
- [ ] **Low disk with a recording (1.46.2):** record onto a drive with little more than 2 GB free: it stops by itself when the
  drive is nearly full, and the MP4 plays to the end with its length shown.
- [ ] **A recording is an MP4 (1.46.2):** an hour or more with the real sound desk; it opens in Windows' player, on a phone and in the
  editing program used; a clap at the start and at the end is in step with the picture.
- [ ] **The library’s left box (1.48):** drag the line on its right edge in Scriptures, close SanctuaryCue and open it again: the width is the same. Double-click the line: back to normal.
- [ ] **Tabs at the top (1.47):** on the church’s computer, with a slide on the projector: open each tab, press Esc (the slide stays on the projector), choose something from each list; look at the signs on Windows.
- [ ] **The livestream keeps going (1.46.3):** with the church’s cameras and OBS: unplug the Program camera with and without a backup chosen (never green on the stream); stop and start streaming in OBS (the red bar comes and goes); end SanctuaryCue from Task Manager with a camera on the stream and start it again; an RTSP camera.
- [ ] **OBS (1.41):** with the church's OBS and scenes: *Connect OBS step by step* from start to finish; both pictures (words and graphics, full service); close OBS during a song and open it again; stream black, standby and Privacy watched **on the platform**, on a phone.
- [ ] **Sound desk (1.42)** (write down the desk or interface, its driver and firmware): an X32 over USB, an SSL 2: the channels chosen are the ones heard; 30 minutes without crackling or drift; the USB cable pulled and put back during a service; picture and sound together with a clap; headphones and room outputs on the right devices.
- [ ] **Rehearsal (1.43)** while the main window shows something else on the projector: the projector never changes.
- [ ] **A volunteer (1.45)** who hasn't used SanctuaryCue runs a service with the simple screen and the printed guide, on the touch screen if there is one.
- [ ] **Screen reader (1.45):** open a schedule, go live, next, black, with Narrator and the keyboard only.
- [ ] **An integrated-graphics computer (1.46)**, for example an OptiPlex Micro: the real service with its video backgrounds for an hour; Diagnostics at the start and at the end.
- [ ] **A display disconnected:** unplug the projector during a song; the Output becomes a window on the console monitor (not covering the console); plug it in and the Output is back full screen on it within a few seconds.
- [ ] **Resolution change / sleep:** change the projector's resolution while live; put the PC to sleep and wake it; the screens are back on their displays.
- [ ] **Audio interruption:** unplug the USB audio interface the stream sound uses, then plug it back; the mixer says so and recovers.
- [ ] **4K motion background** on the Output for 30 minutes: no growing memory, smooth loop.
- [ ] **A long recording** (two hours or more) with Privacy on for part of it: the Stream recording shows the privacy screen; an Output recording (if made) does not, and the Live cameras box says so while it runs.
- [ ] **Low disk:** a backup to a nearly full USB stick fails with "the backup drive is full" and leaves the previous backup intact.
- [ ] **Recording interrupted:** close the Stream window while recording; the recording is saved and playable.
- [ ] **Restore a damaged backup:** change a byte in a backup's media file; the restore names it and restores the rest.
- [ ] **Database upgrade:** install over the previous release with a real church library; nothing is missing.
- [ ] **Internet outage:** unplug the internet (not the local network) during a service: slides, cameras, phone remote and recording keep working; YouTube items say they can't load.
- [ ] **Restart during Privacy Lock:** lock privacy, end SanctuaryCue from Task Manager, start it again: privacy and the lock are back on.
- [ ] **Unauthorised remote attempts:** a wrong PIN eight times from a phone: that phone waits a minute; Diagnostics shows the lock-out.
- [ ] **Several remotes:** two phones and Companion at once, changing slides in turn.
- [ ] **Interrupted update:** close SanctuaryCue while an update downloads; the next start downloads it again and installs it.
- [ ] **Installer upgrade and portable copy** (§4).

## 6. Publish

- [ ] Release notes written (what changed, what to know when upgrading, hardware tested or not, and that the build is **not code-signed**: Windows may show "Windows protected your PC" → More info → Run anyway). [CHANGELOG.md](../CHANGELOG.md) updated with the release date.
- [ ] `gh release edit vX.Y.Z --notes-file notes.md --draft=false --latest`.
- [ ] Check `https://github.com/scottmcintosh35/SanctuaryCue/releases/latest/download/latest.yml` shows the new version, and the website's download buttons fetch it.
- [ ] An installed copy of the previous version finds the update (Settings → *Check now*), downloads it, and installs it with *⬆ Update to X.Y.Z* → *Restart and install*.
- [ ] winget: only when it's decided to update the winget manifest for this version.

## If something is wrong after publishing

- Make the previous release *latest* again (`gh release edit vPREVIOUS --latest`) and mark the bad one as a pre-release (`gh release edit vX.Y.Z --prerelease`). SanctuaryCue doesn't install pre-releases. Then check that the `latest.yml` address above shows the previous version, and that a copy of the previous version no longer finds an update.
- Copies that already installed the bad version stay on it: SanctuaryCue doesn't install older versions automatically. Fix it in a new patch version, which they then get as an ordinary update.
- Don't delete a published release that people may already have installed.
