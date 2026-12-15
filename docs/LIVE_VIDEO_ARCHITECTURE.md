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
| `js/output/stage.js` | Draws a `camera` background. A new **framing** moves the existing picture (a CSS transition) instead of starting a new one, so framing changes are smooth and don't reopen the camera. |
| `js/output/receivers.js` | Each screen (`main`, `alt`, `stream`) takes **its own** camera from `live.cams`. Black and Output off still win. The OBS Browser Source page can't open cameras (it runs inside OBS), so it never shows one. |
| `main.js` | Camera permission is given **only to SanctuaryCue's own pages** (`file://`). Web pages shown inside SanctuaryCue (such as YouTube players) can't open cameras. |

## Data

```js
db.cameras = [{ id, name, deviceId, devLabel, w, h, fps,
                presets: [{ id, name, z, x, y, thumb }] }]   // thumb: a small JPEG data URL
live.cams  = { main: { camId, frame } | null, alt: …, stream: … }
```

- `deviceId` is Windows' id for the camera as seen by SanctuaryCue's pages. When it changes (for example, the camera is plugged into another port), the camera is found again by `devLabel`.
- Older libraries get `cameras: []`. The Live cameras box starts hidden until the first camera is added.
- Camera routing (`live.cams`) is part of the live state that goes to the screens. It isn't saved in the library.

## Digital framing (pan, tilt, zoom)

The picture fills the screen (`object-fit: cover`). `frame = {z, x, y}` sets the zoom `z` (1 to 4) and the pan `x` and tilt `y` (−1 to 1), measured across the room the zoom leaves. `camFrameCss` turns it into `scale(z) translate(…)`. A CSS transition of about 0.9 s makes moves between presets glide. Preset thumbnails are cut from the live picture the same way.

**Native PTZ** (VISCA over IP, ONVIF) would come in as a separate *camera control provider* alongside digital framing. The Mevo Start has no motorised PTZ, and no public control API is assumed.

## Performance

- Each window opens a camera once and shares it between everything it draws. The browser engine hands one capture to every window that uses the same device, so a camera shown on three screens isn't opened three times by Windows.
- Feeds nothing shows are stopped after about 8 seconds, so the camera light goes off.
- Decoding and drawing use Chromium's video pipeline, with GPU acceleration where the computer supports it.

## How it's tested

- `npm test` starts the app with Chromium's **simulated camera** (`--use-fake-device-for-media-stream`). It checks that:
  - a camera and preset can be chosen for the Output;
  - the Output plays the camera at the asked-for size, zoomed, with the words over it;
  - changing the framing moves the same picture;
  - a missing camera says so and keeps trying.
- **Not tested:** real cameras, including the Mevo Start. Measured performance with several real cameras is still to come (see the roadmap).
