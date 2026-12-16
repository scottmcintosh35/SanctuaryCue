# Desktop baseline (1.34.1, before the 1.35 hardening)

A record of how the desktop shell (`main.js`, 922 lines) worked at 1.34.1, taken before any 1.35 change, so each later change can be compared with it. Baseline checks on the `dev/1.35-hardening` branch: `npm run lint` clean, `npm test` 38 passed, 0 failed.

## Windows and their pages

| Window | Opened by | Page | Notes |
|---|---|---|---|
| Main (control) | `createMain()` | `app/index.html` | Maximised. Closing it quits. A crash closes the screens and reloads it. |
| Output, Alternate, Foldback, Foldback 2 | `window.open` from the main page (frame names `sanctuary-output`, `-alt`, `-stage`, `-stage2`) | `app/index.html?view=…` | Full screen on the chosen display. Reload themselves after a crash. |
| Stream window | `sanctuary-stream` | `?view=stream` | 1280×720 content. Records itself. |
| Production | `sanctuary-prod` | `?view=prod` | |
| SongSelect, YouTube | `openSongSelect()`, `openYouTube()` | the real web sites, own persistent sessions, no preload | Only `https:`, permissions denied. |
| Run sheet (hidden), Identify displays | built in main | `data:` pages | Scripts off (run sheet). |

All app windows: `contextIsolation: true`, `sandbox: true`, one preload (`preload.js`), no `nodeIntegration`. New windows are allowed only for the six frame names above; `http(s)` links open in the browser. Navigation away from `app/index.html` is blocked. Occlusion is switched off (`CalculateNativeWinOcclusion`) so covered screens keep drawing.

## IPC channels (preload → main)

Sender checks: **main** = only the main window (`fromMain`), **app** = any SanctuaryCue page (`file://`), **window** = only the window being recorded, **none** = no check.

| Channel | Kind | Check | What it does |
|---|---|---|---|
| remote-state | on | main | The phone remote's view of the service |
| remote-info | handle | **none** | PIN, port, addresses, on/off |
| remote-enable | handle | main | Phone remote / OBS / control links on or off |
| remote-newpin | handle | main | New PIN |
| obs-live | on | main | What the OBS page shows |
| screens-config | on | main | Which display each screen uses |
| displays | handle | **none** | List of displays |
| identify-displays | handle | main | Big numbers on each display |
| raise-main, raise-back | on | main | Dialogs in front of the Production window |
| fonts | handle | **none** | Installed fonts (PowerShell) |
| ffmpeg-info, ffmpeg-choose | handle | main | Find or pick FFmpeg |
| audio-convert | handle | main | FFmpeg → AAC |
| ppt-export | handle | main | PowerPoint → PNG (PowerShell + COM) |
| songselect-open / -signout / -browser / -watching | handle | main | SongSelect |
| yt-info, yt-browse | handle | main | YouTube |
| stock-list, stock-read | handle | main | Bundled backgrounds (name must be in the list) |
| save-file, run-sheet | handle | main | Save dialogs, print / PDF |
| take-open-files, flush-storage, close-ready | handle / on | main | Opening files, saving storage, closing |
| builtin-bible | handle | main | KJV |
| backup-choose / -library / -put / -pick / -list / -read / -get | handle | main | Backups, only in folders picked in a dialog; names checked |
| ew-read, ew-library | handle | main | EasyWorship import |
| log, log-open, log-save | on / handle | main | Diagnostic log |
| diag-info | handle | main | Diagnostics |
| netcam-config, netcam-pass, netcam-has-pass | on / handle | main | Network camera settings and passwords |
| netcam-sub | on | app | A window shows / stops showing a network camera |
| rec-start, rec-stop, rec-state, rec-folder | handle | main | Recording |
| rec-chunk, rec-end | on | window | Recording data from the Stream window or Output |
| update-check, update-state, update-install | handle | main | Automatic updates |

Main → pages: `remote-cmd`, `remote-error`, `songselect-*`, `yt-add`, `closing`, `open-files`, `netcam-frame`, `netcam-state`, `rec-state`, `update-state`.

## Remote endpoints (one HTTP server, port 18080 by default, bound to all addresses)

| Path | Method | Switch | Credential | Notes |
|---|---|---|---|---|
| `/` | GET | Phone remote | none | The remote page (`app/remote.html`) |
| `/state` | GET | Phone remote | PIN (`x-pin` header or `?pin=`) | Service, slides, flags, timer |
| `/cmd` | POST | Phone remote | PIN | JSON body forwarded to the page **as it is** (≤ 10 kB) |
| `/obs` | GET | OBS overlay | PIN | The app as one page |
| `/obs/events` | GET | OBS overlay | PIN | Server-sent events, pinged every 15 s |
| `/api/<cmd>` | any | Control links | PIN | 34 commands (slides, alerts, lower thirds, audio, production, `privacy`, `recStart`, `recStop`) plus `state`; replies with `Access-Control-Allow-Origin: *` |

- The PIN is 4 digits from `Math.random`, shared by all three.
- Wrong PINs: after 8 from one address, that address waits 60 s. The failure list has no size limit.
- No limit on connections or OBS clients, no request timeouts, no try/catch around a request, any HTTP method accepted on `/api`.

## Network cameras

- `netcam-config` gives main the cameras (no passwords). Passwords are stored with `safeStorage` in `netcam-secrets.json`, never sent back to pages, removed from log lines (`redact`).
- A window showing a camera sends `netcam-sub`. The first one starts FFmpeg (`spawn`, `-f mjpeg pipe:1`); JPEGs are split by FFD8/FFD9 and sent to every subscriber.
- When FFmpeg exits while a window still shows the camera, a plain error is shown and it restarts after 1.5 s × tries (at most 10 s). 5 s after the last window stops showing it, FFmpeg is stopped.
- `before-quit` stops all camera FFmpegs.
- **Gaps found:** a camera that stays connected but stops sending pictures is never noticed; if FFmpeg cannot start, `error` is followed by `exit` only on some failures; the frame buffer is unbounded while no end marker comes; every re-subscription of a window adds another `destroyed` listener; the MP4 copy, audio conversion and PowerPoint processes are not stopped when the app closes.

## Recording

- `rec-start` (main window only) asks the Stream window and/or Output to start `MediaRecorder` on their own picture (`recBegin()`), opens `Videos\SanctuaryCue Recordings\SanctuaryCue <date>[ Output].mkv|webm` and writes the pieces each window sends (`rec-chunk`, only from that window).
- Stop: `rec-stop` asks each window to finish; `rec-end` closes the file; with FFmpeg the MKV is copied to MP4 and the MKV removed only once the MP4 is complete.
- A window closing ends its recording. A write error ends it with the error.
- **Gaps found:** no check of free space before or during a recording; closing the app while recording does not wait for the files to be finished.

## Protections already in place (kept as they are)

- Sandboxed, context-isolated pages; one narrow preload; sender checks on almost every IPC channel.
- Window creation and navigation allow-lists; external links go to the browser; SongSelect/YouTube in their own sessions with permissions denied.
- Camera and microphone only for SanctuaryCue's own pages; screen capture only for the Stream window and Output capturing themselves.
- Backups only into folders the user picked; file names checked; writes go to `.part` first.
- Stock files and PowerPoint output paths checked against their folders.
- Passwords encrypted, redacted from logs; the log never holds song words or the PIN.
- Updates: no web installer, no downgrade, no pre-release; the portable copy never replaces itself.
