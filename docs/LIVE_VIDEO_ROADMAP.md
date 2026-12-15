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
- [x] NDI / NDI HX cameras through NDI Tools' free **Webcam Input** (as a webcam). See *Native NDI* below.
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

## Phase 2: live production

- [ ] Production workspace: Preview (green) and Program (red) monitors, a camera grid, a Take button
- [ ] Transitions between cameras: cut, mix / dissolve, dip to black, a T-bar, a duration setting. (Today switching uses the screen's own cut or fade.)
- [ ] Freeze frame, back to the previous camera, an emergency black for the stream only
- [ ] Keyboard shortcuts for cameras and presets; Companion / Stream Deck commands over the existing control links
- [ ] Health: time since the last frame, a frozen-picture warning, dropped frames where Chromium reports them
- [ ] When a camera fails: switch to a backup camera, show the slide, show a standby picture, hold the last frame, or fade to black

## Phase 3: graphics and compositing

- [ ] Picture-in-picture, side by side, camera over slides, slides over camera
- [ ] Layout editor (drag, resize, borders, rounded corners, crop) and saved layouts
- [ ] Production scenes (Welcome, Worship, Scripture, Sermon, Offering, Baptism, …) combining camera, layout, overlays and routing
- [ ] Lower-third templates with entrance and exit animations (lower thirds exist; templates and animation are next)

## Phase 4: outputs, sound and privacy

- [ ] Livestream privacy: hide the camera and mute the stream only, show a privacy slide, with a clear indicator
- [ ] Camera and soundboard audio: meters, mute, delay for lip sync, audio follows video
- [ ] Recording output
- [ ] NDI output (see *Native NDI*)

## Phase 5: other sources and checks

- [ ] RTSP / SRT network cameras: these need a helper program (for example FFmpeg) to decode the stream. Passwords would be kept in Windows' protected storage and never written to the log.
- [ ] Diagnostics window: cameras, NDI runtime, graphics acceleration, CPU and memory, with an exportable report
- [ ] Measured performance with 1, 2, 4 and 8 cameras on real hardware

## Needs something from outside

| Item | What's needed |
|---|---|
| **Native NDI receive** (without Webcam Input) | A native module or helper process built on the **NDI SDK**. The SDK is free, but its licence has redistribution and branding conditions to review before the runtime ships with SanctuaryCue. This needs your decision. Until then, NDI Tools' Webcam Input works and is free. |
| **NDI HX on the Mevo Start** | Logitech lists NDI HX output with **Mevo Pro**. Check your subscription. |
| **Real Mevo Start test** | A Mevo Start (USB and NDI) to confirm each step of the setup guide. |
| **Motorised PTZ** (VISCA / ONVIF) | A PTZ camera to test with. The Mevo Start has no motorised PTZ. |
