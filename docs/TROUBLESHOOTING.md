# Troubleshooting

Start with 🩺 **Diagnostics** (what is happening now) and ☀ **Sunday check** (is everything ready). Each problem below
says what you see, why, and what to do. Details: [DIAGNOSTICS.md](DIAGNOSTICS.md), [BACKUP_RECOVERY.md](BACKUP_RECOVERY.md),
[REMOTE_SECURITY.md](REMOTE_SECURITY.md).

## Screens and displays

| You see | Why | What to do |
|---|---|---|
| "🖥 Displays changed: Output shown as a window" | the Output's projector or TV was unplugged or switched off | plug it in or switch it on: the Output goes back full screen on it by itself within a few seconds |
| The Output is on the wrong display after waking the computer | Windows renumbered the displays | it is put back automatically; if not, 🖥 Displays → choose the display again, or **Identify displays** |
| A screen freezes | its page stopped responding | after 15 s a screen with its own process is reloaded and shows the live slide again; otherwise close it and open it again from 🖥 Displays |
| Diagnostics: a screen at far fewer frames a second than 60 ⚠ | the computer is too busy (a 4K motion background, many cameras) | close other programs; use a lighter background; lower the camera resolution |
| Display Manager: "⚠ Identical displays: which one is …?" | two displays of the same model and size moved or were reconnected, and SanctuaryCue can't tell them apart (Windows gives no serial number) | click **Identify**, read the number on the display, then **It is display N** under its name. Until then no confidence, pastor or livestream output goes on either display |
| An output of your own isn't on its display, and isn't on your monitor | its display isn't connected and the output is set to *Hide it until the display comes back* | connect the display; or Display Manager → that output → *When its display isn't connected* → *Show it in a window* |
| "… are both chosen for …" | two outputs are set to the same display, so one covers the other | Display Manager → choose another display (or a group) for one of them |
| "This computer may be close to its limit" / "may be more than this computer can show smoothly" | many outputs open, or several 4K outputs with motion backgrounds or cameras | close outputs you don't need, use still backgrounds on the extra ones, or a smaller resolution; 🩺 Diagnostics shows each output's memory and CPU by name |
| Display names are gone after restoring a backup on another computer | names and assignments belong to the computer they were made on, not the library | name the displays again in the Display Manager; the outputs themselves came back with the library |
| "The display settings file couldn't be read" | `displays.json` in SanctuaryCue's settings folder was damaged | it was kept aside as `displays.json.damaged` and SanctuaryCue starts with Auto; name and assign the displays again |
| An output of your own froze | its page stopped responding | it runs in its own process: after 15 s it is reloaded by itself (the main window keeps working), and comes back with the live slide (and the privacy screen, if Privacy Lock is on) |

## Cameras

| You see | Why | What to do |
|---|---|---|
| A network camera: "a window stopped answering… pictures paused for it" in the log, or Diagnostics: windows paused | a window was too busy to draw (or frozen) | it resumes by itself when the window answers; if it keeps happening, the computer is overloaded |
| "FFmpeg could not start" | FFmpeg missing or blocked | ⚙ Cameras → find ffmpeg.exe again |
| A camera reconnects again and again | the camera or its network drops | check the cable and the camera's power; Diagnostics shows the reconnect count |

## Livestream sound

- **No sound from the desk, crackling, or only one side:** see the table in [Behringer X32 and SSL 2](AUDIO_SETUP_X32_SSL2.md#if-something-is-wrong).
- **Everything is heard twice online:** OBS takes the desk itself *and* SanctuaryCue's mix. Mute or remove one of them in OBS.
- **Meters don't move:** the sound is mixed in the Stream window. Open it.
- **Sound is ahead of the picture:** raise *Delay* in the mixer.
- **"… is not connected"** or **"in use by another program":** the device is unplugged, off, or used by another program alone. Plug it in: it comes back by itself.
- **"Silent for …" or "No sound has arrived", though people hear it in the room:** the desk isn't sending to USB, or the wrong channels are chosen. **🎚 → ＋ Add a sound source** shows every channel with a meter.
- **It whistles:** SanctuaryCue's sound is played in the room where the microphones hear it. Take the microphones out of *Room*.

More: [Professional audio management](AUDIO_MANAGEMENT.md).

## Livestream and OBS

| You see | Why | What to do |
|---|---|---|
| The livestream is black, the room is not | **Stream black** is on | Livestream box → **■ Stream black** again |
| "Technical difficulties" or another screen stays online | it stays until you end it | Livestream box → **Back to the service** |
| A name shows on the stream but not in the room (or the other way round) | the livestream has its own lower third | Livestream box → *Speaker* for the stream, *Lower third* for the room |
| The Browser Source in OBS is black or empty, though something is live and Output is on | on some computers OBS can't draw a browser source with its hardware acceleration on | in OBS: **Settings → Advanced**, untick **Enable Browser Source Hardware Acceleration**, click **OK** and restart OBS |
| The Browser Source in OBS stood still, then came back | OBS or the network stopped for a while. SanctuaryCue lets go of a connection that doesn't answer for 15 seconds, so it can't slow down the room | nothing: it connects again by itself. If it happens often, look at OBS's *Stats* and the network |
| "… is not shown in OBS’s Browser Source" | the picture or video is over 4 GB, or the disk has too little room (1 GB always stays free) | free some space, or use a smaller video. The words are still shown |
| Sound goes on under Privacy or Stream black | OBS takes the desk or a microphone itself, not through SanctuaryCue's mixer | mute it in OBS |
| OBS is not connected | OBS is closed, or its WebSocket server is off | **Stream Overlay → 🧭 Connect OBS step by step…** |
| OBS switches scenes by itself when you don't want it | a scene is chosen for that kind of item | **Set up OBS scene switching…** → *Don't switch* |

More: [OBS livestream setup](OBS_LIVESTREAM_SETUP.md).

## Planning, rehearsal and volunteers

| You see | Why | What to do |
|---|---|---|
| Changes made in the rehearsal are gone | on purpose: it practises on a copy | change them in the main window |
| OBS didn't switch in the rehearsal | it is only written in the report | tick **Switch OBS for real** (people see it when OBS is streaming) |
| A button or tab is missing | volunteer mode is on, or it isn't allowed there | click **🔒 Volunteer mode** at the top to leave it, or change what volunteers may do in ⚙ Settings |

## Media

| You see | Why | What to do |
|---|---|---|
| A picture or video is gone from Media | it was deleted | **Media → 🗑 Recycle bin** → Restore (30 days unless you changed it) |
| "The file is missing" on a card | the file isn't in the library's storage any more | **Replace file…** on the card, or restore a backup |
| "this kind of file can't be played" | the kind of video or sound isn't supported | convert it to MP4 (H.264 and AAC) or MP3 |
| "it was saved by a newer version of SanctuaryCue" for a presentation | it uses tables, charts or animations (1.44) | update the other computer |

More: [Media library](MEDIA_LIBRARY.md).

## Library and backups

| You see | Why | What to do |
|---|---|---|
| "⚠ Changes are not being saved" | the library is too big for the page storage | 🛟 Backups → Back up now; then remove old schedules or unused songs: it saves again by itself |
| "The recordings drive is too slow" and the recording ended | what waited to be written reached 192 MB | the part up to then is saved; record to a faster drive (not a USB stick) |
| "Your library couldn't be read" at start-up | the stored library was damaged | 🛟 Backups → Restore from a backup (the damaged copy is kept) |
| "Backup failed: the backup drive is full" (or read-only, not there) | the USB stick or folder | free space, plug it in, or choose another folder; the previous backup is untouched |
| "This backup is damaged" | the file changed since it was made | pick an earlier backup |
| "N files have changed since the backup was made (damaged)" | some media in the backup folder changed | restore anyway (those files are left out) or pick another backup |
| "⚠ N files missing" / "⚠ N damaged files" in the restore list | the backup finished, but some files it needs aren't there or don't match | 🛟 Backups → Check the whole backup… copies them again from your library where it can |
| "N damaged files were repaired" | files in the backup folder had changed (a failing USB stick?) and were copied again | nothing; if it keeps happening, replace the stick |
| "its list of files can't be used" when restoring | the backup's manifest is damaged or not SanctuaryCue's | the library is still checked; files are only checked for being there |
| "…too large to import" | a song, Bible or library file over the limit (text 5 MB, JSON and XML 100 MB) | split it, or check it is the right file |

## Phone remote, OBS, Stream Deck / Companion

| You see | Why | What to do |
|---|---|---|
| "Windows can't encrypt the PIN and keys" | see [REMOTE_SECURITY.md](REMOTE_SECURITY.md#when-windows-cant-encrypt-them-1352) | sign in with your own Windows account; meanwhile tick **Strict security** to keep phones out |
| Phones can't connect, Companion on this computer can | Strict security is on and Windows can't encrypt, or *Listen on* is *This computer only* | fix the encryption, or change *Listen on* |
| "Too many attempts, wait a minute" | 8 wrong PINs or keys from that device | wait a minute; check the PIN or key |
| Buttons stopped after **New key** | they still have the old key | copy the new addresses or key into Companion |
| "The remote settings could not be saved" | SanctuaryCue's settings folder can't be written (permissions, disk full, file in use) | fix that, then change any remote setting; until then a new PIN or key would revert after a restart |
| "Encrypting the PIN and keys failed" | Windows said it could encrypt, then couldn't | as for "can't encrypt" above; Strict security keeps phones out meanwhile |

## Privacy and recording

| You see | Why | What to do |
|---|---|---|
| "⚠ Room recording continues: privacy does not cover it" | privacy covers the livestream and the Stream recording; the Output (room) recording carries on | stop the Output recording if the moment must not be recorded at all |
| Privacy came back on after a restart | it was on when SanctuaryCue stopped unexpectedly (or locked) | turn it off in the main window when it is safe |

## Getting help

🩺 Diagnostics → **💾 Save report…** and **Open the log** → send both files. Neither contains passwords, the PIN or
keys.
