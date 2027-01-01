"use strict";
/* --- Live production (control window): a Preview camera and a Program camera, as on a vision mixer. Take puts the
   Preview on the Program screens (the Stream window by default) with a cut, a mix or a dip to black; a T-bar mixes by
   hand; fade to black, freeze and back to the previous camera; framing presets per camera; and what to do when the
   Program camera stops. The Production window (video/production-window.js) sends its buttons here as messages, and
   Companion / Stream Deck control links can send the same commands. --- */
const PROD_TR = [['mix', 'Mix'], ['dip', 'Dip to black'], ['cut', 'Cut']];
const PROD_FALLBACK = [['backup', 'Switch to the backup camera'], ['words', 'Show the slides without a camera'], ['picture', 'Show a standby picture'], ['hold', 'Hold the last picture'], ['black', 'Fade to black']];
function prodCfg(){
  const p = db.settings.prod ||= {};
  p.targets ||= ['stream']; p.tr ||= {mode: 'mix', ms: 800}; p.fallback ||= {mode: 'backup', backup: ''}; p.fallback.media ||= '';
  return p;
}
// frames: each camera's framing on Program; pvFrames: a framing waiting on Preview (applied when it is taken), so one camera
// can be on Program wide while its close-up waits on Preview
const prodState = () => { const P = live.prod ||= {preview: null, program: null, prev: null, frames: {}, black: false, freeze: false, mix: null, failed: null}; P.pvFrames ||= {}; return P; };
const pvFrame = (P, id) => P.pvFrames[id] || P.frames[id] || null;
const prodWinOpen = () => { const w = winByName['sanctuary-prod']; return !!(w && !w.closed); };
function openProduction(){
  if (volNo('setup')) return;
  const w = winByName['sanctuary-prod'];
  if (w && !w.closed) { w.focus(); return; }
  openWin('prod', 'sanctuary-prod', 'width=1440,height=900');
}
// a camera by id, by number in the camera list (1 = first) or by name
function camRef(x){
  if (x == null || x === '') return null;
  if (srcById(String(x))) return String(x);
  const n = +x; if (n >= 1 && db.cameras[n - 1]) return db.cameras[n - 1].id;   // numbers are cameras; layouts go by name
  const s = String(x).toLowerCase(); return [...db.cameras, ...db.layouts].find(c => c.name.toLowerCase() === s)?.id || null;
}
// what the Program screens show now
function prodApply(tr){
  const P = prodState(), cfg = prodCfg(), hold = cfg.fallback.mode === 'hold';
  if (P.program) P.lost = false;
  live.cams ||= {};
  for (const [k] of CAM_SCREENS) if (cfg.targets.includes(k))
    live.cams[k] = P.black ? {black: true, tr} : P.program && srcById(P.program)
      ? {camId: P.program, frame: P.frames[P.program] || null, tr, freeze: P.freeze, hold, mix: P.mix ? {camId: P.mix.camId, frame: pvFrame(P, P.mix.camId), a: P.mix.a} : null}
      : P.lost ? {lost: true, tr} : null;   // the camera stopped and nothing took its place (prodFail)
  broadcast(); renderCamBox();
}
function prodTake(tr){
  const P = prodState(), to = P.preview;
  if (!to || !srcById(to)) return toast('Choose a Preview camera first (click it, or press its number)');
  const nf = P.pvFrames[to]; delete P.pvFrames[to];
  if (to !== P.program) { P.prev = P.program; P.preview = P.program || to; P.program = to; }
  if (nf) P.frames[to] = nf;
  Object.assign(P, {black: false, freeze: false, mix: null});
  if (P.failed === to) P.failed = null;
  prodApply(tr);
}
function prodCmd(c){
  const P = prodState(), cfg = prodCfg(), auto = () => cfg.tr.mode === 'cut' ? {mode: 'cut', ms: 0} : {...cfg.tr};
  switch (c.cmd) {
    case 'preview': { const id = camRef(c.cam); if (id) { P.preview = id; broadcast(); } else toast(`There is no camera ${c.cam}`); break; }
    case 'cut': case 'auto': if (c.cam != null && c.cam !== '') { const id = camRef(c.cam); if (!id) return toast(`There is no camera ${c.cam}`); P.preview = id; }
      prodTake(c.cmd === 'cut' ? {mode: 'cut', ms: 0} : auto()); break;
    case 'tbar': { const a = Math.max(0, Math.min(1, +c.a || 0));
      if (!P.preview || P.preview === P.program || !P.program) { if (a >= .999) prodTake({mode: 'cut', ms: 0}); break; }
      if (a >= .999) { P.mix = null; prodTake({mode: 'cut', ms: 0}); }
      else { P.mix = a > 0 ? {camId: P.preview, a} : null; prodApply({mode: 'cut', ms: 0}); }
      break; }
    case 'black': P.black = c.on != null ? !!c.on : !P.black; P.mix = null; prodApply({mode: '', ms: cfg.tr.mode === 'cut' ? 0 : cfg.tr.ms || 800}); break;
    case 'freeze': P.freeze = c.on != null ? !!c.on : !P.freeze; prodApply(null); break;
    case 'previous': { if (!P.prev || !srcById(P.prev)) return toast('No previous camera yet');
      const to = P.prev; P.prev = P.program; P.program = to; Object.assign(P, {black: false, mix: null, freeze: false}); prodApply({mode: 'cut', ms: 0}); break; }
    case 'preset': { const id = camRef(c.cam) || P.preview || P.program, cam = camById(id); if (!cam) return;
      const k = c.preset; const p = k == null || k === '' || k === 'full' ? {z: 1, x: 0, y: 0}
        : (cam.presets || []).find((x, i) => x.id === k || String(i + 1) === String(k) || x.name.toLowerCase() === String(k).toLowerCase());
      if (!p) return toast(`${cam.name} has no preset “${k}”`);
      // which picture moves: the one asked for (on: 'pv' / 'pg'), else Preview if the camera is there, else Program
      const on = c.on === 'pg' || c.on === 'pv' ? c.on : id === P.preview ? 'pv' : 'pg', fr = {z: p.z, x: p.x, y: p.y};
      if (on === 'pv') P.pvFrames[id] = fr; else { P.frames[id] = fr; delete P.pvFrames[id]; }
      if (id === P.program && on === 'pg' || (P.mix && P.mix.camId === id)) prodApply(null); else { broadcast(); renderCamBox(); }
      break; }
    case 'targets': { const t = (c.targets || []).filter(k => CAM_SCREENS.some(s => s[0] === k));
      for (const k of cfg.targets) if (!t.includes(k) && live.cams) live.cams[k] = null;
      cfg.targets = t; save(); prodApply(null); break; }
    case 'scene': sceneRecall(c.scene, !!c.go && c.go !== '0' && c.go !== 'false'); break;
    case 'settings':
      if (c.tr) cfg.tr = {mode: PROD_TR.some(t => t[0] === c.tr.mode) ? c.tr.mode : 'mix', ms: Math.max(0, Math.min(5000, +c.tr.ms || 0))};
      if (c.fallback) cfg.fallback = {mode: PROD_FALLBACK.some(f => f[0] === c.fallback.mode) ? c.fallback.mode : 'backup', backup: camRef(c.fallback.backup) || '',
        media: mediaSrc('media:' + (c.fallback.media || '')) ? String(c.fallback.media) : ''};
      if ('simple' in c) cfg.simple = !!c.simple;
      save(); prodApply(null); break;
  }
}
// what the Production window needs: the cameras with their presets, the Preview / Program state and the settings
function prodPayload(){
  if (!prodWinOpen()) return null;
  return {cams: db.cameras.map(c => ({id: c.id, name: c.name, dev: camDev(c), presets: c.presets || []})),
    layouts: db.layouts.map(l => ({id: l.id, name: l.name, spec: srcOut(l.id).layout})),
    mix: mixCfg(), rec: recNow, privacy: !!live.privacy, privacyLock: !!live.privacyLock, recSize: recSizeCfg(), recWhat: recWhatCfg(),
    media: db.media.filter(m => m.type === 'image' || m.type === 'video').map(m => ({id: m.id, name: m.name})),
    scenes: db.scenes.map(s => ({id: s.id, name: s.name, src: s.src, frame: camById(s.src) ? s.frame || {z: 1, x: 0, y: 0} : null})), st: prodState(), cfg: prodCfg()};
}

/* When the Program camera stops (unplugged, switched off, a dropped NDI link), do what the church chose: switch to the
   backup camera, show the slides without a camera, hold the last picture, or fade to black. A camera that comes back
   is announced; switching back is left to the operator. The main window keeps a tiny hidden picture of the Program
   camera (and of a stopped one) to watch it. */
const prodWatchers = new Map();   // camId -> {el, bad}
function prodWatch(){
  if (!db || !live.prod) return;
  const P = live.prod, cfg = prodCfg(), onPg = prodCamsOf(P.program), want = new Set([...onPg, P.failed].filter(id => id && camById(id) && cfg.targets.length));
  for (const [id, w] of prodWatchers) if (!want.has(id)) { w.el.remove(); prodWatchers.delete(id); }
  for (const id of want) if (!prodWatchers.has(id)) { const el = camPicture(camDev(camById(id)), {label: false});
    el.style.cssText = 'position:fixed;left:-50px;top:0;width:16px;height:9px;opacity:0;pointer-events:none'; document.body.appendChild(el); prodWatchers.set(id, {el, bad: 0}); }
  for (const [id, w] of prodWatchers) { const h = camHealth(camDev(camById(id)));
    if (h.state === 'off' || (h.muted && Date.now() - h.muted > 3000)) w.bad++; else if (h.state === 'live') w.bad = 0;
    if (onPg.includes(id) && w.bad === 3 && P.failed !== id && !P.black) prodFail(id, h.error);
    if (id === P.failed && !onPg.includes(id) && h.state === 'live') { P.failed = null; toast(`📷 ${camById(id).name} is back. Take it again when you're ready.`); broadcast(); } }
}
// The Preview camera is opened ahead on the screens the Program goes to (1.46.3), so taking it never waits for it to start:
// {screen: [cameras]}. Each screen keeps them running unseen (camWarm in video/sources.js).
function prodWarm(){
  const P = live.prod, out = {}; if (!P || !db.settings.prod || !P.preview || P.preview === P.program) return out;
  const devs = prodCamsOf(P.preview).map(id => camDev(camById(id))); if (devs.length) for (const k of prodCfg().targets) out[k] = devs;
  return out;
}
// the cameras a source shows: a camera itself, or the cameras in a layout's boxes and behind them
function prodCamsOf(id){
  if (camById(id)) return [id];
  const l = layById(id); return l ? [...new Set([l.back, ...l.boxes.map(b => b.src)].filter(x => camById(x)))] : [];
}
// 1.46.3: nothing would take the place of a Program camera that stops: said in “Ready?” before the service. '' = all set
function prodNoBackup(){
  if (!db.settings.prod || !db.cameras.length) return ''; const cfg = prodCfg(), fb = cfg.fallback; if (!cfg.targets.includes('stream')) return '';
  const end = 'If the Program camera stops, the livestream shows the words without a camera.';
  if (fb.mode === 'backup') { const b = camById(fb.backup); if (!b) return 'No backup camera is chosen. ' + end;
    if (live.prod && live.prod.program === b.id) return `The backup camera (${b.name}) is the one on Program. If it stops, there is no other to switch to.`; }
  if (fb.mode === 'picture' && !mediaSrc('media:' + (fb.media || ''))) return 'No standby picture is chosen. ' + end;
  return '';
}
function prodFail(id, why){
  const P = live.prod, cfg = prodCfg(), c = camById(id), fb = cfg.fallback, b = camById(fb.backup), pic = mediaSrc('media:' + (fb.media || ''));
  P.failed = id;
  const inLay = layById(P.program) ? ` (in ${layById(P.program).name})` : '';
  let did = 'holding the last picture';
  if (fb.mode === 'backup' && b && !prodCamsOf(P.program).includes(b.id)) { P.prev = P.program; P.program = b.id; P.mix = null; did = `switched to ${b.name}`; prodApply({mode: 'cut', ms: 0}); }
  else if (fb.mode === 'picture' && pic) { P.prev = P.program; P.program = pic.id; P.mix = null; did = `showing ${pic.media.name}`; prodApply({mode: 'mix', ms: 600}); }
  else if (fb.mode === 'black') { P.black = true; did = 'faded to black'; prodApply({mode: '', ms: 600}); }
  else if (fb.mode === 'words' || fb.mode === 'backup' || fb.mode === 'picture') { P.prev = P.program; P.program = null; P.mix = null; P.lost = true;
    did = 'showing the slides without a camera' + (fb.mode === 'backup' && !b ? ' (no backup camera is chosen)' : ''); prodApply({mode: '', ms: 600}); }
  else broadcast();
  toast(`⚠ ${c.name}${inLay} stopped (${why}): ${did}`);
  host && host.log && host.log('warn', `production: ${c.name}${inLay} stopped (${why}); ${did}`);
}
if (VIEW === 'control') setInterval(prodWatch, 1000);
