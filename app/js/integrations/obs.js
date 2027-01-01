"use strict";
/* --- OBS Studio through its own WebSocket server (Tools → WebSocket Server Settings; OBS 28 and later). -------------
   Since 1.41: what OBS shows and does (Program and Preview scene, studio mode, streaming, recording, its health) is
   followed live; a lost connection is found within seconds, tried again with growing pauses, and the scene that was
   wanted meanwhile is set when OBS is back; and a scene can be chosen for each kind of schedule item.
   The password is kept on this computer (localStorage), never in the library, a backup, an export or the log. --- */
const OBSC = {ws: null, ok: false, scenes: [], err: '', last: '', preview: '', studio: false, stream: null, rec: null, stats: null, version: '', reqs: new Map(), n: 0, retry: null, tries: 0, poll: null, missed: 0, want: '', lostAt: 0, since: 0, live: false, alarm: null, ev: 0, subs: new Set()};
const OBS_EVENTS = 1 | 4 | 64 | 1024;   // General, Scenes, Outputs, Ui
const obsCfg = () => db.settings.obs || {};
const obsPw = () => REHEARSAL ? RH.password() : localStorage.getItem('sanctuary-obs-pw') || '';
async function sha256b64(s){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return btoa(String.fromCharCode(...new Uint8Array(b))); }
const obsWait = n => [2, 4, 8, 15][Math.min(n, 3)] * 1000;   // before the next try
function obsConnect(){
  clearTimeout(OBSC.retry); clearInterval(OBSC.poll); { const w = OBSC.ws; OBSC.ws = null; if (w) { w.onclose = w.onmessage = null; try { w.close(); } catch {} } } obsDropReqs(); OBSC.ok = false;
  const c = obsCfg(); if (!c.on || VIEW !== 'control') { Object.assign(OBSC, {tries: 0, want: '', lostAt: 0, stream: null, rec: null, stats: null, live: false, alarm: null}); return renderObsState(); }
  if (REHEARSAL && !RH.obsReal) return rhObsSim();   // 1.43: a rehearsal only says what OBS would do
  let ws; try { ws = new WebSocket(c.url || OBS_URL); } catch (e) { OBSC.err = e.message; return renderObsState(); }
  OBSC.ws = ws; OBSC.err = 'Connecting…'; renderObsState();
  ws.onmessage = async e => {
    if (OBSC.ws !== ws) return;
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.op === 0) { const au = m.d.authentication; const id = {rpcVersion: 1, eventSubscriptions: OBS_EVENTS}; OBSC.version = String(m.d.obsWebSocketVersion || '').slice(0, 20);
      if (au) { if (!obsPw()) { OBSC.err = 'OBS asks for a password: type it in OBS scene switching'; ws.close(); return; } id.authentication = await sha256b64(await sha256b64(obsPw() + au.salt) + au.challenge); }
      if (ws.readyState === 1) ws.send(JSON.stringify({op: 1, d: id})); }
    else if (m.op === 2) { const back = OBSC.lostAt; Object.assign(OBSC, {ok: true, err: '', tries: 0, missed: 0, since: Date.now(), lostAt: 0}); host && host.log && host.log('info', 'OBS connected');
      await obsLoadScenes(); if (OBSC.ws !== ws) return; clearInterval(OBSC.poll); OBSC.poll = setInterval(obsPoll, 5000); setTimeout(obsPoll, 50);
      // what should have been switched while OBS was away
      const w = OBSC.want; OBSC.want = ''; if (w && obsCfg().resync !== false && OBSC.scenes.includes(w)) obsScene(w);
      if (back) toast('📡 OBS is connected again' + (w && obsCfg().resync !== false ? `: switched to “${w}”` : '')); renderObsState(); }
    else if (m.op === 5) obsEvent(m.d.eventType, m.d.eventData || {});
    else if (m.op === 7) { const r = OBSC.reqs.get(m.d.requestId); if (r) { OBSC.reqs.delete(m.d.requestId); clearTimeout(r.t); m.d.requestStatus.result ? r.ok(m.d.responseData || {}) : r.no(new Error(m.d.requestStatus.comment || 'OBS said no')); } }
  };
  ws.onclose = e => { if (OBSC.ws !== ws) return; obsLost(e.code); };
}
function obsDropReqs(){ for (const r of OBSC.reqs.values()) { clearTimeout(r.t); r.no(new Error('OBS disconnected')); } OBSC.reqs.clear(); }
function obsLost(code){
  const was = OBSC.ok; clearInterval(OBSC.poll); Object.assign(OBSC, {ok: false, ws: null, stream: null, rec: null, stats: null, studio: false, preview: ''}); obsDropReqs();
  if (code === 4009) OBSC.err = 'Wrong OBS password'; else if (!OBSC.err || was || OBSC.err === 'Connecting…') OBSC.err = 'OBS isn’t running, or its WebSocket server is off';
  if (was) { OBSC.lostAt = Date.now(); host && host.log && host.log('warn', 'OBS disconnected'); toast('⚠ OBS is not connected any more. Trying again…'); if (OBSC.live) obsAlarm('lost'); }
  renderObsState();
  if (obsCfg().on && code !== 4009) OBSC.retry = setTimeout(obsConnect, obsWait(OBSC.tries++));
}
function obsEvent(type, d){
  if (type === 'CurrentProgramSceneChanged') OBSC.last = d.sceneName || '';
  else if (type === 'CurrentPreviewSceneChanged') OBSC.preview = d.sceneName || '';
  else if (type === 'StudioModeStateChanged') { OBSC.studio = !!d.studioModeEnabled; if (!OBSC.studio) OBSC.preview = ''; else obsLoadScenes(); }
  else if (type === 'StreamStateChanged') { const st = (/_(STARTED|RECONNECTED|RECONNECTING|STOPPED)$/.exec(d.outputState || '') || [])[1];   // starting and stopping: wait for what comes of it
    if (st) { OBSC.ev++; const on = st !== 'STOPPED', wait = st === 'RECONNECTING'; OBSC.stream = {...(OBSC.stream || {}), on, wait}; obsLive(on, wait); } obsPoll(); }
  else if (type === 'RecordStateChanged') OBSC.rec = {...(OBSC.rec || {}), on: !!d.outputActive};
  else if (type === 'ExitStarted') { if (OBSC.ws) try { OBSC.ws.close(); } catch {} return; }
  else if (/^Scene(Created|Removed|NameChanged|ListChanged)$/.test(type)) return void obsLoadScenes();
  else return;
  renderObsState();
}
/* 1.46.3: the stream ending is never missed. When OBS was streaming and isn't any more (it stopped, lost the streaming
   service, or is gone itself), a red bar stays at the top of the window until it streams again or someone closes the
   bar, wherever the operator is and whether or not the Livestream box is shown. OBS can't tell a stream that was
   stopped on purpose from one that wasn't, so the bar says when, and closing it is one click. --- */
function obsLive(on, wait){
  if (on && !wait) { const a = OBSC.alarm; OBSC.live = true; OBSC.alarm = null; if (a) { toast('📡 OBS is streaming again'); obsLog('info', 'streaming again'); renderObsAlarm(); } }
  else if (on) { OBSC.live = true; obsAlarm('wait'); }
  else if (OBSC.live) { OBSC.live = false; obsAlarm('stopped'); }
}
const obsLog = (lvl, t) => host && host.log && host.log(lvl, 'OBS: ' + t);
const OBS_ALARM = {stopped: ['OBS stopped streaming', 'If the service isn’t over, press Start Streaming in OBS.'], wait: ['OBS lost the streaming service and is trying again', 'Check the internet connection.'],
  lost: ['OBS was streaming and is not connected any more', 'Look at OBS: is it still open and streaming?']};
function obsAlarm(kind){
  if (OBSC.alarm && OBSC.alarm.kind === kind) return;   // said already (and perhaps closed)
  OBSC.alarm = {kind, at: Date.now(), seen: false}; obsLog('warn', OBS_ALARM[kind][0]); renderObsAlarm();
}
const obsAlarmTime = a => new Date(a.at).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
function renderObsAlarm(){
  if (VIEW !== 'control') return; const a = OBSC.alarm && !OBSC.alarm.seen ? OBSC.alarm : null; let el = $('#obsAlarm');
  if (!a) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'obsAlarm'; el.setAttribute('role', 'alert'); document.body.appendChild(el); }
  if (el._a === a) return; el._a = a; const [t, d] = OBS_ALARM[a.kind];
  el.innerHTML = `<span><b>⚠ ${t}</b> at ${esc(obsAlarmTime(a))}. ${d}</span><button class="sm" aria-label="Close this warning">✕ Close</button>`;
  el.querySelector('button').onclick = () => { a.seen = true; renderObsState(); };
}
// Every 5 seconds: is OBS still answering, is it streaming, and how is it doing. Two unanswered in a row = gone.
async function obsPoll(){
  if (!OBSC.ok) return; const ws = OBSC.ws, ev = OBSC.ev;
  try { const [s, r, h] = await Promise.all([obsReq('GetStreamStatus').catch(obsNo), obsReq('GetRecordStatus').catch(obsNo), obsReq('GetStats')]); if (OBSC.ws !== ws) return;
    OBSC.missed = 0;
    if (s && ev === OBSC.ev) { const p = OBSC.stream, sk = +s.outputSkippedFrames || 0, tot = +s.outputTotalFrames || 0;
      OBSC.stream = {on: !!s.outputActive, wait: !!s.outputReconnecting, ms: +s.outputDuration || 0, busy: +s.outputCongestion || 0, bytes: +s.outputBytes || 0, at: Date.now(), skipped: sk, total: tot,
        lost: p && p.at && p.total != null && tot > p.total ? (sk - p.skipped) / (tot - p.total) : 0, kbps: p && p.at && +s.outputBytes >= p.bytes ? Math.round((s.outputBytes - p.bytes) * 8 / Math.max(1, Date.now() - p.at)) : 0}; obsLive(OBSC.stream.on, OBSC.stream.wait); }
    if (r) OBSC.rec = {on: !!r.outputActive, paused: !!r.outputPaused, ms: +r.outputDuration || 0};
    if (h) OBSC.stats = {fps: +h.activeFps || 0, cpu: +h.cpuUsage || 0, late: +h.renderSkippedFrames || 0, frames: +h.renderTotalFrames || 0, free: +h.availableDiskSpace || 0};
    renderObsState(); }
  catch { if (OBSC.ws === ws && ++OBSC.missed >= 2) { try { ws.onclose = null; ws.close(); } catch {} obsLost(0); } }
}
const obsNo = e => { if (/did not answer|disconnected/.test(e.message)) throw e; return null; };   // "OBS said no" is an answer
function obsReq(type, data){
  if (REHEARSAL) { if (!RH.obsReal) return rhObsReq(type, data); if (!/^Get/.test(type)) rhLog('real', `OBS: ${type}${data && data.sceneName ? ` “${data.sceneName}”` : ''}`); }
  return new Promise((ok, no) => { if (!OBSC.ok) return no(new Error('OBS isn’t connected')); const id = 'r' + (++OBSC.n);
    const t = setTimeout(() => { if (OBSC.reqs.has(id)) { OBSC.reqs.delete(id); no(new Error('OBS did not answer')); } }, 4000);
    OBSC.reqs.set(id, {ok, no, t}); try { OBSC.ws.send(JSON.stringify({op: 6, d: {requestType: type, requestId: id, ...(data ? {requestData: data} : {})}})); } catch (e) { clearTimeout(t); OBSC.reqs.delete(id); no(e); } });
}
async function obsLoadScenes(){ try { const r = await obsReq('GetSceneList'); OBSC.scenes = (r.scenes || []).map(s => s.sceneName).reverse(); OBSC.last = r.currentProgramSceneName || ''; OBSC.preview = r.currentPreviewSceneName || ''; OBSC.studio = !!r.currentPreviewSceneName; } catch {} renderObsState(); }
const obsFail = (what, e) => { toast('OBS: ' + e.message); host && host.log && host.log('warn', `OBS ${what}: ${e.message}`); };
function obsScene(name){
  if (!name) return; if (!OBSC.ok) { if (obsCfg().on) OBSC.want = name; return; } if (name === OBSC.last) return;
  OBSC.last = name; obsReq('SetCurrentProgramScene', {sceneName: name}).then(renderObsState, e => { obsLoadScenes(); obsFail(`scene “${name}”`, e); });
}
// OBS's own Preview (studio mode): a scene waits there until it is taken
function obsPreview(name){ if (!name || !OBSC.ok) return; if (!OBSC.studio) return obsScene(name);
  if (name !== OBSC.preview) obsReq('SetCurrentPreviewScene', {sceneName: name}).then(() => { OBSC.preview = name; renderObsState(); }, e => obsFail(`preview “${name}”`, e)); }
function obsTake(){ if (!OBSC.ok) return toast('OBS isn’t connected'); if (!OBSC.studio) return toast('OBS’s Preview is off: switch on “Preview and Program” first'); obsReq('TriggerStudioModeTransition').catch(e => obsFail('take', e)); }
function obsStudio(on){ return obsReq('SetStudioModeEnabled', {studioModeEnabled: !!on}).then(obsLoadScenes, e => obsFail('studio mode', e)); }
function obsAuto(it, sl){ const c = obsCfg(); if (!c.on) return;
  { const n = sgNow(), s = n.screen && sgCfg().screens[n.screen]; if (s && s.obs) return; }   // a livestream screen has OBS on its own scene: it stays until the screen is taken off
  const s = obsRuleScene(c.rules, it, sl); if (s) c.auto === 'preview' && OBSC.ok && OBSC.studio ? obsPreview(s) : obsScene(s); }
function obsPresetUse(id){ const c = obsCfg(), p = (c.presets || []).find(x => x.id === id); if (!p) return false; c.rules = structuredClone(p.rules); c.preset = p.id; save(); renderObsState(); return true; }
function renderObsState(){ renderObsAlarm(); document.querySelectorAll('#obsState').forEach(el => el.innerHTML = obsStateHTML()); OBSC.subs.forEach(f => { if (f() === false) OBSC.subs.delete(f); }); if (typeof renderStreamBox === 'function') renderStreamBox(); }
const obsStateHTML = () => !obsCfg().on ? '<span class="muted">Off</span>' : OBSC.ok ? `<b style="color:#5fd37a">● Connected</b> <span class="muted">· ${OBSC.scenes.length} scene${OBSC.scenes.length === 1 ? '' : 's'}${OBSC.last ? ` · showing “${esc(OBSC.last)}”` : ''}${OBSC.stream && OBSC.stream.on ? ' · <b style="color:#ff7b7b">streaming</b>' : ''}${OBSC.rec && OBSC.rec.on ? ' · recording' : ''}</span>` : `<b style="color:#e8a33d">● Not connected</b> <span class="muted">· ${esc(OBSC.err || '')}</span>`;
