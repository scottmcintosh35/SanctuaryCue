"use strict";
/* --- screens: Output, Alternate output, Foldback --- */
const SCREEN_WIN = {output: ['output', 'sanctuary-output'], alt: ['alt', 'sanctuary-alt'], foldback: ['stage', 'sanctuary-stage'], foldback2: ['stage&fb=2', 'sanctuary-stage2']};
const screenOpen = r => { const w = winByName[SCREEN_WIN[r][1]]; return !!(w && !w.closed); };
// The four screens' settings, and (1.37) the church's own outputs, for the main process: it places their windows.
function syncScreens(){
  if (host && host.screensConfig) host.screensConfig(JSON.parse(JSON.stringify(db.settings.screens)));
  if (host && host.outputsConfig) host.outputsConfig((db.outputs || []).map(o => o.builtin ? {id: o.id, name: o.name}
    : {id: o.id, name: o.name, enabled: o.enabled, kind: o.kind, onMissing: o.onMissing, size: o.size, video: (o.kind !== 'confidence' && (o.layers.bg || o.camera !== 'none')) || slOutputNeeds(o).video,
      camera: (o.kind !== 'confidence' && o.camera !== 'none') || slOutputNeeds(o).camera, notes: o.kind === 'confidence' && !!(o.fb && o.fb.notes === true), stageMsg: o.kind === 'confidence' && !(o.fb && o.fb.stageMsg === false)}));
}
/* --- the church's own outputs (1.37): windows the main process opens, each in its own process --- */
const OUT_OPEN = new Set();   // which are open, as the main process last said
const ownOutputs = () => (db.outputs || []).filter(o => !o.builtin);
const outputOpenNow = id => OUT_OPEN.has(id);
async function openOutputWin(id, reopen){ syncScreens(); if (!host || !host.outputOpen) return toast('Outputs open in the SanctuaryCue desktop app');
  const ok = await host.outputOpen(id, !!reopen); if (ok) { OUT_OPEN.add(id); setTimeout(renderScreensBtn, 300); } return ok; }
function closeOutputWin(id){ host && host.outputClose && host.outputClose(id); }
if (VIEW === 'control' && host && host.onOutputsState) host.onOutputsState(s => { OUT_OPEN.clear(); for (const id of (s && s.open) || []) OUT_OPEN.add(id); renderScreensBtn(); if (typeof dmRefresh === 'function') dmRefresh(); });
function closeScreen(r){ const w = winByName[SCREEN_WIN[r][1]]; if (w && !w.closed) w.close(); }
function openScreen(r, reopen){
  syncScreens(); const [view, name] = SCREEN_WIN[r];
  // (1.37.4: an open Foldback is never focused from here: focusing a hidden window shows it; the main process places it)
  if (screenOpen(r)) { if (!reopen) { if (r === 'foldback' || r === 'foldback2') { host && host.outputPlace && host.outputPlace(); return; } return winByName[name].focus(); } closeScreen(r); setTimeout(() => openWin(view, name, 'width=960,height=540'), 300); }
  else openWin(view, name, 'width=960,height=540');
  // a screen opened while a video plays jumps to the same point as the preview
  for (const ms of [1500, 3000]) setTimeout(() => { const v = live.bg && live.bg.kind === 'video' && !live.clearBg && previewStage && previewStage.vid('get');
    if (v && v.duration) send({type: 'vid', cmd: 'seek', val: v.currentTime + 0.05}); }, ms);
}
function openScreens(){ const sc = db.settings.screens; openScreen('output'); if (sc.alt.enabled) openScreen('alt'); if (sc.foldback.enabled) openScreen('foldback'); if (sc.foldback2.enabled) openScreen('foldback2');
  for (const o of ownOutputs()) if (o.enabled) openOutputWin(o.id);
  setTimeout(renderScreensBtn, 400); }
const anyScreenOpen = () => Object.keys(SCREEN_WIN).some(screenOpen) || OUT_OPEN.size > 0;
function closeScreens(){ Object.keys(SCREEN_WIN).forEach(closeScreen); for (const id of [...OUT_OPEN]) closeOutputWin(id); setTimeout(renderScreensBtn, 300); toast('Screens closed'); }
function renderScreensBtn(){ const b = $('#openOut'); if (!b) return; const on = anyScreenOpen(); if (b.dataset.on === String(on)) return;
  b.dataset.on = String(on); b.textContent = on ? '■ Close screens' : '▶ Screens'; b.classList.toggle('acc', !on); b.classList.toggle('closing', on);
  b.title = on ? 'Close the Output, Alternate output and Foldback windows' : 'Open the screens: Output, plus Alternate output and Foldback when they are switched on in Displays'; }
async function openDisplays(){
  if (volNo('setup')) return;
  const sc = db.settings.screens; const list = host && host.displays ? await host.displays() : [];
  const dispOpts = cur => [['auto', 'Auto (next free display)'], ...list.map(d => [d.id, `Display ${d.n}${d.primary ? ' (main)' : ''}: ${d.name ? d.name + ' · ' : ''}${d.width}×${d.height}${d.label && d.label !== d.name ? ' · ' + d.label : ''}`]), ['window', 'In a window']]
    .map(([v, n]) => `<option value="${esc(v)}" ${String(cur) === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
  const aspOpts = cur => Object.keys(ASPECTS).map(a => `<option ${a === cur ? 'selected' : ''}>${a}</option>`).join('');
  const chk = (path, on, name) => `<label class="chk"><input type="checkbox" data-s="${path}" ${on ? 'checked' : ''}> ${name}</label>`;
  const fbSec = (r, title, sub) => { const f = sc[r];
    return `<div class="scr"><div class="scrh">${chk(r + '.enabled', f.enabled, title)}<span class="muted">${sub}</span>${btns(r)}</div>
      <div class="grid3"><div><label>Display</label><select data-s="${r}.display">${dispOpts(f.display)}</select></div>
        <div><label>Text size</label><select data-s="${r}.scale">${[70, 85, 100, 115, 130, 150].map(v => `<option value="${v}" ${+f.scale === v ? 'selected' : ''}>${v}%</option>`).join('')}</select></div>
        <div><label>Layout</label><div class="row" style="gap:4px"><select data-s="${r}.layout" style="flex:1">${[['current-next', 'Current + next slide'], ['current', 'Current slide only, large'], ['mirror', 'What the audience sees + next'], ['custom', 'My own layout']].map(([v, n]) => `<option value="${v}" ${f.layout === v ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="sm" data-design="${r}" title="Drag and resize the clock, timer, current and next slide, notes, messages and more">Design…</button></div></div></div>
      <label>Show</label><div class="row">${chk(r + '.clock', f.clock, 'Clock')}${chk(r + '.timer', f.timer, 'Timer')}${chk(r + '.labels', f.labels, 'Song &amp; section names')}${chk(r + '.chords', f.chords !== false, 'Chords')}${chk(r + '.keyInfo', f.keyInfo !== false, 'Key &amp; tempo')}${chk(r + '.plan', f.plan !== false, 'Service timing')}</div>
      <p class="muted" style="margin-bottom:0">Stage messages from the right-hand panel always appear here.${f.layout === 'custom' ? ' In your own layout, the boxes you place decide what shows.' : ''}</p></div>`; };
  const btns = r => `<span class="st" data-st="${r}"></span><span class="grow"></span><button class="sm" data-open="${r}">Open / move</button><button class="sm" data-close="${r}">Close</button>`;
  const m = modal('Displays', `
    <p class="muted" style="margin-top:0">${list.length ? `${list.length} display${list.length === 1 ? '' : 's'} connected. ` : ''}<b>Auto</b> sends each screen to the next free display that isn't your main one. A screen with no free display opens in a window you can drag anywhere. <b>Output: OFF</b> blanks Output and Alternate output; Foldback keeps running.</p>
    <div class="scr"><div class="scrh"><b>Output</b><span class="muted">main audience screen / projector</span>${btns('output')}</div>
      <div class="grid3"><div><label>Display</label><select data-s="output.display">${dispOpts(sc.output.display)}</select></div><div><label>Aspect ratio</label><select data-s="output.aspect">${aspOpts(sc.output.aspect)}</select></div><div></div></div></div>
    <div class="scr"><div class="scrh">${chk('alt.enabled', sc.alt.enabled, '<b>Alternate output</b>')}<span class="muted" title="It copies the Output, or shows its own item: select an item and click ➜ Alternate">lobby, overflow, side screens: a copy of the Output or its own item</span>${btns('alt')}</div>
      <div class="grid3"><div><label>Display</label><select data-s="alt.display">${dispOpts(sc.alt.display)}</select></div><div><label>Aspect ratio</label><select data-s="alt.aspect">${aspOpts(sc.alt.aspect)}</select></div>
        <div><label>Theme</label><select data-s="alt.themeId"><option value="">Same as Output</option>${themeOptions(sc.alt.themeId, false)}</select></div></div>
      <label>Show on this screen</label><div class="row">${chk('alt.showBg', sc.alt.showBg !== false, 'Backgrounds')}${chk('alt.showAlerts', sc.alt.showAlerts !== false, 'Audience alerts')}${chk('alt.showLogo', sc.alt.showLogo !== false, 'Logo &amp; brand mark')}${chk('alt.showTimer', sc.alt.showTimer !== false, 'Timer (when on output)')}</div></div>
    ${fbSec('foldback', '<b>Foldback</b>', 'confidence monitor for the platform and band')}
    ${fbSec('foldback2', '<b>Foldback 2</b>', 'a second monitor with its own layout, e.g. notes for the preacher')}
    ${ownOutputs().length ? `<p class="muted" style="margin:10px 0 0">Your own outputs (${ownOutputs().map(o => esc(o.name)).join(', ')}) are set up in the Display Manager.</p>` : ''}
    <div class="row" style="margin-top:12px"><button id="dpDm" class="acc" title="Name your displays, add outputs (choir and pastor monitors, livestream, nursery, overflow, lobby…), groups of displays">Display Manager…</button><button id="dpId" title="Show a big number on every display for a few seconds">Identify displays</button><button id="dpCam" title="Live cameras behind the words: USB cameras, capture cards, the Mevo">📷 Cameras…</button><div class="grow"></div><button class="acc" id="dpAll">▶ Open screens</button></div>`);
  const status = () => m.querySelectorAll('[data-st]').forEach(el => { const on = screenOpen(el.dataset.st); el.textContent = on ? 'open' : 'closed'; el.classList.toggle('on', on); });
  m.querySelectorAll('[data-s]').forEach(el => el.onchange = () => {
    const [r, k] = el.dataset.s.split('.'); let v = el.type === 'checkbox' ? el.checked : el.value; if (k === 'scale') v = +v;
    sc[r][k] = v; if (k === 'layout' && v === 'custom' && !(sc[r].boxes || []).length) sc[r].boxes = structuredClone(FB_PRESETS.std.boxes);
    save();
    // a display chosen here is the operator's choice, as in the Display Manager (1.37.1): it is recorded first, so
    // it counts as confirmed and is not taken over again as a 1.36 setting
    if (k === 'display' && host && host.displayAssign) { const id = OUT_BUILTIN.find(b => b.role === r).id;
      host.displayAssign(id, String(v), String(v)).then(() => { syncScreens(); broadcast(); host.outputPlace && host.outputPlace(); }); return; }
    syncScreens(); broadcast();
    if (k === 'enabled' && !v) closeScreen(r);
    if (k === 'layout' && v === 'custom') openFoldbackDesigner(r);
  });
  m.querySelectorAll('[data-design]').forEach(b => b.onclick = () => openFoldbackDesigner(b.dataset.design));
  m.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const r = b.dataset.open;
    if (r !== 'output' && !sc[r].enabled) { sc[r].enabled = true; save(); m.querySelector(`[data-s="${r}.enabled"]`).checked = true; }
    openScreen(r, true); setTimeout(status, 700); });
  m.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { closeScreen(b.dataset.close); setTimeout(status, 300); });
  $('#dpCam', m).onclick = () => openCameras();
  $('#dpDm', m).onclick = () => openDisplayManager();
  $('#dpId', m).onclick = () => host && host.identifyDisplays ? host.identifyDisplays() : toast('Identify works in the SanctuaryCue desktop app');
  $('#dpAll', m).onclick = () => { openScreens(); setTimeout(status, 700); };
  status();
}

function buildControl(){
  document.body.innerHTML = `
  <div id="app">
    <header>
      <h1>✝<span class="hl"> Sanctuary<span>Cue</span></span></h1>
      <select id="svcSel" title="Schedule"></select>
      <button id="svcCal" class="sm" aria-label="Calendar" title="Calendar: all schedules by date, past services and templates">📅</button><button id="qsBtn" class="sm" aria-label="Find anything" title="Find anything: songs, hymn numbers, Bible verses, media, schedules (Ctrl+K)">🔍</button><button id="svcNew" class="sm" title="New schedule: empty, a copy of an earlier one, or from a template" aria-label="New schedule">＋<span class="hl hl2"> Schedule</span></button><button id="svcRen" class="sm" aria-label="Rename this schedule" title="Rename this schedule, or change its date">✎</button><button id="svcDel" class="sm" aria-label="Delete this schedule" title="Delete this schedule">🗑</button><button id="svcSave" class="sm" title="Save this schedule, with its songs, presentations and media, to one file you can open on another computer" aria-label="Save the schedule to a file">💾<span class="hl hl2"> Save</span></button><button id="svcOpen" class="sm" title="Open a schedule file: SanctuaryCue (.sancue) or EasyWorship (.ewsx)" aria-label="Open a schedule file">📂<span class="hl hl2"> Open</span></button><input type="file" id="svcFile" accept=".sancue,.ewsx,.ewp,.ewpx" hidden><button id="svcPrint" class="sm" title="Print the schedule, with notes, song orders and timings, for the pastor and team" aria-label="Run sheet">🖨<span class="hl hl2"> Run sheet</span></button><button id="svcCheck" class="sm" title="Pre-service check: missing songs, pictures, videos and audio, the screens, fonts, sound and backups" aria-label="Check">✓<span class="hl hl2"> Check</span></button><button id="undoB" class="sm" aria-label="Undo" title="Undo (Ctrl+Z)" disabled>↶</button><button id="redoB" class="sm" aria-label="Redo" title="Redo (Ctrl+Y)" disabled>↷</button>
      <div class="grow"></div>
      <button id="sunBtn" title="Sunday check: open the screens, show a test slide, play a test sound and check everything, step by step" aria-label="Sunday check">☀<span class="hl"> Sunday check</span></button>
      <button class="acc" id="openOut" title="Open the screens: Output, plus Alternate output and Foldback when they are switched on in Displays">▶ Screens</button>
      <button id="displaysBtn" title="Choose which display gets Output, Alternate output and Foldback" aria-label="Displays">🖥<span class="hl"> Displays</span></button>
      <button id="layoutsBtn" title="Layout Designer: design what each screen shows (words, Scripture, cameras, clock, notes…)" aria-label="Layouts">▦<span class="hl"> Layouts</span></button>
      <button id="openStream" title="Lyrics for your livestream: a see-through OBS Browser Source or a green-screen window, and OBS scene switching" aria-label="Stream Overlay"><span class="ic">📡</span><span class="hl">Stream Overlay</span></button>
      <button id="remoteBtn" title="Phone Remote: run the service from a phone or tablet" aria-label="Phone Remote">📱<span class="hl"> Phone Remote</span></button>
      <button id="settingsBtn" title="Settings" aria-label="Settings">⚙<span class="hl"> Settings</span></button>
      <button id="exportBtn" title="Export: a backup of the whole library, or songs to share" aria-label="Export"><span class="ic">📤</span><span class="hl">Export</span></button><button id="importBtn" title="Import songs, presentations, pictures, videos, audio or a backup" aria-label="Import"><span class="ic">📥</span><span class="hl">Import</span></button>
      <button id="updBtn" hidden></button>
      <button id="volExit" title="Volunteer mode: only the controls for running the service. Click to go back to the full app">🔒 Volunteer mode</button>
      <button id="volTrainB" title="Practise running a service, away from the screens">🎓<span class="hl"> Practise</span></button>
      <button id="helpBtn" title="How to use SanctuaryCue (?)" aria-label="Help">❓<span class="hl"> Help</span></button>
      <input type="file" id="importFile" accept=".sancue,.sancuepres,.ewsx,.ewp,.ewpx,.json,.txt,.usr,.cho,.crd,.pro,.chopro,.chordpro,.xml,.zip,.pptx,.ppt,.pptm,.ppsx,.pps,.odp,image/*,video/*,audio/*,.wma,.aif,.aiff,.aifc,.ac3,.eac3,.amr,.ape,.wv,.mp2,.caf,.mka,.dts,.opus,.flac" multiple hidden>
    </header>
    <main>
      <aside id="left"><div id="splitV" title="Drag to make the Schedule wider or narrower (double-click to reset)"></div>
        <div id="svcBox"><div class="boxhead"><span>Schedule</span><span class="sthz"><span class="novol">drag items here</span><span class="sthbtns" title="Picture size (or hold Ctrl and turn the mouse wheel over the schedule)"><button id="sthDown" class="sm" title="Smaller pictures">−</button><button id="sthUp" class="sm" title="Bigger pictures">＋</button></span></span></div><div id="svcPane" class="pane"></div></div>
      </aside>
      <section id="center"><div id="centerHead"></div><div id="slides"></div>
        <div id="slideZoom" title="Slide size (or hold Ctrl and turn the mouse wheel over the slides)"><span>Slide size</span><button id="szDown" class="sm" title="Smaller slides">−</button><input type="range" id="szRange" min="120" max="520" step="10"><button id="szUp" class="sm" title="Bigger slides">＋</button></div></section>
      <aside id="right">
        <div class="box" data-panel="live"><h3><span>Live<span id="offBadge" class="offbadge" hidden>OUTPUT OFF</span></span><span class="row"><button class="sm" id="outToggle" title="Turn the projector output on or off">Output: ON</button><span id="clock"></span></span></h3>
          <div id="preview"></div>
          <div id="vidBar" hidden></div>
          <div class="clears">
            <button data-clr="all">Clear<span class="kbd">Esc</span></button>
            <button data-clr="clearText">Text<span class="kbd">F2</span></button>
            <button data-clr="clearBg">Backgr.<span class="kbd">F3</span></button>
            <button data-clr="logo">Logo<span class="kbd">F4</span></button>
            <button data-clr="bug" title="Brand mark in the corner">Brand<span class="kbd">F6</span></button>
            <button data-clr="black">Black<span class="kbd">B</span></button>
          </div>
          <div class="row" style="margin-top:8px"><button id="prevBtn" class="grow">◀ Prev</button><button id="nextBtn" class="grow">Next ▶</button>
            <span class="seg" title="Transition"><button id="trCut">Cut</button><button id="trFade">Fade</button></span></div>
          <div id="altBar" class="altbar" hidden></div><div id="planBar" class="planbar" hidden></div>
        </div>
        <div class="box" data-panel="audio" id="audBox"><h3><span>Audio</span><span id="audName" class="muted" style="text-transform:none;letter-spacing:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:65%"></span></h3>
          <div class="row"><button id="audPlay" class="grow">▶ Play</button><button id="audStop" title="Stop and go back to the start">■ Stop</button><button id="audFade" title="Fade out over 3 seconds">Fade out</button><label class="chk"><input type="checkbox" id="audLoop">Loop</label></div>
          <input type="range" id="audSeek" min="0" max="1000" value="0" style="width:100%;margin-top:6px">
          <div class="row"><span class="muted" title="Volume">🔊</span><input type="range" id="audVol" min="0" max="100" class="grow"><span id="audTime" class="muted" style="font-variant-numeric:tabular-nums"></span></div>
        </div>
        <div class="box" data-panel="next"><h3><span id="cueTitle">Next up</span><label class="chk"><input type="checkbox" id="reviewChk"> Review before live</label></h3>
          <div id="cueView"></div>
          <div class="row" style="margin-top:6px"><span id="cueLabel" class="muted grow"></span><button id="takeBtn" class="acc">Take live ⏎</button></div>
        </div>
        <div class="box" data-panel="alert"><h3>Audience alert</h3>
          <div class="row"><select id="msgTpl" class="grow"></select><button class="sm" id="msgSave" title="Save the current text as a template">★ Save</button></div>
          <div class="row" style="margin-top:6px"><input id="msgIn" class="grow" placeholder="Type an alert…">
            <select id="msgDur" title="Hide automatically"><option value="0">Until hidden</option><option value="10">10 s</option><option value="30">30 s</option><option value="60">1 min</option></select></div>
          <div class="row" style="margin-top:6px"><button id="msgShow" class="grow">Show</button><button id="msgHide" class="grow">Hide</button></div>
        </div>
        <div class="box" data-panel="lt"><h3><span>Lower third</span><button class="sm" id="ltStyleBtn" title="Colour, position and darkness of the lower third">🎨 Style</button></h3>
          <div class="row"><select id="ltTpl" class="grow"></select><button class="sm" id="ltSave" title="Save these two lines to use again">★ Save</button></div>
          <input id="ltL1" style="width:100%;margin-top:6px" placeholder="Name, e.g. Pastor Sam Lee">
          <div class="row" style="margin-top:6px"><input id="ltL2" class="grow" placeholder="Second line, e.g. Lead Pastor or John 3:16"><button class="sm" id="ltFrom" title="Fill in from what's on screen: the Bible reference, or the song and its author">📖</button></div>
          <div class="row" style="margin-top:6px"><select id="ltDur" title="Hide automatically"><option value="0">Until hidden</option><option value="8">8 s</option><option value="15" selected>15 s</option><option value="30">30 s</option></select><button id="ltShow" class="grow">Show</button><button id="ltHide" class="grow">Hide</button></div>
        </div>
        <div class="box" data-panel="ticker"><h3><span>Scrolling ticker</span><span class="muted" id="tkInfo" style="text-transform:none;letter-spacing:0"></span></h3>
          <textarea id="tkIn" rows="2" style="width:100%;resize:vertical" placeholder="One announcement per line, e.g.&#10;Christmas program Sunday Dec 20 at 6 pm"></textarea>
          <div class="row" style="margin-top:6px"><select id="tkSpeed" title="Speed"><option value="slow">Slow</option><option value="medium">Medium</option><option value="fast">Fast</option></select>
            <label class="chk grow" title="Takes the ticker off when you go to the next item, e.g. when the pre-service loop ends"><input type="checkbox" id="tkAuto"> hide at next item</label></div>
          <div class="row" style="margin-top:6px"><button id="tkShow" class="grow">Show ticker</button><button id="tkHide" class="grow">Hide</button></div>
        </div>
        <div class="box" data-panel="stage"><h3>Stage message (band / speaker only)</h3>
          <div class="row"><input id="smIn" class="grow" placeholder="e.g. Wrap up — 2 minutes"><button id="smShow">Send</button><button id="smHide">Clear</button></div>
        </div>
        <div class="box" data-panel="notes"><h3><span>Sermon notes (foldback)</span><span class="muted" id="snInfo" style="text-transform:none;letter-spacing:0"></span></h3>
          <div class="row"><button id="snEdit" title="Write, paste or open the notes for this schedule">✎ Notes…</button><button id="snShow" class="grow" title="Show the notes on the foldback screen (N)">Show on foldback</button></div>
          <div class="row" style="margin-top:6px"><button id="snUp" class="grow" title="Previous page ( [ )">▲ Page up</button><button id="snDown" class="grow" title="Next page ( ] )">▼ Page down</button><button id="snTop" title="Back to the first page">⤒</button></div>
        </div>
        <div class="box" data-panel="timer"><h3><span>Timer</span><label class="chk"><input type="checkbox" id="tmOut"> on output</label></h3>
          <div id="timerBig">5:00</div>
          <div class="row"><input id="tmLabel" class="grow" value="Countdown" placeholder="Label">
            <input id="tmMin" type="number" min="0" step="0.5" value="5" style="width:64px" title="minutes"><button id="tmSet">Set</button></div>
          <div class="row" style="margin-top:6px"><button id="tmGo" class="grow">Start / Pause</button><button id="tmReset">Reset</button>
            <input id="tmTo" type="time" title="Count down to a time of day"><button id="tmToBtn">To time</button></div>
        </div>
        ${streamBoxHTML()}
        <div class="box" data-panel="cam"><h3><span>Live cameras</span><button class="sm" id="camLay" title="Picture in picture, side by side, camera over the slides">▦</button><button class="sm" id="camProd" title="Preview and Program, Take with a transition, health of each camera">🎬 Production</button><button class="sm" id="camSetup" title="Add cameras, frame them and save framing presets">⚙ Cameras…</button></h3><div id="camStream" class="row camstream"></div><div id="camBox"></div></div>
        <button id="panelsBtn" title="Show, hide and reorder these boxes">⚙ Arrange boxes</button>
      </aside>
      <div id="split" title="Drag to resize the library"></div>
      <section id="lib">
        <div id="libTabs"><button data-tab="songs">Songs</button><button data-tab="bible">Scriptures</button><button data-tab="media">Media</button><button data-tab="pres">Presentations</button><button data-tab="themes">Themes</button>
          <div class="grow"></div><span class="muted" id="libCount"></span></div>
        <div id="libBody"><div id="libSide"></div><div id="libMain"></div></div>
      </section>
    </main>
  </div>
  <div id="editor"></div><div id="modal"></div><div id="toast" role="status"></div>`;

  previewStage = createStage($('#preview'), opMediaURL);
  cueStage = createStage($('#cueView'), opMediaURL);

  // header
  $('#openOut').onclick = () => { if (anyScreenOpen()) return closeScreens(); openScreens(); setTimeout(() => preflightBadge(true), 1800); };
  $('#displaysBtn').onclick = openDisplays;
  $('#layoutsBtn').onclick = () => openLayoutDesigner();
  syncScreens();
  $('#openStream').onclick = () => openStreamOverlay();
  $('#remoteBtn').onclick = openRemote;
  $('#svcSel').onchange = e => { if (e.target.value === '__cal') { renderHeader(); return openCalendar(); } db.currentServiceId = e.target.value; save(); ui.selItemId = null; renderAll(); preflightBadge(); };
  $('#svcNew').onclick = () => openNewSchedule(); $('#svcCal').onclick = () => openCalendar(); $('#qsBtn').onclick = () => openQuickSearch();
  $('#svcRen').onclick = () => { const s = svc();
    const m = modal('Rename schedule', `<div class="grid2"><div><label>Name</label><input id="rnN" style="width:100%" value="${esc(s.name)}"></div><div><label>Date of the service (optional)</label><input id="rnD" type="date" style="width:100%" value="${esc(s.date || '')}"></div></div>`,
      m => { const n = $('#rnN', m).value.trim(); if (!n) return false; s.name = n; s.date = $('#rnD', m).value || ''; if (!s.date) delete s.date; save(); renderHeader(); }, 'Save');
    $('#rnN', m).focus(); $('#rnN', m).select(); };
  $('#svcDel').onclick = () => deleteSchedule(svc().id);
  $('#settingsBtn').onclick = () => openSettings();
  $('#helpBtn').onclick = () => openHelp();
  // with the designed presentations' decks (1.39.2; before, only their names were in it)
  $('#exportBtn').onclick = async () => { const {decks, problems} = await pdBackupPayload();
    download(`sanctuarycue-library-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify({...db, _backup: {saved: new Date().toISOString(), decks}}, null, 2), 'application/json');
    if (problems.length) modal('Exported, but not everything', `<p>These designed presentations are not complete in the file:</p><p>${esc(pdProblemText(problems, 20))}</p>`); else toast('Exported library (media files are not included)'); };
  $('#importBtn').onclick = () => $('#importFile').click();
  $('#sunBtn').onclick = openSundayCheck; $('#volExit').onclick = volLeave; $('#volTrainB').onclick = () => openTraining(); volApply(); if (db.settings.volStart && !db.settings.volOn) volEnter(true);
  $('#svcPrint').onclick = () => openRunSheet(); $('#svcCheck').onclick = openPreflight; $('#updBtn').onclick = updClick; $('#undoB').onclick = () => undoRedo(-1); $('#redoB').onclick = () => undoRedo(1);
  $('#svcSave').onclick = () => saveScheduleFile().catch(e => modal('Could not save the schedule', `<p>${esc(e.message)}</p>`));
  $('#svcOpen').onclick = () => $('#svcFile').click();
  $('#svcFile').onchange = async e => { await importFiles(e.target.files); e.target.value = ''; };
  $('#importFile').onchange = async e => { await importFiles(e.target.files); e.target.value = ''; };
  document.querySelectorAll('#libTabs [data-tab]').forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; renderLeft(); });
  $('#outToggle').onclick = toggleOutput; wireAudioBar(); hdrFitWatch();
  const mainEl = $('main'); mainEl.style.setProperty('--libh', (db.settings.libHeight || 340) + 'px');
  initPanels();
  // Schedule picture size
  const setSthW = (w, keep) => { w = Math.max(40, Math.min(240, Math.round(w / 8) * 8)); db.settings.schedThumb = w;
    const sp = $('#svcPane'); sp.style.setProperty('--sthw', w + 'px'); sp.style.setProperty('--sthk', (w / 72).toFixed(3));
    $('#sthDown').disabled = w <= 40; $('#sthUp').disabled = w >= 240; if (!keep) save(); };
  setSthW(db.settings.schedThumb || 72, true);
  $('#sthDown').onclick = () => setSthW((db.settings.schedThumb || 72) - 24); $('#sthUp').onclick = () => setSthW((db.settings.schedThumb || 72) + 24);
  $('#svcPane').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setSthW((db.settings.schedThumb || 72) + (e.deltaY < 0 ? 16 : -16)); }, {passive: false});
  // Schedule column width: drag its right edge
  const setLeftW = w => { w = Math.round(Math.max(200, Math.min(Math.min(700, window.innerWidth / uiz() - 400 - 320), w))); db.settings.leftWidth = w; mainEl.style.setProperty('--leftw', w + 'px'); };
  setLeftW(db.settings.leftWidth || 320);
  $('#splitV').onmousedown = e => { e.preventDefault(); const x0 = e.clientX, w0 = db.settings.leftWidth || 320; $('#splitV').classList.add('drag'); document.body.classList.add('resizing');
    const mv = ev => setLeftW(w0 + (ev.clientX - x0) / uiz());
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); $('#splitV').classList.remove('drag'); document.body.classList.remove('resizing'); save(); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); };
  $('#splitV').ondblclick = () => { setLeftW(320); save(); };
  // slide picture size in the middle
  const setSlideW = (w, keep) => { w = Math.max(120, Math.min(520, Math.round(w / 10) * 10)); db.settings.slideSize = w;
    const sl = $('#slides'); sl.style.setProperty('--slw', w + 'px'); sl.style.setProperty('--slk', (w / 210).toFixed(3)); $('#szRange').value = w; if (!keep) save(); };
  setSlideW(db.settings.slideSize || 210, true);
  $('#szRange').oninput = e => setSlideW(+e.target.value, true); $('#szRange').onchange = () => save();
  $('#szDown').onclick = () => setSlideW((db.settings.slideSize || 210) - 30); $('#szUp').onclick = () => setSlideW((db.settings.slideSize || 210) + 30);
  $('#slides').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setSlideW((db.settings.slideSize || 210) + (e.deltaY < 0 ? 20 : -20)); }, {passive: false});
  window.addEventListener('resize', () => setLeftW(db.settings.leftWidth || 320));
  $('#split').onmousedown = e => { e.preventDefault(); const y0 = e.clientY, h0 = db.settings.libHeight || 340;
    const mv = ev => { const h = Math.max(160, Math.min(window.innerHeight / uiz() - 260, h0 - (ev.clientY - y0) / uiz())); db.settings.libHeight = h; mainEl.style.setProperty('--libh', h + 'px'); };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); save(); };
    document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); };

  // drag & drop: library → schedule, reorder schedule, files from Windows
  document.addEventListener('dragstart', e => { const el = e.target.closest?.('[data-newtype]'); if (!el) return;
    ui.drag = {t: el.dataset.newtype, id: el.dataset.newid || ''};
    e.dataTransfer.setData('text/x-sanctuary', JSON.stringify(ui.drag)); e.dataTransfer.effectAllowed = 'copy'; });
  document.addEventListener('dragend', () => { ui.drag = null; document.querySelectorAll('.bgover').forEach(x => x.classList.remove('bgover')); });
  // a picture or video dropped on the slides in the middle → background for the item shown there
  const sg = $('#slides');
  sg.ondragover = e => { const it = findItem(ui.selItemId); if (!bgDragMedia() || !takesBg(it)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; sg.classList.add('bgover'); };
  sg.ondragleave = e => { if (!sg.contains(e.relatedTarget)) sg.classList.remove('bgover'); };
  sg.ondrop = e => { sg.classList.remove('bgover'); if (volOn()) return; const m = bgDragMedia(), it = findItem(ui.selItemId); if (!m || !takesBg(it)) return; e.preventDefault(); e.stopPropagation(); setItemBg(it, m); };
  const box = $('#svcBox');
  box.ondragover = e => { const ty = [...e.dataTransfer.types]; if (!ty.includes('text/x-sanctuary') && !ty.includes('text/x-sanctuary-move')) return;
    e.preventDefault(); box.classList.add('dropping'); document.querySelectorAll('#svcList .dragover, #svcList .bgover').forEach(x => x.classList.remove('dragover', 'bgover'));
    const row = e.target.closest?.('.it'); if (!row) return;
    row.classList.add(bgDropOn(row, e) ? 'bgover' : 'dragover'); };
  box.ondragleave = e => { if (!box.contains(e.relatedTarget)) { box.classList.remove('dropping'); document.querySelectorAll('#svcList .dragover, #svcList .bgover').forEach(x => x.classList.remove('dragover', 'bgover')); } };
  box.ondrop = e => { box.classList.remove('dropping'); if (volOn() && !(volMay('order') && [...e.dataTransfer.types].includes('text/x-sanctuary-move'))) { e.preventDefault(); return; } const row = e.target.closest?.('.it'); row?.classList.remove('dragover', 'bgover');
    if (row && bgDropOn(row, e)) { e.preventDefault(); e.stopPropagation(); setItemBg(svc().items.find(i => i.id === row.dataset.id), bgDragMedia()); return; }
    if (handleScheduleDrop(e.dataTransfer, row?.dataset.id || null)) { e.preventDefault(); e.stopPropagation(); } };
  document.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  const libEl = $('#lib');
  libEl.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) libEl.classList.add('filedrop'); });
  libEl.addEventListener('dragleave', e => { if (!libEl.contains(e.relatedTarget)) libEl.classList.remove('filedrop'); });
  document.addEventListener('drop', () => libEl.classList.remove('filedrop'), true);
  document.addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); if (!volNo('setup')) importFiles(e.dataTransfer.files); } });

  // right column
  document.querySelectorAll('[data-clr]').forEach(b => b.onclick = () => b.dataset.clr === 'all' ? clearAll() : toggle(b.dataset.clr));
  $('#prevBtn').onclick = () => step(-1); $('#nextBtn').onclick = () => step(1); $('#takeBtn').onclick = take;
  $('#trCut').onclick = () => setTransition(0); $('#trFade').onclick = () => setTransition(+db.settings.fadeMs || 400);
  $('#reviewChk').checked = !!db.settings.reviewMode;
  $('#reviewChk').onchange = e => { db.settings.reviewMode = e.target.checked; ui.cue = null; save(); renderCue(); renderSlides(); };
  renderTemplates();
  $('#msgTpl').onchange = async e => { let t = e.target.value; e.target.value = ''; if (!t) return;
    for (const tok of [...new Set([...t.matchAll(/\{(\w+)\}/g)].map(m => m[1]))]) { const v = await ask(`Value for “${tok}”`); if (v === null) return; t = t.split(`{${tok}}`).join(v); }
    $('#msgIn').value = t; $('#msgIn').focus(); };
  $('#msgSave').onclick = () => { const t = $('#msgIn').value.trim(); if (!t) return toast('Type an alert first — use {name} for blanks you fill in later');
    if (!db.settings.msgTemplates.includes(t)) db.settings.msgTemplates.push(t); save(); renderTemplates(); toast('Template saved'); };
  $('#msgShow').onclick = () => showMessage($('#msgIn').value.trim(), +$('#msgDur').value);
  $('#msgHide').onclick = () => showMessage('', 0);
  wireLowerThird(); wireStreamBox();
  $('#msgIn').onkeydown = e => { if (e.key === 'Enter') $('#msgShow').click(); };
  $('#smShow').onclick = () => { live.stageMsg = $('#smIn').value.trim(); broadcast(); };
  $('#smHide').onclick = () => { live.stageMsg = ''; $('#smIn').value=''; broadcast(); };
  $('#smIn').onkeydown = e => { if (e.key === 'Enter') $('#smShow').click(); };
  { const st = db.settings; $('#tkIn').value = st.tickerText || ''; $('#tkSpeed').value = st.tickerSpeed || 'medium'; $('#tkAuto').checked = st.tickerAuto !== false;
    const keep = () => { st.tickerText = $('#tkIn').value; st.tickerSpeed = $('#tkSpeed').value; st.tickerAuto = $('#tkAuto').checked; save(); };
    $('#tkIn').onchange = () => { keep(); if (live.ticker) tickerShow(); }; $('#tkSpeed').onchange = () => { keep(); if (live.ticker) tickerShow(); }; $('#tkAuto').onchange = () => { keep(); if (live.ticker) live.ticker.auto = $('#tkAuto').checked; };
    $('#tkShow').onclick = () => { keep(); tickerShow(); }; $('#tkHide').onclick = tickerHide; }
  if ($('#camSetup')) { $('#camSetup').onclick = () => openCameras(); $('#camProd').onclick = openProduction; renderStreamState(); $('#camLay').onclick = () => openLayouts(); renderCamBox(); }
  $('#snEdit').onclick = editNotes; $('#snShow').onclick = () => notesShow(!live.notesOn);
  $('#snUp').onclick = () => notesPage(-1); $('#snDown').onclick = () => notesPage(1); $('#snTop').onclick = () => notesPage(0);
  $('#tmSet').onclick = () => { live.timer.label = $('#tmLabel').value; timerSet(Math.round(parseFloat($('#tmMin').value || 0) * 60)); };
  $('#tmReset').onclick = () => $('#tmSet').click();
  $('#tmGo').onclick = timerToggle;
  $('#tmToBtn').onclick = () => { if ($('#tmTo').value) { live.timer.label = $('#tmLabel').value; timerToTime($('#tmTo').value); } };
  $('#tmLabel').onchange = () => { live.timer.label = $('#tmLabel').value; broadcast(); };
  $('#tmOut').onchange = e => { live.timer.showOnOutput = e.target.checked; broadcast(); };
  setInterval(() => { renderScreensBtn(); { const b = document.querySelector('.slide.live .tleft'); if (b) {
    const mmss = x => (x >= 3600 ? Math.floor(x / 3600) + ':' + String(Math.floor(x % 3600 / 60)).padStart(2, '0') : Math.floor(x / 60)) + ':' + String(x % 60).padStart(2, '0');
    const left = live.autoEnd ? Math.ceil((live.autoEnd - Date.now()) / 1000) : 0, st = live.stopEnd && live.stopItem === live.itemId ? Math.ceil((live.stopEnd - Date.now()) / 1000) : 0, parts = [];
    if (live.clearText || live.black) parts.push('⏸ paused'); else if (left > 0) parts.push(`next in ${left >= 60 ? mmss(left) : left + ' s'}`);
    if (st > 0) parts.push(`ends ${stopClock(live.itemId)} (${mmss(st)})`);
    b.classList.toggle('on', parts.length > 0 && (left > 0 || st > 0) && live.itemId === ui.selItemId); b.textContent = parts.join(' · '); } } cdCheck(); renderPlanBar(); $('#clock').textContent = clockStr(); const r = timerRemaining(live.timer); $('#timerBig').textContent = fmtTime(r); $('#timerBig').style.color = r < 0 ? 'var(--live)' : ''; }, 250);

  document.addEventListener('keydown', handleKey);
  bc && (bc.onmessage = e => onReceiverMsg(e.data));
  window.addEventListener('message', e => { if (okOrigin(e.origin) && e.data && e.data.type) onReceiverMsg(e.data); });
  if (REHEARSAL) { if (obsCfg().on) obsConnect(); }
  else if (host) { host.remoteInfo().then(i => { OBS_ON = !!(i && i.obs); pushObs(); }); if (obsCfg().on) setTimeout(obsConnect, 1500);
    host.onRemote(remoteCmd); host.onRemoteError?.(m => toast('Phone remote: ' + m)); host.onDisplaysChanged?.(m => toast('🖥 Displays changed: ' + m)); host.onSongselectFile?.(songselectImport); host.onSongselectWatch?.(ssWatchSet); host.songselectWatching?.().then(ssWatchSet);
    if (host.stockList && !db.settings.stockDone) setTimeout(() => importStock(false), 800);
    host.onOpenFiles?.(openFilesFromWindows); setTimeout(openFilesFromWindows, 600);
  if ([restorePrivacy(), restoreStreamCover()].some(Boolean)) { broadcast(); renderCamBox(); renderStreamState(); renderStreamBox(); }
  setTimeout(offerRecovery, 900);
  // a quiet check of the library at start-up: ids used twice, things pointing at what isn't there (in the log and Diagnostics)
  setTimeout(() => { try { const r = libraryIntegrity(db); if (r.count && host && host.log) host.log('warn', `library check: ${r.count} thing${r.count === 1 ? '' : 's'} don't add up (${Object.entries(r.kinds).map(([k, n]) => `${n} ${k}`).join(', ')}): ${r.list.slice(0, 3).join('; ')}`); } catch {} }, 3000);
  if (DB_DAMAGED) setTimeout(() => { host && host.log && host.log('error', 'the stored library could not be read: ' + DB_DAMAGED);
    modal('Your library could not be read', `<p>SanctuaryCue couldn't read the songs and schedules it had stored, so it started with the sample library. Nothing was thrown away: the unreadable copy is kept in SanctuaryCue's storage.</p>
      <p><b>To get your library back:</b> 🛟 Backups → <b>Restore from a backup…</b></p><p class="muted">Reason: ${esc(DB_DAMAGED)}</p>`); }, 1200);
  setTimeout(() => { if (backupDue()) runBackup(false); }, 30000);
  setTimeout(() => preflightBadge(), 2500);
  setTimeout(recurAhead, 1800); setInterval(recurAhead, 30 * 60e3);   // 1.43: regular services, some weeks ahead
  if (host && host.updateCheck) { host.onUpdate(renderUpd); host.updateState().then(renderUpd);
    const auto = () => { if (db.settings.autoUpdate !== false) host.updateCheck(); };
    setTimeout(auto, 20000); setInterval(auto, 6 * 3600e3); }
    host.onYtAdd?.(async u => { if (!parseYt(u)) return toast('Open a video in the YouTube window first, then choose “Add this video”'); const y = await addYoutube(u); if (y) { ui.tab = 'media'; ui.mediaF = 'youtube'; renderLeft(); } }); }

  renderAll(); broadcast();
}
function renderTemplates(){ $('#msgTpl').innerHTML = '<option value="">Alert templates…</option>' + db.settings.msgTemplates.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join(''); }

function renderAll(){ renderHeader(); renderService(); renderLeft(); renderSlides(); }
function undoRedo(dir){
  const from = dir < 0 ? UNDO.past : UNDO.future, to = dir < 0 ? UNDO.future : UNDO.past;
  if ($('#modal.open')) return;
  if (UNDO.busy) return;
  if (!from.length) return toast(dir < 0 ? 'Nothing to undo' : 'Nothing to redo');
  const j = from[from.length - 1]; let nd; try { nd = migrate(JSON.parse(j)); } catch { return; }
  const was = db.deckGen || '', gen = nd.deckGen || '';
  if (was === gen) return undoApply(dir, from, to, nd);
  // across a restore: the designed presentations' decks first (1.39.2). If they can't be put back, nothing changes.
  const cur = UNDO.cur, done = dir < 0 ? 'undone' : 'redone'; UNDO.busy = true;
  return pdSwitchGen(gen).then(async now => {
    if (UNDO.cur !== cur) { await pdSwitchGen(was); return toast(`Not ${done}: something changed meanwhile. Try again.`); }
    pdTake(now); undoApply(dir, from, to, nd);
  }).catch(e => { host?.log?.('error', 'undo across a restore: ' + (e && e.message || e));
    toast(`Not ${done}: the designed presentations could not be put back (${e && e.message || e}). ${dir < 0 ? 'Restore “Before a restore” in 🛟 Backups instead.' : ''}`); }).finally(() => { UNDO.busy = false; });
}
function undoApply(dir, from, to, nd){
  to.push(UNDO.cur); const j = from.pop();
  db = pdSyncEntries(nd);   // published versions stay as they are: the entries say what is published now
  UNDO.applying = true; UNDO.cur = j; save(); UNDO.applying = false; UNDO.t = 0;
  if (ui.selItemId && !findItem(ui.selItemId)) ui.selItemId = null;
  renderAll(); renderCue(); if (live.itemId && findItem(live.itemId)) refreshLive(); else broadcast();
  toast(dir < 0 ? '↶ Undone (Ctrl+Y to redo)' : '↷ Redone');
}
function renderUndoBtns(){ const u = $('#undoB'), r = $('#redoB'); if (!u) return; u.disabled = !UNDO.past.length; r.disabled = !UNDO.future.length; }
// the header's buttons drop their words a step at a time (kept as tooltips and screen-reader names), only as far as the
// window needs: a long schedule name, the update button or Volunteer mode change what fits
const HDR_STEPS = ['c1', 'c2', 'c3'];
function hdrFit(){
  const hd = $('header'); if (!hd) return;
  hd.classList.remove(...HDR_STEPS);
  for (const c of HDR_STEPS) { if (hd.scrollWidth <= hd.clientWidth + 1) break; hd.classList.add(c); }
}
function hdrFitWatch(){
  const hd = $('header'); if (!hd || typeof ResizeObserver !== 'function') return;
  let q = 0; const later = () => { if (!q) q = requestAnimationFrame(() => { q = 0; hdrFit(); }); };
  const ro = new ResizeObserver(later); ro.observe(hd); for (const e of hd.children) ro.observe(e);
  hdrFit();
}
function renderHeader(){
  const cur = svc(), g = svcGroups(), opt = s => `<option value="${s.id}" ${s.id === cur.id ? 'selected' : ''}>${s.date ? esc(fmtDay(s.date)) + ' · ' : ''}${esc(s.name)}</option>`;
  const past = g.past.slice(0, 8); if (g.past.includes(cur) && !past.includes(cur)) past.push(cur);
  $('#svcSel').innerHTML = [['Upcoming', g.upcoming], ['No date', g.undated], ['Past', past], ['Archived', cur.archived ? [cur] : []]].filter(x => x[1].length)
    .map(([n, l]) => `<optgroup label="${n}">${l.map(opt).join('')}</optgroup>`).join('')
    + (g.past.length > past.length ? `<option value="__cal">More past services in 📅 Calendar…</option>` : '');
  $('#svcSel').title = cur.date ? `${cur.name}, ${fmtDay(cur.date, true)}` : cur.name;
}
function renderRightState(){
  renderVidBar(); renderAltBar(); volDraw();
  if ($('#outToggle')) { $('#outToggle').textContent = live.outputOff ? 'Output: OFF' : 'Output: ON'; $('#outToggle').classList.toggle('on', live.outputOff);
    $('#offBadge').hidden = !live.outputOff; $('#preview').classList.toggle('off', live.outputOff); }
  document.querySelectorAll('[data-clr]').forEach(b => { const k = b.dataset.clr; b.classList.toggle('on', k !== 'all' && !!live[k]); });
  $('#tkShow')?.classList.toggle('on', !!live.ticker); if ($('#tkInfo')) $('#tkInfo').textContent = live.ticker ? 'on screen' : '';
  $('#msgShow')?.classList.toggle('on', !!live.message); $('#smShow')?.classList.toggle('on', !!live.stageMsg); renderNotesBox();
  $('#tmGo')?.classList.toggle('on', live.timer.running);
  $('#trCut')?.classList.toggle('pick', !+db.settings.transition); $('#trFade')?.classList.toggle('pick', !!+db.settings.transition);
  document.querySelectorAll('.media .m').forEach(el => el.classList.toggle('bgon', live.bg.mediaId === el.dataset.id && !live.clearBg));
}
// clicking a picture or video in Media shows it on its own, like a slide; the next slide taken live takes it off again
function showMediaNow(id){
  const m = mediaItem(id); if (!m) return;
  if (live.bg.deck && live.bg.mediaId === id && !live.clearBg) { live.bg = live.deckPrev || {kind: 'none'}; live.clearText = false; broadcast(); return; }
  if (!live.bg.deck) live.deckPrev = live.bg;
  mediaUsed(id); live.bg = {kind: m.type, mediaId: m.id, deck: true, loop: true}; live.clearBg = false; live.clearText = true; live.black = false; broadcast();
}
function renderCue(){
  if (!cueStage) return;
  const p = cuePos(), it = p && findItem(p.itemId), sl = slideAt(p);
  $('#cueTitle').textContent = ui.cue ? 'Cued — review' : 'Next up';
  $('#cueLabel').textContent = sl ? `${itemTitle(it)} · ${p.index + 1}${sl.label ? ' · ' + sl.label : ''}` : '— end of schedule —';
  const bg = sl?.yt ? {kind: 'youtube', vid: sl.yt.vid} : sl?.media ? {kind: sl.media.type, mediaId: sl.media.id, fit: sl.media.fit} : (it?.bgMediaId && mediaItem(it.bgMediaId) ? {kind: mediaItem(it.bgMediaId).type, mediaId: it.bgMediaId} : (themeBg(it) || (live.bg.deck ? (live.clearBg ? null : live.deckPrev) || {kind: 'none'} : live.clearBg ? {kind: 'none'} : live.bg)));
  cueStage.render({slide: sl && !sl.media ? sl : null, theme: itemTheme(it), bg, clearBg: false, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}, aspect: db.settings.screens.output.aspect}); volDraw();
}
function renderLeft(){
  document.querySelectorAll('#libTabs [data-tab]').forEach(b => b.classList.toggle('sel', b.dataset.tab === ui.tab));
  ({songs: renderSongs, bible: renderBible, media: renderMedia, pres: renderPres, themes: renderThemes})[ui.tab]();
}

