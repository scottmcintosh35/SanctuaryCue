"use strict";
/* --- OBS Studio: the settings window, the setup guide, and Program / Preview from SanctuaryCue (1.41). --- */
const obsDatalist = () => `<datalist id="obsScenes">${OBSC.scenes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>`;
// scenes the rules and the livestream screens name that OBS doesn't have
function obsMissingScenes(){ const r = obsCfg().rules || {}, want = new Set([r.video, r.other, r.clear, ...Object.values(r.type || {}), ...Object.values(sgCfg().screens).map(s => s.obs)].filter(Boolean)); return OBSC.ok ? [...want].filter(s => !OBSC.scenes.includes(s)) : []; }
function openObsSetup(){
  if (volNo('setup')) return;
  const c = obsClean({url: OBS_URL, ...obsCfg()}) || obsClean({}), r = c.rules, sel = (k, v, ph) => `<input data-rule="${k}" list="obsScenes" value="${esc(v || '')}" placeholder="${ph}">`;
  const m = modal('OBS scene switching', `
    <p class="muted" style="margin-top:0">SanctuaryCue can switch OBS Studio’s scenes for your livestream. In OBS: <b>Tools → WebSocket Server Settings</b>, tick <b>Enable WebSocket server</b>, and copy the password from <b>Show Connect Info</b>. OBS 28 and later have this built in. <button class="sm" id="obWiz">🧭 Set it up step by step…</button></p>
    <label class="chk" style="font-size:14px"><input type="checkbox" id="obOn" ${c.on ? 'checked' : ''}> Connect to OBS</label>
    <div class="grid2" style="margin-top:8px"><div><label for="obUrl">OBS address</label><input id="obUrl" value="${esc(c.url)}" title="ws://127.0.0.1:4455 when OBS runs on this computer; otherwise ws://its-address:4455"></div>
      <div><label for="obPw">Password</label><input id="obPw" type="password" value="${esc(obsPw())}" autocomplete="off" placeholder="(if OBS asks for one)"></div></div>
    <p id="obsState" style="margin:8px 0">${obsStateHTML()}</p><div class="row"><button class="sm" id="obTry">Connect now</button></div>${obsDatalist()}
    <div class="edsec" style="margin-top:12px"><span>Switch automatically</span><span class="row"><select id="obPre" aria-label="Saved sets of scenes"></select><button class="sm" id="obPreS" title="Save these scenes under a name">★ Save as…</button><button class="sm" id="obPreD" title="Remove the chosen set">✕</button></span></div>
    <div class="grid3" style="gap:8px;grid-template-columns:repeat(3,1fr)"><div><label>When a video goes live</label>${sel('video', r.video, '(don’t switch)')}</div><div><label>When anything else goes live</label>${sel('other', r.other, '(don’t switch)')}</div><div><label>When the screens are cleared (Esc)</label>${sel('clear', r.clear, '(don’t switch)')}</div></div>
    <details ${r.type ? 'open' : ''} style="margin-top:8px"><summary>A scene for each kind of item</summary><div class="grid3" style="gap:8px;margin-top:6px;grid-template-columns:repeat(3,1fr)">${OBS_KINDS.map(([k, n]) => `<div><label>${n}</label>${sel('type.' + k, r.type && r.type[k], k === 'video' ? '(as “a video”)' : '(as “anything else”)')}</div>`).join('')}</div></details>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="obPv" ${c.auto === 'preview' ? 'checked' : ''}> With OBS’s Preview on, only put the scene on Preview: you take it</label>
    <label class="chk" style="margin-top:4px"><input type="checkbox" id="obRe" ${c.resync === false ? '' : 'checked'}> After a lost connection, switch to the scene that was wanted meanwhile</label>
    <p class="muted">A slide can also switch to its own scene: click <b>⚡</b> on the slide → <b>Switch the OBS scene</b>.</p>`, () => { saveObs(); obsConnectIfChanged(); }, 'Save');
  const was = JSON.stringify([c.on, c.url, obsPw()]), obsConnectIfChanged = () => { if (JSON.stringify([obsCfg().on, obsCfg().url, obsPw()]) !== was || (obsCfg().on && !OBSC.ok)) obsConnect(); else renderObsState(); };
  const read = () => { const o = {type: {}}; m.querySelectorAll('[data-rule]').forEach(e => { const k = e.dataset.rule, v = e.value.trim(); if (k.startsWith('type.')) { if (v) o.type[k.slice(5)] = v; } else o[k] = v; }); return o; };
  const fill = x => m.querySelectorAll('[data-rule]').forEach(e => { const k = e.dataset.rule; e.value = (k.startsWith('type.') ? (x.type || {})[k.slice(5)] : x[k]) || ''; });
  const saveObs = () => { const u = $('#obUrl', m).value.trim(); db.settings.obs = obsClean({...c, on: $('#obOn', m).checked, url: u || OBS_URL, rules: read(), auto: $('#obPv', m).checked ? 'preview' : '', resync: $('#obRe', m).checked, preset: $('#obPre', m).value});
    const pw = $('#obPw', m).value; if (pw) localStorage.setItem('sanctuary-obs-pw', pw); else localStorage.removeItem('sanctuary-obs-pw'); save(); };
  const pre = () => { $('#obPre', m).innerHTML = `<option value="">${(c.presets || []).length ? 'Saved sets…' : 'No saved sets'}</option>` + (c.presets || []).map(p => `<option value="${p.id}" ${p.id === c.preset ? 'selected' : ''}>${esc(p.name)}</option>`).join(''); $('#obPreD', m).disabled = !c.preset; };
  pre(); $('#obPre', m).onchange = e => { c.preset = e.target.value; const p = (c.presets || []).find(x => x.id === c.preset); if (p) fill(p.rules); pre(); };
  $('#obPreS', m).onclick = () => { const cur = (c.presets || []).find(p => p.id === c.preset), box = document.createElement('span'); box.className = 'row'; box.innerHTML = `<input id="obPreN" value="${esc(cur ? cur.name : '')}" placeholder="Name" aria-label="Name of the set"><button class="sm acc" id="obPreG">Save</button>`; $('#obPreS', m).replaceWith(box); $('#obPreN', m).focus();
    $('#obPreG', m).onclick = () => { const name = $('#obPreN', m).value.trim(); if (!name) return; const old = (c.presets ||= []).find(p => p.name === name), p = old || {id: uid(), name}; p.rules = read(); if (!old) c.presets.push(p); c.preset = p.id; saveObs(); openObsSetup(); }; };
  $('#obPreD', m).onclick = () => { if (!c.preset || !confirm('Remove this saved set of scenes?')) return; c.presets = c.presets.filter(p => p.id !== c.preset); c.preset = ''; saveObs(); pre(); };
  $('#obTry', m).onclick = () => { saveObs(); obsConnect(); }; $('#obWiz', m).onclick = () => openObsWizard();
  let had = OBSC.scenes.join('\n'); OBSC.subs.add(() => { if (!m.isConnected || !$('#obPre', m)) return false; const s = OBSC.scenes.join('\n'); if (s !== had) { had = s; const d = $('#obsScenes', m); if (d) d.innerHTML = OBSC.scenes.map(x => `<option value="${esc(x)}">`).join(''); } return true; });
}

/* --- the setup guide --- */
// Is an OBS WebSocket server answering there? Nothing is asked of it: its greeting says whether it wants a password.
function obsProbe(url, ms = 2500){
  return new Promise(res => { let ws, done = false; const fin = r => { if (done) return; done = true; clearTimeout(t); try { ws && ws.close(); } catch {} res(r); }, t = setTimeout(() => fin({found: false}), ms);
    try { ws = new WebSocket(url); } catch { return fin({found: false}); }
    ws.onmessage = e => { let m = null; try { m = JSON.parse(e.data); } catch {} fin(m && m.op === 0 && m.d && m.d.obsWebSocketVersion ? {found: true, auth: !!m.d.authentication, version: String(m.d.obsWebSocketVersion).slice(0, 20)} : {found: false}); };
    ws.onerror = ws.onclose = () => fin({found: false}); }); }
async function obsDetect(){
  const local = host && host.obsDetect ? await host.obsDetect().catch(() => null) : null, urls = [...new Set([obsCfg().url, `ws://127.0.0.1:${(local && local.port) || 4455}`, OBS_URL].filter(Boolean))];
  const found = (await Promise.all(urls.map(async u => ({url: u, ...await obsProbe(u)})))).find(x => x.found);
  return {...(local || {installed: null, server: null}), ...(found || {found: false})}; }
const OBS_SOURCE = 'SanctuaryCue';
// Adds (or updates) SanctuaryCue's Browser Source in an OBS scene, at OBS's own picture size, and puts it on top.
async function obsAddSource(scene, url){
  const v = await obsReq('GetVideoSettings').catch(() => ({})), set = {url, width: +v.baseWidth || 1920, height: +v.baseHeight || 1080, shutdown: false, restart_when_active: false, reroute_audio: false};
  const inputs = ((await obsReq('GetInputList')).inputs || []), have = inputs.find(i => i.inputName === OBS_SOURCE);
  if (have && have.inputKind !== 'browser_source') throw new Error(`OBS already has a source called “${OBS_SOURCE}” that isn’t a Browser source: rename it first`);
  if (!have) { await obsReq('CreateInput', {sceneName: scene, inputName: OBS_SOURCE, inputKind: 'browser_source', inputSettings: set, sceneItemEnabled: true}); return 'added'; }
  await obsReq('SetInputSettings', {inputName: OBS_SOURCE, inputSettings: set, overlay: true});
  const here = ((await obsReq('GetSceneItemList', {sceneName: scene})).sceneItems || []).some(i => i.sourceName === OBS_SOURCE);
  if (!here) await obsReq('CreateSceneItem', {sceneName: scene, sourceName: OBS_SOURCE, sceneItemEnabled: true});
  return here ? 'updated' : 'added'; }
const OBS_STEPS = ['Find OBS', 'Connect', 'Picture', 'Scenes', 'Check'];
function openObsWizard(step = 0){
  if (volNo('setup')) return;
  const m = modal('Connect OBS, step by step', `<ol class="steps" aria-label="Steps">${OBS_STEPS.map((s, i) => `<li ${i === step ? 'aria-current="step" class="now"' : i < step ? 'class="done"' : ''}>${s}</li>`).join('')}</ol><div id="wzB"></div><div class="row" style="margin-top:14px"><button id="wzP" ${step ? '' : 'hidden'}>◀ Back</button><span class="grow"></span><button class="acc" id="wzN">${step === 4 ? 'Finish' : 'Next ▶'}</button></div>`, null), B = $('#wzB', m), N = $('#wzN', m);
  $('#wzP', m).onclick = () => openObsWizard(step - 1); N.onclick = () => step === 4 ? m.classList.remove('open') : openObsWizard(step + 1);
  const st = db.settings, here = () => B.isConnected && $('#wzB') === B;
  const setObs = o => { st.obs = obsClean({url: OBS_URL, ...obsCfg(), ...o}); save(); };
  [async () => { B.innerHTML = '<p>Looking for OBS on this computer…</p>'; N.disabled = true; const d = await obsDetect(); if (!here()) return; N.disabled = !d.found;
      B.innerHTML = d.found ? `<p class="pfsum ok">✓ OBS is running and ready to connect</p><p class="muted">At ${esc(d.url)}${d.auth ? ', with a password' : ', without a password'}.</p>` : `<p class="pfsum warn">! OBS isn’t answering yet</p>
        ${d.installed === false ? '<p>OBS Studio doesn’t seem to be installed for this Windows user. It is free: get it from <b>obsproject.com</b>, open it once, then look again.</p>' : `<ol><li>Open <b>OBS Studio</b>${d.server === false ? '. Its WebSocket server is switched <b>off</b> now' : ''}.</li><li>Choose <b>Tools → WebSocket Server Settings</b>.</li><li>Tick <b>Enable WebSocket server</b>, then <b>OK</b>.</li></ol>`}
        <p class="muted">Is OBS on another computer? Type its address: in OBS, <b>Show Connect Info</b> gives it.</p><div class="row"><input id="wzU" value="${esc(obsCfg().url || OBS_URL)}" class="grow" aria-label="OBS address"><button class="sm" id="wzA">↻ Look again</button></div>`;
      if (d.found) setObs({url: d.url}); else $('#wzA', m).onclick = () => { setObs({url: $('#wzU', m).value.trim() || OBS_URL}); openObsWizard(0); }; },
   () => { const draw = () => { if (!here()) return false; const s = $('#wzS', m); if (s) s.innerHTML = obsStateHTML(); N.disabled = !OBSC.ok; return true; };
      B.innerHTML = `<p>If OBS asks for a password: in OBS, <b>Tools → WebSocket Server Settings → Show Connect Info</b>, and copy the <b>Server Password</b>.</p><div class="row"><input type="password" id="wzW" class="grow" autocomplete="off" aria-label="OBS password" placeholder="Server password (empty if OBS has none)" value="${esc(obsPw())}"><button class="acc" id="wzC">Connect</button></div><p id="wzS" role="status"></p><p class="muted">The password stays on this computer. It is not in your library, backups or exports.</p>`;
      const go = () => { const v = $('#wzW', m).value; if (v) localStorage.setItem('sanctuary-obs-pw', v); else localStorage.removeItem('sanctuary-obs-pw'); setObs({on: true}); obsConnect(); };
      $('#wzC', m).onclick = go; $('#wzW', m).onkeydown = e => { if (e.key === 'Enter') go(); }; OBSC.subs.add(draw); draw(); },
   async () => { const c = sgCfg(); let info = host && host.remoteInfo ? await host.remoteInfo() : null; if (!here()) return;
      B.innerHTML = `<p>What should OBS get from SanctuaryCue?</p>
        <label class="chk big"><input type="radio" name="wzK" value="words" ${c.obsFull ? '' : 'checked'}> <span><b>The words and graphics, see-through</b><br><span class="muted">Put it over the camera in OBS. For most churches.</span></span></label>
        <label class="chk big"><input type="radio" name="wzK" value="full" ${c.obsFull ? 'checked' : ''}> <span><b>The full service</b><br><span class="muted">Everything the room sees: backgrounds, pictures, videos and slides.</span></span></label>
        <p style="margin-bottom:4px">Put it into the OBS scene</p><div class="row"><select id="wzSc" class="grow" aria-label="OBS scene">${OBSC.scenes.map(s => `<option ${s === OBSC.last ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select><button class="acc" id="wzAdd" ${OBSC.ok && host ? '' : 'disabled'}>Add it to OBS for me</button></div>
        <p id="wzR" role="status" class="muted">It adds a Browser source called “${OBS_SOURCE}” to that scene, or updates the one that is there. Nothing else in OBS is changed.</p>`;
      B.querySelectorAll('[name=wzK]').forEach(r => r.onchange = () => { c.obsFull = r.value === 'full'; save(); broadcast(); });
      $('#wzAdd', m).onclick = async () => { const b = $('#wzAdd', m), sc = $('#wzSc', m).value; b.disabled = true;
        try { if (!info.obs) { info = await host.remoteEnable(true, 'obs'); OBS_ON = !!(info && info.obs); obsLast = ''; pushObs(); }
          const far = !/^wss?:\/\/(127\.|localhost|\[::1\])/.test(obsCfg().url || OBS_URL), base = far ? info.urls[0] : info.local; if (!base) throw new Error('this computer has no network address OBS could use');
          const how = await obsAddSource(sc, `${base}/obs?key=${info.obsKey}`); if (here()) $('#wzR', m).innerHTML = `<b style="color:#5fd37a">✓ ${how === 'added' ? 'Added to' : 'Updated in'} “${esc(sc)}”</b>`; }
        catch (e) { if (here()) $('#wzR', m).innerHTML = `<b style="color:#e8a33d">OBS said: ${esc(e.message)}</b>`; } if (here()) b.disabled = false; }; },
   () => { const r = (obsClean(obsCfg()) || {rules: {}}).rules, one = (k, n, v) => `<div><label>${n}</label><select data-w="${k}"><option value="">Don’t switch</option>${[...new Set([...OBSC.scenes, ...(v ? [v] : [])])].map(s => `<option ${s === v ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>`;
      B.innerHTML = `<p>Should OBS change scene by itself while you run the service? You can leave these as they are.</p><div class="grid2">${one('other', 'Usually', r.other)}${one('video', 'While a video plays', r.video)}${one('clear', 'When the screens are cleared', r.clear)}${one('type.scripture', 'For Scripture', r.type && r.type.scripture)}</div><p class="muted">More, for each kind of item, under <b>Stream Overlay → Set up OBS scene switching</b>.</p>`;
      B.querySelectorAll('[data-w]').forEach(e => e.onchange = () => { const x = structuredClone(r); B.querySelectorAll('[data-w]').forEach(q => { const k = q.dataset.w; if (k.startsWith('type.')) (x.type ||= {})[k.slice(5)] = q.value; else x[k] = q.value; }); setObs({rules: x}); }); },
   async () => { B.innerHTML = '<p class="muted">Checking…</p>'; const c = panelCfg(); if (c.hidden.includes('strm')) { c.hidden = c.hidden.filter(x => x !== 'strm'); applyPanels(); save(); } await new Promise(r => setTimeout(r, 600)); const l = await streamReady(); if (!here()) return;
      B.innerHTML = readyListHTML(l) + '<p class="muted">The <b>Livestream</b> box on the right now shows how OBS is doing, with its scenes. Start streaming in OBS when you are ready.</p>'; B.querySelectorAll('[data-rfix]').forEach(x => x.onclick = () => { m.classList.remove('open'); l[+x.dataset.rfix].fix.run(); }); }
  ][step]();
}

/* --- Program and Preview in the Livestream box: click a scene; with Preview on it waits there for Take --- */
function renderObsStrip(){
  const el = $('#stObs'); if (!el) return; const k = JSON.stringify([obsCfg().on, OBSC.ok, OBSC.scenes, OBSC.last, OBSC.preview, OBSC.studio, (obsCfg().presets || []).map(p => [p.id, p.name]), obsCfg().preset]); if (el._k === k) return; el._k = k;
  if (!obsCfg().on) { el.innerHTML = ''; return; }
  if (!OBSC.ok) { el.innerHTML = '<div class="row" style="margin-top:6px"><button class="sm" id="soRe">↻ Connect to OBS now</button></div>'; $('#soRe').onclick = () => obsConnect(); return; }
  const ps = obsCfg().presets || [];
  el.innerHTML = `<div class="obscn" role="group" aria-label="OBS scenes">${OBSC.scenes.map((s, i) => `<button class="sm ${s === OBSC.last ? 'pgm' : ''} ${OBSC.studio && s === OBSC.preview ? 'pvw' : ''}" data-osc="${i}" title="${OBSC.studio ? 'Put on OBS’s Preview (double-click: take it at once)' : 'Switch OBS to this scene'}">${esc(s)}</button>`).join('')}</div>
    <div class="row" style="margin-top:4px"><label class="chk grow" title="OBS’s studio mode: scenes wait on Preview until you take them"><input type="checkbox" id="soSt" ${OBSC.studio ? 'checked' : ''}> Preview and Program</label>${ps.length ? `<select id="soPs" aria-label="Saved set of scenes" title="Which set of automatic scenes is used"><option value="">Scenes…</option>${ps.map(p => `<option value="${p.id}" ${p.id === obsCfg().preset ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}<button class="sm ${OBSC.studio ? 'acc' : ''}" id="soTk" ${OBSC.studio ? '' : 'disabled'}>Take ▶</button></div>`;
  el.querySelectorAll('[data-osc]').forEach(b => { const s = OBSC.scenes[+b.dataset.osc]; b.onclick = () => OBSC.studio ? obsPreview(s) : obsScene(s); b.ondblclick = () => obsScene(s); });
  $('#soSt').onchange = e => obsStudio(e.target.checked); $('#soTk').onclick = obsTake; if ($('#soPs')) $('#soPs').onchange = e => { if (e.target.value) { obsPresetUse(e.target.value); toast('OBS scenes: “' + ps.find(p => p.id === e.target.value).name + '”'); } };
}
