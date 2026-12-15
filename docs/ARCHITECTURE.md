# How SanctuaryCue's code is laid out

SanctuaryCue is an [Electron](https://www.electronjs.org/) app written in plain JavaScript, HTML and CSS, with no framework and no build step.

## The desktop shell

| File | What it does |
|---|---|
| `main.js` | Windows and displays, files, the phone remote / OBS / control-link web server, backups, updates, the diagnostic log |
| `preload.js` | The small, fixed set of desktop functions the page may call (`window.sanctuaryHost`) |
| `easyworship.js` | Reads EasyWorship libraries |

## The page (`app/`)

One page, `app/index.html`, is every window. Its address says which window it is:

| Address | Window |
|---|---|
| `index.html` | The main (control) window |
| `index.html?view=output` | The Output |
| `index.html?view=alt` | The Alternate output |
| `index.html?view=stream` | The green-screen stream overlay |
| `index.html?view=stage` (`&fb=2`) | The foldback (second foldback) |
| `http://…/obs?pin=…` | The see-through OBS Browser Source, served by `main.js` |

`index.html` itself only loads `css/app.css` and the scripts in `js/`. The scripts are ordinary scripts, not modules. They run in the order `index.html` lists them, and they share their top-level names: a function defined in `core/data.js` can be called from any other file.

| Folder | What's in it |
|---|---|
| `js/core/` | The basics every window uses (`$`, `esc`, chords, the view), the library data, saving, undo, and slides for an item |
| `js/output/` | Drawing a slide (`stage.js`), the Output / foldback / stream windows (`receivers.js`), opening the screens, the foldback layout designer, the Alternate output |
| `js/live/` | Going live, the CCLI log, alerts, the timer, the phone remote bridge, service timing |
| `js/control/` | The main window: layout, schedule, slide grid, fonts, help and settings, quick search, the calendar |
| `js/library/` | Songs, Scriptures, media, audio, presentations, themes, imports |
| `js/editor/` | The full-screen song / presentation / text editor |
| `js/studio/` | The Studio: QR codes, templates and brand kit, drawing, the Studio window, matching sets |
| `js/features/` | Volunteer mode, Sunday check, playlists, lower thirds, slide actions, schedule files, sermon notes and hymn numbers, the run sheet, backups, backgrounds and countdown, updates, the pre-service check |
| `js/video/` | Live cameras: the shared camera feeds (`sources.js`, loaded early so every window can draw them) the camera list, routing and framing (`cameras.js`), live production with its window (`production.js`, `production-window.js`), layouts and their editor (`layouts.js`, `layout-editor.js`) scenes (`scenes.js`), the stream's privacy, sound and recording (`stream-out.js`, `sound.js`), and diagnostics (`diagnostics.js`). See [LIVE_VIDEO_ARCHITECTURE.md](LIVE_VIDEO_ARCHITECTURE.md). |
| `js/integrations/` | OBS, SongSelect, PowerPoint, EasyWorship, YouTube, the phone remote |
| `js/start.js` | Loaded last: starts the window the address asks for |

## Rules that keep it working

- **Code that runs while the page loads goes in `start.js`.** A file may only call, while it loads, functions from itself or from files listed before it. Everything else can be called from anywhere at any time.
- **Each top-level name is unique across all the files.** ESLint reports a duplicate.
- **A new file** goes in the right folder and gets a `<script src>` line in `index.html` (before `start.js`) and `"use strict";` at the top. The packaged app and the OBS page pick it up by themselves: the OBS page puts every file `index.html` lists inside itself (`obsPage()` in `main.js`).
- **Keep stored data compatible.** Libraries, settings, backups and `.sancue` files from older versions must keep opening.

## Checks

```
npm run lint   # ESLint: every file parses, and no name is used that isn't defined anywhere
npm test       # the QR code reader, then the app itself started and driven through 30 scenarios
```

GitHub runs both on every change (*Build check*) and before every release.
