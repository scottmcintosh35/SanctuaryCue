"use strict";
/* --- What goes out on the livestream (control window): privacy, the sound mix and recording.
   Privacy replaces the Stream window (and the OBS page) with a privacy screen and, if chosen, mutes the stream's sound,
   while the room's screens carry on. The mix settings are db.settings.mix; the Stream window plays and records them
   (video/sound.js). Recording is started and stopped through the main process, which writes the file. --- */
// the recording's picture size: always 1080p or 720p (scaled, with black edges if the window isn't 16:9), or the Stream window's own
const REC_SIZES = [['1080', '1920 × 1080'], ['720', '1280 × 720'], ['window', 'Window size']];
const REC_WHAT = [['stream', 'Stream window'], ['output', 'Output'], ['both', 'Stream + Output']];
const recWhatCfg = () => REC_WHAT.some(r => r[0] === (db.settings.recWhat || '')) ? db.settings.recWhat : 'stream';
const recSizeCfg = () => REC_SIZES.some(r => r[0] === (db.settings.recSize || '')) ? db.settings.recSize : '1080';
const privCfg = () => db.settings.privacy ||= {text: "We'll be right back", sub: '', color: '#10131a', mediaId: '', mute: true};
function privacySet(on){
  live.privacy = on == null ? !live.privacy : !!on;
  host && host.log && host.log('info', 'stream privacy ' + (live.privacy ? 'on' : 'off'));
  broadcast(); renderCamBox(); renderStreamState();
}
function privacyPayload(){
  if (!live.privacy) return null; const p = privCfg(), m = p.mediaId && mediaItem(p.mediaId);
  return {text: [p.text, p.sub].filter(Boolean).join('\n'), bg: m ? {kind: m.type === 'video' ? 'video' : 'image', mediaId: m.id, loop: true} : {kind: 'color', color: p.color || '#10131a'},
    theme: {...theme(), align: 'center', valign: 'middle', hideText: false}, mute: p.mute !== false};
}
function openPrivacy(){
  const p = privCfg(), imgs = db.media.filter(x => x.type === 'image' || x.type === 'video');
  const m = modal('🔒 Stream privacy', `<p class="muted" style="margin-top:0">While privacy is on, the livestream (the Stream window, recordings and the OBS page) shows this instead of the cameras and slides. The room's screens carry on as normal.</p>
    <div class="grid3"><div><label>Text</label><input id="pvT" value="${esc(p.text)}"></div><div><label>Second line</label><input id="pvS" value="${esc(p.sub)}" placeholder="e.g. Prayer ministry: back soon"></div>
      <div><label>Background</label><div class="row" style="gap:4px"><input type="color" id="pvC" value="${esc(p.color || '#10131a')}"><select id="pvM" class="grow"><option value="">Colour only</option>${imgs.map(x => `<option value="${x.id}" ${x.id === p.mediaId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div></div></div>
    <label class="chk" style="margin-top:8px"><input type="checkbox" id="pvMu" ${p.mute !== false ? 'checked' : ''}> Mute the stream's sound too</label>
    <div class="host" id="pvPrev" style="position:relative;width:100%;aspect-ratio:16/9;margin-top:10px;border-radius:6px;overflow:hidden;background:#000"></div>
    <div class="row" style="margin-top:8px"><button class="${live.privacy ? 'acc' : ''}" id="pvGo">${live.privacy ? '🔓 Turn privacy off' : '🔒 Turn privacy on now'}</button></div>`, null);
  const st = createStage($('#pvPrev', m), opMediaURL);
  const draw = () => { const was = live.privacy; live.privacy = true; const pp = privacyPayload(); live.privacy = was;
    st.render({aspect: '16:9', bg: pp.bg, clearBg: false, slide: {text: pp.text}, theme: pp.theme, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}}); };
  const upd = () => { p.text = $('#pvT', m).value; p.sub = $('#pvS', m).value; p.color = $('#pvC', m).value; p.mediaId = $('#pvM', m).value; p.mute = $('#pvMu', m).checked; save(); draw(); if (live.privacy) broadcast(); };
  m.querySelectorAll('input,select').forEach(el => el.oninput = el.onchange = upd);
  $('#pvGo', m).onclick = () => { privacySet(); openPrivacy(); };
  draw();
}

const mixCfg = () => { const x = db.settings.mix ||= {}; x.sources ||= []; x.master ||= {gain: 0, mute: false}; return x; };
// the cameras on the stream now (a layout's cameras too), for audio that follows video
function onAirCams(){
  const r = live.cams && live.cams.stream; if (!r || r.black || !r.camId) return [];
  const l = layById(r.camId), ids = l ? [l.back, ...l.boxes.map(b => b.src)] : [r.camId];
  if (r.mix && r.mix.camId && (r.mix.a || 0) >= .5) ids.push(r.mix.camId);
  return ids.filter(id => camById(id));
}
function mixPayload(){
  const x = mixCfg(); if (!x.sources.length && !x.sink) return null;
  return {sources: x.sources.map(s => ({id: s.id, deviceId: s.deviceId, gain: +s.gain || 0, mute: !!s.mute, delay: +s.delay || 0, follow: s.follow || ''})),
    master: {...x.master}, sink: x.sink || '', onAir: onAirCams(), muted: !!(live.privacy && privCfg().mute !== false)};
}
function mixCmd(c){
  const x = mixCfg(), s = x.sources.find(v => v.id === c.id);
  if (c.op === 'add' && c.deviceId) x.sources.push({id: uid(), deviceId: String(c.deviceId), label: String(c.label || ''), name: String(c.label || 'Sound').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').slice(0, 40), gain: 0, mute: false, delay: 0, follow: ''});
  else if (c.op === 'del') x.sources = x.sources.filter(v => v !== s);
  else if (c.op === 'set' && s && ['gain', 'delay', 'mute', 'follow', 'name'].includes(c.field)) s[c.field] = c.field === 'mute' ? !!c.value : c.field === 'follow' || c.field === 'name' ? String(c.value || '').slice(0, 40)
    : c.field === 'gain' ? Math.max(-60, Math.min(12, +c.value || 0)) : Math.max(0, Math.min(2000, +c.value || 0));
  else if (c.op === 'master' && ['gain', 'mute'].includes(c.field)) x.master[c.field] = c.field === 'mute' ? !!c.value : Math.max(-60, Math.min(12, +c.value || 0));
  else if (c.op === 'sink') x.sink = String(c.value || '');
  save(); broadcast();
}

/* recording */
let recNow = {on: false};
function recSet(on){
  if (!host || !host.recStart) return toast('Recording works in the SanctuaryCue app');
  const want = on == null ? !recNow.on : !!on;
  (want ? host.recStart(recWhatCfg()) : host.recStop()).then(r => { if (r && r.ok === false) toast('⚠ ' + r.error); else if (r && r.note) toast('⚠ Recording, but ' + r.note); if (r) { recNow = r; renderStreamState(); broadcast(); } });
}
function recPayload(){ return {...recNow, privacy: !!live.privacy}; }
if (VIEW === 'control' && host && host.onRec) {
  host.onRec(s => { const was = recNow.on, before = recNow; recNow = s; if (was && !s.on && s.last) toast(`🎥 Recording saved: ${s.last.file}${s.last.why ? ' (' + s.last.why + ')' : ''}`);
  else if (!s.on && s.last && s.last.mp4 && !(before.last && before.last.mp4)) toast(`🎥 Also saved as MP4: ${s.last.file}`); renderStreamState(); broadcast(); });
}
// privacy and recording at the top of the Live cameras box
function renderStreamState(){
  const b = $('#camStream'); if (!b) return;
  b.innerHTML = `<button class="sm ${live.privacy ? 'privon' : ''}" id="csPriv" title="Show the privacy screen on the livestream only (right-click to set it up)">${live.privacy ? '🔒 Privacy ON' : '🔓 Privacy'}</button>
    <button class="sm ${recNow.on ? 'recon' : ''}" id="csRec" title="Record the Stream window with the sound mix">${recNow.on ? '■ Stop recording' : '● Record'}</button><span class="muted" id="csRecT"></span>`;
  $('#csPriv').onclick = () => privacySet(); $('#csPriv').oncontextmenu = e => { e.preventDefault(); openPrivacy(); };
  $('#csRec').onclick = () => recSet();
}
if (VIEW === 'control') setInterval(() => { const t = $('#csRecT'); if (t) t.textContent = recNow.on ? recClock(recNow.since) : ''; }, 1000);
const recClock = since => { const s = Math.max(0, Math.round((Date.now() - since) / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
