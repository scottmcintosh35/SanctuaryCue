"use strict";
/* --- Visual presentations (1.39): the Presentation Designer (shell, state, editing actions, keyboard). -----------
   Opened from the Presentations library. The deck being edited is the draft: saved as you go (presentations/
   store.js), never on the screens until Publish. Slides and masters are replaced, never changed in place, so each
   undo step only keeps references to the slides it didn't touch (a 500-slide deck stays light).
   Panels: designer-panels.js (left: slides or masters; right: properties and layers). Canvas: designer-canvas.js.
   Text editing: richtext.js. --- */
let PD = null;   // {id, deck, pubRev, draft, cur, sel, mode, hist, view, zoom, grid, showGrid, snap, guides, safe, clip, saveT, savedAt, saving}
const PD_KEYS = [['Ctrl+Z', 'Undo'], ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'], ['Ctrl+C / Ctrl+V', 'Copy / paste elements (or slides, in the slide list)'], ['Ctrl+D', 'Duplicate'],
  ['Delete', 'Delete'], ['Arrows', 'Move 1 pixel'], ['Shift+Arrows', 'Move one grid step'], ['Ctrl+A', 'Select all'], ['Ctrl+G / Ctrl+Shift+G', 'Group / ungroup'],
  ['Ctrl+X', 'Cut'], ['Ctrl+B / Ctrl+I', 'Bold / italic'], ['Ctrl+Shift+L / E / R', 'Words to the left / centre / right'], ['Ctrl+Shift+. / Ctrl+Shift+,', 'Larger / smaller words'], ['Ctrl+] / Ctrl+[', 'One layer forward / back (with Shift: all the way)'],
  ['Ctrl+Shift+C / Ctrl+Shift+V', 'Copy a look / give it to other elements'], ['Tab / Shift+Tab', 'Next / previous element'], ['Enter or F2', 'Edit the words, the table or the numbers'], ['Ctrl+S', 'Save the draft now'], ['Ctrl+Enter', 'Play this slide\'s animations'], ['Home / End', 'First / last slide'],
  ['Double-click text', 'Edit the words'], ['Esc', 'Stop editing, then select nothing'], ['Page Up / Page Down', 'Previous / next slide'], ['Ctrl+M', 'New slide'],
  ['Ctrl+wheel', 'Zoom'], ['Shift while resizing', 'Keep proportions'], ['Shift while rotating', '15° steps'], ['Alt while dragging', 'No snapping'], ['F5', 'Preview from this slide']];
const pdOpen = () => !!(PD && $('#pdes')?.classList.contains('open'));
// the page being edited: a slide, or (masters mode) a master
const pdPage = () => { if (!PD) return null; const l = PD.mode === 'masters' ? PD.deck.masters : PD.deck.slides; return l.find(x => x.id === PD.cur) || l[0] || null; };
const pdPageList = () => (PD.mode === 'masters' ? PD.deck.masters : PD.deck.slides);
// what the canvas shows: the slide with its master, or the master on its own
const pdResolved = () => { const p = pdPage(); if (!p) return null; return PD.mode === 'masters' ? {canvas: PD.deck.canvas, background: p.background || pdCleanBg({kind: 'color', color: '#000000'}), elements: p.elements} : pdResolve(PD.deck, p); };
const pdEl = id => (pdResolved()?.elements || []).find(e => e.id === id) || null;
const pdSelEls = () => (pdResolved()?.elements || []).filter(e => PD.sel.includes(e.id));
const pdSnap = () => ({slides: PD.deck.slides, masters: PD.deck.masters, defaults: PD.deck.defaults, title: PD.deck.title, canvas: PD.deck.canvas, cur: PD.cur, mode: PD.mode});

async function openPresDesigner(id){
  if (typeof volOn === 'function' && volOn()) return toast('The Presentation Designer is not available in volunteer mode');
  const p = pdEntry(id); if (!p) return toast('That presentation is no longer in the library');
  if (PD && !PD.closed && !await pdFlushDraft(PD)) return toast('Not opened: the changes in the presentation that is open could not be saved');
  let o; try { o = await pdOpenDeck(id); } catch (e) { return toast('The presentation could not be opened: ' + (e && e.message || e)); }
  if (!o) return toast('The presentation could not be read. Restore it from a backup, or from one of its earlier versions.');
  if (o.badDraft) toast('Its unpublished changes could not be read: this is the published version');
  if (PD) { PD.closed = true; clearTimeout(PD.saveT); if (PD.view) PD.view.destroy(); }
  pdThumbsDrop();
  const keep = PD && {grid: PD.grid, showGrid: PD.showGrid, snap: PD.snap, guides: PD.guides, safe: PD.safe, clip: PD.clip};
  PD = {id, deck: o.deck, pubRev: o.pubRev, draft: o.draft, cur: o.deck.slides[0].id, sel: [], mode: 'slides', hist: pdHistory(), view: null, zoom: null,
    grid: 40, showGrid: false, snap: true, guides: true, safe: false, clip: null, slideSel: [o.deck.slides[0].id], saveT: null, savedAt: o.saved, saving: null, stored: o.deck, publishing: null, publishP: null, saveErr: '', closed: false, ...(keep || {})};
  PD.hist.reset(pdSnap());
  let el = $('#pdes'); if (!el) { el = document.createElement('div'); el.id = 'pdes'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Presentation Designer'); document.body.appendChild(el); }
  el.innerHTML = `<div class="ldTop" role="toolbar" aria-label="Presentation Designer">
      <b class="ldTitle">▤ Presentation Designer</b><input id="pdName" aria-label="Presentation name" maxlength="${PD_LIMITS.name}">
      <span id="pdState" class="ldState" aria-live="polite"></span>
      <button class="sm" id="pdUndo" title="Undo (Ctrl+Z)" aria-label="Undo">↶</button><button class="sm" id="pdRedo" title="Redo (Ctrl+Y)" aria-label="Redo">↷</button>
      <span class="ldSep"></span>
      <div class="pdIns" id="pdIns">${pdInsertButtons()}</div>
      <span class="ldSep"></span>
      <button class="sm" id="pdZo" title="Zoom out" aria-label="Zoom out">−</button><button class="sm" id="pdZfit" title="Fit the slide in the window">Fit</button><span id="pdZv" class="ldZv"></span><button class="sm" id="pdZi" title="Zoom in" aria-label="Zoom in">+</button>
      <label class="chk" title="Show the grid"><input type="checkbox" id="pdGridOn"> Grid</label><label class="chk" title="Snap to the grid and to other elements"><input type="checkbox" id="pdSnapOn"> Snap</label>
      <label class="chk" title="Guides when edges or centres line up"><input type="checkbox" id="pdGuidesOn"> Guides</label><label class="chk" title="Show the safe area"><input type="checkbox" id="pdSafeOn"> Safe area</label>
      <span class="grow"></span>
      <button class="sm" id="pdMasters" title="Edit the masters: the backgrounds, placeholders and decorations slides are built on">Masters</button>
      <button class="sm" id="pdPreview" title="Play the presentation from this slide, as the screens will show it (F5)">▶ Preview</button>
      <button class="sm" id="pdMore" title="Versions, export, check">⋯</button>
      <button class="sm" id="pdDiscard" title="Throw away the changes that are not on the screens yet">Discard draft</button>
      <button class="sm acc" id="pdPublish" title="Put this version on the screens (until now, your changes are only a draft)">✓ Publish</button>
      <button class="sm" id="pdHelp" title="Keys and tips" aria-label="Help">❓</button><button class="sm" id="pdClose">Close</button></div>
    <div class="ldBody pdBody"><aside class="ldLeft" aria-label="Slides"><div id="pdLeftH" class="pdLeftH"></div><div id="pdSlides" class="pdSlides" role="listbox" aria-label="Slides" aria-multiselectable="true" tabindex="0"></div></aside>
      <section class="pdCenter"><div class="ldStage" id="pdStage" tabindex="0" aria-label="Slide"><div id="pdCv"></div><div id="pdOv" class="ldOv"></div></div>
        <div class="pdNotes"><label for="pdNotesTx" title="Only on the Foldback and confidence screens, never on the audience screens or the stream">🔒 Speaker notes (private)</label><textarea id="pdNotesTx" maxlength="${PD_LIMITS.notes}" placeholder="Notes for the speaker: shown only on confidence screens"></textarea></div></section>
      <aside class="ldRight" aria-label="Properties and layers"><div id="pdProps" class="ldProps"></div><div class="ldLayersH"><b>Layers</b><span class="muted">front at the top</span></div><div id="pdLayers" class="ldLayers" role="listbox" aria-label="Layers" aria-multiselectable="true"></div></aside></div>`;
  el.classList.add('open');
  const on = (k, fn) => { const x = $('#' + k, el); if (x) x.onclick = fn; };
  on('pdClose', pdClose); on('pdUndo', () => pdUndo(-1)); on('pdRedo', () => pdUndo(1)); on('pdPublish', pdDoPublish); on('pdDiscard', pdDiscard); on('pdHelp', pdHelp);
  on('pdZo', () => pdZoomBy(1 / 1.25)); on('pdZi', () => pdZoomBy(1.25)); on('pdZfit', () => pdFit()); on('pdPreview', () => pdPreview(PD.cur)); on('pdMore', pdMoreMenu);
  on('pdMasters', () => pdSetMode(PD.mode === 'masters' ? 'slides' : 'masters'));
  for (const [k, f] of [['pdGridOn', 'showGrid'], ['pdSnapOn', 'snap'], ['pdGuidesOn', 'guides'], ['pdSafeOn', 'safe']]) { const c = $('#' + k, el); c.checked = !!PD[f]; c.onchange = () => { PD[f] = c.checked; pdDrawOverlay(); }; }
  on('pdShapes', pdShapesUI);
  el.querySelectorAll('[data-pdadd]').forEach(b => b.onclick = () => pdAddElement(b.dataset.pdadd, b.dataset.shape || b.dataset.preset || ''));
  $('#pdName', el).value = PD.deck.title;
  $('#pdName', el).onchange = e => pdChangeDeck(d => { d.title = slLine(e.target.value, PD_LIMITS.name) || 'Presentation'; }, 'title');
  $('#pdNotesTx', el).oninput = e => pdChangePage(s => { s.notes = slStr(e.target.value, PD_LIMITS.notes); }, 'notes', {keepPanels: true});
  pdWireCanvas(); pdWireSlides();
  if (!pdClose.keys) { pdClose.keys = true; document.addEventListener('keydown', pdKey, true); window.addEventListener('resize', () => pdOpen() && pdFit(true)); }
  PD.view = createDeckView($('#pdCv'), {mediaURL: opMediaURL, preview: true, manual: true, logoId: pdLogoId(), onFit: pdOverMarks});
  pdRenderAll(); requestAnimationFrame(() => pdFit());
}
function pdInsertButtons(){
  const b = (t, ic, n, extra = '') => `<button class="sm" data-pdadd="${t}" ${extra} title="Add: ${n}">${ic}</button>`;
  return b('rich', 'T', 'text') + b('scripture', '✝', 'Scripture text') + b('scriptureRef', '§', 'Scripture reference') + b('image', '🖼', 'picture') + b('video', '🎞', 'video')
    + b('shape', '▭', 'rectangle', 'data-shape="rect"') + '<button class="sm" id="pdShapes" title="Shapes, decorations and My elements">◇ Shapes</button>'
    + b('table', '▤', 'table') + b('chart', '📊', 'chart') + b('qr', '▦', 'QR code') + b('logo', '⛪', 'church logo') + b('countdown', '⏳', 'countdown') + b('clock', '🕒', 'clock');
}
// a light undo history: snapshots of references (slides and masters are never changed in place)
function pdHistory(max = 100, mergeMs = 900){
  const h = {past: [], future: [], cur: null, key: '', t: 0};
  return {
    reset(s){ h.past = []; h.future = []; h.cur = s; h.key = ''; h.t = 0; },
    push(s, key = '', now = Date.now()){ const merge = key && key === h.key && now - h.t < mergeMs && h.past.length;
      if (!merge && h.cur) h.past.push(h.cur); while (h.past.length > max) h.past.shift(); h.cur = s; h.future = []; h.key = key; h.t = now; },
    undo(){ if (!h.past.length) return null; h.future.push(h.cur); h.cur = h.past.pop(); h.key = ''; return h.cur; },
    redo(){ if (!h.future.length) return null; h.past.push(h.cur); h.cur = h.future.pop(); h.key = ''; return h.cur; },
    get canUndo(){ return h.past.length > 0; }, get canRedo(){ return h.future.length > 0; },
  };
}
/* --- changes. Each goes through one of these: the page or the deck is copied, changed, checked, kept, and saved. --- */
function pdCommit(key, o = {}){
  PD.hist.push(pdSnap(), key); PD.draft = true; pdQueueSave();
  if (o.keepPanels) { pdRenderCanvas(); pdThumb(PD.cur); pdStateLine(); return; }
  pdRenderAll();
}
// change the current page (a copy of it): fn(page)
function pdChangePage(fn, key = '', o = {}){
  const list = pdPageList(), i = list.findIndex(x => x.id === pdPage()?.id); if (i < 0) return;
  const p = structuredClone(list[i]); if (fn(p) === false) return;
  const ids = new Set(), clean = PD.mode === 'masters' ? pdCleanMaster(p, PD.deck.canvas, ids) : pdCleanSlide(p, PD.deck.canvas, ids, new Set(PD.deck.masters.map(m => m.id)));
  if (!clean) return;
  const next = [...list]; next[i] = clean;
  if (PD.mode === 'masters') PD.deck = {...PD.deck, masters: next}; else PD.deck = {...PD.deck, slides: next};
  PD.sel = PD.sel.filter(id => pdEl(id)); pdCommit(key, o);
}
// change the deck: fn(copy) may replace slides, masters, defaults, title; it is checked whole
function pdChangeDeck(fn, key = ''){
  const d = {...PD.deck, slides: [...PD.deck.slides], masters: [...PD.deck.masters], defaults: structuredClone(PD.deck.defaults)};
  if (fn(d) === false) return;
  const c = pdClean({...d, format: PD_FORMAT, schema: PD_SCHEMA}); if (!c) return toast('That change could not be made');
  // keep the objects of slides that are the same (their thumbnails and undo steps stay as they are)
  const old = new Map(PD.deck.slides.map(s => [s.id, s])); c.slides = c.slides.map(s => { const o = old.get(s.id); return o && JSON.stringify(o) === JSON.stringify(s) ? o : s; });
  const oldM = new Map(PD.deck.masters.map(s => [s.id, s])); c.masters = c.masters.map(s => { const o = oldM.get(s.id); return o && JSON.stringify(o) === JSON.stringify(s) ? o : s; });
  c.id = PD.id; c.rev = PD.deck.rev; PD.deck = c;
  if (!pdPageList().some(x => x.id === PD.cur)) PD.cur = pdPageList()[0]?.id || '';
  PD.slideSel = (PD.slideSel || []).filter(id => pdPageList().some(x => x.id === id)); if (!PD.slideSel.length) PD.slideSel = [PD.cur];
  PD.sel = PD.sel.filter(id => pdEl(id)); pdCommit(key);
}
// set an element's field. A placeholder on a slide keeps its geometry and box changes as its own (ov); its words are its own.
function pdSetEl(ids, fn, key = '', o = {}){
  pdChangePage(p => { let n = 0;
    for (const id of ids) {
      let e = p.elements.find(x => x.id === id);
      if (!e) continue;
      if (PD.mode === 'slides' && e.ph) {   // write through to the slide's part of the placeholder
        const r = pdEl(id); if (!r) continue; const before = structuredClone(r); fn(r);
        e.ov = e.ov || {}; for (const k of PD_GEOM) if (r[k] !== before[k]) e.ov[k] = r[k];
        if (r.box && JSON.stringify(r.box) !== JSON.stringify(before.box)) { e.ov.box = e.ov.box || {}; for (const k of Object.keys(r.box)) if (r.box[k] !== before.box[k]) e.ov.box[k] = r.box[k]; }
        for (const k of PD_CONTENT[e.type] || []) e[k] = r[k];
        if (JSON.stringify(r.anim) !== JSON.stringify(before.anim)) e.anim = r.anim || {};
      } else fn(e);
      n++; }
    return n ? undefined : false; }, key, o);
}
/* --- adding and removing --- */
function pdAddElement(type, variant = ''){
  if (!PD || !pdPage()) return;
  const T = PD_TYPES[type]; if (!T) return;
  if (pdPage().elements.length >= PD_LIMITS.elements) return toast(`A slide can have up to ${PD_LIMITS.elements} elements`);
  const C = PD.deck.canvas, w = Math.min(T.w, C.w - 80), h = Math.min(T.h, C.h - 80), ids = pdAllIds(PD.deck), id = slNewId('e', ids);
  const f = PD.deck.defaults.fonts || {}, colors = PD.deck.defaults.colors || [];
  const e = {id, type, x: Math.round((C.w - w) / 2), y: Math.round((C.h - h) / 2), w, h};
  if (type === 'rich') Object.assign(e, {doc: pdDocFromText('Text'), box: {font: f.body || '', size: 72, color: '#ffffff'}});
  if (type === 'scripture') Object.assign(e, {doc: pdDocFromText('For God so loved the world, that he gave his only begotten Son'), ref: 'John 3:16', tr: 'KJV', box: {font: f.body || '', size: 64, color: '#ffffff', align: 'center'}});
  if (type === 'scriptureRef') Object.assign(e, {doc: pdDocFromText('John 3:16'), box: {font: f.head || '', size: 56, color: colors[2] || '#ffd166', bold: true}});
  if (type === 'shape') Object.assign(e, {shape: variant || 'rect', fill: variant === 'line' || variant === 'arrow' ? '' : colors[2] || '#d9a441', stroke: variant === 'line' || variant === 'arrow' ? '#ffffff' : '', strokeWidth: variant === 'line' || variant === 'arrow' ? 8 : 0},
    variant === 'line' || variant === 'arrow' ? {h: 40} : {});
  if (type === 'table') Object.assign(e, {cells: [['Heading', 'Heading', 'Heading'], ['', '', ''], ['', '', '']], headColor: colors[2] || '#ffd166', box: {font: f.body || '', size: 44, color: '#ffffff', align: 'left'}});
  if (type === 'chart') Object.assign(e, {kind: 'column', title: 'Title', data: {labels: ['One', 'Two', 'Three'], series: [{name: '', values: [30, 45, 60]}]}, box: {font: f.body || '', size: 40, color: '#ffffff'}});
  if (type === 'decor') Object.assign(e, {preset: variant || 'star', fill: colors[2] || '#d9a441'});
  if (type === 'qr') Object.assign(e, {text: (db.settings.brand && db.settings.brand.website) || 'https://', w: Math.min(w, h), h: Math.min(w, h)});
  if (type === 'countdown') Object.assign(e, {box: {font: f.head || '', size: 120, color: '#ffffff', bold: true}});
  if (type === 'clock') Object.assign(e, {box: {font: f.body || '', size: 90, color: '#ffffff'}});
  pdChangePage(p => { p.elements.push(e); }, 'add');
  PD.sel = [id]; pdPanels(); pdDrawOverlay();
  if (type === 'image' || type === 'video') pdPickMedia(type, id);
  if (type === 'table') pdTableUI(id); if (type === 'chart') pdChartUI(id);
}
function pdDeleteSel(){
  const ids = PD.sel.filter(id => { const e = pdEl(id); return e && !e.master && !e.locked; }); if (!ids.length) return;
  // a slide's placeholder is emptied and hidden (it comes back from its master with "Reset to master")
  pdChangePage(p => { p.elements = p.elements.filter(e => !ids.includes(e.id) || (PD.mode === 'slides' && e.ph && (e.ov = {...(e.ov || {}), hidden: true}))); }, 'delete');
  PD.sel = []; pdPanels(); pdDrawOverlay();
}
function pdCopySel(){ const els = pdSelEls().filter(e => !e.master); if (!els.length) return false;
  PD.clip = {kind: 'els', els: els.map(e => { const c = structuredClone(e); delete c.ph; delete c.ov; delete c.master; return c; })}; toast(`${els.length} element${els.length === 1 ? '' : 's'} copied`); return true; }
function pdPaste(offset = 30){
  if (!PD.clip) return;
  if (PD.clip.kind === 'slides') return pdPasteSlides();
  const ids = pdAllIds(PD.deck), add = PD.clip.els.map(e => ({...structuredClone(e), id: slNewId('e', ids), x: e.x + offset, y: e.y + offset, locked: false}));
  for (const e of add) ids.add(e.id);
  if (pdPage().elements.length + add.length > PD_LIMITS.elements) return toast(`A slide can have up to ${PD_LIMITS.elements} elements`);
  pdChangePage(p => { p.elements.push(...add); }, 'paste'); PD.sel = add.map(e => e.id); pdPanels(); pdDrawOverlay();
}
function pdDuplicateSel(){ if (pdCopySel()) pdPaste(30); }
function pdZ(op){ const ids = PD.sel; if (!ids.length) return; pdChangePage(p => { p.elements = slZorder(p.elements, ids, op); }, 'z'); }
function pdGroup(on){ const ids = PD.sel; if (ids.length < (on ? 2 : 1)) return;
  pdChangePage(p => { p.elements = on ? slGroup(p.elements, ids, slNewId('g', pdAllIds(PD.deck))) : slUngroup(p.elements, ids); }, 'group'); }
function pdAlign(how){ const els = pdSelEls().filter(e => !e.locked && !e.master); if (!els.length) return;
  const C = PD.deck.canvas, slide = PD.alignTo === 'slide' && els.length > 1, sp = how === 'h' || how === 'v';
  if (sp && !slide && els.length < 3) return toast('Select three or more, or line them up with the slide');
  const moved = sp ? (slide ? pdSpread(els, how === 'h' ? 'x' : 'y', C) : slDistribute(els, how === 'h' ? 'x' : 'y')) : slide ? els.flatMap(e => slAlign([e], how, C)) : slAlign(els, how, C);
  const by = new Map(moved.map(m => [m.id, m]));
  pdSetEl(els.map(e => e.id), e => { const m = by.get(e.id); if (m) { e.x = Math.round(m.x); e.y = Math.round(m.y); } }, 'align'); }
// 1.44: equal gaps between them and the slide's edges
function pdSpread(rs, axis, canvas){ const S = axis === 'x' ? 'w' : 'h', order = [...rs].sort((a, b) => a[axis] - b[axis]), gap = (canvas[S] - rs.reduce((s, r) => s + r[S], 0)) / (rs.length + 1), at = new Map(); let p = gap; for (const r of order) { at.set(r.id, Math.round(p)); p += r[S] + gap; } return rs.map(r => ({...r, [axis]: at.get(r.id)})); }
async function pdPickMedia(type, id){ const m = await pdMediaPicker(type === 'video' ? 'video' : 'image'); if (m) pdSetEl([id], e => { e.mediaId = m.id; }, 'media'); }
// Choose a picture or video from Media, or add one from a file. Resolves with the media entry, or null.
function pdMediaPicker(kind, title){
  return new Promise(res => {
    const list = db.media.filter(m => kind === 'any' ? m.type === 'image' || m.type === 'video' : m.type === kind);
    let done = false; const fin = v => { if (done) return; done = true; res(v); };
    const m = modal(title || (kind === 'video' ? 'Choose a video' : kind === 'any' ? 'Choose a picture or video' : 'Choose a picture'), `<div class="row" style="gap:6px;margin-bottom:8px"><button class="sm" id="pdMFile">⇪ From a file…</button>
        <input type="file" id="pdMIn" accept="${kind === 'video' ? 'video/*' : kind === 'any' ? 'image/*,video/*' : 'image/*'}" hidden><input id="pdMQ" type="search" placeholder="Search…" class="grow"></div>
      <div class="pdMGrid" id="pdMGrid"></div>`);
    const draw = () => { const q = ($('#pdMQ', m).value || '').toLowerCase(), g = $('#pdMGrid', m);
      g.innerHTML = list.filter(x => !q || (x.name || '').toLowerCase().includes(q)).map(x => `<button class="pdMItem" data-m="${esc(x.id)}" title="${esc(x.name || '')}"><span class="pdMTh" data-th="${esc(x.id)}" data-v="${x.type === 'video' ? 1 : ''}">${x.type === 'video' ? '🎞' : ''}</span><span class="pdMNm">${esc(x.name || x.id)}</span></button>`).join('')
        || '<p class="muted">Nothing in Media yet: add one from a file.</p>';
      g.querySelectorAll('[data-th]').forEach(async t => { if (t.dataset.v) return; const u = await opMediaURL(t.dataset.th); if (u) t.style.backgroundImage = `url("${u}")`; });
      g.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { $('#modal').classList.remove('open'); fin(db.media.find(x => x.id === b.dataset.m) || null); }); };
    $('#pdMQ', m).oninput = draw; $('#pdMFile', m).onclick = () => $('#pdMIn', m).click();
    $('#pdMIn', m).onchange = async e => { const f = e.target.files[0]; if (!f) return; const id = uid(), type = f.type.startsWith('video') ? 'video' : 'image';
      try { await idb.put(id, f); const x = {id, name: f.name, type, added: Date.now()}; db.media.push(x); save(); $('#modal').classList.remove('open'); fin(x); } catch (err) { toast('Not added: ' + (err && err.message || err)); } };
    m.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => fin(null)));
    draw();
  });
}
/* --- slides --- */
function pdGoSlide(id){ if (!PD) return; pdRichStop(); PD.cur = id; PD.sel = []; if (!(PD.slideSel || []).includes(id)) PD.slideSel = [id]; pdRenderAll(); pdScrollThumb(id); }
function pdAddSlide(masterId){
  if (PD.mode === 'masters') return pdAddMaster();
  if (PD.deck.slides.length >= PD_LIMITS.slides) return toast(`A presentation can have up to ${PD_LIMITS.slides} slides`);
  const cur = pdPage(), s = pdSlideFromMaster(PD.deck, masterId || (cur && cur.masterId) || '', pdAllIds(PD.deck));
  if (cur && cur.section) s.section = cur.section;
  pdChangeDeck(d => { const i = d.slides.findIndex(x => x.id === PD.cur); d.slides.splice(i + 1, 0, s); }, 'add-slide');
  pdGoSlide(s.id);
}
function pdDupSlidesUI(ids = PD.slideSel){
  if (PD.mode === 'masters') return;
  if (PD.deck.slides.length + ids.length > PD_LIMITS.slides) return toast(`A presentation can have up to ${PD_LIMITS.slides} slides`);
  let made = []; pdChangeDeck(d => { made = pdDuplicateSlides(d, ids); }, 'dup-slides');
  if (made.length) { PD.slideSel = made; pdGoSlide(made[0]); }
}
async function pdDeleteSlidesUI(ids = PD.slideSel){
  if (PD.mode === 'masters') return pdDeleteMaster();
  if (!ids.length) return;
  const live1 = typeof live !== 'undefined' && live.slides && live.slides.some(s => ids.includes(s.id)) && findItem(live.itemId)?.presId === PD.id;
  if ((ids.length > 1 || live1) && !confirm(`Delete ${ids.length} slide${ids.length === 1 ? '' : 's'}?${live1 ? '\n\nOne of them is live now: it stays on the screens until you move on (after you publish).' : ''}\n\nCtrl+Z undoes this.`)) return;
  const at = PD.deck.slides.findIndex(s => ids.includes(s.id));
  pdChangeDeck(d => { pdDeleteSlides(d, ids); }, 'del-slides');
  const next = PD.deck.slides[Math.min(at, PD.deck.slides.length - 1)]; PD.slideSel = [next.id]; pdGoSlide(next.id);
}
function pdMoveSlidesTo(ids, toIndex){ pdChangeDeck(d => { pdMoveSlides(d, ids, toIndex); }, 'move-slides'); }
function pdCopySlides(){ if (PD.mode !== 'slides') return; const set = new Set(PD.slideSel); PD.clip = {kind: 'slides', slides: PD.deck.slides.filter(s => set.has(s.id)).map(s => structuredClone(s))};
  toast(`${PD.clip.slides.length} slide${PD.clip.slides.length === 1 ? '' : 's'} copied`); }
function pdPasteSlides(){
  if (PD.mode !== 'slides' || !PD.clip || PD.clip.kind !== 'slides') return;
  if (PD.deck.slides.length + PD.clip.slides.length > PD_LIMITS.slides) return toast(`A presentation can have up to ${PD_LIMITS.slides} slides`);
  const ids = pdAllIds(PD.deck), masters = new Set(PD.deck.masters.map(m => m.id)), made = PD.clip.slides.map(s => { const c = structuredClone(s); c.id = slNewId('s', ids); ids.add(c.id);
    for (const e of c.elements) { e.id = slNewId('e', ids); ids.add(e.id); } if (!masters.has(c.masterId)) c.masterId = PD.deck.masters[0]?.id || ''; return c; });
  pdChangeDeck(d => { const i = d.slides.findIndex(x => x.id === PD.cur); d.slides.splice(i + 1, 0, ...made); }, 'paste-slides');
  PD.slideSel = made.map(s => s.id); pdGoSlide(made[0].id);
}
/* --- masters --- */
function pdSetMode(mode){ pdRichStop(); PD.mode = mode; PD.cur = pdPageList()[0]?.id || ''; PD.sel = []; PD.slideSel = [PD.cur];
  $('#pdMasters').classList.toggle('on', mode === 'masters'); $('#pdMasters').textContent = mode === 'masters' ? '← Slides' : 'Masters'; pdRenderAll(); pdFit(); }
function pdAddMaster(){
  if (PD.deck.masters.length >= PD_LIMITS.masters) return toast(`A presentation can have up to ${PD_LIMITS.masters} masters`);
  const base = pdPage() || PD.deck.masters[0], ids = pdAllIds(PD.deck), m = structuredClone(base); m.id = slNewId('m', ids); ids.add(m.id); m.name = (base.name || 'Master') + ' (copy)';
  for (const e of m.elements) { e.id = slNewId('e', ids); ids.add(e.id); }
  pdChangeDeck(d => { d.masters.push(m); }, 'add-master'); PD.cur = m.id; pdRenderAll();
}
function pdDeleteMaster(){
  if (PD.deck.masters.length < 2) return toast('A presentation needs at least one master');
  const m = pdPage(), used = PD.deck.slides.filter(s => s.masterId === m.id).length, to = PD.deck.masters.find(x => x.id !== m.id);
  if (!confirm(`Delete the master “${m.name}”?${used ? `\n\n${used} slide${used === 1 ? ' uses' : 's use'} it: ${used === 1 ? 'it moves' : 'they move'} to “${to.name}”.` : ''}`)) return;
  pdChangeDeck(d => { d.masters = d.masters.filter(x => x.id !== m.id); d.slides = d.slides.map(s => s.masterId === m.id ? {...s, masterId: to.id} : s); }, 'del-master');
}
/* --- undo, saving, publishing --- */
function pdUndo(dir){
  pdRichStop(); const s = dir < 0 ? PD.hist.undo() : PD.hist.redo(); if (!s) return;
  PD.deck = {...PD.deck, slides: s.slides, masters: s.masters, defaults: s.defaults, title: s.title, canvas: s.canvas}; PD.mode = s.mode; PD.cur = s.cur;
  if (!pdPageList().some(x => x.id === PD.cur)) PD.cur = pdPageList()[0].id;
  PD.sel = PD.sel.filter(id => pdEl(id)); PD.slideSel = [PD.cur]; PD.draft = true; pdQueueSave(); pdRenderAll();
}
// PD.deck is never changed in place: each change makes a new object. So the object itself is the revision being saved
// (S.stored) or published (S.publishing), and "changed since" is a comparison (1.39.2). S is the designer's session:
// PD may be another presentation by the time a write has finished.
function pdQueueSave(ms = 700){ const S = PD; clearTimeout(S.saveT); S.saveT = setTimeout(() => pdSaveNow(S), ms); pdStateLine(); }
// The draft written now. Resolves true (stored, or nothing to store) or false (it could not be; it is tried again).
async function pdSaveNow(S = PD){
  if (!S || S.closed) return true; clearTimeout(S.saveT); S.saveT = null;
  const deck = S.deck; if (!S.draft || S.stored === deck) { if (PD === S) pdStateLine(); return true; }
  if (S.publishing === deck) return S.publishP;   // being published just now: a draft of it would only come back after
  S.saving = pdSaveDraft(S.id, deck).then(() => { S.stored = deck; S.savedAt = Date.now(); S.saveErr = ''; return true; }, e => { const why = String(e && e.message || e);
    if (!S.saveErr) toast('The draft could not be saved: ' + why); S.saveErr = why; host?.log?.('error', 'presentation draft not saved: ' + why);
    if (PD === S && !S.closed && !S.saveT) S.saveT = setTimeout(() => pdSaveNow(S), 5000); return false; });
  const ok = await S.saving; if (PD === S) pdStateLine(); return ok;
}
// Everything changed in the designer is stored: true, or false if it could not be.
async function pdFlushDraft(S = PD){
  if (!S || S.closed) return true;
  for (let i = 0; i < 5; i++) { if (S.publishP) await S.publishP; if (S.saving) await S.saving; if (!S.draft || S.stored === S.deck) return true; if (!await pdSaveNow(S)) return false; }
  return !S.draft || S.stored === S.deck;
}
function pdStateLine(){
  const s = $('#pdState'); if (!s || !PD) return;
  const t = PD.publishing ? 'Publishing…' : PD.saveErr ? `⚠ Your changes are NOT saved: ${PD.saveErr}` : PD.saveT ? 'Saving…' : PD.draft ? `Draft${PD.savedAt ? ' saved ' + new Date(PD.savedAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) : ''}: not on the screens until you publish` : `Published (version ${PD.pubRev})`;
  const onAir = typeof live !== 'undefined' && live.itemId && (it => it && it.type === 'presentation' && it.presId === PD.id)(findItem(live.itemId));
  s.textContent = s.title = t + (onAir ? ' · ● on the screens now' : ''); s.classList.toggle('draft', !!PD.draft); s.classList.toggle('onair', !!onAir);
  $('#pdUndo').disabled = !PD.hist.canUndo; $('#pdRedo').disabled = !PD.hist.canRedo; $('#pdDiscard').disabled = $('#pdPublish').disabled = !PD.draft || !!PD.publishing;
}
// Publish the deck as it is at this moment. Asked again while that runs: nothing more is done. What is changed
// meanwhile stays a draft. If it fails, the draft is kept (and stored) and the screens are as they were.
async function pdDoPublish(){
  const S = PD; if (!S || S.closed) return false; if (S.publishP) return S.publishP; pdRichStop(); if (!S.draft) return false;
  const deck = S.deck, probs = pdCheck(deck);
  if (probs.errors.length && !confirm(`Before publishing:\n\n• ${probs.errors.join('\n• ')}\n\nPublish anyway?`)) return false;
  clearTimeout(S.saveT); S.saveT = null; S.publishing = deck;
  S.publishP = pdPublish(S.id, deck).then(d => { const more = S.deck !== deck;
    S.pubRev = d.rev; S.draft = more; S.saveErr = ''; S.deck = {...S.deck, rev: d.rev}; if (!more) S.stored = S.deck;
    toast(`Published: version ${d.rev}${typeof live !== 'undefined' && findItem(live.itemId)?.presId === S.id ? ' (on the screens now)' : ''}${more ? '. What you changed since is a draft' : ''}`); return true; },
  e => { toast('Not published: ' + (e && e.message || e) + '. Your draft is kept.'); host?.log?.('error', 'presentation not published: ' + (e && e.message || e)); return false; })
    .finally(() => { S.publishing = null; S.publishP = null; });
  pdStateLine(); const ok = await S.publishP;
  if (PD === S && !S.closed) { if (S.draft && S.stored !== S.deck) pdQueueSave(); pdStateLine(); }
  if (ok) { if (typeof renderPresGrid === 'function') renderPresGrid(); if (typeof renderService === 'function') renderService(); if (typeof renderSlides === 'function') renderSlides(); }
  return ok;
}
async function pdDiscard(){
  const S = PD; if (!S || !S.draft || S.closed) return; if (S.publishP) return toast('Wait for the publishing to finish');
  if (!confirm('Throw away the changes that are not published? The screens keep showing the published version.')) return;
  // from here nothing more of this session is saved; a save already asked for is written before the draft goes
  clearTimeout(S.saveT); S.saveT = null; S.closed = true;
  try { await pdDiscardDraft(S.id); } catch (e) { S.closed = false; if (PD === S) pdQueueSave(); return toast('The draft could not be thrown away: ' + (e && e.message || e)); }
  if (PD === S) { await openPresDesigner(S.id); if (PD === S) S.closed = false; else toast('Draft discarded'); }   // (still S: it could not be opened again)
}
async function pdClose(){
  const S = PD; if (!S || S.closing) return; pdRichStop(); S.closing = true;
  try {
    if (!await pdFlushDraft(S) && !confirm(`Your latest changes could not be saved (${S.saveErr}).\n\nClose the designer anyway and lose them?`)) return;
    if (PD !== S) return; S.closed = true; clearTimeout(S.saveT); S.saveT = null;
  } finally { S.closing = false; }
  if (S.view) { S.view.destroy(); S.view = null; } pdThumbsDrop();
  $('#pdes')?.classList.remove('open'); $('#pdes').innerHTML = '';
  if (typeof renderPresGrid === 'function') renderPresGrid();
}
// What could go wrong on Sunday: missing pictures and videos, empty slides, fonts that aren't on this computer.
function pdCheck(deck){
  const errors = [], warns = [], have = new Set([...(db.media || []).map(m => m.id), ...db.presentations.flatMap(p => (p.pptx ? p.pptx.slides : []).map(x => x.mediaId))]);   // PowerPoint slide pictures too
  const miss = pdMediaIds(deck).filter(id => !have.has(id)); if (miss.length) errors.push(`${miss.length} picture${miss.length === 1 ? ' or video is' : 's or videos are'} missing from the media library`);
  const empty = deck.slides.filter(s => !s.hidden && !pdResolve(deck, s).elements.some(e => e.type !== 'rich' || pdDocText(e.doc).trim())).length;
  if (empty) warns.push(`${empty} slide${empty === 1 ? ' has' : 's have'} nothing on it but the background`);
  if (!deck.slides.some(s => !s.hidden)) errors.push('every slide is hidden: nothing would show');
  if (typeof document !== 'undefined' && document.fonts && document.fonts.check) { const bad = pdFonts(deck).filter(f => { try { return !document.fonts.check(`16px ${f}`); } catch { return false; } });
    if (bad.length) warns.push(`font${bad.length === 1 ? '' : 's'} not on this computer: ${bad.slice(0, 3).join(', ')}`); }
  return {errors, warns};
}
function pdHelp(){
  modal('Presentation Designer: keys and tips', `<table class="ldKeys">${PD_KEYS.map(([k, d]) => `<tr><td><span class="kbd">${esc(k)}</span></td><td>${esc(d)}</td></tr>`).join('')}</table>
    <p class="muted">Your changes are a draft, saved as you go. The screens show the published version until you press <b>✓ Publish</b>. Speaker notes are shown only on the Foldback and confidence screens.</p>`);
}
function pdMoreMenu(){
  const m = modal('Presentation', `<div class="ldBtnGrid" style="grid-template-columns:1fr">
      <button data-a="versions">🕘 Earlier versions…</button><button data-a="check">✔ Check before Sunday…</button>
      <button data-a="size">⤢ Slide size…</button><button data-a="timing">⏱ Timing and transitions for every slide…</button>
      <button data-a="export">⇪ Export (file, PDF, pictures)…</button></div>`);
  m.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { $('#modal').classList.remove('open'); ({versions: pdVersionsUI, check: pdCheckUI, size: pdSizeUI, timing: pdDeckTimingUI, export: () => pdExportUI(PD.id, PD.cur)})[b.dataset.a](); });
}
async function pdVersionsUI(){
  const vs = await pdVersions(PD.id);
  const m = modal('Earlier versions', `<p class="muted">The last ${PD_LIMITS.versions} published versions. Opening one makes it your draft: the screens change only when you publish it.</p>
    ${vs.map(v => `<div class="row" style="gap:8px;margin:4px 0"><span class="grow">Version ${v.rev}${v.rev === PD.pubRev ? ' <b>(on the screens)</b>' : ''} · ${v.slides} slide${v.slides === 1 ? '' : 's'} · ${esc(new Date(v.modified).toLocaleString())}</span>${v.rev === PD.pubRev ? '' : `<button class="sm" data-rev="${v.rev}">Open as draft</button>`}</div>`).join('') || '<p>No versions yet.</p>'}`);
  m.querySelectorAll('[data-rev]').forEach(b => b.onclick = async () => { const S = PD, rev = +b.dataset.rev;
    if (S.draft && !confirm(`Version ${rev} replaces your unpublished changes. Go on?`)) return; $('#modal').classList.remove('open');
    if (S.publishP) await S.publishP; clearTimeout(S.saveT); S.saveT = null; S.closed = true;
    try { await pdRestoreVersion(S.id, rev); } catch (e) { S.closed = false; if (PD === S && S.draft) pdQueueSave(); return toast('Not opened: ' + (e && e.message || e)); }
    await openPresDesigner(S.id); if (PD === S) S.closed = false; else toast(`Version ${rev} is now your draft`); });
}
async function pdCheckUI(){ const r = pdCheck(PD.deck), S = PD, over = await pdOverflowSlides(PD.deck); if (PD !== S) return;
  if (over.length) r.warns.push(`the words don't fit on slide${over.length === 1 ? '' : 's'} ${over.slice(0, 12).join(', ')}${over.length > 12 ? ` and ${over.length - 12} more` : ''}: make the box larger, the words fewer, or their smallest size smaller`);
  modal('Check before Sunday', r.errors.length || r.warns.length ? `<ul>${r.errors.map(x => `<li><b>${esc(x)}</b></li>`).join('')}${r.warns.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>✓ Everything this presentation needs is here.</p>'); }
function pdSizeUI(){
  const m = modal('Slide size', `<p class="muted">Changing the size keeps every element where it is in pixels; check each slide after.</p><select id="pdSz">${LD_CANVAS_PRESETS.map(([v, n]) => `<option value="${v}" ${v === PD.deck.canvas.w + 'x' + PD.deck.canvas.h ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`, () => {
    const [w, h] = $('#pdSz').value.split('x').map(Number); pdChangeDeck(d => { d.canvas = {w, h}; }, 'size'); pdFit(); }, 'Change');
  void m;
}
function pdDeckTimingUI(){
  const D = PD.deck.defaults, t = D.transition || {mode: 'fade', ms: 600};
  const m = modal('Timing and transitions', `<label>Transition between slides<select id="pdTrM">${PD_TRANSITIONS.filter(x => x[0]).map(([v, n]) => `<option value="${v}" ${v === t.mode ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label>Length (milliseconds)<input id="pdTrMs" type="number" min="0" max="${PD_LIMITS.ms}" step="100" value="${t.ms}"></label>
    <label>Advance each slide after (seconds, 0 = by hand)<input id="pdAuto" type="number" min="0" max="${PD_LIMITS.auto}" value="${+D.auto || 0}"></label>
    <label>After the last slide<select id="pdEnd"><option value="stop">Stay on the last slide</option><option value="loop">Start again (loop)</option><option value="first">Go back to the first slide and stop</option></select></label>
    <label class="chk"><input type="checkbox" id="pdAnOn" ${D.noAnim ? '' : 'checked'}> Play the elements' animations</label>
    <p class="muted">A slide's own timing and transition (in its properties) win over these.</p>`, () => {
    pdChangeDeck(d => { d.defaults = {...d.defaults, transition: {mode: $('#pdTrM').value, ms: +$('#pdTrMs').value || 0}, auto: +$('#pdAuto').value || 0, end: $('#pdEnd').value, noAnim: !$('#pdAnOn').checked}; }, 'timing'); }, 'Apply');
  $('#pdEnd', m).value = D.end || 'stop';
}
// what a double click or Enter opens: the words, the cells, the numbers, or the picture
function pdEditSel(id){ const e = pdEl(id); if (!e || e.master) return; if (PD_TYPES[e.type].text && e.type !== 'countdown' && e.type !== 'clock') return pdRichStart(id); if (e.type === 'image' || e.type === 'video') return pdPickMedia(e.type, id); if (e.type === 'table') return pdTableUI(id); if (e.type === 'chart' && e.kind !== 'goal') return pdChartUI(id); }
/* --- keyboard --- */
function pdKey(ev){
  if (!pdOpen() || $('#modal')?.classList.contains('open')) return;
  const tg = ev.target, field = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
  const k = ev.key, ctrl = ev.ctrlKey || ev.metaKey, inSlides = !!(tg && tg.closest && tg.closest('#pdSlides'));
  if (k === 'Escape') { if (pdRichStop()) { ev.preventDefault(); return; } if (field) { tg.blur(); return; } PD.sel = []; pdPanels(); pdDrawOverlay(); ev.preventDefault(); return; }
  if (field) return;
  const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
  if (ctrl && (k === 'z' || k === 'Z')) { stop(); return pdUndo(ev.shiftKey ? 1 : -1); }
  if (ctrl && (k === 'y' || k === 'Y')) { stop(); return pdUndo(1); }
  if (k === 'F5') { stop(); return pdPreview(PD.cur); }
  if (ctrl && (k === 's' || k === 'S')) { stop(); pdSaveNow().then(ok => ok && toast(PD && PD.draft ? 'Draft saved: publish it to put it on the screens' : 'Everything is saved')); return; }
  if (ctrl && k === 'Enter') { stop(); return pdPlayAnim(); }
  if (k === 'Home' || k === 'End') { stop(); const l = pdPageList(); return pdGoSlide(l[k === 'Home' ? 0 : l.length - 1].id); }
  if (k === 'PageDown' || k === 'PageUp') { stop(); const l = pdPageList(), i = l.findIndex(x => x.id === PD.cur), n = l[i + (k === 'PageDown' ? 1 : -1)]; if (n) pdGoSlide(n.id); return; }
  if (ctrl && (k === 'm' || k === 'M')) { stop(); return pdAddSlide(); }
  if (inSlides) {
    if (ctrl && (k === 'c' || k === 'C')) { stop(); return pdCopySlides(); }
    if (ctrl && (k === 'v' || k === 'V')) { stop(); return pdPasteSlides(); }
    if (ctrl && (k === 'd' || k === 'D')) { stop(); return pdDupSlidesUI(); }
    if (k === 'Delete' || k === 'Backspace') { stop(); return pdDeleteSlidesUI(); }
    if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); const l = pdPageList(), i = l.findIndex(x => x.id === PD.cur), n = l[i + (k === 'ArrowDown' ? 1 : -1)]; if (n) pdGoSlide(n.id); return; }
    return;
  }
  const K = k.toLowerCase();
  if (ctrl && ev.shiftKey && K === 'c') { stop(); return pdCopyLook(); }
  if (ctrl && ev.shiftKey && K === 'v') { stop(); return pdPasteLook(); }
  if (ctrl && K === 'x') { stop(); if (pdCopySel()) pdDeleteSel(); return; }
  if (ctrl && !ev.shiftKey && (K === 'b' || K === 'i')) { stop(); const f = K === 'b' ? 'bold' : 'italic'; return pdTextKey((b, a) => { b[f] = !a[f]; }); }
  if (ctrl && ev.shiftKey && ['l', 'e', 'r'].includes(K)) { stop(); return pdTextKey(b => { b.align = {l: 'left', e: 'center', r: 'right'}[K]; }); }
  if (ctrl && ev.shiftKey && (ev.code === 'Period' || ev.code === 'Comma')) { stop(); const up = ev.code === 'Period'; return pdTextKey(b => { b.size = Math.max(8, Math.min(600, up ? Math.max(b.size + 1, Math.round(b.size * 1.1)) : Math.min(b.size - 1, Math.round(b.size / 1.1)))); }); }
  if (ctrl && (ev.code === 'BracketRight' || ev.code === 'BracketLeft')) { stop(); const f = ev.code === 'BracketRight'; return pdZ(ev.shiftKey ? (f ? 'front' : 'back') : f ? 'forward' : 'backward'); }
  if (k === 'Tab' && tg && (tg.id === 'pdStage' || tg === document.body)) { stop(); return pdNextEl(ev.shiftKey ? -1 : 1); }
  if ((k === 'Enter' || k === 'F2') && PD.sel.length === 1 && (k === 'F2' || (tg && (tg.id === 'pdStage' || tg === document.body)))) { stop(); return pdEditSel(PD.sel[0]); }
  if (ctrl && (k === 'c' || k === 'C')) { stop(); return pdCopySel(); }
  if (ctrl && (k === 'v' || k === 'V')) { stop(); return pdPaste(); }
  if (ctrl && (k === 'd' || k === 'D')) { stop(); return pdDuplicateSel(); }
  if (ctrl && (k === 'a' || k === 'A')) { stop(); PD.sel = (pdResolved()?.elements || []).filter(e => !e.master && !e.locked).map(e => e.id); pdPanels(); return pdDrawOverlay(); }
  if (ctrl && (k === 'g' || k === 'G')) { stop(); return pdGroup(!ev.shiftKey); }
  if (k === 'Delete' || k === 'Backspace') { stop(); return pdDeleteSel(); }
  if (k.startsWith('Arrow') && PD.sel.length) { stop(); const st = ev.shiftKey ? Math.max(1, PD.grid) : 1, dx = k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, dy = k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0;
    return pdSetEl(PD.sel.filter(id => !pdEl(id)?.locked && !pdEl(id)?.master), e => { e.x += dx; e.y += dy; }, 'nudge'); }
}
/* --- drawing --- */
function pdRenderAll(){ if (!pdOpen()) return; pdRenderCanvas(); pdSlidesPanel(); pdPanels(); pdStateLine();
  const n = $('#pdNotesTx'), p = pdPage(); if (n) { n.disabled = PD.mode === 'masters'; if (document.activeElement !== n) n.value = PD.mode === 'masters' ? '' : (p && p.notes) || ''; }
  const nm = $('#pdName'); if (nm && document.activeElement !== nm) nm.value = PD.deck.title; }
function pdRenderCanvas(){ if (!PD || !PD.view) return; const r = pdResolved(); if (!r) return;
  PD.view.render({...r, elements: r.elements.map(e => (e.master ? {...e, id: e.id} : e))}, PD.cur); pdApplyZoom(); }
// Preview: the deck played as the screens show it (the same stage), from a slide; arrows, space, Esc.
function pdPreview(fromId){
  pdRichStop(); const slides = pdLiveSlides(PD.deck); if (!slides.length) return toast('Every slide is hidden');
  let i = Math.max(0, slides.findIndex(s => s.id === fromId)); const logo = pdLogoId(); if (logo) for (const s of slides) for (const e of s.vis.elements) if (e.type === 'logo') e.mediaId = logo;
  const ov = document.createElement('div'); ov.className = 'pdPrev'; ov.tabIndex = 0; ov.innerHTML = '<div class="pdPrevSt"></div><div class="pdPrevBar"><span class="pdPrevN"></span><span class="grow"></span><span class="muted">← → or click: move · Esc: close</span></div>';
  document.body.appendChild(ov); const st = createStage($('.pdPrevSt', ov), opMediaURL, {yt: 'mute'});
  let t = null;
  const show = () => { const s = slides[i]; st.render({aspect: `${PD.deck.canvas.w}:${PD.deck.canvas.h}`, slide: {id: s.id, text: s.text, vis: s.vis}, bg: {kind: 'none'}, transition: pdTrMs(s.tr), trMode: pdTrMode(s.tr), timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}});
    $('.pdPrevN', ov).textContent = `${s.label} · ${i + 1} / ${slides.length}`;
    clearTimeout(t); if (s.adv > 0) t = setTimeout(() => { if (i < slides.length - 1) { i++; show(); } else if (PD.deck.defaults.end === 'loop') { i = 0; show(); } else if (PD.deck.defaults.end === 'first') { i = 0; show(); clearTimeout(t); } }, s.adv * 1000); };
  const close = () => { clearTimeout(t); st.destroy(); ov.remove(); document.removeEventListener('keydown', key, true); $('#pdStage')?.focus(); };
  const key = e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } else if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); if (i < slides.length - 1) { i++; show(); } }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); if (i > 0) { i--; show(); } } };
  document.addEventListener('keydown', key, true); ov.onclick = e => { if (!e.target.closest('.pdPrevBar') && i < slides.length - 1) { i++; show(); } };
  show(); ov.focus();
}
