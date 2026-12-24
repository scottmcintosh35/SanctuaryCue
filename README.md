<p align="center"><img src="docs/icon.svg" width="128" height="128" alt="SanctuaryCue icon"></p>

<h1 align="center">SanctuaryCue</h1>

**Free worship presentation software for Windows.** Put song lyrics, Scripture, announcements, pictures, videos and countdowns on your church's projector, with a confidence monitor for the platform and band, a phone remote and a livestream overlay.

SanctuaryCue is built for small and medium churches that run their services with one volunteer at one computer. It is free and open source (MIT license).

### [⬇ Download the latest version](https://github.com/scottmcintosh35/SanctuaryCue/releases/latest) · [🌐 Website](https://scottmcintosh35.github.io/SanctuaryCue/)

- **SanctuaryCue-Setup-_version_.exe**: the installer, with Start-menu and desktop shortcuts. The installed app updates itself.
- **SanctuaryCue-_version_-portable.exe**: runs without installing, for example from a USB stick.

Windows 10 or 11. The app isn't code-signed, so Windows SmartScreen may say *"Windows protected your PC"*: click **More info → Run anyway**. Each release has a **SHA256SUMS.txt** file so you can check that your download is genuine (`Get-FileHash` in PowerShell); from 1.35.1, `gh attestation verify <file> --repo scottmcintosh35/SanctuaryCue` also confirms it was built by this repository's release workflow.

---

## See it in action

A pre-service countdown, a hymn verse by verse and John 3:16 found as it is typed. Then the service plan and its team, a designed slide with a chart, the media library, the sound mixer and the simple screen for volunteers. Last, the Production window for the livestream: scenes that change the camera, name titles, and the words with the camera in a corner. (The camera picture is a drawing standing in for a real camera, and test sound stands in for the microphones.)

![SanctuaryCue demo](docs/demo.gif)

---

## Screenshots

**The main window:** schedule on the left, slides in the middle, Live and Next Up on the right, and the library along the bottom.

![Main window](docs/screenshots/main.png)

**The Production window** for the livestream: Preview and Program, Cut and Auto with a T-bar, scenes along the middle, the cameras and layouts below, and the stream's sound mixer. (The camera picture here is a drawing standing in for a real camera.)

![Production window](docs/screenshots/production.png)

| What the congregation sees | Two Bible versions side by side |
|---|---|
| ![Lyrics on the projector](docs/screenshots/output-lyrics.png) | ![KJV and WEB side by side](docs/screenshots/output-bible.png) |
| **Countdown before the service** | **Scrolling announcement ticker** |
| ![Countdown](docs/screenshots/output-countdown.png) | ![Ticker](docs/screenshots/output-ticker.png) |

**Foldback / confidence monitor** for the band and speaker: chords above the words, key and tempo, the clock, the timer and the next slide.

![Foldback monitor with chords](docs/screenshots/stage.png)

**Full-screen editor** for songs, presentations and text slides. Here the words have a gold shadow glow and a blue outline, set in the Text tab.

![Song editor with shadow and outline settings](docs/screenshots/editor.png)

**Live controls:** the video bar (pause, restart, position, sound and volume) under the Live preview. Every box on the right can be dragged by its ⠿ grip into a new place, or hidden with ×.

<img src="docs/screenshots/live-controls.png" width="372" alt="Live box with video controls and movable boxes">

| Scriptures, with the KJV built in | Media, with free backgrounds and video loops |
|---|---|
| ![Scriptures tab](docs/screenshots/scriptures.png) | ![Media tab](docs/screenshots/media.png) |

---

## Features

### Running the service
- **Schedule** of songs, Scripture, text slides, presentations, pictures, videos, YouTube videos, countdowns and section headers. Drag items in from the library, reorder them, and give each one a **note** and a **thumbnail**.
- **Click a slide to put it on the screen**, or tick *Review before live* to cue it first. The arrow keys, Space and Page Up/Down flow from one item to the next.
- **Live controls:** Clear, clear text, clear background, logo screen, brand mark, fade to black, cut or fade transitions, and **Output ON/OFF**.
- **Undo / Redo** (Ctrl+Z / Ctrl+Y) for schedule changes.
- **Schedules by date:** each service has a date; the list sorts them into Upcoming and Past, and **📅** shows a calendar and the archive of past services.
- **Templates and last week:** start a new schedule from a template of your usual order of service, or from a copy of last week's, then change only what's different.
- **Find anything (Ctrl+K):** one box for songs (titles, hymn numbers, authors and lyrics), Bible verses, pictures, videos, audio, schedules and help. Enter opens a result; Ctrl+Enter adds it to the schedule.
- **📋 Plan a service:** times, team, notes and a to-do list; a calendar with regular services made ahead; run sheets and overviews to print or save as PDF. **🎭 Rehearse** goes through all of it in a window that reaches neither the screens nor the livestream. [How it works](docs/SERVICE_PLANNING_REHEARSAL.md).
- **✓ Pre-service check:** one click lists anything missing before you go live: songs, pictures, videos, audio, backgrounds, PowerPoint slides, a disconnected projector, fonts that aren't installed, YouTube videos that won't play, sound outputs and backups. It also runs by itself when the screens open.
- **Crash recovery:** if Windows or the app closes unexpectedly, SanctuaryCue offers to put back exactly what was on the screens.
- **Arrange the window your way:** resize the Schedule and its pictures, make the slides bigger or smaller, and drag the right-hand boxes into any order or hide the ones you don't use.
- **Printable run sheet** of the service (print or save as PDF), with notes, song keys and hymn numbers.
- **Schedules saved to a file** (.sancue) that include their pictures, videos and audio, to move a service to another computer.

### Screens
- **Output** (projector), **Alternate output** (overflow room, lobby, side screens) and **Foldback** (confidence monitor), each on any display or in a window. *Identify displays* shows a number on every monitor.
- **Display recovery:** unplug a projector and its screen becomes a window instead of covering your console; plug it back in, change its resolution or wake the computer, and the screens go back to their displays by themselves.
- The alternate output can use its own theme and aspect ratio, and hide backgrounds, alerts, the logo or the timer.
- **Alternate output with its own content:** the lobby or overflow screen can copy the Output or run its own item (an announcements loop, a countdown) by itself while the Output shows something else.
- **Foldback 2:** a second confidence monitor with its own display, layout and options.
- **Display Manager:** name your displays ("Main projector", "Lobby TV") and keep the names when Windows renumbers them; add outputs from ten ready-made ones (choir and pastor monitors, confidence monitor, livestream, nursery, overflow room, fellowship hall, lobby announcements…), each with its own theme, aspect ratio or resolution, layers, camera and content; show one output on several displays with **groups**. Identical monitors are confirmed with *Identify*, never guessed: a confidence or livestream output is never put on the wrong display. Each output runs in its own process, so a stuck one restarts by itself without touching the console.
- **✦ Presentation Designer:** design slides yourself (text with rich formatting, Scripture, pictures, videos, shapes, QR codes, the logo, a clock or countdown) on masters with placeholders, from 23 original templates or your own; elements that fade, slide or zoom in and out in turn, tables and charts you paste from a spreadsheet, picture cropping and adjustments, 30 shapes and your own reusable elements; drafts that reach the screens only when published, transitions and timing for each slide, private speaker notes for the confidence screens, and export to a `.sancuepres` file, PDF or pictures.
- **▦ Screen layouts (Layout Designer, 1.38):** place the words, Scripture and its reference, pictures, videos, live cameras, the logo, a countdown, the clock, a lower third, shapes, announcements, a ticker, the current and next slide, sermon notes, stage messages, chords and QR codes anywhere on a screen, per output. A canvas at the output's exact shape (1080p, 4K, portrait, ultra-wide) with snapping, smart guides, align and distribute, groups, layers, rotation and undo; 16 original templates (worship, Scripture, livestream lower third, pastor, choir and band monitors, lobby, nursery, countdown, camera layouts, vertical and ultra-wide). Changes are a **draft** until **✓ Apply to Live**, so a layout can be edited during the service. Each output (the four screens and the church's own) keeps drawing itself or shows a layout; sermon notes and stage messages stay on the confidence monitors that may show them. Layouts are in backups and can be exported and imported as `.sclayout` files. See the [user guide](docs/USER-GUIDE.md#-screen-layouts-layout-designer-138).
- **Foldback layout designer:** drag and resize the current and next slide, clock, timer, stage message, sermon notes, audience view and key & tempo, with ready-made Preacher, Band and Audience layouts.
- **Foldback layouts:** current + next, current only, what the audience sees + next, or your own. Optional clock, timer, section names, **chords**, **key & tempo**, **sermon notes** and stage messages.
- **📷 Live cameras:** a USB webcam, capture card, Logitech Mevo Start (webcam mode) or NDI camera (through NDI Tools' Webcam Input) live behind the words on the Output, Alternate output or Stream window, each with its own camera. Digital pan, tilt and zoom with framing presets that glide. A **🎬 Production window** with Preview and Program, cut / mix / dip to black, a T-bar, fade to black, freeze, camera health, a backup camera if one stops, keys and Stream Deck commands. **Layouts** (picture in picture, side by side, camera over the slides) with a drag-and-drop editor, and **scenes** that recall a camera or layout with its transition and lower third, and can also set which screens the Program goes to and turn the brand, ticker and stream privacy on or off. Layouts can show a **picture or looping video from Media**, and if a camera stops the Production window can switch to a **standby picture**. **Network cameras** (RTSP / SRT through FFmpeg), a **diagnostics** window, **stream privacy** (a privacy screen on the livestream only), a **stream sound mixer** (soundboard and camera mics, meters, lip-sync delay, audio that follows a camera) and **recording** of the stream, the room's Output, or both. See the [Mevo Start setup guide](docs/MEVO_START_SETUP.md) and the [live video roadmap](docs/LIVE_VIDEO_ROADMAP.md).
- **Stream overlay for OBS:** lower-third lyrics as a see-through **OBS Browser Source** (no green screen; OBS can be on another computer), or a green-screen window for vMix. A slow or frozen OBS never holds up the screens, and connects again by itself.
- **OBS scene switching:** connects to OBS's built-in WebSocket server and switches scenes when a video goes live, when anything else goes live, and when the screens are cleared.
- **Slide actions (⚡):** a slide can play, stop or fade audio, clear the background, show the logo, fade to black, show an alert, switch the OBS scene, or move on to the next item after N seconds.

### Songs
- Lyrics with sections (`[Verse 1]`, `[Chorus]`…), **arrangements** (e.g. *Verse 1, Chorus, Verse 2, Chorus*), and **reflow** to 1, 2, 3, 4 or 6 lines per slide, or whole stanzas.
- **Chords** in `[G]brackets` show only on the foldback, never on the projector. Each song has a **key, tempo and time signature**, and each schedule item can be **transposed** to another key.
- **Hymn numbers:** type a number such as **245** on the keyboard during the service and press Enter to bring that hymn up.
- Optional **blank slide after the last verse**, for every song or one song.
- **Song credit / CCLI line** on the first slide or every slide, and a **CCLI usage report** for your license reporting.
- **Song history:** a *Last used* column ("3 weeks ago (5×)") you can sort by, and every date in the song editor.
- **SongSelect:** open CCLI SongSelect in your web browser, and lyrics you download are added to your library automatically (needs your own SongSelect subscription).
- **Import:** SongSelect .txt / .usr files, **ChordPro** files, plain text, and from **EasyWorship** 6, 7 and 8: the song and presentation library, and saved schedules (.ewsx).

### Scripture
- **King James Version built in.** It works with no internet.
- Other public-domain versions online: WEB, ASV, BBE, YLT and Darby.
- **Import Bible XML files** (Zefania, OpenSong and others) to use any Bible you have the rights to, offline.
- **Two versions side by side** on one slide, for example KJV and WEB, or English and Spanish.
- Fast references: `jn 3:16-18`, `rom 8:28,31`, `ps 23`. Book names complete as you type.

### Presentations and media
- **PowerPoint import** (.pptx/.ppt): slides become pictures, with each slide's text and notes. Slide timings and *loop until Esc* come across when PowerPoint is installed.
- **Slide timer:** move to the next slide automatically every N seconds, with a different time for each slide if you like. A **"stop at" time of day** (e.g. 10:59) ends a looping announcement presentation and moves on to the next item when the service starts.
- **Countdown** to a time of day or for a number of minutes. At zero it can hold, show a message, or go to the next item.
- **Pictures and videos** as backgrounds or full-screen slides. 12 free backgrounds and 6 seamless 1080p video loops are included.
- **Video controls** under the Live preview: pause, restart, jump to any point, sound on/off and volume. Video sound plays only from the projector screen, never twice.
- **Media library:** folders, collections, tags, favourites, search and changes to many files at once; a **recycle bin**; what uses each file; duplicates and unused files; one file to take media to another computer; seasonal background packs. See [Managing your media](docs/MEDIA_LIBRARY.md).
- **Replace a missing file** once and every schedule, theme and song that used it is fixed; ✓ Check offers it too.
- **YouTube** videos play full screen with sound (needs internet), with start and stop times.
- **Audio** playback with fade out and loop, for walk-in music.
- **Themes** for fonts, colours, layout, text box, shadow and backgrounds, plus a theme editor. Text shadow (colour, strength, softness, distance) and outline (colour, thickness) can be adjusted per song.
- **📖 Scripture themes:** ten ready-made looks for Bible passages (Parchment, Night Watch, Lectern, Clean Light, Still Waters, Dawn, Royal, Stone, Memory Verse, Livestream Verse), picked in one click. Themes also set where the reference goes and its style, colour and accent line.

### Messages and announcements
- **Audience alerts** (lower third), with templates such as *"Nursery: parent of #{number}"*, that can hide themselves after a set time.
- **Scrolling ticker** of announcements along the bottom of the screen. It can hide itself when the next item starts.
- **Stage messages** that only the band and speaker see.
- **Sermon notes** on the foldback, which the speaker can page through.

### Phone remote
- From a phone on the church Wi-Fi (with a 6-digit PIN), use next/previous, clear, black, logo, alerts, the ticker, the timer, sermon notes, and jump to any slide.
- **Stream Deck / Bitfocus Companion:** control links (simple web addresses with their own key) for next, previous, items, clear, black, logo, Output ON/OFF, alerts, the timer and audio, plus cameras, stream privacy and recording when you allow them. Use Companion's free *Generic HTTP* module.
- The remote server can listen on every network, this computer only, or one network; see [SECURITY.md](SECURITY.md) and [Remote security](docs/REMOTE_SECURITY.md).
- The PIN and keys are encrypted by Windows. If Windows can't (a guest or temporary profile), SanctuaryCue says so, and **Strict security** keeps phones out until it can.

### Keeping your work safe
- **Automatic backups** every day and when you close the app, to a USB stick or a OneDrive / Google Drive folder, including pictures, videos, audio and imported Bibles. Every file is checked as it is written and listed with its checksum; **Restore** picks a day from a list, checks everything first, and keeps a copy of your library. See [Backups and recovery](docs/BACKUP_RECOVERY.md).
- **🎨 Studio:** design church graphics with text, shapes, pictures, QR codes and a brand kit. Saved as pictures in Media. **Make a matching set** turns one design into Welcome, Offering, Closing and other slides, plus a lyrics background and theme.
- **Big libraries:** stays quick with thousands of songs. The song list shows 200 at a time and loads more as you scroll, and search finds any song by number, title, author or lyrics.
- **☀ Sunday check:** one button opens the screens, shows a test slide (then puts back what was showing), plays a test sound, checks the schedule, the library and backup, and the remote, step by step.
- **🩺 Diagnostics:** the computer, screens, cameras, sound, recording, library and remote, measured live, with warning levels you can set. See [Diagnostics](docs/DIAGNOSTICS.md) and [Troubleshooting](docs/TROUBLESHOOTING.md).
- **Volunteer mode:** a simple screen with large buttons, what is live and what comes next, your own quick buttons, an emergency panel, permissions, and an optional PIN to leave it. **🎓 Practise** teaches it with a coach, away from the screens. See [Volunteers](docs/VOLUNTEER_TRAINING.md).
- **Set up step by step:** eight guides that look at your computer and say what is done.
- **Accessibility:** everything works from the keyboard, names for screen readers, larger text, high contrast, less movement.
- **Lower thirds:** a name and title, or a Bible reference, in a band at the bottom of the screen over whatever is showing; saved for next week, styled, and on the livestream too.
- **Media playlists:** pictures and videos that play by themselves, chosen one by one or everything with a tag, for pre-service loops and lobby screens.
- **Service timing:** a start time and planned length for each item; during the service the Live panel and foldback show the time left and whether you're ahead or behind.
- **Export / Import** of the whole library.
- **Automatic updates:** new versions download in the background and install when you close SanctuaryCue, never in the middle of a service.
- **Diagnostic log** of start-ups, screens, crashes and errors (never song words), with *Save the log to send…* for getting help.

### Help
- Built-in **Help** (press `?`) with searchable topics, keyboard shortcuts, and a short tour for new volunteers.

A longer walk-through of every feature is in the **[User guide](docs/USER-GUIDE.md)**. What changed in each version: [CHANGELOG.md](CHANGELOG.md).

Guides, to read here or to print:

| Guide | Print |
| --- | --- |
| [OBS livestream setup](docs/OBS_LIVESTREAM_SETUP.md) | [PDF](docs/pdf/OBS_LIVESTREAM_SETUP.pdf) |
| [Behringer X32 and SSL 2](docs/AUDIO_SETUP_X32_SSL2.md) | [PDF](docs/pdf/AUDIO_SETUP_X32_SSL2.pdf) |
| [Professional audio management](docs/AUDIO_MANAGEMENT.md) | [PDF](docs/pdf/AUDIO_MANAGEMENT.pdf) |
| [Service planning and rehearsal](docs/SERVICE_PLANNING_REHEARSAL.md) | [PDF](docs/pdf/SERVICE_PLANNING_REHEARSAL.pdf) |
| [Animations, tables and charts](docs/PRESENTATION_ANIMATIONS.md) | [PDF](docs/pdf/PRESENTATION_ANIMATIONS.pdf) |
| [Volunteers and training](docs/VOLUNTEER_TRAINING.md) | [PDF](docs/pdf/VOLUNTEER_TRAINING.pdf) |
| [Media library](docs/MEDIA_LIBRARY.md) | [PDF](docs/pdf/MEDIA_LIBRARY.pdf) |

Something wrong? [Troubleshooting](docs/TROUBLESHOOTING.md).

---

## Keyboard shortcuts

| Key | Action |
|---|---|
| → / Space / Page Down | Next slide |
| ← / Page Up | Previous slide |
| Enter | Take the cued slide live |
| Esc | Clear everything |
| F2 / F3 | Clear text / clear background |
| F4 / F6 | Logo screen / brand mark |
| B | Fade to black |
| T | Start / pause the timer |
| N, [ and ] | Sermon notes on the foldback, previous / next page |
| 0–9 then Enter | Bring up a hymn by its number |
| Ctrl+K | Find anything |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl + mouse wheel | Slide size (over the slides) or Schedule picture size (over the Schedule) |
| ? | Help |

In the **Layout Designer**: Ctrl+Z / Ctrl+Y undo and redo, Ctrl+C / Ctrl+V / Ctrl+D copy, paste and duplicate, Delete, arrows (Shift: a grid step) to move, Ctrl+A to select all, Ctrl+G / Ctrl+Shift+G to group and ungroup. They never act while you type in a field, and with nothing selected the live keys above keep working.

---

## Building from source

You need [Node.js](https://nodejs.org/) 20 or newer.

```
npm install
npm start          # run SanctuaryCue
npm run lint       # check the code with ESLint
npm test           # unit, QR and end-to-end tests (the last starts the app: close SanctuaryCue first)
npm run guides     # the printable guides, docs/pdf
npm run test:unit  # unit tests only (no app);  also test:qr, test:e2e, test:security, test:release
npm run test:e2e -- "remote|privacy"   # only the end-to-end tests whose names contain one of these
npm run dist       # build the installer and portable exe into dist/
```

GitHub Actions builds every change (*Build check*). Pushing a version tag such as `v1.17.0` builds the installer, the portable copy, checksums, an SBOM and the update file, checks them, attests where they were built, and puts them into a **draft** release, which is published by hand after [the release checklist](docs/RELEASE_CHECKLIST.md).

Build from a short folder path (e.g. `C:\src\SanctuaryCue`), because the Windows installer builder fails on very long paths.

- `main.js` and `preload.js`: the Electron desktop shell (windows, displays, files, phone remote server, backups, updates, the diagnostic log).
- `app/index.html`, `app/css/` and `app/js/`: the main window and the output, foldback and stream screens, split into files by area. See [How the code is laid out](docs/ARCHITECTURE.md).
- `app/remote.html`: the phone remote page.
- `easyworship.js`: reads EasyWorship libraries, using the [sql.js](https://github.com/sql-js/sql.js) SQLite reader.
- `app/bibles/kjv.json`: the King James Version, from the public-domain text in [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases).
- `app/stock/`: the free backgrounds, made for SanctuaryCue.

Built with [Electron](https://www.electronjs.org/) and [electron-builder](https://www.electron.build/).

---

## License and credits

SanctuaryCue is released under the [MIT License](LICENSE). The included backgrounds and video loops are covered by the same license, and the King James Version text is in the public domain.

You need your own licenses for the songs, Bible translations and media you project. In the US this is usually a CCLI Church Copyright License and, for livestreams, a CCLI Streaming License.

SanctuaryCue is an independent project. It is not affiliated with or endorsed by CCLI, SongSelect, EasyWorship, Microsoft or YouTube. Those names are trademarks of their owners and are used only to describe compatibility.
