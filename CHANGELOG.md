# Changelog

What changed in each SanctuaryCue release. Release notes with downloads are on
[GitHub Releases](https://github.com/scottmcintosh35/SanctuaryCue/releases); this file starts with 1.35.2, and the
earlier releases are summarised at the end.

## 1.35.3: targeted reliability corrections (not released yet)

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
