"use strict";
/* --- Screen layouts (1.38): the Layout Designer window (shell, state, keyboard, editing actions). ---------------------
   Opened from ▦ Layouts in the header, from the Display Manager (an output's Layout) and from Themes. Edits go into
   the layout's draft, saved as you go; the screens change only on Apply to Live (slApply).
   Panels: designer-panels.js (left: elements, templates, saved; right: properties and layers). Canvas:
   designer-canvas.js. Keyboard: see LD_KEYS (also in Help and the user guide). --- */
let LD = null;   // {id, l, sel: [], hist, view, zoom: {scale, ox, oy}, grid, snap, guides, safe, tab, q, kind, data, clip, forOutput}
const LD_CANVAS_PRESETS = [['1920x1080', '1080p 16:9 (1920 × 1080)'], ['3840x2160', '4K 16:9 (3840 × 2160)'], ['1440x1080', '4:3 (1440 × 1080)'], ['1920x1200', '16:10 (1920 × 1200)'],
  ['1080x1920', 'Portrait (1080 × 1920)'], ['2560x1080', 'Ultra-wide 21:9 (2560 × 1080)'], ['3840x1080', 'Ultra-wide 32:9 (3840 × 1080)'], ['1280x720', '720p (1280 × 720)']];
const LD_KEYS = [['Ctrl+Z', 'Undo'], ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'], ['Ctrl+C', 'Copy'], ['Ctrl+V', 'Paste'], ['Ctrl+D', 'Duplicate'], ['Delete', 'Delete'],
  ['Arrows', 'Move 1 pixel'], ['Shift+Arrows', 'Move one grid step'], ['Ctrl+A', 'Select all'], ['Ctrl+G / Ctrl+Shift+G', 'Group / ungroup'], ['Esc', 'Select nothing'],
  ['Ctrl+wheel', 'Zoom'], ['Wheel, middle-button drag, or drag the grey area', 'Move around'], ['Shift while resizing', 'Keep proportions'], ['Shift while rotating', '15° steps'], ['Alt while dragging', 'No snapping']];
const ldOpen = () => !!(LD && $('#laydes')?.classList.contains('open'));
const ldBody = () => LD && LD.l ? slWorking(LD.l) : null;
const ldEl = id => (ldBody()?.elements || []).find(e => e.id === id);
const ldSelEls = () => (ldBody()?.elements || []).filter(e => LD.sel.includes(e.id));

function openLayoutDesigner(layoutId, opts = {}){
  if (typeof volOn === 'function' && volOn()) return toast('The Layout Designer is not available in volunteer mode');
  const keep = LD && {grid: LD.grid, snap: LD.snap, guides: LD.guides, safe: LD.safe, clip: LD.clip, tab: LD.tab};
  if (LD && LD.view) { LD.view.destroy(); LD.view = null; }
  // opened from the Display Manager: its dialog is closed while designing (dialogs opened here go above the designer,
  // and the designer's keys work), and it opens again on the same output when the designer closes
  const backToDM = typeof dmOpen === 'function' && dmOpen() ? DM.sel : (ldOpen() && LD.backToDM) || '';
  if (typeof dmOpen === 'function' && dmOpen()) $('#modal').classList.remove('open');
  LD = {id: '', l: null, sel: [], hist: slHistory(), view: null, zoom: null, grid: 40, showGrid: true, snap: true, guides: true, safe: true, tab: 'elements', q: '', kind: 'audience', data: 'sample', clip: [], forOutput: opts.forOutput || '', backToDM, ...(keep || {})};
  let el = $('#laydes'); if (!el) { el = document.createElement('div'); el.id = 'laydes'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Layout Designer'); document.body.appendChild(el); }
  el.innerHTML = `<div class="ldTop" role="toolbar" aria-label="Layout Designer">
      <b class="ldTitle">▦ Layout Designer</b><input id="ldName" aria-label="Layout name" maxlength="${SL_LIMITS.name}">
      <span id="ldState" class="ldState" aria-live="polite"></span>
      <button class="sm" id="ldUndo" title="Undo (Ctrl+Z)" aria-label="Undo">↶</button><button class="sm" id="ldRedo" title="Redo (Ctrl+Y)" aria-label="Redo">↷</button>
      <span class="ldSep"></span>
      <button class="sm" id="ldZo" title="Zoom out" aria-label="Zoom out">−</button><button class="sm" id="ldZfit" title="Fit the canvas in the window">Fit</button><button class="sm" id="ldZ1" title="Actual size (100%)">100%</button><button class="sm" id="ldZi" title="Zoom in" aria-label="Zoom in">＋</button><span id="ldZv" class="muted ldZv"></span>
      <span class="ldSep"></span>
      <label class="chk" title="Show the grid"><input type="checkbox" id="ldGridOn"> Grid</label><label class="chk" title="Snap to the grid and to other elements"><input type="checkbox" id="ldSnapOn"> Snap</label>
      <label class="chk" title="Guides when edges or centres line up"><input type="checkbox" id="ldGuidesOn"> Guides</label><label class="chk" title="Show the safe area (keep important things inside it)"><input type="checkbox" id="ldSafeOn"> Safe area</label>
      <select id="ldKind" title="Preview as: which kind of output (private elements only on confidence monitors)" aria-label="Preview as"><option value="audience">Audience</option><option value="confidence">Confidence</option><option value="stream">Livestream</option></select>
      <select id="ldData" title="Preview with sample words, or with what is live now (without anything private)" aria-label="Preview with"><option value="sample">Sample words</option><option value="live">Live now</option></select>
      <span class="grow"></span>
      <button class="sm" id="ldDiscard" title="Throw away the changes that are not on the screens yet">Discard draft</button>
      <button class="sm acc" id="ldApply" title="Put this layout on the screens that use it (until now, your changes are only a draft)">✓ Apply to Live</button>
      <button class="sm" id="ldExport" title="Save this layout to a file for another computer">⇩ Export</button><button class="sm" id="ldHelp" title="Keys and tips">❓</button><button class="sm" id="ldClose">Close</button></div>
    <div class="ldBody"><aside class="ldLeft" aria-label="Elements, templates and saved layouts"><div class="ldTabs" role="tablist">${[['elements', 'Elements'], ['templates', 'Templates'], ['saved', 'Saved']].map(([k, n]) => `<button role="tab" data-ldtab="${k}">${n}</button>`).join('')}</div>
        <input id="ldQ" type="search" placeholder="Search…" aria-label="Search"><div id="ldPane" class="ldPane"></div></aside>
      <section class="ldStage" id="ldStage" tabindex="0" aria-label="Canvas"><div id="ldCv"></div><div id="ldOv" class="ldOv"></div><div id="ldEmpty" class="ldEmpty" hidden></div></section>
      <aside class="ldRight" aria-label="Properties and layers"><div id="ldProps" class="ldProps"></div><div class="ldLayersH"><b>Layers</b><span class="muted">front at the top</span></div><div id="ldLayers" class="ldLayers" role="listbox" aria-label="Layers" aria-multiselectable="true"></div></aside></div>`;
  el.classList.add('open');
  const on = (id, ev, fn) => { const x = $('#' + id, el); if (x) x[ev] = fn; };
  on('ldClose', 'onclick', ldClose); on('ldUndo', 'onclick', () => ldUndo(-1)); on('ldRedo', 'onclick', () => ldUndo(1));
  on('ldApply', 'onclick', ldApply); on('ldDiscard', 'onclick', ldDiscard); on('ldExport', 'onclick', () => LD.l && slExport([LD.l.id])); on('ldHelp', 'onclick', ldHelp);
  on('ldZo', 'onclick', () => ldZoomBy(1 / 1.25)); on('ldZi', 'onclick', () => ldZoomBy(1.25)); on('ldZfit', 'onclick', () => ldFit()); on('ldZ1', 'onclick', () => ldZoomTo(1));
  for (const [id, k] of [['ldGridOn', 'showGrid'], ['ldSnapOn', 'snap'], ['ldGuidesOn', 'guides'], ['ldSafeOn', 'safe']]) { const c = $('#' + id, el); c.checked = !!LD[k]; c.onchange = () => { LD[k] = c.checked; ldDrawOverlay(); }; }
  $('#ldKind', el).value = LD.kind; $('#ldKind', el).onchange = e => { LD.kind = e.target.value; ldRender(); };
  $('#ldData', el).value = LD.data; $('#ldData', el).onchange = e => { LD.data = e.target.value; ldRender(); };
  $('#ldName', el).onchange = e => { if (!LD.l) return; slRename(slList(), LD.l, e.target.value); e.target.value = LD.l.name; save(); ldPanels(); };
  el.querySelectorAll('[data-ldtab]').forEach(b => b.onclick = () => { LD.tab = b.dataset.ldtab; ldLeft(); });
  $('#ldQ', el).oninput = e => { LD.q = e.target.value; ldLeft(); };
  ldWireCanvas();
  if (!ldClose.keys) { ldClose.keys = true; document.addEventListener('keydown', ldKey, true); window.addEventListener('resize', () => ldOpen() && ldFit(true)); }
  ldLoad(layoutId || (opts.forOutput && slAssigned(opts.forOutput)) || '');
  // a layout's fonts that this computer doesn't have: said once when it opens (the screens use a fallback font)
  if (LD.l) slMissingFonts(LD.l).then(m => { if (m.length && ldOpen()) toast(`Not on this computer: ${m.slice(0, 3).join(', ')}${m.length > 3 ? '…' : ''}. A similar font is used.`); });
}
// Opens a layout in the designer (or the empty state with no id).
function ldLoad(id){
  LD.l = id ? slGet(id) : null; LD.id = LD.l ? LD.l.id : ''; LD.sel = [];
  LD.hist.reset(LD.l ? slWorking(LD.l) : null);
  if (LD.view) { LD.view.destroy(); LD.view = null; }
  if (LD.l) { LD.view = createLayoutView($('#ldCv'), {mediaURL: opMediaURL, kind: LD.kind, preview: true, manual: true, plan: slPlanText}); LD.kind = ldDefaultKind(); $('#ldKind').value = LD.kind; }
  if (!LD.l && LD.tab === 'elements') LD.tab = 'saved';
  ldFit(); ldRender(); ldPanels();
}
// preview as the kind of output it is used on (a Pastor layout on a confidence monitor shows its notes' placeholder)
function ldDefaultKind(){ const used = (db.outputs || []).filter(o => slOutputLayoutId(o, db.settings.screens) === LD.id).map(slOutputKind);
  if (LD.forOutput) { const o = (db.outputs || []).find(x => x.id === LD.forOutput); if (o) return slOutputKind(o); }
  return used[0] || (LD.l && LD.l.category === 'stage' ? 'confidence' : LD.l && LD.l.category === 'stream' ? 'stream' : 'audience'); }
async function ldClose(){ const back = LD && LD.backToDM; if (LD && LD.view) { LD.view.destroy(); LD.view = null; } if (LD) LD.backToDM = '';
  $('#laydes')?.classList.remove('open'); saveFlush();
  if (back && typeof openDisplayManager === 'function') openDisplayManager(back); else if (typeof dmOpen === 'function' && dmOpen()) dmRefresh(); }

/* --- the state shown while designing: sample words, or the live state without anything private --- */
function ldState(){
  if (LD.data === 'live') { const L = outPublicLive(livePayload()); return {...L, notes: null, stageMsg: ''}; }
  const th = typeof itemTheme === 'function' ? itemTheme(null) : {};
  return {slide: {label: 'Verse 1', text: 'Amazing grace, how sweet the sound\nThat saved a wretch like me', ref: '', chords: 'A[G]mazing [C]grace, how [G]sweet the sound\nThat [G]saved a [D]wretch like me'},
    next: {label: 'Verse 2', text: '’Twas grace that taught my heart to fear'}, itemTitle: 'Amazing Grace', nextTitle: 'Amazing Grace', songInfo: 'Key G · 72 bpm',
    timer: {remaining: 300, running: false, label: 'Sermon'}, message: '', ticker: null, lt: null, theme: th, bg: th && th.bg && th.bg.kind !== 'none' ? th.bg : {kind: 'none'},
    logo: {mediaId: db.settings.logoMediaId, text: db.settings.churchName}, bug: {}, notes: null, stageMsg: '', aspect: '16:9', cams: {}};
}
// Draws the canvas from the draft (or the published layout), as the chosen kind of output would get it.
function ldRender(){
  const empty = $('#ldEmpty'); if (!empty) return;
  empty.hidden = !!LD.l; if (!LD.l) { empty.innerHTML = `<div><h3>No layout open</h3><p class="muted">Start from one of the templates, a blank canvas, or a layout file.</p>
      <div class="row" style="justify-content:center;gap:8px"><button class="acc" id="ldEmptyNew">＋ Blank layout</button><button id="ldEmptyTpl">▦ Templates</button><button id="ldEmptyImp">📂 Import…</button></div></div>`;
    $('#ldEmptyNew').onclick = () => ldNew(); $('#ldEmptyTpl').onclick = () => { LD.tab = 'templates'; ldLeft(); }; $('#ldEmptyImp').onclick = () => slImport(ls => ldLoad(ls[0].id));
    $('#ldOv').innerHTML = ''; ldTop(); return; }
  const b = ldBody(), view = {canvas: b.canvas, background: b.background, elements: b.elements};   // all of them; those not on this kind of output are dimmed
  if (LD.view.kindNow !== LD.kind) { LD.view.destroy(); LD.view = createLayoutView($('#ldCv'), {mediaURL: opMediaURL, kind: LD.kind, preview: true, manual: true, plan: slPlanText}); LD.view.kindNow = LD.kind; ldApplyZoom(); }
  const S = ldState();
  if (view.background.kind === 'live') $('#ldCv').style.background = S.bg && S.bg.kind === 'color' ? S.bg.color : '#1b2230'; else $('#ldCv').style.background = '';
  LD.view.render(view, S); ldDrawOverlay(); ldTop();
}
function ldTop(){
  const el = $('#laydes'); if (!el) return; const l = LD.l;
  $('#ldName').value = l ? l.name : ''; $('#ldName').disabled = !l;
  ['ldUndo', 'ldRedo', 'ldApply', 'ldDiscard', 'ldExport', 'ldZo', 'ldZi', 'ldZfit', 'ldZ1'].forEach(id => $('#' + id).disabled = !l);
  if (!l) { $('#ldState').textContent = ''; return; }
  $('#ldUndo').disabled = !LD.hist.canUndo; $('#ldRedo').disabled = !LD.hist.canRedo;
  $('#ldApply').disabled = !l.draft; $('#ldDiscard').disabled = !l.draft;
  const used = slUsedBy(l.id);
  $('#ldState').textContent = l.draft ? `Draft: not on the screens yet${used.length ? ` (${used.join(', ')} show${used.length === 1 ? 's' : ''} version ${l.rev || 0})` : ''}` : l.rev ? `Version ${l.rev}${used.length ? ' · live on ' + used.join(', ') : ' · not used by an output'}` : 'Not applied yet';
  $('#ldState').className = 'ldState' + (l.draft ? ' draft' : '');
  $('#ldZv').textContent = LD.zoom ? Math.round(LD.zoom.scale * 100) + '%' : '';
}

/* --- changes: every edit goes through here (into the draft, cleaned, one undo step, saved soon) --- */
// quiet: from a field in the properties (which keeps its focus): only the canvas, layers and top bar are drawn again
function ldChange(fn, mergeKey = '', quiet = false){
  if (!LD.l) return; const d = slEnsureDraft(LD.l);
  fn(d);
  const c = slCleanBody(d); Object.assign(d, c, {modified: new Date().toISOString()});
  LD.sel = LD.sel.filter(id => d.elements.some(e => e.id === id));
  LD.hist.push(slWorking(LD.l), mergeKey);
  clearTimeout(ldChange.t); ldChange.t = setTimeout(save, 400);
  ldRender(); if (quiet) { ldLayers(); ldTop(); } else ldPanels();
}
function ldUndo(dir){
  if (!LD.l) return; const s = dir < 0 ? LD.hist.undo() : LD.hist.redo(); if (!s) return;
  LD.l.draft = {...s, modified: new Date().toISOString()}; savePart('screenLayouts'); LD.sel = LD.sel.filter(id => s.elements.some(e => e.id === id)); ldRender(); ldPanels();
}
function ldApply(){
  if (!LD.l || !LD.l.draft) return;
  const used = slUsedBy(LD.l.id); slApply(LD.l); LD.hist.reset(slWorking(LD.l));
  toast(used.length ? `Applied: ${used.join(', ')} now show${used.length === 1 ? 's' : ''} version ${LD.l.rev}` : `Version ${LD.l.rev} saved. Choose it for an output in the Display Manager to show it.`);
  ldRender(); ldPanels();
}
function ldDiscard(){ if (!LD.l || !LD.l.draft || !confirm('Throw away the changes that are not on the screens yet?')) return; slDiscard(LD.l); save(); LD.hist.reset(slWorking(LD.l)); LD.sel = []; ldRender(); ldPanels(); }
function ldNew(from){ const l = slAdd(from || null, from ? null : 'New layout'); if (!l) return; if (LD.forOutput && !slAssigned(LD.forOutput)) { slAssign(LD.forOutput, l.id); } ldLoad(l.id); LD.tab = 'elements'; ldLeft(); toast(`“${l.name}” made: it is a draft until you Apply to Live`); }

/* --- element actions --- */
function ldAdd(type){
  if (!LD.l) return toast('Open or make a layout first');
  const b = ldBody(), T = SL_TYPES[type], lim = SL_LIMITS.perType[type];
  if (b.elements.length >= SL_LIMITS.elements) return toast(`A layout holds at most ${SL_LIMITS.elements} elements`);
  if (lim && b.elements.filter(e => e.type === type).length >= lim) return toast(`A layout holds at most ${lim} ${T.n.toLowerCase()} elements`);
  const k = Math.min(1, b.canvas.w / 1920 * 0.9, b.canvas.h / 1080 * 0.9) || 1, w = Math.round(Math.min(T.w * k, b.canvas.w)), h = Math.round(Math.min(T.h * k, b.canvas.h));
  const id = slNewId('e', new Set(b.elements.map(e => e.id)));
  const e = {id, type, x: Math.round((b.canvas.w - w) / 2), y: Math.round((b.canvas.h - h) / 2), w, h,
    style: T.text ? {size: Math.round(Math.min(96, h * 0.5)), minSize: 20, color: '', align: 'center'} : type === 'shape' ? {shape: 'rect', fill: '#2a4d7a', fillOpacity: 1} : {},
    bind: type === 'text' ? {text: 'Your text'} : type === 'qr' ? {text: 'https://'} : {}};
  if (slPrivateType(type) && LD.kind !== 'confidence') toast(`${T.n} only shows on confidence monitors (private): preview as Confidence to see it`);
  ldChange(d => { d.elements.push(e); }); LD.sel = [id]; ldDrawOverlay(); ldPanels();
}
function ldDelete(){ if (!LD.sel.length) return; const del = new Set(ldSelEls().filter(e => !e.locked).map(e => e.id)); if (!del.size) return toast('Locked elements are not deleted: unlock them first');
  ldChange(d => { d.elements = d.elements.filter(e => !del.has(e.id)); }); LD.sel = []; ldPanels(); }
function ldCopy(){ LD.clip = structuredClone(ldSelEls()); if (LD.clip.length) toast(`${LD.clip.length} element${LD.clip.length === 1 ? '' : 's'} copied`); }
function ldPaste(src = LD.clip, offset = 20){
  if (!LD.l || !src.length) return; const b = ldBody(); if (b.elements.length + src.length > SL_LIMITS.elements) return toast(`A layout holds at most ${SL_LIMITS.elements} elements`);
  const used = new Set(b.elements.map(e => e.id)), gmap = {}, ids = [];
  const copies = src.map(e => { const id = slNewId('e', used); used.add(id); ids.push(id);
    const g = e.group ? (gmap[e.group] ||= slNewId('g', used)) : ''; return {...structuredClone(e), id, group: g, locked: false, x: e.x + offset, y: e.y + offset}; });
  ldChange(d => { d.elements.push(...copies); }); LD.sel = ids.filter(id => ldEl(id)); ldDrawOverlay(); ldPanels();
}
const ldDuplicate = () => ldPaste(structuredClone(ldSelEls()), 20);
function ldNudge(dx, dy){ const mv = ldSelEls().filter(e => !e.locked).map(e => e.id); if (!mv.length) return;
  ldChange(d => { for (const e of d.elements) if (mv.includes(e.id)) { e.x += dx; e.y += dy; } }, 'nudge'); }
function ldSelectAll(){ LD.sel = (ldBody()?.elements || []).filter(e => !e.locked).map(e => e.id); ldDrawOverlay(); ldPanels(); }
function ldOrder(op){ if (!LD.sel.length) return; ldChange(d => { d.elements = slZorder(d.elements, LD.sel, op); }); }
function ldGroup(){ if (LD.sel.length < 2) return toast('Select two or more elements to group them');
  const b = ldBody(), groups = new Set(b.elements.filter(e => e.group).map(e => e.group)); if (groups.size >= SL_LIMITS.groups && !ldSelEls().some(e => e.group)) return toast(`A layout holds at most ${SL_LIMITS.groups} groups`);
  const gid = slNewId('g', new Set(b.elements.map(e => e.id).concat([...groups]))); ldChange(d => { d.elements = slGroup(d.elements, LD.sel, gid); }); }
function ldUngroup(){ ldChange(d => { d.elements = slUngroup(d.elements, LD.sel); }); }
function ldAlign(how){ const els = ldSelEls().filter(e => !e.locked); if (!els.length) return; const b = ldBody(), r = slAlign(els, how, b.canvas);
  ldChange(d => { els.forEach((e, i) => { const t = d.elements.find(x => x.id === e.id); t.x = r[i].x; t.y = r[i].y; }); }); }
function ldDistribute(axis){ const els = ldSelEls().filter(e => !e.locked); if (els.length < 3) return toast('Select three or more elements to space them evenly'); const r = slDistribute(els, axis);
  ldChange(d => { els.forEach((e, i) => { const t = d.elements.find(x => x.id === e.id); t.x = r[i].x; t.y = r[i].y; }); }); }
function ldSetEl(id, fn, mergeKey){ ldChange(d => { const e = d.elements.find(x => x.id === id); if (e) fn(e, d); }, mergeKey); }

/* --- keyboard: only while the designer is open; never while typing in a field; the live keys still work when nothing
   is selected (arrows, Space, Page Up/Down, F2–F6, B, T, N, [ and ]), so the service can go on while designing --- */
function ldKey(e){
  if (!ldOpen() || $('#modal')?.classList.contains('open')) return;
  const tg = e.target, field = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
  if (field) return;   // a text field keeps its own keys (its own undo, arrows, select all)
  const k = e.key, ctrl = (e.ctrlKey || e.metaKey) && !e.altKey, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (ctrl && /^[zy]$/i.test(k)) { stop(); return ldUndo(k.toLowerCase() === 'y' || e.shiftKey ? 1 : -1); }
  if (ctrl && /^a$/i.test(k)) { stop(); return ldSelectAll(); }
  if (ctrl && /^c$/i.test(k)) { stop(); return ldCopy(); }
  if (ctrl && /^v$/i.test(k)) { stop(); return ldPaste(); }
  if (ctrl && /^d$/i.test(k)) { stop(); return ldDuplicate(); }
  if (ctrl && /^g$/i.test(k)) { stop(); return e.shiftKey ? ldUngroup() : ldGroup(); }
  if (ctrl && (k === '=' || k === '+' || k === '-' || k === '0')) { stop(); return k === '0' ? ldFit() : ldZoomBy(k === '-' ? 1 / 1.25 : 1.25); }
  if (k === 'Escape') { stop(); LD.sel = []; ldDrawOverlay(); ldPanels(); return; }   // never clears the live screens from here
  if (ctrl) return;
  if (!LD.sel.length) return;   // nothing selected: the live shortcuts go on as usual
  if (k === 'Delete' || k === 'Backspace') { stop(); return ldDelete(); }
  const step = e.shiftKey ? Math.max(1, LD.grid) : 1, mv = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]}[k];
  if (mv) { stop(); return ldNudge(...mv); }
}
function ldHelp(){
  modal('Layout Designer: keys and tips', `<table class="ldKeys">${LD_KEYS.map(([k, n]) => `<tr><td><span class="kbd">${esc(k)}</span></td><td>${esc(n)}</td></tr>`).join('')}</table>
    <ul class="muted"><li>Your changes are a <b>draft</b>: the screens keep showing the last applied version until you click <b>✓ Apply to Live</b>.</li>
    <li>With nothing selected, the live keys (arrows, Space, Page Up/Down, F2–F6, B, T, N) keep running the service. Esc only selects nothing here.</li>
    <li>Sermon notes and stage messages are private: they show only on confidence monitors whose display may show them, never on audience or livestream outputs.</li>
    <li>Choose which output uses a layout in <b>🖥 Displays → Display Manager</b>, or with <b>Use on…</b> in the layout's properties.</li></ul>`);
}
