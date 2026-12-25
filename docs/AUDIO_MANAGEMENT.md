# The sound mixer

**Livestream box → 🎚 Mixer** (or *Full mixer…* in the Production window). It mixes what the livestream and the
recordings hear. It does not replace your sound desk: the room's loudspeakers stay with the desk.

![The sound mixer](screenshots/mixer.png)

To connect a desk, see [Behringer X32 and SSL 2](AUDIO_SETUP_X32_SSL2.md).

## Adding a source

**＋ Add a source…** is a guide in five steps: choose the input, see which side has sound, set its level, record six
seconds and listen, and give it a name. It works without the Stream window, and changes nothing until the last step.

## The strips

| Part | What it does |
| --- | --- |
| Two bars | The level of left and right **before** the slider. The white line is the average, which is closer to how loud it sounds. |
| Slider | Its level in the mix. Double-click for 0 dB. |
| **M** | Mute, everywhere. |
| **S** | Solo: hear only this one **in the headphones**. The livestream does not change. |
| **Stream**, **Room** | Where it goes. Each can be on or off by itself. |
| Red frame | It clipped: too loud when it arrives. Turn it down at the desk. |

Click a name for its settings:

- **Channels**: stereo, both sides together, or only the left or right one.
- **Input gain**, **Balance**, **Delay** (to match the picture), and **Only with a camera**.
- **Equalizer** with a low cut and four bands. *Start from…* has settings for speech, singing and music.
- **Compressor** evens out loud and quiet. The number says how much it turns down now: 3 to 6 dB is plenty.
- **Noise gate** turns the source down between words. Set *Opens at* just above the noise. Try it before relying on it.
- **Warn when silent for** … seconds.

A setting that is off uses no processing at all.

## The outputs

- **Stream**: the finished mix. *Also play it into* sends it to a virtual cable for OBS. The **limiter** keeps it from ever distorting.
- **Room**: a second mix with its own output, for a lobby or a crying room. It is slightly late, so never use it for live microphones in the same room.
- **Headphones**: solo, or the stream mix with **Mix**.

Privacy, *Stream black* and livestream screens can mute the **stream mix** only. The room and the headphones carry on.

> **Sound that OBS takes itself is not covered.** A desk, microphone or camera added as an audio source in OBS never passes
> through SanctuaryCue. Privacy, Privacy Lock and Stream black do not mute it. Mute it in OBS too (OBS can have a hotkey for
> it), or let SanctuaryCue mix it and remove it from OBS. Try it once before a service: switch Privacy on and listen online.

## Presets

**★ Save as…** keeps every level, setting and route under a name, for example *Sunday morning* and *Funeral*. They are part
of your library and its backups.

## Lining up sound and picture

Clap once in front of the camera, record a few seconds with **● Record**, and watch it. If you hear the clap before you
see it, raise **Delay**. 50 to 150 ms is usual.

## Feedback (howling)

The livestream mix isn't played in the room, so it can't howl by itself. It can when:
- the stream is played on loudspeakers near a microphone. Listen on headphones.
- a microphone is switched to **Room** as well.
- *Stereo Mix* or a virtual cable is a source **and** an output. The mixer warns about these.

## When a device goes away

The strip says *not connected*, and you get a message. SanctuaryCue looks for it again by itself, also in another USB
socket, and carries on with the same settings. It never switches to another microphone or loudspeaker on its own.
With two devices of the same name it can't tell which is which, and asks you to choose.

## How much work is it for the computer?

Each device is opened once. The equalizer, compressor, gate and limiter exist only for a source that has them on.
**🩺 Diagnostics** shows what the computer is doing now.
