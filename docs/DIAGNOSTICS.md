# Diagnostics

🩺 Diagnostics (in the main window and the Production window) shows how the computer, screens, cameras, sound,
recording, library and remote are doing, measured while they run and refreshed every second. **💾 Save report…**
writes the same lines to a text file to send to whoever helps you; **Open the log** shows the diagnostic log.

Nothing in Diagnostics or its report contains a password, the phone PIN, a key, or an address with one in it.

## What it shows

| Section | Lines | Measured by |
|---|---|---|
| Now (1.36) | one line for a long service: running for, windows open and showing pictures, cameras (network ones live, FFmpeg running), frames dropped, recording time, remote on or off | all of the below |
| This computer | SanctuaryCue version and Windows; graphics; processor (all of SanctuaryCue's processes); memory; each busy process; **main process memory**; since 1.36 **how quickly the main process answers** (event-loop delay since the last look: p99 and longest; ⚠ past 250 ms) and **what it has in use** (timers, connections, programs: a count that keeps rising over a service is a leak); **FFmpeg processes and their memory**; **running for**; **displays** (resolution, refresh rate, which is the main one); **windows** open and how many have SanctuaryCue's permissions; **free disk** for the app's data | the main process (`app.getAppMetrics()`, `process.memoryUsage()`, `perf_hooks.monitorEventLoopDelay`, `process.getActiveResourcesInfo()`, `tasklist` for FFmpeg at most every 5 s, `screen`) |
| Screens and windows | frames a second, memory, minimised | each picture window, every 2 s |
| Cameras | resolution and frames shown; frames dropped; for network cameras: connection, reconnects, **windows' answer time** (smoothed and slowest), pictures skipped for a busy window, **late answers**, **windows paused for not answering**, reconnect attempts; since 1.35.3 also **stale answers** and **subscriptions again** (a window that keeps asking again can't get more pictures that way) and the number of windows the camera goes to | windows and the main process (`desktop/netcams.js`, `desktop/frame-gate.js`) |
| Library | songs, schedules, media; things that don't add up; **backup** (last one, failed, missing files; since 1.36 when the backup folder was last fully checked, and what that found); **stored size**; storage errors | the console |
| Stream sound | each source's level, the master | the Stream window |
| Recording | now, folder and free space (in hours), the last recording, FFmpeg | the main process |
| Remote and security | what is on and where it listens; since 1.46.1 **OBS's Browser Sources**: connected, behind, let go of, and the disk their media uses; **PIN and keys encrypted or not** (1.35.3: as stored, and whether encryption failed or the settings could not be saved); **wrong PINs or keys** in the last 15 minutes and lock-outs; older settings still on | `desktop/remote-server.js` `status()` |

## Warning levels

A line past its level is marked ⚠. **Warning levels…** changes them (kept with the library's settings);
**Back to the usual levels** resets them.

| Level | Usual | Range |
|---|---|---|
| Screens: fewer frames a second than | 50 | 10–240 |
| Processor: SanctuaryCue using more of the computer than | 70 % | 10–100 |
| Memory: SanctuaryCue using more than | 4000 MB | 500–64000 |
| Network cameras: windows answering slower than | 250 ms | 20–5000 |
| Recording: less free space than | 2 hours | 0–48 |
| Backups: none for more than | 8 days | 1–60 |

Fixed warnings: free disk for the app's data under 1 GB; a library over 7 MB (the page storage holds about 10 MB);
changes not being saved; PIN and keys not encrypted.

## The Sunday check

☀ Sunday check runs the same kind of checks before a service, one step at a time: displays, screens, a test slide,
a test sound, the schedule, **library and backup** (1.35.2), remote control, and the time.

## The log

`sanctuarycue.log` in the app's logs folder (Diagnostics → **Open the log**), moved to `sanctuarycue.old.log` past
2 MB. At most 120 lines a minute, and the same line at most once every 10 seconds. Request addresses have `pin=` and
`key=` hidden.

## For a long service (what to watch)

Keep Diagnostics open during a rehearsal of at least an hour, then compare the start and the end:

- **Main process memory** and **SanctuaryCue memory** near where they started (a slow climb over hours is a leak to
  report, with the saved report);
- **Screens** at the display's refresh rate;
- **Network cameras**: answer time well under the level, no windows paused, reconnects only when something really
  dropped;
- **Recording**: free space enough for the rest of the service;
- **Main process answers** within a few tens of milliseconds, and **timers** in use not climbing (1.36).

To measure a long service without people or hardware, the stress test (`npm run test:stress -- --minutes 240`, see
`docs/RELEASE_CHECKLIST.md`) drives SanctuaryCue with simulated cameras, remotes and changes and reports the same
measures with PASS or CHECK. It is a simulation: it does not replace a rehearsal on the church's own computer.

### The stress test in more detail (1.36)

| Option | What it does |
|---|---|
| `--minutes N` | How long the service runs (default 10; 240 for four hours). Samples every 15 s, every minute from 60 min. |
| `--cameras N`, `--clients N` | Simulated network cameras (MJPEG over HTTP, through FFmpeg) and remote clients. |
| `--only slides,cams,remote,reopen,unplug,block,lowdisk` | Only those actions, to find which one a measure follows. Measures an action did not exercise say *not run*. |
| `--snapshots` | Heap snapshots of every window at the end (load them in Chrome DevTools' Memory panel and search "Detached"). |
| `--out folder` | Where the report goes (default `stress-results/`, not in git). |

Reading it:
- *Memory steady* compares the rate after warm-up with a limit an hour; a short run passes when the whole rise is
  under ten minutes at that rate (an hourly rate from two minutes means little).
- *DOM nodes* is Chromium's count for the whole presentation process (the screens share it). Each `<video>` carries
  about 150 hidden media-control nodes, so camera pictures that are not let go show here first. The *detached* figures
  per window (console/output/production/stream) count elements kept off the page.
- *Pictures delivered* can read above 100 %: a picture is drawn again when a window is reopened.
- Measuring changes what is measured if it is not careful: DevTools' DOM agent keeps every node it has reported, so
  the test switches it off after each count (left on, it looked like a leak).

What 1.36's runs found and what was fixed is in the CHANGELOG (camera pictures piling up with every cut).
