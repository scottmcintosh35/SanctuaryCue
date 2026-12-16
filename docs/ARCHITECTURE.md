# SanctuaryCue architecture

SanctuaryCue is an Electron app for Windows. The pages (`app/`) are plain HTML, CSS and scripts with no build step; they run sandboxed and context-isolated and reach the computer only through the bridge in `preload.js` (`window.sanctuaryHost`). The desktop shell (Node: `main.js` and `desktop/`) owns windows, files, the remote server, FFmpeg and everything else outside the pages.

`docs/BASELINE_1.34.md` records the shell as it was before 1.35 split and hardened it.

## Desktop shell

`main.js` is only the application lifecycle: the single-instance lock, permission handlers (camera and microphone for SanctuaryCue's own pages only; screen capture only for a recording window capturing itself), start-up logging, the menu, stopping every child program on quit, and registering each module.

| Module | What it does | Electron? |
|---|---|---|
| `context.js` | Shared state: the main, Stream and Output windows, closing flags, `fromMain` / `fromApp` sender checks | – |
| `ipc.js` | `handle(channel, from, fn, deny)` / `on(channel, from, fn)`. `from` is `'main'` (only the operator console), `'app'` (any SanctuaryCue page), `'any'`, or a function of the event. Refused calls get `deny`; errors are logged. | yes |
| `log.js` | The diagnostic log: rate-limited, rotated at 2 MB, never song words or secrets | yes |
| `settings.js` | `remote.json`: remote server, OBS overlay, control links, FFmpeg location | yes |
| `windows.js` | Main window, screens on their displays, Stream and Production windows, raising dialogs, identifying displays, the close handshake (last backup before closing) | yes |
| `remote-server.js` | The HTTP server (below) | yes |
| `auth.js` | Credentials, `remote.json` migration, wrong-credential tracking | no |
| `control-api.js` | Remote command schema and checks | no |
| `obs-server.js` | The OBS Browser Source page and its event stream | – |
| `netcams.js` | Network cameras through FFmpeg (below) | yes |
| `mjpeg.js` | Splitting FFmpeg's MJPEG output into pictures | no |
| `procs.js` | Every child program: one ending each, all stopped on quit | no |
| `ffmpeg.js` | Finding the church's FFmpeg | yes |
| `secrets.js` | Camera passwords (Windows data protection), redaction for logs | yes |
| `recording.js` | Recording the Stream window and/or the Output (below) | yes |
| `files.js` | Opening schedules, Save dialogs, run sheet, built-in Bible, stock backgrounds, EasyWorship | yes |
| `backups.js` | Automatic backups into folders the user picked; verified writes and checksums | yes |
| `updates.js` | electron-updater (installed copy only; the portable copy just reports) | yes |
| `diagnostics.js` | The Diagnostics window and the log commands | yes |
| `media-tools.js` | Installed fonts, audio conversion, PowerPoint import | yes |
| `web-windows.js` | SongSelect and YouTube in their own sessions, no bridge, permissions denied | yes |

Modules marked "no" have no Electron dependency and are covered by `node --test` unit tests in `tests/unit/`.

## Remote server

One HTTP server, off until something is switched on, port 18080 by default.

| Client | Paths | Credential | Can do |
|---|---|---|---|
| Phone remote | `GET /` (page, no credential), `GET /state`, `POST /cmd` | PIN (`x-pin` header) | Only the commands its page offers (slides, clear/black/logo, alerts, timer, notes, items) |
| OBS Browser Source | `GET /obs`, `GET /obs/events` | OBS key (`?key=`) | Read the live slides |
| Control links | `GET`/`POST /api/<command>`, `GET /api/state` | Control-link key (`?key=` or `x-key`) | Every command; cameras/production, stream privacy and recording only with permission |

- PIN: 6 digits from `crypto.randomInt` (installs from before 1.35 keep their 4-digit PIN). Keys: 144 bits from `crypto.randomBytes`. Compared in constant time.
- Compatibility: an install from before 1.35 keeps accepting `?pin=` on `/obs` and `/api` (setting "Old addresses with the PIN still work") until the operator turns it off; its control links keep all permissions. New installs: no old addresses; control links may change production but not privacy or recording.
- Network: every network, this computer only (`127.0.0.1`), or one interface's address. If that address isn't on the computer, the server stays off.
- Every request: try/catch (500, logged without credentials); method checks (405); no CORS headers, `OPTIONS` refused, `POST` with a foreign `Origin` refused (403); commands and parameters checked against `control-api.js` (404 / 400 / 403); JSON bodies only as `application/json`, flat objects, 4 KB; 423 for turning off a locked stream privacy.
- Limits: 50 connections, 10 OBS overlays, 10 s for headers, 15 s per request, 30 s idle; 8 wrong credentials lock an address out for 60 s, tracking at most 500 addresses.

## Network cameras

A window showing a network camera subscribes (`netcam-sub`). The first subscriber starts FFmpeg (the church's own copy) reading the camera and writing MJPEG to a pipe; whole pictures go to the subscribed windows (only the newest of each piece; unfinished data capped at 8 MB). Five seconds after the last window stops showing it, FFmpeg is stopped. Each window has exactly one `destroyed` listener.

FFmpeg's ending is handled once, however it ends: could not start (a plain message), refused credentials, no stream at that address, connection dropped (reconnecting), unreadable format. A camera that stops sending while connected is restarted after 8 s; one that never sends is retried after 20 s. Reconnection backs off to 10 s. Everything stops on quit.

## Recording

The main window starts a recording (`rec-start`); the Stream window and/or the Output capture themselves (`MediaRecorder`, MKV with H.264 where available) and send pieces (`rec-chunk`, accepted only from that window) that the shell writes to `Videos\SanctuaryCue Recordings`. Stopping asks each window to finish; the file is closed after its last piece; with FFmpeg, a copy to MP4 follows and the MKV is removed only once the MP4 is complete.

- Needs 2 GB free to start; checks every 10 s and stops cleanly below 500 MB.
- Write errors in plain words (disk full, no permission); the window's recorder is stopped and the file closed.
- Closing the app while recording: the windows finish first (up to 8 s), then the app closes. No MP4 copy is started while closing; one already running is stopped and its partial MP4 removed (the MKV stays).

## Stream privacy

Privacy replaces the livestream (the Stream window, therefore its recordings, and the OBS page) with a privacy screen and can mute the stream's sound; the room's screens, and an Output recording, carry on. **Privacy Lock** keeps it on: only the main window can unlock it; remotes, control links (HTTP 423), scenes and the Production window cannot turn it off. Locked privacy always mutes the stream's sound. The lock survives a console reload or crash (within 6 hours).

## Library data

The library lives in the page's `localStorage` (`sanctuary-db`), media in IndexedDB. `migrate()` (`app/js/core/data.js`) brings any older library up to the current format (`dbv`); `tests/fixtures/libraries/` holds libraries in earlier versions' shapes, and the end-to-end tests check each one loads, keeps everything and migrates the same twice. A stored library that can't be read is kept under `sanctuary-db-damaged-<time>` before the app starts with a fresh one, and the operator is told how to restore.

Backups, schedule files (`.sancue`) and dropped library files are checked by `app/js/core/validate.js` before use (shape, sizes, no prototype keys). Backups are written to `.part`, read back and compared, then renamed; each library backup has a `.sha256` beside it, and a backup that doesn't match is shown as damaged and not restored.

## Tests

`npm test` runs, in order: the unit tests (`node --test tests/unit/`), the QR code check, and the end-to-end suite (`tests/e2e.mjs`), which starts the real app with a throwaway profile, its own ports, a simulated camera and microphone, and drives the pages over DevTools and the main process over the inspector.
