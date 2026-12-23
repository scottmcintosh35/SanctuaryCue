# Connecting the sound desk: Behringer X32 and SSL 2

How to get your sound desk's mix into the livestream. SanctuaryCue uses any sound input that Windows shows, so other
desks and interfaces work the same way.

> These steps were written from the makers' documentation and tested with simulated sound devices, not with an X32 or
> SSL 2 connected. Menu names can differ a little with your firmware. Try it before a service, not during one.

## Which way?

| You have | Use |
| --- | --- |
| An X32 with its USB card (X-USB or X-LIVE), near the computer | **A. The X32 by USB** |
| Any desk with spare outputs, and an SSL 2 (or another interface) | **B. The SSL 2** |
| A desk far from the computer | **B**, with the interface next to the computer and balanced cables from the desk |

Send a mix of its own if you can (a bus or matrix), not the loudspeaker mix: singers and instruments that are loud in
the room are quiet in the loudspeakers, and would be too quiet online.

## A. The X32 by USB

1. Download **Behringer's X-USB (or X-LIVE) driver** for Windows from Behringer's own website and install it. Restart the computer.
2. Connect the USB socket **on the card** at the back of the desk (not the one for a USB stick) straight to the computer, not through a hub.
3. On the desk: **Setup → Config**: sample rate **48 kHz**. **Setup → Card**: choose the USB connection with the number of channels you need.
4. **Routing → Card Out**: decide what goes out on card channels **1–2**. Put the bus or matrix with the livestream mix on two outputs, and those outputs on the first card block.
5. In SanctuaryCue: **🎚 Mixer → ＋ Add a source…** and choose the X-USB entry. The guide shows both channels move while someone speaks.

Windows may show the desk as several stereo inputs, or as one with many channels. With many channels the guide asks
which pair to use.

## B. The SSL 2 (or another two-channel interface)

1. Install SSL's Windows driver from Solid State Logic's own website. Plug the SSL 2 into a USB 3 or USB-C socket on the computer.
2. Run two **balanced (TRS)** cables from the desk's stream mix, left and right, to **input 1** and **input 2**.
3. Press **LINE** on both inputs, and keep **+48V off**: the desk is not a microphone.
4. Start with both **GAIN** knobs low. In SanctuaryCue's guide, turn them up until loud moments read between −18 and −6 dB.
5. In SanctuaryCue: **🎚 Mixer → ＋ Add a source… → SSL 2**. Input 1 is the left channel, input 2 the right.

One microphone and one feed? Add the SSL 2 **twice**: once with *Left channel only*, once with *Right channel only*.
Each has its own level and settings, and the interface is still opened only once.

## Sending the mix to OBS

SanctuaryCue mixes the sound in its **Stream window**. Keep that window open.

- **Recording in SanctuaryCue:** nothing more to do.
- **OBS:** install a virtual cable (for example VB-CABLE, free). In the mixer choose **Stream → Also play it into → CABLE Input**. In OBS add **Audio Input Capture → CABLE Output**.
- Then **remove or mute the desk itself in OBS**, or everything is heard twice. SanctuaryCue checks this and warns you.
- Or don't use SanctuaryCue's mixer at all: add the desk in OBS only. That is fine too.

## On a small computer (for example a Dell OptiPlex Micro)

- Plug the desk or interface **straight into the computer**, not into a hub, monitor or dock. Use the USB sockets on the
  back for it, and other sockets for USB cameras and sticks.
- In Windows: **Power → Power mode → Best performance**, and sleep off while it is plugged in. In **Device Manager → USB
  Root Hub → Power Management**, untick *Allow the computer to turn off this device*.
- Set the desk, the interface and Windows (**Sound → the device → Format**) to **48 kHz**. SanctuaryCue mixes at 48 kHz.
- The computer's own headphone socket is fine for checking with **Headphones**. Don't use it as a source for the stream.

## Privacy and black

They mute what SanctuaryCue mixes. If OBS also takes the desk **directly**, that sound goes on: mute it in OBS.

## Unplugged, or moved to another socket

The strip says *not connected*. SanctuaryCue tries again every few seconds, and finds the device by its name when it comes
back in another socket. The settings stay. A device that Windows shows but that doesn't answer is given up after 15
seconds and tried again. A recording goes on without that sound.

## If something is wrong

| What you see | What to do |
| --- | --- |
| It isn't in the list | Another USB socket, no hub, the maker's driver. Windows **Settings → System → Sound → All sound devices**: is it switched on? |
| *in use by another program* | Close the recording program that has it, or switch off exclusive control for it in Windows' sound settings. |
| *Windows blocks the microphone* | **Settings → Privacy & security → Microphone**: let desktop apps use it. Windows calls every sound input a microphone. |
| *No sound has arrived* | At the desk: is the bus or matrix up, and is it routed to the card or the outputs you use? |
| *Too loud: clipping* | Turn it down **at the desk or interface**. Turning it down in SanctuaryCue only makes the distortion quieter. |
| Clicks or crackling | Set desk and interface to 48 kHz. Use a USB socket of its own. Close other sound programs. |
| Only one side | *Left channel only* or *Right channel only* puts it in the middle. |
| *not connected*, though it is | Another desk with the same name is connected as well. Choose the right one in its settings. |
