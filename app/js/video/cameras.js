"use strict";
/* --- Live cameras (control window): the cameras the church has set up, which camera each screen shows behind the
   words, and digital framing (pan / tilt / zoom on the picture) with saved presets. Feeds: video/sources.js. --- */
const CAM_SCREENS = [['main', 'Output'], ['alt', 'Alternate'], ['stream', 'Stream window']];
const MEVO_GUIDE = 'https://github.com/scottmcintosh35/SanctuaryCue/blob/main/docs/MEVO_START_SETUP.md';
const camById = id => db.cameras.find(c => c.id === id);
// a source for a screen: a camera or a layout (video/layout-editor.js)
const layById = id => db.layouts.find(l => l.id === id);
// a picture or video from Media as a source of its own ('media:<id>'): a box in a layout, or the standby picture
const mediaSrc = id => { const m = typeof id === 'string' && id.startsWith('media:') && mediaItem(id.slice(6));
  return m && (m.type === 'image' || m.type === 'video') ? {id, name: '🖼 ' + m.name, media: m} : null; };
const srcById = id => camById(id) || layById(id) || mediaSrc(id);
// what the screens need to draw a source: a camera with its framing, or a layout with its cameras looked up
function srcOut(id, frame){
  const c = camById(id); if (c) return {dev: camDev(c), frame: frame || null, camId: c.id};
  const one = (v, fr) => v === 'slide' ? 'slide' : typeof v === 'string' && v.startsWith('#') ? {color: v} : camById(v) ? {kind: 'camera', ...camDev(camById(v)), frame: fr || null}
    : mediaSrc(v) ? {kind: 'media', mediaId: mediaSrc(v).media.id, video: mediaSrc(v).media.type === 'video'} : null;
  const ms = mediaSrc(id); if (ms) return {camId: id, layout: {id, back: one(id), boxes: []}};   // a picture alone fills the screen
  const l = layById(id); if (!l) return null;
  return {camId: l.id, layout: {id: l.id, back: one(l.back, l.backFrame), boxes: l.boxes.map(b => ({x: b.x, y: b.y, w: b.w, h: b.h, r: b.r || 0, bw: b.bw || 0, bc: b.bc || '#ffffff', shadow: !!b.shadow, crop: b.crop || null, src: one(b.src, b.frame)}))}};
}
const camDev = c => ({deviceId: c.deviceId, w: c.w || 0, h: c.h || 0, fps: c.fps || 0, name: c.name});
// network cameras: the main process needs their addresses (never their passwords: those are kept there, encrypted)
const NET_SCHEMES = /^(rtsps?|srt|rtmps?|https?|udp|rtp):\/\//i;
let netcamSent = '';
function netcamSync(){
  if (VIEW !== 'control' || !host || !host.netcamConfig) return;
  const list = db.cameras.filter(c => c.net).map(c => ({id: c.id, name: c.name, url: c.url || '', user: c.user || '', w: c.w || 1280, h: c.h || 720, fps: c.fps || 30, transport: c.transport || 'tcp'}));
  const j = JSON.stringify(list); if (j !== netcamSent) { netcamSent = j; host.netcamConfig(list); }
}
// what each screen shows, for the live payload: the camera's device and settings, and the framing
function camPayload(){
  netcamSync();
  const out = {};
  for (const [k] of CAM_SCREENS) { const r = live.cams && live.cams[k];
    if (r && r.black) { out[k] = {black: true, tr: r.tr || null}; continue; }
    if (r && r.lost) { const s = sgCfg().screens.standby; out[k] = {plain: sgBg(s.mediaId, s.color), tr: r.tr || null}; continue; }   // 1.46.3: its camera stopped
    const s = r && srcOut(r.camId, r.frame); if (!s) continue;
    const m = r.mix && srcOut(r.mix.camId, r.mix.frame);
    out[k] = {...s, tr: r.tr || null, freeze: !!r.freeze, hold: !!r.hold, mix: m ? {...m, a: r.mix.a} : null}; }
  return out;
}
function setScreenCam(k, camId, frame){
  live.cams ||= {};
  if (db.settings.prod && prodCfg().targets.includes(k)) {   // a screen the Production window drives: change its Program camera there too
    const P = prodState(); camId = camId && srcById(camId) ? camId : null;
    if (camId !== P.program) { P.prev = P.program; P.program = camId; }
    if (camId && frame) P.frames[camId] = frame;
    Object.assign(P, {black: false, mix: null, freeze: false, lost: false}); return prodApply({mode: 'cut', ms: 0}); }
  live.cams[k] = camId && srcById(camId) ? {camId, frame: frame || (live.cams[k]?.camId === camId ? live.cams[k].frame : null) || null} : null;
  broadcast(); renderCamBox();
}
// a camera that came back under a new id (another USB port) is found again by its name
async function camRelink(){
  const devs = await camDevices(); let changed = false;
  for (const c of db.cameras) if (!c.net && !devs.some(d => d.deviceId === c.deviceId)) {
    const d = devs.find(x => x.label === c.devLabel && !db.cameras.some(o => o !== c && o.deviceId === x.deviceId));
    if (d) { c.deviceId = d.deviceId; changed = true; } }
  if (changed) { save(); broadcast(); }
  return devs;
}
if (VIEW === 'control' && navigator.mediaDevices?.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => setTimeout(() => { if (db.cameras.length) camRelink().then(() => renderCamBox()); }, 800));

/* the "Live cameras" box on the right: a camera for each screen, and its framing presets */
function renderCamBox(){
  const B = $('#camBox'); if (!B) return;
  if (!db.cameras.length) { B.innerHTML = '<p class="muted" style="margin:0">No cameras yet. <b>⚙ Cameras…</b> adds a USB camera, a capture card or a Mevo.</p>'; return; }
  B.innerHTML = CAM_SCREENS.map(([k, n]) => { const r = live.cams?.[k], c = r && camById(r.camId);
    return `<div class="camrow" data-cs="${k}"><div class="row"><span class="camsn">${n}${db.settings.prod && prodCfg().targets.includes(k) ? ' <small title="Switched in the Production window">🎬</small>' : ''}</span><select data-csel="${k}" class="grow"><option value="">No camera</option>${db.cameras.map(x => `<option value="${x.id}" ${c && c.id === x.id ? 'selected' : ''}>📷 ${esc(x.name)}</option>`).join('')}${db.layouts.map(x => `<option value="${x.id}" ${r && r.camId === x.id ? 'selected' : ''}>▦ ${esc(x.name)}</option>`).join('')}</select></div>
      ${c ? `<div class="campre">${[{id: '', name: 'Full', z: 1, x: 0, y: 0}, ...(c.presets || [])].map(p => `<button class="sm ${camSameFrame(r.frame, p) ? 'on' : ''}" data-cp="${k}:${p.id}" title="${esc(p.name)}">${esc(p.name)}</button>`).join('')}</div>` : ''}</div>`; }).join('');
  B.querySelectorAll('[data-csel]').forEach(s => s.onchange = () => setScreenCam(s.dataset.csel, s.value, null));
  B.querySelectorAll('[data-cp]').forEach(b => b.onclick = () => { const [k, pid] = b.dataset.cp.split(':'), r = live.cams[k], c = camById(r.camId);
    const p = pid ? (c.presets || []).find(x => x.id === pid) : {z: 1, x: 0, y: 0}; if (p) setScreenCam(k, c.id, {z: p.z, x: p.x, y: p.y}); });
}
const camSameFrame = (a, b) => { a ||= {z: 1, x: 0, y: 0}; return Math.abs((+a.z || 1) - (+b.z || 1)) < .01 && Math.abs((+a.x || 0) - (+b.x || 0)) < .01 && Math.abs((+a.y || 0) - (+b.y || 0)) < .01; };
function camShowBox(){ const c = panelCfg(); if (c.hidden.includes('cam')) { c.hidden = c.hidden.filter(x => x !== 'cam'); applyPanels(); save(); } }

/* the Cameras window: add cameras, name them, choose size and frame rate, frame the picture and save presets */
async function openCameras(selId){
  if (volNo('setup')) return;
  const E = {sel: selId || db.cameras[0]?.id || null, fr: {z: 1, x: 0, y: 0}, devs: []};
  const m = modal('📷 Cameras', `<div class="camwin"><div class="camleft"><div class="side-h" style="margin-top:0">Your cameras</div><div id="cmList"></div>
      <div class="side-h">On this computer <button class="sm" id="cmScan" title="Look for cameras again">↻</button></div><div id="cmDevs" class="muted">Looking…</div>
      <button class="sm" id="cmDiag" style="margin-top:6px" title="How the cameras, screens and sound are doing">🩺 Diagnostics</button> <button class="sm" id="cmNet" style="margin-top:6px" title="A camera on the network that sends RTSP or SRT (an IP camera, a PTZ camera, an encoder)">＋ Network camera (RTSP / SRT)…</button>
      <p class="muted" style="font-size:12px">USB webcams, HDMI capture cards and the <b>Mevo Start in webcam mode</b> appear here. An <b>NDI</b> camera (Mevo over the network) appears once NDI Tools' free <b>Webcam Input</b> is running. <a href="#" id="cmGuide" style="color:var(--acc)">Mevo Start setup guide</a></p></div>
    <div class="camright" id="cmDetail"></div></div>`);
  m.querySelector('.card').classList.add('wide');
  $('#cmGuide', m).onclick = e => { e.preventDefault(); window.open(MEVO_GUIDE); };
  const scan = async () => { $('#cmDevs', m).textContent = 'Looking…'; E.devs = await camRelink(); drawDevs(); drawList(); };
  $('#cmScan', m).onclick = scan;
  $('#cmDiag', m).onclick = () => openDiagnostics();
  $('#cmNet', m).onclick = () => { const id = uid();
    const c = {id, net: true, name: `Camera ${db.cameras.length + 1}`, deviceId: 'net:' + id, url: '', user: '', transport: 'tcp', w: 1280, h: 720, fps: 30, presets: []};
    db.cameras.push(c); save(); camShowBox(); renderCamBox(); E.sel = c.id; E.fr = {z: 1, x: 0, y: 0}; drawList(); drawDetail(); setTimeout(() => $('#cmUrl', m)?.focus(), 50); };
  const drawDevs = () => { const free = E.devs.filter(d => !db.cameras.some(c => c.deviceId === d.deviceId));
    $('#cmDevs', m).innerHTML = !E.devs.length ? 'No cameras found. Plug one in, or start NDI Webcam Input.'
      : free.length ? free.map(d => `<div class="row camdev"><span class="grow">${esc(d.label)}</span><button class="sm acc" data-cadd="${esc(d.deviceId)}">＋ Add</button></div>`).join('') : 'All of them are added.';
    m.querySelectorAll('[data-cadd]').forEach(b => b.onclick = () => { const d = E.devs.find(x => x.deviceId === b.dataset.cadd);
      const c = {id: uid(), name: `Camera ${db.cameras.length + 1}`, deviceId: d.deviceId, devLabel: d.label, w: 1920, h: 1080, fps: 30, presets: []};
      db.cameras.push(c); save(); camShowBox(); renderCamBox(); E.sel = c.id; E.fr = {z: 1, x: 0, y: 0}; drawDevs(); drawList(); drawDetail(); }); };
  const drawList = () => { const L = $('#cmList', m);
    L.innerHTML = db.cameras.length ? db.cameras.map(c => `<div class="camcard ${c.id === E.sel ? 'sel' : ''}" data-csel="${c.id}"><div class="camth"></div><div class="camnm"><span class="dot"></span>${esc(c.name)}
      <span class="muted">${CAM_SCREENS.filter(([k]) => live.cams?.[k]?.camId === c.id).map(([, n]) => n).join(' · ')}</span></div></div>`).join('') : '<p class="muted">None yet: add one from the list below.</p>';
    L.querySelectorAll('[data-csel]').forEach(el => { const c = camById(el.dataset.csel);
      el.querySelector('.camth').appendChild(camPicture(camDev(c), {label: false, onInfo: i => el.classList.toggle('offline', !i)}));
      el.onclick = () => { if (E.sel !== c.id) { E.sel = c.id; E.fr = {z: 1, x: 0, y: 0}; drawList(); drawDetail(); } }; }); };
  const drawDetail = () => { const D = $('#cmDetail', m), c = camById(E.sel);
    if (!c) { D.innerHTML = '<p class="muted" style="margin-top:40px;text-align:center">Add a camera on the left to set it up.</p>'; return; }
    const devOpts = [...E.devs, ...(E.devs.some(d => d.deviceId === c.deviceId) ? [] : [{deviceId: c.deviceId, label: (c.devLabel || 'Camera') + ' (not connected)'}])];
    D.innerHTML = `<div class="grid3"><div><label>Name</label><input id="cmName" value="${esc(c.name)}" placeholder="e.g. Pulpit"></div>
        ${c.net ? `<div><label>Address</label><input id="cmUrl" value="${esc(c.url || '')}" placeholder="rtsp://192.168.1.50:554/stream1 or srt://…" spellcheck="false"></div>`
          : `<div><label>Device</label><select id="cmDev">${devOpts.map(d => `<option value="${esc(d.deviceId)}" ${d.deviceId === c.deviceId ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}</select></div>`}
        <div class="row" style="gap:6px"><div class="grow"><label>Size</label><select id="cmRes"><option value="">Camera's own</option>${CAM_RES.map(([v, n]) => `<option value="${v}" ${v === c.w + 'x' + c.h ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div><label>Frames / s</label><select id="cmFps"><option value="">Auto</option>${CAM_FPS.map(v => `<option ${+c.fps === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div></div>
      ${c.net ? `<div class="row netcam"><div><label>User name</label><input id="cmUser" value="${esc(c.user || '')}" autocomplete="off" spellcheck="false"></div>
        <div><label>Password <span class="muted" id="cmPassSt"></span></label><input id="cmPass" type="password" autocomplete="new-password" placeholder="kept encrypted on this computer"></div>
        <div><label>RTSP over</label><select id="cmTr"><option value="tcp">TCP (reliable)</option><option value="udp" ${c.transport === 'udp' ? 'selected' : ''}>UDP (less delay)</option></select></div>
        <div id="cmFf" class="muted grow"></div></div>` : ''}
      <div class="caminfo muted" id="cmInfo">Connecting…</div>
      <div class="camstage" id="cmStage" title="Drag to move the picture; the mouse wheel zooms"></div>
      <div class="row camctl"><button class="sm" data-mv="-1,0" title="Pan left">◀</button><button class="sm" data-mv="0,-1" title="Tilt up">▲</button><button class="sm" data-mv="0,1" title="Tilt down">▼</button><button class="sm" data-mv="1,0" title="Pan right">▶</button>
        <span class="muted">Zoom</span><input type="range" id="cmZoom" min="1" max="4" step="0.05" class="grow"><span id="cmZoomV" class="muted" style="width:44px"></span><button class="sm" id="cmFull" title="Show the whole picture">⟲ Full picture</button>
        <label class="chk" title="While this is ticked, the screens showing this camera follow your framing as you move it (smoothly)"><input type="checkbox" id="cmFollow"> Move it live</label></div>
      <div class="row" style="margin-top:6px"><span class="muted">Show on</span>${CAM_SCREENS.map(([k, n]) => `<button class="sm" data-send="${k}" title="Show this camera, framed like this, on the ${n}">${n}</button>`).join('')}<span class="grow"></span><button class="sm" id="cmOff" title="Take this camera off every screen">Off all screens</button></div>
      <div class="side-h">Framing presets <span class="muted" style="text-transform:none;letter-spacing:0">(click to frame like this)</span></div>
      <div class="camprl" id="cmPresets"></div>
      <div class="row" style="margin-top:6px"><button class="sm acc" id="cmSavePre">＋ Save this framing as a preset</button><span class="grow"></span><button class="sm" id="cmDel">Remove camera</button></div>`;
    const pic = camPicture(camDev(c), {frame: E.fr, onInfo: i => { $('#cmInfo', m).textContent = i ? `Receiving ${i.w} × ${i.h} at ${i.fps || '?'} frames a second${i.maxW ? ` · the camera offers up to ${i.maxW} × ${i.maxH}${i.maxFps ? ' at ' + Math.round(i.maxFps) + ' fps' : ''}` : ''}` : 'Not connected: trying again…'; }});
    $('#cmStage', m).appendChild(pic);
    const setFr = fr => { E.fr = {z: Math.max(1, Math.min(4, fr.z)), x: Math.max(-1, Math.min(1, fr.x)), y: Math.max(-1, Math.min(1, fr.y))}; pic.setFrame(E.fr);
      $('#cmZoom', m).value = E.fr.z; $('#cmZoomV', m).textContent = E.fr.z.toFixed(1) + '×';
      for (const [k] of CAM_SCREENS) if (live.cams?.[k]?.camId === c.id && $('#cmFollow', m)?.checked) setScreenCam(k, c.id, E.fr); };
    setFr(E.fr);
    $('#cmName', m).oninput = e => { c.name = e.target.value || 'Camera'; save(); renderCamBox(); m.querySelector(`.camcard[data-csel="${c.id}"] .camnm`).childNodes[1].textContent = c.name; };
    $('#cmName', m).onchange = () => { broadcast(); drawList(); };
    if (c.net) {
      const netChanged = () => { save(); netcamSync(); broadcast(); };
      $('#cmUrl', m).onchange = e => { const v = e.target.value.trim();
        if (v && !NET_SCHEMES.test(v)) { toast('The address starts with rtsp://, srt://, rtmp:// or http://'); return; }
        if (/:\/\/[^/@\s]*:[^/@\s]*@/.test(v) || /passphrase=/i.test(v)) { toast('Put the password in the Password box, not in the address: it is kept encrypted there'); e.target.value = c.url || ''; return; }
        c.url = v; netChanged(); };
      $('#cmUser', m).onchange = e => { c.user = e.target.value.trim(); netChanged(); };
      $('#cmTr', m).onchange = e => { c.transport = e.target.value; netChanged(); };
      const passSt = async () => { $('#cmPassSt', m).textContent = (await host?.netcamHasPass?.(c.id)) ? '(saved)' : ''; };
      $('#cmPass', m).onchange = async e => { const ok = await host?.netcamPass?.(c.id, e.target.value); e.target.value = ''; toast(ok ? 'Password saved (encrypted)' : 'The password could not be saved on this computer'); passSt(); };
      passSt();
      (async () => { const ff = await host?.ffmpegInfo?.(); if (!$('#cmFf', m)) return;
        $('#cmFf', m).innerHTML = ff ? 'Received through <b>FFmpeg</b> (found).' : 'Network cameras need <b>FFmpeg</b> on this computer. <button class="sm" id="cmFfPick">Find ffmpeg.exe…</button>';
        if ($('#cmFfPick', m)) $('#cmFfPick', m).onclick = async () => { if (await host.ffmpegChoose()) { netcamSent = ''; netcamSync(); drawDetail(); } }; })();
    } else $('#cmDev', m).onchange = e => { const d = E.devs.find(x => x.deviceId === e.target.value); c.deviceId = e.target.value; if (d) c.devLabel = d.label; save(); broadcast(); drawList(); drawDetail(); };
    $('#cmRes', m).onchange = e => { const [w, h] = (e.target.value || '0x0').split('x').map(Number); c.w = w; c.h = h; save(); broadcast(); drawList(); drawDetail(); };
    $('#cmFps', m).onchange = e => { c.fps = +e.target.value || 0; save(); broadcast(); drawList(); drawDetail(); };
    m.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const [dx, dy] = b.dataset.mv.split(',').map(Number); setFr({...E.fr, x: E.fr.x + dx * .2, y: E.fr.y + dy * .2}); });
    $('#cmZoom', m).oninput = e => setFr({...E.fr, z: +e.target.value});
    $('#cmFull', m).onclick = () => setFr({z: 1, x: 0, y: 0});
    const st = $('#cmStage', m);
    st.onwheel = e => { e.preventDefault(); setFr({...E.fr, z: E.fr.z * (e.deltaY < 0 ? 1.08 : 1 / 1.08)}); };
    st.onpointerdown = e => { if (E.fr.z <= 1) return; const r = st.getBoundingClientRect(), s0 = {...E.fr}, x0 = e.clientX, y0 = e.clientY; st.setPointerCapture(e.pointerId);
      const k = (E.fr.z - 1) / E.fr.z / 2;   // how far the picture can move, as a part of the box
      st.onpointermove = ev => setFr({...s0, x: s0.x - (ev.clientX - x0) / r.width / k, y: s0.y - (ev.clientY - y0) / r.height / k});
      st.onpointerup = () => { st.onpointermove = null; }; };
    m.querySelectorAll('[data-send]').forEach(b => b.onclick = () => { setScreenCam(b.dataset.send, c.id, {...E.fr}); drawList(); toast(`${c.name} is on the ${CAM_SCREENS.find(x => x[0] === b.dataset.send)[1]}`); });
    $('#cmOff', m).onclick = () => { for (const [k] of CAM_SCREENS) if (live.cams?.[k]?.camId === c.id) live.cams[k] = null; broadcast(); renderCamBox(); drawList(); };
    const drawPre = () => { const P = $('#cmPresets', m);
      P.innerHTML = (c.presets || []).length ? c.presets.map(p => `<div class="campr" data-pre="${p.id}">${p.thumb ? `<img src="${p.thumb}">` : '<div class="nothumb"></div>'}<span>${esc(p.name)}</span><button class="sm" data-pdel="${p.id}" title="Delete this preset">✕</button></div>`).join('')
        : '<p class="muted" style="margin:0">None yet. Zoom and move the picture, then save it, e.g. “Pastor close-up”, “Choir”, “Full sanctuary”.</p>';
      P.querySelectorAll('[data-pre]').forEach(el => el.onclick = e => { if (e.target.dataset.pdel) return; const p = c.presets.find(x => x.id === el.dataset.pre); setFr({z: p.z, x: p.x, y: p.y}); });
      P.querySelectorAll('[data-pdel]').forEach(b => b.onclick = () => { c.presets = c.presets.filter(x => x.id !== b.dataset.pdel); save(); drawPre(); renderCamBox(); }); };
    drawPre();
    $('#cmSavePre', m).onclick = async () => { const fr = {...E.fr}, thumb = camThumb(pic.video, fr), sel = E.sel;
      const name = await ask('Name for this framing (e.g. Pastor close-up)', '');   // the question uses the same dialog box: the Cameras window comes back after it
      if (name) { (c.presets ||= []).push({id: uid(), name, ...fr, thumb}); save(); renderCamBox(); }
      (await openCameras(sel))._setFrame(fr); };
    $('#cmDel', m).onclick = () => { if (!confirm(`Remove ${c.name}? Its presets go too.`)) return;
      for (const [k] of CAM_SCREENS) if (live.cams?.[k]?.camId === c.id) live.cams[k] = null;
      if (c.net) host?.netcamPass?.(c.id, '');
      db.cameras = db.cameras.filter(x => x !== c); E.sel = db.cameras[0]?.id || null; save(); broadcast(); renderCamBox(); drawDevs(); drawList(); drawDetail(); };
  };
  drawList(); drawDetail(); scan().then(drawDetail);
  m._setFrame = fr => { E.fr = fr; drawDetail(); };
  return m;
}
// a small picture of a framing, for its preset button
function camThumb(v, fr){
  try { const vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) return '';
    let bw = vw, bh = vh, bx = 0, by = 0; if (vw / vh > 16 / 9) { bw = vh * 16 / 9; bx = (vw - bw) / 2; } else { bh = vw * 9 / 16; by = (vh - bh) / 2; }
    const z = fr.z || 1, w = bw / z, h = bh / z, x = bx + (bw - w) / 2 * (1 + (fr.x || 0)), y = by + (bh - h) / 2 * (1 + (fr.y || 0));
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 108; cv.getContext('2d').drawImage(v, x, y, w, h, 0, 0, 192, 108);
    return cv.toDataURL('image/jpeg', .7); } catch { return ''; }
}
