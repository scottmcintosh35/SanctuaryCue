"use strict";
/* --- live output plumbing --- */
const outWins = new Set();
function send(msg){ try { bc && bc.postMessage(msg); } catch {} for (const w of outWins) { if (w.closed) outWins.delete(w); else try { w.postMessage(msg, '*'); } catch {} } }
// a file was replaced or deleted: the screens and the OBS page let go of the old one
function sendForget(id){ if (host && host.obsMediaForget) host.obsMediaForget(String(id)); send({type: 'forget', id}); }
function vidPayload(){ const b = live.bg;
  if (!b || b.kind !== 'video') { live.vid = null; return null; }
  const k = JSON.stringify(b); if (!live.vid || live.vid.k !== k) live.vid = {k, muted: !b.audio, paused: false};
  return {muted: live.vid.muted, paused: live.vid.paused, vol: db.settings.videoVol ?? 1, ...(live.vid.seek ? {seek: live.vid.seek} : {})}; }
const vidCmd = (cmd, val) => { if (live.vid && cmd === 'seek') live.vid.seek = {n: (live.vid.seek ? live.vid.seek.n : 0) + 1, t: +val || 0}; if (cmd !== 'get') setTimeout(() => pushObs()); send({type: 'vid', cmd, val}); return previewStage && previewStage.vid(cmd, val); };
const fmtVT = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function renderVidBar(){
  const bar = $('#vidBar'); if (!bar) return;
  const on = live.bg && live.bg.kind === 'video' && !live.clearBg; bar.hidden = !on; if (!on) return; vidPayload();
  if (!bar.firstChild) {
    bar.innerHTML = `<div class="row"><span class="muted" style="font-size:11px;letter-spacing:.08em">VIDEO</span><button id="vbPlay" class="sm" title="Pause or play the video on every screen"></button><button id="vbRe" class="sm" title="Start the video again from the beginning">⏮</button><span id="vbTime" class="grow" style="text-align:right"></span></div>
      <input type="range" id="vbSeek" min="0" max="1000" value="0" title="Drag to jump to a point in the video">
      <div class="row"><button id="vbMute" class="sm"></button><input type="range" id="vbVol" min="0" max="100" class="grow" title="Video volume (on the Output screen)"></div>`;
    $('#vbPlay').onclick = () => { const v = vidCmd('get'); const play = !v || v.paused || v.ended; live.vid.paused = !play; vidCmd(play ? 'play' : 'pause'); tickVidBar(); };
    $('#vbRe').onclick = () => { vidCmd('seek', 0); live.vid.paused = false; vidCmd('play'); tickVidBar(); };
    const sk = $('#vbSeek'); sk.oninput = () => { sk._drag = true; const v = vidCmd('get'); if (v && v.duration) $('#vbTime').textContent = fmtVT(sk.value / 1000 * v.duration) + ' / ' + fmtVT(v.duration); };
    sk.onchange = () => { const v = vidCmd('get'); sk._drag = false; if (v && v.duration) vidCmd('seek', sk.value / 1000 * v.duration); };
    $('#vbMute').onclick = () => { live.vid.muted = !live.vid.muted; vidCmd('sound', {muted: live.vid.muted}); renderVidBar();
      toast(live.vid.muted ? 'Video sound off' : 'Video sound on: it plays from the Output screen'); };
    const vol = $('#vbVol'); vol.oninput = () => { db.settings.videoVol = vol.value / 100; if (live.vid.muted && vol.value > 0) { live.vid.muted = false; renderVidBar(); }
      vidCmd('sound', {vol: db.settings.videoVol, muted: live.vid.muted}); };
    vol.onchange = () => save();
  }
  $('#vbMute').textContent = live.vid.muted ? '🔇' : '🔊';
  $('#vbMute').title = live.vid.muted ? 'Sound is off: click to play the video sound through the Output screen' : 'Sound is on (from the Output screen): click to mute';
  $('#vbVol').value = Math.round((db.settings.videoVol ?? 1) * 100); tickVidBar();
}
function tickVidBar(){
  const bar = $('#vidBar'); if (!bar || bar.hidden || !previewStage) return;
  const v = previewStage.vid('get'), sk = $('#vbSeek');
  $('#vbPlay').textContent = v && !v.paused && !v.ended ? '⏸' : '▶';
  if (v && !sk._drag) { sk.value = v.duration ? Math.round(v.currentTime / v.duration * 1000) : 0; $('#vbTime').textContent = fmtVT(v.currentTime) + (v.duration ? ' / ' + fmtVT(v.duration) : ''); }
}
if (VIEW === 'control') setInterval(tickVidBar, 300);
function livePayload(){
  const it = findItem(live.itemId), sl = live.slides[live.index] || null;
  const np = live.itemId ? nextPos(live.itemId, live.index, 1) : null; const nx = slideAt(np);
  const next = nx ? (nx.blank ? {label: 'Blank', text: '(blank screen)'} : nx.text || nx.vis ? nx : {label: itemTitle(findItem(np.itemId)), text: ''}) : null;   // 1.39: a visual slide with no words is still the next slide
  const brand = {mediaId: db.settings.logoMediaId, text: db.settings.churchName};
  const sc = db.settings.screens;
  return {vid: vidPayload(), outputOff: live.outputOff, slide: sl && sl.cd ? {...sl, cd: {...sl.cd, endAt: live.cdEnd}} : sl, next, theme: itemTheme(it), bg: live.bg, clearText: live.clearText, clearBg: live.clearBg, black: live.black,
    message: live.message, ticker: live.ticker, stageMsg: live.stageMsg, notes: live.notesOn && notesDoc() ? {...notesDoc(), page: live.notesPage} : null, timer: live.timer, transition: sl && sl.tr ? pdTrMs(sl.tr) : it ? itemTransition(it) : +db.settings.transition || 0, trMode: sl && sl.tr ? pdTrMode(sl.tr) : it ? itemTrMode(it) : '',
    aspect: docOf(it)?.aspect || sc.output.aspect, screens: sc, altTheme: sc.alt.themeId ? theme(sc.alt.themeId) : null, outs: outsPayload(),
    itemTitle: it ? itemTitle(it) : '', nextTitle: np ? itemTitle(findItem(np.itemId)) : '', songInfo: it && it.type === 'song' ? songInfoText(it) : '',
    logo: {show: live.logo, ...brand}, bug: {show: live.bug, ...brand},
    stream: {full: db.settings.streamFull === true, key: db.settings.streamKey || '#00b140', theme: theme(db.settings.streamThemeId || 'lower')}, altOwn: altPayload(), cams: camPayload(), warm: prodWarm(), prod: prodPayload(), privacy: privacyPayload(), recSize: recSizeCfg(), mix: mixPayload(), plan: planNow(), lt: live.lt ? {...live.lt, style: db.settings.ltStyle || {}} : null,
    sg: sgPayload(), pk: (live.itemId || '') + ':' + live.index, lays: slLivePayload()};   // 1.38: the published screen layouts the outputs use
}
/* --- 1.37.1: what every screen is sent, and what only the confidence monitors are sent ---
   The live state goes to every screen (BroadcastChannel, and postMessage to the windows the console opened) without
   the platform's private parts: sermon notes, stage messages and PowerPoint speaker notes. Those go to the main
   process (privatePayload), which sends each confidence output only its own entry (desktop/windows.js routePrivate).
   The console's own preview, the Display Manager's preview and the phone remote are the operator's and are unchanged. */
// (outPublicLive and outPrivatePayload are in outputs.js, unit tested)
const publicLive = p => outPublicLive(p);
const privatePayload = p => outPrivatePayload(p, db.settings.screens, db.outputs);
let privLast = '';
function pushPrivate(p, force){
  if (VIEW !== 'control' || !host || !host.privateState) return;
  const r = privatePayload(p), j = JSON.stringify(r); if (!force && j === privLast) return;
  privLast = j; host.privateState(r);
}
function sendLive(p, force){ send({type: 'live', live: publicLive(p)}); pushPrivate(p, force); }
// What the church's own outputs that are switched on need to draw themselves (1.37, outputs.js outRender).
function outsPayload(){
  const r = {};
  for (const o of db.outputs || []) if (!o.builtin && o.enabled) r[o.id] = outRender(o, o.themeId ? theme(o.themeId) : null, o.kind === 'audience' ? outOwnPayload(o) : null);
  return r;
}
let previewStage, cueStage;
function broadcast(){ rememberLive(); const p = livePayload(); sendLive(p); previewStage && previewStage.render(p); if (REHEARSAL) rhLive(p); renderRightState(); renderCue(); pushRemote(); pushObs(p); }
// OBS Browser Source overlay: only the lower-third words travel over the network (no notes, no pictures).
let OBS_ON = false, obsLast = '';
function pushObs(p){
  if (!OBS_ON || !host || !host.obsLive || VIEW !== 'control') return;
  // from the public payload (1.37.1): before, the live slide's PowerPoint speaker notes travelled with it to the OBS page
  p = outPublicLive(p || livePayload());
  const s = JSON.stringify(obsPayload(p));
  if (s !== obsLast) { obsLast = s; host.obsLive(s); }
}
// 1.41: what the OBS page is sent. Words only (as before), or the full service with its pictures and videos, which the
// page then gets from SanctuaryCue's web server. While privacy is on it is sent nothing of the service at all.
function obsPayload(p){
  // Its picture from Media stays away: the web server gives out no media at all while privacy is on.
  if (p.privacy) return {privacy: p.sg && p.sg.obsFull ? {text: p.privacy.text, theme: p.privacy.theme, bg: p.privacy.bg && p.privacy.bg.kind === 'color' ? p.privacy.bg : {kind: 'color', color: '#10131a'}} : {}, obsFull: !!(p.sg && p.sg.obsFull), stream: {key: p.stream.key}, transition: p.transition, timer: {showOnOutput: false}, logo: {}, bug: {}};
  const cam = p.cams && p.cams.stream, camOn = !!(cam && (cam.dev || cam.layout || cam.black)), full = !!(p.sg && p.sg.obsFull);
  const slide = p.slide ? {...p.slide, media: undefined, ...(full && !camOn ? {} : {foot: '', vis: undefined})} : null;
  const r = {outputOff: p.outputOff, black: p.black, clearText: p.clearText, slide, theme: p.theme, transition: p.transition, trMode: p.trMode, message: p.message, ticker: full || (p.sg && p.sg.obsTicker) ? p.ticker : null, lt: p.lt,
    timer: {showOnOutput: false}, stream: {key: p.stream.key, theme: p.stream.theme}, logo: {}, bug: {}, privacy: null, sg: p.sg, obsFull: full, camOn};
  return full && !camOn ? {...r, aspect: p.aspect, bg: p.bg, clearBg: p.clearBg, vid: p.vid, logo: p.logo, bug: p.bug, timer: p.timer} : r;
}
// The web server asks for a picture or video the OBS page shows: sent in pieces, one at a time, so a big video never
// sits in memory whole. It stops when the server no longer wants it (privacy, or something else is on).
const OBS_PIECE = 4 * 1048576, obsSending = new Map();   // id → the request being answered (1.46.1: asked again, the earlier answer stops)
async function obsSendMedia(id, token = 0){
  obsSending.set(id, token); const mine = () => obsSending.get(id) === token;
  try { const b = await idb.get(id), type = b && b.type || (mediaItem(id) || {}).mime || ''; if (!mine()) return;
    if (!b || !b.size) return void await host.obsMediaPiece(id, 0, '', new Uint8Array(0), true, token, 0);
    for (let at = 0, n = 0; at < b.size && mine(); at += OBS_PIECE, n++) { const bytes = new Uint8Array(await b.slice(at, at + OBS_PIECE).arrayBuffer());
      if (!mine() || !await host.obsMediaPiece(id, n, type, bytes, at + OBS_PIECE >= b.size, token, b.size)) return; } }
  catch (e) { host.log?.('warn', 'a picture or video could not be sent to OBS: ' + (e && e.message || e)); }
  finally { if (mine()) obsSending.delete(id); }
}
if (VIEW === 'control' && host && host.onObsMediaNeed) host.onObsMediaNeed((id, token) => obsSendMedia(String(id), +token || 0));
if (VIEW === 'control' && host && host.onObsMediaProblem) host.onObsMediaProblem(p => { const m = p && mediaItem(p.id); toast(`“${m ? m.name : 'A picture or video'}” is not shown in OBS’s Browser Source: ${p && p.why || 'it could not be sent'}. The livestream carries on without it.`); });
// 1.46: when a file was last shown or played (saved with the next change)
function mediaUsed(id){ const m = mediaItem(id) || audioItem(id); if (m && !REHEARSAL && Date.now() - (m.used || 0) > 60000) m.used = Date.now(); }
const opMediaCache = {};
async function opMediaURL(id){ if (!id) return null; if (opMediaCache[id]) return urlTouch(opMediaCache, id); const b = await idb.get(id); if (!b) return null;
  if (!opMediaCache[id]) { opMediaCache[id] = URL.createObjectURL(b); urlTrim(opMediaCache, 150, [typeof AP !== 'undefined' && AP.el ? AP.el.getAttribute('src') : '']); } return opMediaCache[id]; }
function onReceiverMsg(d){
  if (d.type === 'perf' || d.type === 'meters') return diagMsg(d);
  if (d.type === 'mixTest') return void (mxTestMix.done && d.blob && mxTestMix.done(d.blob));
  if (d.type === 'hello') { sendLive(livePayload(), true); rememberLive(); }   // (a screen opened: a crash brings it back)
  else if (d.type === 'need') idb.get(d.id).then(blob => send({type:'media', id:d.id, blob}));
  else if (d.type === 'ytInfo') onYtInfo(d.info || {});
  else if (d.type === 'notesPages') { live.notesPages = Math.max(1, +d.n || 1); if (live.notesPage > live.notesPages - 1) { live.notesPage = live.notesPages - 1; broadcast(); } else { renderNotesBox(); pushRemote(); } }
  else if (d.type === 'prod') { if (d.cmd === 'cameras') openCameras(); else if (d.cmd === 'mixer') { window.focus(); openMixer(); } else if (d.cmd === 'mix') mixCmd(d); else if (d.cmd === 'privacy') privacySet(d.on, 'prod'); else if (d.cmd === 'privacySetup') openPrivacy();
    else if (d.cmd === 'rec') recSet(d.on); else if (d.cmd === 'recFolder') host && host.recFolder && host.recFolder(); else if (d.cmd === 'diag') openDiagnostics(); else if (d.cmd === 'recWhat') { db.settings.recWhat = REC_WHAT.some(r => r[0] === d.what) ? d.what : 'stream'; save(); broadcast(); } else if (d.cmd === 'recSize') { db.settings.recSize = REC_SIZES.some(r => r[0] === d.size) ? d.size : '1080'; save(); broadcast(); } else if (d.cmd === 'layouts') openLayouts(d.id); else if (d.cmd === 'sceneEdit') openScene(d.id); else prodCmd(d); }
  else if (d.type === 'key') handleKey({key:d.key, preventDefault(){}, target:document.body});
}

/* --- going live --- */
function goLive(itemId, index, o = {}){   // o.noAuto: no slide timer (1.39: a visual deck that went back to its first slide at the end)
  const it = findItem(itemId); if (!it) return; const wasAt = live.itemId + ':' + live.index, cleared = !!live.cleared;
  if (it.type === 'audio') { playAudio(it.audioId, {restart: true, loop: !!it.loop}); ui.selItemId = it.id; renderService(); renderSlides(); return; }
  const slides = slidesFor(it); if (!slides.length) return;
  index = Math.max(0, Math.min(index, slides.length - 1));
  if (it.type === 'media' || it.type === 'audio') mediaUsed(it.mediaId || it.audioId);
  if (it.type === 'presentation') { const p = pres(it.presId); if (p && Date.now() - (p.usedAt || 0) > 60000) p.usedAt = Date.now(); }   // 1.39: Recent
  if (pdOpen()) setTimeout(pdStateLine);   // 1.39: the designer says whether its presentation is on the screens
  if (live.itemId !== itemId) { live.itemSince = Date.now(); planStart(itemId); armStop(it); if (live.ticker && live.ticker.auto && live.itemId && live.ticker.itemId !== itemId) live.ticker = null; }
  live.itemId = itemId; live.slides = slides; live.index = index; live.pdStale = null;
  live.clearText = false; live.black = false; live.logo = false; live.cleared = false;
  const sl = slides[index];
  if (sl.cd) { live.cdEnd = sl.cd.mode === 'time' ? (REHEARSAL ? rhCountdown(cdTarget(sl.cd)) : cdTarget(sl.cd)) : Date.now() + sl.cd.mins * 60000; live.cdItem = itemId; live.cdDone = false; }
  // a PowerPoint slide picture is the slide itself, not a background: leaving the deck brings back what was behind it
  if (live.bg.deck && !(sl.media && sl.media.deck)) live.bg = live.deckPrev || {kind:'none'};
  if (live.bg.kind === 'youtube' && !sl.yt) live.bg = live.prevBg || {kind:'none'};
  if (sl.yt) { if (live.bg.kind !== 'youtube') live.prevBg = live.bg; live.bg = {kind:'youtube', ...sl.yt, n: Date.now()}; live.clearBg = false; Object.assign(ytS, {state: -1, t: 0, d: 0, muted: false, error: null}); }
  else if (sl.media) { if (sl.media.deck && !live.bg.deck) live.deckPrev = live.bg;
    live.bg = {kind: sl.media.type, mediaId: sl.media.id, ...(sl.media.fit ? {fit: sl.media.fit} : {}), ...(sl.media.deck ? {deck: true} : {}), loop: sl.media.type === 'video' ? (it.type === 'playlist' ? !sl.media.dur : it.loop !== false) : true, audio: !!it.audio}; live.clearBg = false; }
  else if (it.bgMediaId) { const m = mediaItem(it.bgMediaId); if (m) { live.bg = {kind:m.type, mediaId:m.id}; live.clearBg = false; } }
  else if (themeBg(it)) { live.bg = {...themeBg(it)}; live.clearBg = false; }
  if (it.type === 'song') logSongUse(song(it.songId));
  if (it.type === 'playlist' && index === 0) probePlaylist(it);
  ui.cue = db.settings.reviewMode ? nextPos(itemId, index, 1) : null;
  ui.selItemId = itemId; broadcast(); renderService(); renderSlides();
  document.querySelector('.slide.live')?.scrollIntoView({block:'nearest', behavior:'smooth'});
  if (o.noAuto) { clearTimeout(autoT); autoT = null; live.autoEnd = 0; } else scheduleAuto(it, index);
  if (wasAt !== itemId + ':' + index) { const ran = runSlideActions(it, index); if (!ran.obs) obsAuto(it, sl); }
  else if (cleared) obsAuto(it, sl);   // 1.41: the same slide again after Clear: OBS leaves its “cleared” scene too
}
/* Slide timing: items set to advance automatically keep going while they are live. */
let autoT = null;
/* How long the slide at index stays up before advancing, and whether the item loops. */
function autoPlan(it, index){
  if (it && it.type === 'playlist') { const sl = slidesFor(it)[index]; if (!sl) return null;
    const secs = sl.media.type === 'video' && sl.media.dur ? Math.max(1, sl.media.dur) : Math.max(1, +it.secs || 8); return {secs, loop: it.loop !== false}; }
  const d = docOf(it); if (!d) return null;
  if (d.kind === 'visual') {   // 1.39: each slide's own time (or the deck's); after the last: stop, loop, or back to the first and stop
    const sl = slidesFor(it)[index], secs = sl ? +sl.adv || 0 : 0, end = ((PD_PUB.get(d.id) || {}).defaults || {}).end || 'stop';
    return secs > 0 ? {secs, loop: end === 'loop', first: end === 'first'} : null; }
  if (d.pptx) { const m = d.pptx.mode ?? 'ppt', secs = +((d.pptx.per || {})[index] || 0) || (m === 'off' ? 0 : m === 'ppt' ? +(d.pptx.slides[index]?.adv || 0) : +m);
    return secs > 0 ? {secs, loop: !!d.pptx.loop} : null; }
  const tm = d.timing || {}, secs = +(tm.per && tm.per[index]) || +tm.auto || 0; return secs > 0 ? {secs, loop: !!(tm.loop || d.loop)} : null;
}
function scheduleAuto(it, index, left){   // left: seconds, when it isn't the slide's own time (1.43: the rehearsal skips waiting)
  clearTimeout(autoT); autoT = null; live.autoEnd = 0;
  const plan = autoPlan(it, index); if (!plan) return; const secs = left || plan.secs;
  live.autoEnd = Date.now() + secs * 1000;
  autoT = setTimeout(() => {
    if (live.itemId !== it.id || live.index !== index) return;
    if (live.clearText || live.black) return scheduleAuto(it, index);   // paused while cleared
    const n = slidesFor(it).length;
    if (index + 1 < n) goLive(it.id, index + 1); else if (plan.loop) goLive(it.id, 0); else if (plan.first) goLive(it.id, 0, {noAuto: true});
  }, secs * 1000);
}
function step(dir){
  if (live.itemId && live.slides.length) { const p = pdStalePos(dir) || nextPos(live.itemId, live.index, dir); if (p) goLive(p.itemId, p.index); }
  else if (ui.selItemId) goLive(ui.selItemId, 0);
}
function cuePos(){ return ui.cue || (live.itemId ? nextPos(live.itemId, live.index, 1) : (ui.selItemId ? {itemId: ui.selItemId, index: 0} : null)); }
function take(){ const p = cuePos(); if (p) goLive(p.itemId, p.index); }
function handleKey(e){
  const tg = e.target, inField = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
  if (volOn() && (e.ctrlKey || e.metaKey) && /^[zyk]$/i.test(e.key)) { e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !inField && /^[zy]$/i.test(e.key)) { e.preventDefault(); return undoRedo(e.key.toLowerCase() === 'y' || e.shiftKey ? 1 : -1); }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K') && !$('#editor')?.classList.contains('open')) { e.preventDefault(); return openQuickSearch(); }
  if (inField || e.defaultPrevented) return;
  if (hymnKey(e)) return;
  if ($('#modal')?.classList.contains('open') || $('#editor')?.classList.contains('open') || $('#studio')?.classList.contains('open')) return;
  const k = e.key;
  if (k === 'ArrowRight' || k === 'ArrowDown' || k === ' ' || k === 'PageDown') { e.preventDefault(); step(1); }
  else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); step(-1); }
  else if (k === 'Enter') { e.preventDefault(); take(); }
  else if (k === 'Escape' || k === 'F1') { e.preventDefault(); clearAll(); }
  else if (k === 'F2') { e.preventDefault(); toggle('clearText'); }
  else if (k === 'F3') { e.preventDefault(); toggle('clearBg'); }
  else if (k === 'F4') { e.preventDefault(); toggle('logo'); }
  else if (k === 'F6') { e.preventDefault(); toggle('bug'); }
  else if (k === 'b' || k === 'B' || k === '.') toggle('black');
  else if (k === 't' || k === 'T') { if (!volNo('timer')) timerToggle(); }
  else if (k === 'n' || k === 'N') { if (!volNo('notes')) notesShow(!live.notesOn); }
  else if (k === ']') { if (volMay('notes')) notesPage(1); }
  else if (k === '[') { if (volMay('notes')) notesPage(-1); }
  else if (k === '?') openHelp();
}
function toggle(key){ live[key] = !live[key]; broadcast(); }
function toggleOutput(){ live.outputOff = !live.outputOff; broadcast(); toast(live.outputOff ? 'Output OFF: the audience screens show black. You can keep preparing slides.' : 'Output ON'); }
function clearAll(){ live.cleared = true; live.clearText = true; live.clearBg = true; live.message = ''; clearTimeout(ltTimer); live.lt = null; live.logo = false; live.black = false; $('#msgIn') && ($('#msgIn').value = ''); broadcast(); obsAuto(null); }
function setTransition(ms){ db.settings.transition = ms; save(); renderRightState(); }

/* --- CCLI usage log --- */
// Every day a song is shown is remembered for good (the CCLI log can be cleared after a report).
function songUse(id){ const l = (db.songUse && db.songUse[id]) || []; return {count: l.length, last: l.length ? l[l.length - 1] : '', dates: l}; }
function agoText(iso){ if (!iso) return 'never'; const days = Math.round((dayOf(isoDay(new Date())) - dayOf(iso)) / 864e5);
  if (days <= 0) return 'today'; if (days === 1) return 'yesterday'; if (days < 14) return `${days} days ago`; if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 365) return `${Math.round(days / 30.4)} months ago`; const y = Math.floor(days / 365); return y === 1 ? 'over a year ago' : `over ${y} years ago`; }
function logSongUse(s){
  if (!s) return; let noted = false; const today = isoDay(new Date()), u = (db.songUse ||= {})[s.id] ||= [];
  if (!u.includes(today)) { u.push(today); u.sort(); noted = true; }
  const d = new Date().toISOString().slice(0, 10);
  if (!db.ccliLog.some(x => x.date === d && x.songId === s.id)) { db.ccliLog.push({date: d, songId: s.id, title: s.title, author: s.author || '', ccli: s.ccli || ''}); noted = true; }
  if (noted) savePart('songUse', 'ccliLog');
}
function exportCcli(){
  const rows = [['Date','Title','Author','CCLI Song #'], ...db.ccliLog.map(x => [x.date, x.title, x.author, x.ccli])];
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\r\n');
  download(`ccli-usage-${new Date().toISOString().slice(0,10)}.csv`, csv, 'text/csv');
}
function download(name, text, type){ const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

/* --- alerts --- */
let msgTimer = null;
function showMessage(text, secs){
  clearTimeout(msgTimer); live.message = text; broadcast();
  if (text && secs > 0) msgTimer = setTimeout(() => { live.message = ''; broadcast(); }, secs * 1000);
}

/* --- timer --- */
function timerToggle(){ const t = live.timer; if (t.running) { t.remaining = (t.endAt - Date.now())/1000; t.running = false; } else { t.endAt = Date.now() + t.remaining*1000; t.running = true; } broadcast(); }
function timerSet(sec){ Object.assign(live.timer, {remaining: sec, running: false, endAt: null}); broadcast(); }
function timerToTime(hhmm){ const [h, m] = hhmm.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); if (d < new Date()) d.setDate(d.getDate()+1);
  Object.assign(live.timer, {endAt: +d, running: true, remaining: (d - Date.now())/1000}); broadcast(); }

