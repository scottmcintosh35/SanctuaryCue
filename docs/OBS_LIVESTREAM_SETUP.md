# OBS livestream setup

How to put SanctuaryCue on your livestream with [OBS Studio](https://obsproject.com) (free, version 28 or later).
Everything here works without a subscription and without an account.

## 1. Connect OBS, step by step

1. Open OBS. Choose **Tools → WebSocket Server Settings**, tick **Enable WebSocket server**, then **OK**.
2. In SanctuaryCue click **Screens & Livestream → 📡 Stream Overlay → 🧭 Connect OBS step by step…**

![The guide, choosing what OBS gets](screenshots/obs-guide.png)

| Step | What it does |
| --- | --- |
| Find OBS | Looks for OBS on this computer. For OBS on another computer, type its address (`ws://its-address:4455`). |
| Connect | Asks for the password under **Show Connect Info** in OBS. It stays on this computer: it is not in your library, backups or exports. |
| Picture | *Words and graphics* (see-through, over OBS's camera) or *Full service* (everything the room sees). **Add it to OBS for me** adds one Browser source called *SanctuaryCue* to the scene you choose. Nothing else in OBS is changed. |
| Scenes | Which scene OBS should switch to by itself. Leave them on *Don't switch* if someone runs OBS. |
| Check | Goes through picture, sound, OBS and internet. |

Then start streaming in OBS as usual. SanctuaryCue does not start or stop the stream.

### Adding the source by hand
**Stream Overlay → Give OBS a Browser Source**, then in OBS **Sources → ＋ → Browser**: paste the address, width 1920,
height 1080. Put it above the camera.

Is it black, though something is live? In OBS, untick **Settings → Advanced → Enable Browser Source Hardware Acceleration**
and restart OBS.

## 2. Words only, or the full service?

| | Words and graphics | Full service |
| --- | --- | --- |
| Shows | Song words, Scripture, lower thirds, alerts, livestream graphics | Also backgrounds, pictures, videos, designed slides, logo, timer |
| Background | See-through | Covers the whole picture |
| A camera on the livestream from SanctuaryCue | Not shown (use OBS's own camera) | Not shown: the page turns see-through over OBS's own camera |
| Videos | Not shown | Silent. Take the sound from the soundboard or OBS's *Desktop Audio* |
| While **Privacy** is on | Empty: **also hide OBS's own camera** | The privacy screen |

Prefer to capture a window? **Stream Overlay → Full service → Open the Stream window** can show SanctuaryCue's own cameras too.

## 3. The Livestream box

![The Livestream box](screenshots/livestream-box.png)

- The first lines say how picture, sound and OBS are doing. Click **✓ Ready?** for the whole list.
- **■ Stream black** covers the livestream at once. The room is not touched. It also mutes the sound that SanctuaryCue mixes, but not OBS's own sound sources.
- **Standby, Technical difficulties, Before the service, After the service**: full screens with your words, picture and a countdown. They stay on until **Back to the service**, whatever the room shows.
- **Speaker → Show**: a name and title on the livestream only.
- **Scripture reference** and **Church branding**: corner graphics.
- OBS's scenes: red is live; green is waiting on Preview. Tick **Preview and Program** to prepare a scene and **Take** it.

What wins: **Privacy → Stream black → a livestream screen → the service**. This also holds for an OBS that is slow: SanctuaryCue
never lets older pictures arrive after Privacy or black. It breaks that connection off, and OBS starts again with the
privacy screen.

None of these mute **sound that OBS takes itself** (a desk or microphone added in OBS). Mute that in OBS. See
[The sound mixer](AUDIO_MANAGEMENT.md).

**When OBS or the network has trouble** (1.46.1): the Browser Source connects again by itself, within about 10 seconds, after
OBS, SanctuaryCue or the network was away. Up to 10 can be connected; one that has stopped answering is let go of. A video
for the livestream can be up to 4 GB, and SanctuaryCue always leaves 1 GB free on the disk. If a picture or video can't be
sent, a message says why, and the livestream keeps its words. **🩺 Diagnostics** shows what is connected.

## 4. Livestream graphics

![Livestream graphics](screenshots/livestream-graphics.png)

**🎨 Graphics…** has the looks, the list of speakers, the screens, timed lower thirds, what the livestream leaves out
(for example nursery alerts), and **Presets** that keep the whole setup under a name.

## 5. Scenes by themselves

**Stream Overlay → Set up OBS scene switching…** chooses a scene for videos, for everything else, and for cleared
screens, or for each kind of item. Save sets of scenes with **★ Save as…**. A slide can also switch with its **⚡** actions.
With OBS's Preview on you can have SanctuaryCue only *prepare* the scene.

If OBS closes or hangs, SanctuaryCue says so, keeps trying, and switches to the scene that should be on once OBS is back.

## If something is wrong

| You see | Try |
| --- | --- |
| *OBS isn't running, or its WebSocket server is off* | Step 1 above. Windows Firewall matters only when OBS is on another computer. |
| *Wrong OBS password* | Copy it again from **Show Connect Info**. |
| *OBS has no scene called …* | A scene was renamed in OBS. Choose it again under *Set up OBS scene switching…*. |
| The Browser source is empty | Is something live, and Output on? In OBS, right-click the source → **Refresh**. |
| The Browser source stays black or empty, though something is live | In OBS: **Settings → Advanced**, untick **Enable Browser Source Hardware Acceleration**, click **OK** and restart OBS. On some computers OBS can't draw any Browser source with it on. |
| It worked until *New key* was clicked | Run the guide again: **Add it to OBS for me** puts in the new address. |
| *The internet can't keep up* | Lower the bitrate in OBS (Settings → Output). |

SanctuaryCue cannot see what arrives at YouTube or Facebook. Watch the stream on a phone before every service.
