# Changelog

What changed in each SanctuaryCue release. Release notes with downloads are on
[GitHub Releases](https://github.com/scottmcintosh35/SanctuaryCue/releases); this file starts with 1.35.2, and the
earlier releases are summarised at the end.

## 1.36.0: production validation and performance (not released yet)

### Fixed
- **Camera pictures piled up with every cut (found by the new stress test).** Each cut or mix makes a new camera
  picture; the old one stayed in memory with its video and the live camera feed it was still playing, and the screens'
  diagnostics kept every camera video they had ever shown. With three cameras and a cut every few seconds the
  presentation windows grew by about 16,000 page elements a minute and their memory by 2 to 3 GB an hour, enough to
  slow or stop a long service. A picture taken off the screen now lets go of its feed within about 4 seconds; after
  the fix the stress test's element count and memory stay level.
- **A picture, drawing or audio file changed in SanctuaryCue was never backed up again.** Studio drawings, media and
  audio replaced in place keep their id, and the backup folder already had a sound file of that name, so the first
  version stayed in every backup. Changes are now remembered and sent again at the next backup (also when the size in
  the library differs from the backup's record), and counted as *replaced*, not as damage *repaired*.
- **Older backups called those files damaged.** A backup made before the change lists the earlier version's hash; it
  is now reported as *updated since* (in the restore list and before restoring), not damaged, and a restore brings
  back the newer version. Real damage is still damage.
- **Backup files could be sent outside a backup.** A file for a finished, replaced or made-up backup transaction was
  written anyway; it is now refused and nothing is written. A backup's repaired and replaced counts are now its own.
- **Links in the backup folder were followed.** A junction or symbolic link in `media/` or `bibles/`, or in place of
  them, was read and written through (a backup could write into the folder it pointed at, and a restore could read a
  file from outside). Links are now never followed, written, read or deleted; the backup says so, and the full check
  lists them.
- **"Restart and install" skipped the usual close.** The installer started first and SanctuaryCue's close was skipped,
  so no last backup was made and the installer could be replacing the app while a recording was still being saved.
  SanctuaryCue now closes the usual way (backup, recording finished) and the installer starts as the very last step.
- **A locked privacy screen could come back unlocked after a crash following hours with nothing changing** (an
  overnight vigil kept private): what a crash restores is now kept fresh while privacy is on.

### Added
- `npm run test:stress`: a production stress test that drives SanctuaryCue for as long as asked (four hours for a
  service) with simulated cameras, remotes, network loss and low disk, measures memory, CPU, timers, event listeners,
  camera pictures and response times, and reports PASS or CHECK for each measure.
- Diagnostics: a one-line summary for a long service; how quickly the main process answers (event-loop delay); timers,
  connections and programs in use; when the backup folder was last fully checked (also in the Backups window).
- The restore list says it is a quick check (every file is checked again before restoring).
- `docs/DISPLAY_MANAGER_IMPLEMENTATION.md`: the implementation plan for the Professional Display Manager (data
  models, migration, compatibility, work items and tests). Nothing of it is implemented in 1.36.

### Tests
- Unit: 76 → 83 (backup replaced files, links and junctions, the last full check; restart and install).
- End to end: 61 → 63: a backup test (changed picture, older backups, files outside a backup, links, full-check
  status) and a camera-picture test (many cuts, nothing left behind); the Privacy Lock test checks a quiet locked
  stream. The e2e and stress tests pick ports that are free: Windows can reserve whole port ranges (Hyper-V, WSL),
  and a test port picked there ended the run at once.
- Stress (`npm run test:stress -- --minutes N`, `--only cams,slides,…` for one action, `--snapshots` for heap
  snapshots): see `docs/DIAGNOSTICS.md`. Simulated sources only; it is not a test of any particular computer.

## 1.35.3: targeted reliability corrections (16 December 2026)

### Fixed
- **Backups trusted a file for its size.** A picture, video or audio file already in the backup folder was not copied
  again if its size matched, so a file damaged in place was never noticed, and the backup's file list then recorded
  the damaged file's checksum as correct. Files are now reused only if recorded and unchanged in size and time; each
  backup hashes up to 256 MB of them (all of them over a few backups) and copies damaged ones again from the library.
- **Backup file lists could point outside the backup folder.** A manifest naming `media/../../x` made the check
  before a restore read that file. Manifests and `checksums.json` are now checked: only `media/<name>` and
  `bibles/<name>`, no absolute paths, `..`, other folders or Windows device names. A list that fails is reported and
  not used.
- **A backup that was interrupted, or overlapped by another, could vouch for the wrong library.** Each backup is now a
  transaction: the library is staged beside today's and moved into place only when that backup commits; an older,
  repeated or abandoned commit is refused. Closing SanctuaryCue during a backup leaves the last finished one as it was.
- **"Complete" didn't mean healthy.** A backup with missing files was listed as complete. The restore list and the
  check before restoring now report the library and its files separately: healthy, incomplete, damaged, interrupted
  or unverified.
- **Network cameras: subscribing again could get past the picture limit.** Each new subscription forgot the pictures
  still on their way, so a stalled window that kept subscribing could be sent one more per subscription (301 in a
  five-minute simulation; now at most 5). Earlier pictures keep counting, and their late answers are kept apart.
- **Remote credentials: "encrypted" meant "Windows could encrypt".** If encrypting then failed, nothing was saved and
  the PIN and keys were still reported as encrypted. What was actually stored is reported now; a failure counts as
  not encrypted, and Strict security takes effect at once.
- **A remote settings file that couldn't be written was only logged.** A new PIN or key worked until SanctuaryCue
  closed, and then the old one worked again. Phone remote, the Sunday check and Diagnostics now say so.
- **Network camera passwords** are written to a temporary file and renamed; a failure no longer throws.

### Added
- 🛟 Backups → **Check the whole backup…**: every file hashed, every library checked, and what can be repaired copied
  again from the library.
- Diagnostics: stale camera answers and repeated subscriptions; whether the remote settings could be saved.
- `docs/DISPLAY_MANAGER_PLAN.md`: a review of the plan against 1.35.3 (still a proposal; nothing implemented).

### Tests
- Unit: 76 (66 in 1.35.2): same-size corruption and repair, the rolling check, manifest and path validation, health,
  transaction steps and interruptions, the full check; repeated subscriptions, stale answers, reloaded pages.
- End to end: backup repair, overlapping and abandoned backups, the full check, restore-list health, an invalid
  manifest; a stalled window subscribing 60 times; a second camera window closed; encryption failing, a settings file
  that can't be written, a camera password that can't be saved.

## 1.35.2: final technical hardening (16 December 2026)

### Fixed
- **Crash recovery after closing a screen.** Closing the Stream window or an Output marked SanctuaryCue as closed
  cleanly, so if the console then crashed, unlocked stream privacy was not turned back on at restart and the "go back
  to where you were" offer was skipped. Only the console's own close counts now.
- **Network cameras and a window that stops drawing.** Any answer from a window used to release the next picture,
  and every 2-second timeout sent another, so a frozen window collected pictures without limit. Pictures are now
  numbered and each answer must match one that was sent; at most two are unanswered; after 10 s the window is
  paused for that camera, probed, and picks up again when it answers.
- **Media storage that never answered.** A picture, video or audio write that the browser aborted (a full disk)
  left the import or backup waiting for ever; it is now an error with a plain message. A closed connection is opened
  again instead of failing for the rest of the session.
- **The library not being saved.** When the page storage is full, saving used to throw and the change was lost
  silently. Now the operator is told ("Changes are not being saved"), the last saved library stays intact, and it is
  saved again by itself once there is room.
- **Screens after a display change.** A full-screen Output whose projector was unplugged ended up over the
  console and stayed there. Screens now go back to their displays when a display is connected again, changes
  resolution or the computer wakes up; one whose display is gone becomes a window in the middle of the console
  monitor. A screen that stops responding for 15 s is reloaded when it has its own process.

### Added
- **Backups:** a manifest written last for each backup (the library's and every file's SHA-256), `checksums.json`
  for the media and Bible files, checking against it before a restore (damaged files named and not restored, an
  interrupted backup named as such), one backup operation at a time, recovery from interrupted writes and checksum
  updates, a free-space check and plain messages for a full, read-only or missing drive. Older backups still restore.
  See [docs/BACKUP_RECOVERY.md](docs/BACKUP_RECOVERY.md).
- **Remote credentials:** a warning in Phone remote, the Sunday check and Diagnostics when Windows can't encrypt
  the PIN and keys on this account, with how to fix it; an optional **Strict security** setting (Phone remote →
  Network) that then serves this computer only. See [docs/REMOTE_SECURITY.md](docs/REMOTE_SECURITY.md).
- **Sunday check:** a Library and backup step (saving, size, last backup).
- **Diagnostics:** Remote and security; library size and storage errors; camera answer times, late answers, paused
  windows and reconnect attempts; uptime, main-process memory, windows, displays, FFmpeg memory; configurable
  warning thresholds. See [docs/DIAGNOSTICS.md](docs/DIAGNOSTICS.md).
- **Imports:** size limits for text, JSON and XML files and for what a zip entry may unpack to; a zip that claims
  more than it holds is refused; replacing the library from a file shows both sizes and warns when the file has far
  less.
- **Privacy:** a clear warning in the Live cameras box when privacy is on but the room's screens (the Output) are
  still being recorded.

### Security hardening (no change for the operator)
- IPC: the app page is recognised with Node's `fileURLToPath` and platform path rules; registrations hold the window
  itself; every channel has an argument schema; payload checks count UTF-8 bytes, Maps and Sets, refuse cycles, deep
  nesting, too many values and unsupported kinds. A test fails if any call the app makes is refused.
- No PIN, key or camera password in the logs (checked over a whole test run).

### Developer
- `npm run test:unit` (a cross-platform runner), `test:qr`, `test:e2e`, `test:security`, `test:release`; `npm test`
  runs unit, QR and e2e. CI runs them as separate steps.
- New pure, unit-tested modules: `desktop/app-page.js`, `desktop/ipc-schema.js`, `desktop/frame-gate.js`,
  `desktop/backup-store.js`, `desktop/display-plan.js`.
- [docs/DISPLAY_MANAGER_PLAN.md](docs/DISPLAY_MANAGER_PLAN.md): a proposal for a future Display Manager (not built).

## Earlier releases

| Version | Highlights |
|---|---|
| 1.35.1 | Phone remote, Stream Deck / Companion and OBS: POST and keys in headers, encrypted PIN and keys; cameras and recording; library and backup checks; release SBOM and build provenance |
| 1.35.0 | Privacy Lock; separate keys for the phone remote, OBS and control links; recording and network camera reliability; library and backup safety |
| 1.34.1 | Scenes set up more of the service (which screens the Program goes to, and more) |
| 1.33.1 | Production window: fits its window, its dialogs come to the front |
| 1.32.0 | Live cameras and production: the Production window, layouts and scenes, stream sound, privacy and recording, network cameras, diagnostics |
| 1.27.0 | Scripture themes: ten ready-made looks for Bible passages |
| 1.26.0 | The code reorganised into smaller files by area (no visible change) |
