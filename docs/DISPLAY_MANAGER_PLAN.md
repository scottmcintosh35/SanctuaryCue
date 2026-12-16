# Professional Display Manager: proposed architecture and plan

**Status: a proposal. Nothing in this document is implemented.** It builds on what 1.35.2 has: four fixed screen
roles (Output, Alternate output, Foldback, Foldback 2), the Stream and Production windows, and
`desktop/display-plan.js` (pure placement logic, unit tested), which 1.35.2 added to put screens back after a display
is unplugged, reconnected, changes resolution or the computer wakes up.

## 1. Goals

- Name each physical display ("Main projector", "Stage confidence", "Lobby TV") and keep the name when Windows
  renumbers displays.
- Any number of outputs, each a **target** with its own content, theme, layers and layout.
- Groups: send one look to several displays (two projectors, two side screens).
- Dedicated layouts: confidence (current/next/clock/notes), livestream (lower thirds over cameras), nursery/overflow
  (slides plus alerts), lobby signage (a playlist on a loop, independent of the service).
- Recover by itself from disconnects, resolution changes, renumbering, an unresponsive window and sleep.
- Know the hardware limits and warn before the computer is overloaded.
- Leave a clean seam for future outputs that aren't a Windows display (see 7). No new transports now.

Non-goals for the first version: an edge-blending / projection-mapping tool, video-wall bezels, per-display colour
calibration.

## 2. Concepts

| Concept | What it is | Stored where |
|---|---|---|
| **Physical display** | a monitor, projector or TV Windows reports | not stored; matched each time |
| **Display identity** | how a physical display is recognised again: EDID name/serial when Electron exposes it (`display.label`, plus size and position as a fallback), with a user-given name | `displays.json` (app data folder) |
| **Output** | something that renders: a target with a layout, a theme override, a layer stack and a resolution | the library (`db.outputs`) |
| **Assignment** | output → display identity (or "window", or "none") | `displays.json`, since it belongs to this computer, not to the library |
| **Group** | several assignments that show the same output | `displays.json` |
| **Layout** | a named arrangement of regions: slide, next slide, clock, timer, notes, cameras, lower third, alert, ticker, logo | the library (`db.layouts`, which already holds camera layouts) |
| **Layer** | an ordered piece of a layout with visibility rules (e.g. "alerts only on nursery", "no slides on lobby") | inside the output |

Separating **library** (what to show, portable between computers through backups) from **this computer**
(which physical display shows it) is the key decision: a backup restored on another computer keeps every output and
layout, and only the assignments are made again.

## 3. Architecture

```
console (renderer)                         main process
 ├ output definitions (db.outputs)          ├ display registry  (desktop/display-registry.js)
 ├ layout editor                            │   identities, names, EDID matching, displays.json
 ├ Display Manager window                   ├ placement         (desktop/display-plan.js, extended)
 │   drag outputs onto displays             │   assignment + identity → bounds, groups, fallbacks
 └ broadcast(live) ──BroadcastChannel──┐    ├ output windows    (desktop/windows.js, generalised)
                                       │    │   one BrowserWindow per assignment, role 'output:<id>'
 output window (renderer, per display) ◄┘   ├ watchers: display-added/removed/metrics, resume, unresponsive
   renders its output's layout + layers     └ health: per-window fps, GPU, memory → Diagnostics
```

- **Roles.** Today's IPC roles (`output`, `alt`, `foldback`, `foldback2`) become `output:<id>`. Each output window
  gets the same narrow IPC permissions screens have now; the IPC schema and role checks stay as they are.
- **Rendering.** Output windows keep loading the app page with a `VIEW` that names the output id; the existing stage
  renderer draws each layer. No second rendering engine.
- **One process per heavy output.** Screens currently share the console's renderer process. Outputs with video
  layers (cameras, motion backgrounds) should get their own process (`window.open` with `noopener` or a
  `BrowserWindow` loaded directly) so one stuck output can be reloaded without touching the console. This also
  makes the 15-second unresponsive reload added in 1.35.2 apply to them.
- **Compatibility.** The four existing roles become four predefined outputs on first start, with their assignments
  taken from today's Displays settings. Nothing changes for a church that never opens the Display Manager.

## 4. Assignment and recovery rules

1. Match each saved identity to a connected display: EDID label and resolution first, then position, then size.
   Display numbers are never used as identity (they change after sleep and reconnects).
2. Assigned and connected → full screen on it. Assigned and missing → the output keeps rendering hidden (no window
   on the operator's monitor), and the console shows "Main projector disconnected" with the output's thumbnail.
3. Reconnected → back full screen within two seconds (1.35.2's `placeSoon` timing), the live slide already drawn
   (no flash of the desktop: the window is black and shown only after its first frame).
4. Resolution changed → re-laid-out at the new size; text re-fitted.
5. Unresponsive for 15 s → reloaded if it has its own process; the live state is re-sent on load.
6. Never: an error dialog, the Windows desktop or a "not responding" frame on an audience display. Dialogs always
   belong to the console.

## 5. Hardware limits

- Before assigning, estimate the load: displays × resolution × layers with video. Warn above a measured budget
  (for example, more than two 4K outputs with motion backgrounds on integrated graphics).
- Diagnostics gains a per-output row: frames a second, dropped frames, GPU process memory; the thresholds already
  configurable in Diagnostics apply.
- A "safe mode" output setting: no motion backgrounds, no transitions, for weak computers.

## 6. Layouts to ship

| Layout | Regions |
|---|---|
| Main | slide, background, logo, alert, timer (optional) |
| Confidence | current, next, clock, timer, notes, stage message |
| Livestream | cameras or the Stream window's scene, lower-third slide, bug |
| Nursery / overflow | slide (smaller), alerts large, clock |
| Lobby | a media playlist on a loop, an optional welcome slide, no service slides |

## 7. Future outputs that are not displays

An output's **sink** is a display assignment today. The same output definition could later feed another kind of
sink without changing layouts:

- the existing Stream window and OBS Browser Source (already in place);
- a capture device or network video output, should one ever be added. SanctuaryCue uses NDI Tools' Webcam Input for
  NDI and has no plans for a native NDI or SDI sink; the seam is only that `sink` is a field, not an assumption.

## 8. Plan

| Phase | Work | Tests |
|---|---|---|
| 1 | Display registry: identities, names, `displays.json`, EDID matching; Displays dialog shows names | unit: matching after renumbering, two identical monitors, a display replaced |
| 2 | Outputs as data; the four roles become predefined outputs; migration from today's settings | unit: migration; e2e: an old library opens with the same screens |
| 3 | Display Manager window: assign by drag, groups, per-output theme | e2e: assign, group, unassign |
| 4 | Layouts and layers; confidence, nursery, lobby layouts | e2e: each layout renders its regions |
| 5 | Own process for video outputs; unresponsive reload; hidden rendering while disconnected | e2e: a frozen output is reloaded, the console untouched |
| 6 | Load estimate and warnings; Diagnostics per output | unit: the estimate; manual: weak and strong computers |
| 7 | Hardware checklist runs (below) | manual |

Each phase ships on its own and keeps the previous behaviour by default.

## 9. Hardware checks (manual, every phase that touches placement)

- Two projectors and a confidence monitor; unplug and replug each during a service; Windows sleep and wake.
- A 4K TV and a 1080p projector together; change the TV's resolution while live.
- Two identical monitors (same EDID): names stay with the right one after a restart.
- A USB/DisplayLink display; a display connected through a dock that sleeps.
- A laptop lid closed and opened while presenting.
