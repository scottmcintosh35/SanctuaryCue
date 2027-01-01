"use strict";
/* --- Production scenes (control window): one click sets up a part of the service. A scene is a camera (with its
   framing) or a layout, a transition and a lower third:
     db.scenes = [{id, name, src, frame, tr: '' | 'cut' | 'mix' | 'dip', lt: null | 'hide' | {l1, l2}, ltSecs,
                   targets: null | ['main', 'alt', 'stream'], bug / ticker / privacy: '' (leave as it is) | 'on' | 'off'}]
   In the Production window a click puts the scene on Preview, a double-click (or ▶) takes it to Program at once. --- */
const SCENE_NAMES = ['Welcome', 'Worship', 'Scripture', 'Prayer', 'Sermon', 'Offering', 'Announcements', 'Baptism', 'Communion', 'Benediction'];
function sceneRef(x){
  if (x == null || x === '') return null;
  const byId = db.scenes.find(s => s.id === x); if (byId) return byId;
  const n = +x; if (n >= 1 && db.scenes[n - 1]) return db.scenes[n - 1];
  const s = String(x).toLowerCase(); return db.scenes.find(c => c.name.toLowerCase() === s) || null;
}
function sceneRecall(x, go){
  const s = sceneRef(x); if (!s) return toast(`There is no scene ${x}`);
  if (!srcById(s.src)) return toast(`The camera or layout of “${s.name}” was removed: edit the scene`);
  const P = prodState(), cfg = prodCfg();
  if (go && Array.isArray(s.targets) && s.targets.length && s.targets.join() !== cfg.targets.join()) prodCmd({cmd: 'targets', targets: s.targets});   // the screens the Program goes to
  P.preview = s.src; if (camById(s.src)) P.pvFrames[s.src] = s.frame || {z: 1, x: 0, y: 0};
  if (!go) return broadcast();
  const mode = s.tr || cfg.tr.mode;
  prodTake(mode === 'cut' ? {mode: 'cut', ms: 0} : {mode, ms: cfg.tr.ms || 800});
  // Its lower third goes where its picture goes (1.46.3): to the livestream alone when the Program goes only there. Otherwise to
  // every screen, and a name of the livestream's own steps aside, or the stream would still show that one.
  const onlyStream = prodCfg().targets.join() === 'stream';
  if (s.lt === 'hide') { ltHide(); sltHide(); }
  else if (s.lt && (s.lt.l1 || s.lt.l2)) { if (onlyStream) sltShow(s.lt.l1, s.lt.l2, +s.ltSecs || 0); else { sltHide(); ltShow(s.lt.l1, s.lt.l2, +s.ltSecs || 0); } }
  // overlays: the corner logo, the ticker and stream privacy, when the scene says so
  if (s.bug && !!live.bug !== (s.bug === 'on')) { live.bug = s.bug === 'on'; broadcast(); }
  if (s.ticker === 'on' && !live.ticker) tickerShow(); else if (s.ticker === 'off' && live.ticker) tickerHide();
  if (s.privacy && !!live.privacy !== (s.privacy === 'on')) privacySet(s.privacy === 'on', 'scene');
}
function openScene(id){
  const P = prodState(), old = db.scenes.find(s => s.id === id);
  const s = old ? {...old} : {id: uid(), name: SCENE_NAMES.find(n => !db.scenes.some(x => x.name === n)) || 'Scene', src: P.preview || P.program || db.cameras[0]?.id || '', tr: '', lt: null, ltSecs: 15};
  if (!old && camById(s.src)) s.frame = (s.src === P.preview ? pvFrame(P, s.src) : P.frames[s.src]) || null;
  const ltv = s.lt === 'hide' ? 'hide' : s.lt ? 'own' : '';
  const m = modal(old ? 'Edit scene' : 'New scene', `<div class="grid3">
      <div><label>Name</label><input id="scName" list="scNames" value="${esc(s.name)}"><datalist id="scNames">${SCENE_NAMES.map(n => `<option value="${n}">`).join('')}</datalist></div>
      <div><label>Shows</label><select id="scSrc">${[...db.cameras.map(c => [c.id, '📷 ' + c.name]), ...db.layouts.map(l => [l.id, '▦ ' + l.name])].map(([k, n]) => `<option value="${k}" ${k === s.src ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      <div><label>Framing</label><select id="scFr"></select></div>
      <div><label>Transition</label><select id="scTr"><option value="">As in the Production window</option>${PROD_TR.map(([k, n]) => `<option value="${k}" ${k === s.tr ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Lower third</label><select id="scLt"><option value="">Leave it as it is</option><option value="hide" ${ltv === 'hide' ? 'selected' : ''}>Hide it</option><option value="own" ${ltv === 'own' ? 'selected' : ''}>Show this:</option>
        ${ltList().map((x, i) => `<option value="s${i}">Saved: ${esc([x.l1, x.l2].filter(Boolean).join(' · '))}</option>`).join('')}</select></div>
      <div><label>For</label><select id="scSecs">${[[0, 'Until hidden'], [8, '8 seconds'], [15, '15 seconds'], [30, '30 seconds']].map(([v, n]) => `<option value="${v}" ${+s.ltSecs === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
    <div class="grid3" id="scOwn" style="margin-top:6px"><div><label>Line 1</label><input id="scL1" value="${esc(s.lt && s.lt.l1 || '')}" placeholder="Pastor Sam Lee"></div><div><label>Line 2</label><input id="scL2" value="${esc(s.lt && s.lt.l2 || '')}" placeholder="Lead Pastor"></div></div>
    <div class="side-h">When it is taken to Program</div>
    <div class="grid3"><div><label>The Program goes to</label><select id="scTg"><option value="">The screens chosen now</option>${[['stream'], ['main'], ['main', 'stream'], ['alt', 'stream'], ['main', 'alt', 'stream']].map(t => `<option value="${t.join()}" ${(s.targets || []).join() === t.join() ? 'selected' : ''}>${t.map(k => CAM_SCREENS.find(x => x[0] === k)[1]).join(' + ')}</option>`).join('')}</select></div>
      ${[['scBug', 'bug', 'Brand (corner logo)'], ['scTk', 'ticker', 'Ticker'], ['scPv', 'privacy', 'Stream privacy']].map(([i, k, n]) => `<div><label>${n}</label><select id="${i}">${[['', 'Leave it as it is'], ['on', 'On'], ['off', 'Off']].map(([v, t]) => `<option value="${v}" ${(s[k] || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`).join('')}</div>
    <p class="muted">The lower third shows where the Program goes: on the livestream only, when that is just the Stream window; otherwise on every screen.</p>
    <p class="muted">In the Production window, click the scene to put it on Preview; double-click it (or ▶) to take it straight to Program.${old ? '' : ' Stream Deck: <i>camScene?n=1</i> or <i>camScene?n=Sermon&amp;go=1</i>.'}</p>
    ${old ? '<button class="sm" id="scDel">Delete scene</button>' : ''}`, mm => {
      s.name = $('#scName', mm).value.trim() || 'Scene'; s.src = $('#scSrc', mm).value; s.tr = $('#scTr', mm).value; s.ltSecs = +$('#scSecs', mm).value;
      const fr = $('#scFr', mm).value, c = camById(s.src), p = c && (c.presets || []).find(x => x.id === fr);
      if (c) s.frame = p ? {z: p.z, x: p.x, y: p.y} : fr === 'keep' ? s.frame : null; else delete s.frame;
      const tg = $('#scTg', mm).value; s.targets = tg ? tg.split(',') : null;
      s.bug = $('#scBug', mm).value; s.ticker = $('#scTk', mm).value; s.privacy = $('#scPv', mm).value;
      const lv = $('#scLt', mm).value;
      s.lt = lv === 'hide' ? 'hide' : lv === 'own' ? {l1: $('#scL1', mm).value.trim(), l2: $('#scL2', mm).value.trim()} : lv.startsWith('s') ? {...ltList()[+lv.slice(1)]} : null;
      if (old) Object.assign(old, s); else db.scenes.push(s);
      save(); broadcast(); });
  const frOpts = () => { const c = camById($('#scSrc', m).value);
    $('#scFr', m).innerHTML = !c ? '<option value="">(a layout has its own)</option>'
      : `<option value="">Full picture</option>${(c.presets || []).map(p => `<option value="${p.id}" ${s.frame && camSameFrame(s.frame, p) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}`
        + (s.frame && c.id === s.src && !(c.presets || []).some(p => camSameFrame(s.frame, p)) && !(s.frame.z === 1 && !s.frame.x && !s.frame.y) ? '<option value="keep" selected>As framed now</option>' : '');
    $('#scFr', m).disabled = !c; };
  const ltShowOwn = () => { $('#scOwn', m).style.display = $('#scLt', m).value === 'own' ? '' : 'none'; $('#scSecs', m).disabled = !['own'].includes($('#scLt', m).value) && !$('#scLt', m).value.startsWith('s'); };
  $('#scSrc', m).onchange = frOpts; $('#scLt', m).onchange = ltShowOwn; frOpts(); ltShowOwn();
  if (old) $('#scDel', m).onclick = () => { if (!confirm(`Delete the scene “${old.name}”?`)) return; db.scenes = db.scenes.filter(x => x !== old); save(); broadcast(); $('#modal').classList.remove('open'); };
  return m;
}
