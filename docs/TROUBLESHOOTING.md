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

## Cameras

| You see | Why | What to do |
|---|---|---|
| A network camera: "a window stopped answering… pictures paused for it" in the log, or Diagnostics: windows paused | a window was too busy to draw (or frozen) | it resumes by itself when the window answers; if it keeps happening, the computer is overloaded |
| "FFmpeg could not start" | FFmpeg missing or blocked | ⚙ Cameras → find ffmpeg.exe again |
| A camera reconnects again and again | the camera or its network drops | check the cable and the camera's power; Diagnostics shows the reconnect count |

## Library and backups

| You see | Why | What to do |
|---|---|---|
| "⚠ Changes are not being saved" | the library is too big for the page storage | 🛟 Backups → Back up now; then remove old schedules or unused songs: it saves again by itself |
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
