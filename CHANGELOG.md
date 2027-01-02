# Changelog

What changed in each SanctuaryCue release. Release notes with downloads are on
[GitHub Releases](https://github.com/scottmcintosh35/SanctuaryCue/releases); this file starts with 1.35.2, and the
earlier releases are summarised at the end.

## 1.48.0: A wider list in the library (not released yet)

**Added**
- **The library's left box can be made wider or narrower** (song collections, Bibles, media folders): drag the line on its right
  edge, for example to read the full names of your Bibles. Double-click the line to put it back. The width is remembered.

**Help and guides**
- What to do when SanctuaryCue's Browser Source is black in OBS: untick *Enable Browser Source Hardware Acceleration* in OBS.

## 1.47.0: Tabs at the top (1 January 2027)

**Changed**
- **The buttons at the top are in four tabs:** **Schedule**, **Checks**, **Screens & Livestream** and **Tools**. Click one and a list
  opens with the name of each button and what it is for; before, most of them were only a small sign. Every button does what
  it did. The list of schedules, 🔍, ↶ ↷, **▶ Screens**, **❓ Help** and the update button stay in view.
- **Esc** closes an open list and nothing else: it does not clear the screens then. With the keyboard, **↓** opens a tab and goes
  through its list. After a click with the mouse, Space and the arrows still move the slides.
- The red number of the pre-service check is also on the **Checks** tab.
- Volunteer mode keeps its few buttons side by side, as before.

## 1.46.3: The livestream keeps going (1 January 2027)

**Fixed**
- **A Program camera that stops no longer leaves the livestream green.** With no backup camera chosen (as in a new
  installation), or with *Show the slides without a camera*, the Stream window fell back to the key colour. Now the words stay, over
  the background of your **Standby** screen. **✓ Ready?** says beforehand when no backup camera or standby picture is chosen.
- **After a crash the livestream comes back too:** the cameras, Preview and Program, and the Stream and Production windows. Before,
  only the slide did. It also works when a camera was on and no slide.
- **A cut waits for a slow camera** (up to 4 seconds instead of 1.2) with the picture before still on, so it no longer shows black. The
  words don't wait with it. The camera on Preview is started ahead on the Program's screens, so taking it is immediate.
- **RTSP cameras work with FFmpeg 4.** It has another name for one option, and no camera ever gave a picture.
- **A recording that ends by itself** (a drive that is too slow, a full disk) is reported as the last one at once. While its file was
  being closed, the one before it was given, without the reason.

**Changed**
- **OBS that stops streaming is said in a red bar** that stays until it streams again or you close it, also with the Livestream box
  hidden. The same when OBS loses the streaming service, or closes while streaming.
- **A scene's lower third goes where the Program goes:** on the livestream only, when that is just the Stream window; otherwise
  on every screen. Before, it was always in the room too. To keep a name in the room, let the scene's Program go to the Output as well,
  or show it from the Lower third box.

## 1.46.2: Recordings are MP4 (25 December 2026)

**Changed**
- **● Record saves MP4 from the first second** (H.264 picture, AAC sound), without FFmpeg. Before, it recorded MKV and made an MP4
  afterwards, only with FFmpeg installed and enough free space; otherwise the MKV stayed.
- A crash or power cut still keeps all but the last second or two. The file is put in order at the next start.
- Sound and picture stay in step when Windows' sound is away for a while.
- Older MKV recordings stay as they are. A Windows without an AAC encoder (the N editions) still records MKV.

**Fixed**
- **Record pressed twice, or together with a remote,** in the moment a recording takes to start made two recordings in one
  file, a second of each in turn: the file stuttered and jumped, and the first recorder went on after Stop. Now there is
  only ever one.

## 1.46.1: Reliability (24 December 2026)

No new features. What was measured, found and corrected is in
[docs/STABILITY_1.46.1_IMPLEMENTATION.md](docs/STABILITY_1.46.1_IMPLEMENTATION.md). It passed a full
8-hour test with six outputs and simulated equipment: [docs/ENDURANCE_1.46.1.md](docs/ENDURANCE_1.46.1.md).

**Fixed**
- **Big song libraries no longer hold up the screens.** Publishing a presentation, applying a layout or correcting a song
  stored the whole library each time. With 20,000 songs that stopped the cameras for a third of a second; now one picture at
  most is late. SanctuaryCue also needs less memory: 1.4 instead of 2.5 GB with 20,000 songs.
- **An OBS that freezes or is slow** can no longer use up memory. It gets the newest slide, not every slide in between, and
  is let go of when it doesn't answer. Privacy and black never wait behind older slides.
- **OBS's Browser Source connects again by itself** after SanctuaryCue, OBS or the network was away. Before, one error could
  end it until OBS was refreshed.
- **Pictures and videos for the livestream** have limits that hold: 4 GB in all, and 1 GB of the disk stays free. If one
  can't be sent you are told why. Temporary files left by a crash are removed.
- **Sound:** a device that stops answering is given up and tried again. The sound comes back by itself when Windows' own sound was
  away for longer.
- **Recording:** a drive that is too slow ends the recording with everything up to then saved, instead of filling the memory.
- **Recycle bin:** a file restored or used again at the very moment the bin is emptied keeps its contents.
- **Small screens and Windows' scaling (125–200%):** the main window fits, and nothing is out of reach.
- **Songs list:** how many times a song was used, such as “(2×)”, is easier to read.

## 1.46.0: Media and library (23 December 2026)

**New**
- **Media:** folders, collections, categories, ★ favourites and recently used beside the tags; order; a search that takes
  several words and questions such as `tag:christmas` or `is:unused`; changes to many files at once.
- **🔍 Preview** for you alone, with size, length, kind and what uses the file.
- **🗑 Recycle bin:** deleted files wait 30 days (you choose) and come back whole. A file that something still uses is never
  deleted by itself.
- **✓ Check and clean up:** missing files, files this computer can't show, exact duplicates, files nothing uses.
- **⇪ Export** a selection, folder or collection as one file for another computer, and **Media packs** for the seasons.
- **Songs and presentations:** several at once, tags and favourites for all, folders for every kind of presentation.
- **Songs that come in twice** are not added again; for the same title with other words you are asked.
- **✓ Check the library** finds links that lead nowhere and puts them right.
- Backups have the earlier versions of designed presentations and what is in the recycle bin.
- Help has a topic about the sound mixer, and **?** in the mixer opens it.
- New guide: [Managing your media](docs/MEDIA_LIBRARY.md). All seven guides can be printed: [docs/pdf](docs/pdf).

**Changed**
- **Diagnostics shows the real processor use.** It divided by the number of processors twice, so "of the computer" was far
  too low (24 times on a computer with 24), and its warning hardly ever came. The figures "about 1.2 %" in earlier notes
  on this page were really about 29 % of the test computer, with six outputs, cameras and a recording.
- Over a long service, slides that have gone are let go of even when the SanctuaryCue window is minimized or the screen is asleep. Before, they stayed in memory until the window was drawn again.
- With a big song library, moving a sound mixer fader, switching the livestream's branding or showing a song for the first time that day stores only that. Storing the whole library each time could hold up cameras and slides for half a second.
- Pictures from network cameras are decoded without waiting for other work.
- The Songs list starts at its first page again when you come back to it.
- With animations switched off in Windows, words fit their boxes in the designer and the previews.
- What the Livestream window has to say about a sound device (stopped, back) is in the log.
- Deleting media no longer removes the file at once. Ctrl+Z brings back the file as well.
- The Media and Presentations tabs draw small pictures, only for the cards in sight, and use less memory.
- Adding a file that is in Media already doesn't add it twice.
- **Less memory and graphics work:** a video background shows as a picture in the slide list, the schedule and the
  choosers. Each slide had a video player of its own before. The Studio lets go of its pictures when it closes.

**Tested** (simulated cameras, remotes and outputs; no real hardware)
- Unit 252, end-to-end 148, security 37 and 18: all pass. Stress runs with six outputs: 60 minutes, 60 minutes without layouts and
  presentations, and four hours with sound and livestream work: every check passed. Over the four hours memory grew 63 MB an hour
  (limit 200) and SanctuaryCue took 18.5 % of the test computer. An eight-hour run was not made.
- **Still so:** with about 5,000 songs, publishing a presentation or applying a screen layout can hold up cameras for half a second.

## 1.45.0: Volunteers and accessibility (part of 1.46.0; not released on its own)

**New**
- **Volunteer mode → Simple:** large buttons, what is live and what comes next, signs that say what is on, up to eight
  buttons of your own, **More** for the other boxes, and **🚨 Emergency**. The earlier look is still there as Classic.
- **What volunteers may do:** 15 rights, among them changing the order and correcting a spelling mistake.
- **🎓 Practise:** a sample service with a coach and 17 exercises, in a window that reaches nothing outside it.
- **🧭 Set up step by step:** eight guides that check the computer as you go.
- **🖨 Quick-reference guide** for the desk, made from your choices.
- **♿ Accessibility:** the whole console works from the keyboard, with a visible ring; names for screen readers; text and
  buttons up to 150%; high contrast; less movement. Windows' own settings are followed.
- **Help beside your work** (Shift + F1, or **?** in a window). Messages about a mistake stay in the window.
- New guide: [Volunteers](docs/VOLUNTEER_TRAINING.md).

**Changed**
- Esc closes a window without saving. It did nothing before.
- Grey words, red signs and a few buttons have more contrast.

**Fixed**
- In the Production window the names under the cameras were cut off at the bottom.

## 1.44.0: More for the Presentation Designer (part of 1.46.0; not released on its own)

**New**
- **Animations:** elements fade, slide or zoom in and out, with length, delay and order, and **▶ Play** on the canvas.
  Black, Clear, Privacy and songs never wait for them.
- **Tables and charts** (columns, bars, lines, ring, goal), typed or pasted from a spreadsheet.
- **Pictures:** crop, flip, brightness, contrast, colour, blur, black and white. The file itself is not changed.
- **◇ Shapes:** 16 more, and **My elements** to use your own groups again in any presentation.
- **Several elements at once:** fonts, colours, sizes and animations together; line up with each other or the slide;
  equal gaps; same width or height; copy a look.
- **Words that don't fit** are marked on the canvas, in the layers and in *Check before Sunday*. Words can also grow to
  fill their box. More keyboard shortcuts.
- **Templates:** Wedding, Special event and Church report are new; most others now have several slides.
- New guide: [Animations, tables, charts and pictures](docs/PRESENTATION_ANIMATIONS.md).

A presentation that uses these needs 1.44 or newer; older versions say so. Others still open in older versions.

**Fixed**
- *↕ Middle* for several elements did nothing.
- Number fields and sliders on the right lost the cursor after each key.
- The little slide pictures were not redrawn after a change to a master or the slide size.

## 1.43.0: Planning and rehearsing a service (part of 1.46.0; not released on its own)

**New**
- **📋 Plan** (it was ⏱ Timing): times, fixed starts, who does what, the team and whether they said yes, notes for the
  musicians, production and technicians, a to-do list and the state of the plan.
- **📅 Calendar:** month and week, regular services made some weeks ahead, templates with their roles and notes, people,
  and an archive.
- **Run sheet** with the team, technical notes and to-dos, and an **overview** of several weeks. Both print or save as PDF.
- **🎭 Rehearse…** goes through the whole service in a window of its own: slides, countdowns, lower thirds, slide
  actions, automatic slides and OBS scenes. Nothing in it reaches the screens, the livestream or the library. OBS is
  only named in the report unless you switch it on. The measured times can become the plan.
- **✓ Check** and **☀ Sunday check** also open every file of the schedule, and look at OBS, the cameras, the disk, memory
  and the graphics chip.
- New guide: [Planning and rehearsing a service](docs/SERVICE_PLANNING_REHEARSAL.md).

## 1.42.0: A full sound mixer for the livestream (part of 1.46.0; not released on its own)

**New**
- **🎚 Sound mixer** (Livestream box): input gain, stereo or one channel, balance, low cut and four-band equalizer,
  compressor, noise gate, limiter, peak and average meters, clipping and silence warnings, and delay. Whatever is off
  uses no processing.
- **Separate mixes** for the livestream and the room or lobby, and **headphones** with solo. Neither changes the livestream.
- **A guide for a new source**: choose, see which side has sound, set the level, record and listen, add.
- **Record and listen** to eight seconds of the finished mix. **Presets** for the whole mixer.
- One device can give two sources (left the pastor, right the band). The same channel twice is refused, sound going in
  a circle is warned about, and so is OBS taking the same desk a second time.
- A device that comes back in another USB socket is found by its name. The checks before the service and for the
  livestream cover sound inputs and outputs.
- New guides: [Behringer X32 and SSL 2](docs/AUDIO_SETUP_X32_SSL2.md), [The sound mixer](docs/AUDIO_MANAGEMENT.md).

**Fixed**
- Production window: the camera names and frame rates under the small pictures were cut off. They now always show
  whole, and the window fits without scrolling from 1280×720 up.

## 1.41.0: The livestream's own graphics, and OBS (part of 1.46.0; not released on its own)

**New**
- **Livestream box.** *Stream black*, standby, technical-difficulties, before- and after-service screens, speaker
  names, the Scripture reference and church branding, on the livestream only. The room's screens never change with it.
  Order: Privacy, then Stream black, then a livestream screen, then the service. After a crash the livestream is
  still covered.
- **Livestream graphics…** Lower-third look of its own, list of speakers, branding that can move gently, timed lower
  thirds (after an item starts, or at a time of day), what the livestream leaves out (alerts, ticker, the room's lower
  thirds), speed of the graphics, and presets for the whole setup. Slide actions and control links for all of it.
- **OBS step by step.** Finds OBS on this computer, connects, adds the Browser Source to a scene for you, and checks it.
- **Full service in the OBS Browser Source**, with pictures and videos (silent). The web server gives out only what the
  livestream shows at that moment, to the OBS key only, and nothing at all while Privacy is on.
- **OBS scenes** for each kind of schedule item, saved sets of scenes, Preview and Program with Take, OBS's streaming
  state, and recovery when OBS closes or hangs: the scene that should be on is chosen when it is back.
- **Is the livestream ready?** goes through picture, sound, OBS, missing scenes and internet.

**Fixed**
- Showing the same slide again after Clear left OBS on its “cleared” scene.

## 1.40.0: The full service on the livestream (22 December 2026)

One new choice for the Stream window. Libraries, settings, layouts, presentations and backups from 1.39.2 (and
earlier) load unchanged. The main process, display placement, display authorization, the private-content routing and
the Foldbacks' hidden start were not touched.

**New**
- **Full service on the livestream.** **Stream Overlay → Full service** makes the Stream window show everything the
  room sees: backgrounds, pictures, videos, designed slides, the logo, the timer, alerts and lower thirds. Before, it
  showed only the words over green unless a camera layout was put on it again after every start. The choice is
  remembered. Privacy still covers the stream, and Output OFF makes it black instead of green. Videos are silent in
  the Stream window, as before. A camera chosen for the Stream window still wins, drawn as before.
- *Words only* stays the default, so nothing changes until you choose it. The OBS Browser Source and the church's own
  livestream outputs are unchanged.

**Tested** (one Windows 11 PC, simulated displays; no physical display was used):
- Lint 0 errors; unit tests 194 passed (1 new); QR, security and release-file tests passed; end-to-end tests 111 passed
  (1 new: the Stream window compared with the Output for a song, a picture, a video, a designed slide, alert, lower
  third, timer, logo, Black and Output OFF; then Privacy, a camera, and a console reload).
- The installer and the portable copy built, hold exactly this version's files, and passed the release-file check. The
  unpacked app and the portable copy were started once; the installer was not run.
- Not tested: OBS itself, imported PowerPoint slides and YouTube items in this window, a real projector. No stress run
  was made. The slow memory growth in long runs ([issue 13](https://github.com/scottmcintosh35/SanctuaryCue/issues/13)) is still open.

## 1.39.2: Designed presentations kept safe (22 December 2026)

A reliability release for the Presentation Designer's data: backups, restores, publishing, undo, imports and media.
Libraries, settings, layouts, presentations and backups from 1.39.1 (and earlier) load unchanged. Display placement,
display authorization, the private-content routing and the Foldbacks' hidden start were not touched; in the main
process only the backup code changed.

**After updating**
- **Save your `.sancue` schedule files again** if they were saved with 1.39.0 or 1.39.1: those files lack the
  schedule's themes and YouTube entries (a mistake in 1.39.0, fixed here). The schedules in your library are fine.
- **Make a backup.** Backups never had the pictures of imported PowerPoint slides; now they do. The first one is larger.

**Fixed: backups and restores**
- A backup left out a designed presentation it couldn't read, and was still called good. Now it uses the copy in memory
  or the one kept with its versions; if there is none, the backup is *not complete*, names the presentation, is tried again, and
  today's earlier backup that has it is kept.
- A restore is all or nothing. If the slides or the library can't be written, everything stays as it was and the message
  says so; stopped half way, it is taken back at the next start. "Backup restored" is only said when every designed
  presentation is back. What is missing or damaged in a backup is named before anything changes.
- Undoing a restore (Ctrl+Z, until SanctuaryCue is closed) brings back the designed presentations and their drafts with
  the library, or does nothing and says so. Undo no longer leaves a presentation's name or version out of step.
- Export has the designed presentations' slides (before, only their names), and Import brings them back.

**Fixed: publishing**
- A change made while publishing was marked as published and its draft deleted. It stays a draft. Clicking twice
  publishes once; a failed or cancelled publish keeps the draft.
- Closing, discarding and opening an earlier version wait for a save on its way. If the last change can't be saved, the
  designer says so and closing asks first. Closing SanctuaryCue saves the designer's last change.
- Renaming a presentation from its card no longer deletes its draft. Opening an earlier version over a draft asks first.

**Fixed: imports and media**
- A picture, video or audio file in a `.sancuepres` or `.sancue` file with the same number as a different one here was
  ignored, and yours shown instead. The contents are compared: the same is used again, another is added under
  a new number used throughout the import. Yours is never changed, and the message says what happened.
- Imports are read and checked first (damaged files are refused), and a failed one leaves nothing behind. Opening a
  schedule with a newer version of a presentation keeps your draft of it.
- Removing a picture, video or audio file names what uses it: drafts, earlier versions, masters, templates, presentations
  removed in the last 30 days, the brand's logo, themes, layouts, schedules and more. Removing a PowerPoint
  presentation keeps the pictures a designed copy still needs, and undo brings it back with its pictures.

**Known limits**
- Earlier versions of a designed presentation are not in backups (the published one and the draft are).
- A media file removed after the warning is deleted at once: Ctrl+Z brings back its entry, not the file.
- The slow growth of the main process's memory in long runs
  ([issue 13](https://github.com/scottmcintosh35/SanctuaryCue/issues/13)) is still open and was not worked on here.

**Tested** (one Windows 11 PC, simulated displays; no physical display was used):
- Lint 0 errors; unit tests 193 passed (3 new); QR, security and release-file tests passed; end-to-end tests 110 passed
  (11 new). The new ones make storage fail for real (transactions aborted, storage full), stop a restore half
  way and reload, and hold a publish open while editing, saving and closing.
- The installer and the portable copy built, hold exactly this version's files, and passed the release-file check. The
  unpacked app and the portable copy were started once; the installer was not run.
- Not tested: a restore on a second computer, a power cut or a failing disk, Microsoft PowerPoint, a real projector.
  No stress or endurance run was made for this release.

## 1.39.1: The console in small windows (21 December 2026)

A fix release for the console's header. Libraries, settings, layouts, presentations and backups from 1.39.0 (and
earlier) load unchanged. Nothing in the main process (`desktop/`) changed: display placement, display authorization,
the private-content routing and the Foldbacks' hidden start are as they were.

**Fixed**
- **The console fits small windows.** At 1280 × 720 the console was 1,883 pixels wide, so the whole window scrolled
  sideways and the right-hand panel and header buttons went off screen (also in 1.38.2 and 1.39.0). Now the header's
  buttons drop their words a step at a time, only as far as needed: first the buttons on the right, then the schedule
  buttons, then the title shrinks to ✝ and the schedule list narrows. *▶ Screens* keeps its words. If the buttons
  still don't fit, the header scrolls on its own; the page never does. It adjusts again when the window, the schedule
  name, the update button or Volunteer mode changes what fits.
- **Every header button has a name for screen readers and a tooltip.** Six icon-only buttons had none: calendar,
  search, rename, delete, undo and redo. Stream Overlay, Export and Import gained icons (📡 📤 📥), shown when their
  words are hidden.

**Tests**
- The end-to-end check that a background video carries on between slides that share it now says what the video was
  doing when it fails (paused, position, how much had loaded, errors). It failed once on a stalled GitHub runner
  during the 1.39.0 release and passed when run again. The check itself is unchanged.

**Tested** (one Windows 11 PC, simulated displays; no physical display was used):
- Lint 0 errors; unit tests 190 passed; end-to-end tests 99 passed (1 new: the console at 1280 × 720, 1366 × 768,
  1366 × 768 at 125% scaling and 1920 × 1080).
  Before the fix the console measured 1,883 pixels wide at 1280 × 720 and 1,391 at 1366 × 768; screenshots of
  the fix were checked at all four sizes.
- The installer and the portable copy built, and the release-file check passed on them.
- No stress test was run for this release: it changes only the console's header (`app.css`, `screens.js`) and one
  test. Memory, outputs and presentations are as in 1.39.0.

## 1.39.0: Presentation Designer (20 December 2026)

Design slides of your own. Libraries, settings, layouts and backups from 1.38.2 (and earlier) load unchanged;
words-only and PowerPoint presentations are as they were. Designed presentations are kept in their own database, so
the library file stays small. The main process gained one call, for saving pictures and PDFs; display placement,
display authorization, the private-content routing and the Foldbacks' hidden start are unchanged.

**Added**
- **✦ Presentation Designer.** *＋ New designed presentation* on the Presentations tab. Slides on the left
  (multi-select, drag to reorder, duplicate, hide, sections), the canvas in the middle (zoom, pan, snap, guides, grid,
  safe area), properties and layers on the right, speaker notes underneath, undo and redo.
- **Elements:** text with rich formatting (bold, italic, underline, colour, size, font, case, alignment, lists),
  Scripture and its reference (filled from your Bibles), pictures, videos, shapes, lines and arrows, 10 decorative
  shapes, QR codes, the logo, a clock and a countdown. Words are kept as structured text, never as HTML; pasting
  brings plain words.
- **Masters and placeholders:** each slide uses a master for its background and its title, body, Scripture and logo
  places; changing a master changes every slide using it, except what was moved or changed on a slide.
- **Backgrounds:** colour, gradient, picture or video (muted and looping by default) with fit, focus, blur,
  brightness, opacity and dim. A background video shared by the next slide carries on without starting again.
- **20 original templates** in your brand kit's colours and fonts, and your own (⋯ → *Use as a template*).
- **Transitions and timing:** cut, fade, dissolve, or a push left, right, up or down, for a slide or the whole
  presentation; each slide can move on by itself; after the last slide it stops, starts again or goes back to the
  first.
- **Drafts, publishing and versions:** changes are a draft, saved as you go; the screens show the published version
  until *✓ Publish*, also while it is live, when the slide showing updates in place. A deleted live slide stays up until
  you move on, and the slide strip says so. The last 10 published versions can be opened as a draft. A removed
  presentation's data is kept 30 days.
- **Private notes:** speaker notes reach only the Foldbacks and confidence outputs allowed private content. The
  livestream and OBS show a designed slide's words only.
- **Export and exchange:** a `.sancuepres` file with its pictures and videos (opens by double-click, drag or Import);
  PDF, one page a slide; PNG or JPEG pictures. Pictures and PDFs are drawn as the screens draw them and saved from a
  hidden window with scripts off that can load nothing but the slides' own files. Schedule files carry designed
  presentations; backups include them.
- **Library:** search covers words on every slide and tags; show only designed ones, favourites, those used in the
  last 30 days, or a folder. *✦* on a words-only or PowerPoint presentation makes a designed copy (PowerPoint slides
  stay pictures). The slide strip shows designed slides as they look, drawing only those in sight. Removing a picture
  or video says which designed presentations use it.
- **Sunday ✓ Check** lists a designed presentation's missing pictures and videos, all-hidden slides, fonts this PC
  doesn't have, and unpublished drafts.
- **Stress test:** a designed presentation of 40 slides (pictures, a video background, pushes) goes live through the
  run and is edited and published while live (`--no-presentations` leaves it out).

**Fixed**
- At small window sizes the console's sideways scrollbar showed through underneath the Presentation and Layout
  Designers; it is now hidden while either is open.

**Not in this release:** element entrance and exit animations; editable PowerPoint content.

**Tested** (one Windows 11 PC, simulated displays; no physical display was used):
- Lint 0 errors; unit tests 190 passed (10 new); QR and release-file tests passed; security tests 37 unit and 10
  end-to-end passed; end-to-end tests 98 passed (8 new, for designed presentations).
- 500 slides: the designer opens in about 0.5 s, moving to the next slide takes about 10 ms, an edit about 4 ms, and
  the slide strip draws only the 12 slides in sight. The designer keeps every control in reach at 1280 × 720,
  1366 × 768 (also at 125 %) and 1920 × 1080.
- PNG and PDF exports checked by eye: as the screens draw them, PDF with one page a slide and no speaker notes.
- The installer and the portable copy built, and the release-file check passed on them.
- Stress tests, six outputs, three simulated network cameras, recording and five remote clients. With a presentation,
  a designed one of 40 slides went live every few minutes and was edited and published while live. Designed-slide
  views stayed flat (at most 22 in the console, 1 on an output), outputs flat (0.1–0.3 MB an hour), main-process
  event-loop p99 under 9 ms, no errors.

  | Run | All checks | All processes after warm-up |
  |---|---|---|
  | 60 min, with a designed presentation | 29 passed | −4 MB an hour |
  | 60 min, without (`--no-presentations`) | 27 of 28 passed | 234 MB an hour, **not passed** (limit 200) |
  | **4 hours**, with a designed presentation | **29 passed** | 101 MB an hour |

- The 60-minute run without a presentation grew 233 MB an hour in its first half and 41 in its second, mostly in the
  Worship Presentation output and the graphics process, with no designed presentation in the run. As in 1.38.2, the
  60-minute figures swing widely between runs. Over four hours the growth was 192 then 71 MB an hour by half; the
  main process grew about 30 MB an hour outside JavaScript, as before
  ([issue #13](https://github.com/scottmcintosh35/SanctuaryCue/issues/13)).
- An eight-hour run was not done for this release.

## 1.38.2: Performance and stability (20 December 2026)

A fix release for screen layouts: how they let go of videos, previews and timers. One new setting, off by default.
Libraries, settings, layouts and backups from 1.38.1 (and earlier) load unchanged. Nothing in the main process
(`desktop/`) changed: display placement, display authorization, the private-content routing and the Foldbacks'
hidden start are as they were.

**Fixed**
- **A video shown twice no longer piles up frame callbacks.** Each element drawing a shared video keeps at most one
  frame callback and one back-up timer waiting, and cancels both when it stops: when it is handed the video, deleted,
  hidden, replaced, or its view is closed. In 1.38.1 a back-up timer that fired first left the frame callback waiting
  and asked for another. A paused video is drawn once (and again after a seek), not 25 times a second.
- **Videos are let go.** A video or background video whose element goes is paused and unloaded, so its decoder is
  freed straight away. Camera feeds are left alone.
- **Previews are let go.** The Display Manager now releases its preview in one place, on every close, reopen, change
  of output, add, duplicate, delete, draft preview and redraw. Before, several of these dropped the old preview while
  it kept running. A layout view whose part of the page is removed without being closed now cleans itself up, and the
  standard stage stops its timer and size observer when closed.
- **The last background wins.** Choosing backgrounds quickly (A, then B, then A again while they load) shows only the
  last one, once, with the fit chosen last. A missing file followed by a real one, or the other way round, ends on the
  last choice.

**Added**
- **Countdowns on livestream outputs.** A countdown element on the live timer has *Show the timer on livestream outputs
  too* (off by default). It affects only a livestream output's layout. The Stream window's and the OBS Browser Source's
  own stage still show no timer, and Output off and Privacy Lock still hide it.

**Tested** (one Windows 11 PC, simulated displays; no physical display was used):
- Lint 0 errors; unit tests 180 passed (2 new); QR and release-file tests passed; security tests 37 unit and 10
  end-to-end passed; end-to-end tests 90 passed (4 new, each failing on 1.38.1).
- The installer and the portable copy built, and the release-file check passed on them.
- Stress tests, six outputs (layouts on three), compared with 1.38.1 on the same PC. The layout counters added in this
  release (views, frame callbacks, back-up timers) stayed flat in every run: 3 views, no callbacks left waiting; with
  one video shown twice, at most 2 (one per copy). Output windows flat (0–1 MB an hour), CPU about 1.2 % of the
  computer, main-process event-loop p99 under 2 ms.

  | Run | 1.38.1 | 1.38.2 |
  |---|---|---|
  | 60 min, with layouts: all processes | 209 MB an hour, **not passed** (limit 200) | 329 MB an hour, **not passed** |
  | 60 min, without layouts | 193 MB an hour, passed | 121 MB an hour, passed |
  | 30 min, one video shown twice | — | 134 MB an hour, passed |
  | **4 hours**, with layouts | — | **117 MB an hour, all checks passed** |

- **Not fixed: memory still grows during a long run.** The 60-minute figures swing widely between runs of the same
  code (one process went from +232 to −206 MB an hour between halves), so they do not show a regression or an
  improvement. A memory trace taken in a separate run found:
  - The console window's process (shared with the Production, Output and Stream windows) keeps its own memory flat
    after five minutes (559–609 MB). Its JavaScript heap and DOM do not grow.
  - What grows there is Chromium's cache of decoded pictures, held with the graphics process: about 210 MB in 55 min,
    with drops when Chromium trims it. Over four hours the console process went from 873 to 1,063 MB, then back to 983.
  - The main process grows a steady 30 MB an hour, outside JavaScript
    ([issue #13](https://github.com/scottmcintosh35/SanctuaryCue/issues/13)); this release does not change it.
  - An eight-hour run was not done for this release.

## 1.38.1: Layout Designer reliability (19 December 2026)

A fix release for screen layouts. No new features; libraries, settings, layouts and backups from 1.38.0 (and earlier)
load unchanged. Nothing in the main process (`desktop/`) changed: display placement, display authorization, the
private-content routing and the Foldbacks' hidden start from 1.37.0–1.37.4 are as they were.

**Fixed**
- **Pictures and videos in previews.** The designer's canvas and the Display Manager's preview never showed a
  picture or video element: the preview's content key ends in `|p`, which the check for a media file still being the
  one asked for didn't expect. Each media request now carries a token; an answer for an earlier choice is dropped, so
  quick changes end on the last one, shown once. A file the media store can't give is said ("Missing picture") rather
  than left blank.
- **Black covers every audience layout.** The global Black didn't cover a layout on an output showing its own item
  (a lobby loop), as the user guide says it does. Black and Output off now hide every audience output's layout and
  black its stage, own item included (a camera's black too). Livestream outputs are unchanged: Output off covers
  them, Privacy Lock replaces the whole layout, Black removes their words as the Stream window's.
- **Changes show at once.** A picture's, video's or logo's fit, a video's looping, QR colours, ticker speed and size,
  the lower-third accent, sermon-notes size and pagination, and the theme's font and colour (for text left on the
  theme) didn't update until something else changed. Fit and looping now change in place, without loading the file
  again or restarting the video; the others redraw only that element.
- **A video shown twice.** Two elements showing one video share its decoder. When the decoding element was deleted,
  replaced or hidden, the other froze. The video now moves to the other element, playing where it was; a view that is
  closed lets go of its videos and stops drawing frames.
- **The output's switches inside its layout.** A countdown on the live timer now shows only where the timer may be
  shown (the operator's *Show on output* and the output's *Timer* switch on audience and livestream outputs; a
  confidence monitor's own *Timer* switch). *Words* off also empties *Next slide*. Logo elements follow the output's
  *Logo* switch, and an output showing its own item keeps its logo element. Countdowns to a time or a slide's own
  countdown, static text and announcements' own text are unchanged.
- **Confidence monitors keep the words** when the operator clears them, as the standard Foldback does.

**Tested** (one Windows 11 PC, simulated displays; no physical display was used):
- Lint 0 errors; unit tests 178 passed (5 new); QR and release-file tests passed; security tests 37 unit and 10
  end-to-end passed; end-to-end tests 86 passed (3 new, each failing on 1.38.0).
- The installer and the portable copy built, and the release-file check passed on them.
- 60-minute stress test, six outputs with layouts: 26 of 27 checks passed. **Not passed:** total memory of all
  processes grew 236 MB an hour after warm-up (limit 200; 1.38.0's run: 86), almost all in the first half hour
  (398 MB an hour, mostly the console window), 83 MB an hour in the second half. The six output windows were flat
  (0.3 MB an hour, 496 elements throughout); no errors. One run only: a regression is not ruled out
  ([issue #13](https://github.com/scottmcintosh35/SanctuaryCue/issues/13) tracks memory over long runs).

## 1.38.0: Screen layouts, the Layout Designer (19 December 2026)

A feature release: a visual designer for what each output shows. Outputs that aren't given a layout draw themselves
exactly as in 1.37.4. Tested with **simulated** displays only; the checks on real monitors are in
[the release checklist](docs/RELEASE_CHECKLIST.md) (§5, "Screen layouts (1.38)").

### Added: screen layouts and the Layout Designer
- **▦ Layouts** in the header (also **Themes → ▦ Screen layouts…** and each output's **Layout** in the Display Manager)
  opens the **Layout Designer**: elements, templates and saved layouts on the left with search; the canvas at the
  layout's exact shape in the middle (select, drag, resize, rotate, zoom and pan, grid, safe area, smart guides);
  properties and layers on the right. Usable at 1280 × 720 and 1366 × 768 and with Windows scaling.
- **21 elements:** lyrics, Scripture text, reference and translation, custom text (with `{item}`, `{next}`, `{info}`,
  `{church}`, `{plan}`, `{date}`), picture, video, live camera, logo, countdown, clock, lower third, shape,
  announcement, ticker, current slide, next slide, sermon notes, stage messages, chords and QR code. They follow the
  live service (nothing is copied into the layout), reuse the screens' own drawing, pictures, videos and cameras, and
  words fit their box between a largest and smallest size.
- **Editing:** multi-select, copy and paste, duplicate, undo and redo, snapping to the grid and to other elements,
  align and distribute, exact position and size, keep proportions, groups, nudging by a pixel or a grid step, layers
  (order, rename, lock, hide). Keys: Ctrl+Z, Ctrl+Y, Ctrl+C, Ctrl+V, Ctrl+D, Delete, arrows, Shift+arrows, Ctrl+A,
  Ctrl+G. They never act in a text field, and with nothing selected the live keys keep running the service.
- **16 original templates**, all editable copies: Classic Worship, Modern Worship, Scripture Focus, Minimalist
  Worship, Livestream Lower Third, Sermon Title, Pastor Confidence, Choir Monitor, Band Monitor, Lobby Announcements,
  Nursery Display, Pre-service Countdown, Side-by-Side Camera and Lyrics, Full Camera Overlay, Vertical Display and
  Ultra-Wide Display.
- **Drafts and Apply to Live:** every change is a draft, saved as you go; the screens change only on **✓ Apply to
  Live**. Discard draft; the last five applied versions can be restored as a draft.
- **Per output:** each output (Output, Alternate output, Foldback, Foldback 2 and every output of the church's own)
  draws itself as before or shows a layout; several outputs can share one, and different outputs show different
  layouts at once. The Display Manager chooses, creates, duplicates, previews (the draft, without changing the
  screen) and reverts, warns when a layout's shape differs from the output's and makes a copy in its shape.
- **Files:** `.sclayout` export and import (documented format, checked before anything is added, without display or
  output assignments); missing pictures, videos and fonts are named. Layouts are part of the library: autosaved, in
  every backup and restore.

### Privacy: nothing from 1.37.0–1.37.4 changes
- Only published layouts reach the screens, as a public copy per kind of output that has had sermon notes and stage
  messages removed for audience and livestream outputs, then through the same public filter (`outScrub`) as the rest
  of the live state. A layout that names a private element for an audience output, or a malformed layout put straight
  into the library, still shows nothing private there.
- Private elements draw only on confidence monitors, from the private part the main process sends a window that may
  be seen where it is; display authorization, the Foldbacks' hidden start, display recovery and group copies are
  unchanged (no change in the main process).
- **Privacy Lock** replaces a livestream output's whole layout, cameras and background included, with the privacy
  screen. **Black** and **Output: OFF** win over every element. Previews never show private content.

### Not changed
- Outputs without a layout, the Stream window and the OBS page (no layouts there; use a Livestream output), cameras,
  recording, the remotes, libraries, backups and display settings.
- The main process's memory outside JavaScript is still tracked in issue
  [#13](https://github.com/scottmcintosh35/SanctuaryCue/issues/13).

### Tests
All on one Windows 11 PC with simulated displays.

- ESLint: 0 errors (2 earlier warnings in `tests/stress.mjs`). Unit tests: **173 passed** (151 in 1.37.4; 22 new in
  `layouts-model` and `layouts-editing`). QR tests pass. `test:security`: 37 unit and 10 end-to-end passed.
  `test:release`: passed. Build (`electron-builder --win --dir`): succeeded.
- End-to-end tests: **83 passed** (76 in 1.37.4). Seven new "layout designer: …" tests: opening it (header, Display
  Manager, Themes; 1280 × 720, 1366 × 768, 125% scaling); editing with the mouse, keys and layers, kept after a
  reload; layouts on several outputs, a draft during the service kept off the screens until Apply to Live, preview
  and revert; private elements and a malformed layout; Privacy Lock; a display change and a crashed output; backup,
  restore, export and import; a Foldback with a Pastor layout opened without the operator's monitor stays hidden
  and is sent nothing private. "library migrations" now expects `layoutId: ''` on a 1.37 library's outputs.
- Stress: `npm run test:stress -- --minutes 60 --outputs 6`: **every check PASS** (27), with screen layouts on three of
  the six outputs and one layout edited and applied again every ten cycles (about 77 times): the outputs' memory
  0.2 MB an hour (109 MB, all six), their elements steady (496 → 496), the console answered in at most 184 ms while
  an output was blocked, no errors.

### Known limitations
- Resizing a rotated element by its handles can drift a few pixels at large angles (typed sizes are exact).
- No layouts on the Stream window or the OBS page; cameras show a placeholder while designing.
- Groups are one level deep; several selected elements are aligned, spaced and sized numerically, not resized together.

## 1.37.4: Foldback windows follow the operator's monitor rules (19 December 2026)

A small targeted fix: no new features. Tested with **simulated** displays only; the check on real monitors is in
[the release checklist](docs/RELEASE_CHECKLIST.md) (§5, "Foldback (1.37.4)").

### Fixed: Foldback and Foldback 2 could open on a projector Windows made primary
- 1.37.3 kept the church's own private outputs off a projector that Windows made primary, but the built-in **Foldback**
  and **Foldback 2** still opened by an older route: a Foldback with no display of its own was given a place on
  whichever display Windows called primary, and shown at once. **With the operator's monitor unplugged and the projector
  made primary, opening the screens showed both Foldbacks on the projector** (the new end-to-end test shows it with
  1.37.3).
- They now open the way the church's own private outputs do: **hidden first**, placed only on a display set for **The
  operator** that SanctuaryCue is sure of and that is confirmed, and shown once their page is ready only if they may be
  seen where they are. With no such display they stay hidden, and come back as windows when the operator's monitor is
  back.
- Pressing **▶ Screens** or *Open / move* with a Foldback already open no longer brings it to the front from the
  console (that would show a hidden window); the main process places it instead. A private output's window shown by
  anything where it may not be is hidden again at once.
- Sermon notes, stage messages and speaker notes are sent to a private output's window only while it may be seen where
  it is, and sent again when it is shown, for the church's own outputs and the Foldbacks alike.

### Not changed
- Output and Alternate output, display recovery, groups, recording, the remotes, OBS, cameras, libraries, backups and
  display settings are unchanged.
- The main process's memory outside JavaScript (1.37.3, "Investigated") is still being looked into, as its own
  issue: [#13](https://github.com/scottmcintosh35/SanctuaryCue/issues/13).

### Tests
All on one Windows 11 PC with simulated displays.

- ESLint: 0 errors. Unit tests: 151 passed.
- End-to-end tests: **76 passed** (75 in 1.37.3). New: "displays 1.37.4…": with the operator's monitor unplugged and a
  projector made primary, Foldback and Foldback 2 are opened, sent live content with a stage message, asked for again
  from the console and placed again: neither is shown for a moment anywhere nor sent private content; when the
  operator's monitor is back, both are windows on it and are sent their private content. With 1.37.3 the test fails
  (both Foldbacks are shown on the projector); without the private-content check it fails too.
- QR, release-file and security tests (9 passed): passed. No stress or endurance run: nothing on the paths they measure
  changed beyond the check before sending private content.

## 1.37.3: the operator's monitor, group copies, deep content (19 December 2026)

A targeted reliability update: no new features. Tested with **simulated** displays only; the checks on real monitors
are in [the release checklist](docs/RELEASE_CHECKLIST.md) (§5, "Private outputs (1.37.3)").

### Fixed: private outputs could fall back onto a projector Windows made primary
- A pastor, confidence or livestream output with no display of its own opens as a window on the operator's monitor.
  Until now "the operator's monitor" was whichever display Windows called primary. **When the operator's monitor was
  unplugged (or a laptop lid closed), Windows made another display primary, often the projector, and the private
  window went onto the projector.** The end-to-end test shows it with the 1.37.2 rule.
- Now a private window falls back only to a display set for **The operator** (Display Manager → *May show*) that
  SanctuaryCue is sure of and that is confirmed: an identical monitor that was renumbered or moved does not count until
  it is confirmed again. With none, private outputs that have no display of their own are **hidden**, and come back as
  a window when the operator's monitor is back.
- The first time 1.37.3 starts, the monitor the console is on is set for the operator, only if SanctuaryCue can be
  sure it is the operator's (it is the primary display, SanctuaryCue is sure which display it is, and no output, group
  or Auto choice uses it). Otherwise none is set, and the Display Manager and the Sunday check say so.

### Fixed: group copies stayed hidden
- A private output shown on a group of displays has a copy window on each further display. A copy hidden for safety
  (the computer slept, a resolution changed) was shown again only if it had to be moved, so a copy whose display came
  back where it was **stayed dark**. It is now shown again once its display is back, through the same checks as every
  private window: never a copy that is closing, whose display is no longer set for it, or that would be on another
  display.

### Fixed: deeply nested content in what public screens are sent
- The scrub that removes sermon notes, stage messages and speaker notes stopped at 12 levels and passed anything deeper
  through **unfiltered**. Anything deeper than 16 levels, and anything that contains itself, is now dropped. What the
  console sends is far shallower, so nothing is dropped in normal use.

### Investigated: the main process's memory outside JavaScript
- 1.37.1 and 1.37.2's long runs showed it growing 20–40 MB an hour. A new probe (`npx electron tests/memory-probe.cjs`)
  repeats, one at a time in a bare Electron main process, what the stress test does over and over there, and measures
  it before and after a full garbage collection:

  | Repeated | Grew | Repeated again |
  |---|---|---|
  | 150 windows opened, loaded and closed | +10 MB | about 0, then +2 MB: warm-up |
  | 4,000 HTTP requests (the phone remote, the OBS page) | +40 MB | +10, +16, +3 MB, then all of it given back (−57 MB) a little later: memory freed late, not kept |
  | 27,000 camera-sized pictures (250 KB) sent to a window and answered | +21 MB | −8, +7, +2, −2, +3 MB: levels off around the same size |
  | 200 child processes started and ended (FFmpeg) | −1 MB | |
  | 30 s idle | −2 MB | |

- None of them keeps growing on its own, so the growth in the full app is not one of these leaking.
- **Not solved.** Over eight hours the main process's memory outside JavaScript grew about 32 MB an hour, at the same
  rate in both halves (33, then 31 MB an hour), from 263 to 460 MB; its JavaScript stayed at 7–8 MB. The console
  window's memory outside JavaScript grew 37 MB an hour (its JavaScript memory did not). All of SanctuaryCue grew 39 MB an
  hour, about 160 MB over a four-hour Sunday, within the test's limit. The cause is not found; it is not in what the
  probe repeats on its own, and is left for a later release. No limit was raised.

### Upgrading
- From 1.37.2: the operator's monitor is set once (logged). If it can't be, private outputs that have no display of
  their own stay hidden until you set your monitor's *May show* to *The operator*.
- Libraries, backups, schedules, display settings, OBS, cameras, remotes, Stream Deck and Companion are unchanged.
  `displays.json` gains `op`; 1.37.2 reads it and ignores it, and keeps the operator setting.

### Tests
All on one Windows 11 PC with simulated displays, cameras and disks.

- ESLint: 0 errors. Unit tests: 151 passed (145 in 1.37.2). New: `display-operator` (5: Windows makes the projector
  primary; a second operator display; an identical operator monitor that moved; the operator's monitor set once and
  when it is not; `op` in displays.json), `outputs` (content past the depth limit and loops dropped; private notes at
  every depth).
- End-to-end tests: **75 passed** (74 in 1.37.2). New: "displays 1.37.3…": the operator's monitor unplugged with a
  projector made primary (hidden at once, still hidden after the displays settle and after placing again, never on the
  projector, the log and the Display Manager say why, back as a window when the monitor returns); a guard-hidden group
  copy shown again; a copy whose display is no longer set for it, or that is closing, never shown; the live state's
  depth. With 1.37.2's rule the projector check fails (the window is shown on the projector); without the copy fix the
  copy check fails.
- QR, release-file and security tests (9 passed): passed.
- The eight-hour endurance test (`npm run test:endurance`: 480 minutes, six outputs, three network cameras and a local
  one, five remotes, recording, a low disk): **27 of 27 passed**. 6,161 cycles; every output stayed open; event-loop
  delay p99 at most 6.9 ms; remotes p95 at most 12 ms with no errors; cameras all delivered; FFmpeg at most one per
  camera and none left; recording kept and stopped cleanly on a low disk; no errors in the log or the console. Memory:
  see "Investigated" above.

## 1.37.2: private displays by permission, whole-window checks (18 December 2026)

A hardening release: no new features. Everything below was tested with **simulated** displays, cameras and disks only;
no physical monitor, projector, dock or camera was used. The hardware checks still to do are in
[the release checklist](docs/RELEASE_CHECKLIST.md) (§5, "Private outputs (1.37.2)").

### Fixed: a private output could move to another confirmed display
- In 1.37.1, a confidence, pastor or livestream output on **Auto** whose display was unplugged could be put on another
  display the operator had confirmed, **a public projector included**: confirming a display (saying which one it is)
  counted as permission to show private content on it.
- Now each display says **what it may show** (Display Manager → *May show*): audience screens only, confidence
  monitors, the livestream, or the operator. A private output goes full screen only on a confirmed display set for its
  kind. Choosing a display or group for an output sets it, so most churches don't need to touch it.
- **A private output on Auto keeps its display and is never moved to another one by itself.** Its display unplugged, it
  is a window on the operator's monitor (or hidden), whatever else is free. Audience outputs on Auto leave private
  displays alone.

### Fixed: private windows checked as a whole
- 1.37.1 judged a private window by its centre, so a window half over a projector counted as on the operator's monitor,
  and a window (not full screen) could be dragged onto any display. Now the whole window is checked: if more than a few
  pixels of it are on a display it may not be on (dragged, resized, left full screen at a size reaching another display,
  or moved by Windows), it is hidden at once and put back on the operator's monitor. Displays set for the operator
  count as the operator's own.
- A private output with its own size larger than the operator's monitor opens scaled down to fit it, instead of
  reaching the next display.
- **Delayed checks no longer show a window that should stay hidden.** In 1.37.1, if a private output was set to *Hide
  it until it comes back*, or was closing, while a show-again check was pending, the check could show it. Each check now
  belongs to one placement and re-checks everything at the moment it shows the window.

### Fixed: speaker notes in nested slides
- The Alternate output showing its own item, and outputs showing their own item (Lobby Announcements), were sent the
  whole slide, **PowerPoint speaker notes included** (not drawn, but in what the window received). What public screens
  are sent is now built from an explicit list of the slide fields screens draw, and then scrubbed of sermon notes, stage
  messages and speaker notes at any depth. Confidence monitors still get theirs, from the main process.
- **Choir Monitor** now shows no stage messages, as its description always said (it showed them). A Choir Monitor made
  in 1.37.0 or 1.37.1 is corrected once; switch stage messages back on in its settings if you want them.

### Investigated
- **The network camera back-pressure test that failed once in 1.37.1 (6 pictures counted against 5).** Not a defect:
  the gate never had more than 2 + 3 pictures unanswered; the test counted every picture *sent*, including one sent
  and answered normally just before the page froze. The gate now records its peak of unanswered pictures, the test
  checks that peak and "sent minus answered" (the limit is unchanged), and a unit test reproduces the race and runs
  50 randomized sequences.
- **FFmpeg during a low-disk recording stop.** The check "at most one FFmpeg per network camera" counted every program
  SanctuaryCue runs, so the FFmpeg copying the stopped recording to MP4 looked like a fourth camera. The stress test
  now counts camera FFmpeg by their own process ids, and the MP4 copies apart. A real problem was next to it: that copy
  needs as much free space again as the recording, on a disk just found nearly full. It is no longer started without
  room for it (the MKV is kept, and the log says why).
- **Memory growth in long runs.** In the 1.37.1 four-hour test, memory grew 164 MB an hour in the first half after
  warm-up and **fell** 38 MB an hour in the second (graphics process +55 → −79, the windows' renderer +74 → +18): caches
  filling, then levelling off. The main process's memory outside JavaScript kept growing (about 38 → 26 MB an hour, its
  JavaScript heap flat at 7 MB); the cause is not found yet. The stress report now shows each half separately and the
  main process's Buffer memory, to narrow it down.
- `npm run test:endurance`: an optional eight-hour run with six outputs.

### Upgrading
- From 1.37.1: each display gets the use it had (set once, logged). A display used by both a public and a private
  output gets none: its private output opens as a window until you set *May show*.
- Libraries, backups, schedules, remotes, control links, OBS, Stream Deck and Companion are unchanged. `displays.json`
  gains `use`, `auth` and `authUses`. 1.37.1 can read it; it drops the uses when it saves, and going forward to 1.37.2
  again sets them once more from how the displays are used (a *May show* chosen by hand in between is lost).

### Tests
All of these ran on one Windows 11 PC with **simulated** displays (Windows' list of displays replaced by made-up ones,
full screen and window positions pretended), simulated cameras and a simulated low disk. They show the logic does the
right thing; they cannot show what a graphics driver, a dock or Windows' own window placement does with real monitors.

- ESLint: 0 errors (2 old warnings in `tests/stress.mjs`).
- Unit tests: 145 passed (133 in 1.37.1). New: `display-auth` (8: a private Auto output losing its display while a
  confirmed public display is free; another authorized display not taken; confirmed is not authorized; audience Auto;
  a window on a public display; a window spanning the operator's and a public display, the border tolerance, a
  full-screen window larger than its display; operator displays; the migration, its downgrade path), `outputs` (nested
  presentation payloads; Choir Monitor), `frame-gate` (the 1.37.1 e2e race reproduced; 50 randomized sequences).
- End-to-end tests: 74 (73 in 1.37.1). Full run: 73 passed, 1 failed: the library migration test compared each output
  exactly, and 1.37.2 adds the `pv: 2` marker; the test now expects it and passes. New: "displays 1.37.2…" (a private
  Auto output losing its display while a confirmed public display is free; dragged onto, and spanning, a public
  display; a delayed show while the output is set to stay hidden, and while it closes; this test fails without the
  delayed-show fix). The 1.37.1 display tests now space the simulated displays apart (a real window made full screen
  on a simulated display takes the real monitor's size) and set *May show*. The camera back-pressure test passed.
- QR, release-file and security tests (9 passed): all passed.
- Local build (installer and portable), SBOM, checksums and `verify-release`: passed. CI on the pull request (build,
  review, CodeQL): passed.
- Stress test, 60 minutes, six outputs of the church's own: 26 of 27 checks passed. **One CHECK: all of SanctuaryCue's
  memory grew 223 MB an hour after warm-up** (limit 200; 1.37.1's 60-minute six-output run: 152). By half it was +676
  then −254 MB an hour (graphics process +277 → −212, console +311 → −61): caches filling in a short run, not a steady
  climb. The limit was not raised.
- Stress test, four hours, six outputs: **27 of 27 checks passed**; all memory 34 MB an hour after warm-up (3796 →
  4059 MB), by half +174 then −194 MB an hour; the six outputs flat (107 → 108 MB); 347 two-second output stalls with
  the console answering within 286 ms; cameras, recording, the low-disk stop and FFmpeg as expected.
- **Not explained:** the main process's memory outside JavaScript grew in both halves of the four-hour run (+38, then
  +22 MB an hour; 211 → 331 MB), with its JavaScript heap flat at 7 MB and its Buffers flat. 1.37.1 showed the same;
  about 100 MB over a three-hour service. Not a release blocker for a computer restarted between services, but not
  found yet.
- Not run: the eight-hour `npm run test:endurance`.

## 1.37.1: reliability and privacy hardening for the Display Manager (18 December 2026)

A hardening release: no new features. Everything below was tested with **simulated** displays and cameras only; no
physical monitor, projector, dock or camera was used. The hardware checks still to do are in
[the release checklist](docs/RELEASE_CHECKLIST.md) (§5, "Private outputs").

### Fixed: private outputs fail closed
- **A confidence, pastor or livestream output (and the two Foldbacks) goes full screen only on a display you have
  confirmed**: one you chose for it or for a group, chose in the Displays dialog, or clicked **Confirm** on after
  Identify. On Auto it takes only a confirmed display; a display SanctuaryCue has only seen is never used for it.
  Until then it is a window on your monitor (or hidden, if you chose that).
- **Its display unplugged, a display added, a resolution change, sleep and wake**: a private output that is now full
  screen anywhere but its own display is **hidden in the same moment**, before the displays settle, then shown as a
  window on your monitor (or kept hidden) until its display is back. A window Windows moves by itself is caught the
  same way. Private windows are moved only while hidden and shown again only once they are where they belong.
- **Identical monitors** renumbered by Windows or swapped in its display settings: audience screens follow them by
  position, as in 1.37.0, but private outputs wait until you confirm which is which (they were placed by position).
- **A group deleted or a display forgotten during a service**: private outputs on it go to a window on your monitor
  instead of Auto (which could have chosen a room screen); a display taken out of a group goes dark at once.
- A Foldback set to a 1.36 display number is placed only if that display is confirmed.
- The Sunday check and Help say when a private output waits for a confirmed display, and why.

### Fixed: what each screen is sent
- **Sermon notes, stage messages and PowerPoint speaker notes are no longer sent to public screens at all.** Before,
  every screen received them and audience and livestream outputs only left them out when drawing. Now the live state
  sent to the screens has none of them; each confidence monitor gets its own private part from the main process, only
  what its switches allow (the choir monitor: neither; a confidence monitor: no sermon notes unless switched on).
- **The OBS Browser Source** received the live slide's PowerPoint speaker notes over the network. It no longer does.
- Privacy Lock, the phone remote, control links (Stream Deck / Companion), scenes, recordings and the OBS page work
  as before.

### Fixed: each output's own settings
- Written-down rules for what wins (User guide, "Output settings: which wins"): its own resolution, then its aspect
  ratio, then its item's; its theme over the item's (also for an output showing its own item, where the item's used
  to win); a livestream output's privacy screen keeps the output's shape (it was always 16:9).
- **Video controls** (play, pause, seek) no longer reach an output that shows its own item or its own theme's video;
  they still reach every screen showing the Output's video.
- **Words off** also keeps the words out of a camera layout's slide box.

### Improved: load estimate and diagnostics
- The estimate counts **every window that draws**: an output's copies on the other displays of its group, the Stream
  and Production windows, camera layers, each window's real resolution and its process. The Display Manager shows each
  output's windows, sizes, video and camera, processes and memory.

### Upgrading
- From 1.37.0: displays you had chosen, grouped, or that Auto was using stay confirmed. With identical monitors, a
  private output may open as a window once: click Identify, then *It is display N*.
- From 1.36: a Foldback on Auto, or on a display chosen in the old Displays dialog, opens as a window until you choose
  or confirm its display once.
- Libraries, backups, schedules, remotes, control links, OBS, Stream Deck and Companion are unchanged. `displays.json`
  gains `trust`, `lastId` and `confirmed`. 1.37.0 can read it but drops `lastId` and `confirmed` when it saves; after
  going back to 1.37.0 and forward again, confirm the displays of private outputs once more.

### Tests
All of these ran on one Windows 11 PC with simulated displays. **No test used real monitors, cables or a
docking station**: the display tests replace Windows' list of displays with made-up ones and pretend a window is
full screen. They show that the logic does the right thing; they cannot show what a particular graphics driver
does when a cable is pulled. Section 5 of `docs/RELEASE_CHECKLIST.md` is the check to do on real displays.

- ESLint: 0 errors (2 old warnings in `tests/stress.mjs`).
- Unit tests: 133 passed (119 in 1.37.0). New: `tests/unit/display-failclosed.test.mjs` (8: twins, renumbering,
  swapped identical monitors, unconfirmed Auto, deleted and empty groups, exposure, the move-away plan, the
  upgrade of old settings) and 6 in `outputs.test.mjs` (public payload never carries notes or stage messages,
  the private part per output, the settings precedence table, all 64 background/camera/logo/words layer
  combinations, camera layout with words off, which outputs follow the Output's video controls).
- End-to-end tests: 73 (69 in 1.37.0). The full run had 72 passed and 1 failed: the network camera
  back-pressure test counted 6 pictures against a limit of 5 under load. It passed when run again on its own,
  and nothing in 1.37.1 touches that code. New: a full-screen pastor monitor whose display is unplugged; a
  private Auto output meeting identical unconfirmed displays, identical monitors swapping places, a group
  changed and deleted during a service; public outputs never sent sermon notes, stage messages or speaker
  notes; each output keeping its own theme, aspect ratio and size and its own video controls.
- QR, release-file unit tests and the security tests (9 passed): all passed.
- A local build of the installer and portable app, SBOM and checksums: `scripts/verify-release.mjs` passed.
- Stress tests (simulated cameras, remotes and low disk; outputs as windows): **30 minutes with six outputs of the
  church's own: PASS** (27 of 27 measures; the six stayed open, their memory 107 → 108 MB, the console answered in at
  most 281 ms while an output was blocked). **Four hours: PASS** (23 of 23 measures; memory 95.6 MB an hour after
  warm-up, under the 200 MB limit and lower than the about 250 MB an hour seen with 1.36.0 and 1.37.0 in 60-minute
  runs; main process p99 at most 3.9 ms; at most one FFmpeg per network camera this time, none left over; no errors).
  The rise in memory comes from Chromium's renderer and GPU processes and is not fixed; one run passing the FFmpeg
  check does not mean the occasional trip during low-disk MKV → MP4 conversion is gone.

## 1.37.0: Professional Display Manager (17 December 2026)

### Added
- **Display Manager** (🖥 Displays → *Display Manager…*): the displays on this computer with names you give them
  ("Main projector", "Pastor screen"), their resolution, scaling, position and whether they are connected; the outputs;
  and the selected output's settings with a live preview. Names and assignments belong to the computer
  (`displays.json` in SanctuaryCue's settings folder) and are never in the library, backups or exports.
- **Outputs of your own**, as many as the computer can carry, from ten ready-made ones: Main Sanctuary, Alternate
  Audience, Choir Monitor, Pastor Monitor, Confidence Monitor, Livestream, Nursery, Overflow Room, Fellowship Hall and
  Lobby Announcements. Each has its own name, kind (audience screen, confidence monitor, livestream), theme, aspect
  ratio or its own resolution, layers (words, backgrounds, logo, alerts, timer), camera behind the words, and can be
  switched on or off, duplicated and deleted. An audience output can run its own item on a loop (lobby
  announcements) instead of the service. Confidence outputs have the foldback layouts and designer, with sermon notes
  and stage messages each switchable (off for a choir monitor).
- **Displays are recognised again** after Windows renumbers them (by name, size and position), and outputs follow
  them. **Identical monitors**: when two of the same model have both moved and SanctuaryCue can't tell them apart, it
  asks (Identify, then *It is display N*) and **never puts a confidence, pastor or livestream output on either until
  you confirm**.
- **Groups**: one output on several displays (two side projectors).
- **When a display is unplugged**, an output shows as a window on your monitor (as before) or, if you choose, stays
  hidden until its display is back.
- **Warnings** in the Display Manager and the Sunday check: a display that isn't connected (by the output's name),
  identical displays to confirm, two outputs on one display, and an estimate of when the computer may be at its limit.
- Each output of your own runs **in its own process**: a stuck one is reloaded after 15 s by itself while the main
  window keeps working, and comes back with the live slide (and the privacy screen first, under Privacy Lock).
  Diagnostics lists each by name with its memory and CPU.

### Fixed
- **Every camera could stop at once on Intel graphics.** Chromium's camera service crashed now and then inside the
  Intel graphics driver (about once in 200 camera starts in testing), and every camera picture stopped with it. The
  camera service no longer uses the graphics card for camera frames (a little more processor time per camera).
  Output windows of the church's own also stop their cameras before they close.

### Unchanged
- A church that never opens the Display Manager sees the same four screens, on the same displays, opened the same
  way. The Displays dialog works as before and shows display names. Remotes, control links (Stream Deck / Companion),
  scenes, recordings, the Stream window and the OBS page are unchanged.
- **Privacy Lock** covers every livestream output; sermon notes and stage messages never reach an audience or
  livestream output.
- A 1.36 library keeps its screen settings; a library saved by 1.37 still opens in 1.36 with its four screens.

### Tests
- Unit: 83 → 119 (display registry: renumbering, identical displays, replaced and moved displays; placement of many
  outputs, groups, sticky Auto, ambiguous displays and the load estimate; `displays.json`; outputs: migration twice,
  presets, validation and limits, layers, themes, sizes, own items, privacy).
- End to end: 63 → 69, with **simulated** displays (Electron's display list replaced inside the test's own app):
  several outputs in their own processes; a frozen output reloaded with Privacy Lock back first; displays renumbered,
  identical, unplugged, rearranged and confirmed, and a group; the Display Manager window; control links and the
  Sunday check with outputs open; a camera layer released with its output. Library fixtures from 1.36 and 1.37.
- `TRACEPROCS=1 node tests/e2e.mjs` names any of Chromium's helper processes that stopped during each test.
- Stress: `npm run test:stress -- --outputs N`. No physical displays were used for these tests; the hardware checks
  are in the release checklist.

## 1.36.0: production validation and performance (17 December 2026)

### Fixed
- **Camera pictures piled up with every cut (found by the new stress test).** Each cut or mix makes a new camera
  picture; the old one stayed in memory with its video and the live camera feed it was still playing, and the screens'
  diagnostics kept every camera video they had ever shown. With three cameras and a cut every few seconds the
  presentation windows grew by about 16,000 page elements a minute and their memory by 2 to 3 GB an hour, enough to
  slow or stop a long service. A picture taken off the screen now lets go of its feed within about 4 seconds; after
  the fix the stress test's element count and memory stay level.
- **A picture, drawing or audio file changed in SanctuaryCue was never backed up again.** Studio drawings, media and
  audio replaced in place keep their id, and the backup folder already had a sound file of that name, so the first
  version stayed in every backup. Changes are now remembered and sent again at the next backup (also when the size in
  the library differs from the backup's record), and counted as *replaced*, not as damage *repaired*.
- **Older backups called those files damaged.** A backup made before the change lists the earlier version's hash; it
  is now reported as *updated since* (in the restore list and before restoring), not damaged, and a restore brings
  back the newer version. Real damage is still damage.
- **Backup files could be sent outside a backup.** A file for a finished, replaced or made-up backup transaction was
  written anyway; it is now refused and nothing is written. A backup's repaired and replaced counts are now its own.
- **Links in the backup folder were followed.** A junction or symbolic link in `media/` or `bibles/`, or in place of
  them, was read and written through (a backup could write into the folder it pointed at, and a restore could read a
  file from outside). Links are now never followed, written, read or deleted; the backup says so, and the full check
  lists them.
- **"Restart and install" skipped the usual close.** The installer started first and SanctuaryCue's close was skipped,
  so no last backup was made and the installer could be replacing the app while a recording was still being saved.
  SanctuaryCue now closes the usual way (backup, recording finished) and the installer starts as the very last step.
- **A locked privacy screen could come back unlocked after a crash following hours with nothing changing** (an
  overnight vigil kept private): what a crash restores is now kept fresh while privacy is on.

### Added
- `npm run test:stress`: a production stress test that drives SanctuaryCue for as long as asked (four hours for a
  service) with simulated cameras, remotes, network loss and low disk, measures memory, CPU, timers, event listeners,
  camera pictures and response times, and reports PASS or CHECK for each measure.
- Diagnostics: a one-line summary for a long service; how quickly the main process answers (event-loop delay); timers,
  connections and programs in use; when the backup folder was last fully checked (also in the Backups window).
- The restore list says it is a quick check (every file is checked again before restoring).
- `docs/DISPLAY_MANAGER_IMPLEMENTATION.md`: the implementation plan for the Professional Display Manager (data
  models, migration, compatibility, work items and tests). Nothing of it is implemented in 1.36.

### Tests
- Unit: 76 → 83 (backup replaced files, links and junctions, the last full check; restart and install).
- End to end: 61 → 63: a backup test (changed picture, older backups, files outside a backup, links, full-check
  status) and a camera-picture test (many cuts, nothing left behind); the Privacy Lock test checks a quiet locked
  stream. The e2e and stress tests pick ports that are free: Windows can reserve whole port ranges (Hyper-V, WSL),
  and a test port picked there ended the run at once.
- Stress (`npm run test:stress -- --minutes N`, `--only cams,slides,…` for one action, `--snapshots` for heap
  snapshots): see `docs/DIAGNOSTICS.md`. Simulated sources only; it is not a test of any particular computer.

## 1.35.3: targeted reliability corrections (16 December 2026)

### Fixed
- **Backups trusted a file for its size.** A picture, video or audio file already in the backup folder was not copied
  again if its size matched, so a file damaged in place was never noticed, and the backup's file list then recorded
  the damaged file's checksum as correct. Files are now reused only if recorded and unchanged in size and time; each
  backup hashes up to 256 MB of them (all of them over a few backups) and copies damaged ones again from the library.
- **Backup file lists could point outside the backup folder.** A manifest naming `media/../../x` made the check
  before a restore read that file. Manifests and `checksums.json` are now checked: only `media/<name>` and
  `bibles/<name>`, no absolute paths, `..`, other folders or Windows device names. A list that fails is reported and
  not used.
- **A backup that was interrupted, or overlapped by another, could vouch for the wrong library.** Each backup is now a
  transaction: the library is staged beside today's and moved into place only when that backup commits; an older,
  repeated or abandoned commit is refused. Closing SanctuaryCue during a backup leaves the last finished one as it was.
- **"Complete" didn't mean healthy.** A backup with missing files was listed as complete. The restore list and the
  check before restoring now report the library and its files separately: healthy, incomplete, damaged, interrupted
  or unverified.
- **Network cameras: subscribing again could get past the picture limit.** Each new subscription forgot the pictures
  still on their way, so a stalled window that kept subscribing could be sent one more per subscription (301 in a
  five-minute simulation; now at most 5). Earlier pictures keep counting, and their late answers are kept apart.
- **Remote credentials: "encrypted" meant "Windows could encrypt".** If encrypting then failed, nothing was saved and
  the PIN and keys were still reported as encrypted. What was actually stored is reported now; a failure counts as
  not encrypted, and Strict security takes effect at once.
- **A remote settings file that couldn't be written was only logged.** A new PIN or key worked until SanctuaryCue
  closed, and then the old one worked again. Phone remote, the Sunday check and Diagnostics now say so.
- **Network camera passwords** are written to a temporary file and renamed; a failure no longer throws.

### Added
- 🛟 Backups → **Check the whole backup…**: every file hashed, every library checked, and what can be repaired copied
  again from the library.
- Diagnostics: stale camera answers and repeated subscriptions; whether the remote settings could be saved.
- `docs/DISPLAY_MANAGER_PLAN.md`: a review of the plan against 1.35.3 (still a proposal; nothing implemented).

### Tests
- Unit: 76 (66 in 1.35.2): same-size corruption and repair, the rolling check, manifest and path validation, health,
  transaction steps and interruptions, the full check; repeated subscriptions, stale answers, reloaded pages.
- End to end: backup repair, overlapping and abandoned backups, the full check, restore-list health, an invalid
  manifest; a stalled window subscribing 60 times; a second camera window closed; encryption failing, a settings file
  that can't be written, a camera password that can't be saved.

## 1.35.2: final technical hardening (16 December 2026)

### Fixed
- **Crash recovery after closing a screen.** Closing the Stream window or an Output marked SanctuaryCue as closed
  cleanly, so if the console then crashed, unlocked stream privacy was not turned back on at restart and the "go back
  to where you were" offer was skipped. Only the console's own close counts now.
- **Network cameras and a window that stops drawing.** Any answer from a window used to release the next picture,
  and every 2-second timeout sent another, so a frozen window collected pictures without limit. Pictures are now
  numbered and each answer must match one that was sent; at most two are unanswered; after 10 s the window is
  paused for that camera, probed, and picks up again when it answers.
- **Media storage that never answered.** A picture, video or audio write that the browser aborted (a full disk)
  left the import or backup waiting for ever; it is now an error with a plain message. A closed connection is opened
  again instead of failing for the rest of the session.
- **The library not being saved.** When the page storage is full, saving used to throw and the change was lost
  silently. Now the operator is told ("Changes are not being saved"), the last saved library stays intact, and it is
  saved again by itself once there is room.
- **Screens after a display change.** A full-screen Output whose projector was unplugged ended up over the
  console and stayed there. Screens now go back to their displays when a display is connected again, changes
  resolution or the computer wakes up; one whose display is gone becomes a window in the middle of the console
  monitor. A screen that stops responding for 15 s is reloaded when it has its own process.

### Added
- **Backups:** a manifest written last for each backup (the library's and every file's SHA-256), `checksums.json`
  for the media and Bible files, checking against it before a restore (damaged files named and not restored, an
  interrupted backup named as such), one backup operation at a time, recovery from interrupted writes and checksum
  updates, a free-space check and plain messages for a full, read-only or missing drive. Older backups still restore.
  See [docs/BACKUP_RECOVERY.md](docs/BACKUP_RECOVERY.md).
- **Remote credentials:** a warning in Phone remote, the Sunday check and Diagnostics when Windows can't encrypt
  the PIN and keys on this account, with how to fix it; an optional **Strict security** setting (Phone remote →
  Network) that then serves this computer only. See [docs/REMOTE_SECURITY.md](docs/REMOTE_SECURITY.md).
- **Sunday check:** a Library and backup step (saving, size, last backup).
- **Diagnostics:** Remote and security; library size and storage errors; camera answer times, late answers, paused
  windows and reconnect attempts; uptime, main-process memory, windows, displays, FFmpeg memory; configurable
  warning thresholds. See [docs/DIAGNOSTICS.md](docs/DIAGNOSTICS.md).
- **Imports:** size limits for text, JSON and XML files and for what a zip entry may unpack to; a zip that claims
  more than it holds is refused; replacing the library from a file shows both sizes and warns when the file has far
  less.
- **Privacy:** a clear warning in the Live cameras box when privacy is on but the room's screens (the Output) are
  still being recorded.

### Security hardening (no change for the operator)
- IPC: the app page is recognised with Node's `fileURLToPath` and platform path rules; registrations hold the window
  itself; every channel has an argument schema; payload checks count UTF-8 bytes, Maps and Sets, refuse cycles, deep
  nesting, too many values and unsupported kinds. A test fails if any call the app makes is refused.
- No PIN, key or camera password in the logs (checked over a whole test run).

### Developer
- `npm run test:unit` (a cross-platform runner), `test:qr`, `test:e2e`, `test:security`, `test:release`; `npm test`
  runs unit, QR and e2e. CI runs them as separate steps.
- New pure, unit-tested modules: `desktop/app-page.js`, `desktop/ipc-schema.js`, `desktop/frame-gate.js`,
  `desktop/backup-store.js`, `desktop/display-plan.js`.
- [docs/DISPLAY_MANAGER_PLAN.md](docs/DISPLAY_MANAGER_PLAN.md): a proposal for a future Display Manager (not built).

## Earlier releases

| Version | Highlights |
|---|---|
| 1.35.1 | Phone remote, Stream Deck / Companion and OBS: POST and keys in headers, encrypted PIN and keys; cameras and recording; library and backup checks; release SBOM and build provenance |
| 1.35.0 | Privacy Lock; separate keys for the phone remote, OBS and control links; recording and network camera reliability; library and backup safety |
| 1.34.1 | Scenes set up more of the service (which screens the Program goes to, and more) |
| 1.33.1 | Production window: fits its window, its dialogs come to the front |
| 1.32.0 | Live cameras and production: the Production window, layouts and scenes, stream sound, privacy and recording, network cameras, diagnostics |
| 1.27.0 | Scripture themes: ten ready-made looks for Bible passages |
| 1.26.0 | The code reorganised into smaller files by area (no visible change) |
