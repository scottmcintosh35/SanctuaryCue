"use strict";
/* --- OBS Studio: switch scenes through OBS's own WebSocket server (Tools → WebSocket Server Settings) --- */
const OBSC = {ws: null, ok: false, scenes: [], err: '', last: '', reqs: new Map(), n: 0, retry: null};
const obsCfg = () => db.settings.obs || {};
const obsPw = () => localStorage.getItem('sanctuary-obs-pw') || '';
async function sha256b64(s){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return btoa(String.fromCharCode(...new Uint8Array(b))); }
function obsConnect(){
  clearTimeout(OBSC.retry); try { OBSC.ws && OBSC.ws.close(); } catch {} OBSC.ws = null; OBSC.ok = false;
  const c = obsCfg(); if (!c.on || VIEW !== 'control') return renderObsState();
  let ws; try { ws = new WebSocket(c.url || 'ws://127.0.0.1:4455'); } catch (e) { OBSC.err = e.message; return renderObsState(); }
  OBSC.ws = ws; OBSC.err = 'Connecting…'; renderObsState();
  ws.onmessage = async e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.op === 0) { const au = m.d.authentication; const id = {rpcVersion: 1, eventSubscriptions: 4};
      if (au) { if (!obsPw()) { OBSC.err = 'OBS asks for a password: type it in OBS scene switching'; ws.close(); return; } id.authentication = await sha256b64(await sha256b64(obsPw() + au.salt) + au.challenge); }
      ws.send(JSON.stringify({op: 1, d: id})); }
    else if (m.op === 2) { OBSC.ok = true; OBSC.err = ''; host && host.log && host.log('info', 'OBS connected'); await obsLoadScenes(); renderObsState(); }
    else if (m.op === 5 && /^Scene(Created|Removed|NameChanged)$/.test(m.d.eventType)) obsLoadScenes();
    else if (m.op === 7) { const r = OBSC.reqs.get(m.d.requestId); if (r) { OBSC.reqs.delete(m.d.requestId); m.d.requestStatus.result ? r.ok(m.d.responseData || {}) : r.no(new Error(m.d.requestStatus.comment || 'OBS said no')); } }
  };
  ws.onclose = e => { const was = OBSC.ok; OBSC.ok = false; OBSC.ws = null;
    if (e.code === 4009) OBSC.err = 'Wrong OBS password'; else if (!OBSC.err || was || OBSC.err === 'Connecting…') OBSC.err = 'OBS isn’t running, or its WebSocket server is off';
    if (was) host && host.log && host.log('warn', 'OBS disconnected');
    renderObsState(); if (obsCfg().on && e.code !== 4009) OBSC.retry = setTimeout(obsConnect, 8000); };
}
function obsReq(type, data){
  return new Promise((ok, no) => { if (!OBSC.ok) return no(new Error('OBS isn’t connected')); const id = 'r' + (++OBSC.n);
    OBSC.reqs.set(id, {ok, no}); OBSC.ws.send(JSON.stringify({op: 6, d: {requestType: type, requestId: id, ...(data ? {requestData: data} : {})}}));
    setTimeout(() => { if (OBSC.reqs.has(id)) { OBSC.reqs.delete(id); no(new Error('OBS did not answer')); } }, 4000); });
}
async function obsLoadScenes(){ try { const r = await obsReq('GetSceneList'); OBSC.scenes = (r.scenes || []).map(s => s.sceneName).reverse(); OBSC.last = r.currentProgramSceneName || ''; } catch {} renderObsState(); }
function obsScene(name){
  if (!name || !OBSC.ok || name === OBSC.last) return;
  OBSC.last = name; obsReq('SetCurrentProgramScene', {sceneName: name}).catch(e => { toast('OBS: ' + e.message); host && host.log && host.log('warn', `OBS scene “${name}”: ${e.message}`); });
}
// automatic rules: one scene for videos, one for everything else, one when the screens are cleared
function obsAuto(it, sl){
  const r = obsCfg().rules || {}; if (!obsCfg().on || !OBSC.ok) return;
  if (!it) return obsScene(r.clear);
  const video = it.type === 'youtube' || (sl && (sl.yt || (sl.media && sl.media.type === 'video' && !sl.media.deck)));
  obsScene(video ? r.video : r.other);
}
function renderObsState(){ const el = $('#obsState'); if (el) el.innerHTML = obsStateHTML(); }
const obsStateHTML = () => !obsCfg().on ? '<span class="muted">Off</span>' : OBSC.ok ? `<b style="color:#5fd37a">● Connected</b> <span class="muted">· ${OBSC.scenes.length} scene${OBSC.scenes.length === 1 ? '' : 's'}${OBSC.last ? ` · showing “${esc(OBSC.last)}”` : ''}</span>` : `<b style="color:#e8a33d">● Not connected</b> <span class="muted">· ${esc(OBSC.err || '')}</span>`;
function openObsSetup(){
  const c = {url: 'ws://127.0.0.1:4455', rules: {}, ...obsCfg()}; c.rules = {...c.rules};
  const sel = (id, v) => `<input id="${id}" list="obsScenes" value="${esc(v || '')}" placeholder="(don't switch)" style="width:100%">`;
  const m = modal('OBS scene switching', `
    <p class="muted" style="margin-top:0">SanctuaryCue can switch OBS Studio scenes for your livestream, for example to a full-screen video scene while a video plays. In OBS: <b>Tools → WebSocket Server Settings</b>, tick <b>Enable WebSocket server</b>, and copy the password from <b>Show Connect Info</b>. OBS 28 and later have this built in.</p>
    <label class="chk" style="font-size:14px"><input type="checkbox" id="obOn" ${c.on ? 'checked' : ''}> Connect to OBS</label>
    <div class="grid2" style="margin-top:8px"><div><label>OBS address</label><input id="obUrl" value="${esc(c.url)}" style="width:100%" title="ws://127.0.0.1:4455 when OBS runs on this computer; otherwise ws://its-address:4455"></div>
      <div><label>Password</label><input id="obPw" type="password" value="${esc(obsPw())}" style="width:100%" autocomplete="off" placeholder="(if OBS asks for one)"></div></div>
    <p id="obsState" style="margin:8px 0">${obsStateHTML()}</p>
    <div class="row"><button class="sm" id="obTry">Connect now</button></div>
    <datalist id="obsScenes">${OBSC.scenes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
    <div class="edsec" style="margin-top:12px">Switch automatically</div>
    <div class="grid3" style="gap:8px"><div><label>When a video goes live</label>${sel('obV', c.rules.video)}</div><div><label>When anything else goes live</label>${sel('obO', c.rules.other)}</div><div><label>When the screens are cleared (Esc)</label>${sel('obC', c.rules.clear)}</div></div>
    <p class="muted" style="font-size:12px">Leave a box empty to leave OBS alone. A slide can also switch to its own scene: click <b>⚡</b> on the slide → <b>Switch the OBS scene</b>.</p>`,
    () => { saveObs(); }, 'Save');
  const saveObs = () => { db.settings.obs = {on: $('#obOn', m).checked, url: $('#obUrl', m).value.trim() || 'ws://127.0.0.1:4455', rules: {video: $('#obV', m).value.trim(), other: $('#obO', m).value.trim(), clear: $('#obC', m).value.trim()}};
    const pw = $('#obPw', m).value; if (pw) localStorage.setItem('sanctuary-obs-pw', pw); else localStorage.removeItem('sanctuary-obs-pw'); save(); };
  $('#obTry', m).onclick = () => { saveObs(); obsConnect(); setTimeout(() => { const dl = $('#obsScenes', m); if (dl) dl.innerHTML = OBSC.scenes.map(s => `<option value="${esc(s)}">`).join(''); }, 1500); };
}

