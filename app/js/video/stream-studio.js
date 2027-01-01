"use strict";
/* --- The livestream's own graphics and safety controls, in the control window (1.41). -------------------------------
   What is on now is live.sg: {lt, black, screen, screenAt}; the settings are db.settings.sg (checked by sgClean).
   sgPayload() puts both into the live state as L.sg; output/stream-graphics.js decides what a livestream picture then
   shows. The room's screens never look at it. --- */
const sgCfg = () => db.settings.sg ||= sgClean(null);
const sgNow = () => live.sg ||= {lt: null, black: false, screen: '', screenAt: 0};
let sltTimer = null, sgRefS = {key: '', until: 0, parts: null}, sgRefT = null;
const sgScreenName = k => (SG_SCREENS.find(s => s[0] === k) || [])[1] || '';
function sgBg(mediaId, color){ const m = mediaId && mediaItem(mediaId); return m ? {kind: m.type === 'video' ? 'video' : 'image', mediaId: m.id, loop: true} : {kind: 'color', color: color || '#10131a'}; }
// one livestream screen, ready to draw: its words, background and countdown (to the schedule's start time, or minutes from when it was put on)
function sgScreenOut(k, at){
  const s = sgCfg().screens[k]; if (!s) return null; const text = [s.text, s.sub].filter(Boolean).join('\n');
  const cd = s.cd === 'service' && svc() && svc().start ? {mode: 'time', time: svc().start, atZero: 'end', endText: ' '} : s.cd === 'mins' ? {mode: 'mins', mins: s.mins, endAt: (at || Date.now()) + s.mins * 60000, atZero: 'end', endText: ' '} : null;
  return {id: k, bg: sgBg(s.mediaId, s.color), slide: {text, ...(cd ? {cd} : {})}, theme: {...theme(), align: 'center', valign: 'middle', hideText: false}, mute: s.mute}; }
function sgRefNow(){   // the Scripture reference of the live slide, for as long as the settings say
  const c = sgCfg(), sl = live.slides[live.index] || null, key = c.ref.on && sl && sl.ref ? `${live.itemId}:${live.index}:${sl.ref}` : '';
  if (key !== sgRefS.key) { clearTimeout(sgRefT); sgRefS = {key, until: key && c.ref.secs ? Date.now() + c.ref.secs * 1000 : 0, parts: key ? sgRefParts(sl.ref) : null};
    if (sgRefS.until) sgRefT = setTimeout(() => broadcast(), c.ref.secs * 1000 + 30); }
  if (!key || (sgRefS.until && Date.now() >= sgRefS.until)) return null;
  const st = c.lt || db.settings.ltStyle || {};
  return {l1: sgRefS.parts.l1, l2: c.ref.tr ? sgRefS.parts.l2 : '', pos: c.ref.pos, anim: c.ref.anim, style: {look: st.look, accent: st.accent, dark: st.dark, font: st.font}};
}
function sgPayload(){
  const c = sgCfg(), n = sgNow(), b = c.brand;
  return {words: c.words, roomLt: c.roomLt, alerts: c.alerts, ticker: c.ticker, trMs: c.trMs, obsFull: c.obsFull, obsTicker: c.obsTicker, black: !!n.black, screen: n.screen ? sgScreenOut(n.screen, n.screenAt) : null,
    lt: n.lt ? {l1: n.lt.l1, l2: n.lt.l2, n: n.lt.n, style: n.lt.style || c.lt || db.settings.ltStyle || {}} : null, ref: sgRefNow(),
    brand: b.on && (b.mediaId || b.text || db.settings.logoMediaId || db.settings.churchName) ? {mediaId: b.mediaId && mediaItem(b.mediaId) ? b.mediaId : b.text ? '' : db.settings.logoMediaId || '', text: b.text || (b.mediaId || db.settings.logoMediaId ? '' : db.settings.churchName), pos: b.pos, size: b.size, op: b.op, anim: b.anim, loop: b.loop} : null};
}
// is the stream's sound silenced by the livestream's black or a screen (privacy has its own)?
const sgMuted = () => { const n = sgNow(); return !!(n.black && sgCfg().blackMute !== false) || !!(n.screen && (sgCfg().screens[n.screen] || {}).mute); };
const sgLog = t => host && host.log && host.log('info', 'livestream: ' + t);
/* --- what an operator, a slide action, a timed cue or a control link can do --- */
function sltShow(l1, l2, secs, style){
  l1 = String(l1 || '').trim().slice(0, SG_MAX.l1); l2 = String(l2 || '').trim().slice(0, SG_MAX.l2); clearTimeout(sltTimer); if (!l1 && !l2) return sltHide();
  const lt = sgNow().lt = {l1, l2, n: Date.now(), ...(style ? {style} : {})}; broadcast(); renderStreamBox();
  if (secs > 0) sltTimer = setTimeout(() => { if (sgNow().lt === lt) sltHide(); }, secs * 1000); }
function sltHide(){ clearTimeout(sltTimer); if (!sgNow().lt) return; sgNow().lt = null; broadcast(); renderStreamBox(); }
function streamBlack(on){ const n = sgNow(); n.black = on == null ? !n.black : !!on; sgLog('black ' + (n.black ? 'on' : 'off')); broadcast(); renderStreamBox(); }
function streamScreen(k, on){
  const n = sgNow(); k = String(k || ''); if (k && !SG_SCREENS.some(s => s[0] === k)) return toast(`There is no livestream screen called “${k}”`);
  const to = !k ? '' : (on == null ? n.screen !== k : on) ? k : n.screen === k ? '' : n.screen; if (to === n.screen) return;
  n.screen = to; n.screenAt = Date.now(); sgLog(to ? `screen “${sgScreenName(to)}” on` : 'screen off');
  const s = to && sgCfg().screens[to]; if (s && s.obs) obsScene(s.obs); else if (!to) obsAuto(findItem(live.itemId), live.slides[live.index]);
  broadcast(); renderStreamBox(); }
function streamBrand(on){ const b = sgCfg().brand; b.on = on == null ? !b.on : !!on; savePart('sg'); broadcast(); renderStreamBox(); }
function streamRef(on){ const r = sgCfg().ref; r.on = on == null ? !r.on : !!on; sgRefS.key = ''; savePart('sg'); broadcast(); renderStreamBox(); }
// after a crash: what covered the livestream covers it again
function restoreStreamCover(){ const r = RECOVER_PREV; if (!r || r.clean || Date.now() - r.t > 6 * 3600e3 || !r.sg) return false;
  const n = sgNow(); n.black = r.sg.black === true; n.screen = SG_SCREENS.some(s => s[0] === r.sg.screen) ? r.sg.screen : ''; n.screenAt = +r.sg.screenAt || Date.now(); return n.black || !!n.screen; }

/* --- speakers: a name and a title, with a look of their own if wanted --- */
const speakers = () => db.sgSpeakers ||= [];
const speakerShow = (id, where, secs) => { const s = speakers().find(x => x.id === id); if (!s) return; where === 'room' ? ltShow(s.name, s.title, secs) : sltShow(s.name, s.title, secs, s.style); };

/* --- timed lower thirds: {id, on: 'item' | 'clock', itemId, after (s), time 'HH:MM', to: 'stream' | 'all', l1, l2, secs}, kept with the schedule.
   Each is shown once: an item's cue each time that item goes live, a clock's cue once a day, up to a minute late. --- */
const ltCues = () => (svc() && svc().ltCues) || [];
const ltCueDone = new Set();
function ltCueTick(){ const cues = ltCues(); if (!cues.length) return;
  if (ltCueDone.size > 500) ltCueDone.clear();
  for (const [c, key] of ltCuesDue(cues, {now: Date.now(), itemId: live.itemId, itemSince: live.itemSince || 0}, ltCueDone)) { ltCueDone.add(key); c.to === 'all' ? ltShow(c.l1, c.l2, c.secs) : sltShow(c.l1, c.l2, c.secs); } }
if (VIEW === 'control') setInterval(ltCueTick, 1000);

/* --- output presets: how the whole livestream is set up, under a name --- */
function streamPresetSave(name){ const st = db.settings, p = {id: uid(), name: sgLine(name, 60) || 'Preset', data: structuredClone({streamFull: st.streamFull === true, streamKey: st.streamKey, streamThemeId: st.streamThemeId, sg: sgCfg()}), obsPreset: obsCfg().preset || ''};
  db.sgPresets = sgCleanPresets([...(db.sgPresets || []).filter(x => x.name !== p.name), p]); st.sgPreset = db.sgPresets.at(-1).id; save(); return p.id; }
function streamPresetUse(id){ const p = (db.sgPresets || []).find(x => x.id === id); if (!p) return false; const d = structuredClone(p.data), st = db.settings;
  Object.assign(st, {streamFull: d.streamFull, streamKey: d.streamKey, sg: sgClean(d.sg), sgPreset: p.id}); if (db.themes.some(t => t.id === d.streamThemeId)) st.streamThemeId = d.streamThemeId;
  if (p.obsPreset) obsPresetUse(p.obsPreset); sgRefS.key = ''; save(); broadcast(); renderStreamBox(); return true; }

/* --- how the livestream is doing, from what the Stream window and OBS report --- */
function streamHealth(){
  const now = Date.now(), p = diag.perf.get('Stream Overlay'), pOk = p && now - p.at < 6000, win = winByName['sanctuary-stream'], open = !!(win && !win.closed) || pOk, m = diag.meters && now - diag.meters.at < 2500 ? diag.meters : null, mix = mixPayload();
  const pic = !open ? {lvl: 'off', t: 'Stream window closed'} : !pOk ? {lvl: 'warn', t: 'Stream window: not answering yet'} : p.hidden ? {lvl: 'warn', t: 'Stream window is minimised: it may stop drawing'} : p.fps < 20 ? {lvl: 'bad', t: `Picture: only ${p.fps} frames a second`} : {lvl: 'ok', t: `Picture: ${p.fps} frames a second`};
  const srcs = mix ? mix.sources : [], err = m ? Object.entries(m.st || {}).filter(([, s]) => s !== 'ok' && s !== 'opening') : [];
  const snd = !srcs.length ? {lvl: 'off', t: 'No sound sources in SanctuaryCue’s mixer'} : !m ? {lvl: 'warn', t: 'Sound: open the Stream window (the sound is mixed there)'} : mix.muted ? {lvl: 'warn', t: 'Sound: muted by privacy, black or a livestream screen'} : err.length ? {lvl: 'bad', t: `Sound: ${err.length} source${err.length === 1 ? ' is' : 's are'} not working (${err[0][1]})`} : m.lv.master <= -59 && Object.values(m.s || {}).every(x => x.sil >= 5) ? {lvl: 'warn', t: 'Sound: nothing is coming in'} : m.lv.master > -1 ? {lvl: 'warn', t: 'Sound: too loud, it is clipping'} : {lvl: 'ok', t: `Sound: ${Math.round(m.lv.master)} dB`};
  const o = OBSC.stream, ob = !obsCfg().on ? {lvl: 'off', t: 'OBS: not used'} : !OBSC.ok ? {lvl: 'bad', t: 'OBS: ' + (OBSC.err || 'not connected')} : !o || !o.on ? OBSC.alarm && !OBSC.alarm.seen ? {lvl: 'bad', t: `OBS: stopped streaming at ${obsAlarmTime(OBSC.alarm)}`} : {lvl: 'warn', t: 'OBS: connected, not streaming'}
    : o.wait ? {lvl: 'bad', t: 'OBS: lost the streaming service, trying again'} : o.lost > .05 || o.busy > .8 ? {lvl: 'bad', t: `OBS: the internet can’t keep up (${Math.round(o.lost * 100)} % of frames lost)`} : {lvl: 'ok', t: `OBS: streaming${o.kbps ? ` at ${(o.kbps / 1000).toFixed(1)} Mbit/s` : ''}`};
  return {pic, snd, obs: ob};
}
// Is the livestream ready? Used by its own list, and by the pre-service check. Nothing here changes anything.
async function streamReady(){
  const out = [], add = (lvl, text, fix) => out.push({lvl, text, fix}), h = streamHealth(), n = sgNow(), c = sgCfg();
  if (live.privacy) add('warn', `Stream privacy is ${live.privacyLock ? 'locked ' : ''}on: the livestream shows the privacy screen.`); if (n.black) add('warn', 'The livestream is black.', {label: 'Turn off', run: () => streamBlack(false)});
  if (n.screen) add('info', `The livestream shows “${sgScreenName(n.screen)}”.`, {label: 'Turn off', run: () => streamScreen('')}); if (live.outputOff) add('warn', 'Output is OFF: the livestream has no words or slides either.');
  const info = host && host.remoteInfo ? await host.remoteInfo().catch(() => null) : null, page = !!(info && info.obs), winOpen = h.pic.lvl !== 'off';
  if (page && info.obsClients) add('ok', `OBS shows SanctuaryCue’s Browser Source (${info.obsClients} connected).`); else if (page && !winOpen) add('bad', 'The OBS Browser Source is switched on, but nothing has it open. Is OBS running with the source in a scene?', {label: 'OBS setup…', run: openObsWizard});
  else if (!page && !winOpen) add('bad', 'Nothing is sending SanctuaryCue’s picture to the livestream: open the Stream window, or set up the OBS Browser Source.', {label: 'OBS setup…', run: openObsWizard});
  if (winOpen) add(h.pic.lvl === 'off' ? 'info' : h.pic.lvl, h.pic.t + '.');
  { const t = prodNoBackup(); if (t) add('warn', t, {label: 'Production…', run: openProduction}); }
  if (h.snd.lvl !== 'off') add(h.snd.lvl, h.snd.t + '.', {label: 'Mixer…', run: () => openMixer()}); else add('info', 'The livestream’s sound is not mixed in SanctuaryCue. Check it in OBS.');
  for (const a of await audioChecks()) if (a.lvl !== 'info') add(a.lvl, a.text, a.lvl === 'ok' ? null : {label: 'Mixer…', run: () => openMixer()});
  if (obsCfg().on) { add(OBSC.ok ? (h.obs.lvl === 'warn' ? 'info' : h.obs.lvl) : 'bad', h.obs.t + '.', OBSC.ok ? null : {label: 'OBS setup…', run: openObsWizard});
    if (OBSC.ok) { const miss = obsMissingScenes(); if (miss.length) add('bad', `OBS has no scene called ${miss.map(x => `“${x}”`).join(', ')}, which SanctuaryCue should switch to.`, {label: 'Scenes…', run: openObsSetup});
      if (OBSC.stats && OBSC.stats.free && OBSC.stats.free < 10240) add('warn', `OBS has only ${(OBSC.stats.free / 1024).toFixed(1)} GB free for recordings.`); } }
  if (!navigator.onLine) add('bad', 'This computer has no internet connection.'); else add('ok', 'This computer is connected to a network.');
  if (c.brand.on && c.brand.mediaId && !mediaItem(c.brand.mediaId)) add('warn', 'The picture chosen for the church’s branding isn’t in Media any more.', {label: 'Graphics…', run: () => openStreamStudio('brand')});
  for (const [k, name] of SG_SCREENS) if (c.screens[k].mediaId && !mediaItem(c.screens[k].mediaId)) add('warn', `The background of the livestream screen “${name}” isn’t in Media any more.`, {label: 'Screens…', run: () => openStreamStudio('screens')});
  return out;
}
const READY_ICON = {bad: '✕', warn: '!', ok: '✓', info: 'i'};
function readyListHTML(l){ return `<ul class="pf">${l.map((x, i) => `<li class="${x.lvl}"><span class="i" aria-hidden="true">${READY_ICON[x.lvl]}</span><span class="grow">${esc(x.text)}</span>${x.fix ? `<button class="sm" data-rfix="${i}">${esc(x.fix.label)}</button>` : ''}</li>`).join('')}</ul>`; }
async function openStreamReady(){
  const m = modal('Is the livestream ready?', '<div id="srB"><p class="muted">Checking…</p></div>'), b = $('#srB', m);
  const run = async () => { const l = await streamReady(), bad = l.filter(x => x.lvl === 'bad').length, warn = l.filter(x => x.lvl === 'warn').length; if (!b.isConnected) return;
    b.innerHTML = `<p class="pfsum ${bad ? 'bad' : warn ? 'warn' : 'ok'}">${bad ? `✕ ${bad} thing${bad === 1 ? '' : 's'} to fix` : warn ? `! Ready, with ${warn} thing${warn === 1 ? '' : 's'} to look at` : '✓ Ready'}</p>${readyListHTML(l.sort((a, c) => 'bwoi'.indexOf(a.lvl[0]) - 'bwoi'.indexOf(c.lvl[0])))}<button class="sm" id="srA">↻ Check again</button>
      <p class="muted">SanctuaryCue can’t see what reaches YouTube or Facebook: watch the stream itself on a phone before the service.</p>`;
    $('#srA', b).onclick = run; b.querySelectorAll('[data-rfix]').forEach(x => x.onclick = () => { m.classList.remove('open'); l[+x.dataset.rfix].fix.run(); }); };
  run();
}

/* --- the Livestream box on the right --- */
function streamBoxHTML(){ return `<div class="box" data-panel="strm"><h3><span>Livestream</span><span class="row" style="gap:4px"><button class="sm" id="stMix" title="Sound for the livestream: desk, microphones, levels, headphones">🎚 Mixer</button><button class="sm" id="stReady" title="Go through everything the livestream needs">✓ Ready?</button><button class="sm" id="stSet" title="Lower thirds, Scripture reference, branding, screens, timed graphics, presets">🎨 Graphics…</button></span></h3>
  <div id="stHealth" class="sthealth"></div>
  <div class="row" style="margin-top:6px"><button id="stBlack" class="grow" title="Make only the livestream black, at once. The room is not touched">■ Stream black</button><button id="stScrOff" title="Take the livestream screen off">Back to the service</button></div>
  <div class="stscr" id="stScr">${SG_SCREENS.map(([k, n]) => `<button class="sm" data-sts="${k}">${n}</button>`).join('')}</div>
  <div class="row" style="margin-top:6px"><select id="stSpk" class="grow" aria-label="Speaker"></select><button class="sm" id="stSpkShow" title="Show this name on the livestream only">Show</button><button class="sm" id="stLtHide">Hide</button></div>
  <div class="row" style="margin-top:6px"><label class="chk grow"><input type="checkbox" id="stRef"> Scripture reference</label><label class="chk"><input type="checkbox" id="stBrand"> Church branding</label></div>
  <div id="stObs"></div></div>`; }
function wireStreamBox(){
  if (!$('#stBlack')) return;
  $('#stReady').onclick = openStreamReady; $('#stMix').onclick = () => openMixer(); $('#stSet').onclick = () => openStreamStudio(); $('#stBlack').onclick = () => streamBlack(); $('#stScrOff').onclick = () => streamScreen('');
  document.querySelectorAll('[data-sts]').forEach(b => b.onclick = () => streamScreen(b.dataset.sts));
  $('#stSpkShow').onclick = () => { const v = $('#stSpk').value; if (v === '') return sltShow($('#ltL1').value, $('#ltL2').value, +$('#ltDur').value); speakerShow(v, 'stream', +$('#ltDur').value); };
  $('#stLtHide').onclick = sltHide; $('#stRef').onchange = e => streamRef(e.target.checked); $('#stBrand').onchange = e => streamBrand(e.target.checked);
  setInterval(() => { if (!document.hidden) streamHealthDraw(); }, 2000); renderStreamBox();
}
function streamHealthDraw(){ const el = $('#stHealth'); if (!el || el.closest('.phidden')) return; const h = streamHealth(), t = [h.pic, h.snd, h.obs].filter(x => x.lvl !== 'off').map(x => `<div class="sth ${x.lvl}">${esc(x.t)}</div>`).join('') || '<div class="sth off">Not in use: 📡 Stream Overlay sets it up</div>'; if (el._t !== t) { el._t = t; el.innerHTML = t; } }
function renderStreamBox(){
  if (VIEW !== 'control' || !$('#stBlack')) return; const n = sgNow(), c = sgCfg();
  const b = $('#stBlack'); b.classList.toggle('on', n.black); b.textContent = n.black ? '■ STREAM IS BLACK' : '■ Stream black'; b.setAttribute('aria-pressed', n.black);
  document.querySelectorAll('[data-sts]').forEach(x => { const on = x.dataset.sts === n.screen; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); $('#stScrOff').disabled = !n.screen;
  const s = $('#stSpk'), v = s.value, k = JSON.stringify(speakers().map(x => [x.id, x.name, x.title])); if (s._k !== k) { s._k = k; s.innerHTML = `<option value="">The two lines in “Lower third”</option>` + speakers().map(x => `<option value="${x.id}">${esc([x.name, x.title].filter(Boolean).join(' · '))}</option>`).join(''); if ([...s.options].some(o => o.value === v)) s.value = v; }
  $('#stSpkShow').classList.toggle('on', !!n.lt); $('#stRef').checked = c.ref.on; $('#stBrand').checked = c.brand.on; streamHealthDraw(); renderObsStrip();
}
