"use strict";
/* --- lower thirds: a name or reference over whatever is on screen --- */
let ltTimer = null;
const LT_LOOKS = [['band', 'Band with a coloured edge'], ['bar', 'Full-width bar'], ['tag', 'Name tag'], ['minimal', 'Text only, underlined'], ['glass', 'Frosted glass']];
const LT_ANIMS = [['slide', 'Slide in'], ['rise', 'Rise up'], ['wipe', 'Wipe'], ['fade', 'Fade'], ['zoom', 'Zoom'], ['cut', 'No animation']];
const ltList = () => db.ltSaved ||= [];
function ltShow(l1, l2, secs){
  l1 = String(l1 || '').trim(); l2 = String(l2 || '').trim(); clearTimeout(ltTimer);
  if (!l1 && !l2) return ltHide();
  live.lt = {l1, l2, n: Date.now()}; broadcast(); renderLtState();
  if (secs > 0) { const n = live.lt.n; ltTimer = setTimeout(() => { if (live.lt && live.lt.n === n) ltHide(); }, secs * 1000); }
}
function ltHide(){ clearTimeout(ltTimer); if (!live.lt) return; live.lt = null; broadcast(); renderLtState(); }
function renderLtState(){ const b = $('#ltShow'); if (b) { b.classList.toggle('on', !!live.lt); b.textContent = live.lt ? 'Showing' : 'Show'; } }
function renderLtTpl(){ const s = $('#ltTpl'); if (!s) return;
  s.innerHTML = `<option value="">${ltList().length ? 'Saved lower thirds…' : 'No saved lower thirds yet'}</option>` + ltList().map((x, i) => `<option value="${i}">${esc([x.l1, x.l2].filter(Boolean).join(' · '))}</option>`).join('')
    + (ltList().length ? '<option value="del">✕ Remove one…</option>' : ''); }
function ltFromScreen(){
  const it = findItem(live.itemId), sl = live.slides[live.index];
  if (sl && sl.ref) return {l2: sl.ref};
  if (it && it.type === 'scripture') return {l2: itemTitle(it)};
  if (it && it.type === 'song') { const s = song(it.songId); return s ? {l1: s.title, l2: s.author || ''} : null; }
  return null; }
function wireLowerThird(){
  renderLtTpl(); renderLtState();
  $('#ltTpl').onchange = async e => { const v = e.target.value; e.target.value = ''; if (!v) return;
    if (v === 'del') { const opts = ltList().map((x, i) => `${i + 1}. ${[x.l1, x.l2].filter(Boolean).join(' · ')}`).join('\n');
      const n = await ask(`Remove which saved lower third? Type its number:\n${opts}`, ''); const i = +n - 1;
      if (ltList()[i]) { ltList().splice(i, 1); save(); renderLtTpl(); } return; }
    const x = ltList()[+v]; if (x) { $('#ltL1').value = x.l1 || ''; $('#ltL2').value = x.l2 || ''; } };
  $('#ltSave').onclick = () => { const l1 = $('#ltL1').value.trim(), l2 = $('#ltL2').value.trim(); if (!l1 && !l2) return toast('Type a name or a line first');
    if (!ltList().some(x => x.l1 === l1 && x.l2 === l2)) ltList().push({l1, l2}); save(); renderLtTpl(); toast('Lower third saved'); };
  $('#ltFrom').onclick = () => { const f = ltFromScreen(); if (!f) return toast('Put a Bible passage or a song on screen first');
    if (f.l1 != null) $('#ltL1').value = f.l1; $('#ltL2').value = f.l2 || ''; };
  $('#ltShow').onclick = () => ltShow($('#ltL1').value, $('#ltL2').value, +$('#ltDur').value);
  $('#ltHide').onclick = ltHide;
  for (const id of ['#ltL1', '#ltL2']) $(id).onkeydown = e => { if (e.key === 'Enter') $('#ltShow').click(); };
  $('#ltStyleBtn').onclick = openLtStyle;
}
function openLtStyle(){
  const st = db.settings.ltStyle ||= {};
  const m = modal('Lower third style', `<div class="grid3"><div><label>Look</label><select id="lsLook" style="width:100%">${LT_LOOKS.map(([v, n]) => `<option value="${v}" ${(st.look || 'band') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Comes in and goes out</label><select id="lsAn" style="width:100%">${LT_ANIMS.map(([v, n]) => `<option value="${v}" ${(st.anim || 'slide') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div style="align-self:end"><button class="sm" id="lsTry" title="Show it again in the preview to see the animation">▶ Play it</button></div></div><div class="grid3" style="margin-top:8px"><div><label>Accent colour</label><input type="color" id="lsAc" value="${esc(st.accent || '#d9a441')}" style="width:100%"></div>
      <div><label>Position</label><select id="lsPos" style="width:100%">${[['left', 'Bottom left'], ['center', 'Bottom centre'], ['right', 'Bottom right']].map(([v, n]) => `<option value="${v}" ${(st.pos || 'left') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Background darkness</label><input type="range" id="lsDk" min="40" max="100" step="5" value="${st.dark ?? 85}" style="width:100%"></div></div>
    <label style="margin-top:8px">Font</label><input id="lsFont" value="${esc(st.font || '')}" placeholder="Segoe UI (leave empty for the default)" style="width:100%">
    <div class="host" id="lsPrev" style="position:relative;width:100%;aspect-ratio:16/9;margin-top:10px;border-radius:6px;overflow:hidden;background:#000"></div>
    <p class="muted">It shows on the Output, the livestream overlay and OBS, and on the Alternate output when its <i>Audience alerts</i> are on.</p>`, null);
  const stg = createStage($('#lsPrev', m), opMediaURL);
  let n = 1;
  const draw = (hide) => stg.render({aspect: '16:9', slide: null, bg: live.bg, clearBg: false, transition: 400, timer: {}, logo: {}, bug: {}, lt: hide ? null : {l1: $('#ltL1').value || 'Pastor Sam Lee', l2: $('#ltL2').value || 'Lead Pastor', n, style: {...st}}});
  $('#lsTry', m).onclick = () => { draw(true); setTimeout(() => { n++; draw(); }, 700); };
  const upd = () => { st.look = $('#lsLook', m).value; st.anim = $('#lsAn', m).value; st.accent = $('#lsAc', m).value; st.pos = $('#lsPos', m).value; st.dark = +$('#lsDk', m).value; const f = $('#lsFont', m).value.trim(); if (f) st.font = f; else delete st.font; save(); draw(); if (live.lt) broadcast(); };
  m.querySelectorAll('input,select').forEach(el => el.oninput = el.onchange = upd); draw();
}

