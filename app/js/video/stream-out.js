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
// src: who asked. 'operator' is the main window; 'remote' (phone remote, control links), 'scene' and 'prod' (the
// Production window) can turn privacy on but never turn a locked privacy off. Returns whether it changed.
const PRIV_SRC = {remote: 'a remote or control link', scene: 'a scene', prod: 'the Production window'};
function privacySet(on, src = 'operator'){
  const want = on == null ? !live.privacy : !!on;
  if (!want && live.privacyLock) {
    if (src !== 'operator') { host && host.log && host.log('warn', `stream privacy is locked: ${PRIV_SRC[src] || src} could not turn it off`);
      toast('🔐 Stream privacy is locked on: unlock it in the main window'); return false; }
    if (!confirm('Stream privacy is locked.\n\nUnlock it and turn privacy off?')) return false;
    live.privacyLock = false; host && host.log && host.log('info', 'stream privacy unlocked');
  }
  live.privacy = want;
  host && host.log && host.log('info', 'stream privacy ' + (live.privacy ? 'on' : 'off') + (src !== 'operator' ? ` (${PRIV_SRC[src] || src})` : ''));
  if (want && recOutputNow()) toast('🔒 Privacy is on for the livestream. ⚠ The recording of the room\'s screens (Output) carries on and is not covered.');
  broadcast(); renderCamBox(); renderStreamState(); return true;
}
// Privacy Lock: set only from the main window. Locking turns privacy on; unlocking leaves it on.
function privacyLockSet(on){
  const was = live.privacy; live.privacyLock = !!on; if (live.privacyLock) live.privacy = true;
  if (!was && live.privacy && recOutputNow()) toast('🔐 Privacy is locked on for the livestream. ⚠ The recording of the room\'s screens (Output) carries on and is not covered.');
  host && host.log && host.log('info', 'stream privacy ' + (live.privacyLock ? 'locked on' : 'unlocked'));
  broadcast(); renderCamBox(); renderStreamState();
}
// What privacy covers now, for the dialog and the help
const privMuted = () => !!(live.privacyLock || privCfg().mute !== false);
const recOutputNow = () => !!(recNow.on && (recNow.files || []).some(f => / Output\.\w+$/.test(f)));
function privacyPayload(){
  if (!live.privacy) return null; const p = privCfg(), m = p.mediaId && mediaItem(p.mediaId);
  return {text: [p.text, p.sub].filter(Boolean).join('\n'), bg: m ? {kind: m.type === 'video' ? 'video' : 'image', mediaId: m.id, loop: true} : {kind: 'color', color: p.color || '#10131a'},
    theme: {...theme(), align: 'center', valign: 'middle', hideText: false}, mute: privMuted()};
}
function openPrivacy(){
  const p = privCfg(), imgs = db.media.filter(x => x.type === 'image' || x.type === 'video');
  const m = modal('🔒 Stream privacy', `<p class="muted" style="margin-top:0">While privacy is on, the livestream (the Stream window, recordings and the OBS page) shows this instead of the cameras and slides. The room's screens carry on as normal.</p>
    <div class="grid3"><div><label>Text</label><input id="pvT" value="${esc(p.text)}"></div><div><label>Second line</label><input id="pvS" value="${esc(p.sub)}" placeholder="e.g. Prayer ministry: back soon"></div>
      <div><label>Background</label><div class="row" style="gap:4px"><input type="color" id="pvC" value="${esc(p.color || '#10131a')}"><select id="pvM" class="grow"><option value="">Colour only</option>${imgs.map(x => `<option value="${x.id}" ${x.id === p.mediaId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div></div></div>
    <label class="chk" style="margin-top:8px"><input type="checkbox" id="pvMu" ${privMuted() ? 'checked' : ''} ${live.privacyLock ? 'disabled' : ''}> Mute the stream's sound too${live.privacyLock ? ' (always, while locked)' : ''}</label>
    <label class="chk"><input type="checkbox" id="pvLock" ${live.privacyLock ? 'checked' : ''}> 🔐 <b>Lock privacy on</b>: phones, Stream Deck / Companion, scenes and the Production window can't turn it off, only this window</label>
    <div class="muted" style="font-size:12px;margin-top:6px">While privacy is on:
      <ul style="margin:2px 0 0 18px;padding:0"><li>Stream window and OBS Browser Source: the privacy screen (OBS shows nothing)</li>
        <li>Stream sound: ${privMuted() ? 'muted' : '<b>not muted</b>'}</li>
        <li>Recordings of the Stream window: record the privacy screen</li>
        <li><b>Recordings of the Output (the room's screens) carry on</b>${recOutputNow() ? ': one is recording now' : ''}</li>
        <li>Cameras and sound that OBS takes directly, not through SanctuaryCue, are not covered: switch OBS's scene too</li></ul></div>
    <div class="host" id="pvPrev" style="position:relative;width:100%;aspect-ratio:16/9;margin-top:10px;border-radius:6px;overflow:hidden;background:#000"></div>
    <div class="row" style="margin-top:8px"><button class="${live.privacy ? 'acc' : ''}" id="pvGo">${live.privacy ? '🔓 Turn privacy off' : '🔒 Turn privacy on now'}</button></div>`, null);
  const st = createStage($('#pvPrev', m), opMediaURL);
  const draw = () => { const was = live.privacy; live.privacy = true; const pp = privacyPayload(); live.privacy = was;
    st.render({aspect: '16:9', bg: pp.bg, clearBg: false, slide: {text: pp.text}, theme: pp.theme, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}}); };
  const upd = () => { p.text = $('#pvT', m).value; p.sub = $('#pvS', m).value; p.color = $('#pvC', m).value; p.mediaId = $('#pvM', m).value; p.mute = $('#pvMu', m).checked; save(); draw(); if (live.privacy) broadcast(); };
  m.querySelectorAll('input:not(#pvLock),select').forEach(el => el.oninput = el.onchange = upd);
  $('#pvLock', m).onchange = e => { privacyLockSet(e.target.checked); openPrivacy(); };
  $('#pvGo', m).onclick = () => { privacySet(); openPrivacy(); };
  draw();
}

const mixCfg = () => db.settings.mix ||= mixClean(null);
// the cameras on the stream now (a layout's cameras too), for audio that follows video
function onAirCams(){
  const r = live.cams && live.cams.stream; if (!r || r.black || !r.camId) return [];
  const l = layById(r.camId), ids = l ? [l.back, ...l.boxes.map(b => b.src)] : [r.camId];
  if (r.mix && r.mix.camId && (r.mix.a || 0) >= .5) ids.push(r.mix.camId);
  return ids.filter(id => camById(id));
}
function mixPayload(){
  const x = mixCfg(); if (!x.sources.length && !x.sink) return null;
  return {...x, solo: live.mixSolo || [], onAir: onAirCams(), muted: !!(live.privacy && privMuted()) || sgMuted()};
}
// Changes to the mix, from the mixer window or the Production window. Everything goes through mixClean,
// so nothing outside its limits is ever stored or sent on. Returns what is wrong, or ''.
const MIX_SET = new Set(['gain', 'delay', 'mute', 'follow', 'name', 'trim', 'ch', 'pair', 'pan', 'cut', 'stream', 'room', 'sil', ...['on', 'th', 'range', 'hold', 'rel'].map(k => 'gate.' + k), ...['on', 'th', 'ratio', 'atk', 'rel', 'make'].map(k => 'comp.' + k), 'eq.on', 'eq.b']);
const mixPut = (o, path, v) => { const p = path.split('.'), l = p.pop(); for (const k of p) o = o[k] ||= {}; o[l] = v; };
function mixCmd(c){
  const x = mixCfg(), s = x.sources.find(v => v.id === c.id), no = t => { if (VIEW === 'control') toast(t); return t; }, same = o => `“${o.name}” already brings that sound: the same channel twice only gets louder and hollow`;
  if (c.op === 'add' && c.deviceId) { if (x.sources.length >= MIX_MAX.sources) return no(`At most ${MIX_MAX.sources} sources`);
    const n = mixCleanSource({...(c.set && typeof c.set === 'object' ? c.set : {}), id: uid(), deviceId: String(c.deviceId), label: String(c.label || ''), name: (c.set && c.set.name) || mixLabel(c.label || 'Sound').slice(0, 40)}), d = n && mixDup(x.sources, n); if (!n) return no('That sound input can’t be used'); if (d) return no(same(d)); x.sources.push(n); }
  else if (c.op === 'del') { x.sources = x.sources.filter(v => v !== s); live.mixSolo = (live.mixSolo || []).filter(id => id !== c.id); }
  else if (c.op === 'set' && s && MIX_SET.has(c.field)) { const t = structuredClone(s); mixPut(t, c.field, c.value); if (c.field === 'ch' || c.field === 'pair') { const d = mixDup(x.sources, mixCleanSource(t)); if (d) return no(same(d)); } Object.assign(s, mixCleanSource(t)); }
  else if (c.op === 'dev' && s && c.deviceId) { const t = {...s, deviceId: String(c.deviceId), label: String(c.label || '')}, d = mixDup(x.sources, t); if (d) return no(same(d)); Object.assign(s, t); }
  else if (c.op === 'master' && ['gain', 'mute', 'delay', 'lim.on', 'lim.ceil'].includes(c.field)) mixPut(x.master, c.field, c.value);
  else if (c.op === 'room' && ['on', 'gain', 'mute', 'sink', 'label', 'lim.on', 'lim.ceil'].includes(c.field)) mixPut(x.room, c.field, c.value);
  else if (c.op === 'mon' && ['sink', 'label', 'gain', 'all'].includes(c.field)) mixPut(x.mon, c.field, c.value);
  else if (c.op === 'sink') { x.sink = String(c.value || ''); x.sinkLabel = String(c.label || ''); }
  else if (c.op === 'solo' && s) { const l = live.mixSolo || []; live.mixSolo = (c.value == null ? !l.includes(s.id) : c.value) ? [...l.filter(id => id !== s.id), s.id] : l.filter(id => id !== s.id); if (live.mixSolo.length && !x.mon.sink) no('Solo is only heard in the headphones: choose them in the mixer first'); }
  else return 'unknown';
  if (c.op !== 'solo') { db.settings.mix = mixClean(x); saveSetting('mix'); }
  broadcast(); if (typeof renderMixer === 'function') renderMixer(); return '';
}
/* mixer presets: every level, setting and route under a name. A preset made with another desk keeps the devices of today
   where it can: a source is matched by its number, then by its name. */
function mixPresetSave(name){ const n = String(name || '').trim().slice(0, 60) || 'Preset', p = {id: uid(), name: n, mix: structuredClone(mixCfg())}; db.mixPresets = mixCleanPresets([...(db.mixPresets || []).filter(x => x.name !== n), p]); mixCfg().preset = p.id; save(); return p.id; }
function mixPresetUse(key){ const p = (db.mixPresets || []).find(x => x.id === key || x.name.toLowerCase() === String(key || '').trim().toLowerCase()); if (!p) { toast(`There is no mixer preset called “${key}”`); return false; }
  db.settings.mix = {...mixClean(p.mix), preset: p.id}; live.mixSolo = []; save(); broadcast(); if (typeof renderMixer === 'function') renderMixer(); return true; }

/* recording */
let recNow = {on: false};
function recSet(on){
  if (!host || !host.recStart) return toast('Recording works in the SanctuaryCue app');
  const want = on == null ? !recNow.on : !!on;
  (want ? host.recStart(recWhatCfg()) : host.recStop()).then(r => { if (r && r.ok === false) toast('⚠ ' + r.error); else if (r && r.note) toast('⚠ Recording, but ' + r.note); if (r) { recNow = r; renderStreamState(); broadcast(); } });
}
function recPayload(){ return {...recNow, privacy: !!live.privacy, privacyLock: !!live.privacyLock}; }
if (VIEW === 'control' && host && host.onRec) {
  host.onRec(s => { const was = recNow.on, before = recNow; recNow = s; if (was && !s.on && s.last) toast(`🎥 Recording saved: ${s.last.file}${s.last.why ? ' (' + s.last.why + ')' : ''}`);
  else if (!s.on && s.last && s.last.mp4 && !(before.last && before.last.mp4)) toast(`🎥 Also saved as MP4: ${s.last.file}`); renderStreamState(); broadcast(); });
}
// privacy and recording at the top of the Live cameras box
function renderStreamState(){
  const b = $('#camStream'); if (!b) return;
  b.innerHTML = `<button class="sm ${live.privacy ? 'privon' : ''}" id="csPriv" title="Show the privacy screen on the livestream only (right-click to set it up)">${live.privacyLock ? '🔐 Privacy LOCKED' : live.privacy ? '🔒 Privacy ON' : '🔓 Privacy'}</button>
    ${live.privacy ? `<button class="sm" id="csLock" title="${live.privacyLock ? 'Unlock: privacy stays on, but remotes and scenes can turn it off again' : 'Lock privacy on: only this window can turn it off'}">${live.privacyLock ? 'Unlock' : '🔐 Lock'}</button>` : ''}
    <button class="sm ${recNow.on ? 'recon' : ''}" id="csRec" title="Record the Stream window with the sound mix">${recNow.on ? '■ Stop recording' : '● Record'}</button><span class="muted" id="csRecT"></span>`;
  $('#csPriv').onclick = () => privacySet(); $('#csPriv').oncontextmenu = e => { e.preventDefault(); openPrivacy(); };
  if ($('#csLock')) $('#csLock').onclick = () => privacyLockSet(!live.privacyLock);
  $('#csRec').onclick = () => recSet();
  if (live.privacy && recOutputNow()) b.insertAdjacentHTML('beforeend', '<span class="privrec" id="csPrivRec" title="Privacy covers the livestream and the Stream recording only. The recording of the Output (the room\'s screens) carries on and is not covered.">⚠ Room recording continues: privacy does not cover it</span>');
}
if (VIEW === 'control') setInterval(() => { const t = $('#csRecT'); if (t) t.textContent = recNow.on ? recClock(recNow.since) + (recNow.stalled ? ' ⚠ nothing arriving' : '') : ''; }, 1000);
const recClock = since => { const s = Math.max(0, Math.round((Date.now() - since) / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
