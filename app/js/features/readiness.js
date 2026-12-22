"use strict";
/* --- is this computer ready for the service? (1.43) Used by the pre-service check, ☀ Sunday check and the plan window.
   Each check returns [{lvl: bad | warn | ok | info, text, fix?, itemId?}], like audioChecks() and streamReady(). --- */
const GB = 1073741824, gb = n => n >= 10 * GB ? Math.round(n / GB) + ' GB' : (n / GB).toFixed(1) + ' GB';
// Can this computer really show or play a file? It is opened the way the screens open it. '' = yes, otherwise the reason.
const READY_SEEN = new Map();   // id + size → the answer: a file does not change, so each is opened once
async function mediaPlays(id, type){
  let b = null; try { b = await idb.get(id); } catch {} if (!b || !b.size) return '';   // a missing file is another check's business
  const k = `${id}:${b.size}`; if (READY_SEEN.has(k)) return READY_SEEN.get(k);
  const u = URL.createObjectURL(b); let r = '';
  try {
    if (type === 'image') { const im = new Image(); im.src = u; await im.decode().catch(() => { r = 'the picture can’t be read'; }); im.src = ''; }
    else r = await new Promise(done => { const v = document.createElement(type === 'audio' ? 'audio' : 'video'), end = x => { clearTimeout(t); v.onloadeddata = v.onerror = null; v.removeAttribute('src'); v.load(); done(x); }, t = setTimeout(() => end('?'), 6000);
      v.muted = true; v.preload = 'auto'; v.onerror = () => end('this kind of file can’t be played');
      v.onloadeddata = () => end(type === 'video' && !v.videoWidth ? 'it has sound but no picture that can be shown (often HEVC/H.265: export it as H.264 MP4)' : ''); v.src = u; });
  } finally { URL.revokeObjectURL(u); }
  if (r === '?') return '';   // too slow to say: nothing is said rather than something wrong
  READY_SEEN.set(k, r); return r;
}
// Every picture, video and sound a schedule uses: Map of id → {type, it}
function serviceMedia(s){
  const M = new Map(), put = (id, type, it) => { if (id && !M.has(id)) M.set(id, {type, it}); }, media = (id, it) => { const m = mediaItem(id); if (m && (m.type === 'image' || m.type === 'video')) put(id, m.type, it); };
  for (const it of (s && s.items) || []) { if (it.type === 'header') continue;
    if (it.type === 'media') media(it.mediaId, it); if (it.type === 'playlist') playlistMedia(it).forEach(m => media(m.id, it)); if (it.type === 'audio') put(it.audioId, 'audio', it);
    media(it.bgMediaId, it); const tb = themeBg(it); if (tb) media(tb.mediaId, it);
    for (const l of Object.values(it.actions || {})) for (const a of l) if (a.a === 'audio' && audioItem(a.audioId)) put(a.audioId, 'audio', it);
    const p = it.type === 'presentation' && pres(it.presId); if (p && p.kind === 'visual') { const d = PD_PUB.get(it.presId); if (d) pdFileMedia(d).forEach(id => media(id, it)); } }
  return M;
}
async function readyMedia(s){
  const out = [], M = serviceMedia(s); let n = 0;
  for (const [id, {type, it}] of M) { const why = await mediaPlays(id, type); n++;
    if (why) out.push({lvl: 'bad', text: `“${(type === 'audio' ? audioItem(id) : mediaItem(id)).name}” (in “${itemTitle(it)}”) won’t play: ${why}.`, itemId: it.id, fix: {kind: type === 'audio' ? 'audio' : 'media', id}}); }
  if (n && !out.length) out.push({lvl: 'ok', text: `${n === 1 ? 'The picture, video or sound in this schedule opens' : `All ${n} pictures, videos and sounds in this schedule open`} on this computer.`});
  return out;
}
function readyObs(){
  const c = obsCfg(); if (!c.on) return []; const fix = {label: 'OBS…', run: openObsSetup};
  if (!OBSC.ok) return [{lvl: 'warn', text: 'SanctuaryCue should switch OBS’s scenes, but OBS isn’t connected. Is OBS open?', fix}];
  const miss = obsMissingScenes(); if (miss.length) return [{lvl: 'bad', text: `OBS has no scene called ${miss.map(x => `“${x}”`).join(', ')}, which SanctuaryCue should switch to.`, fix}];
  return [{lvl: 'ok', text: `OBS is connected (${OBSC.scenes.length} scenes).`}];
}
// Cameras: is each one there? A camera that is showing says so itself; the others are looked for, without switching them on.
async function readyCams(){
  const out = [], cams = db.cameras || []; if (!cams.length) return out; const fix = {label: 'Cameras…', run: () => openCameras()};
  let devs = []; if (cams.some(c => !c.net)) try { devs = await navigator.mediaDevices.enumerateDevices(); } catch {}
  const bad = []; let live = 0;
  for (const c of cams) { const h = camHealth({deviceId: c.net ? 'net:' + c.id : c.deviceId, label: c.devLabel});
    if (h.state === 'live') { live++; continue; }
    if (c.net) { if (h.error && h.error !== 'not connected') bad.push(`“${c.name}”: ${h.error}`); }
    else if (devs.length && !devs.some(d => d.kind === 'videoinput' && (d.deviceId === c.deviceId || (d.label && d.label === c.devLabel)))) bad.push(`“${c.name}” isn’t connected`); }
  if (bad.length) out.push({lvl: 'warn', text: `Cameras: ${bad.join('; ')}. Check its cable and power.`, fix});
  else { const net = cams.filter(c => c.net).length; out.push({lvl: 'ok', text: `${cams.length} camera${cams.length === 1 ? '' : 's'} set up${live ? `, ${live} showing now` : ', none of this computer’s missing'}${net && !live ? ` (network cameras are only tried when they are shown: look at each once)` : ''}.`}); }
  return out;
}
// Room on the disk, memory, and whether the graphics chip is being used
async function readyComputer(d){
  if (!d) d = host && host.diagInfo ? await host.diagInfo().catch(() => null) : null; const out = [], diag = {label: 'Diagnostics…', run: () => openDiagnostics()};
  if (d) {
    if (d.dataFree) { if (d.dataFree < GB / 2) out.push({lvl: 'bad', text: `The disk with SanctuaryCue’s library is nearly full: ${gb(d.dataFree)} left. Changes may not be saved. Free some space on it.`}); else if (d.dataFree < 5 * GB) out.push({lvl: 'warn', text: `Only ${gb(d.dataFree)} left on the disk with SanctuaryCue’s library.`}); }
    const h = d.recFree / (1.1e6 * 3600); if (d.recFree && h < 3) out.push({lvl: 'warn', text: `Room for only about ${h < 1 ? `${Math.floor(h * 60)} minutes` : `${h.toFixed(1)} hours`} of recording.`, fix: {label: 'Folder…', run: () => host.recFolder && host.recFolder()}});
    if (d.totalMem && d.freeMem < Math.min(GB, d.totalMem * .08)) out.push({lvl: 'warn', text: `This computer has little memory free (${gb(d.freeMem)} of ${gb(d.totalMem)}). Close programs you don’t need, or restart it.`, fix: diag});
    if (/compositing (disabled|unavailable|software)/i.test(d.gpu || '')) out.push({lvl: 'warn', text: 'The graphics chip isn’t used, so video and fades may stutter. Install the graphics driver from the computer’s or chip’s maker and restart.', fix: diag});
    if (d.cpus && d.cpu / d.cpus > 60) out.push({lvl: 'warn', text: `SanctuaryCue is using ${Math.round(d.cpu / d.cpus)} % of the processor just now.`, fix: diag});
    if (!out.length) out.push({lvl: 'ok', text: `This computer: ${gb(d.freeMem)} of memory free, ${gb(d.dataFree)} free on the disk.`});
  }
  try { const e = await navigator.storage.estimate(); if (e.quota && e.usage / e.quota > .9) out.push({lvl: 'warn', text: `SanctuaryCue’s library has used ${Math.round(e.usage / e.quota * 100)} % of the space Windows gives it. Remove videos you no longer use.`}); } catch {}
  return out;
}
// The plan: what is still open, as something to know; it never stops a service
function readyPlan(s){
  const p = s && s.plan; if (!p) return []; const todo = (p.tasks || []).filter(t => !t.done).length, wait = (p.team || []).filter(t => t.name && t.ok !== 'yes' && t.ok !== 'no').length, no = (p.team || []).filter(t => t.name && t.ok === 'no'), fix = {label: 'Plan…', run: () => openPlan(todo && !no.length ? 'tasks' : 'team')}, out = [];
  if (no.length) out.push({lvl: 'warn', text: `Can’t come: ${no.map(t => `${t.name}${t.role ? ` (${t.role})` : ''}`).join(', ')}.`, fix});
  if (todo || wait) out.push({lvl: 'info', text: `The plan: ${[todo && `${todo} thing${todo === 1 ? '' : 's'} still to do`, wait && `${wait} ${wait === 1 ? 'person hasn’t' : 'people haven’t'} confirmed`].filter(Boolean).join(', ')}.`, fix});
  return out;
}
async function readiness(s, full){ return [...(full ? await readyMedia(s) : []), ...readyObs(), ...await readyCams(), ...(full ? await readyComputer() : []), ...readyPlan(s)]; }
