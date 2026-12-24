# Professional worship and livestream expansion: implementation plan

From 1.40.0 to 1.46.0, on the branch `feat/professional-expansion`. This file is both the plan and the working record:
each requirement has a box, ticked only when the feature is in the app, reachable by an operator, and covered by a test.
Work can be picked up from here after an interruption (see "Where the work stands" at the end).

Fixed rules: free, open source, works offline; no paid service, no account. `main` is not touched; nothing is merged,
tagged or published without the owner's word. Performance thresholds are not raised to make a test pass. Nothing is
reported as tested on real hardware (projectors, X32, SSL 2, cameras, an OptiPlex, a live OBS) unless it was.

## 1. What was there at 1.40.0, and what is extended

| Area | Already there | Extended by |
|---|---|---|
| Live state | `livePayload()` → `outPublicLive()` whitelist and scrub → every window; private part by IPC to authorised confidence outputs only | New public fields only (`sg`); nothing private is added |
| Stream picture | `screenState()` for the Stream window, the OBS page and livestream outputs; Privacy Lock first; full service in the Stream window | Stream graphics applied after it, privacy still first |
| OBS | Scene switching with three rules, slide action, OBS page over SSE (words only) | Detection, wizard, status, Preview/Program, rules by item type, presets, recovery, full-service page |
| Lower thirds | One, on every screen; five looks; saved list; slide actions | A second one for the livestream only, speaker templates, timed cues |
| Sound | Stream window mixer: level, mute, delay, camera follow, peak meter, recording | Channel strip, processing, routing, monitoring, presets, watchdogs, wizard |
| Planning | Dates, calendar, templates, copy last week, planned lengths, running ahead/behind, printed run sheet | Month/week views, recurrence, people, notes, status, archive, PDF plan |
| Checks | Pre-service check, Sunday check | More subjects, one result shared by both |
| Designer | Elements, masters, transitions, drafts, versions, PowerPoint import, 20 templates | Animations, tables, charts, crop, groups, more templates |
| Volunteer mode | Hides everything but running the service; PIN | Own workspace, quick buttons, permissions, training |
| Media | Tags, search, replace a missing file, usage warning, 30-day trash | Folders, collections, bulk work, duplicates, cleanup |
| Diagnostics | Frame rates, memory, cameras, `tests/stress.mjs` | New subjects, bounded caches |

The app has no build step: classic scripts share their top-level names and load in the order of `app/index.html`.
New code goes into small new files next to what it extends. Rules that decide something (what a screen may show, how a
rule is chosen, how a deck is checked) are pure functions, so the unit tests can run them without a page.

## 2. Issue 13 (memory growth over long services)

Known: the main process grew about 32 MB an hour and the console about 37 MB an hour over eight hours with six outputs,
both outside the JavaScript heap (flat at 7–8 MB). Ruled out by `tests/memory-probe.cjs`: opening and closing windows,
HTTP requests, camera-sized messages, child processes, idling. Not yet tested on their own: sending the live state to
many windows, long MJPEG connections, recording, log writes, thumbnails and decoded images, `BroadcastChannel`.
Plan: a 60-minute baseline of 1.40.0 before changes, the same run after each heavy milestone, then runs with one part
switched off at a time. New features must not add timers, observers or caches that outlive what they serve.

## 3. Data, migration, and older versions

`db.dbv` stays 1: every addition is optional and filled in by `migrate()`, so an older version opening the library
ignores it, and a backup made by one opens in the other. Each new part has a `…Clean()` function that whitelists fields
and limits values; it runs on migration, on restore and on file import.

| Data | Where | Version |
|---|---|---|
| Stream graphics, screens, speakers, output presets | `settings.sg`, `db.sgSpeakers`, `db.sgPresets` | 1.41 |
| OBS rules by item type, presets | `settings.obs.rules.type`, `settings.obs.presets` (the password stays out of the library) | 1.41 |
| Timed lower thirds | `service.ltCues` | 1.41 |
| Channel strips, buses, mixer presets | `settings.mix.sources[]`, `settings.mix.*`, `db.mixPresets` | 1.42 |
| People, plan notes, status, recurrence, archive | `db.people`, `service.plan`, `db.recur`, `service.archived` | 1.43 |
| Animations, tables, charts, groups | deck elements (decks keep their own format check) | 1.44 |
| Volunteer workspace, training, accessibility | `settings.vol*`, `settings.a11y`; training progress on this computer only | 1.45 |
| Folders, collections, favourites, retention | `db.mediaFolders`, `db.mediaCols`, fields on media entries, `settings.binDays` | 1.46 |

## 4. Security boundaries

1. Privacy is decided before any stream graphic, in one place, for the Stream window, livestream outputs and the OBS page.
2. The OBS page gets a media file only if the picture on the livestream now uses it, with the OBS key, never by a name or
   path from the request. While privacy is on, no media is served and no words of the service are sent (the
   full-service page gets the privacy screen, without its picture).
3. Passwords (OBS, cameras) are never in the library, a backup, an export, a log or Diagnostics.
4. The OBS detection reads whether OBS's server is on, its port and whether it wants a password; never the password.
5. Rehearsal has its own live state. It cannot reach the public channel, the private channel, OBS, recording or the
   remote; the one gate is tested by listening on all of them.
6. Every new IPC channel goes through `ipc.js` with an entry in `ipc-schema.js` and a size limit.
7. Imported files are checked as a whole before anything is written, as in 1.39.2.

## 5. Order, and how each milestone is accepted

1.41 → 1.42 → 1.43 → 1.44 → 1.45 → 1.46 → performance → privacy and full suites → documents, builds → pull request.
A milestone is accepted when lint has no errors, all unit tests pass, its own end-to-end tests pass, and the whole
end-to-end suite passes; then it is committed and this file updated.

## 6. Requirements

### 1.41.0 Livestream and OBS
- [x] Guided OBS wizard · [x] detection of OBS's WebSocket server · [x] connection and scene status
- [x] Full-service OBS Browser Source · [x] transparent and green-screen modes unchanged
- [x] Scene per schedule item type · [x] Preview and Program controls · [x] loss detection and recovery · [x] scene presets
- [x] Livestream-only lower thirds · [x] independent room and stream graphics · [x] speaker templates · [x] Scripture reference graphic
- [x] Church branding, animated · [x] alert and ticker visibility · [x] scheduled lower thirds · [x] own graphic transitions
- [x] Livestream-only black · [x] standby and technical screens · [x] pre- and post-service screens
- [x] Readiness checklist · [x] sound and picture health · [x] output presets

### 1.42.0 Audio
- [x] Any Windows sound input (tested here with simulated devices) · [x] gain and volume · [x] stereo/mono · [x] balance/pan
- [x] Peak and average meters · [x] clipping · [x] silence · [x] mute and solo · [x] compressor · [x] limiter · [x] gate · [x] equalizer
- [x] Delay · [x] separate stream and room routing · [x] headphone monitoring · [x] mixer presets
- [x] Reconnect · [x] unavailable devices · [x] duplicate capture protection · [x] feedback guidance · [x] setup and test wizard
- [x] Record and play back test · [x] no-signal warnings

### 1.43.0 Planning and rehearsal
- [x] Week and month calendars · [x] templates · [x] recurring services · [x] start times and lengths · [x] people
- [x] Team notes · [x] technical notes · [x] preparation status · [x] printed and PDF plans · [x] duplicate and archive
- [x] Rehearsal: whole service, slides and transitions, cameras, lower thirds, audio, countdowns, automatic advance, OBS actions, timing
- [x] Rehearsal isolated; external actions simulated unless switched on
- [x] Checks: missing media, formats, fonts, audio, displays, OBS, cameras, storage, backup, unpublished changes, performance

### 1.44.0 Presentation Designer
- [x] Fade, slide and zoom in and out · [x] length and delay · [x] order · [x] preview
- [x] Crop · [x] image adjustments · [x] groups · [x] shape presets · [x] tables · [x] charts · [x] format several · [x] align and distribute
- [x] Overflow warnings · [x] text fitting · [x] shortcuts · [x] thumbnails
- [x] Templates: Worship, Sermon, Announcements, Communion, Baptism, Funeral, Wedding, Christmas, Easter, Youth, Children, Missions, Offering, Special event

### 1.45.0 Volunteers and accessibility
- [x] Workspace, large controls, current and next, quick buttons, touch, permissions, emergency controls, live status
- [x] Guides: first start, main display, foldback, OBS, USB audio, cameras, branding, backups
- [x] Training mode, sample schedules, exercises, help in place, printable quick guide
- [x] Keyboard, screen reader labels, high contrast, text size, visible focus, contrast, reduced motion, error messages
- [x] 1280×720, 1366×768, 1920×1080 and common Windows scaling

### 1.46.0 Media and library
- [x] Folders, collections, categories and tags, favourites, recent, search, sorting, multi-select, bulk tags, bulk import and export
- [x] Previews, duplicates by content, missing files, unsupported formats, file information
- [x] Recycle bin, retention, restore, permanent deletion, dependencies, unused media, cleanup, backups
- [x] Same search in each section, bulk songs and presentations, presentation folders, integrity check, import conflicts
- [x] Version history in backups, portable collections, optional offline media packs

### Performance, tests, documents
- [x] Bounded caches and complete cleanup reviewed · [x] 60-minute runs with and without presentations and layouts
- [x] Four-hour run with six outputs · [x] stream and sound load · [x] large libraries and 500 slides · [ ] eight hours if practical: **not run**
- [x] README, CHANGELOG, user guide, architecture, release checklist, troubleshooting, built-in help
- [x] Guides: OBS, X32 and SSL 2, audio, planning and rehearsal, animations, volunteers, media; screenshots; PDFs
- [x] Installer and portable program built; checksums right, the portable program and the unpacked one start (the installer itself was not run)

## 7. Baseline (1.40.0)

Lint: 0 errors, 2 warnings. Unit 194, end-to-end 111, security 37 + 10, QR and release checks: all pass.
60-minute stress run with six outputs: see section 8.

## 8. Measurements

### Baseline: 1.40.0, 60 minutes, 6 outputs (22 December 2026)

i7-13700T, 32 GB, Intel UHD 770; `node tests/stress.mjs --minutes 60 --outputs 6`. **All checks passed.** Simulated load.

| Measure | 1.40.0 |
| --- | --- |
| CPU, whole computer | about 29 % on average, 31 % at most (the report said 1.2 and 1.3: it divided by the 24 processors twice, put right in 1.46) |
| Memory, all processes | 4035 → 4374 MB, at most 4869 MB; first half +752, second half -511 MB/h |
| Main process: JavaScript · native | 8 → 7 MB · first half +69, second half +24 MB/h (issue 13) |
| Console process | first half +422, second half +13 MB/h; JavaScript -5 MB/h |
| Event loop, main process | p99 6.9 ms at most, longest wait 866 ms |
| Remote clients | p95 24 ms at most |

### 1.46.0, the final code (commit c69f375, 22 and 23 December 2026)

The same computer. Everything is simulated: cameras, microphone, remote clients, outputs as windows. No real camera, sound
desk, display, OBS computer or network was tested.

| Measure | 60 min, everything | 60 min, no layouts or presentations | 240 min, with livestream work |
| --- | --- | --- | --- |
| Checks | 29 of 29 | 27 of 27 | 32 of 32 |
| Memory, all processes | 3626 → 3925 MB, at most 4594 | 3446 → 3836 MB, at most 3948 | 4061 → 4427 MB, at most 4427 |
| Growth after warm-up | 9 MB/h | 49 MB/h | 63 MB/h (66, then 65 by half) |
| Main process, native, by half | +11, then -1 MB/h | +7, then -3 MB/h | +7, then +5 MB/h |
| Console process | | | 890 → 968 MB, 31 MB/h |
| CPU, whole computer | 17.5 % (19.1 at most) | 18.3 % (19.4) | 18.5 % (21.2) |
| Event loop, main process | p99 10.5 ms, longest wait 352 ms | 10.6 ms, 294 ms | 5.5 ms, 372 ms |
| Remote clients, p95 at most | 12 ms | 16 ms | 13 ms |
| Console answers while an output is blocked | 33 ms at most | 36 ms | 155 ms |

The 60-minute runs ended at night, when the test computer's screen was probably asleep, so their CPU figures may be low. With
the screen on, the first 170 minutes of the four-hour run took 18.6 % on average; the same time before the last fixes, 27.2 %.
In the four-hour run the samples fell between the designed slides (which were live every fourth cycle, without a failed step).

500 slides: made in 8 to 22 ms, live 26 ms, the next slide 31 to 61 ms, the designer open in 42 to 192 ms, published in 61 to 142 ms. 1500
pictures: Media opens in 26 to 44 ms, a search 5 ms.

**What the first four-hour run found** (commit 36302bf; 29 of 32 checks passed):
- About three hours in, designed slides that had gone began to stay in memory: 396 views, 258,000 elements, the console process
  935 → 2162 MB. Letting go of them waited for the next drawn frame, and a window that is minimized isn't drawn at all
  (measured: 0 frames a second, and the pile-up came back at once). Now a timer does it when no frame comes (`whenDrawn`).
- The console took up to 1159 ms to answer (limit 500). Each touch of the mixer, and each song shown for the first time that
  day, stored the whole library (11 MB with 5,000 songs), which kept Electron's I/O thread busy for half a second; every
  camera picture waited for that thread. Those parts are now stored on their own, and pictures decoded from memory.
- Still so in 1.46.0: publishing a presentation or applying a screen layout stores the whole library, about half a second at 5,000 songs.
  Put right in 1.46.1, with the answer to issue 13 (native memory): [STABILITY_1.46.1_IMPLEMENTATION.md](STABILITY_1.46.1_IMPLEMENTATION.md). The 8-hour run: [ENDURANCE_1.46.1.md](ENDURANCE_1.46.1.md).

## 9. Where the work stands

1.41.0 is written; its own end-to-end tests and all unit tests pass (whole suite: see section 8). 1.42.0 is
written the same way (`app/js/audio/`, `video/sound.js`). 1.43.0 is written
(`app/js/planning/`, `app/js/rehearsal/`, `features/readiness.js`). 1.44.0 is written
(`presentations/draw.js`, `designer-tools.js`, the stage's hold for what goes out). 1.45.0 is written
(`app/js/volunteer/`, `control/access.js`, `css/access.css`). 1.46.0 is written
(`app/js/library/`: model, uses, info, media, media-manage, media-pack, manage). The performance and security reviews are done
(bounded caches; names with HTML in every window; no scripts in media given to OBS). On the final code: lint 0 errors,
unit 252, end-to-end 147, security 37 and 18, QR and release checks pass; GitHub's checks too. Left: the hardware lines of the
release checklist, and the owner's decision to merge and publish.
