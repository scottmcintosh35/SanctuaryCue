"use strict";
/* --- Settings & themes --- */
/* --- Help --- */
const K = k => `<kbd>${k}</kbd>`;
const HELP = [
 ['start', 'Getting started', `<h3>Getting started</h3>
  <p>SanctuaryCue shows song lyrics, Bible verses, pictures, videos and announcements on the screens in your church while you control everything from this window.</p>
  <div class="tip">Setting up for the first time? <b>⚙ Settings → 🧭 Set up step by step…</b> looks at what is there and leads you through the rest. See <a href="#" data-help="guides">Set up step by step</a>.</div>
  <h4>Your first Sunday in five steps</h4><ol>
   <li><b>Connect the projector or TV</b> as a second display, then click <b>Screens &amp; Livestream → 🖥 Displays</b> at the top to choose which screen shows the Output (Auto picks the next free display).</li>
   <li><b>Build the schedule</b> (the order of service, top-left): drag songs, scriptures, media and presentations from the library at the bottom into it, or select one and click <b>＋</b>.</li>
   <li>Click <b>▶ Screens</b> to open the Output on the projector. Click it again (it then says <b>■ Close screens</b>) to close them.</li>
   <li><b>Double-click</b> a schedule item to put its first slide on the screens, then press ${K('→')} or ${K('Space')} to go to the next slide.</li>
   <li>Press ${K('Esc')} to clear everything, or ${K('B')} for a black screen.</li></ol>
  <div class="tip">Before each service, click <b>Checks → ✓ Check this schedule</b>: it lists anything missing (songs, pictures, videos, the projector) while there is still time to fix it. See <i>Before the service</i>.</div>
  <div class="tip">Tip: the big preview at the top right always shows exactly what the audience sees. <b>Output: ON/OFF</b> blanks every audience screen while you keep working.</div>
  <div class="tip">Planning at home? Build the schedule on your own computer, click <b>Schedule → 💾 Save to a file</b>, and open that file on the church computer. See <i>Planning at home, presenting at church</i>.</div>
  <div class="tip">Coming from EasyWorship? <b>⇪ Import from EasyWorship…</b> (Songs or Presentations tab) copies your song library, and <b>Schedule → 📂 Open a file</b> opens EasyWorship schedules (.ewsx).</div>`],
 ['layout', 'The main window', `<h3>The main window</h3>
  <h4>The tabs at the top</h4><p>Click a tab to open its list, then click what you need. ${K('Esc')}, or a click anywhere else, closes the list; the screens are not touched.</p><ul>
   <li><b>Schedule</b>: ＋ New schedule, 📅 Calendar, ✎ Rename or change date, 💾 Save to a file, 📂 Open a file, 🖨 Run sheet, 🗑 Delete this schedule.</li>
   <li><b>Checks</b>: ☀ Sunday check, ✓ Check this schedule. A red number on the tab is how many problems the check found.</li>
   <li><b>Screens &amp; Livestream</b>: 🖥 Displays, ▦ Layouts, 📡 Stream Overlay (for OBS).</li>
   <li><b>Tools</b>: 📱 Phone Remote, 📥 Import, 📤 Export, ⚙ Settings.</li>
   <li>Always in view: the list of schedules, <b>🔍</b> (or ${K('Ctrl+K')}) to <a href="#" data-help="find">find anything</a>, <b>↶ ↷</b>, <b>▶ Screens</b> and <b>❓ Help</b>.</li></ul>
  <h4>The parts of the window</h4><ul>
   <li><b>Schedule</b> (left): the items for this service in order. Switch schedules with the list at the top.</li>
   <li><b>Slides</b> (middle): every slide of the selected item. Click a slide to put it live; the live slide is outlined in red.</li>
   <li><b>Live</b> (right): the preview of the screens, the clear buttons, Prev/Next, the audio player, <i>Next up</i>, alerts, the ticker, the stage message, sermon notes and the timer. You can move and hide these boxes.</li>
   <li><b>Library</b> (bottom): tabs for Songs, Scriptures, Media, Presentations and Themes. Drag the divider to make it taller or shorter.</li>
   <li>Most of the window can be resized and rearranged: see <a href="#" data-help="arrange">Arranging the window</a>.</li></ul>`],
 ['arrange', 'Arranging the window', `<h3>Arranging the window</h3>
  <p>Set the window up the way you like it. Everything here is remembered the next time you open SanctuaryCue.</p><ul>
   <li><b>Schedule width:</b> drag the right edge of the Schedule column (it turns gold) to make it wider or narrower. Double-click the edge to put it back.</li>
   <li><b>Schedule pictures:</b> click <b>−</b> or <b>＋</b> next to <i>Drag items here</i> at the top of the Schedule, or hold ${K('Ctrl')} and turn the mouse wheel over the Schedule.</li>
   <li><b>Slide size:</b> use the <b>Slide size</b> bar at the bottom right of the slides in the middle (<b>−</b>, the slider, <b>＋</b>), or hold ${K('Ctrl')} and turn the mouse wheel over the slides. The words get bigger with the slides.</li>
   <li><b>Library height:</b> drag the line between the slides and the library at the bottom.</li>
   <li><b>The library’s left box</b> (song collections, Bibles, media folders): drag the line on its right edge (it turns gold) to make it wider or narrower, for example to read the full names of your Bibles. Double-click the line to put it back.</li>
   <li><b>Move a box on the right:</b> drag it by the <b>⠿</b> in its top-left corner, up or down, and let go where you want it.</li>
   <li><b>Hide a box:</b> click the <b>×</b> in its top-right corner. Its keyboard shortcuts still work.</li>
   <li><b>Bring boxes back:</b> click <b>⚙ Arrange boxes</b> at the bottom of the right-hand column and tick the ones you want. <b>Reset</b> there shows them all again in the original order.</li></ul>`],
 ['schedule', 'Building a schedule', `<h3>Building a schedule</h3><ul>
   <li>Drag anything from the library into the schedule, or use its <b>＋</b> button. Drop it between items to put it in a particular place.</li>
   <li>Drag items up and down to reorder them. <b>✕</b> removes an item (the song itself stays in the library).</li>
   <li>Each item shows a small picture of its first slide with the background it will use, so you can see at a glance what comes next.</li>
   <li>Click <b>＋ notes</b> under an item (it shows when you point at or select the item) to add a note for whoever runs the screens, such as “repeat the chorus twice”. The note then shows under the item; click it to change or remove it. Notes go with the schedule in <b>💾 Save</b>.</li>
   <li><b>＋ Header</b> adds a divider such as “Worship” or “Message”. <b>＋ Text slides</b> makes quick announcement slides. <b>＋ Countdown</b> adds a clock for before the service.</li>
   <li>Drop a picture or video from Media onto the middle of a song to use it as that song's background (🖼 / 🎞 shows on the item; click it to remove).</li>
   <li>Keep several schedules (Sunday morning, evening, youth…) and pick one from the list at the top. Give each a date and they sort into Upcoming and Past; see <a href="#" data-help="calendar">Schedules by date, templates and last week</a>.</li>
   <li><b>🖨 Run sheet</b> prints the schedule for the pastor, band and sound desk: every item with its song order (Verse 1 → Chorus…), slide timers, stop times and your notes. Tick <i>include the sermon notes</i> to add them on their own page. <b>Save as PDF…</b> makes a file you can email or text.</li>
   <li><b>↶ / ↷</b> at the top (or ${K('Ctrl+Z')} / ${K('Ctrl+Y')}) undo and redo changes: a removed schedule item, a deleted song, an edit. The last 40 changes can be undone. Publishing a designed presentation isn't one of them: use <i>⋯ → Earlier versions</i> in the designer.</li>
   <li><b>Schedule → 💾 Save to a file</b> saves the current schedule, with everything it uses, to a <i>.sancue</i> file; <b>📂 Open a file</b> opens one (or an EasyWorship <i>.ewsx</i> schedule).</li></ul>`],
 ['calendar', 'Schedules by date, templates and last week', `<h3>Schedules by date, templates and last week</h3><ul>
   <li><b>＋ Schedule</b> asks for a name and the <b>date of the service</b> (it suggests the next free Sunday), and what to <b>start with</b>: an empty schedule, a copy of the one that's open, a copy of <b>last week's service</b>, one of your <b>templates</b>, or a copy of any other schedule.</li>
   <li>A copy keeps the headers, songs (with their arrangements and keys), Scripture, media, notes and timings, so you only change what's different this week.</li>
   <li>The list at the top groups schedules into <b>Upcoming</b>, <b>No date</b> and <b>Past</b>. <b>Schedule → ✎ Rename or change date</b> renames a schedule or changes its date.</li>
   <li><b>📅</b> opens the calendar: every service on its day. Click a day to open its schedule, or to plan a new one on that day. Below it are all upcoming and past services (the archive), each with <b>Open</b> and <b>Copy…</b>.</li>
   <li><b>Templates:</b> in 📅, <b>⭐ Save “…” as a template</b> keeps the schedule that's open, for example your usual order of service with its headers, countdown and welcome slide. New schedules then start from it. Rename or delete templates in 📅 too.</li></ul>
  <div class="tip">Most churches save their usual Sunday once as a template, then each week click <b>Schedule → ＋ New schedule</b> → <b>Create</b> and swap in that week's songs and readings.</div>`],
 ['find', 'Finding anything (Ctrl+K)', `<h3>Finding anything (${K('Ctrl+K')})</h3><ul>
   <li>Press ${K('Ctrl+K')}, or click <b>🔍</b> at the top, and type. One box searches song titles, hymn numbers, authors and <b>lyrics</b>, Bible references (<i>jn 3:16</i>), pictures and videos (and their tags), audio, YouTube videos, presentations, schedules and these help pages.</li>
   <li>${K('↑')} ${K('↓')} choose, ${K('Enter')} opens the result (a song or verse appears in the middle, ready to go live), and ${K('Ctrl+Enter')} or <b>＋</b> adds it to the end of the schedule. ${K('Esc')} closes the box.</li>
   <li>Songs show when they were last used, or that they are already in this schedule.</li></ul>`],
 ['takeaway', 'Planning at home, presenting at church', `<h3>Planning at home, presenting at church</h3>
  <p>You can build the service on your own computer and run it on the church computer. Install SanctuaryCue on both.</p>
  <h4>At home</h4><ol>
   <li>Build the schedule as usual: songs, scriptures, presentations, PowerPoints, pictures, videos, audio, countdowns, YouTube links.</li>
   <li>Click <b>Schedule → 💾 Save to a file</b> at the top and save the <i>.sancue</i> file to a USB stick, OneDrive, Google Drive or Dropbox, or email it to yourself.</li></ol>
  <h4>At church</h4><ol>
   <li>Click <b>Schedule → 📂 Open a file</b> and choose the file, drag the file onto the SanctuaryCue window, or just double-click it.</li>
   <li>The schedule appears and becomes the current one. Songs, presentations, themes, pictures, videos and audio it needs are added to the church computer's library.</li></ol>
  <ul><li>Songs and presentations already on the church computer are matched, so you don't get doubles. If you edited a song at home that came from the church computer, the church copy is updated to your version.</li>
   <li>If a schedule with the same name already exists, you are asked whether to replace it or keep both.</li>
   <li>The file includes your pictures, videos and audio, so it can be large. YouTube videos are saved as links and still need internet at church.</li>
   <li>Bibles aren't copied, but the verses you put in the schedule are, so scripture slides still work.</li></ul>`],
 ['live', 'Going live', `<h3>Going live</h3><ul>
   <li><b>Double-click</b> a schedule item, or click a slide in the middle, to show it.</li>
   <li>${K('→')} ${K('Space')} ${K('Page Down')} next slide, ${K('←')} ${K('Page Up')} previous. At the end of an item it carries on into the next one.</li>
   <li><b>Review before live</b> (in <i>Next up</i>): clicking a slide only cues it; press ${K('Enter')} or <b>Take live</b> to show it.</li>
   <li><b>Clear</b> buttons: ${K('Esc')} everything, ${K('F2')} the words, ${K('F3')} the background, ${K('F4')} the logo screen, ${K('F6')} the small brand mark, ${K('B')} black.</li>
   <li><b>Cut / Fade</b> sets how slides change; songs can have their own transition in the editor.</li>
   <li><b>Output: ON/OFF</b> sends black to every audience screen; the foldback keeps working.</li></ul>`],
 ['check', 'Before the service: ✓ Check', `<h3>Before the service: ✓ Check</h3>
  <p>Click <b>Checks → ✓ Check this schedule</b> at the top before people arrive. It looks over the whole schedule and the computer and lists anything to fix, so nothing goes wrong in front of the congregation.</p><ul>
   <li><b style="color:#ff6b6b">✕ Problems to fix:</b> a song, picture, video, audio file or PowerPoint slide that is missing; a background that is missing; a display chosen in 🖥 Displays that isn't connected; no internet for a YouTube video, or a YouTube video that can't be played any more.</li>
   <li><b style="color:#e8a33d">! Things to look at:</b> a song with no words, a countdown to a time that has already passed, a font that isn't installed on this computer, more screens switched on than displays connected, a sound output that isn't plugged in, or a backup that failed or is over a week old.</li>
   <li>Click a line about a schedule item to jump to that item.</li>
   <li>The check also runs by itself when SanctuaryCue starts, when you switch schedules and when you open the screens. If it finds a problem, the <b>Checks</b> tab shows a red number.</li></ul>
  <div class="tip">Scripture text is saved inside the schedule, so Bible verses always show, even on a computer without that Bible.</div>`],
 ['songs', 'Songs', `<h3>Songs</h3><ul>
   <li><b>＋ New song</b> opens the editor. Type or paste the lyrics; put a label such as <i>[Verse 1]</i>, <i>[Chorus]</i> or <i>Bridge</i> on its own line above each section, and leave a blank line between slides.</li>
   <li><b>Arrangements</b> set the order the sections are sung in (for example V1 C V2 C B C) without retyping them; pick the arrangement in the middle panel.</li>
   <li><b>Reflow</b> re-splits the slides into 1, 2, 3 or 4 lines each.</li>
   <li><b>Import</b> reads SongSelect .txt / .usr files, ChordPro files (with chords), plain text and SanctuaryCue backups. You can also drop files onto the window.</li>
   <li><b>⇪ Import from EasyWorship…</b> copies every song from EasyWorship 6, 7 or 8 on this computer (see <i>Moving from EasyWorship</i>).</li>
   <li><b>☁ SongSelect</b> (Songs → Online): click <b>Open SongSelect in my web browser</b> and sign in with your CCLI account there. <i>Download → Lyrics</i> on any song saves it to your Downloads folder, and SanctuaryCue adds it to your library straight away (it watches for 3 hours after you click). CCLI's sign-in check doesn't work inside SanctuaryCue's own window, which is why your browser is used.</li>
   <li>The CCLI song number and your licence number (in Settings) can show on the first slide or every slide.</li>
   <li><b>Last used</b> shows when each song was last on the screens and how many times (for example <i>3 weeks ago (5×)</i>). Click the column heading to sort by it: most recently used first, then least recently used first, which helps you bring back songs you haven't sung for a while. The song editor's <b>Info</b> tab lists every date. This history stays when you clear the CCLI report.</li></ul>`],
 ['editor', 'The song editor', `<h3>The song editor</h3><ul>
   <li>The left side is the words (or a list of slides). The middle shows the slide as the audience will see it.</li>
   <li>Right-hand tabs: <b>Slide</b> (theme, background colour, gradient or media, show or hide the words), <b>Text</b> (any font installed on this computer, Auto or fixed size, colour, spacing, alignment, bold, capitals, shadow, outline: tick <i>Shadow</i> or <i>Outline</i> to choose its colour, strength, softness and distance, or its thickness), <b>Transition</b> (Cut, Fade, Push, Rise, Zoom, Blur, Wipe, and auto-advance), <b>Layout</b> (screen shape, lines per slide, loop) and <b>Info</b> (author, copyright, CCLI number).</li>
   <li><b>Apply changes to items in schedules</b> makes songs already in a schedule pick up the new look.</li></ul>`],
 ['bible', 'Scriptures', `<h3>Scriptures</h3><ul>
   <li>Open the <b>Scriptures</b> tab, choose a translation and type a reference such as <i>John 3:16-18</i>. Book names complete as you type (<i>gen</i> → Genesis).</li>
   <li>The <b>King James Version is built in</b> and works with no internet at all. The other public-domain versions are looked up online; Bibles you import work offline too.</li>
   <li><b>Two versions side by side:</b> under <b>Side by side</b> pick a second version (e.g. + WEB, or a Bible you imported such as a Spanish one). The verse list gets a second column and every slide shows the two versions next to each other, each with its name above it. Pick <i>One version only</i> to go back.</li>
   <li>Tick the verses you want, then add them to the schedule. Each verse becomes a slide with the reference underneath.</li>
   <li><b>📖 Scripture themes:</b> under <b>Look on the screen</b> (or in the <b>Themes</b> tab), click a ready-made look such as Parchment, Night Watch, Lectern, Clean Light or Livestream Verse. Every Bible passage then uses it. <b>Edit</b> changes its font and colours and where the reference goes. To give one passage its own look, select it in the schedule and click a theme in the Themes tab.</li>
   <li>Import Bibles you have in XML form (Zefania, OpenSong; .xml or .zip) by dropping them on the window. They are stored on this computer and work without internet.</li></ul>`],
 ['media', 'Media and backgrounds', `<h3>Media and backgrounds</h3><ul>
   <li><b>＋ Add</b> pictures and videos, or drop them on the window. Click a thumbnail to show it on the screen <b>by itself</b> (the words are hidden). Click it again, or take any slide live, and it goes away.</li>
   <li>SanctuaryCue comes with <b>free backgrounds and video loops</b>. If you deleted them, <b>✦ Add the free backgrounds</b> brings them back.</li>
   <li>Drag a picture or video onto a song in the schedule (or onto its slides in the middle) to give that song its own background. That is how to put a picture <b>behind</b> the words.</li>
   <li>Drag media into the schedule to make it a cue of its own. Videos can loop, and tick <i>sound</i> (top right of the middle panel) to start them with their sound on.</li>
   <li>Video sound plays <b>only from the Output screen</b> (the projector), so open the screens to hear it. The previews in this window, the Alternate output and the foldback stay silent.</li>
   <li>While a video is live, the bar under the Live preview controls it on every screen: <b>⏸ / ▶</b> pause and play, <b>⏮</b> start again, drag the position slider to jump, <b>🔊 / 🔇</b> sound on or off, and the volume slider.</li>
   <li><b>L</b> on a picture makes it your logo: ${K('F4')} shows the logo screen and ${K('F6')} a small brand mark in the corner.</li>
   <li><b>✎</b> on a picture or video changes its name, folder, category, <b>tags</b> and where it is from. More: <i>Folders, recycle bin and cleaning up</i>.</li>
   <li>If a file goes missing, its thumbnail says so. <b>Replace file…</b> (there, in ✎, or in <b>✓ Check</b>) picks the file again, or a new one, and every schedule, theme and song that used it gets it. For audio, use <b>⇄</b>.</li></ul>`],
 ['medialib', 'Folders, recycle bin and cleaning up', `<h3>Folders, recycle bin and cleaning up</h3><ul>
   <li><b>At the side of Media:</b> favourites, recently used, folders, collections, categories and tags. Click one; click it again to stop. Drag cards onto a folder.</li>
   <li><b>Several at once:</b> tick the boxes on the cards (${K('Shift')} + click for all between). The bar above them changes tags, folder and more, exports, or deletes. While something is ticked, a click only chooses: nothing goes on the screens.</li>
   <li><b>Search</b> takes words in any order. Also: <i>"two words"</i> together, <i>-easter</i> to leave out, <i>tag:christmas</i>, <i>is:favourite</i>, <i>is:unused</i>, <i>is:missing</i>, <i>size&gt;20mb</i>, <i>longer&gt;3:00</i>.</li>
   <li><b>🔍</b> shows or plays a file for you alone, and says what uses it.</li>
   <li><b>Deleted files</b> wait in the <b>🗑 Recycle bin</b> for 30 days (you can change that there). <b>Restore</b> brings one back, and all that used it works again. A file that something still uses is never deleted by itself.</li>
   <li><b>✓ Check and clean up…</b> finds missing files, files this computer can't show, exact duplicates and files nothing uses.</li>
   <li><b>⇪ Export…</b> makes one file with pictures, videos and audio for another computer. Drop it on SanctuaryCue there.</li>
   <li><b>Media packs…</b> has backgrounds for Christmas, Easter, Communion and more. They need no internet and are free to use.</li>
   <li><b>Songs and presentations</b> have boxes too, for tags, favourites, export and delete. <b>⋯</b> on a presentation sets its folder.</li>
   <li><b>⚙ Settings → ✓ Check the library…</b> finds links that lead nowhere and puts them right.</li></ul>`],
 ['audio', 'Audio', `<h3>Audio</h3><ul>
   <li>Media → <b>♪ Audio</b>: add MP3, WAV, M4A, FLAC, OGG and more. Click ▶ to play; the <b>Audio</b> box on the right has volume, seek, loop and fade out.</li>
   <li>Drag audio into the schedule to play it as part of the service. It plays without changing the screens.</li>
   <li>Pick the output (for example the sound desk) under <i>Play through</i>. For WMA and other unusual formats, install FFmpeg and point SanctuaryCue at it.</li></ul>`],
 ['youtube', 'YouTube videos', `<h3>YouTube videos</h3><ul>
   <li>Media → <b>▶ YouTube</b>: click <b>＋ Add a YouTube link</b> (or press ${K('Ctrl')}+${K('V')} on that tab), or <b>Browse YouTube…</b> and choose <i>＋ Add this video to SanctuaryCue</i> at the top of that window.</li>
   <li>Drag the video into the schedule and double-click it to play it full screen with sound. Pause, mute, restart, stop, start/stop times and what happens at the end are in the middle panel.</li>
   <li>Videos stream from YouTube, so you need internet. Some videos show an ad first, and some owners don't allow playing outside youtube.com.</li></ul>`],
 ['pres', 'Presentations and PowerPoint', `<h3>Presentations and PowerPoint</h3><ul>
   <li>Presentations are reusable decks: welcome loops, announcements, sermon points. <b>＋ New presentation</b> makes one in the editor; set slides to advance automatically and loop for a pre-service loop.</li>
   <li><b>Slide timer</b> (announcements, welcome loops): click the presentation in the schedule, then in the middle panel pick <b>Slide timer</b>, e.g. <i>10 s</i>, and tick <b>loop</b> to go round again after the last slide. Take the first slide live and it moves on by itself, like the countdown. The live slide shows <b>next in 7 s</b> while it counts down.</li>
   <li>To give one slide a different time, click the <b>⏱</b> on that slide's label and type the seconds (it turns orange). Leave it empty to go back to the slide timer. A slide can have its own time even when the slide timer is off.</li>
   <li><b>Stop at</b> a time: put a time of day in <b>stop at</b> (e.g. 11:00 AM). When the clock reaches it, the loop stops and the next item in the schedule goes live, just like a countdown set to <i>go to the next item</i>. The live slide shows <b>ends 11:00 AM (12:34)</b>, and the schedule shows <i>stops 11:00 AM</i> under the item. If you take it live after that time it simply keeps looping until you click something else.</li>
   <li>The timer pauses while the text is cleared or the screen is black, and stops when you click a different item. Text slides (＋ Text slides) have the same slide timer.</li>
   <li><b>PowerPoint:</b> drag .pptx files onto the window, or click <b>⇪ Import PowerPoint…</b>. If PowerPoint is installed, every slide comes in exactly as designed (as a picture), and its speaker notes show on the foldback screen. Without PowerPoint, the words come in as editable text slides.</li>
   <li><b>Slide timers and looping are kept.</b> If the PowerPoint advances slides by itself (<i>After</i> a number of seconds) and loops (<i>Loop continuously until Esc</i>), it does the same in SanctuaryCue. In the middle panel, <b>Slide timer</b> switches between PowerPoint's timings, by hand, or every few seconds, and <b>Loop</b> turns looping on or off. Each slide shows its time, e.g. ⏱ 5 s; click it to give that slide its own time. Decks imported before version 1.9.1 need importing again to get their timings.</li>
   <li>PowerPoint transitions become a cross-fade of about the same length.</li>
   <li><b>✎</b> renames an imported deck and <b>✕</b> removes it.</li>
   <li>Animations and embedded videos inside PowerPoint slides aren't kept; add videos through Media instead.</li>
   <li><b>⇪ Import from EasyWorship…</b> brings in EasyWorship's presentations as text slides, keeping their timers and looping.</li></ul>`],
 ['easyworship', 'Moving from EasyWorship', `<h3>Moving from EasyWorship</h3>
  <p>SanctuaryCue reads EasyWorship 6, 7 and 8 files. EasyWorship itself is never changed.</p>
  <h4>Your song library</h4><ol>
   <li>On a computer with EasyWorship, open the <b>Songs</b> (or <b>Presentations</b>) tab and click <b>⇪ Import from EasyWorship…</b></li>
   <li>SanctuaryCue finds EasyWorship's library and tells you how many songs and presentations are new. Click <b>Import</b>.</li>
   <li>Songs you already have (same title and author, or same CCLI number) are left alone.</li></ol>
  <p>On a computer without EasyWorship, copy EasyWorship's <i>Databases\\Data</i> folder (in <i>C:\\Users\\Public\\Documents\\Softouch\\Easyworship\\Default\\v6.1</i>) from the old computer, then choose <b>Use a different folder…</b> and pick <i>Songs.db</i> in the copy.</p>
  <h4>Schedules</h4><ul>
   <li>In EasyWorship, save the schedule (File → Save, an <i>.ewsx</i> file). In SanctuaryCue, click <b>Schedule → 📂 Open a file</b> or drag the file onto the window.</li>
   <li>Songs (in EasyWorship's order of verses and choruses), scriptures, presentations (with slide timers and looping), pictures, videos and audio come across.</li>
   <li>EasyWorship schedules don't contain the picture and video files themselves, only their names. SanctuaryCue finds them in EasyWorship's media folder, so open the schedule on a computer where EasyWorship has those files. Anything it can't find shows as a ⚠ line in the schedule.</li>
   <li>Themes, fonts and slide layouts don't come across; your SanctuaryCue themes are used. PowerPoint files inside EasyWorship schedules need importing as PowerPoint files.</li></ul>`],
 ['countdown', 'Countdown and timer', `<h3>Countdown and timer</h3><ul>
   <li><b>＋ Countdown</b> (above the schedule) adds a big countdown for before the service. Count down to a time (e.g. 10:30) or for a number of minutes, choose the words, and what happens at zero: stay on 0:00, show a message, or go to the next item.</li>
   <li>The <b>Timer</b> box on the right is a smaller timer for sermons and segments. It shows on the foldback and, if you tick <i>on output</i>, in the corner of the screens. ${K('T')} starts and pauses it.</li></ul>`],
 ['themes', 'Themes', `<h3>Themes</h3><ul>
   <li>A theme is the look of the words: font, size, colour, position, shadow and background.</li>
   <li>The <b>Themes</b> tab lists them; click one to edit it. Choose the default theme in Settings; any item can use a different theme from the list in the middle panel.</li>
   <li><b>📖 Scripture themes…</b> offers ready-made looks for Bible passages; the one you pick is used for all Scripture (Settings → Scripture theme).</li>
   <li>In the theme editor, <b>Scripture reference</b> sets where the reference goes (above or below the words), its style (plain, spaced caps or italic), size, colour and an accent line. <b>Text box colour and strength</b> sets the box behind the words.</li></ul>`],
 ['studio', '🎨 Studio: design graphics', `<h3>🎨 Studio</h3>
  <p>Design welcome slides, announcements, sermon series graphics and QR codes. Open it from <b>Media → 🎨 Studio: design a graphic…</b>.</p><ul>
   <li><b>▦ Templates</b> start you off in your brand colours. <b>Your designs</b> are listed there too, to open again.</li>
   <li><b>T Text</b>, <b>◆ Shapes</b> (rectangle, circle, triangle, star, cross, heart, line), <b>🖼 Pictures</b> from Media (as they are, with rounded corners, or in a circle) and <b>▣ QR code</b>.</li>
   <li>Click something to change it on the right; drag to move it (it snaps to the middle); drag a corner to resize. Text gets smaller by itself to fit its box.</li>
   <li><b>◐ Background</b>: a colour, a gradient, or a picture you can darken or soften.</li>
   <li><b>★ Brand kit</b>: your church name, colours, heading and body fonts, logo and web address. Templates, new text and every colour box use them.</li>
   <li><b>☰ Layers</b>: what's in front, and hide or lock things.</li>
   <li><b>💾 Save to Media</b> keeps it as a picture, ready to drag onto the schedule, use as a theme background or put in a playlist. Saving again updates the picture everywhere it's used. In Media, <b>✎ → 🎨 Edit in the Studio</b> opens it again.</li>
   <li><b>✦ Make a matching set…</b> makes Welcome, Announcements, Scripture, Prayer, Offering, Invitation and Closing pictures from one design, plus a lyrics background with no words and a lyrics theme to go with it. They're tagged in Media with the set's name.</li>
   <li><b>⇩ Export picture…</b> saves a PNG for the website, social media or the bulletin. The sizes include square posts and phone stories.</li></ul>
  <p>Check a QR code with your phone camera before Sunday.</p>`],
 ['sunday', 'Sunday check', `<h3>☀ Sunday check</h3>
  <p>Click <b>Checks → ☀ Sunday check</b> at the top when you arrive (in volunteer mode: <b>☀ Sunday check</b>). It works through the setup step by step:</p><ul>
   <li><b>Displays:</b> how many are connected. <b>Show numbers</b> puts a big number on each one.</li>
   <li><b>Open the screens:</b> opens the Output, and the Alternate output and foldbacks if they're switched on.</li>
   <li><b>Test slide:</b> shows a test slide on the screens. Walk to the back and check you can read it, then click <b>Yes</b> or <b>No</b>. Afterwards the screens go back to exactly what was showing.</li>
   <li><b>Test sound:</b> plays two chimes through the sound output chosen for audio, to check the mixer channel and volume.</li>
   <li><b>Check the schedule:</b> runs ✓ Check (missing files, fonts, backups and more). <b>See the details</b> opens the full list.</li>
   <li><b>Time:</b> when the service starts, if it has a start time in 📋 Plan.</li>
   <li><b>This computer:</b> room on the disk, free memory and the graphics chip.</li>
   <li><b>Cameras, OBS and sound inputs:</b> what is set up but isn't there.</li></ul>
  <p><b>↻ Run again</b> repeats the automatic steps after you fix something.</p>`],
 ['volunteer', 'Volunteer mode', `<h3>🔒 Volunteer mode</h3>
   <p>A screen for whoever runs the service. The library, editing, settings, Displays, export and import are hidden, so nothing gets changed by accident. Turn it on in <b>⚙ Settings → 🔒 Volunteer mode…</b>.</p>
   <h4>The simple screen</h4><ul>
   <li><b>The signs at the top</b> say what is going on: <i>Screens on</i>, <i>BLACK</i>, <i>Alert is showing</i>, <i>Livestream is on</i>. A sign with ✕ is switched off by pressing it.</li>
   <li><b>LIVE NOW</b> is what everyone sees. <b>NEXT</b> is what the Next button will show.</li>
   <li>Press <b>▶</b> next to an item to show it. Press a slide in the middle to show that slide.</li>
   <li><b>Back</b>, <b>Next</b>, <b>Clear</b> (words off, background stays), <b>Black</b> and <b>Logo</b> are at the bottom, then the buttons you chose, then <b>More</b>: audio, alerts, lower thirds, the timer and the rest.</li>
   <li><b>🚨 Emergency</b>: everything black, hide the livestream, stop all sound, and who to ask for help.</li></ul>
   <h4>For the person who sets it up</h4><ul>
   <li><b>Simple or Classic</b>: Classic is the usual window with less on it.</li>
   <li><b>What volunteers may do</b>: switch parts off, or allow changing the order of the schedule and correcting a spelling mistake. The words are corrected in the library too, everywhere that line stands in the item.</li>
   <li><b>Their own buttons</b>: up to eight, such as an alert, a name, a song from Audio, a five-minute timer, a livestream screen, a camera scene. A button works even if you switched that part off.</li>
   <li><b>PIN</b>: needed to go back to the full app with <b>🔒 Volunteer mode</b> at the top. It prevents accidents; it isn't a security lock for the computer. The phone remote and Stream Deck buttons keep working.</li>
   <li><b>🖨 Quick-reference guide</b>: one page to print for the desk, made from what you chose here.</li></ul>
   <p>New volunteers: see <a href="#" data-help="training">Practising</a>.</p>`],
 ['training', 'Practising: 🎓', `<h3>🎓 Practising</h3><ul>
   <li><b>🎓 Practise</b> (at the top in volunteer mode, or in Settings → 🔒 Volunteer mode…) opens a window with a sample service and the volunteer's screen.</li>
   <li>A coach asks for one thing at a time: start the service, go on, go back, jump to a slide, take the words off, show an alert, start a timer, put a mistake right, handle an emergency. <b>Show me</b> points at what to press, <b>Skip</b> goes on.</li>
   <li>Nothing in that window reaches the screens, the livestream, OBS or your library, so it can be done at any time, even during a service on the same computer.</li>
   <li><b>Practise with</b> your own schedule opens it without the coach. To go through a service with timing and OBS, use <a href="#" data-help="rehearse">Rehearsing a service</a>.</li>
   <li>What was done is remembered on this computer only. <b>Start over for someone new</b> clears it.</li></ul>`],
 ['guides', '🧭 Set up step by step', `<h3>🧭 Set up step by step</h3><ul>
   <li><b>⚙ Settings → 🧭 Set up step by step…</b> has a guide for the first start, the main displays, foldback monitors, OBS, USB audio, cameras, branding and backups.</li>
   <li>Each step looks at your computer and says what it found: a green ✓ is done. The button opens the window where you do it, and <b>🧭 Back to…</b> at the bottom brings you back to the guide.</li>
   <li>Steps marked <i>if you want</i> can be left out.</li></ul>`],
 ['access', '♿ Accessibility', `<h3>♿ Accessibility</h3><p><b>⚙ Settings → ♿ Accessibility…</b>. These change this window and the Production window on this computer, never the screens or the livestream.</p><ul>
   <li><b>Size of the text and buttons</b>: 100, 110, 125 or 150%, as far as the window has room.</li>
   <li><b>High contrast</b>, and <b>less movement</b>. Windows' own contrast themes and <i>Animation effects</i> are followed too.</li></ul>
   <h4>Without a mouse</h4><table>
   <tr><td>${K('Tab')}, ${K('Shift')}+${K('Tab')}</td><td>From part to part. A yellow ring shows where you are</td></tr>
   <tr><td>${K('↑')} ${K('↓')} ${K('←')} ${K('→')} ${K('Home')} ${K('End')}</td><td>Inside a list: the schedule, the slides, songs, pictures</td></tr>
   <tr><td>${K('Space')}</td><td>Press it: choose the item, show the slide</td></tr>
   <tr><td>${K('Enter')}</td><td>The same as a double-click: show the item, add the song to the schedule</td></tr>
   <tr><td>${K('Alt')}+${K('↑')} ${K('↓')}</td><td>Move an item in the schedule</td></tr>
   <tr><td>${K('Esc')}</td><td>Close a window without saving. With no window open: clear the screens</td></tr>
   <tr><td>${K('Shift')}+${K('F1')}</td><td>Help about the part you are in</td></tr></table>
   <p>While the ring is on something, ${K('Space')}, ${K('Enter')} and the arrows belong to it. Click anywhere with the mouse, or use ${K('Page Down')} and ${K('Page Up')}, and they run the service again.</p>
   <p>Every button and field has a name for screen readers (Narrator, NVDA). What is on the screens is said when it changes in the simple volunteer screen.</p>`],
 ['lowerthird', 'Lower thirds: names and references', `<h3>Lower thirds: names and references</h3><ul>
   <li>The <b>Lower third</b> box on the right puts a name and a second line (a title, a Bible reference) in a band at the bottom of the screen, over whatever is showing. The slide stays as it is.</li>
   <li>Type the two lines, choose how long (or <i>Until hidden</i>) and click <b>Show</b>. <b>📖</b> fills them in from what's on screen: the Bible reference, or the song and its author.</li>
   <li><b>★ Save</b> keeps it in the list above for next week; choose it there to fill the lines in.</li>
   <li><b>🎨 Style</b> sets the look (band, full-width bar, name tag, text only or frosted glass), how it comes in and goes out (slide, rise, wipe, fade, zoom or none: <b>▶ Play it</b> shows it), the accent colour, position (left, centre, right), how dark the background is and the font.</li>
   <li>It shows on the Output, the livestream overlay and OBS, and on the Alternate output when its <i>Audience alerts</i> are on. <b>Esc</b> (clear all) hides it.</li>
   <li>A slide can show one by itself: ⚡ slide actions → <b>Show a lower third</b>. Stream Deck buttons can too (<i>lt?n=1</i>, <i>ltHide</i>; see <a href="#" data-help="remote">Phone remote</a>).</li>
   <li>If you don't use it, hide the box with <b>⚙ Arrange boxes</b> in the right-hand column.</li></ul>`],
 ['playlist', 'Media playlists (slideshows)', `<h3>Media playlists (slideshows)</h3><ul>
   <li>A playlist is a set of pictures and videos that play one after another by themselves, for example announcements before the service or a lobby slideshow.</li>
   <li>In <b>Media</b>, click <b>▶ New playlist…</b>. Click pictures and videos to add them in order (↑ ↓ to change it), or choose <b>Everything tagged</b> and a tag: anything you tag later joins it by itself.</li>
   <li>Set how long each picture shows. Videos play to the end, without sound. <i>Start again after the last one</i> makes it loop; <i>Show whole pictures</i> stops pictures being cropped.</li>
   <li><b>Add to the schedule</b> puts it in the schedule like any item: double-click it to start. <b>✎ Edit playlist</b> at the top of the middle panel changes it.</li>
   <li>To run it on the lobby screen while the Output shows something else, select it and click <b>➜ Alternate</b> (see <a href="#" data-help="altown">The Alternate output on its own</a>).</li>
   <li><b>💾 Save</b> packs the playlist's pictures and videos into the schedule file.</li></ul>`],
 ['alerts', 'Alerts and stage messages', `<h3>Alerts and stage messages</h3><ul>
   <li><b>Scrolling ticker</b>: type announcements (one per line) in the <b>Scrolling ticker</b> box, pick a speed and click <b>Show ticker</b>. They scroll along the bottom of the Output (and Alternate output, if it shows alerts) until you click <b>Hide</b>. With <i>hide at next item</i> ticked, it goes away by itself when the next item goes live, e.g. when the pre-service loop stops at its <b>stop at</b> time. The phone remote has a Ticker button too.</li>
   <li><b>Audience alert</b>: type a message (or pick a template such as the nursery call) and click <b>Show</b>. It appears along the bottom of the screens, and can hide itself after a set time.</li>
   <li>Templates can have blanks like <i>{number}</i> that you fill in each time. <b>★ Save</b> keeps the current text as a template.</li>
   <li><b>Stage message</b> only appears on the foldback screen for the band and speaker (“Wrap up, 2 minutes”).</li></ul>`],
 ['hymns', 'Hymn numbers', `<h3>Hymn numbers</h3>
  <p>Give your songs their hymnal number and you can bring any hymn up in a second, even when it isn't on the schedule.</p><ol>
   <li>Open a song with <b>✎ Editor</b> and type its number in <b>Hymn / song number</b> (Song details, on the right). Numbers with a letter, such as 245a, work too.</li>
   <li>During the service, just <b>type the number</b> on the keyboard (not in a text box). A bar at the top shows the hymn it found.</li>
   <li>Press ${K('Enter')} to show its verses in the middle, then click a verse to put it on the screen. ${K('Shift+Enter')} adds it to the schedule instead; ${K('Esc')} cancels.</li></ol>
  <ul><li>The Songs tab has a <b>#</b> column, and searching for a number (e.g. <i>245</i>) finds that hymn first.</li>
   <li>The number also shows under the song in the schedule and on the <b>🖨 Run sheet</b>.</li></ul>
  <h3>Blank slide at the end of songs</h3>
  <ul><li>⚙ Settings → tick <b>Add a blank slide after the last slide of every song</b>. After the last verse, the next click clears the words (the background stays), and the click after that goes to the next item.</li>
   <li>To change it for one song only, open it in the <b>✎ Editor</b> and set <b>Blank slide after the last slide</b> to Yes or No.</li></ul>`],
 ['chords', 'Chords, key and tempo', `<h3>Chords, key and tempo for the band</h3>
  <p>Songs can carry chords, a key and a tempo. The <b>foldback</b> screen shows them to the band; the audience only ever sees the words.</p><ol>
   <li>Open a song in the editor (<b>✎ Editor</b>). In <b>Song details</b> on the right, fill in <b>Key</b> (e.g. G), <b>Tempo</b> (e.g. 72) and <b>Time</b> (e.g. 3/4).</li>
   <li>Type chords into the words in square brackets, just before the syllable they fall on:<br><code>Amazing [G]grace, how [G7]sweet the [C]sound</code><br>A line with only chords, such as <code>[G] [C] [D]</code> for an intro, works too.</li>
   <li>In <b>🖥 Displays</b> → Foldback, <b>Chords</b> and <b>Key &amp; tempo</b> are ticked to start with. Untick them if your foldback is for the preacher rather than the band.</li></ol>
  <ul><li><b>Play it in another key:</b> click the song in the schedule and pick <b>Key</b> in the middle panel. The chords on the foldback move with it, just for that schedule (the song itself is unchanged).</li>
   <li>The key and tempo show at the top of the foldback, under the song in the schedule, and on the <b>🖨 Run sheet</b>.</li>
   <li>ChordPro files (.cho, .pro, .chopro) import with their chords, key and tempo: use <b>Import</b> in the Songs tab or drop them on the window.</li></ul>`],
 ['notes', 'Sermon notes on the foldback', `<h3>Sermon notes on the foldback</h3>
  <p>The preacher's notes can show on the foldback (stage) screen next to the current slide. The audience never sees them.</p><ol>
   <li>Switch on the <b>Foldback</b> screen in <b>🖥 Displays</b> (once).</li>
   <li>In the <b>Sermon notes</b> box on the right, click <b>✎ Notes…</b>. Type or paste the notes, or click <b>Open a Word or text file…</b> to bring in a .docx or .txt file. Start a line with <b>#</b> to make it a heading (Word headings become headings automatically). Pick the text size and click <b>Save</b>.</li>
   <li>When the sermon starts, click <b>Show on foldback</b> (or press ${K('N')}). The notes fill the left of the foldback, with the current and next slide on the right.</li>
   <li>Turn the pages with <b>▼ Page down</b> / <b>▲ Page up</b>, or ${K(']')} and ${K('[')}. <b>⤒</b> goes back to the first page. The box shows which page the foldback is on.</li></ol>
  <ul><li>The preacher can turn the pages from a phone too: the <b>📱 Phone Remote</b> has Notes, ▲ and ▼ buttons.</li>
   <li>Notes belong to the schedule they were written in, and go with it in <b>💾 Save</b>, so you can write them at home.</li>
   <li>PowerPoint speaker notes still show in the foldback's <i>Current</i> box for each slide.</li></ul>`],
 ['plan', 'Planning a service: team, notes, calendar', `<h3>Planning a service</h3>
  <p><b>📋 Plan</b> above the schedule has four pages:</p><ul>
   <li><b>Order of service:</b> the start, how long each item takes, a <b>fixed start</b> for an item, who does it, and what the technicians should know.</li>
   <li><b>Team:</b> who serves and whether they said yes. SanctuaryCue sends nobody a message: print the plan or save it as a PDF.</li>
   <li><b>Notes</b> for the worship team, production and the technicians, and a list of things <b>to do</b>.</li></ul>
  <p><b>📅</b> shows the month and the week. <b>Regular services</b> makes, for example, every Sunday's service from a template some weeks ahead; one you delete isn't made again. <b>People</b> keeps the names, and <b>Archive</b> the services you put away. <b>Overview…</b> prints several weeks on one page.</p>`],
 ['rehearse', 'Rehearsing a service', `<h3>🎭 Rehearsing a service</h3>
  <p><b>📋 Plan → 🎭 Rehearse…</b> opens the whole service in a window with a purple edge. <b>Nothing in it reaches the screens, the livestream or your library.</b></p><ol>
   <li><b>▶ From the top</b> starts the clock and shows the first item. Go through the service as on Sunday.</li>
   <li><b>⏩ Skip the wait</b> jumps to the last ten seconds of a countdown, a timed slide or a <i>stop at</i> time.</li>
   <li><b>Report…</b> compares the times with the plan, and lists what would have happened outside and what went wrong, such as a scene OBS doesn't have.</li>
   <li><b>Use these times as the plan…</b> sends them to the main window, where you choose which to use.</li></ol>
  <ul><li>Sound cues run without sound until you tick <b>Sound</b>.</li>
   <li>OBS is only written in the report until you tick <b>Switch OBS for real</b>. The bar turns red then: if OBS is streaming, people see it.</li>
   <li>It doesn't test the projector, cables, cameras or sound desk. <a href="#" data-help="sunday">☀ Sunday check</a> is for those.</li></ul>`],
 ['timing', 'Service timing: ahead or behind', `<h3>Service timing: ahead or behind</h3><ul>
   <li>Click <b>📋 Plan</b> above the schedule. Type the time the service starts and a planned length for each item: minutes (<i>5</i>) or minutes and seconds (<i>3:30</i>). <b>Suggest lengths</b> fills in the empty ones from song slides, countdowns, audio and timed slides; check the songs.</li>
   <li>Each item in the schedule then shows its planned start and length (<i>⏱ 10:42 · 5 min</i>), and the window shows the total and when the service should end.</li>
   <li>During the service, a green bar under the Live preview shows the <b>time left</b> for the item on screen, whether you're <b>ahead or behind</b>, and when the service will end at this rate. It turns amber when you're more than 2 minutes behind and red when the item runs over.</li>
   <li>The foldback shows the same time left and ahead / behind, so the preacher can see it. Untick <b>Service timing</b> in 🖥 Displays to hide it, or place it where you like with <a href="#" data-help="fblayout">your own layout</a>.</li>
   <li>The start time counts only on the schedule's own date (or any day if it has none). Without a start time, timing counts from when the first item goes live.</li>
   <li>Copying a schedule keeps the lengths and start time, a template keeps the lengths, and the <b>Run sheet</b> prints them.</li></ul>`],
 ['screens', 'Screens and livestream', `<h3>Screens and livestream</h3><ul>
   <li><b>🖥 Displays</b> chooses where each screen goes: the main <b>Output</b>, an <b>Alternate output</b> (for example a lobby TV, with its own theme) and the <b>Foldback</b> for the stage, which shows the current and next slide, the clock, the timer and stage messages.</li>
   <li><b>Identify</b> shows a big number on each display so you can tell them apart.</li>
   <li>More screens, names for your displays, or one output on two projectors: <b>Display Manager…</b> in 🖥 Displays. See <a href="#" data-help="dm">The Display Manager</a> and <a href="#" data-help="layouts">Screen layouts</a>. To design slides of your own, see <a href="#" data-help="pdes">Presentation Designer</a>.</li>
   <li>If a projector or TV is unplugged or switched off during the service, its screen becomes a window on your monitor instead of covering the main window. When it comes back, changes resolution, or the computer wakes from sleep, the screens go back to their displays by themselves, and a message says what moved.</li>
   <li>The <b>Alternate output</b> copies the Output, or shows <b>its own item</b>: see <a href="#" data-help="altown">The Alternate output on its own</a>. <b>Foldback 2</b> is a second stage screen with its own layout, and either foldback can have <b>your own layout</b>: see <a href="#" data-help="fblayout">Foldback layouts</a>.</li>
   <li><b>▶ Screens</b> opens the screens; while they are open the same button reads <b>■ Close screens</b> and closes them all in one click.</li>
   <li><b>Stream Overlay</b> puts lower-third lyrics over your livestream camera: see <a href="#" data-help="obs">Livestream: OBS and the stream overlay</a>.</li></ul>`],
 ['dm', 'The Display Manager', `<h3>The Display Manager</h3>
  <p><b>🖥 Displays → Display Manager…</b> is for churches with more than one projector, TV or monitor. If you have one projector you don't need it: the Output goes on it as before.</p><ul>
   <li><b>Name your displays</b> (left column): type a name like <i>Main projector</i> or <i>Lobby TV</i>. SanctuaryCue recognises each display again when Windows renumbers them. Names stay on this computer; they are not in your backups.</li>
   <li><b>Add an output</b> (middle column): <b>+ Add output…</b> offers Main Sanctuary, Alternate Audience, Choir Monitor, Pastor Monitor, Confidence Monitor, Livestream, Nursery, Overflow Room, Fellowship Hall and Lobby Announcements.</li>
   <li><b>Choose where it shows</b> (right column, <b>Show it on</b>): a display by its name, a <b>group</b> of displays (the same picture on all of them), Auto, or a window.</li>
   <li>Each output has its own theme, aspect ratio or resolution, and what it shows: the words, backgrounds, the logo, alerts, the timer, a camera. The <b>Lobby</b> output shows an item of its own on a loop. A <b>confidence</b> output (pastor, choir) has the foldback layouts; untick <b>Sermon notes</b> for a choir monitor.</li>
   <li><b>⚠ Identical displays: which one is …?</b> Two displays of the same model have moved and SanctuaryCue can't tell which is which. Click <b>Identify</b>, read the number on the display, and click <b>It is display N</b>. Until you do, no pastor, confidence or livestream output goes on either one.</li>
   <li><b>Not confirmed</b> (1.37.1). Pastor, confidence and livestream outputs go full screen only on a display you have confirmed: one you chose for an output or a group, or clicked <b>Confirm</b> on after <b>Identify</b>. Identical monitors that were renumbered or swapped places must be confirmed again. Until then the output is a window on your monitor (or hidden, if you chose that): never full screen on a display SanctuaryCue is not sure of. Audience screens are not affected.</li>
   <li><b>May show</b> (1.37.2). Each display says what it may show: audience screens only, confidence monitors, the livestream, or the operator. A pastor, confidence or livestream output goes full screen only on a confirmed display set for it; choosing a display for an output sets it. A private output on Auto keeps its display and is never moved to another display by itself: if its display is unplugged it becomes a window on this monitor (or stays hidden). A private window dragged or resized so that any part of it is on another display is hidden and put back on this monitor.</li>
   <li><b>The operator's monitor</b> (1.37.3). A private output with no display of its own opens as a window only on a display set for <i>The operator</i> (your own monitor is set for you the first time, if SanctuaryCue can be sure which it is). If that monitor is unplugged, Windows may make the projector the main display: private outputs are then <b>hidden</b>, never moved onto it, until your monitor is back. Without any display set for the operator they stay hidden; set your monitor's <b>May show</b> to <i>The operator</i>.</li>
   <li>Each output runs on its own: if one gets stuck it restarts by itself, and the main window keeps working.</li></ul>`],
 ['layouts', '▦ Screen layouts', `<h3>▦ Screen layouts (Layout Designer)</h3>
  <p>Place the words, Scripture, pictures, videos, cameras, the clock, a countdown, a lower third, sermon notes and more anywhere on a screen, for each output. Open it with <b>Screens &amp; Livestream → ▦ Layouts</b> at the top, <b>Themes → ▦ Screen layouts…</b>, or an output's <b>Layout</b> in the Display Manager.</p><ul>
   <li>Start from one of the 16 <b>Templates</b> or a blank layout. Add elements from the left, drag them on the canvas, set them exactly on the right; <b>Layers</b> orders, hides, locks and groups them.</li>
   <li>Your changes are a <b>draft</b>: the screens keep the last applied version until you click <b>✓ Apply to Live</b>, so you can edit during the service. <b>Versions</b> keeps the last five.</li>
   <li>Choose which output shows it in the Display Manager (<b>Layout</b>), or with <b>Used on</b> in the layout's properties. <b>Revert to standard</b> puts an output back to drawing itself.</li>
   <li>Keys: ${K('Ctrl')}+${K('Z')} / ${K('Ctrl')}+${K('Y')} undo and redo, ${K('Ctrl')}+${K('C')} / ${K('V')} / ${K('D')} copy, paste, duplicate, ${K('Delete')}, arrows to move (${K('Shift')}: a grid step), ${K('Ctrl')}+${K('A')} select all, ${K('Ctrl')}+${K('G')} group. With nothing selected the live keys keep working; ${K('Esc')} only selects nothing.</li>
   <li><b>Sermon notes</b> and <b>stage messages</b> show only on confidence monitors that may show private content, never on audience or livestream outputs. <b>Privacy Lock</b> replaces a livestream output's layout with the privacy screen.</li>
   <li><b>⇩ Export</b> and <b>📂 Import…</b> move layouts between computers (<i>.sclayout</i> files, without any display settings). Layouts are in every backup.</li></ul>`],
 ['pdes', '✦ Presentation Designer', `<h3>✦ Presentation Designer (designed presentations)</h3>
  <p>Design slides yourself: words in any font, colour and size, Scripture, pictures, videos, shapes, a QR code, your logo, a clock or a countdown, on a background of your own. Click <b>＋ New designed presentation</b> on the Presentations tab, then pick one of the 23 templates (or one of your own: ⋯ → <b>Use as a template</b> on a presentation).</p><ul>
   <li><b>Drafts and publishing.</b> Everything you change is a draft, saved as you go. The screens keep showing the published version until you press <b>✓ Publish</b>, even while the presentation is live; <b>Discard draft</b> goes back. If the slide on the screens was deleted, it stays up until you move on. ⋯ → <b>Earlier versions</b> keeps the last 10.</li>
   <li><b>Slides</b> (left): click to edit, Shift/Ctrl-click to choose several, drag to reorder; add, duplicate, hide (skipped on the screens) or delete; sections group them. Each slide uses a <b>master</b> for its background and placeholders: <b>Masters</b> edits them, and changing a master changes every slide using it.</li>
   <li><b>Editing:</b> drag on the canvas, or set exact values on the right. Double-click words to type; the small bar sets bold, italic, underline, colour, size, font, case, alignment and lists. Pasted text arrives as plain words. <b>Layers</b> orders, hides, locks and groups. Ctrl+Z/Ctrl+Y undo and redo; press <b>?</b> in the designer for every key.</li>
   <li><b>Animations:</b> select an element and choose how it <b>comes in</b> and <b>goes out</b> (fade, slide or zoom), how long it takes and its turn. With nothing selected, <b>Animation order</b> lists them; <b>▶ Play</b> shows them on the canvas. What goes out never holds up Black, Clear, Privacy or the next song.</li>
   <li><b>Tables and charts</b> are in the toolbar: type into the sheet or paste cells from Excel or Google Sheets. Double-click one to change it. <b>◇ Shapes</b> has 20 shapes, 10 decorations and <b>My elements</b>: your own parts, kept with <b>☆ Keep in My elements…</b>.</li>
   <li><b>Pictures:</b> <b>✂ Crop…</b>, flip, and <b>Adjust the picture</b> (brightness, contrast, colour, blur, black and white). The file in Media stays as it is.</li>
   <li><b>Several elements at once:</b> select them and change fonts, colours, sizes and animations together, line them up with each other or the slide, or spread them evenly. <b>⚠</b> marks words that don't fit their box.</li>
   <li><b>Transitions and timing:</b> each slide has its own transition (cut, fade, dissolve, or a push left, right, up or down) and can move on by itself after some seconds; ⋯ → <b>Timing and transitions for every slide</b> sets them all, and what happens after the last slide (stop, start again, or back to the first).</li>
   <li><b>Speaker notes</b> (under the canvas) show only on the Foldback and confidence screens: never on the audience screens, the livestream or OBS. The livestream and OBS show a designed slide's words only.</li>
   <li><b>▶ Preview</b> plays it full-window as the screens will. ⋯ → <b>Check before Sunday</b> finds missing pictures and videos, empty slides and fonts this computer doesn't have; the Sunday ✓ Check does too, and says when a draft isn't published.</li>
   <li><b>Export</b> (⋯ in the designer, or ⋯ on its card): a <i>.sancuepres</i> file to open on another computer (with its pictures and videos), a PDF with a page a slide, or PNG/JPEG pictures. Hidden slides are left out; a video is saved as one picture from it; notes are never in the PDF or pictures. Schedule files (<i>.sancue</i>) carry designed presentations too, and they are in every backup.</li>
   <li>Words-only and PowerPoint presentations stay as they are; <b>✦</b> on one makes a designed copy (PowerPoint slides stay pictures).</li></ul>`],
 ['altown', 'The Alternate output on its own', `<h3>The Alternate output on its own</h3>
  <p>Normally the Alternate output (lobby, overflow room, side screens) shows a copy of the Output. It can also show <b>its own item</b>, for example the announcements loop in the lobby while the sermon is on the main screen.</p><ul>
   <li>Switch on the Alternate output in <b>🖥 Displays</b>.</li>
   <li>Select the item in the schedule and click <b>➜ Alternate</b> at the top of the middle panel. It goes to the Alternate output, and you carry on with anything else on the Output.</li>
   <li>It uses the item's slide timer and starts again after the last slide, so a looping announcement keeps going by itself. Without a timer, step through it with <b>◀ ▶</b> on the purple <b>Alternate</b> bar under the Live preview.</li>
   <li><b>Copy the Output</b> on that bar (or <b>➜ Alternate</b> again) goes back to a copy of the Output. ${K('Esc')} and the clear buttons only clear the Output; <b>Output: OFF</b> blanks both.</li>
   <li>Stream Deck buttons can do this too: <i>altItem?n=2</i>, <i>altNext</i>, <i>altPrev</i> and <i>altMirror</i> (see <a href="#" data-help="remote">Phone remote</a>).</li></ul>`],
 ['fblayout', 'Foldback layouts', `<h3>Foldback layouts</h3><ul>
   <li>In <b>🖥 Displays</b>, each foldback has a <b>Layout</b>: current + next slide, current slide only, what the audience sees + next, or <b>My own layout</b>.</li>
   <li><b>Design…</b> opens the designer: a picture of the screen with a box for each part. Drag a box to move it and its corner to resize it. Tick or untick parts on the right: the current and next slide, clock, timer, stage message, sermon notes, what the audience sees, key &amp; tempo. Each box has its own text size.</li>
   <li><b>Start from</b> gives ready-made layouts: <i>Preacher</i> (notes, timer, the words small), <i>Band</i> (big words and chords), <i>Audience view + next</i>. The foldback changes as you drag, so you can watch it while you design.</li>
   <li><b>Foldback 2</b> is a second foldback screen with its own display, layout and options. For example, Foldback for the band with chords, Foldback 2 for the preacher with notes and the timer.</li></ul>`],
 ['cameras', '📷 Live cameras', `<h3>📷 Live cameras</h3>
  <p>Show a camera live behind the words: a USB webcam, an HDMI capture card, a Logitech Mevo Start in webcam mode, or an NDI camera through NDI Tools' free Webcam Input.</p><ul>
   <li><b>Add a camera:</b> <b>Displays → 📷 Cameras…</b>. Cameras on this computer are listed under <i>On this computer</i>; click <b>＋ Add</b>, give it a name (e.g. <i>Pulpit</i>) and choose its size and frame rate. The window shows what is actually received.</li>
   <li><b>On the screens:</b> in the <b>Live cameras</b> box on the right, pick a camera for the <b>Output</b>, the <b>Alternate</b> output and/or the <b>Stream window</b>. Words, Scripture, lower thirds and alerts appear over it; <b>Black</b> and <b>Output off</b> still blank the screens.</li>
   <li><b>Livestream:</b> with a camera on the <i>Stream window</i> (Stream Overlay → green-screen window), that window shows the camera with the words on it, ready to capture as it is.</li>
   <li><b>Framing:</b> in the Cameras window, zoom with the slider or the mouse wheel and drag the picture to pan and tilt, then <b>＋ Save this framing as a preset</b> (e.g. <i>Pastor close-up</i>, <i>Choir</i>). During the service, click a preset in the Live cameras box and the screen glides to it. <b>Move it live</b> makes the screens follow while you adjust.</li>
   <li>If a camera is unplugged or busy, the screen says so and SanctuaryCue keeps trying until it is back.</li>
   <li>Camera microphones can be added in the livestream's sound mixer. The soundboard's feed usually sounds better.</li></ul>
  <h4>🔒 Privacy, 🔊 sound and ● recording (livestream)</h4><ul>
   <li><b>🔒 Privacy</b> (Live cameras box or Production window) shows a privacy screen on the livestream only (the Stream window, recordings and the OBS page) while the room's screens carry on; it can mute the stream's sound too. Right-click it to set the text and background. It's red while on. If you use OBS's own camera, privacy can't hide that: switch OBS's scene too.</li>
   <li><b>🔐 Lock</b> (next to Privacy, or in its settings) keeps privacy on: phones, Stream Deck / Companion, scenes and the Production window can't turn it off, only the main window, and the stream's sound is always muted. If SanctuaryCue restarts within 6 hours, privacy comes back locked. Recordings of the Output (the room's screens) carry on during privacy; recordings of the Stream window record the privacy screen. While an Output recording runs, the Live cameras box says <b>⚠ Room recording continues: privacy does not cover it</b>.</li>
   <li><b>🔊 Stream sound</b> (Production window): add the soundboard (through a USB audio interface) and camera microphones. For each one: level, mute, a <b>delay</b> to line the sound up with the picture, and <b>With [camera]</b> so it's only heard while that camera is on the stream. The meters show what reaches the stream. <i>Send the mix to</i> can play it into another program (e.g. a virtual audio cable into OBS). The sound is mixed in the Stream window, so keep it open.</li>
   <li>A layout's boxes and background can also show a <b>picture or looping video from Media</b> (a logo, a "live" badge, a church sign).</li>
   <li><b>If the Program camera stops</b> (Production window, bottom): switch to a backup camera, show the slides, <b>show a standby picture</b> from Media, hold, or fade to black. It watches every camera in a layout too. Choose a backup camera: without one, the livestream shows only the words, over the background of your <i>Standby</i> screen.</li>
   <li>A <b>scene</b> can also set, when it is taken to Program, which screens the Program goes to, and turn the brand (corner logo), the ticker and stream privacy on or off. For example, a "Pre-service" scene with privacy and the ticker on, and a "Sermon" scene with them off.</li>
   <li><b>🎚 Mixer</b> (Livestream box, or <i>Full mixer…</i> in the Production window) has the rest: left or right channel only, equalizer, compressor, noise gate, limiter, a separate mix for the room or lobby, headphones with solo (<b>S</b>), and presets. <b>＋ Add a source…</b> guides you through a new input and lets you listen before it is added. A red frame means it arrives too loud: turn it down at the desk. The strips warn when a source goes silent or is unplugged.</li>
   <li><b>● Record</b> records the Stream window with the sound mix into <i>Videos › SanctuaryCue Recordings</i> (📁 opens it). It is written as it goes, so a crash or power cut keeps all but the last second or two. Recordings are MP4 files, ready for YouTube, phones and editing programs; no other program is needed. Next to the button, choose what to record: the Stream window (with the sound mix), the Output (the room's picture, without sound), or both as two files. Then choose the size: 1920 × 1080 (the default), 1280 × 720, or the Stream window's own size.</li>
   <li>Stream Deck: <i>privacy</i>, <i>privacy?on=1</i>, <i>recStart</i>, <i>recStop</i> (allow them first in 📱 Phone remote: control links need permission for privacy and recording).</li></ul>
  <h4>📡 Network cameras and 🩺 diagnostics</h4><ul>
   <li><b>⚙ Cameras… → ＋ Network camera (RTSP / SRT)</b> adds a camera on the network: an IP or PTZ camera, or an encoder. Type its address (from the camera's manual or web page, e.g. <i>rtsp://192.168.1.50:554/stream1</i> or <i>srt://192.168.1.60:9000</i>), and its user name and password (or SRT passphrase) in their own boxes. The password is kept encrypted on this computer and never appears in the log.</li>
   <li>It needs <b>FFmpeg</b> on this computer (the same one the audio converter uses). If a camera's picture stutters over Wi-Fi, use a cable; for RTSP try <i>TCP</i>.</li>
   <li>If it can't connect, the camera says why (wrong address or passphrase, password refused, connection dropped) and keeps trying.</li>
   <li><b>🩺 Diagnostics</b> (Cameras window, or 🩺 in the Production window) shows, every second, how hard the computer is working, each window's frames a second, each camera's picture, the sound and the recording. <b>Save report…</b> writes it to a text file to send to whoever helps you (no passwords, PIN or keys in it). <b>Warning levels…</b> sets when a line is marked ⚠ (frames a second, processor, memory, camera answer time, recording space, days since the last backup). It also shows how long SanctuaryCue has been running, the displays, the windows, FFmpeg's memory, the library's size and the remote's state.</li></ul>
  <h4>▦ Layouts</h4><ul>
   <li><b>▦</b> (Live cameras box) or <b>▦ Layouts…</b> (Production window) opens the layout editor. Start from <i>Picture in picture</i>, <i>Side by side</i>, <i>Camera over the slides</i>, <i>Slide beside the camera</i> or <i>Wide and close-up</i> (one camera twice).</li>
   <li>Drag a box to move it and its corner to resize it. For each box choose what it shows (a camera or <b>the slide</b>), a framing preset, rounded corners, a border, a shadow and crop. Changes show on the screens as you make them.</li>
   <li>A layout can go on any screen from the Live cameras box, or on Preview and Program in the Production window. When a box shows the slide, the words are drawn inside it.</li></ul>
  <h4>🎬 Production window</h4><ul>
   <li><b>🎬 Production</b> (in the Live cameras box) opens a window with a <b>Preview</b> (green) and a <b>Program</b> (red) monitor, both showing the camera with the words as the screens show them, and every camera with how it's doing (frames a second, size, <i>No signal</i>, <i>Picture stopped</i>).</li>
   <li>Click a camera to put it on Preview, then <b>CUT</b> or <b>AUTO</b> (mix, dip to black or cut, with the time you set). Double-click a camera to cut to it. Drag the <b>T-bar</b> to mix by hand.</li>
   <li><b>FTB</b> fades to black and back, <b>Freeze</b> holds the picture, <b>↶ Previous</b> goes back to the last camera. Framing presets sit under each monitor.</li>
   <li>The buttons at the top choose which screens the Program goes to: usually just the <b>Stream window</b>, so the room keeps its own screens.</li>
   <li>Keys in that window: <b>1–9</b> Preview (Shift+number cuts), <b>Space</b> Auto, <b>Enter</b> Cut, <b>B</b> black, <b>F</b> freeze, <b>P</b> previous. Arrow keys still move the slides.</li>
   <li><b>If the Program camera stops</b> (bottom of the window): switch to a backup camera, show the slides without a camera, hold the last picture, or fade to black. The window says which camera stopped and when it's back.</li>
   <li><b>Scenes</b> (above the cameras): <b>＋ Scene</b> saves what's on Preview with a transition and a lower third (e.g. <i>Sermon</i>: close-up of the pulpit, dip to black, <i>Pastor Sam Lee · Lead Pastor</i>). Click a scene for Preview, double-click or ▶ to take it now; <b>Alt+1–9</b>. ✎ edits it. The lower third shows where the Program goes: on the livestream only, when that is just the Stream window; otherwise on every screen. Preview keeps its own framing, so a close-up waiting on Preview never moves the Program.</li>
   <li>Stream Deck / Companion: <i>camScene?n=1</i> or <i>camScene?n=Sermon&amp;go=1</i>, <i>camPreview?cam=2</i>, <i>camCut?cam=2</i>, <i>camAuto</i>, <i>camPreset?cam=1&amp;preset=2</i>, <i>camBlack</i>, <i>camFreeze</i>, <i>camPrevious</i> (see <a href="#" data-help="remote">Phone remote</a>). Cameras by number or name.</li></ul>
  <p>The <b>Mevo Start setup guide</b> (link in the Cameras window) covers USB webcam mode, NDI over Wi-Fi or Ethernet, and troubleshooting.</p>`],
 ['mixer', '🎚 Sound mixer (livestream)', `<h3>🎚 Sound mixer</h3>
  <p>It mixes what the livestream and the recordings hear: the sound desk, microphones and cameras' sound. It doesn't replace your sound desk; the room's loudspeakers stay with the desk. Open it with <b>🎚 Mixer</b> in the Livestream box, or <b>Full mixer…</b> in the Production window. The sound is mixed in the Stream window, so keep that open.</p>
  <h4>Adding a source</h4>
  <p><b>＋ Add a source…</b> leads you through it: choose the input, see which side has sound, set its level, record a few seconds and listen, and give it a name. Nothing changes until the last step.</p>
  <h4>The strips</h4><ul>
   <li>The bars show the level before the slider; the white line is the average. Double-click the slider for 0 dB.</li>
   <li><b>M</b> mutes it everywhere. <b>S</b> lets you hear only this one in the headphones; the livestream doesn't change.</li>
   <li><b>Stream</b> and <b>Room</b> choose where it goes.</li>
   <li>A <b>red frame</b> means it arrives too loud: turn it down at the desk.</li>
   <li>Click a name for its settings: channels, input gain, balance, delay, equalizer, compressor, noise gate, and a warning when it is silent. <i>Start from…</i> has equalizer settings for speech, singing and music.</li></ul>
  <h4>The outputs</h4><ul>
   <li><b>Stream</b> is the finished mix. Its limiter keeps it from distorting.</li>
   <li><b>Room</b> is a second mix for a lobby or crying room. It is slightly late, so don't use it for live microphones in the same room.</li>
   <li><b>Headphones</b>: what is on solo, or the stream mix with <b>Mix</b>.</li></ul>
  <ul><li><b>🎧 Record and listen</b> records eight seconds of the finished mix and plays them to you.</li>
   <li><b>★ Save as…</b> keeps the whole mixer under a name, for example <i>Sunday morning</i>.</li>
   <li><b>Lining up sound and picture:</b> clap in front of the camera while recording. If you hear the clap before you see it, raise <b>Delay</b>.</li>
   <li>If a device is unplugged, its strip says so, and SanctuaryCue carries on with the same settings when it is back, also in another USB socket.</li></ul>
  <p><b>Sound that OBS takes itself</b> (the desk, a microphone or a camera added as a source in OBS) doesn't go through this mixer. <b>Privacy</b>, <b>Privacy Lock</b> and <b>Stream black</b> can't mute it: mute it in OBS as well, or let SanctuaryCue mix it and remove it from OBS.</p>
  <p>Playing music files is under <a href="#" data-help="audio">Audio</a>; cameras and recording under <a href="#" data-help="cameras">Live cameras</a>.</p>`],
 ['obs', 'Livestream: OBS and the stream overlay', `<h3>Livestream: OBS and the stream overlay</h3>
  <h4>Lyrics in OBS, see-through (recommended)</h4><ol>
   <li>Click <b>Screens &amp; Livestream → 📡 Stream Overlay</b> at the top and tick <b>Give OBS a Browser Source</b>. Or let SanctuaryCue do all of this: <b>Stream Overlay → Connect OBS step by step…</b> finds OBS, connects, adds the source to a scene for you, and checks it.</li>
   <li>In OBS: <b>Sources → ＋ → Browser</b>. Paste the address SanctuaryCue shows as the <b>URL</b> (<b>Copy</b> copies it), and set <b>Width 1920</b> and <b>Height 1080</b>.</li>
   <li>Put the browser source above your camera. The words appear over the picture with nothing to key out.</li></ol>
  <p><b>Is the picture in OBS black or empty?</b> First check that something is live and Output is on. If it stays black, in OBS open <b>Settings → Advanced</b>, untick <b>Enable Browser Source Hardware Acceleration</b>, click <b>OK</b> and restart OBS. On some computers OBS can’t draw any browser source with it on.</p>
  <ul><li>The words use the <b>Stream overlay theme</b> in ⚙ Settings (the free <i>Lower Third</i> theme by default). Clear, black and Output OFF clear the overlay too.</li>
   <li>OBS on another computer works too: use the address with this computer's network number, and allow SanctuaryCue through the Windows firewall on <b>Private networks</b>.</li>
   <li>The address carries its own key (not the phone remote's PIN). <b>New key</b> in Stream Overlay makes a new address; paste it into OBS.</li>
   <li>With <b>Words and graphics</b> only those travel to OBS. With <b>Full service</b> the page shows everything the room sees, with pictures and videos (silent). Speaker and sermon notes never go to OBS. While <b>Privacy</b> is on, the full page shows the privacy screen, and no picture or video can be fetched.</li>
   <li>A camera SanctuaryCue puts on the livestream can't be opened inside OBS: the full page is then see-through over OBS's own camera.</li></ul>
  <h4>The whole service on the stream</h4><ol>
   <li>Click <b>Screens &amp; Livestream → 📡 Stream Overlay</b> and choose <b>Full service</b>. SanctuaryCue remembers it.</li>
   <li>Click <b>Open the Stream window</b>, and capture that window in OBS (<b>Sources → ＋ → Window Capture</b>). There is no green to key out.</li></ol>
  <ul><li>It shows what the room sees: backgrounds, pictures, videos, designed slides, the logo, alerts and lower thirds. <b>Privacy</b> covers it, and Output OFF makes it black.</li>
   <li>Videos are silent in this window: take their sound from the computer or the soundboard.</li>
   <li>A camera chosen for the <b>Stream window</b> is shown instead, with the words over it.</li></ul>
  <h4>Graphics and safety for the livestream only</h4><p>The <b>Livestream</b> box on the right (hidden until you use OBS or the full service: <b>Stream Overlay → Show the Livestream box</b>). The room's screens never change with it.</p><ul>
   <li><b>■ Stream black</b> makes the livestream black at once, and silent. <b>Standby</b>, <b>Technical difficulties</b>, <b>Before the service</b> and <b>After the service</b> are full screens with your own words, picture and countdown. They stay on, whatever you show in the room, until you take them off. After a crash they are still on.</li>
   <li><b>Speaker</b>: shows a name and title on the livestream only. <b>🎨 Graphics…</b> keeps your list of speakers and sets the look, the Scripture reference, the church's branding (still, or gently moving), what the stream leaves out (alerts, the ticker, the room's lower thirds), and how fast graphics come and go.</li>
   <li><b>Timed</b> (in Graphics…): a lower third a few seconds after an item starts, or at a time of day. For one exact slide use its <b>⚡</b> actions.</li>
   <li><b>Presets</b> (in Graphics…) keep the whole setup of the livestream under a name.</li>
   <li><b>✓ Ready?</b> goes through picture, sound, OBS and internet. If OBS stops streaming, a red bar stays at the top of the window until it streams again or you close it. The lines at the top of the box say how they are doing now. SanctuaryCue can't see what arrives at YouTube or Facebook: watch it on a phone.</li>
   <li>What wins: <b>Privacy</b>, then <b>Stream black</b>, then a livestream screen, then the service.</li></ul>
  <h4>Green-screen window</h4><ul><li>For vMix and other programs: <b>Stream Overlay → Words only → Open the green-screen window</b>, capture the window and key out the green.</li></ul>
  <h4>Switching OBS scenes</h4><ul>
   <li>In OBS (version 28 or later): <b>Tools → WebSocket Server Settings</b>, tick <b>Enable WebSocket server</b>, and copy the password from <b>Show Connect Info</b>.</li>
   <li>In SanctuaryCue: <b>Stream Overlay → Set up OBS scene switching…</b>, tick <b>Connect to OBS</b>, paste the password and click <b>Connect now</b>. It shows <i>Connected</i> and your scenes.</li>
   <li>Choose a scene for <b>when a video goes live</b>, <b>when anything else goes live</b> and <b>when the screens are cleared</b>. Leave a box empty to leave OBS alone. <b>A scene for each kind of item</b> goes further (songs, Scripture, videos…), and <b>★ Save as…</b> keeps sets of scenes, for example for Sunday and for a funeral.</li>
   <li>The <b>Livestream</b> box shows OBS's scenes: click one to switch. With <b>Preview and Program</b> (OBS's studio mode) it waits on Preview until you click <b>Take</b>.</li>
   <li>If OBS closes or hangs, SanctuaryCue says so, keeps trying, and then switches to the scene that should be on.</li>
   <li>Any slide can switch to its own scene with a slide action (<b>⚡</b>): see <a href="#" data-help="actions">Slide actions</a>.</li></ul>`],
 ['actions', 'Slide actions (⚡)', `<h3>Slide actions (⚡)</h3>
  <p>A slide can do things by itself when it goes live. Point at a slide in the middle and click <b>⚡</b> in its corner (it stays lit, with a number, once the slide has actions).</p><ul>
   <li><b>▶ Play audio</b>, <b>■ Stop the audio</b> or <b>↘ Fade out the audio</b>: for example start the walk-in music on the welcome slide, and fade it out on the first song.</li>
   <li><b>Clear the background</b>, <b>Show the logo screen</b>, <b>Fade to black</b>.</li>
   <li><b>Show an alert</b>, for a number of seconds or until you hide it.</li>
   <li><b>Go to the next item</b> a number of seconds later: for example after the last announcement slide, go on to the countdown.</li>
   <li><b>Switch the OBS scene</b> (see <a href="#" data-help="obs">Livestream</a>).</li></ul>
  <p>Actions belong to the slide in <i>this schedule</i>, so the same song can behave differently next week. They come along when you copy the schedule or save it to a file. ✓ Check warns if an action's audio is missing.</p>`],
 ['remote', 'Phone remote', `<h3>Phone remote</h3><ul>
   <li>Click <b>Tools → 📱 Phone Remote</b> at the top and turn it on. On a phone or tablet on the same Wi-Fi, open the address shown and enter the PIN.</li>
   <li>The remote shows the live and next slide and has Prev/Next, the clear buttons, alerts, the timer and every schedule item.</li>
   <li>The first time, Windows may ask about the firewall: allow <b>Private networks</b>.</li>
   <li>The PIN only opens the phone remote, and the phone remote can only do what its buttons do (it can't change cameras, privacy or recording). After 8 wrong PINs, that phone waits a minute.</li>
   <li><b>Network</b> (in the same window): <i>Every network</i>, <i>This computer only</i> (Companion and OBS on this PC, no phones), or just one network. If this computer is also on a guest or public network, choose the church's production network. Never forward SanctuaryCue's port to the internet.</li></ul>
  <h4>Stream Deck and Bitfocus Companion</h4><ul>
   <li>In <b>📱 Phone Remote</b>, tick <b>Allow control links</b>. SanctuaryCue lists a web address for each command: next and previous slide, next and previous item, a given item (<i>item?n=3</i>), clear, words, black, logo, Output ON/OFF, alerts, the timer and the audio.</li>
   <li>In Companion (free), add a <b>Generic HTTP</b> connection, then give a Stream Deck button a <b>POST</b> action with one of those addresses. Click an address in SanctuaryCue to copy it.</li>
   <li>Safer still: leave <i>key=…</i> off the address and put the key in a header instead (the window shows the line to copy: <i>Authorization: Bearer …</i>). Addresses with the key in them end up in logs and screenshots; a header doesn't.</li>
   <li><b>Also accept GET</b>: buttons set up before 1.35.1 send GET. It stays on after an update so they keep working; new installs have it off. Change those buttons to POST, then untick it.</li>
   <li><i>state</i> returns what's on screen now, for button labels. The addresses carry their own key (not the PIN), so the phone remote itself can stay off. <b>New key</b> changes every address.</li>
   <li><b>Control links may also change</b>: tick <i>Cameras and production</i>, <i>Stream privacy</i> and <i>Recording</i> for the buttons that need them. Without the tick, Companion gets a "not allowed" answer. A locked stream privacy can't be turned off from a button.</li>
   <li>Updated from a version before 1.35? Buttons and OBS sources with the old PIN addresses keep working, and a yellow warning says so. <b>Move to the new addresses…</b> goes through it one step at a time: the new OBS address, what to change in Companion, and when OBS or a button last used an old address. <b>Turn off the old addresses</b> then turns them off and makes a new 6-digit PIN, so the old PIN stops working everywhere. A 4-digit PIN from an older version gets the same warning and a <b>Make a 6-digit PIN</b> button.</li>
   <li>The PIN and keys are kept encrypted by Windows. If Windows can't do that on this account (a guest or temporary profile, or SanctuaryCue started as another user), Phone remote, the Sunday check and Diagnostics say so, with how to fix it. Tick <b>Strict security</b> (under Network) to keep phones out until then; OBS and Companion on this computer keep working. If SanctuaryCue's settings can't be saved (no permission, disk full), Phone remote says so: a new PIN or key works now, but the old one would work again after a restart until the settings can be saved.</li>
   <li>The remote uses plain HTTP on the church network, like most church gear. Keep it on a network only the team uses; see <i>REMOTE_SECURITY.md</i> on GitHub for what that does and doesn't protect.</li></ul>`],
 ['backup', 'Backup and moving computers', `<h3>Backup and moving computers</h3><ul>
   <li><b>Automatic backups:</b> ⚙ Settings → <b>🛟 Backups…</b> → <b>Choose folder…</b> and pick a USB stick or a OneDrive / Google Drive folder. Every day, and when you close SanctuaryCue after making changes, it copies your songs, schedules, presentations, themes and settings there (the last 14 days are kept), plus every picture, video, audio file and imported Bible (copied once each). If the folder is missing (USB stick unplugged) it tries again later and says so; a full or read-only drive is said plainly and the earlier backup stays as it was. Every file is checked as it's written, and each backup ends with a list of its files and their checksums. Each backup also re-checks some of the files already there, so over a few backups all of them are checked; a damaged one is copied again from your library and the message says how many were repaired. <b>Check the whole backup…</b> checks every file at once (a few minutes on a big backup) and repairs what it can; the Backups window shows when that was last done. A picture, drawing or audio file you change in SanctuaryCue is copied again at the next backup, and an older backup that had the earlier version says <i>N files updated since</i> (restoring it brings back the newer one). If SanctuaryCue closes during a backup, the last finished backup is left as it was.</li>
   <li><b>Restore from a backup…</b> (same window) lists the backups by day: click <b>Restore</b> next to one to put everything back, media included. Your library as it was is saved first (<i>Before a restore</i> in the list), so a restore can itself be undone: with <b>Ctrl+Z</b> until you close SanctuaryCue (your designed presentations come back too), or later by restoring that copy. A restore is all or nothing: if it can't be finished, your library stays as it was. If a designed presentation isn't whole in the backup, it is named before and after. Before anything changes, every file is checked against the backup's list: it says if pictures, videos or audio the backup needs aren't in the backup folder or have been damaged (those are left out), if the backup was interrupted, if its list of files can't be used, or if anything in it doesn't add up (a schedule item whose song isn't there, for example). If the library as it was can't be saved first, it asks before going on. On a new computer, install SanctuaryCue, plug in the USB stick, choose that folder, and restore (or use <b>Another backup file…</b>).</li>
   <li><b>✓ Check</b> tells you if backups are off, have failed, or haven't run for a week.</li>
   <li>A library that suddenly has far fewer songs and schedules (deleted by mistake, or one that couldn't be read when SanctuaryCue started) doesn't replace the day's good backup: that one is kept beside it, as <i>kept</i> in the list. While the library couldn't be read, automatic backups wait until you restore.</li>
   <li><b>Diagnostics</b> has a <i>Library</i> line: it says if anything in the library points at a song, picture, theme or camera that isn't there, how big the library is, and when the last backup was.</li>
   <li>If the library ever can't be saved (it has grown too big for SanctuaryCue's storage), a message says so straight away and the Sunday check shows it: make a backup, then remove old schedules or songs you don't need, and it saves again by itself.</li>
   <li><b>Tools → 📤 Export</b> saves your songs, schedules, presentations, themes and settings to one file. <b>Import</b> that file on another computer to bring them back.</li>
   <li>Pictures, videos, audio and Bibles aren't inside the export file; add them again on the new computer.</li>
   <li>To take <i>one schedule</i> to another computer, use <b>💾 Save</b> instead: that file does include the pictures, videos and audio the schedule uses.</li></ul>`],
 ['updates', 'Updates and the diagnostic log', `<h3>Updates and the diagnostic log</h3>
  <h4>New versions</h4><ul>
   <li>SanctuaryCue looks for a new version on GitHub when it starts and every few hours. A new version downloads quietly in the background.</li>
   <li>When it is ready, a blue <b>⬆ Update to …</b> button appears at the top. You don't have to do anything: <b>it installs the next time you close SanctuaryCue</b>. Nothing ever restarts by itself during a service.</li>
   <li>To install it straight away, click the blue button, then <b>Restart and install</b>.</li>
   <li>⚙ Settings → <b>Updates and troubleshooting</b> shows your version, has <b>Check now</b>, and lets you switch automatic checks off.</li>
   <li>The <b>portable</b> copy can't update itself: the button says a new version is out and opens the download page.</li></ul>
  <h4>The diagnostic log</h4><ul>
   <li>SanctuaryCue keeps a small log of start-ups, screens opening and closing, displays connecting and disconnecting, crashes and errors. It never records song words or anything you type.</li>
   <li>If something goes wrong, open ⚙ Settings → <b>Save the log to send…</b> and send that file to whoever is helping you (or attach it to an issue on GitHub). <b>📄 Open the diagnostic log</b> shows the file itself.</li></ul>`],
 ['keys', 'Keyboard shortcuts', `<h3>Keyboard shortcuts</h3><table>
   <tr><td>${K('→')} ${K('↓')} ${K('Space')} ${K('Page Down')}</td><td>Next slide</td></tr>
   <tr><td>${K('←')} ${K('↑')} ${K('Page Up')}</td><td>Previous slide</td></tr>
   <tr><td>${K('Enter')}</td><td>Take the cued slide live</td></tr>
   <tr><td>${K('Esc')}</td><td>Clear everything</td></tr>
   <tr><td>${K('F2')} / ${K('F3')}</td><td>Clear the words / the background</td></tr>
   <tr><td>${K('F4')} / ${K('F6')}</td><td>Logo screen / brand mark</td></tr>
   <tr><td>${K('B')}</td><td>Black screen</td></tr>
   <tr><td>${K('T')}</td><td>Start or pause the timer</td></tr>\n   <tr><td>${K('0')}–${K('9')} then ${K('Enter')}</td><td>Bring up a hymn by its number</td></tr>
   <tr><td>${K('Ctrl+K')}</td><td>Find anything: songs, hymn numbers, verses, media, schedules</td></tr>
   <tr><td>${K('Ctrl+Z')} / ${K('Ctrl+Y')}</td><td>Undo / redo the last change</td></tr>
   <tr><td>${K('N')}</td><td>Show or hide the sermon notes on the foldback</td></tr>
   <tr><td>${K('[')} / ${K(']')}</td><td>Sermon notes: previous / next page</td></tr>
   <tr><td>${K('Ctrl')} + mouse wheel</td><td>Over the slides: slide size · over the Schedule: picture size</td></tr>
   <tr><td>${K('?')} · ${K('Shift')}+${K('F1')}</td><td>This help · help about the part you are in</td></tr>
   <tr><td>${K('F')} or double-click</td><td>Full screen (on an Output window)</td></tr></table>`]];
function openHelp(topic){
  const m = modal('SanctuaryCue Help', `<div class="help"><nav><input id="hQ" placeholder="🔍 Search help"><div id="hList"></div></nav><article id="hBody"></article></div>`);
  let cur = topic || 'start';
  const strip = h => h.replace(/<[^>]+>/g, ' ').toLowerCase();
  const draw = () => { const q = $('#hQ', m).value.trim().toLowerCase(), list = HELP.filter(([, t, h]) => !q || t.toLowerCase().includes(q) || strip(h).includes(q));
    if (list.length && !list.some(x => x[0] === cur)) cur = list[0][0];
    $('#hList', m).innerHTML = list.map(([id, t]) => `<div data-h="${id}" class="${id === cur ? 'sel' : ''}">${esc(t)}</div>`).join('') || '<div class="muted">Nothing found</div>';
    $('#hBody', m).innerHTML = list.length ? HELP.find(x => x[0] === cur)[2] : '';
    $('#hList', m).querySelectorAll('[data-h]').forEach(d => d.onclick = () => { cur = d.dataset.h; draw(); $('#hBody', m).scrollTop = 0; }); };
  $('#hBody', m).onclick = e => { const l = e.target.closest('[data-help]'); if (!l) return; e.preventDefault(); cur = l.dataset.help; $('#hQ', m).value = ''; draw(); $('#hBody', m).scrollTop = 0; };
  $('#hQ', m).oninput = draw; draw(); $('#hQ', m).focus();
}
