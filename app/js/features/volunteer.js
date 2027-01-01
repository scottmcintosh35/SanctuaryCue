"use strict";
/* --- volunteer mode: only the controls for running the service. What a volunteer may do, and the buttons they get, are in
   settings.vol (volunteer/model.js); the simple screen is volunteer/workspace.js. --- */
const TRAINING = REHEARSAL && new URLSearchParams(location.search).get('training') === '1';
const VOL_OLD = {view: 'classic', perms: {setup: true}, quick: [], call: ''};   // as it was before 1.45, and what a rehearsal may do
const volOn = () => REHEARSAL || !!(db && db.settings && db.settings.volOn);
const volCfg = () => TRAINING ? {...(db.settings.vol || {perms: {}, quick: [], call: ''}), view: 'simple'} : REHEARSAL ? VOL_OLD : db.settings.vol || VOL_OLD;
const volSimple = () => volOn() && volCfg().view === 'simple';
const volMay = k => !volOn() || volAllowed(volCfg(), k);
// used at the top of a function: true when a volunteer may not do this (and says so)
function volNo(k){ if (volMay(k)) return false; toast('Not available in volunteer mode. 🔒 at the top goes back to the full app.'); return true; }
// what is hidden without each permission. Functions and keys check volMay themselves: hiding is for the eyes.
const VOL_ZONES = {screens: '#openOut,#outToggle', schedule: '#svcSel', check: '#sunBtn', setup: '#svcCal,#stMix,#stReady,#stSet,#camLay,#camProd,#camSetup,#snEdit,#stObs button', ...Object.fromEntries(['audio', 'alert', 'lt', 'ticker', 'stage', 'notes', 'timer', 'strm', 'cam'].map(k => [k, `#right [data-panel=${k}]`]))};
function volZones(){ for (const [k, sel] of Object.entries(VOL_ZONES)) { const no = volOn() && !volMay(k); document.querySelectorAll(sel).forEach(e => e.classList.toggle('volno', no)); } }
function volApply(){ const b = document.body.classList; b.toggle('vol', volOn()); hmPlace(volOn()); volZones(); volLayout(volSimple()); renderService(); renderSlides(); }
function volEnter(quiet){ db.settings.volOn = true; save(); volApply(); if (!quiet) toast('Volunteer mode: only the controls for running the service. 🔒 at the top goes back to the full app.'); }
async function volLeave(){
  const st = db.settings;
  if (st.volPin) { const p = await ask('Type the PIN to leave volunteer mode', '', 'password'); if (p == null) return;
    if (await sha256b64('sc-vol:' + p) !== st.volPin) return toast('That PIN is not right'); }
  st.volOn = false; save(); volApply(); toast('Back to the full app');
}
const VOL_Q_NEW = {audioId: '', secs: 0, text: '', l1: '', l2: '', mins: 5, scr: 'standby', scene: '', obs: ''};
const volLook = () => ({audio: id => audioItem(id)?.name, scene: id => db.scenes.find(s => s.id === id)?.name, scr: k => sgScreenName(k)});
function openVolunteer(){
  const st = db.settings, v = st.vol ? structuredClone(st.vol) : {view: 'simple', perms: {}, quick: [], call: ''};
  const m = modal('🔒 Volunteer mode', `<p class="muted" style="margin-top:0">For whoever runs the service. The library, editing, settings and Displays are hidden, so nothing gets changed by accident.</p>
    <fieldset class="acf vpv"><legend>Screen</legend>
      <label><input type="radio" name="vpView" value="simple" ${v.view === 'simple' ? 'checked' : ''}><b>Simple</b><span>Large buttons for touch, what is live and what comes next, and your own buttons</span></label>
      <label><input type="radio" name="vpView" value="classic" ${v.view === 'classic' ? 'checked' : ''}><b>Classic</b><span>The usual window with less on it</span></label></fieldset>
    <details class="vpd" id="vpPerms"><summary>What volunteers may do <span class="muted" id="vpPn"></span></summary><div class="vpp">${VOL_PERMS.map(([k, n, d]) => `<label class="chk" ${d ? `title="${esc(d)}"` : ''}><input type="checkbox" data-vp="${k}" ${volAllowed(v, k) ? 'checked' : ''}><span>${esc(n)}${d ? `<small>${esc(d)}</small>` : ''}</span></label>`).join('')}</div></details>
    <details class="vpd" id="vpQuick"><summary>Their own buttons <span class="muted" id="vpQn"></span></summary><p class="muted">Up to ${VOL_MAX.quick}, at the bottom of the simple screen. They work even if you switched that part off above.</p><div id="vpQ"></div></details>
    <label for="vpCall">Who to ask for help (shown under 🚨 Emergency)</label><textarea id="vpCall" rows="2" maxlength="${VOL_MAX.call}" placeholder="e.g. Sam at the sound desk, or call 555 0123">${esc(v.call)}</textarea>
    <label for="vpPin">PIN to leave volunteer mode (optional)</label><div class="row" style="align-items:center"><input id="vpPin" type="password" inputmode="numeric" maxlength="12" placeholder="${st.volPin ? 'A PIN is set: type a new one to change it' : 'No PIN: anyone can leave'}" style="width:290px">${st.volPin ? '<button class="sm" id="vpClr">Remove the PIN</button>' : ''}</div>
    <label class="chk" style="margin-top:10px;display:flex"><input type="checkbox" id="vpStart" ${st.volStart ? 'checked' : ''}> Always start SanctuaryCue in volunteer mode</label>
    <p class="muted" style="font-size:12px">The PIN stops accidents; it isn't a password for keeping someone out of this computer. The phone remote and Stream Deck buttons keep working.</p>
    <div class="row"><button id="vpTrain">🎓 Practise…</button><button id="vpCard">🖨 Quick-reference guide…</button><button id="vpSave" title="Keep these choices without switching volunteer mode on now">Save only</button></div>`,
    () => false, 'Turn on volunteer mode');
  m.querySelector('[data-s]').onclick = async () => { if (!await store()) return; m.classList.remove('open'); volEnter(); };
  const store = async () => { const p = $('#vpPin', m).value.trim(); if (p && p.length < 4) { a11yError(m, 'The PIN needs at least 4 digits or letters'); $('#vpPin', m).focus(); return false; }
    const bad = v.quick.findIndex(q => !volQuickReady(q)); if (bad >= 0) { a11yError(m, `Button ${bad + 1} (${VOL_QUICK[v.quick[bad].a].n}) still needs to be filled in`); $('#vpQuick', m).open = true; return false; }
    if (p) st.volPin = await sha256b64('sc-vol:' + p);
    v.view = m.querySelector('[name=vpView]:checked').value; v.call = $('#vpCall', m).value; m.querySelectorAll('[data-vp]').forEach(c => { v.perms[c.dataset.vp] = c.checked; });
    st.vol = volClean(v); st.volStart = $('#vpStart', m).checked; save(); return true; };
  const count = () => { $('#vpPn', m).textContent = `${m.querySelectorAll('[data-vp]:checked').length} of ${VOL_PERMS.length}`; $('#vpQn', m).textContent = v.quick.length ? String(v.quick.length) : 'none yet'; };
  const drawQ = () => { const L = volLook(), audios = db.audio, opt = (l, cur, none) => (none ? `<option value="">${none}</option>` : '') + l.map(([k, n]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
    const F = {audioId: q => `<select data-f="audioId" aria-label="Audio">${opt(audios.map(a => [a.id, a.name]), q.audioId, audios.length ? 'Choose…' : 'No audio in the library yet')}</select>`, text: q => `<input data-f="text" aria-label="Text" placeholder="Text" value="${esc(q.text)}">`, l1: q => `<input data-f="l1" aria-label="Name" placeholder="Name" value="${esc(q.l1)}">`, l2: q => `<input data-f="l2" aria-label="Second line" placeholder="Second line" value="${esc(q.l2)}">`,
      secs: q => `<input data-f="secs" type="number" min="0" max="600" aria-label="Seconds" title="Seconds (empty: until hidden)" placeholder="secs" value="${q.secs || ''}" style="width:72px;flex:none">`, mins: q => `<input data-f="mins" type="number" min="0.5" step="0.5" max="600" aria-label="Minutes" title="Minutes" value="${q.mins}" style="width:72px;flex:none">`,
      scr: q => `<select data-f="scr" aria-label="Livestream screen">${opt(SG_SCREENS, q.scr)}</select>`, scene: q => `<select data-f="scene" aria-label="Scene">${opt(db.scenes.map(s => [s.id, s.name]), q.scene, db.scenes.length ? 'Choose…' : 'No camera scenes yet')}</select>`, obs: q => `<input data-f="obs" aria-label="OBS scene" placeholder="OBS scene" value="${esc(q.obs)}" list="vpObs">`};
    $('#vpQ', m).innerHTML = v.quick.map((q, i) => `<div class="row vpq" data-i="${i}"><b>${esc(VOL_QUICK[q.a].n)}</b><input data-f="name" aria-label="Name on the button" title="Name on the button" maxlength="${VOL_MAX.name}" placeholder="${esc(volQuickName({...q, name: ''}, L))}" value="${esc(q.name)}">${(VOL_QUICK[q.a].f || []).map(f => F[f](q)).join('')}<button class="sm" data-up title="Earlier" ${i ? '' : 'disabled'}>▲</button><button class="sm" data-rm title="Remove this button">✕</button></div>`).join('')
      + (v.quick.length < VOL_MAX.quick ? `<select id="vpAdd" aria-label="Add a button"><option value="">＋ Add a button…</option>${Object.entries(VOL_QUICK).map(([k, d]) => `<option value="${k}">${esc(d.n)}</option>`).join('')}</select>` : '') + `<datalist id="vpObs">${OBSC.scenes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>`;
    m.querySelectorAll('.vpq').forEach(r => { const i = +r.dataset.i, q = v.quick[i]; r.querySelectorAll('[data-f]').forEach(e => e.onchange = () => { q[e.dataset.f] = e.type === 'number' ? +e.value || 0 : e.value; }); r.querySelector('[data-rm]').onclick = () => { v.quick.splice(i, 1); drawQ(); }; r.querySelector('[data-up]').onclick = () => { v.quick.splice(i - 1, 0, v.quick.splice(i, 1)[0]); drawQ(); }; });
    if ($('#vpAdd', m)) $('#vpAdd', m).onchange = e => { const a = e.target.value; if (!a) return; const q = {id: uid(), a, name: ''}; for (const f of VOL_QUICK[a].f || []) q[f] = VOL_Q_NEW[f]; v.quick.push(q); drawQ(); m.querySelector(`.vpq[data-i="${v.quick.length - 1}"] [data-f]:not([data-f=name])`)?.focus(); }; count(); };
  m.firstElementChild.classList.add('wide'); drawQ(); m.querySelectorAll('[data-vp]').forEach(c => c.onchange = count);
  $('#vpTrain', m).onclick = async () => { if (await store()) openTraining(); }; $('#vpCard', m).onclick = async () => { if (await store()) openQuickCard(openVolunteer); }; $('#vpSave', m).onclick = async () => { if (await store()) { m.classList.remove('open'); volApply(); toast('Saved'); } };
  if ($('#vpClr', m)) $('#vpClr', m).onclick = () => { delete st.volPin; save(); toast('PIN removed'); m.classList.remove('open'); openVolunteer(); };
}
