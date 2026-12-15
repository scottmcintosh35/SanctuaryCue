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
- [ ] A standby picture (an image) as a failure choice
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
- [ ] Pictures (a logo or image) as a box in a layout
- [ ] Scenes that also change which screens the Program goes to, and other overlays (logo, ticker)
- [ ] The "camera stopped" watcher for cameras inside a layout (today it watches a camera on Program)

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
