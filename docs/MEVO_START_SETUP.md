# Using a Logitech Mevo Start with SanctuaryCue

SanctuaryCue can show a Mevo Start (or any other camera) live on the Output, the Alternate output or the Stream window, with the song words, Bible verses and lower thirds over it.

> **Tested with:** Chromium's built-in simulated camera. **Not yet tested with a real Mevo Start.** The steps below follow Logitech's and NDI's own documentation. If a step doesn't match what you see, please [open an issue](https://github.com/scottmcintosh35/SanctuaryCue/issues).

There are two ways to connect the camera. Both show up in SanctuaryCue as an ordinary camera.

| | **USB (webcam mode)** | **Network (NDI HX)** |
|---|---|---|
| Cable | USB-C from the Mevo to the computer | Wi-Fi, or Ethernet through Logitech's Ethernet power adapter |
| Distance | Short (the length of the USB cable) | Anywhere on the church network |
| Extra software | Logitech's Mevo app to turn on webcam mode (Logitech also mentions a Mevo Webcam App for some setups) | Free **NDI Tools** on the SanctuaryCue computer; NDI HX output may need a **Mevo Pro** subscription, so check Logitech's current terms |
| Delay | Lowest | Usually a fraction of a second more |
| Best for | One camera close to the computer | Cameras around the room, or more than one camera |

## Way 1: USB webcam mode

1. In the **Mevo** app on your phone, connect to the camera and turn on **Webcam mode**, as Logitech's instructions describe.
2. Connect the Mevo's **USB-C** port to the SanctuaryCue computer. Windows should list it as a camera.
3. In SanctuaryCue: **Displays → 📷 Cameras…**, or **⚙ Cameras…** in the Live cameras box. The Mevo appears under *On this computer*. Click **＋ Add**.
4. Give it a name (for example *Camera 1 — Sanctuary wide*) and choose **1080p** and **30** frames a second.

## Way 2: over the network with NDI HX

1. Put the Mevo and the SanctuaryCue computer on the **same network**. A wired connection is the most reliable: Logitech's **Ethernet power adapter** (or a PoE adapter) gives the Mevo power and a network cable through its USB-C port.
2. In the **Mevo** app, turn on **NDI** output. Logitech lists NDI HX output as part of the Mevo Pro features, so check your plan.
3. On the SanctuaryCue computer, install **NDI Tools** (free, from ndi.video) and start **NDI Webcam Input**. Its icon appears in the system tray.
4. Right-click the tray icon. Choose the Mevo from the list of NDI sources (hover over it to see a preview).
5. In SanctuaryCue: **📷 Cameras…** → under *On this computer*, add **NDI Webcam Video 1** and name it after the Mevo.

For a second NDI camera, NDI Webcam Input has more channels (Video 2, Video 3 …). Choose a different camera on each.

> SanctuaryCue doesn't receive NDI by itself yet. It uses NDI's own Webcam Input tool, which turns the camera into a webcam that Windows can see. Built-in NDI is on the [roadmap](LIVE_VIDEO_ROADMAP.md).

## Show the camera behind the words

- **Live cameras** box (right-hand side): pick a camera for the **Output**, the **Alternate** output and/or the **Stream window**. Each screen can show a different camera, or none.
- The words, lower thirds, alerts and ticker appear over the camera as usual. **Black** and **Output off** still blank the screens.
- **For the livestream:** pick the camera for the *Stream window*, open **Stream Overlay → Open the green-screen window** and capture that window in your streaming program. With a camera chosen it shows the camera with the words already on it, so there's no green to key out.

## Framing: zoom, pan and presets

The Mevo Start doesn't move by itself (it has no motorised pan or tilt). SanctuaryCue frames the picture digitally instead:

1. In **📷 Cameras…**, select the camera. Use the **Zoom** slider or the mouse wheel on the picture, then **drag** the picture or use ◀ ▲ ▼ ▶ to pan and tilt.
2. **＋ Save this framing as a preset**, for example *Full sanctuary*, *Pastor close-up*, *Choir*, *Pulpit* or *Baptistry*.
3. During the service, click a preset in the **Live cameras** box. The screen glides to the new framing.
4. **Move it live**, in the Cameras window, makes the screens follow while you adjust.

Digital zoom enlarges the camera's own pixels, so set the camera to 1080p (or 4K if it offers it) and stay at about 2× zoom or less for a sharp picture.

## Sound

In webcam mode the Mevo also appears as a microphone. Add it, and the **soundboard** feed (through a USB audio interface), in **🎬 Production → 🔊 Stream sound**:
- Set each level; the meters show what reaches the stream.
- The soundboard usually sounds far better. Use the Mevo's microphone for the room's sound, a little lower, or set it to *With* the Mevo so it's only heard while that camera is on the stream.
- If the sound is ahead of the picture, raise the source's **Delay** (try 60–120 ms) until lips and words line up.
- **Recording** includes this mix. To send it to OBS as well, choose an output under *Send the mix to* (for example a virtual audio cable).

## If the camera doesn't show

- **"not connected · trying again…"**: the camera is unplugged, asleep, or the NDI source isn't chosen in Webcam Input. SanctuaryCue keeps trying every few seconds and shows the picture as soon as the camera is back.
- **"in use by another program"**: close other programs that use the camera (Zoom, Teams, the Windows Camera app). Some USB cameras work in only one program at a time.
- **Not in the list:** click **↻** next to *On this computer*. For NDI, check Webcam Input has a source chosen, and that Windows Firewall lets NDI Tools use the network.
- **Choppy picture over Wi-Fi:** use the Ethernet adapter, or a lower size (720p).
- The **Cameras** window shows the size and frame rate actually received, for example *Receiving 1920 × 1080 at 30 frames a second*.
