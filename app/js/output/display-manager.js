"use strict";
/* --- Display Manager (1.37): the displays on this computer, the outputs, and which goes where. ------------------------
   Left: the displays (named, connected or remembered), groups of displays. Middle: the outputs (the four screens and
   the church's own; "Add output" offers the ten presets). Right: the selected output, with a live preview.
   What an output shows is saved in the library (db.outputs, or db.settings.screens for the four screens); which
   display shows it is saved on this computer by the main process (display-manager.js), through host.display*().
   The four screens can be set up here or in 🖥 Displays, as before: both change the same settings. --- */
let DM = null;   // {m, sel, st, pv, pvTimer, groupEdit}
const DM_TARGET_NOTE = 'Auto puts it on the next free display that isn’t your main one.';
async function openDisplayManager(sel){
  if (volNo('setup')) return;
  if (!host || !host.displayState) return toast('The Display Manager works in the SanctuaryCue desktop app');
  syncScreens();
  const m = modal('Display Manager', '<div class="dm" id="dm"><p class="muted">Looking at the displays…</p></div>');
  m.querySelector('.card').classList.add('dmcard');
  dmStop();   // the dialog opened again: the earlier preview goes first
  DM = {m, sel: sel || (DM && DM.sel) || 'main', st: null, pv: null, pvTimer: setInterval(dmPreview, 1000), groupEdit: null};
  await dmRefresh();
}
const dmOpen = () => !!(DM && DM.m.classList.contains('open') && $('#dm', DM.m));
async function dmRefresh(){
  if (!dmOpen()) { dmStop(); DM = null; return; }
  DM.st = await host.displayState();
  if (dmOpen()) dmDraw();
}
const dmOut = id => (db.outputs || []).find(o => o.id === id);
const dmBuiltin = id => OUT_BUILTIN.find(b => b.id === id);
const dmIsOpen = id => { const b = dmBuiltin(id); return b ? screenOpen(b.role) : outputOpenNow(id); };
// the settings a built-in output keeps in db.settings.screens
const dmScreen = id => db.settings.screens[dmBuiltin(id).role];
function dmChanged(redraw = true){ save(); syncScreens(); broadcast(); if (redraw) setTimeout(dmRefresh, 120); }

function dmDraw(){
  const st = DM.st, el = $('#dm', DM.m); if (!st || !el) return;
  if (!dmOut(DM.sel)) DM.sel = 'main';
  const conn = st.displays.filter(d => d.status !== 'missing'), gone = st.displays.filter(d => d.status === 'missing');
  const outsOn = name => st.outputs.filter(o => o.state === 'display' && o.on.includes(name)).map(o => o.name);
  const where = o => o.state === 'display' ? `on ${o.on.join(' + ')}${o.auto ? ' (Auto)' : ''}` : o.state === 'window' ? `in a window${o.reason && o.reason !== 'chosen: in a window' ? ' · ' + o.reason : ''}`
    : o.state === 'none' ? (o.reason === 'switched off' ? 'switched off' : 'not shown') : o.state === 'ambiguous' ? '⚠ which display? confirm it' : o.state === 'unconfirmed' ? '⚠ not shown full screen: confirm its display' : o.state === 'unauthorized' ? '⚠ not shown full screen: its display is not set for it' : '⚠ its display is not connected';
  const dispCard = d => `<div class="dmd ${d.status}"><div class="row"><span class="dmn">${d.n || '–'}</span>
      <input class="grow" data-rn="${esc(d.key)}" value="${esc(d.name)}" maxlength="40" title="The name this computer gives this display">
      ${d.primary ? '<span class="dmb">your main display</span>' : ''}</div>
    <div class="row dmm"><span class="muted">May show</span><select class="grow" data-use="${esc(d.key)}" title="What this display may show. Private outputs (Foldback, confidence, pastor, livestream) go only on a display set for them, and are never moved to another display by themselves.">
      ${[['', 'Not set (no private output)'], ['audience', 'Audience screens only'], ['confidence', 'Confidence monitors (private)'], ['stream', 'The livestream (private)'], ['operator', 'The operator (private windows may be here)']].map(([v, t]) => `<option value="${v}" ${d.use === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="muted dmm">${d.size ? `${d.size[0]}×${d.size[1]}` : ''}${d.scale && d.scale !== 1 ? ` · ${Math.round(d.scale * 100)}%` : ''}${d.pos ? ` · at ${d.pos[0]}, ${d.pos[1]}` : ''}${d.label ? ' · ' + esc(d.label) : ''}</div>
    ${d.status === 'ambiguous' ? `<div class="dmamb">⚠ Identical displays: which one is “${esc(d.name)}”? Click <b>Identify</b>, then choose the number shown on it:
        <div class="row" style="margin-top:4px">${d.candidates.map(c => `<button class="sm" data-cf="${esc(d.key)}" data-did="${esc(c.id)}">It is display ${c.n}</button>`).join('')}</div></div>`
      : d.status === 'connected' && !d.sure ? `<div class="dmamb">⚠ Identical displays were renumbered or moved: private outputs wait. Click <b>Identify</b>, then say which number is “${esc(d.name)}”:
        <div class="row" style="margin-top:4px">${d.twins.map(c => `<button class="sm" data-cf="${esc(d.key)}" data-did="${esc(c.id)}">It is display ${c.n}</button>`).join('')}</div></div>`
      : d.status === 'connected' && !d.confirmed ? `<div class="dmon">${outsOn(d.name).map(n => `<span class="dmchip">${esc(n)}</span>`).join('') || '<span class="muted">nothing on it</span>'}</div>
        <div class="row dmamb"><span class="grow">Not confirmed: confidence, pastor and livestream outputs are not put on it.</span><button class="sm" data-cf="${esc(d.key)}" data-did="${esc(d.id)}" title="Say that this is the display named here (after Identify), so private outputs may use it">Confirm</button></div>`
      : d.status === 'connected' ? `<div class="dmon">${outsOn(d.name).map(n => `<span class="dmchip">${esc(n)}</span>`).join('') || '<span class="muted">nothing on it</span>'}</div>` : ''}
    ${d.status === 'missing' ? `<div class="row"><span class="muted grow">last seen ${d.lastSeen ? new Date(d.lastSeen).toLocaleDateString() : 'before'}</span><button class="sm" data-fg="${esc(d.key)}" title="Forget this display (audience outputs chosen for it go back to Auto; private ones to a window on this monitor)">Forget</button></div>` : ''}</div>`;
  const groupCard = g => DM.groupEdit === g.id ? dmGroupForm(g) : `<div class="dmd"><div class="row"><b class="grow">${esc(g.name)}</b><button class="sm" data-ge="${esc(g.id)}">Change</button><button class="sm" data-gd="${esc(g.id)}">Delete</button></div>
    <div class="dmon">${g.members.map(k => `<span class="dmchip">${esc((st.displays.find(d => d.key === k) || {}).name || k)}</span>`).join('') || '<span class="muted">no displays yet</span>'}</div></div>`;
  const outRow = o => { const lib = dmOut(o.id) || {}, kind = lib.builtin ? dmBuiltin(o.id).kind : lib.kind;
    return `<div class="dmo ${o.id === DM.sel ? 'sel' : ''}" data-sel="${esc(o.id)}"><span class="dot ${dmIsOpen(o.id) ? 'on' : ''}" title="${dmIsOpen(o.id) ? 'open' : 'closed'}"></span>
      <div class="grow"><b>${esc(o.name)}</b>${lib.builtin ? '' : ` <span class="dmk">${esc(OUT_KINDS[kind] || '')}</span>`}<div class="muted dmm ${/⚠/.test(where(o)) ? 'warn' : ''}">${esc(where(o))}</div></div></div>`; };
  el.innerHTML = `
    ${st.warnings.length ? `<div class="dmwarn">${st.warnings.map(w => `<div>⚠ ${esc(w)}</div>`).join('')}</div>` : ''}
    <div class="dmcols">
      <section><div class="row"><div class="side-h grow" style="margin-top:0">Displays on this computer</div><button class="sm" id="dmId" title="Show each display's number and name on it for a few seconds">Identify</button></div>
        ${conn.map(dispCard).join('') || '<p class="muted">No displays reported.</p>'}
        ${gone.length ? `<div class="side-h">Not connected now</div>${gone.map(dispCard).join('')}` : ''}
        <div class="row"><div class="side-h grow">Groups</div><button class="sm" id="dmGn" title="Show one output on several displays (two side screens)">+ Group</button></div>
        ${DM.groupEdit === 'new' ? dmGroupForm({id: '', name: '', members: []}) : ''}
        ${st.groups.map(groupCard).join('') || (DM.groupEdit === 'new' ? '' : '<p class="muted" style="margin:0">A group shows one output on several displays.</p>')}</section>
      <section><div class="side-h" style="margin-top:0">Outputs</div>
        ${st.outputs.map(outRow).join('')}
        <div class="row" style="margin-top:8px"><select id="dmAdd" class="grow"><option value="">+ Add output…</option>${Object.entries(OUT_PRESETS).map(([k, p]) => `<option value="${k}" title="${esc(p.blurb)}">${esc(p.name)}</option>`).join('')}</select></div>
        <div class="row" style="margin-top:8px"><button class="acc grow" id="dmAll">▶ Open screens</button><button id="dmNone">■ Close</button></div>
        <p class="muted" style="font-size:12px">Load: ${st.load.windows} window${st.load.windows === 1 ? '' : 's'} drawing${st.load.processes ? `, ${st.load.processes} in their own process` : ''}${st.load.cameras ? `, ${st.load.cameras} with a camera layer` : ''}, about ${st.load.drawHd} full-HD screens of moving pictures, about ${st.load.memMB} MB. <a href="#" id="dmDiag">Diagnostics</a></p></section>
      <section id="dmEd"></section></div>`;
  dmEditor(st);
  const on = (sel, ev, fn) => el.querySelectorAll(sel).forEach(x => x[ev] = fn);
  on('[data-rn]', 'onchange', async e => { const v = e.target.value.trim(); if (v) await host.displayRename(e.target.dataset.rn, v); dmRefresh(); });
  on('[data-use]', 'onchange', async e => { const r = await host.displayUse(e.target.dataset.use, e.target.value); if (!r || !r.ok) toast((r && r.error) || 'It could not be changed'); await host.outputPlace(); dmRefresh(); });
  on('[data-cf]', 'onclick', async e => { await host.displayConfirm(e.target.dataset.cf, e.target.dataset.did); await host.outputPlace(); toast('Display confirmed'); dmRefresh(); });
  on('[data-fg]', 'onclick', async e => { const r = await host.displayForget(e.target.dataset.fg); if (!r.ok) toast(r.error || 'It could not be forgotten'); dmRefresh(); });
  on('[data-sel]', 'onclick', e => { DM.sel = e.currentTarget.dataset.sel; dmPreviewRelease(); dmDraw(); });
  on('[data-ge]', 'onclick', e => { DM.groupEdit = e.target.dataset.ge; dmDraw(); });
  on('[data-gd]', 'onclick', async e => { const g = st.groups.find(x => x.id === e.target.dataset.gd); if (!confirm(`Delete the group “${g.name}”? Audience outputs shown on it go back to Auto; confidence, pastor and livestream outputs go to a window on this monitor.`)) return;
    await host.displayGroupDelete(g.id); await host.outputPlace(); dmRefresh(); });
  const gs = $('#dmGs', el); if (gs) gs.onclick = async () => { const f = $('#dmGf', el);
    const r = await host.displayGroup({id: f.dataset.gid || null, name: $('#dmGname', el).value, members: [...f.querySelectorAll('[data-gm]:checked')].map(c => c.dataset.gm)});
    if (!r.ok) return toast(r.error || 'The group could not be saved'); DM.groupEdit = null; await host.outputPlace(); dmRefresh(); };
  const gx = $('#dmGx', el); if (gx) gx.onclick = () => { DM.groupEdit = null; dmDraw(); };
  $('#dmGn', el).onclick = () => { DM.groupEdit = 'new'; dmDraw(); };
  $('#dmId', el).onclick = () => host.identifyDisplays();
  $('#dmAll', el).onclick = () => { openScreens(); setTimeout(dmRefresh, 1500); };
  $('#dmNone', el).onclick = () => { closeScreens(); setTimeout(dmRefresh, 800); };
  $('#dmDiag', el).onclick = e => { e.preventDefault(); openDiagnostics(); };
  $('#dmAdd', el).onchange = e => { const k = e.target.value; if (!k) return; dmAdd(k); };
}
function dmGroupForm(g){
  const st = DM.st;
  return `<div class="dmd" id="dmGf" data-gid="${esc(g.id)}"><label style="margin-top:0">Group name</label><input id="dmGname" value="${esc(g.name || 'Side screens')}" maxlength="40" style="width:100%">
    <label>Displays in it</label>${st.displays.map(d => `<label class="chk"><input type="checkbox" data-gm="${esc(d.key)}" ${g.members.includes(d.key) ? 'checked' : ''}> ${esc(d.name)}${d.status === 'missing' ? ' (not connected)' : ''}</label>`).join('')}
    <div class="row" style="margin-top:8px"><button class="sm acc" id="dmGs">Save group</button><button class="sm" id="dmGx">Cancel</button></div></div>`;
}
function dmAdd(key){
  const o = outFromPreset(key, db.outputs, structuredClone(FB_PRESETS.preacher.boxes));
  if (o.source === 'own') { const it = svc().items.find(i => i.type !== 'header' && slidesFor(i).length); if (it) o.ownItem = it.id; }
  db.outputs.push(o); DM.sel = o.id; dmPreviewRelease();
  dmChanged(); toast(`${o.name} added. Choose where it shows, then ▶ Open.`);
}

// The selected output's settings.
function dmEditor(st){
  const ed = $('#dmEd', DM.m), id = DM.sel, o = dmOut(id), so = st.outputs.find(x => x.id === id); if (!ed || !o || !so) return;
  const b = dmBuiltin(id), kind = b ? b.kind : o.kind, sc = b ? dmScreen(id) : null;
  const sel = (key, cur, opts, attrs = '') => `<select data-o="${key}" ${attrs}>${opts.map(([v, n]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const chk = (key, on, name) => `<label class="chk"><input type="checkbox" data-o="${key}" ${on ? 'checked' : ''}> ${name}</label>`;
  // where it goes
  const targets = [['auto', 'Auto (next free display)'], ...st.displays.map(d => ['id:' + d.key, `${d.name}${d.n ? ` (display ${d.n})` : ' (not connected)'}`]),
    ...st.groups.map(g => ['group:' + g.id, `Group: ${g.name}`]), ['window', 'In a window'], ...(b ? [] : [['none', 'Not shown']])];
  const cur = so.target && /^\d+$/.test(so.target) ? (st.displays.find(d => d.id === so.target) ? 'id:' + st.displays.find(d => d.id === so.target).key : 'window') : so.target;
  const aspects = [['', kind === 'stream' ? '16:9 (the stream’s shape)' : 'Same as the Output'], ...Object.keys(ASPECTS).map(a => [a, a]), ['21:9', '21:9 (ultra-wide)'], ['32:9', '32:9 (two screens wide)']];
  let body = '';
  if (kind === 'confidence') {
    const f = b ? {...outFbDefaults(), notes: true, stageMsg: true, ...sc} : o.fb;
    body = `<div class="grid2"><div><label>Layout</label>${sel('fb.layout', f.layout, Object.entries(OUT_FB_LAYOUTS))}</div>
        <div><label>Text size</label>${sel('fb.scale', f.scale, [70, 85, 100, 115, 130, 150, 175].map(v => [v, v + '%']))}</div></div>
      <div class="row" style="margin-top:6px"><button class="sm" id="dmDesign" title="Drag and resize the clock, timer, current and next slide, notes, messages and more">Design my own layout…</button></div>
      <label>Show</label><div class="row">${chk('fb.clock', f.clock, 'Clock')}${chk('fb.timer', f.timer, 'Timer')}${chk('fb.labels', f.labels, 'Song &amp; section names')}${chk('fb.chords', f.chords !== false, 'Chords')}${chk('fb.keyInfo', f.keyInfo !== false, 'Key &amp; tempo')}${chk('fb.plan', f.plan !== false, 'Service timing')}</div>
      <label>Private to the platform</label><div class="row">${chk('fb.notes', f.notes !== false, 'Sermon notes')}${chk('fb.stageMsg', f.stageMsg !== false, 'Stage messages')}</div>
      <p class="muted dmm">Turn sermon notes off for a choir or band monitor. Notes and stage messages never appear on audience or livestream outputs.</p>`;
  } else {
    // (a livestream output always draws the words over the key colour: it has no layers to choose)
    const ly = b ? (id === 'alt' ? {slide: true, bg: sc.showBg !== false, logo: sc.showLogo !== false, alerts: sc.showAlerts !== false, timer: sc.showTimer !== false} : null) : kind === 'stream' ? null : o.layers;
    const themeSel = b ? (id === 'alt' ? sel('themeId', sc.themeId || '', [['', 'Same as the Output'], ...db.themes.map(t => [t.id, t.name])]) : '')
      : sel('themeId', o.themeId || '', [['', kind === 'stream' ? 'The stream’s look' : 'Same as each item'], ...db.themes.map(t => [t.id, t.name])]);
    const custom = !b && o.size;
    body = `<div class="grid2">${themeSel ? `<div><label>Theme</label>${themeSel}</div>` : ''}
        <div><label>Aspect ratio</label>${sel('aspect', b ? sc.aspect || '16:9' : o.aspect || '', b ? Object.keys(ASPECTS).map(a => [a, a]) : aspects, custom ? 'disabled' : '')}</div></div>
      ${b ? '' : `<label class="chk" style="margin-top:8px"><input type="checkbox" id="dmSizeOn" ${custom ? 'checked' : ''}> Its own resolution (for capturing it, or an odd-shaped screen)</label>
        ${custom ? `<div class="row"><input type="number" data-o="size.w" value="${o.size.w}" min="${OUT_SIZE.min}" max="${OUT_SIZE.max}" style="width:90px"> × <input type="number" data-o="size.h" value="${o.size.h}" min="${OUT_SIZE.min}" max="${OUT_SIZE.max}" style="width:90px"> pixels</div>` : ''}`}
      ${ly ? `<label>Show on this output</label><div class="row">${Object.entries(OUT_LAYERS).map(([k, n]) => b && k === 'slide' ? '' : chk('layers.' + k, ly[k] !== false, esc(n))).join('')}</div>` : ''}
      ${b ? '' : `<div class="grid2"><div><label>Live camera behind the words</label>${sel('camera', o.camera, Object.entries(OUT_CAMERAS))}</div>
        ${kind === 'audience' ? `<div><label>Shows</label>${sel('source', o.source, [['live', 'The service (live)'], ['own', 'Its own item, on a loop']])}</div>` : ''}</div>
        ${kind === 'audience' && o.source === 'own' ? `<div class="grid2"><div><label>Item from this schedule</label>${sel('ownItem', o.ownItem, [['', 'Choose…'], ...svc().items.filter(i => i.type !== 'header').map(i => [i.id, itemTitle(i)])])}</div>
          <div><label>Seconds a slide</label><input type="number" data-o="ownSecs" value="${o.ownSecs}" min="3" max="600" style="width:90px"></div></div>` : ''}`}
      ${kind === 'stream' ? '<p class="muted dmm">A livestream output: the words as lower thirds over the stream’s key colour. Privacy Lock covers it, as it covers the Stream window.</p>' : ''}`;
  }
  ed.innerHTML = `<div class="side-h" style="margin-top:0">${b ? 'Built-in output' : esc(OUT_KINDS[kind])}</div>
    <div class="row"><input class="grow" data-o="name" value="${esc(o.name)}" maxlength="40" title="The output's name"></div>
    ${b ? '' : `<div class="grid2"><div><label>Kind</label>${sel('kind', o.kind, Object.entries(OUT_KINDS))}</div><div><label>&nbsp;</label>${chk('enabled', o.enabled, 'Switched on')}</div></div>`}
    ${b && id !== 'main' ? `<div class="row" style="margin-top:8px">${chk('benabled', sc.enabled, 'Switched on')}</div>` : ''}
    <label>Show it on</label>${sel('target', cur, targets, 'id="dmTarget"')}
    <div class="muted dmm ${['missing', 'ambiguous', 'unconfirmed', 'unauthorized'].includes(so.state) ? 'warn' : ''}">${so.state === 'display' ? `Now on ${esc(so.on.join(' + '))}.` : so.state === 'window' ? `Now in a window${so.reason && so.reason !== 'chosen: in a window' ? ' (' + esc(so.reason) + ')' : ''}.` : so.reason ? esc(so.reason[0].toUpperCase() + so.reason.slice(1)) + '.' : ''}
      ${so.sensitive && so.target === 'auto' ? ' On Auto, a confidence or livestream output only goes to a confirmed display set for it (May show), keeps that display, and is never moved to another one by itself; choosing its display is clearer.' : so.target === 'auto' ? ' ' + DM_TARGET_NOTE : ''}</div>
    ${so.load ? `<div class="muted dmm" title="An estimate: Diagnostics shows what each window really uses">Load: ${so.load.windows} window${so.load.windows === 1 ? '' : 's'}${so.load.copies ? ` (${so.load.copies} cop${so.load.copies === 1 ? 'y' : 'ies'} on its group)` : ''} · ${esc(so.load.sizes.join(', '))}${so.load.video ? ' · video' : ''}${so.load.camera ? ' · camera' : ''} · ${so.load.processes ? `${so.load.processes} own process${so.load.processes === 1 ? '' : 'es'}` : 'the console’s process'} · about ${so.load.memMB} MB</div>` : ''}
    ${b ? '' : `<label>When its display isn’t connected</label>${sel('onMissing', o.onMissing, [['window', 'Show it in a window on this monitor'], ['hide', 'Hide it until the display comes back']])}`}
    ${dmLayoutBlock(id, kind)}
    ${body}
    <div class="dmpv" id="dmPv"></div>
    <div class="row" style="margin-top:8px"><button class="sm acc" id="dmOpen">${dmIsOpen(id) ? 'Move / reopen' : '▶ Open'}</button><button class="sm" id="dmClose">Close</button><div class="grow"></div>
      <button class="sm" id="dmDup" title="A new output with the same settings">Duplicate</button>${b ? '' : '<button class="sm" id="dmDel">Delete</button>'}</div>`;
  ed.querySelectorAll('[data-o]').forEach(x => x.onchange = () => dmSet(id, x.dataset.o, x.type === 'checkbox' ? x.checked : x.value));
  dmLayoutWire(ed, id, kind);
  const so2 = $('#dmSizeOn', ed); if (so2) so2.onchange = () => { o.size = so2.checked ? {w: 1920, h: 1080} : null; if (o.size) o.aspect = ''; dmChanged(); };
  const ds = $('#dmDesign', ed); if (ds) ds.onclick = () => b ? openFoldbackDesigner(b.role) : openFoldbackDesigner('', o);
  $('#dmOpen', ed).onclick = async () => { if (b) { if (b.role !== 'output' && !sc.enabled) { sc.enabled = true; save(); } openScreen(b.role, true); } else { if (!o.enabled) { o.enabled = true; save(); } await openOutputWin(id, true); } setTimeout(dmRefresh, 1200); };
  $('#dmClose', ed).onclick = () => { if (b) closeScreen(b.role); else closeOutputWin(id); setTimeout(dmRefresh, 600); };
  $('#dmDup', ed).onclick = () => { const c = outDuplicate(db.outputs, id, db.settings.screens); db.outputs.push(c); DM.sel = c.id; dmPreviewRelease(); dmChanged(); toast(`${c.name} added`); };
  const del = $('#dmDel', ed); if (del) del.onclick = () => { if (!confirm(`Delete the output “${o.name}”? Its window closes.`)) return;
    closeOutputWin(id); db.outputs = outDelete(db.outputs, id); DM.sel = 'main'; dmPreviewRelease(); dmChanged(); };
  dmPreview();
}
// One change from the editor.
async function dmSet(id, key, v){
  const o = dmOut(id), b = dmBuiltin(id), sc = b ? dmScreen(id) : null;
  if (key === 'name') { const n = outUniqueName(v, db.outputs, id); if (n) o.name = n; return dmChanged(); }
  if (key === 'target') {
    const d = DM.st.displays, g = DM.st.groups, mk = s => { const k = s.slice(3), x = d.find(y => y.key === k); return x && x.id ? x.id : 'auto'; };
    // what the 1.36 setting of a built-in screen should hold, for an older version reading this library
    const legacy = v === 'auto' || v === 'window' ? v : v.startsWith('id:') ? mk(v) : v.startsWith('group:') ? ((g.find(y => 'group:' + y.id === v) || {}).members || []).map(k => (d.find(y => y.key === k) || {}).id).find(Boolean) || 'auto' : 'window';
    if (b) { sc.display = legacy; save(); }
    const r = await host.displayAssign(id, v, b ? legacy : undefined);
    if (!r.ok) toast(r.error || 'That could not be chosen');
    syncScreens(); await host.outputPlace(); return dmRefresh();
  }
  if (b) {
    if (key === 'benabled') { sc.enabled = v; if (!v) closeScreen(b.role); }
    else if (key === 'aspect') sc.aspect = v || '16:9';
    else if (key === 'themeId') sc.themeId = v;
    else if (key.startsWith('layers.')) sc[{bg: 'showBg', logo: 'showLogo', alerts: 'showAlerts', timer: 'showTimer'}[key.slice(7)]] = v;
    else if (key.startsWith('fb.')) { const k = key.slice(3); sc[k] = k === 'scale' ? +v : v;
      if (k === 'layout' && v === 'custom' && !(sc.boxes || []).length) sc.boxes = structuredClone(FB_PRESETS.std.boxes); }
    return dmChanged(key === 'benabled' || key === 'fb.layout');
  }
  if (key.startsWith('layers.')) o.layers[key.slice(7)] = v;
  else if (key.startsWith('fb.')) { const k = key.slice(3); o.fb[k] = k === 'scale' ? +v : v;
    if (k === 'layout' && v === 'custom' && !o.fb.boxes.length) o.fb.boxes = structuredClone(FB_PRESETS.std.boxes); }
  else if (key.startsWith('size.')) { const n = Math.round(+v); if (Number.isFinite(n)) o.size[key.slice(5)] = Math.max(OUT_SIZE.min, Math.min(OUT_SIZE.max, n)); }
  else if (key === 'ownSecs') o.ownSecs = Math.max(3, Math.min(600, Math.round(+v) || 10));
  else if (key === 'enabled') { o.enabled = v; if (!v) closeOutputWin(id); }
  else o[key] = v;
  Object.assign(o, outClean(o));
  dmChanged(['kind', 'enabled', 'source', 'fb.layout', 'onMissing'].includes(key) || key === 'size.w' || key === 'size.h');
}
// 1.38.2: what the preview holds (its stage and layout view, with their timers, observers, videos and frame callbacks)
// is let go of here, and only here: on every close, reopen, change of output, and replacement of the preview's box
function dmPreviewRelease(){
  const pv = DM && DM.pv; if (!pv) return; DM.pv = null;
  if (pv.lv) pv.lv.destroy();
  if (pv.stage && pv.stage.destroy) pv.stage.destroy();
}
// the dialog closed (or opened again): its preview timer stops and the preview goes
function dmStop(){ if (!DM) return; clearInterval(DM.pvTimer); DM.pvTimer = null; dmPreviewRelease(); }
const dmLayoutRelease = () => { if (DM && DM.pv && DM.pv.lv) { DM.pv.lv.destroy(); DM.pv.lv = null; } };
// A small live picture of the selected output, as its screen draws it (a confidence monitor shows its words).
function dmPreview(){
  if (!dmOpen()) { dmStop(); return; }
  const box = $('#dmPv', DM.m); if (!box) return;
  const id = DM.sel, o = dmOut(id), b = dmBuiltin(id), kind = b ? b.kind : o && o.kind; if (!o) return;
  const L = livePayload();
  if (kind === 'confidence' && !dmPreviewLayout(id)) { dmPreviewRelease(); const cur = L.slide ? (L.slide.text || L.slide.label || '') : '—', nx = L.next ? L.next.text || L.next.label || '' : '— end —';
    box.className = 'dmpv conf'; box.innerHTML = `<div class="c">${esc(cur.split('\n').slice(0, 3).join(' / '))}</div><div class="n">Next: ${esc(nx.split('\n')[0])}</div>`; return; }
  box.className = 'dmpv';
  // a new output, or the box was drawn again (dmDraw): the old preview is released before the new one is made
  if (!DM.pv || DM.pv.id !== id || DM.pv.box !== box || !box.firstChild) { dmPreviewRelease(); box.innerHTML = ''; DM.pv = {id, box, stage: createStage(box, opMediaURL, {yt: 'thumb'})}; }
  const variant = b ? (id === 'main' ? 'main' : 'alt') : 'custom';
  const S = screenState(L, variant, b ? null : L.outs && L.outs[id]);
  // 1.38: an output with a screen layout: the published layout over what its own stage draws under it. The preview
  // is drawn here in the console from the public live state (nothing private: notes and messages show a placeholder).
  const lay = dmPreviewLayout(id);
  DM.pv.stage.render(lay ? slUnderLayout(S, lay, kind === 'stream') : S);
  if (lay) { if (!DM.pv.lv || DM.pv.lv.kindNow !== kind) { dmLayoutRelease(); DM.pv.lv = createLayoutView(box, {mediaURL: opMediaURL, kind: kind || 'audience', preview: true, plan: slPlanText}); DM.pv.lv.kindNow = kind; }
    DM.pv.lv.render(lay, {...outPublicLive(S), notes: null, stageMsg: ''}); }
  else dmLayoutRelease();
}
/* --- 1.38: an output's screen layout --- */
// The layout the preview shows: the one being previewed (Preview), else the output's published layout.
function dmPreviewLayout(id){
  const o = dmOut(id); if (!o) return null;
  const pid = DM && DM.layPreview && DM.layPreview.id === id ? DM.layPreview.layoutId : slAssigned(id), l = pid && slGet(pid);
  if (!l) return null;
  const draft = DM && DM.layPreview && DM.layPreview.id === id && DM.layPreview.draft;
  return draft ? {...slPublic({...l, ...slWorking(l)}, slOutputKind(o)), rev: -1} : l.rev ? slPublic(l, slOutputKind(o)) : null;
}
function dmLayoutBlock(id, kind){
  const cur = slAssigned(id), l = cur && slGet(cur), o = dmOut(id), oc = o && !o.builtin ? o : null;
  const outAspect = oc && oc.size ? oc.size.w / oc.size.h : aspectRatio(oc ? oc.aspect || '16:9' : id === 'alt' ? (dmScreen(id).aspect || '16:9') : id === 'main' ? db.settings.screens.output.aspect || '16:9' : '16:9');
  const mismatch = l && Math.abs(l.canvas.w / l.canvas.h - outAspect) > 0.02;
  const pv = DM.layPreview && DM.layPreview.id === id;
  return `<div class="dmlay"><label style="margin-top:0">Layout</label>
    <select id="dmLay" title="What this output shows: its own rendering (as before), or a screen layout from the Layout Designer">
      <option value="">Standard (the output draws itself, as before)</option>
      ${slList().map(x => `<option value="${esc(x.id)}" ${x.id === cur ? 'selected' : ''} ${x.rev ? '' : 'disabled'}>${esc(x.name)}${x.rev ? '' : ' (not applied yet)'}${x.draft ? ' · draft pending' : ''}</option>`).join('')}
      <optgroup label="New from a template">${SL_TEMPLATES.map(t => `<option value="tpl:${t.id}">${esc(t.name)}</option>`).join('')}</optgroup></select>
    <div class="row" style="margin-top:6px"><button class="sm" id="dmLayEdit" ${l ? '' : 'disabled'} title="Open this layout in the Layout Designer (changes are a draft until Apply to Live)">Edit…</button>
      <button class="sm" id="dmLayNew" title="A new blank layout for this output">New…</button><button class="sm" id="dmLayDup" ${l ? '' : 'disabled'} title="A copy of this layout, to change without touching the one in use">Duplicate</button>
      <button class="sm ${pv ? 'acc' : ''}" id="dmLayPv" ${l ? '' : 'disabled'} title="Show the layout's draft in the preview below (the screens don't change)">${pv ? 'Previewing draft' : 'Preview draft'}</button>
      <button class="sm" id="dmLayOff" ${l ? '' : 'disabled'} title="Back to the standard rendering (the layout stays in the library)">Revert to standard</button></div>
    ${l && l.draft ? '<div class="muted dmm">This layout has a draft that is not on the screens yet.</div>' : ''}
    ${mismatch ? `<div class="muted dmm warn">⚠ The layout is ${l.canvas.w} × ${l.canvas.h}, a different shape from this output: it is shown whole, with bars at the sides or top. <a href="#" id="dmLayMatch">Make a copy in this output's shape</a></div>` : ''}
    ${l && kind !== 'confidence' && (slWorking(l).elements || []).some(e => e && slPrivateType(e.type)) ? '<div class="muted dmm">Its sermon notes and stage messages never show here: only on confidence monitors.</div>' : ''}</div>`;
}
function dmLayoutWire(ed, id, kind){
  const sel = $('#dmLay', ed); if (!sel) return; const o = dmOut(id);
  sel.onchange = () => { const v = sel.value; DM.layPreview = null;
    if (v.startsWith('tpl:')) { const l = slAdd(slTemplate(v.slice(4))); if (!l) return dmDraw(); slApply(l); slAssign(id, l.id); toast(`${o.name} now shows “${l.name}”: change it with Edit…`); return dmChanged(); }
    slAssign(id, v); toast(v ? `${o.name} now shows “${slGet(v).name}”` : `${o.name} draws itself as before`); dmChanged(); };
  const cur = () => slGet(slAssigned(id));
  $('#dmLayEdit', ed).onclick = () => openLayoutDesigner(slAssigned(id), {forOutput: id});
  $('#dmLayNew', ed).onclick = () => { const l = slAdd(null, `${o.name} layout`); if (!l) return; openLayoutDesigner(l.id, {forOutput: id}); };
  $('#dmLayDup', ed).onclick = () => { const l = slAdd(cur()); if (l) { toast(`“${l.name}” made: open it with Edit… after choosing it, or in ▦ Layouts`); dmDraw(); } };
  $('#dmLayPv', ed).onclick = () => { DM.layPreview = DM.layPreview && DM.layPreview.id === id ? null : {id, layoutId: slAssigned(id), draft: true}; dmLayoutRelease(); dmDraw(); };
  $('#dmLayOff', ed).onclick = () => { DM.layPreview = null; slAssign(id, ''); toast(`${o.name} draws itself as before`); dmChanged(); };
  const m = $('#dmLayMatch', ed); if (m) m.onclick = e => { e.preventDefault(); const l = slAdd(cur()); if (!l) return;
    const oc = !o.builtin ? o : null, r = oc && oc.size ? oc.size.w / oc.size.h : aspectRatio(oc ? oc.aspect || '16:9' : '16:9');
    const w = r >= 1 ? Math.round(1080 * r) : 1080, h = r >= 1 ? 1080 : Math.round(1080 / r);
    const d = slEnsureDraft(l), kx = w / d.canvas.w, ky = h / d.canvas.h, k = Math.min(kx, ky);
    for (const e2 of d.elements) { const cx = (e2.x + e2.w / 2) * kx, cy = (e2.y + e2.h / 2) * ky; e2.w = Math.round(e2.w * k); e2.h = Math.round(e2.h * k); e2.x = Math.round(cx - e2.w / 2); e2.y = Math.round(cy - e2.h / 2); }
    d.canvas = {w: Math.max(SL_LIMITS.canvasMin, w), h: Math.max(SL_LIMITS.canvasMin, h)}; save();
    openLayoutDesigner(l.id, {forOutput: id}); toast(`“${l.name}” is ${d.canvas.w} × ${d.canvas.h}: Apply to Live, then choose it for ${o.name}`); };
}
