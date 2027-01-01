# Live video: how it works

This explains how live cameras fit into SanctuaryCue. For the general code layout, see [ARCHITECTURE.md](ARCHITECTURE.md); for what's done and what's next, see [LIVE_VIDEO_ROADMAP.md](LIVE_VIDEO_ROADMAP.md).

## The idea: a camera is a background

SanctuaryCue's screens already draw layers: background, words, lower third, alert, ticker, timer and logo (`createStage` in `js/output/stage.js`). A live camera is one more **kind of background**:

```js
bg = { kind: 'camera', deviceId, w, h, fps, name, frame: { z, x, y } }
```

So everything that already sits over a background (themes, lyrics, Scripture with its styled reference, lower thirds, alerts) works over a camera without changes. Switching from one camera to another uses the screen's normal transition (a cut, or a fade of the set length).

## Where the code is

| File | What it does |
|---|---|
| `js/video/sources.js` | **Video source manager**, loaded in every window. Opens cameras with `getUserMedia`, keeps **one shared feed per camera and settings** in each window, reconnects when a camera returns (`devicechange` and retries), and stops feeds nothing shows. Also lists devices, reports the size and frame rate actually received, converts digital framing to CSS (`camFrameCss`), and draws a live camera picture (`camPicture`). |
| `js/video/cameras.js` | **Control window only.** The saved cameras (`db.cameras`), which camera each screen shows (`live.cams`), the **Live cameras** box, the **📷 Cameras** window (add, name, size, frame rate, digital framing, presets), finding a camera again after it moves to another USB port, and the camera part of the live message (`camPayload`). |
| `js/video/production.js` | **Control window only.** Live production: the Preview and Program cameras (`live.prod`), Take with a transition, the T-bar mix, fade to black, freeze, previous camera, framing presets, which screens the Program goes to (`db.settings.prod`), the commands for keys and control links, and the watcher that acts when the Program camera stops. |
| `js/video/production-window.js` | The **Production window** (`?view=prod`). It only shows and sends: its monitors draw `screenState()` exactly as the screens do, and its buttons send `{type: 'prod', cmd}` messages to the control window. Closing it changes nothing on the screens. |
| `js/video/layouts.js` | Draws layouts and any source picture (`srcPicture`), in every window. |
| `js/video/layout-editor.js` | **Control window only.** The ▦ Layouts window and the ready-made layouts. |
| `js/video/scenes.js` | **Control window only.** Production scenes: recall onto Preview, take with a transition and a lower third, the scene editor. |
| `js/video/sound.js` | **Stream window.** The sound mix (inputs, levels, delay, follows a camera, meters) and the recorder. |
| `js/video/stream-out.js` | **Control window.** Stream privacy and its setup, the mix settings and commands, starting and stopping recordings, the privacy / record buttons in the Live cameras box. |
| `js/video/diagnostics.js` | Every window: reports frames a second and camera frames. Control window: the 🩺 Diagnostics window and its report. |
| `js/output/stage.js` | Draws a `camera` background. A new **framing** moves the existing picture (a CSS transition) instead of starting a new one, so framing changes are smooth and don't reopen the camera. |
| `js/output/receivers.js` | Each screen (`main`, `alt`, `stream`) takes **its own** camera from `live.cams`. Black and Output off still win. The OBS Browser Source page can't open cameras (it runs inside OBS), so it never shows one. |
| `main.js` | Camera permission is given **only to SanctuaryCue's own pages** (`file://`). Web pages shown inside SanctuaryCue (such as YouTube players) can't open cameras. It also turns off Chromium's Direct3D 11 camera path (`MediaFoundationD3D11VideoCapture`): on Intel graphics the driver crashed Chromium's camera service now and then (about once in 200 camera starts), stopping every camera picture; frames now come in ordinary memory. |

## Data

```js
db.cameras = [{ id, name, deviceId, devLabel, w, h, fps,
                presets: [{ id, name, z, x, y, thumb }] }]   // thumb: a small JPEG data URL
live.cams  = { main: { camId, frame } | null, alt: …, stream: … }
```

- `deviceId` is Windows' id for the camera as seen by SanctuaryCue's pages. When it changes (for example, the camera is plugged into another port), the camera is found again by `devLabel`.
- Older libraries get `cameras: []`. The Live cameras box starts hidden until the first camera is added.
- Camera routing (`live.cams`) is part of the live state that goes to the screens. It isn't saved in the library.

## Switching cameras

The Program camera reaches the screens through `live.cams`, like a camera chosen in the Live cameras box, with extra fields:

```js
live.cams.stream = { camId, frame, tr: {mode: 'cut' | 'mix' | 'dip' | '', ms}, freeze, hold,
                     mix: {camId, frame, a} | null }   // or {black: true, tr}
```

- **tr** is the camera transition. The stage uses it instead of the slide transition only when the camera changes, so changing the words never re-runs a camera transition.
- **Mix** lays the new picture over the old and fades it in; **dip** fades the old one out to black and the new one in.
- **Cut:** a new camera picture is drawn only after its first frame arrives (or after about a second), so a cut never shows black. While a render waits, a newer one may start; the older render then stops so it can't undo the newer one.
- **T-bar:** while it moves, the Preview camera is laid over the Program camera with opacity `a`. This moves the existing pictures and doesn't start new ones. At the bottom, the Preview becomes the Program.
- **Black** blanks the Output and Alternate with their black layer; the Stream window turns black.
- **Freeze** pauses the picture. **Hold** keeps the last picture showing when the camera stops.
- `screenState(live, variant)` in `receivers.js` works out what each screen shows. The Production window's monitors call it too, so they always match the screens.

## Layouts and scenes

`js/video/layouts.js` (loaded in every window, before the stage) draws a **layout**: a background plus boxes, each showing a camera, the slide or a colour. Box positions are parts of the screen (0–1); corners and borders are pixels on a 1920-wide screen; crop is a part of the picture cut from each side.

- `srcPicture()` draws any source (a camera or a layout) and gives it `.apply(spec)`, which changes it in place: box positions, styles and framing, the T-bar's opacity, freeze. Only a change in *what* the boxes show (`srcKey()`) makes a new picture, so dragging a box in the editor moves it on the screens smoothly. A picture only takes updates whose `srcKey` matches its own, so a newer picture that is still starting can't be confused with the old one.
- **The slide in a box** is a small stage of its own inside the layout. `screenState()` gives it the slide as that screen would show it (for the Stream window: the Output's look) and hides the screen's own words. Each stage looks only at its own layers (`:scope > .layer`), so the outer stage never touches the small one.
- Saved layouts are `db.layouts` (`js/video/layout-editor.js`), with camera ids; `srcOut()` in `cameras.js` looks the cameras up for the screens. A layout id can go anywhere a camera id can: `live.cams[k].camId`, the Production window's Preview and Program, scenes.

**Scenes** (`js/video/scenes.js`, `db.scenes`) recall a source with its framing onto Preview, and on Take apply their transition and lower third. Preview has its own framing (`live.prod.pvFrames`), applied when it is taken, so recalling a scene never moves what's on Program.

## The stream's sound, privacy and recording

- **Privacy** (`js/video/stream-out.js`): `live.privacy` adds `privacy` to the live message, and `screenState()` gives the Stream window the privacy screen (the OBS page shows nothing). The Output and Alternate are not affected. The Production window's Program monitor shows it; Preview keeps showing the next shot.
- **Sound** (`js/video/sound.js`, running in the Stream window, the picture that is streamed and recorded):
  - Each source is a `getUserMedia` audio input, with echo cancellation and noise suppression off. It runs through a delay node, a gain node and an analyser into the master.
  - The settings (`db.settings.mix`) arrive with every live message (`mixPayload()`), together with `onAir`, the cameras on the stream (a layout's too). A source that *follows* a camera fades out while that camera isn't on air.
  - Levels glide over 50 ms, so changes never click. The mix is only played to a speaker when an output is chosen (`AudioContext.setSinkId`).
  - The meters are peak dBFS sent on the BroadcastChannel ten times a second; the Production window draws them, and "stale" meters mean the Stream window is closed.
- **Recording:**
  - The main process starts it by running `recBegin()` in the Stream window as a user action. That window captures its own frame with `getDisplayMedia`; `setDisplayMediaRequestHandler` in `main.js` allows that frame only.
  - It adds the mix's audio track and records with `MediaRecorder` (MP4, H.264 + AAC; MKV with Opus where Windows has no AAC encoder) in one-second pieces. The pieces go to the main process in order (`rec-chunk`), which writes them to `Videos\SanctuaryCue Recordings` with a name it chooses. Only the Stream window may send pieces, and only the main window may start or stop.
  - Chromium writes the MP4 in pieces, one for each key picture (`videoKeyFrameIntervalDuration: 1000`), so what is on the disk always plays (1.46.2; earlier versions of Chromium kept an MP4 in memory until it stopped, which is why MKV was used).
  - In such an MP4 each track begins at 0 and the sound has lengths only, no times. So the recorder starts when both picture and sound are running, and `recSound()` writes the sound without gaps: silence where none arrives, and one sample more or less in 480 to follow the picture's clock.
  - `desktop/mp4-finish.js` makes it an ordinary MP4 when it ends: an index of all pieces is added at the end, then the first index's 16 first bytes are changed so that everything before the new one is data. Nothing is copied or encoded again. After a crash this is done at the next start (`finishLeft`).
  - The picture goes through `recScaled()`: a `MediaStreamTrackProcessor` reads the captured frames and draws each into an `OffscreenCanvas` of the chosen size (`db.settings.recSize`: 1080, 720 or the window's size), and a timer writes a frame from it 30 times a second into a `MediaStreamTrackGenerator`. Window capture only sends a frame when the window changes, so a still slide gave recordings of 2 frames in 4 seconds; now it gives about 120.
  - Where MKV was recorded and FFmpeg is found, the MKV is copied (`-c copy`) to an MP4 and removed once the MP4 is complete.
  - The tests record into their own folder (`SANCTUARYCUE_REC_DIR`).
  - The Output can be recorded too (`db.settings.recWhat`: `stream`, `output` or `both`). `main.js` keeps one recording per window (`recs`), knows each piece's window by its sender, and names the Output's file "… Output". The Output has no sound mix, so its file has a silent sound track.

## Network cameras and diagnostics

- **Network cameras** (`main.js`, *Network cameras* block): the main window sends the network cameras' addresses (`netcam-config`), never their passwords.
  - Passwords are set with `netcam-pass`, encrypted with Electron's `safeStorage` (Windows DPAPI) into `netcam-secrets.json` and added to the address only when FFmpeg is started. Anything FFmpeg prints is cleaned of them before it reaches the log.
  - A window that shows the camera subscribes (`netcam-sub`; only SanctuaryCue's own pages may). The first subscriber starts one FFmpeg for that camera, which reads the stream and writes JPEG pictures of the chosen size to its output. The main process cuts them apart and sends each one to the subscribed windows. FFmpeg stops 5 seconds after the last window lets go, and restarts after a drop (1.5 s, then longer, up to 10 s). No network port is opened.
  - In each window (`sources.js`, `netFeed`) the pictures are decoded and written into a `MediaStreamTrackGenerator`, an ordinary video track, so the rest of the app treats it like a USB camera. A canvas with `captureStream()` showed only about 21 of 30 frames, so it's used only where the generator doesn't exist.
- **Diagnostics** (`js/video/diagnostics.js`): every picture window reports its frames a second and, for each camera picture, the frames decoded and dropped every two seconds (`perf` on the BroadcastChannel). The main process adds `app.getAppMetrics()` (CPU and memory per process), the network cameras, the recording and the free disk space (`diag-info`). Chromium counts every frame of a generated track as dropped, so dropped frames aren't reported for network cameras.

## Scenes

A scene (`scenes.js`) is a source (camera with framing, layout or picture), a transition and a lower third. The lower third goes where the Program goes (1.46.3): the livestream's own (`sltShow`) when that is only the Stream window, otherwise `ltShow`. Taken to Program, it can also set the screens the Program goes to (`targets`), the brand (`live.bug`), the ticker and stream privacy. Each of these can be left as it is.

## Pictures from Media as sources

A picture or looping video from Media is a source of its own, `media:<id>` (`mediaSrc()` in `cameras.js`). It can be a box or the background of a layout (`{kind: 'media', mediaId, video}`, drawn by `layoutPicture`), and the Program can show one by itself: `srcOut('media:…')` is a layout with only that picture behind. The standby picture uses this.

## When a camera stops

While a production screen is set, the control window keeps a tiny hidden picture of the Program camera, and of one that stopped. Every second it checks the feed (`camHealth`): no live track, or a muted track (no frames) for 3 seconds, counts as stopped. It then does what the church chose:
- switch to the backup camera (or, without one, the slides without a camera);
- show the slides without a camera, or a standby picture;
- hold the last picture;
- fade to black.

When nothing takes the camera's place, `live.prod.lost` is set and the Stream window gets `cams.stream = {plain}`: the words over the standby screen's background, never over the key colour (1.46.3). With the full service on, it shows the room's picture. `prodNoBackup()` says so in *Ready?* before the service.

The event is written to the log. When the stopped camera works again, the operator is told. Switching back is left to them, so the screens never jump by themselves.

## Cameras that start slowly (1.46.3)

- `box.ready()` resolves with the camera's first frame, at once if it can't be opened, and after `CAM_START_MS` (4 s) at the latest. The picture before stays on until then. The words in the same change wait `CAM_WORDS_MS` (1.2 s) at most.
- The live state has `warm`: for each screen the Program goes to, the cameras on Preview. The screen runs them in a tiny hidden picture (`camWarm()` in `sources.js`) and lets go of them 3 seconds after they are no longer wanted. So each Program screen has the Preview camera open as well: one more decode per screen, and none when Preview and Program are the same.

## After a crash (1.46.3)

`rememberLive()` also keeps `live.cams`, the Preview and Program state and whether the Stream and Production windows were open (`recoverVideoNow`). `recoverVideo()` puts them back with the slide; cameras deleted since are left out.

## Digital framing (pan, tilt, zoom)

The picture fills the screen (`object-fit: cover`). `frame = {z, x, y}` sets the zoom `z` (1 to 4) and the pan `x` and tilt `y` (−1 to 1), measured across the room the zoom leaves. `camFrameCss` turns it into `scale(z) translate(…)`. A CSS transition of about 0.9 s makes moves between presets glide. Preset thumbnails are cut from the live picture the same way.

**Native PTZ** (VISCA over IP, ONVIF) would come in as a separate *camera control provider* alongside digital framing. The Mevo Start has no motorised PTZ, and no public control API is assumed.

## Performance

- Each window opens a camera once and shares it between everything it draws. The browser engine hands one capture to every window that uses the same device, so a camera shown on three screens isn't opened three times by Windows.
- Feeds nothing shows are stopped after about 8 seconds, so the camera light goes off.
- Decoding and drawing use Chromium's video pipeline, with GPU acceleration where the computer supports it.
- A network camera runs one FFmpeg, however many windows show it. FFmpeg gets two decoding threads and one encoding thread: by default it starts an encoder thread per processor core, which used about 200 MB a camera on a 24-core PC (now about 45 MB). Measured figures for 1–8 cameras are in `LIVE_VIDEO_ROADMAP.md`.

## How it's tested

- `npm test` starts the app with Chromium's **simulated camera** (`--use-fake-device-for-media-stream`). It checks that:
  - a camera and preset can be chosen for the Output;
  - the Output plays the camera at the asked-for size, zoomed, with the words over it;
  - changing the framing moves the same picture;
  - a missing camera says so and keeps trying;
  - layouts: picture in picture with both cameras playing, a box moved live in the same picture, camera over the slides with the words in the slide's box; a scene on Preview not moving the Program, then taken with its lower third in the chosen look; the layout editor;
  - stream sound with a simulated microphone playing a 440 Hz tone at −12 dB: the meters, a level change, a source that follows a camera, privacy's screen and mute, and a recording that grows while it records and is saved as a real MKV or MP4;
  - a network camera: the test starts its own SRT stream with FFmpeg (skipped without FFmpeg). A wrong passphrase shows a message, the right one shows 1280 × 720 at about 30 frames a second, diagnostics reports it, and the passphrase is in neither the saved file, the log nor the data;
  - in the Production window: keys, cut, the T-bar mix at 40 % and all the way, Auto with a mix and a preset, Previous, fade to black, the backup camera taking over when the Program camera's track is stopped, and the control-link commands.
- **Not tested:** real cameras, including the Mevo Start. Measured performance with several real cameras is still to come (see the roadmap).
