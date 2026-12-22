"use strict";
/* --- slide actions: things that happen by themselves when a slide goes live --- */
const ACTIONS = {
  audio: {n: '▶ Play audio', d: a => `Play “${audioItem(a.audioId)?.name || 'missing audio'}”`},
  audioStop: {n: '■ Stop the audio', d: () => 'Stop the audio'},
  audioFade: {n: '↘ Fade out the audio', d: a => `Fade out the audio over ${a.secs || 3} s`},
  clearBg: {n: 'Clear the background', d: () => 'Clear the background'},
  logo: {n: 'Show the logo screen', d: () => 'Show the logo screen'},
  black: {n: 'Fade to black', d: () => 'Fade to black'},
  msg: {n: 'Show an alert', d: a => `Alert “${a.text || ''}”${a.secs ? ` for ${a.secs} s` : ''}`},
  next: {n: 'Go to the next item', d: a => `Go to the next item after ${a.secs || 0} s`},
  obs: {n: 'Switch the OBS scene', d: a => `OBS scene “${a.scene || ''}”`},
  lt: {n: 'Show a lower third', d: a => `Lower third “${[a.l1, a.l2].filter(Boolean).join(' · ')}”${a.secs ? ` for ${a.secs} s` : ''}`},
  ltHide: {n: 'Hide the lower third', d: () => 'Hide the lower third'},
  slt: {n: 'Lower third on the livestream only', d: a => `Livestream lower third “${[a.l1, a.l2].filter(Boolean).join(' · ')}”${a.secs ? ` for ${a.secs} s` : ''}`},
  sltHide: {n: 'Hide the livestream’s lower third', d: () => 'Hide the livestream’s lower third'},
  sscr: {n: 'Livestream screen on or off', d: a => a.scr ? `Livestream screen “${sgScreenName(a.scr)}”` : 'Take the livestream screen off'}
};
const slideActs = (it, i) => ((it && it.actions) || {})[i] || [];
function actBadge(it, i){ const a = slideActs(it, i); return `<span class="act ${a.length ? 'on' : ''}" data-act="${i}" title="${a.length ? esc(a.map(x => ACTIONS[x.a]?.d(x) || '').join('\n')) + '\n\nClick to change' : 'Slide actions: play audio, clear, show the logo, switch OBS scene… when this slide goes live'}">⚡${a.length ? ' ' + a.length : ''}</span>`; }
let actNextT = null;
function runSlideActions(it, i){
  const acts = slideActs(it, i), ran = {obs: false}; if (!acts.length) return ran; clearTimeout(actNextT);
  let changed = false;
  for (const a of acts) {
    try {
      if (a.a === 'audio' && audioItem(a.audioId)) playAudio(a.audioId, {restart: true});
      else if (a.a === 'audioStop') stopAudio();
      else if (a.a === 'audioFade') fadeOutAudio(+a.secs || 3);
      else if (a.a === 'clearBg') { live.clearBg = true; changed = true; }
      else if (a.a === 'logo') { live.logo = true; changed = true; }
      else if (a.a === 'black') { live.black = true; changed = true; }
      else if (a.a === 'msg') showMessage(String(a.text || '').slice(0, 200), +a.secs || 0);
      else if (a.a === 'obs' && a.scene) { obsScene(a.scene); ran.obs = true; }
      else if (a.a === 'lt') ltShow(String(a.l1 || ''), String(a.l2 || ''), +a.secs || 0);
      else if (a.a === 'ltHide') ltHide();
      else if (a.a === 'slt') sltShow(a.l1, a.l2, +a.secs || 0);
      else if (a.a === 'sltHide') sltHide();
      else if (a.a === 'sscr') { streamScreen(a.scr || '', !!a.scr); if (a.scr && (sgCfg().screens[a.scr] || {}).obs) ran.obs = true; }
      else if (a.a === 'next') { const at = it.id + ':' + i; actNextT = setTimeout(() => { if (live.itemId + ':' + live.index !== at) return; const id = itemJump(1); if (id) goLive(id, 0); }, Math.max(0, +a.secs || 0) * 1000); }
    } catch (e) { host && host.log && host.log('warn', 'slide action failed: ' + (e.message || e)); }
  }
  if (changed) broadcast();
  return ran;
}
function editSlideActions(it, i){
  const list = slideActs(it, i).map(a => ({...a}));
  const audios = db.audio.slice().sort((a, b) => a.name.localeCompare(b.name));
  const m = modal(`Slide ${i + 1}: when it goes live`, '<div id="saBody"></div>', () => {
    const clean = list.filter(a => ACTIONS[a.a] && !(a.a === 'audio' && !a.audioId) && !(a.a === 'obs' && !a.scene) && !((a.a === 'lt' || a.a === 'slt') && !a.l1 && !a.l2));
    const acts = {...(it.actions || {})}; if (clean.length) acts[i] = clean; else delete acts[i];
    if (Object.keys(acts).length) it.actions = acts; else delete it.actions; save(); renderSlides(); renderService(); }, 'Save');
  const draw = () => {
    $('#saBody', m).innerHTML = `<p class="muted" style="margin-top:0">These happen by themselves each time slide ${i + 1} of “${esc(itemTitle(it))}” goes live, in this schedule only.</p>
      ${list.length ? list.map((a, k) => `<div class="row" style="gap:6px;margin:6px 0;align-items:center"><b style="min-width:170px">${esc(ACTIONS[a.a].n)}</b>
        ${a.a === 'audio' ? `<select data-k="${k}" data-f="audioId" style="flex:1">${audios.length ? '' : '<option value="">(no audio yet: add some in Media → Audio)</option>'}${audios.map(x => `<option value="${x.id}" ${x.id === a.audioId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
        ${a.a === 'audioFade' || a.a === 'next' ? `<input data-k="${k}" data-f="secs" type="number" min="0" max="600" value="${esc(a.secs ?? (a.a === 'next' ? 10 : 3))}" style="width:80px"> <span class="muted">seconds${a.a === 'next' ? ' later' : ''}</span><span style="flex:1"></span>` : ''}
        ${a.a === 'msg' ? `<input data-k="${k}" data-f="text" value="${esc(a.text || '')}" placeholder="Alert text" style="flex:1"><input data-k="${k}" data-f="secs" type="number" min="0" max="600" value="${esc(a.secs || '')}" placeholder="secs" style="width:70px" title="Hide after this many seconds (empty: until hidden)">` : ''}
        ${a.a === 'obs' ? `<input data-k="${k}" data-f="scene" value="${esc(a.scene || '')}" list="saScenes" placeholder="OBS scene name" style="flex:1"><datalist id="saScenes">${OBSC.scenes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>` : ''}
        ${a.a === 'sscr' ? `<select data-k="${k}" data-f="scr" style="flex:1"><option value="">Take it off</option>${SG_SCREENS.map(([v, n]) => `<option value="${v}" ${v === a.scr ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}
        ${a.a === 'lt' || a.a === 'slt' ? `<input data-k="${k}" data-f="l1" value="${esc(a.l1 || '')}" placeholder="Name" style="flex:1"><input data-k="${k}" data-f="l2" value="${esc(a.l2 || '')}" placeholder="Second line" style="flex:1"><input data-k="${k}" data-f="secs" type="number" min="0" max="600" value="${esc(a.secs ?? '')}" placeholder="secs" style="width:70px" title="Seconds, or empty until hidden">` : ''}
        ${['audioStop', 'clearBg', 'logo', 'black', 'ltHide', 'sltHide'].includes(a.a) ? '<span style="flex:1"></span>' : ''}
        <button class="sm" data-rm="${k}" title="Remove">✕</button></div>`).join('') : '<p class="muted">No actions yet.</p>'}
      <div class="row" style="margin-top:10px"><select id="saAdd"><option value="">＋ Add an action…</option>${Object.entries(ACTIONS).map(([k, v]) => `<option value="${k}">${esc(v.n)}</option>`).join('')}</select></div>
      ${list.some(a => a.a === 'obs') && !OBSC.ok ? '<p class="muted" style="font-size:12px">OBS isn\'t connected. Set it up with <b>Stream Overlay → OBS scene switching</b>.</p>' : ''}`;
    m.querySelectorAll('[data-k]').forEach(el => el.oninput = el.onchange = () => { const a = list[+el.dataset.k]; a[el.dataset.f] = el.type === 'number' ? (el.value === '' ? undefined : +el.value) : el.value; });
    m.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { list.splice(+b.dataset.rm, 1); draw(); });
    $('#saAdd', m).onchange = e => { const k = e.target.value; if (!k) return; const a = {a: k};
      if (k === 'audio') a.audioId = audios[0]?.id || ''; if (k === 'next') a.secs = 10; if (k === 'audioFade') a.secs = 3; if (k === 'lt' || k === 'slt') a.secs = 15; if (k === 'sscr') a.scr = 'standby'; list.push(a); draw(); };
  };
  draw();
}

