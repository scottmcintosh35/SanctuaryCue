"use strict";
/* --- rehearsal (1.43): the bar, the clock, the log and the report of the rehearsal window, and the console's side of it.
   How it is kept away from the screens: rehearsal/guard.js. --- */
/* ---- in the console ---- */
let rhBC = null;
function rhListen(){
  if (rhBC || REHEARSAL || !('BroadcastChannel' in window)) return; rhBC = new BroadcastChannel('sanctuary-rehearsal');
  rhBC.onmessage = e => { const d = e.data; if (!d || typeof d !== 'object') return;
    if (d.type === 'hello') rhBC.postMessage({type: 'obs', ok: OBSC.ok, scenes: OBSC.ok ? OBSC.scenes.slice(0, 500) : null});
    else if (d.type === 'trained') trainKeep(d.id);
    else if (d.type === 'times') rhTakeTimes(d); };
}
async function openRehearsal(){
  if (!host || !host.rehearsalOpen) return toast('Rehearsal works in the SanctuaryCue app');
  rhListen(); saveFlush();   // the rehearsal reads the stored library
  const r = await host.rehearsalOpen(svc().id); if (!r || r.error) return toast('The rehearsal could not be opened' + (r && r.error ? ': ' + r.error : ''));
  if (r.again) toast('The rehearsal is already open: it is in front now');
}
// Measured lengths from the rehearsal: checked, shown, and used only if the operator says so.
function rhTakeTimes(d){
  const s = db.services.find(x => x.id === d.svcId), T = d.times && typeof d.times === 'object' ? d.times : {}; if (!s) return;
  const l = s.items.filter(i => i.type !== 'header' && Object.hasOwn(T, i.id)).map(it => ({it, sec: Math.round(+T[it.id])})).filter(x => x.sec >= 1 && x.sec <= 86400); if (!l.length) return;
  const m = modal('Use the times of the rehearsal?', `<p>These become the planned lengths in “${esc(s.name)}”:</p><table class="pltab"><thead><tr><th>Item</th><th>Planned now</th><th>In the rehearsal</th><th></th></tr></thead><tbody>${l.map(x => `<tr><td>${esc(itemTitle(x.it))}</td><td>${+x.it.plan ? fmtLen(+x.it.plan) : '—'}</td><td><b>${fmtLen(x.sec)}</b></td><td><label class="chk"><input type="checkbox" data-rt="${esc(x.it.id)}" ${x.sec >= 10 ? 'checked' : ''}> use</label></td></tr>`).join('')}</tbody></table>`,
    () => { let n = 0; for (const x of l) if (m.querySelector(`[data-rt="${x.it.id}"]`).checked) { x.it.plan = x.sec; n++; } save(); renderService(); broadcast(); toast(`${n} length${n === 1 ? '' : 's'} set`); }, 'Use them');
}

/* ---- in the rehearsal window ---- */
const RHT = {start: 0, times: {}, cur: '', since: 0, sound: false, stage: null, bc: null, base: 0};
const RH_SAFE = 'Nothing here reaches the screens, the livestream or your library';
const RH_SKIP = 10;   // seconds left after "Skip the wait"
function rhStart(){
  document.title = 'SanctuaryCue — Rehearsal';
  const want = new URLSearchParams(location.search).get('svc'); if (db.services.some(s => s.id === want)) db.currentServiceId = want;
  const bar = document.createElement('div'); bar.id = 'rhBar'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Rehearsal');
  bar.innerHTML = `<b class="rhT">🎭 REHEARSAL</b><span class="rhN">${RH_SAFE}</span><button id="rhGo" class="acc" title="Clear everything, start the clock and show the first item">▶ From the top</button><span id="rhClock" role="status"></span>
    <button id="rhSkip" title="A countdown, a slide with its own time or a “stop at” time: jump to its last ${RH_SKIP} seconds" disabled>⏩ Skip the wait</button><span class="grow"></span>
    <label class="chk" title="Audio cues play through this computer’s usual speakers. Off: they run without sound"><input type="checkbox" id="rhSnd"> Sound</label>
    <label class="chk" id="rhObsL" title="Off: scene changes are only written in the list. On: OBS really switches"><input type="checkbox" id="rhObs"> Switch OBS for real</label>
    <button id="rhList" title="What was done, what would have happened outside, and what went wrong">Report…</button><button id="rhEnd" title="Close the rehearsal">✕ Finish</button>`;
  document.body.prepend(bar); document.body.classList.add('rehearse');
  // what the livestream would look like, under Live
  const live0 = $('#right [data-panel=live]'), box = document.createElement('div'); box.className = 'box'; box.id = 'rhStrm'; box.innerHTML = '<h3><span>What the livestream would show</span></h3><div id="rhPv"></div>'; live0.after(box); RHT.stage = createStage($('#rhPv'), opMediaURL);
  $('#rhGo').onclick = rhTop; $('#rhSkip').onclick = rhSkip; $('#rhList').onclick = rhReport; $('#rhEnd').onclick = () => window.close();
  $('#rhSnd').onchange = e => { RHT.sound = e.target.checked; if (AP.el) AP.el.muted = !RHT.sound; rhLog('do', RHT.sound ? 'Sound switched on' : 'Sound switched off'); };
  $('#rhObsL').hidden = !obsCfg().on; $('#rhObs').onchange = e => rhObsReal(e.target.checked);
  RH.onlog = () => { const bad = RH.log.filter(x => x.kind === 'bad').length, b = $('#rhList'); b.textContent = bad ? `Report (${bad} problem${bad === 1 ? '' : 's'})…` : `Report (${RH.log.length})…`; b.classList.toggle('bad', !!bad); };
  RHT.bc = new BroadcastChannel('sanctuary-rehearsal'); RHT.bc.onmessage = e => { const d = e.data; if (!d || d.type !== 'obs') return; RH.scenes = d.ok && Array.isArray(d.scenes) ? d.scenes.filter(x => typeof x === 'string').slice(0, 500) : null; if (!RH.obsReal) rhObsSim(); }; RHT.bc.postMessage({type: 'hello'});
  setInterval(rhClock, 500); renderAll(); broadcast(); rhClock();
}
function rhTop(){
  rhStopWaits(); stopAudio(); Object.assign(live, {itemId: null, index: -1, slides: [], bg: {kind: 'none'}, black: false, logo: false, message: '', ticker: null, lt: null, stopEnd: 0, stopItem: null, cdEnd: 0, cdItem: null});
  RH.log = []; Object.assign(RHT, {start: Date.now(), times: {}, cur: '', since: 0}); planRun = null; rhLog('do', 'Started from the top');
  const f = svc().items.find(i => i.type !== 'header' && (i.type === 'audio' || slidesFor(i).length)); if (!f) { toast('This schedule is empty'); return; } goLive(f.id, 0);
}
const rhStopWaits = () => { clearTimeout(autoT); autoT = null; live.autoEnd = 0; clearTimeout(actNextT); };
// called with every change of the live state (live.js broadcast)
function rhLive(p){
  if (!RHT.stage) return;
  if (live.itemId !== RHT.cur) { rhCount(); RHT.cur = live.itemId || ''; const it = findItem(live.itemId); if (it) { if (!RHT.start) RHT.start = Date.now(); rhLog('do', 'Item: ' + itemTitle(it)); } }
  const S = screenState(publicLive(p), 'stream', null), over = S.bg && S.bg.kind === 'color' && S.bg.color === (p.stream && p.stream.key);
  RHT.stage.render(over ? {...S, bg: {kind: 'color', color: 'linear-gradient(135deg,#27374d,#526d82)'}} : S);   // the key colour: where the camera is
}
function rhCount(){ const n = Date.now(); if (RHT.cur && RHT.since) RHT.times[RHT.cur] = (RHT.times[RHT.cur] || 0) + (n - RHT.since) / 1000; RHT.since = n; }
const rhWaits = () => { const n = Date.now(), sl = live.slides[live.index]; return [sl && sl.cd && live.cdItem === live.itemId && !live.cdDone ? live.cdEnd : 0, live.autoEnd || 0, live.stopEnd || 0].filter(t => t - n > (RH_SKIP + 1) * 1000); };
function rhClock(){
  const c = $('#rhClock'); if (!c) return; const el = RHT.start ? (Date.now() - RHT.start) / 1000 : 0, st = planState(planNow()), all = planInfo().total;
  c.textContent = !RHT.start ? (all ? `${fmtLen(all)} planned` : 'no lengths planned') : `${mmss(el)}${all ? ` of ${fmtLen(all)}` : ''}${st ? ` · ${leftText(st.left)}${st.drift != null ? ', ' + driftText(st.drift) : ''}` : ''}`; $('#rhSkip').disabled = !rhWaits().length;
}
function rhSkip(){
  const n = Date.now() + RH_SKIP * 1000, sl = live.slides[live.index], it = findItem(live.itemId); if (!rhWaits().length || !it) return;
  if (sl && sl.cd && live.cdItem === live.itemId && live.cdEnd > n) live.cdEnd = n;
  if (live.stopEnd > n) live.stopEnd = n;
  if (live.autoEnd > n) scheduleAuto(it, live.index, RH_SKIP);
  rhLog('do', `Skipped to the last ${RH_SKIP} seconds of “${itemTitle(it)}”`); broadcast(); rhClock();
}
// a countdown to a time of day that is long past, or hours away, still has to count here
function rhCountdown(end){ const left = end - Date.now(); if (left > 0 && left <= 15 * 60e3) return end; rhLog('do', 'The countdown to a time of day runs for 5 minutes in the rehearsal'); return Date.now() + 5 * 60e3; }
function rhStopAt(it){ const t = stopTarget(it), left = t - Date.now(); if (left > 0 && left <= 15 * 60e3) return t; rhLog('do', `“${itemTitle(it)}” stops after 2 minutes in the rehearsal, instead of at ${clock12(it.stopAt)}`); return Date.now() + 2 * 60e3; }
/* ---- OBS: simulated, unless the operator says otherwise ---- */
function rhObsSim(){ Object.assign(OBSC, {ok: !!obsCfg().on, err: '', scenes: RH.scenes || [], last: '', preview: '', studio: false, stream: null, rec: null, stats: null, version: 'rehearsal'}); renderObsState(); }
function rhObsReq(type, data){
  const name = data && data.sceneName, known = !name || !RH.scenes || RH.scenes.includes(name);
  if (!known) { rhLog('bad', `OBS has no scene called “${name}”`); return Promise.reject(new Error(`there is no scene called “${name}”`)); }
  if (type === 'GetSceneList') return Promise.resolve({scenes: [...OBSC.scenes].reverse().map(sceneName => ({sceneName})), currentProgramSceneName: OBSC.last, currentPreviewSceneName: OBSC.studio ? OBSC.preview || OBSC.last : ''});
  if (type === 'SetCurrentProgramScene') rhLog('sim', `OBS would switch to “${name}”${RH.scenes ? '' : ' (OBS isn’t connected in the console, so this name wasn’t checked)'}`);
  else if (type === 'SetCurrentPreviewScene') rhLog('sim', `OBS would put “${name}” on its Preview`);
  else if (type === 'TriggerStudioModeTransition') { [OBSC.last, OBSC.preview] = [OBSC.preview || OBSC.last, OBSC.last]; rhLog('sim', `OBS would take “${OBSC.last}”`); }
  else if (type === 'SetStudioModeEnabled') { OBSC.studio = !!data.studioModeEnabled; OBSC.preview = OBSC.studio ? OBSC.last : ''; }
  else if (!/^Get/.test(type)) rhLog('sim', `OBS would be asked: ${type}`);
  return Promise.resolve({});
}
function rhObsReal(on){
  if (on && !confirm('OBS will really switch scenes while you rehearse.\n\nIf OBS is streaming or recording, people will see it. Go on?')) { $('#rhObs').checked = false; return; }
  RH.obsReal = on; rhLog(on ? 'real' : 'do', on ? 'OBS really switches from now on' : 'OBS is simulated again'); document.body.classList.toggle('rhreal', on); $('#rhBar .rhN').textContent = on ? 'OBS REALLY SWITCHES. Nothing else here reaches the screens or your library' : RH_SAFE; obsConnect();
}
/* ---- the report ---- */
function rhReport(){
  rhCount(); const s = svc(), n = {bad: 0, sim: 0}; RH.log.forEach(x => { if (n[x.kind] != null) n[x.kind]++; });
  const rows = s.items.filter(i => i.type !== 'header').map(it => { const t = Math.round(RHT.times[it.id] || 0), p = +it.plan || 0, d = t - p; return `<tr><td>${esc(itemTitle(it))}</td><td>${p ? fmtLen(p) : '—'}</td><td>${t ? `<b>${mmss(t)}</b>` : it.type === 'audio' ? 'audio' : '<span class="muted">not shown</span>'}</td><td class="${p && t && Math.abs(d) > 30 ? 'late' : ''}">${p && t ? (Math.abs(d) < 5 ? 'as planned' : `${mmss(d)} ${d > 0 ? 'longer' : 'shorter'}`) : ''}</td></tr>`; }).join('');
  const tot = Math.round(Object.values(RHT.times).reduce((a, b) => a + b, 0)), all = planInfo(s).total, IC = {bad: '✕', sim: '◌', real: '●', do: '·'};
  const m = modal(`Rehearsal · ${s.name}`, `<p class="pfsum ${n.bad ? 'bad' : 'ok'}">${n.bad ? `✕ ${n.bad} problem${n.bad === 1 ? '' : 's'}` : '✓ No problems came up'}${tot ? ` · ${mmss(tot)}${all ? ` of ${fmtLen(all)} planned` : ''}` : ''}</p>
    <div class="grid2" style="align-items:start"><div><table class="pltab"><thead><tr><th>Item</th><th>Planned</th><th>Took</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <ul class="rhlog" aria-label="What happened">${RH.log.map(x => `<li class="${x.kind}"><span>${new Date(x.t).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', second: '2-digit'})}</span> <i aria-hidden="true">${IC[x.kind]}</i> ${esc(x.text)}</li>`).join('') || '<li class="muted">Nothing yet. ▶ From the top starts.</li>'}</ul></div>
    <p class="muted">◌ would have happened outside this window. ${RH.obsReal ? '● OBS really did it. ' : ''}Pictures from the rehearsal are not a test of the projector, the cameras’ cables or the sound desk: ☀ Sunday check is for those.</p>`, tot ? () => { RHT.bc.postMessage({type: 'times', svcId: s.id, times: Object.fromEntries(Object.entries(RHT.times).map(([k, v]) => [k, Math.round(v)]))}); toast('Sent to the main SanctuaryCue window: choose there which ones to use'); return false; } : null, 'Use these times as the plan…');
  m.querySelector('.card').classList.add('wide'); m.querySelector('[data-x]').textContent = 'Close';
}
