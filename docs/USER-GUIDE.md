# SanctuaryCue user guide

A standalone desktop app. It runs on its own, with no browser needed.

## Install
- **SanctuaryCue-Setup-_version_.exe** (from the [Releases page](https://github.com/scottmcintosh35/SanctuaryCue/releases/latest)): installer with Start-menu and desktop shortcuts. The installed app keeps itself up to date (see [Updates](#updates-and-the-diagnostic-log)).
- **SanctuaryCue-_version_-portable.exe**: runs without installing.

Windows SmartScreen may warn because the app isn't code-signed. Click **More info → Run anyway**. Each release lists SHA256 checksums in **SHA256SUMS.txt**, so you can check the download is the genuine file (`Get-FileHash` in PowerShell).

## Sunday setup
1. Connect the projector or TV as an **extended** display (Win+P → Extend).
2. **Screens & Livestream → 🖥 Displays** chooses where each screen goes: **Output** (projector), **Alternate output** (overflow room, lobby, side screens) and **Foldback** (confidence monitor for the platform and band). Each one can use Auto, a specific display, or a window. **Identify displays** shows a number on every monitor. **▶ Screens** opens them all. If a projector is unplugged or switched off during a service, its screen becomes a window on your monitor (instead of covering the main window); when it comes back, changes resolution, or the computer wakes from sleep, the screens go back to their displays by themselves and a message says what moved.
   - Alternate output can use its own theme, its own aspect ratio, and hide backgrounds, alerts, the logo or the timer. It can also show **its own item**: select it and click **➜ Alternate** (middle panel). It runs with the item's slide timer and loops; the purple **Alternate** bar under the Live preview has ◀ ▶ and **Copy the Output**.
   - **Foldback 2** is a second foldback with its own display, layout and options.
   - More screens than these four (a choir monitor, a livestream feed, the nursery, an overflow room, the lobby…), names for your displays, or one output on two projectors: **Display Manager…** in 🖥 Displays (see [Display Manager](#display-manager)).
   - Foldback layouts: current + next, current only (large), what the audience sees + next, or **My own layout**: **Design…** lets you drag and resize each part (current and next slide, clock, timer, stage message, sermon notes, audience view, key & tempo), or start from the Preacher, Band or Audience layouts. You can set the text size and turn the clock, timer, and song & section names on or off.
3. Build the **Schedule** (left) by dragging items up from the library along the bottom: **Songs, Scriptures, Media, Presentations, Themes**. Drag the bar above the library to resize it.
   - **Output: ON / OFF** (top of the Live panel) switches the projector off: it shows black while you keep working, and the console preview dims. Alternate output goes black too; Foldback keeps running and shows an OUTPUT OFF badge.
4. Before people arrive, click **Checks → ✓ Check this schedule** (see [Before the service](#before-the-service-check)).
5. Click a slide to send it live. With **Review before live** ticked, a click only *cues* the slide in the "Next up" preview. Press **Enter** or **Take live** to send it.

| Key | Action |
|---|---|
| → / Space / PageDown | Next slide (flows into the next schedule item) |
| ← / PageUp | Previous slide |
| Enter | Take the cued / next slide live |
| Esc | Clear all |
| F2 / F3 | Clear text / background |
| F4 | Logo screen |
| F6 | Brand mark in the corner |
| B | Fade to black |
| T | Start / pause the timer |
| Ctrl+K | Find anything |

## The tabs at the top
Since 1.47 the buttons at the top are in four tabs. Click a tab, then what you need; **Esc** or a click elsewhere closes the list, without touching the screens.

| Tab | What is in it |
|---|---|
| **Schedule** | ＋ New schedule · 📅 Calendar · ✎ Rename or change date · 💾 Save to a file · 📂 Open a file · 🖨 Run sheet · 🗑 Delete this schedule |
| **Checks** | ☀ Sunday check · ✓ Check this schedule (a red number on the tab: problems it found) |
| **Screens & Livestream** | 🖥 Displays · ▦ Layouts · 📡 Stream Overlay |
| **Tools** | 📱 Phone Remote · 📥 Import · 📤 Export · ⚙ Settings |

The list of schedules, 🔍, ↶ ↷, **▶ Screens** and **❓ Help** are always in view. Volunteer mode shows its few buttons side by side, without tabs.

## Display Manager
**🖥 Displays → Display Manager…** shows three columns:

- **Displays on this computer.** Each display Windows reports, with a name you can change ("Main projector", "Pastor screen", "Lobby TV"), its resolution, scaling, position, and what is on it. **Identify** shows each display's number and name on it for a few seconds. Displays you have used before but that are not connected now are listed under *Not connected now*; **Forget** removes one you will not use again. Names belong to this computer: they are not in your library, backups or exports.
- **Outputs.** The four screens (Output, Alternate output, Foldback, Foldback 2) and any outputs you add. **+ Add output…** offers ten ready-made ones: Main Sanctuary, Alternate Audience, Choir Monitor, Pastor Monitor, Confidence Monitor, Livestream, Nursery, Overflow Room, Fellowship Hall and Lobby Announcements. A green dot means it is open now. **▶ Open screens** opens every output that is switched on; **■ Close** closes them all.
- **The selected output.** Its name; its kind (*Audience screen*, *Confidence monitor* or *Livestream*); **Show it on** (Auto, a named display, a group, a window, or not shown); what to do when its display is not connected (a window on your monitor, or stay hidden until it comes back); its theme, aspect ratio or its own resolution; what it shows (words, backgrounds, logo, alerts, timer); a live camera behind the words; and, for an audience screen, **its own item on a loop** instead of the service (lobby announcements, a welcome loop). A confidence monitor has the foldback layouts, **Design my own layout…**, and switches for sermon notes and stage messages. **Duplicate** copies an output; **Delete** removes one of yours (the four screens can't be deleted). The small picture at the bottom is what it shows now.

**Groups** show one output on several displays at once: **+ Group**, name it ("Side screens"), tick the displays, then choose the group in **Show it on**.

**Things it will never do.** When two identical displays (same model and size) have both moved or been reconnected and SanctuaryCue can't tell which is which, it **asks**: the display shows "⚠ Identical displays: which one is …?", and no confidence monitor, pastor monitor or livestream output is put on either of them until you click **Identify** and **It is display N**. Sermon notes and stage messages never appear on an audience or livestream output. **Privacy Lock** covers every livestream output, as it covers the Stream window.

**Private outputs only go on confirmed displays (1.37.1).** The two Foldbacks and every confidence, pastor or livestream output go full screen only on a display you have **confirmed**: one you chose for an output (in the Display Manager or the Displays dialog), put in a group, or clicked **Confirm** on (after **Identify**). A display SanctuaryCue has only *seen* shows "Not confirmed" with a **Confirm** button. Until a private output has a confirmed display, it is a window in the middle of your monitor (or hidden, if you chose *Hide it*), never full screen somewhere else:

- **Its display is unplugged** (or Windows moves it, or the computer sleeps): it is hidden at once, before anything else happens, then shown as a window on your monitor (or kept hidden) until the display is back.
- **Identical monitors** renumbered by Windows, swapped places in Windows' display settings, or swapped cables: SanctuaryCue still follows them by position for audience screens, but each shows "⚠ Identical displays were renumbered or moved", and private outputs wait until you click **Identify** and **It is display N**. (If Windows reports nothing different after cables are swapped, SanctuaryCue cannot notice: see the hardware checklist.)
- **On Auto**, a private output takes only a confirmed display, never one that is only seen or that identical displays could be.
- **Dragged by hand:** a private output's window can be moved anywhere as a window, but made full screen on a display that is not its confirmed one it is hidden and put back on your monitor. Choose its display in **Show it on** instead.
- **A group deleted, or a display forgotten**, during a service: a private output on it goes to a window on your monitor (audience outputs go back to Auto, as before). A display taken out of a group closes that output's copy on it at once.

**After updating from 1.37.0:** displays you had already chosen, grouped, or that Auto was using are confirmed. Identical monitors are re-checked the first time: if a pastor or confidence monitor on one of them opens as a window, click **Identify**, then **It is display N**, once. **After updating from 1.36:** a Foldback on Auto, or on a display chosen in the old Displays dialog, opens as a window until you choose or confirm its display once.

**What each display may show (1.37.2).** Confirming a display says *which* display it is; it doesn't make it a private screen. Each display now has **May show**: *Audience screens only*, *Confidence monitors (private)*, *The livestream (private)*, *The operator (private windows may be here)*, or *Not set*.

- A confidence, pastor or Foldback output goes full screen only on a confirmed display set to *Confidence monitors*; a livestream output only on one set to *The livestream*. **Choosing a display (or a group) for an output sets it for that kind of output**, so most churches never touch the setting.
- **A private output on Auto keeps its display and is never moved to another one by itself.** If its display is unplugged, it becomes a window on your monitor (or stays hidden), even if another display, public or private, is free. Choose its display again, or plug it back in.
- Audience outputs on Auto leave displays set for confidence monitors, the livestream or the operator alone.
- **A private window is checked as a whole.** Dragged or resized so that any part of it (more than a few pixels) is on a display it may not be on, such as a projector beside your monitor, it is hidden at once and put back on your monitor. A display set for *The operator* counts as your own, like your main monitor.
- *Hide while its display is missing* is kept: a private output set to stay hidden is never shown again by SanctuaryCue's own placement checks running in the background.

**Your own monitor (1.37.3).** A private output that has no display of its own (its display unplugged, or set to *Shown in a window*) opens as a window only on a display set for **The operator**. The first time 1.37.3 starts, the monitor the console is on is set for you, if SanctuaryCue can be sure which it is. If your monitor is unplugged during a service, Windows may make the projector the main display: private outputs are then **hidden**, never moved onto the projector, and come back as a window when your monitor is back. If no display is set for the operator, the Display Manager and the Sunday check say so: set your monitor's **May show** to *The operator*. A second monitor of your own can be set for the operator too.

**After updating from 1.37.1:** each display gets the use it had: a display chosen for (or kept by) a confidence or Foldback output is set for confidence monitors, one for the livestream for the livestream, one used by audience screens for audience screens. A display that was used by both a public and a private output is left *Not set*: its private output opens as a window until you set it. **Choir Monitor** now shows no stage messages by default, as described below; a Choir Monitor made in 1.37.0 or 1.37.1 is changed once (switch stage messages back on in its settings if you want them).

### Output settings: which wins (1.37.1)

For an output of your own (the four built-in screens are unchanged):

- **Shape:** *Its own resolution* (W × H) wins over its aspect ratio; its aspect ratio wins over the item's (an output showing its own item uses that item's aspect only when the output has none); otherwise the live item's, then the Output's. A livestream output with none of these is 16:9, and its privacy screen keeps its shape.
- **Theme:** the output's theme wins over the item's theme (also for an output showing its own item). A livestream output without one uses the Stream theme.
- **What it shows:** *Words* off removes the words everywhere on it, also inside a camera layout's slide box. *Backgrounds* off removes backgrounds, including its own theme's. The camera is its own setting (*No camera* turns it off) and is not turned off by *Backgrounds* off. **Black** and **Output: OFF** always win.
- **Video controls** (play, pause, seek in the Live panel) reach an output only while it shows the same video as the Output. An output showing its own item, or its own theme's video, keeps playing by itself. Video sound plays only from the Output.

The **Load** line under each output (and under the list) is an estimate that counts every window that draws: the output's copies on the other displays of its group, the Stream and Production windows, camera layers, resolution and processes. Diagnostics shows what each window really uses.

The **warnings** at the top say what needs a look: a display that isn't connected, two outputs on the same display, an output that can't be placed, or more outputs open than this computer is likely to manage. Each output you add runs in its own process (about 120 MB of memory), so a stuck output is restarted by itself after 15 s while the main window keeps working. ⚙ Settings → Diagnostics lists each output by name, with its memory and CPU.

**Examples**

- **A small church with one projector.** Nothing to do: the Output goes on the projector (Auto), as before. The Display Manager is only for naming the projector if you want to.
- **Two projectors showing the same thing.** Make a group *Both projectors* with both, and set the Output's **Show it on** to the group.
- **Confidence monitors.** Add **Pastor Monitor** (sermon notes on, large current slide) and **Choir Monitor** (words and chords, no sermon notes and no stage messages), and choose each one's display by name. Until you choose, they open as windows on your monitor: a confidence monitor is never put on a display by guesswork.
- **Livestream.** Add **Livestream** and capture its window (or set its own resolution, for example 1920 × 1080, in **Its own resolution**; a window can't be larger than your monitor, so on a smaller monitor it opens as large as fits and keeps its shape). It shows the words as lower thirds over the key colour; Privacy Lock replaces it with the privacy screen. The Stream window and the OBS page carry on as before.
- **Overflow and other rooms.** Add **Overflow Room** (the service, with alerts), **Nursery** (alerts and the timer only, no words) or **Fellowship Hall**, and choose each one's TV. **Lobby Announcements** shows an item of your schedule on a loop (choose the item and the seconds per slide), independent of the service.

## ▦ Screen layouts (Layout Designer, 1.38)

A **screen layout** places what an output shows anywhere on its screen: the words, Scripture and its reference, pictures, videos, a live camera, the logo, a countdown, the clock, a lower third, shapes, announcements, a ticker, the current and next slide, sermon notes, stage messages, chords and a QR code. Each output can keep drawing itself as before (*Standard*), or show a layout of yours.

**Opening it.** **Screens & Livestream → ▦ Layouts** at the top, **Themes → ▦ Screen layouts…**, or an output's **Layout** in the Display Manager (**Edit…**, **New…**). Opened from the Display Manager, the Display Manager comes back on the same output when you close the designer. It isn't available in volunteer mode.

**The designer.**
- **Left:** *Elements* (click one to add it in the middle of the canvas), *Templates* (16 ready-made layouts to start from) and *Saved* (your layouts: open, duplicate, rename, delete, import and export). The search box filters all three.
- **Middle, the canvas,** at the layout's exact shape. Click to select, Shift- or Ctrl-click to add to the selection, drag on the empty canvas to select with a box. Drag to move (it snaps to the grid and lines up with other elements' edges and centres, shown by guides; hold **Alt** for no snapping); drag a corner or side to resize (**Shift** keeps the proportions); drag the round handle to rotate (**Shift**: 15° steps). **Ctrl + wheel** zooms, the wheel moves around, as does dragging with the middle button or on the grey area. The top bar has *Fit*, *100%*, zoom, and switches for the grid, snapping, guides and the safe area (keep important things inside the dashed line).
- **Right, the properties:** for one element its name, X, Y, width, height and rotation (typed exactly), *keep ratio*, opacity, hidden, locked, **Shows on** (audience screens, confidence monitors, the livestream), what it shows and how it looks. Font and colour left on *theme* follow the output's theme. With several selected: align, space evenly, group, duplicate, delete. With nothing selected: the layout's description, category, canvas size (1080p, 4K, 4:3, 16:10, portrait, ultra-wide 21:9 and 32:9, 720p, or your own, with *scale the elements*), background (the output's own, a colour, a picture or video, or none), safe area, grid step, **Used on** (which outputs show it) and **Versions**.
- **Layers** (front at the top): click to select, double-click the name to rename, drag to reorder; ● hides, 🔓 locks (a locked element isn't moved, selected by the box or deleted); *Front*, *Forward*, *Backward*, *Back*, *Group*, *Ungroup*, *Duplicate*, *Delete*.
- **Preview as** *Audience*, *Confidence* or *Livestream* (elements not shown on that kind are dimmed), with **Sample words** or what is **Live now** (never anything private: sermon notes and stage messages show as a placeholder). Cameras show a placeholder in the designer: no camera is opened while designing.

**Keys** (only while the designer is open and you are not typing in a field; a field keeps its own keys):

| Key | Action |
|---|---|
| Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) | Undo / redo (up to 80 steps; a drag is one step) |
| Ctrl+C / Ctrl+V / Ctrl+D | Copy / paste / duplicate |
| Delete | Delete the selection (not locked elements) |
| Arrows / Shift+arrows | Move 1 pixel / one grid step |
| Ctrl+A | Select everything that isn't locked |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup |
| Ctrl + / Ctrl − / Ctrl+0 | Zoom in / out / fit |
| Esc | Select nothing (it never clears the screens from here) |

**The service goes on while you design.** With nothing selected, the live keys work as usual: →, Space, Page Down, ←, F2–F6, B, T, N, [ and ]. Esc only deselects in the designer; use the console's *Clear* buttons to clear the screens.

**Drafts and Apply to Live.** Everything you change is a **draft**, saved as you go (closing and reopening the designer, or SanctuaryCue, keeps it). The screens keep showing the last applied version until you click **✓ Apply to Live**; the top bar says which outputs show which version. **Discard draft** throws the changes away. **Versions** keeps the last five applied versions: *Restore as draft*, then Apply to Live. A new layout, a template you start from, or an imported layout is a draft until you apply it once; only then can an output use it.

**Putting a layout on an output.** In the Display Manager, select the output, then **Layout**: *Standard* (the output draws itself, as before), one of your applied layouts, or *New from a template* (copied, applied and chosen in one step). **Preview draft** shows the draft in the Display Manager's preview without changing the screen; **Revert to standard** puts the output back to drawing itself (the layout stays in your library). In the designer, **Used on** ticks the outputs too. The four built-in screens (Output, Alternate output, Foldback, Foldback 2) and every output you add can each have a layout; several outputs can share one, and different outputs can show different layouts at the same time. The Stream window and the OBS page are unchanged (use a *Livestream* output for a layout on the livestream).

**Templates** (all original, all editable: starting from one makes your own copy): Classic Worship, Modern Worship, Scripture Focus, Minimalist Worship, Livestream Lower Third, Sermon Title, Pastor Confidence, Choir Monitor, Band Monitor, Lobby Announcements, Nursery Display, Pre-service Countdown, Side-by-Side Camera and Lyrics, Full Camera Overlay, Vertical Display (1080 × 1920) and Ultra-Wide Display (3840 × 1080).

**Which wins.**
1. **Black** and **Output: OFF** win over every element on an audience output, also on one showing its own item; **Privacy Lock** replaces a livestream output's whole layout (its cameras, pictures and background included) with the privacy screen.
2. The output's own switches still apply inside its layout: *Words* off empties the lyrics, Scripture, current-slide and next-slide elements; *Audience alerts* off empties announcement, ticker and lower-third elements that follow the live ones (an announcement or ticker with its own text shows that); *Logo* off empties logo elements; a countdown on the live timer shows only while the timer is shown on that output (*Show on output*, and its *Timer* switch); a livestream output never shows the live timer unless the countdown's *Show the timer on livestream outputs too* is ticked (not while the output is off or Privacy Lock is on); *Backgrounds* off makes an *Output's own* background black. A confidence monitor's *Sermon notes* and *Stage messages* switches empty those elements.
3. **Shape:** the layout's canvas is scaled to fit the output whole, keeping its shape (bars at the sides or top if the shapes differ). The output's own resolution or aspect ratio decides the window's shape, as before. The Display Manager warns when they differ and offers *Make a copy in this output's shape*.
4. **Styling:** an element's own font, size and colour win; left on *theme*, they follow the output's theme (then the item's), as the standard rendering does. Words fit their box: as large as *Largest text size*, never smaller than *Smallest text size* (below that, they are cut off rather than shrunk).
5. **Its own content:** an output that shows its own item (a lobby loop) feeds that item to its layout's lyrics, Scripture and slide elements.

**Privacy.** **Sermon notes** and **stage messages** are private elements: they show only on confidence monitors (Foldback, Foldback 2, and Pastor Monitor, Choir Monitor, Confidence Monitor or any other confidence output you add) whose display may show private content, exactly as before. On an audience or livestream output they are never sent, whatever the layout says, and the designer's *Shows on* can't change that. A confidence monitor that may not be seen where it is (no display set for it, or the operator's monitor unplugged) stays hidden and is sent nothing private, with or without a layout. Previews in the designer and the Display Manager never show private content.

**Files.** **⇩ Export** (one layout) or *Export all* (Saved) writes a `.sclayout` file to move layouts to another computer; **📂 Import…** reads one. A layout file holds the layouts and the names of the pictures and videos they use, never which display or output shows them, nor anything about this computer. On import, pictures and videos are found by file name in Media; missing ones are listed (import them into Media, then import the layout again, or choose others in the designer). Fonts this computer doesn't have are named when the layout opens, and a similar font is used. A file over 2 MB, from a newer SanctuaryCue, or damaged is refused whole, with the reason. Layouts are part of the library, so every backup and restore includes them.

**Limits:** 100 layouts; 150 elements a layout; 2 current-slide, 4 video and 4 camera elements a layout; 40 groups; 2,000 characters of text an element; canvas 160 to 7,680 pixels a side.

**Troubleshooting.**
- *The output still draws itself:* the layout hasn't been applied yet (it is greyed out in the Display Manager): open it and click **✓ Apply to Live**.
- *My change isn't on the screen:* it is a draft; click **✓ Apply to Live**.
- *Sermon notes are empty on the pastor monitor:* the notes are off (**N**), the output's *Sermon notes* switch is off, or its display isn't set to *Confidence monitors (private)*, so it isn't sent them. They never show on audience or livestream outputs.
- *Bars at the sides:* the layout's shape differs from the output's; use *Make a copy in this output's shape*, or change the canvas size.
- *"Missing picture"* in the designer: the picture isn't in Media on this computer; choose another or import it.
- *A slow computer with many outputs:* each output still runs in its own process; keep videos and cameras in layouts to what you need (each video is decoded once per window, however many elements show it).

## Schedules by date, templates and last week
- **＋ Schedule** asks for a name, the **date of the service** (it suggests the next free Sunday) and what to **start with**: an empty schedule, a copy of the one that's open, a copy of **last week's service**, one of your **templates**, or a copy of any other schedule. A copy keeps the headers, songs (with arrangements and keys), Scripture, media, notes and timings.
- The list at the top groups schedules into **Upcoming**, **No date** and **Past**. In the **Schedule** tab, **✎** renames a schedule or changes its date; **🗑** deletes it.
- **📅** opens the calendar. Click a day to open its schedule or plan a new one on that day. Below are all upcoming and past services (the archive), each with **Open** and **Copy…**.
- **Templates:** in 📅, **⭐ Save "…" as a template** keeps the open schedule (your usual order of service) to start from each week.

## Finding anything (Ctrl+K)
Press **Ctrl+K** or click **🔍** and type: song titles, hymn numbers, authors and lyrics, Bible references (*jn 3:16*), pictures and videos (and their tags), audio, YouTube, presentations, schedules and help. **↑ ↓** choose, **Enter** opens, **Ctrl+Enter** or **＋** adds to the schedule, **Esc** closes.

## Songs
- **Several at once (1.46):** tick the boxes for tags, favourites, a theme, export or delete. Songs that come in twice are not added again; for the same title with other words you are asked.
- **Big libraries:** the song list shows 200 songs at a time and loads more as you scroll down (or click **Show more**). Search always looks through every song.
- **Editor side panel (1.6):** **Slide** (choose a theme from pictures, show/hide the words, song credit, background: theme / none / colour / gradient / image or video) · **Text** (any font installed on this computer, searchable, with recently used at the top; size **Auto** fills the slide or **Fixed**; colour, line spacing, alignment, bold, CAPS, shadow, outline, text box, margin) · **Transition** (Cut, Fade, Push, Rise, Zoom, Blur, Wipe, with duration and preview; advance on click or automatically) · **Layout** (aspect ratio, lines per slide, loop) · **Info**. Tick **Apply changes to items in schedules** before OK to make schedule items drop their own theme and lines-per-slide.
- **Online → SongSelect** (Songs tab): **Open SongSelect in my web browser** opens CCLI's SongSelect site in your normal browser. Sign in with your CCLI account there, find a song and choose **Download → Lyrics**: when the file lands in your Downloads folder it is added to the library straight away, with title, authors, copyright, CCLI # and sections (SanctuaryCue watches for 3 hours after you click). Downloading a song again updates it. Needs a SongSelect subscription; SanctuaryCue never sees your password.
- **Lyrics**: a blank line starts a new slide. Label sections `[Verse 1]`, `[Chorus]`, `[Bridge]`… A line of `---` forces a split.
- **Reflow**: choose 1, 2, 3, 4 or 6 lines per slide, or whole stanzas. Set it globally (Settings), per song (Song info), or per schedule item (the Reflow menu above the slides).
- **Arrangements**: in Song info, write lines like `Sunday: Verse 1, Chorus, Verse 2, Chorus, Bridge, Chorus`. Pick the arrangement per schedule item.
- **✎ Editor** (also **Edit** in the library) opens a full-screen editor for songs, presentations and text slides:
  - **Words**: type the lyrics; the big preview follows your cursor. Section chips jump to each [Verse] or [Chorus].
  - **Slides**: thumbnails you can relabel, reorder, duplicate and delete.
  - **Format**: theme, font, size, colour, alignment, bold/caps/shadow/outline/text box, margin and background for this song only. Tick **Shadow** to choose its colour, strength, softness and distance, or **Outline** to choose its colour and thickness. **Revert to the theme** undoes it. Songs can show a title/author/copyright/CCLI footer on the first slide or every slide.
  - **Transition**: always fade, always cut, or follow the live buttons. **Slide timing** can advance automatically every N seconds and loop (welcome loops, announcements).
  - **Info**: author, copyright, CCLI #, lines per slide, arrangements.
  - **Reflow** menu: break to a new slide at the cursor (Ctrl+Enter), merge with the previous slide (Ctrl+M), 1 / 2 / 4 lines or 1 stanza per slide.
  - Undo/Redo (Ctrl+Z / Ctrl+Y), spelling check (right-click an underlined word for suggestions), Print the words (Ctrl+P), Apply / OK (Ctrl+S saves).
- **SongSelect**: download a song's lyrics (`.txt`) or `.usr` file from SongSelect, then drop it onto SanctuaryCue. The title, authors, copyright, CCLI number and sections come across.
- **CCLI reporting**: every song shown live is logged once per day. Use Settings → *Export CCLI usage report* (CSV).
- **Last used**: the Songs table shows when each song was last on the screens and how often (*3 weeks ago (5×)*). Click the heading to sort by it, most or least recently used first. The editor's **Info** tab lists every date. This history stays when you clear the CCLI report.

## Backgrounds behind the words
- Drag a picture or video from **Media** onto a song, scripture, text or presentation **in the schedule** (the row shows “Drop: set background”) and it plays behind those words. Dropping it near the **top edge** of a row inserts it as its own cue instead.
- You can also drop it onto the slide thumbnails in the middle. The row shows 🖼 / 🎞: click it, or ✕ next to the background name above the slides, to remove it. This background is for that schedule item only and wins over the theme's background.

## Audio
- **Media → ♪ Audio**: add audio files with **＋ Add audio** or drop them on the window. MP3, AAC / M4A, WAV, FLAC, OGG, Opus and WebM play as they are; uncompressed AIFF is converted to WAV automatically.
- **Other formats** (WMA, ALAC, AC3, AMR, APE, WavPack…): install FFmpeg yourself (for example from ffmpeg.org), then Media → Audio → **Find ffmpeg.exe…** (or have ffmpeg on the PATH). Those files are then converted to AAC when you import them.
- **Play** from the list (▶ or double-click), or add a track to the schedule with ＋ or by dragging it; double-click it in the schedule to play it. Audio never changes the screen, and the arrow keys skip over it.
- The **Audio** panel on the right has play/pause, stop, a 3-second fade out, loop, seek and volume. **Play through** (in the Audio sidebar) sends audio to a chosen sound device, such as the sound desk.

## Videos
- Video sound plays **only from the Output screen** (the projector), so open the screens to hear it. The previews in the main window, the Alternate output and the foldback stay silent, so you never hear the same video twice.
- Tick **sound** (top right of the middle panel) to start a video with its sound on.
- While a video is live, the bar under the **Live** preview controls it on every screen: **⏸ / ▶** pause and play, **⏮** start again, the position slider to jump to any point, **🔊 / 🔇** sound on or off, and the volume slider (remembered).

## Media: folders, tags, recycle bin and missing files (1.46)
- **Folders, collections, categories, tags and ★ favourites** are at the side of Media. Tick the boxes on several cards to change them all at once. **✎** changes one.
- **Deleted files wait in the 🗑 Recycle bin** for 30 days. Restore one and everything that used it works again.
- **✓ Check and clean up…** finds missing, damaged, double and unused files. **⇪ Export…** takes media to another computer. **Media packs…** adds seasonal backgrounds.
- All of it, with what you can type in the search: [Managing your media, songs and presentations](MEDIA_LIBRARY.md).
- If a file goes missing, its thumbnail says so. **Replace file…** (on the thumbnail, in ✎, or in **✓ Check**) picks it again, or a new file, and every schedule, theme and song that used it is fixed. For audio, use **⇄**.

## Arranging the window
Everything here is remembered the next time you open SanctuaryCue.
- **Schedule width:** drag the right edge of the Schedule column. Double-click it to reset.
- **Schedule pictures:** **−** / **＋** next to *Drag items here*, or **Ctrl + mouse wheel** over the Schedule.
- **Slide size:** the **Slide size** bar at the bottom right of the slides, or **Ctrl + mouse wheel** over the slides.
- **Library height:** drag the line above the library.
- **The library's left box** (song collections, Bibles, media folders): drag the line on its right edge, for example to read the full names of your Bibles. Double-click it to reset.
- **Right-hand boxes** (Live, Live cameras, Livestream, Audio, Next up, Audience alert, Lower third, Scrolling ticker, Stage message, Sermon notes, Timer): drag a box by the **⠿** in its corner to move it, or click **×** to hide it. **⚙ Arrange boxes** at the bottom of the column brings hidden boxes back, and **Reset** restores the original layout.

## Help
Click **❓ Help** at the top (or press **?**) for a searchable guide to everything SanctuaryCue does, from getting started, planning and rehearsing to the livestream, the sound mixer, volunteers, backups and keyboard shortcuts. **Shift + F1**, or the **?** in a window, opens the part about what you are doing, beside your work.

Longer guides, to read or print, are in the [docs](.) folder: [OBS livestream setup](OBS_LIVESTREAM_SETUP.md), [Behringer X32 and SSL 2](AUDIO_SETUP_X32_SSL2.md), [the sound mixer](AUDIO_MANAGEMENT.md), [planning and rehearsing](SERVICE_PLANNING_REHEARSAL.md), [animations, tables and charts](PRESENTATION_ANIMATIONS.md), [volunteers](VOLUNTEER_TRAINING.md) and [media](MEDIA_LIBRARY.md).

## Sermon notes on the foldback
The **Sermon notes** box on the right holds the preacher's notes for the current schedule. **✎ Notes…** lets you type, paste, or open a Word (.docx) or text file; lines starting with `#` (and Word headings) become headings. **Show on foldback** (or **N**) puts them on the left of the foldback screen, beside the current and next slide; **▲ / ▼** (or **[** and **]**) turn the pages, and the phone remote has the same buttons. The audience never sees them, and they travel with **💾 Save**.

## Offline KJV, automatic backups and hymn numbers
- **The King James Version is built in** and works with no internet. (Other public-domain versions are looked up online; imported Bible XML files work offline.)
- **Automatic backups** (⚙ Settings → 🛟 Backups…): every day, and again when you close SanctuaryCue after making changes, the library is copied to a folder you choose, such as a USB stick or OneDrive; pictures, videos, audio and imported Bibles are copied once each and the last 14 days are kept. **Restore from a backup…** lists the backups by day and puts everything back, on this computer or a new one; your library as it was is saved first, so you can change your mind. Each backup is checked as it's written and gets a checksum; a backup that has changed since (a failing USB stick) is marked **damaged** and isn't restored. Before restoring, SanctuaryCue says if pictures, videos or audio it needs are missing from the backup folder, or if anything in it doesn't add up; if the current library can't be saved first, it asks. A library with far fewer songs and schedules than the day's backup doesn't replace it (the earlier one is *kept* beside it), and while the stored library couldn't be read, automatic backups wait. Diagnostics has a *Library* line that lists anything pointing at a song, picture, theme or camera that isn't there. Since 1.35.2 each backup also gets a list of every file with its checksum, written last; before a restore every file is checked against it, and damaged or missing files are named and left out. A full or unplugged backup drive gets a plain message and leaves the earlier backup as it was. Since 1.35.3 every backup re-checks some of the files already in the folder and copies damaged ones again (the message says how many were repaired); **Check the whole backup…** checks them all at once. The restore list marks backups with files missing or damaged, and a backup interrupted by closing SanctuaryCue leaves the last finished one as it was. If your library ever can't be saved (it has grown too big for SanctuaryCue's storage), a message says so straight away: make a backup, then remove what you don't need. More in [Backups and recovery](BACKUP_RECOVERY.md).
- **Blank slide at the end of songs** (⚙ Settings, or per song in the editor): after the last verse the words clear before the next item.
- **Hymn numbers**: give a song its number in the editor (Song details). Type the number anywhere in the main window and press Enter to bring the hymn up (Shift+Enter adds it to the schedule). The Songs tab has a # column and finds numbers in search.

## Scrolling ticker and side-by-side Bibles
- **Scrolling ticker** (right-hand panel): announcements, one per line, scroll along the bottom of the Output at slow, medium or fast speed until you hide them. *Hide at next item* takes it off by itself when the next item goes live (for example when the pre-service loop reaches its stop time). The phone remote can switch it on and off.
- **Two Bible versions side by side**: in the Scriptures tab, pick a second version under *Side by side*. Each slide then shows both versions in two columns, each with its name above it.

## Chords, key and tempo
Songs can hold chords in square brackets before the syllable (`Amazing [G]grace`), plus a key, tempo and time signature (song editor → Song details). Only the foldback shows the chords, above the words, with the key and tempo at the top; the audience sees just the words. Pick **Key** in the middle panel to play a song in another key for one schedule (the chords move with it). ChordPro files (.cho, .pro, .chopro) import with their chords. Foldback → **Chords** and **Key & tempo** in Displays turn them on or off.

## Studio
**Media → 🎨 Studio: design a graphic…** opens a designer for welcome slides, announcements, sermon series graphics and QR codes. Start from a template (in your **★ Brand kit** colours and fonts), add text, shapes, pictures and QR codes, and **💾 Save to Media**. Saving again updates the picture everywhere it's used. **✦ Make a matching set…** makes Welcome, Announcements, Scripture, Prayer, Offering, Invitation and Closing pictures from one design, plus a lyrics background and a matching lyrics theme. They're all tagged in Media with the set's name. **⇩ Export picture…** saves a PNG for the website or social media.

## Sunday check
Click **Checks → ☀ Sunday check** at the top when you arrive. It counts the displays, opens the screens, shows a test slide to read from the back (then puts back what was showing), plays a test sound, runs ✓ Check, checks that the library is being saved and backed up, checks the phone remote, and shows when the service starts. **↻ Run again** repeats it after a fix.

## Volunteer mode (1.45)
**⚙ Settings → 🔒 Volunteer mode…** switches to a screen for whoever runs the service, without the library, editing or settings. Click **🔒 Volunteer mode** at the top to go back; a PIN can be asked for.

![The simple volunteer screen](screenshots/volunteer.png)

- **Simple:** large buttons for touch, **LIVE NOW** and **NEXT** side by side, signs at the top that say what is on, your own buttons, and **🚨 Emergency**. **Classic** is the usual window with less on it.
- **What volunteers may do:** switch parts off, or allow changing the order and correcting a spelling mistake.
- **🎓 Practise:** a sample service in a window of its own with a coach. Nothing in it reaches the screens or the library.
- **🖨 Quick-reference guide:** one page for the desk, made from your choices.

More, with a plan for a training evening: [Volunteers: the simple screen, practising and training](VOLUNTEER_TRAINING.md).

## Setting up step by step, and accessibility (1.45)
- **⚙ Settings → 🧭 Set up step by step…**: eight guides (first start, main displays, foldback, OBS, USB audio, cameras, branding, backups) that look at your computer and say what is done.
- **⚙ Settings → ♿ Accessibility…**: text and buttons up to 150%, high contrast, less movement. This changes this computer's console, never the screens.
- **Keyboard:** Tab goes from part to part, the arrows inside a list, Space presses, Enter is like a double-click, Alt + ↑ ↓ moves an item, Esc closes a window without saving. **Shift + F1** opens help about the part you are in, beside your work. The **?** in a window does the same.

## 📷 Live cameras
Show a camera live behind the words on the Output, the Alternate output or the Stream window: a USB webcam, an HDMI capture card, a Logitech Mevo Start in webcam mode, or an NDI camera through NDI Tools' free Webcam Input.
- **Displays → 📷 Cameras…** adds cameras, names them, and sets their size and frame rate.
- The **Live cameras** box on the right picks a camera for each screen, and switches framing presets with one click.
- **Digital framing:** zoom and drag the picture, save presets such as *Pastor close-up* or *Choir*, and the screen glides between them.
- With a camera on the **Stream window**, that window is a ready-made livestream picture (camera plus words).
- **🎬 Production** opens a Preview / Program window:
  - click a camera for Preview, then **CUT** or **AUTO** (mix, dip to black or cut, with a time you set), or drag the **T-bar**;
  - **FTB**, **Freeze** and **↶ Previous**, framing presets under each monitor, and a health line on every camera;
  - keys: 1–9, Space, Enter, B, F, P;
  - the Program goes to the screens you choose, usually just the Stream window;
  - if the Program camera stops, SanctuaryCue switches to a backup camera, shows the slides, holds the last picture or fades to black, whichever you chose. **Choose a backup camera:** without one, the livestream shows only the words, over the background of your *Standby* screen.
- **▦ Layouts:** picture in picture, side by side, camera over the slides (the slide's words drawn in it), the slide beside the camera, or one camera twice (wide and close-up). Drag and resize boxes; set corners, border, shadow, crop and framing. Layouts go on screens like cameras.
- **Scenes** in the Production window: a camera (framed) or a layout, a transition and a lower third under one name such as *Welcome*, *Worship* or *Sermon*. Click for Preview, double-click to take; Alt+1–9. The lower third shows where the Program goes: on the livestream only, when that is just the Stream window; otherwise on every screen.
- **🔒 Privacy** shows a privacy screen on the livestream only (and mutes its sound if you like); the room's screens carry on. Right-click to set the text and background.
- **🔐 Lock** (next to Privacy) keeps privacy on: phones, Stream Deck / Companion, scenes and the Production window can't turn it off, only the main window, and the stream's sound is always muted. After a restart within 6 hours privacy comes back locked. Recordings of the Stream window record the privacy screen; recordings of the Output (the room) carry on, and while one does, the Live cameras box shows **⚠ Room recording continues: privacy does not cover it**.
- **🔊 Stream sound** (Production window): the soundboard and camera mics, with level, mute, lip-sync delay, *With [camera]*, and meters. It's mixed in the Stream window and can be sent to another program through an audio output.
- **🎚 Mixer** (Livestream box): the full mixer, with equalizer, compressor, noise gate, limiter, separate room mix, headphones, presets and a guide for new sources. See [The sound mixer](AUDIO_MANAGEMENT.md) and [Behringer X32 and SSL 2](AUDIO_SETUP_X32_SSL2.md).
- Layouts can show a **picture or looping video from Media** in a box. If the Program camera (or a camera in a layout) stops, the Production window can switch to a **standby picture**.
- A **scene** can also set the screens the Program goes to, and the brand, the ticker and stream privacy.
- **● Record** can record the Stream window, the Output (the room's picture), or both as two files. It saves the Stream window with the sound to *Videos\SanctuaryCue Recordings*, as MP4, written as it goes: a crash or power cut keeps all but the last second or two. No other program is needed.
- **📡 Network cameras** (⚙ Cameras… → ＋ Network camera): RTSP or SRT cameras and encoders, through FFmpeg. The password goes in its own box and is kept encrypted.
- **🩺 Diagnostics** shows the computer's load, each window's frames a second, the cameras, sound and recording, the library and backup, and the remote, and saves a report. **Warning levels…** sets when a line is marked ⚠. See [Diagnostics](DIAGNOSTICS.md).
- Stream Deck / Companion (privacy, recording and the camera commands need their tick in 📱 Phone Remote → *Control links may also change*): `privacy`, `recStart`, `recStop`, `camScene?n=Sermon&go=1`, `camPreview?cam=2`, `camCut?cam=2`, `camAuto`, `camPreset?cam=1&preset=2`, `camBlack`, `camFreeze`, `camPrevious`.
- See the [Mevo Start setup guide](MEVO_START_SETUP.md) and the [live video roadmap](LIVE_VIDEO_ROADMAP.md).

## 🎚 Sound mixer (1.42)
**Livestream box → 🎚 Mixer** mixes what the livestream and the recordings hear. It doesn't replace your sound desk. Keep the Stream window open: the sound is mixed there.

![The sound mixer](screenshots/mixer.png)

- **＋ Add a source…** leads you through a new input and lets you listen before it is added.
- **Each source** has mute, solo in the headphones, stereo or one channel, gain, balance, delay, equalizer, compressor and noise gate. A red frame means it arrives too loud.
- **Stream**, **Room** (a separate mix for a lobby or crying room) and **Headphones** are the outputs. The stream has a limiter.
- **🎧 Record and listen** plays you eight seconds of the finished mix. **★ Save as…** keeps the whole mixer as a preset.

More: [The sound mixer](AUDIO_MANAGEMENT.md) and [Behringer X32 and SSL 2](AUDIO_SETUP_X32_SSL2.md).

## Lower thirds
**🎨 Style** offers five looks (band, full-width bar, name tag, text only, frosted glass) and six ways to come in and go out (slide, rise, wipe, fade, zoom, none).
The **Lower third** box on the right shows a name and a second line (*Pastor Sam Lee · Lead Pastor*, or a Bible reference) in a band at the bottom of the screen, over the slide. Click **Show**; choose a time or *Until hidden*. **📖** fills it from the reference or song on screen, **★ Save** keeps it for next time, and **🎨 Style** sets the colour, position and font. It also shows on the livestream overlay and OBS, and can be shown by a ⚡ slide action or a Stream Deck button (`lt?n=1`, `ltHide`).

## Media playlists
**Media → ▶ New playlist…** makes a slideshow of pictures and videos that plays by itself: click them in order, or use *Everything tagged* a tag so new pictures join automatically. Set the seconds per picture (videos play to the end, silently) and whether it loops, then **Add to the schedule**. **✎ Edit playlist** changes it. Run it on the lobby screen with **➜ Alternate**.

## Service timing
Click **📋 Plan** above the schedule: set the start time and a planned length for each item (*5* or *3:30*), or click **Suggest lengths**. The schedule shows each item's planned start, plus the total and end time. During the service a bar under the Live preview, and the foldback, show the time left for the item on screen and whether you're ahead or behind; it turns red when an item runs over. The run sheet prints the times.

## Planning and rehearsing (1.43)
**📋 Plan** also has the team, notes and a to-do list, **📅** has the month, the week, regular services, people and the archive, and **🎭 Rehearse…** goes through the whole service in a window that reaches neither the screens nor the livestream. See [Planning and rehearsing a service](SERVICE_PLANNING_REHEARSAL.md).

## Run sheet, undo and crash recovery
- **🖨 Run sheet** prints the current schedule (or saves it as a PDF): every item with its song order, slide timers, stop times and notes, plus the sermon notes on their own page if you want them.
- **↶ / ↷** (Ctrl+Z / Ctrl+Y) undo and redo the last 40 changes, such as a schedule item removed by accident. Undoing a restored backup brings back your designed presentations too (until you close SanctuaryCue). Publishing a designed presentation isn't undone here: use **⋯ → Earlier versions** in the designer.
- If SanctuaryCue crashes or the computer restarts during a service, it reopens and goes back to the slide it was showing (with the screens, the Stream window and the cameras as they were) after 15 seconds, unless you click **Start fresh**.

## Closing the screens
**▶ Screens** opens the Output (plus Alternate output and Foldback if switched on). While any of them is open the button reads **■ Close screens** and closes them all in one click.

## Plan at home, present at church
Build the schedule on any computer with SanctuaryCue, then click **Schedule → 💾 Save to a file**. The `.sancue` file holds the schedule plus the songs, presentations, PowerPoint slides, themes, pictures, videos and audio it uses. At church, click **Schedule → 📂 Open a file**, drag the file onto the window, or double-click it. Songs and presentations already on that computer are matched instead of duplicated, and if a schedule with the same name exists you choose whether to replace it or keep both. YouTube items stay links (internet needed). If a picture in the file isn't the same as the one with its number on that computer, both are kept and the message says so. **Schedule files saved with 1.39.0 or 1.39.1 don't have their themes and YouTube entries: save them again with 1.39.2.**

## EasyWorship
- **Library:** **⇪ Import from EasyWorship…** (Songs or Presentations tab) reads EasyWorship 6/7/8's song and presentation databases on this PC, or from a copied `Databases\Data` folder, and adds what's new. EasyWorship isn't changed.
- **Schedules:** **📂 Open** (or drag-and-drop) opens EasyWorship `.ewsx` schedules: songs in EasyWorship's section order, scriptures, presentations (with slide timers and looping), pictures, videos and audio. The schedule file only names its media, so SanctuaryCue looks for those files in EasyWorship's Resources folder on the same PC; anything missing shows as a ⚠ line. EasyWorship themes and layouts aren't brought across.

## PowerPoint
Drag .pptx files onto the window, or click **⇪ Import PowerPoint…** on the Presentations tab. On a PC with Microsoft PowerPoint, SanctuaryCue opens the file in PowerPoint (hidden, read-only, macros off) and brings in every visible slide as a picture, so it looks exactly as designed. Each slide's speaker notes show on the foldback screen. Without PowerPoint, the words come in as editable text slides (.pptx only). Slide timers ("advance after N seconds"), *Loop continuously until Esc* and the transition length come across too, so a pre-service loop keeps running on its own. Change it in the middle panel: **Advance: PowerPoint timings / by hand / every N s** and **loop**. Animations and embedded videos aren't kept.

## Free backgrounds
SanctuaryCue comes with 12 backgrounds and 6 seamless 1080p video loops, made for SanctuaryCue and free to use. They're added to Media the first time it starts. If you delete them, **✦ Add the free backgrounds** in Media brings them back.

## Countdown before the service
Click **＋ Countdown** above the schedule. It goes at the top of the schedule, and its settings show in the middle panel:
- count down **to a time of day** (e.g. 10:30, always correct however early you start it) or **for a number of minutes**;
- the words shown with the clock ("Service begins in");
- at zero: stay on 0:00, show a message ("Welcome!"), or go straight to the next item.

Double-click it to put it on the screens. It uses the item's theme, and you can drag a picture or video from Media onto it for the background. The foldback screen shows the countdown too. The small **Timer** box on the right is still there for sermon timers.

## YouTube
Media → **▶ YouTube**. Click **＋ Add a YouTube link** (or press Ctrl+V on that tab) to paste a video's address, or **Browse YouTube…** and choose **＋ Add this video to SanctuaryCue** at the top of that window. Drag a video onto the schedule (or ＋), then double-click it to play.
- It plays full screen on the Output with sound, through YouTube's own embedded player. It's muted on the Alternate output and foldback, and the previews show the thumbnail.
- The middle panel has Pause, Mute, Restart and Stop, the playing time, **Start at / Stop at** times, and what happens when it ends: clear the video, show the logo, or go to the next item.
- It streams from YouTube, so the computer needs internet during the service. YouTube may show an ad before some videos, and some owners don't allow their videos to play outside youtube.com (SanctuaryCue tells you when you add one of those). Videos aren't downloaded.

## Alerts, brand and livestream
- **Audience alert**: a lower-third bar on the screen. Templates use blanks, e.g. `Nursery: parent of #{number}…` asks you for the number. Alerts can hide automatically after 10 s, 30 s or 1 min.
- **Stage message**: shown to the band and speaker only.
- **Cut / Fade**: switch instantly between hard cuts and fades.
- **Brand**: shows your logo (Media → **L**), or the church name, in the corner.
- **Stream Overlay** → **OBS Browser Source** (recommended): tick *Give OBS a Browser Source*, then in OBS add **Sources → ＋ → Browser** with the address shown (**Copy**), Width 1920, Height 1080. The lyrics are see-through over your camera feed, with no chroma key. The address carries its own key (**New key** makes a new one). OBS on another computer can use the network address. **Connect OBS step by step…** does all of it for you: it finds OBS, connects, adds the source to a scene, and checks it. *Words and graphics* is see-through; *Full service* shows everything the room sees, with (silent) pictures and videos. If the source stays black in OBS though something is live, untick OBS's *Settings → Advanced → Enable Browser Source Hardware Acceleration* and restart OBS. See [OBS_LIVESTREAM_SETUP.md](OBS_LIVESTREAM_SETUP.md).
- **If OBS stops keeping up (1.46.1):** a page in OBS that is slow or frozen is let go of and connects again by itself. **🩺 Diagnostics → Remote and security → OBS Browser Source** says how many are connected and whether they keep up. Sound that OBS takes from a microphone or desk directly does not go through SanctuaryCue: mute it in OBS.
- **Livestream box** (right-hand side; *Stream Overlay → Show the Livestream box*): **Stream black**, standby, technical-difficulties, before- and after-service screens, speaker names, the Scripture reference and church branding, on the livestream only. The room never changes with it. **✓ Ready?** checks picture, sound, OBS and internet. **🎨 Graphics…** has the looks, timed lower thirds and presets.
- **Stream Overlay → Full service**: the Stream window shows everything the room sees (backgrounds, pictures, videos, designed slides, the logo, alerts and lower thirds), so the whole schedule is on the livestream. Choose it once; it is remembered after a restart. Then **Open the Stream window** and capture it in OBS with *Window Capture*; there is no green to key out. Privacy covers it, and Output OFF makes it black. Videos are silent in this window: take their sound from the computer or the soundboard. A camera chosen for the Stream window is shown instead, with the words over it.
- **Stream Overlay → Words only → Open the green-screen window**: for vMix and others, capture the window and add a *Chroma Key* filter.
- **OBS scene switching**: in OBS 28+, *Tools → WebSocket Server Settings → Enable*, and copy the password from *Show Connect Info*. In SanctuaryCue, **Stream Overlay → Set up OBS scene switching…**: tick *Connect to OBS*, paste the password, and choose scenes for *when a video goes live*, *when anything else goes live* and *when the screens are cleared*, or one for each kind of item. Sets of scenes can be saved. The Livestream box shows OBS's scenes, with Preview and Take. If OBS closes or hangs, SanctuaryCue keeps trying and then switches to the scene that should be on.

## Slide actions (⚡)
Point at a slide in the middle panel and click **⚡** to make it do things when it goes live: play / stop / fade out audio, clear the background, show the logo, fade to black, show an alert, switch the OBS scene, or go to the next item after N seconds. Actions belong to that slide in that schedule, and come along when you copy the schedule or save it to a file.

## Phone remote
Click **Tools → 📱 Phone Remote** and tick *Allow phones…*. On a phone on the same Wi-Fi, open the address shown and enter the PIN. From the phone you can use Prev/Next, clear/black/logo/brand, alerts and the timer, and jump to any slide in the schedule. The first time, Windows asks about the firewall: allow **Private networks** only. **Network** chooses where SanctuaryCue listens: every network, this computer only, or one network (pick the church's production network if the PC is also on guest Wi-Fi). Never forward its port to the internet. If Windows can't encrypt the PIN and keys on this account, a warning says so with how to fix it; **Strict security** (under Network) then keeps phones out until it can. If the remote settings can't be saved, Phone remote says so: a new PIN or key works now but would revert after a restart.


**Stream Deck / Companion:** in **📱 Phone Remote**, tick *Allow control links*. SanctuaryCue lists a web address for each command (next, prev, nextItem, item?n=3, clear, clearText, black, logo, output, msg?text=…&secs=…, hideMsg, timer, audioPlay?name=…, audioFade, audioStop, state). In Bitfocus Companion, add a *Generic HTTP* connection and give each Stream Deck button a **POST** action with one of them. The addresses carry their own key, separate from the phone's PIN; better still, leave `key=…` off and send it as a header, `Authorization: Bearer <key>` (the window shows the line to copy). Camera, privacy and recording commands need permission (*Control links may also change*). *Also accept GET* keeps buttons from before 1.35.1 working; it is on after an update and off on new installs.

After updating from a version before 1.35, the old PIN addresses keep working and a warning says so. **Move to the new addresses…** walks through OBS and Companion and shows when anything last used an old address; **Turn off the old addresses** then turns them off and makes a new 6-digit PIN. A 4-digit PIN from an older version gets a **Make a 6-digit PIN** button. The remote uses plain HTTP on the local network: keep it on a network only the team uses, and never forward its port to the internet ([REMOTE_SECURITY.md](REMOTE_SECURITY.md)).
## Scriptures
Start typing a book and it fills in: `gen` → Genesis, `1 jn` → 1 John, `ps 23` → Psalms 23 (Tab or Enter accepts). Add a chapter and verses and the passage loads as you type, one verse per row. Click a verse to preview it, shift-click for a range, double-click to go live.
**Bibles on this computer:** click **＋ Import** under *On this computer* (or use the top Import button, or drop files on the window) and pick Bible XML files, or a .zip of them. Zefania, OpenSong and numbered-book XML formats are supported. Imported Bibles work offline and stay on this PC (they are not part of Export, so keep the original files). ✕ removes one.
The app remembers the last translation you used. Public-domain translations (KJV, WEB, ASV, BBE, YLT, Darby) are also available online, and **Paste a passage…** takes any text.
References: `jn 3:16-18`, `rom 8:28,31`, `ps 23`, `jn 3:35-4:2`, `ruth 1-2`.
**📖 Scripture themes:** under **Look on the screen** in the Scriptures tab (or **📖 Scripture themes…** in the Themes tab), click one of the ready-made looks: Parchment, Night Watch, Lectern, Clean Light, Still Waters, Dawn, Royal, Stone, Memory Verse or Livestream Verse. Every Bible passage then uses it. **Edit** changes it, including where the reference goes (above or below), its style (plain, spaced caps, italic), size, colour and an accent line. One passage can still have its own theme.

## ✦ Presentation Designer (1.39, 1.44)
Design slides of your own on the **Presentations** tab: **＋ New designed presentation**, then a template (23 built in, for every kind of service and event, plus any of yours marked **⋯ → Use as a template**) and a slide size. The designer opens full-window.

- **Draft, then publish.** Every change is a draft, saved as you go (and kept if SanctuaryCue closes). The screens show the published version until you press **✓ Publish**, also while the presentation is live: the slide showing moves to its new version. If you deleted the slide that is showing, it stays up until you move on, and the slide strip says so. A change you make while it is publishing stays a draft. If your last change can't be saved, closing the designer asks first. **Discard draft** goes back; **⋯ → Earlier versions** keeps the last 10 published versions.
- **Slides** (left): click, Shift-click or Ctrl-click to choose; drag to reorder; add, duplicate, hide (skipped on the screens) and delete; give slides a section. Each slide uses a **master** (background and placeholders for the title, body, Scripture and logo): **Masters** edits them, and every slide using a master follows it except where you moved or changed a placeholder on that slide.
- **Elements:** text, Scripture (words and reference, filled from your Bibles), pictures, videos, 20 shapes and 10 decorations, a QR code, your logo, a clock and a countdown, and tables and charts. Drag, resize and rotate on the canvas or type exact values on the right; snap, guides, grid and the safe area are in the toolbar. **Layers** orders, hides, locks and groups. Double-click words to edit them with bold, italic, underline, colour, size, font, case, alignment and lists; pasted text comes in as plain words.
- **Backgrounds:** a colour, a gradient, a picture or a video (muted and looping by default), with fit, focus, blur, brightness, opacity and dim. A background video carries on across slides that share it.
- **Transitions and timing:** cut, fade, dissolve, or a push left, right, up or down, for each slide or the whole presentation; each slide can move on after some seconds, and after the last slide it stops, starts again, or goes back to the first.
- **Animations, tables, charts, cropping, shapes and My elements (1.44)** have a guide of their own: [Animations, tables, charts and pictures](PRESENTATION_ANIMATIONS.md).
- **Speaker notes** go only to the Foldback and confidence screens. The audience screens never show them, and the livestream and OBS show a designed slide's words only.
- **▶ Preview** plays it full-window as the screens will. **⋯ → Check before Sunday** finds missing pictures and videos, empty or all-hidden slides and fonts this PC doesn't have; the Sunday **✓ Check** also lists them, and a draft that isn't published.
- **Export** (⋯ in the designer or on the card): a `.sancuepres` file with its pictures and videos, to open on another computer (double-click it, drag it onto the window, or Import); a **PDF** with a page a slide; or **PNG/JPEG** pictures, one a slide. Hidden slides are left out, a video becomes one picture from it, and notes are never in the PDF or pictures. Schedule files carry designed presentations too, and every backup includes them.
- **Library:** search finds words on any slide and tags; the list can show only designed ones, ★ favourites, those used in the last 30 days, or a folder (⋯ → Folder). Removing a picture or video from Media says first what uses it: designed presentations (their drafts, earlier versions and masters too, and ones removed in the last 30 days), templates, your brand's logo, themes, schedules and more.
- Words-only and PowerPoint presentations are unchanged. **✦** on one makes a designed copy and leaves the original (PowerPoint slides stay pictures, not editable words).

## Presentations and themes
- **Presentations** are reusable slide decks (welcome loops, announcements, sermon points) kept in the library: designed ones (see above), words-only ones in a theme, and PowerPoint imports.
- **Themes** set the font, layout and background (gradients, images or video loops). Click a theme to apply it to the selected schedule item; ★ makes it the default. Edit themes there or in Settings, including the Scripture reference's position and style and the text box colour.

## Before the service: ✓ Check
**Checks → ✓ Check this schedule** looks over the schedule and the computer and lists what to fix:
- **✕ problems:** a missing song, picture, video, audio file, PowerPoint slide or background; a display chosen in 🖥 Displays or the Display Manager that isn't connected, or identical displays SanctuaryCue needs you to confirm; no internet for a YouTube video, or a YouTube video that can no longer play.
- **! things to look at:** a song with no words, a countdown to a time that has passed, a font that isn't installed, more screens switched on than displays, a sound output that isn't plugged in, a failed or week-old backup.

- **1.43:** every picture, video and sound is opened, so a file this computer can't play is found; OBS and its scenes; cameras that aren't there; room on the disk, memory and the graphics chip; someone on the team who can't come.

Click a line to jump to that schedule item. The check also runs by itself at start-up, when you switch schedules and when you open the screens; a red number on the **Checks** tab means it found something.

## Updates and the diagnostic log
- The installed app looks for a new version on GitHub at start-up and every few hours, and downloads it in the background. A blue **⬆ Update to …** button then appears. The update **installs the next time you close SanctuaryCue**: nothing restarts during a service. Click the button and **Restart and install** to install it now.
- ⚙ Settings → **Updates and troubleshooting** shows your version, has **Check now**, and can switch automatic checks off.
- The portable copy can't update itself; it tells you when a new version is out.
- SanctuaryCue keeps a **diagnostic log** of start-ups, screens, displays connecting and disconnecting, crashes and errors (never song words or anything you type). If something goes wrong, ⚙ Settings → **Save the log to send…** saves a copy to send to whoever is helping you, or to attach to a GitHub issue.

## Backup
Backups (⚙ Settings → 🛟 Backups…) have everything, media included; since 1.46 also the earlier versions of designed presentations and what is in the recycle bin.

**Export** saves your songs, schedules, themes and settings as JSON. **Import** reads it back. Media files aren't included in the backup; to move one schedule with its media, use **💾 Save**.

## Developing
See [Building from source](../README.md#building-from-source) and [How the code is laid out](ARCHITECTURE.md).
