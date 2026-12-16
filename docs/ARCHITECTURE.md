# SanctuaryCue architecture

SanctuaryCue is an Electron app. The pages (`app/`) are plain HTML, CSS and scripts with no build step; they run sandboxed and context-isolated and reach the computer only through the bridge in `preload.js` (`window.sanctuaryHost`). The desktop shell (Node, `main.js` and `desktop/`) owns windows, files, the network server, FFmpeg and everything else outside the page.

## Desktop shell

`main.js` is only the application lifecycle: single-instance lock, permission handlers, start-up logging, menu, and registering each module. Each module in `desktop/` registers its own IPC channels through `desktop/ipc.js`, which states who may call each one.

| Module | What it does |
|---|---|
| `context.js` | Shared state: the main, Stream and Output windows, closing flags, `fromMain` / `fromApp` sender checks |
| `ipc.js` | `handle(channel, from, fn, deny)` and `on(channel, from, fn)`. `from` is `'main'` (only the operator console), `'app'` (any SanctuaryCue page), `'any'`, or a function. Errors inside handlers are logged. |
| `log.js` | The diagnostic log (rate-limited, 2 MB rotation, no song words or secrets) |
| `settings.js` | `remote.json`: remote server, OBS overlay, control links, FFmpeg location |
| `windows.js` | Main window, screen windows and their displays, Stream and Production windows, raising dialogs, identifying displays, the close handshake |
| `remote-server.js` | The HTTP server: phone remote, OBS Browser Source, control links |
| `netcams.js` | Network cameras through FFmpeg |
| `ffmpeg.js` | Finding the church's FFmpeg |
| `secrets.js` | Camera passwords (Windows-encrypted), redaction for logs |
| `recording.js` | Recording the Stream window and/or the Output |
| `files.js` | Opening schedules, Save dialogs, run sheet, built-in Bible, stock backgrounds, EasyWorship |
| `backups.js` | Automatic backups into folders the user picked |
| `updates.js` | electron-updater |
| `diagnostics.js` | The Diagnostics window and the log commands |
| `media-tools.js` | Installed fonts, audio conversion, PowerPoint import |
| `web-windows.js` | SongSelect and YouTube in their own sessions |

`docs/BASELINE_1.34.md` records the shell as it was before this split.
