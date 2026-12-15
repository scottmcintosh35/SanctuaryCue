# Live video roadmap

What's done, what's next, and what needs something from outside (hardware, a licence or a decision). A box is ticked only when the feature works and is tested. Placeholders and untested integrations stay unticked.

**Kinds of testing**
- 🧪 automated test (simulated camera)
- 👀 checked by hand in the app (simulated camera)
- 🎥 checked with a real camera

Nothing here has been checked with a real Mevo Start yet.

## Phase 1: cameras on the screens (1.28) ✔

- [x] Video source manager: open, share, reconnect and release cameras (`js/video/sources.js`) 🧪
- [x] USB / UVC webcams, HDMI-to-USB capture cards, virtual cameras: anything Windows lists as a camera 👀
- [x] Mevo Start in USB webcam mode: it appears as a USB camera (not 🎥 yet)
- [x] NDI / NDI HX cameras through NDI Tools' free **Webcam Input** (as a webcam). Native NDI is not planned (decided December 2026, see *Decided* below).
- [x] Find cameras, and spot cameras plugged in or out (`devicechange`) 👀
- [x] Size (720p / 1080p / 4K) and frame rate, from what the camera offers, with the size and frame rate actually received 👀
- [x] Names, saved camera list, found again after moving to another USB port 👀
- [x] Live camera behind the words on the **Output**, **Alternate** and **Stream window**, each with its own camera 🧪
- [x] Lyrics, Scripture (styled reference), lower thirds, alerts and ticker over the camera, using existing themes 🧪
- [x] Change the words without restarting or switching the camera 🧪
- [x] Digital pan / tilt / zoom with smooth moves, presets with thumbnails, *Move it live* 🧪 👀
- [x] Missing camera: says so on the screen, keeps trying, comes back by itself 🧪
- [x] Camera permission only for SanctuaryCue's own pages (`main.js`)
- [x] Mevo Start setup guide ([MEVO_START_SETUP.md](MEVO_START_SETUP.md))

## Phase 2: live production (1.29) ✔

- [x] Production window: Preview (green) and Program (red) monitors that show exactly what the screens show (camera and words), a camera grid, CUT and AUTO 🧪 👀
- [x] Choose which screens the Program goes to (Output, Alternate, Stream window) 🧪
- [x] Transitions between cameras: cut, mix (dissolve), dip to black, with a duration; a hand T-bar 🧪 👀
- [x] No black flash on a cut: the next camera's first frame is waited for (up to about a second) 🧪
- [x] Fade to black (FTB), freeze, back to the previous camera 🧪
- [x] Framing presets per camera in the Production window, also for the camera on Program (it glides) 🧪 👀
- [x] Keys in the Production window: 1–9 Preview (Shift = cut), Space auto, Enter cut, B, F, P 🧪
- [x] Companion / Stream Deck commands over the existing PIN-protected control links: camPreview, camCut, camAuto, camPreset, camBlack, camFreeze, camPrevious 🧪
- [x] Health on every camera: frames a second and size actually arriving, "Starting…", "No signal", "Picture stopped" 👀
- [x] When the Program camera stops: switch to a backup camera, show the slides without a camera, hold the last picture, or fade to black; the window says which camera stopped and when it is back 🧪
- [x] A standby picture (an image or looping video from Media) as a failure choice (1.33) 🧪 👀
- [ ] Dropped-frame counts (Chromium doesn't report them for cameras; frames a second are shown instead)
- [ ] An emergency black for the stream only while the room keeps the slides (today: put only the Stream window in the Program screens and use FTB)

## Phase 3: graphics and compositing (1.30) ✔

- [x] Layouts: picture in picture, side by side, camera over the slides, the slide beside the camera, wide and close-up from one camera; slides over a camera is the plain camera background 🧪 👀
- [x] A layout's slide box draws the slide with its words; the screen's own words step aside 🧪 👀
- [x] Layout editor: drag and resize boxes (16:9 or free), what each box shows, its framing preset, corners, border, shadow, crop, order; saved layouts with live thumbnails 🧪 👀
- [x] Box changes reach the screens live and move the same pictures (no restart) 🧪
- [x] Layouts as Preview / Program sources in the Production window, with cut, mix, dip and the T-bar; and in the Live cameras box 🧪 👀
- [x] Production scenes: a camera with its framing or a layout, a transition and a lower third (show, or hide); click for Preview, double-click / ▶ to take; Alt+1–9; `camScene` for Stream Deck 🧪 👀
- [x] Preview keeps its own framing, so one camera can be wide on Program while its close-up waits on Preview 🧪
- [x] Lower thirds: five looks (band, full-width bar, name tag, text only, frosted glass) and six ways in and out (slide, rise, wipe, fade, zoom, none) 🧪 👀
- [x] Pictures (a logo, an image or a looping video from Media) as a box or the background of a layout (1.33) 🧪 👀
- [x] Scenes that also set which screens the Program goes to, the brand (corner logo), the ticker and stream privacy (1.34) 🧪 👀
- [x] The "camera stopped" watcher also watches every camera inside a layout on Program (1.33) 🧪

## Phase 4: outputs, sound and privacy (1.31) ✔

- [x] Stream privacy: the Stream window (and recordings, and the OBS page) shows a privacy screen (text, colour or a picture or video from Media) while the room's screens carry on; mutes the stream's sound if chosen; red indicators in the main and Production windows; `privacy` command 🧪 👀
- [x] Stream sound mixer: any audio input (a soundboard through a USB interface, a camera's microphone), level in dB, mute, lip-sync delay up to 2 s, *follows a camera* (only heard while that camera is on the stream), master level and mute 🧪 👀
- [x] Meters for every source and the stream, ten times a second, with "not connected" / "in use" and reconnecting 🧪 👀
- [x] The mix can be played to an audio output (e.g. a virtual cable into OBS); by default it isn't played, so it can't echo in the room 👀
- [x] Recording the Stream window with the mix: H.264 + Opus in MKV, written every second (a crash keeps all but the last second); with FFmpeg on the computer, copied to MP4 afterwards; `recStart` / `recStop` commands 🧪 👀
- [x] Recording size: 1920 × 1080 (default) or 1280 × 720 whatever the window's size (scaled to fit with black edges), or the window's own size; a steady 30 frames a second, also of a still slide (1.33) 🧪 👀
- [x] Recording the Output (the room's picture, without sound) as well as, or instead of, the Stream window: a second file named "… Output" (1.34) 🧪
- NDI output: not planned. To send SanctuaryCue's picture as NDI, NDI Tools' Screen Capture can send a whole screen as NDI, so put the Stream window full screen on a spare display (untested here)

## Phase 5: other sources and checks (1.32) ✔

- [x] Network cameras over **SRT** (tested with a local SRT stream with a passphrase) and **RTSP / RTMP / HTTP** (the same FFmpeg path, but not tested: no RTSP camera or server here). FFmpeg on the computer is needed. Passwords and passphrases are kept encrypted with Windows' protection, never in the schedule data, the log or the addresses shown 🧪 👀
- [x] Clear messages (wrong passphrase or address, connection dropped, password refused, no stream at that path) and reconnecting by itself 🧪 👀
- [x] Diagnostics window (🩺, in the Cameras and Production windows): each process's CPU and memory, each window's frames a second, each camera's size and frame rate, network connections, sound levels, recording and free disk space; saved as a text report 🧪 👀
- [x] Measured with 1, 2, 4 and 8 network cameras (see *Measured performance* below)
- [x] Less memory per network camera (1.34.1): the 200 MB came from FFmpeg starting one picture-encoder thread per processor core. With one encoder thread a camera takes about 45 MB and still keeps up with 1080p at 30 fps, so one shared FFmpeg (where one bad camera could stop them all) isn't needed
- [ ] Measured with real cameras and an RTSP camera

### Measured performance (1.32; FFmpeg figures updated in 1.34.1)

On the development PC (24 cores, 16 GB, 3 screens), with 1280 × 720 at 30 fps SRT test streams. The test streams were encoded on the same PC, so the FFmpeg figures are higher than they'd be with real cameras. Every camera was shown in the Production window, with one also on the Stream window:

| Cameras | Frames shown, each camera | Production / Stream window | SanctuaryCue CPU | FFmpeg CPU (all) | SanctuaryCue memory | FFmpeg memory (all), 1.32 → 1.34.1 |
|---|---|---|---|---|---|---|
| 1 | 30 | 60 / 60 fps | 2 % of a core | 10 % of a core | 730 MB | 190 MB → 44 MB |
| 2 | 30 | 60 / 60 fps | 2 % | 17 % | 790 MB | 390 MB → 89 MB |
| 4 | 30 | 60 / 60 fps | 5 % | 40 % | 950 MB | 780 MB → 178 MB |
| 8 | 29–30 | 60 / 60 fps | 13 % | 385 % | 990 MB | 1.6 GB → 379 MB |

A computer with fewer cores reaches its limit sooner. Diagnostics shows the same figures on the church's own computer; check them in a rehearsal.

## Decided

- **No native NDI** (December 2026). NDI cameras come in through NDI Tools' free **Webcam Input**, which needs no NDI SDK in SanctuaryCue. The NDI SDK licence is royalty-free but would make the maintainer the licensee, with ongoing duties: keeping up with each new SDK, adding NDI terms to SanctuaryCue's licence, keeping the SDK private apart from its headers, and an indemnity to NDI. Revisit only if Webcam Input stops being enough.

## Needs something from outside

| Item | What's needed |
|---|---|
| **NDI HX on the Mevo Start** | Logitech lists NDI HX output with **Mevo Pro**. Check your subscription. |
| **Real Mevo Start test** | A Mevo Start (USB and NDI) to confirm each step of the setup guide. |
| **Motorised PTZ** (VISCA / ONVIF) | A PTZ camera to test with. The Mevo Start has no motorised PTZ. |
