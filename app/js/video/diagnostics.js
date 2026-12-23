"use strict";
/* --- Diagnostics: how the screens, cameras, sound and recording are doing, measured while they run.
   Every picture window (Output, Alternate, Stream, Production) reports every two seconds on the BroadcastChannel: its
   frames a second and, for each camera picture, the frames decoded and dropped. The main process adds each process's
   CPU and memory, the network cameras' connections and the recording. The control window shows it all and can save it
   as a text report (no passwords or addresses with passwords in them). --- */
const diag = {perf: new Map(), meters: null};
if (VIEW !== 'control' && VIEW !== 'obs') {
  let frames = 0; const tick = () => { frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  // video -> {decoded, dropped, t}; weak (1.36): a Map kept every camera picture a screen had ever shown, with its
  // <video>, after each cut
  const last = new WeakMap();
  let t0 = performance.now();
  setInterval(() => {
    const now = performance.now(), fps = frames * 1000 / (now - t0); frames = 0; t0 = now;
    const cams = {};
    for (const v of document.querySelectorAll('.campic video')) {
      if (!v.srcObject || !v.getVideoPlaybackQuality) continue;
      const q = v.getVideoPlaybackQuality(), p = last.get(v), key = v.closest('.campic').dataset.cam || '?';
      last.set(v, {decoded: q.totalVideoFrames, dropped: q.droppedVideoFrames, t: now});
      if (!p) continue;
      const s = (now - p.t) / 1000, c = cams[key] ||= {w: v.videoWidth, h: v.videoHeight, fps: 0, dropped: 0, n: 0};
      c.fps = Math.max(c.fps, (q.totalVideoFrames - p.decoded) / s); c.n++;
      if (!key.startsWith('net:')) c.dropped += Math.max(0, q.droppedVideoFrames - p.dropped);   // (Chromium counts every frame of a generated track as dropped)
    }
    const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0;
    rsend({type: 'perf', view: VIEW, title: document.title.replace(/^SanctuaryCue — /, ''), fps: Math.round(fps), cams, mem, hidden: document.visibilityState === 'hidden'});
  }, 2000);
}
function diagMsg(d){
  if (d.type === 'perf') diag.perf.set(String(d.title || d.view), {...d, at: Date.now()});
  else if (d.type === 'meters') diag.meters = {...d, at: Date.now()};
}
const diagCamName = key => { const c = db.cameras.find(x => camKey(camDev(x)) === key); return c ? c.name : key.startsWith('net:') ? 'network camera' : 'camera'; };
const mb = n => n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.round(n / 1048576) + ' MB';
// Warning levels (⚠ in Diagnostics), changed with "Warning levels…" and kept in the library's settings.
const DIAG_LIMITS = [['fps', 'Screens: fewer frames a second than', 50, 10, 240], ['cpuPct', 'Processor: SanctuaryCue using more of the computer than (%)', 70, 10, 100],
  ['memMB', 'Memory: SanctuaryCue using more than (MB)', 4000, 500, 64000], ['ackMs', 'Network cameras: windows answering slower than (ms)', 250, 20, 5000],
  ['recHours', 'Recording: less free space than (hours)', 2, 0, 48], ['backupDays', 'Backups: none for more than (days)', 8, 1, 60]];
const diagLimit = k => { const d = DIAG_LIMITS.find(x => x[0] === k), v = +((db.settings.diagLimits || {})[k]); return Number.isFinite(v) && v >= d[3] && v <= d[4] ? v : d[2]; };
const fmtUp = s => s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`;
function openDiagLimits(){
  const m = modal('Warning levels', `<p class="muted" style="margin-top:0">Diagnostics marks a line with ⚠ past these levels.</p>
    ${DIAG_LIMITS.map(([k, t, , lo, hi]) => `<div class="row" style="align-items:center;margin:4px 0"><label class="grow" style="margin:0">${t}</label><input type="number" data-lim="${k}" min="${lo}" max="${hi}" value="${diagLimit(k)}" style="width:90px"></div>`).join('')}
    <div class="row" style="margin-top:8px"><button class="sm" id="dlReset">Back to the usual levels</button></div>`);
  m.querySelectorAll('[data-lim]').forEach(i => i.onchange = () => { const d = DIAG_LIMITS.find(x => x[0] === i.dataset.lim), v = +i.value;
    if (!Number.isFinite(v) || v < d[3] || v > d[4]) { i.value = diagLimit(d[0]); return toast(`Between ${d[3]} and ${d[4]}`); }
    (db.settings.diagLimits ||= {})[d[0]] = v; save(); });
  $('#dlReset', m).onclick = () => { delete db.settings.diagLimits; save(); m.querySelectorAll('[data-lim]').forEach(i => i.value = diagLimit(i.dataset.lim)); };
}
// one snapshot of everything, as rows for the window and lines for the report
async function diagSnapshot(){
  const m = host && host.diagInfo ? await host.diagInfo() : null, now = Date.now(), S = [];
  const sec = (title, rows) => S.push({title, rows});
  // one line for a long service (1.36): what is running now
  if (m) { const live = (m.netcams || []).filter(n => n.state === 'live').length, ffs = (m.children || []).filter(c => /ffmpeg/i.test(c.name)).length,
      shown = [...diag.perf.values()].filter(p => now - p.at < 6000).length, dropped = [...diag.perf.values()].filter(p => now - p.at < 6000).reduce((a, p) => a + Object.values(p.cams || {}).reduce((b, c) => b + (c.dropped || 0), 0), 0);
    sec('Now', [['Service', `running ${fmtUp(m.uptime || 0)} · ${m.windows} window${m.windows === 1 ? '' : 's'} (${shown} showing pictures) · ${db.cameras.length} camera${db.cameras.length === 1 ? '' : 's'} (${live} network live, ${ffs} FFmpeg running)${dropped ? ` · ${dropped} frames dropped in 2 s ⚠` : ''} · ${m.rec.on ? `recording ${recClock(m.rec.since)}` : 'not recording'} · remote ${m.remote && m.remote.running ? 'on' : 'off'}`]]); }
  sec('This computer', m ? [['SanctuaryCue', m.summary], ['Graphics', m.gpu || '—'],
    ['Processor', `${m.cpus} cores · SanctuaryCue uses ${m.cpu.toFixed(0)} % of one core in all (${(m.cpu / m.cpus).toFixed(1)} % of the computer)${m.cpu / m.cpus > diagLimit('cpuPct') ? ' ⚠' : ''}`],
    ['Memory', `SanctuaryCue ${mb(m.mem)}${m.mem > diagLimit('memMB') * 1048576 ? ' ⚠' : ''} · free ${mb(m.freeMem)} of ${mb(m.totalMem)}`],
    ...m.procs.map(p => ['  ' + p.name, p.note || `${p.cpu.toFixed(1)} % · ${mb(p.mem)}`]),
    ...(m.main ? [['  Main process memory', `${mb(m.main.rss)} (JavaScript ${mb(m.main.heap)})`]] : []),
    ...(m.main && m.main.loop ? [['  Main process answers', `within ${m.main.loop.p99Ms} ms (longest wait ${m.main.loop.maxMs} ms)${m.main.loop.maxMs > 250 ? ' ⚠ busy: windows, cameras and remotes wait' : ''}`]] : []),
    ...(m.main && m.main.resources ? [['  Main process in use', `${m.main.resources.timers} timers · ${m.main.resources.sockets} connections · ${m.main.resources.programs} programs · ${m.main.resources.total} in all`]] : []),
    ...(m.children || []).map(c => ['  ' + c.name + ' (pid ' + c.pid + ')', c.mem ? mb(c.mem) : 'running']),
    ...(m.uptime != null ? [['Running for', `${fmtUp(m.uptime)} (since ${new Date(m.started).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})})`]] : []),
    ...(m.displays ? [['Displays', m.displays.map((d, i) => `${i + 1}: ${d.w} × ${d.h}${d.hz ? ' ' + Math.round(d.hz) + ' Hz' : ''}${d.primary ? ' (main)' : ''}`).join(' · ')]] : []),
    ...(m.windows != null ? [['Windows', `${m.windows} open, ${m.registered} with SanctuaryCue's permissions`]] : []),
    ...(m.dataFree ? [['Disk (app data)', `${mb(m.dataFree)} free${m.dataFree < 1073741824 ? ' ⚠ under 1 GB' : ''}`]] : [])] : [['', 'Only in the SanctuaryCue app']]);
  const wins = [...diag.perf.values()].filter(p => now - p.at < 6000);
  sec('Screens and windows', wins.length ? wins.map(p => [p.title, `${p.fps} frames a second${p.fps < diagLimit('fps') && !p.hidden ? ' ⚠ (60 expected: the computer may be too busy)' : ''}${p.hidden ? ' · minimised or hidden' : ''} · ${p.mem} MB`])
    : [['', 'No Output, Stream or Production window is open.']]);
  const camRows = [];
  for (const c of db.cameras) {
    const key = camKey(camDev(c)), seen = wins.map(p => p.cams && p.cams[key]).filter(Boolean);
    const nc = m && m.netcams.find(n => n.id === c.id);
    let s = seen.length ? `${seen[0].w} × ${seen[0].h} · ${seen.map(x => x.fps.toFixed(0)).join(' / ')} fps shown${seen.some(x => x.dropped) ? ` · ${seen.reduce((a, x) => a + x.dropped, 0)} frames dropped in 2 s ⚠` : ''}` : 'not on any screen';
    if (c.net) s += nc ? ` · connection: ${nc.state === 'live' ? `receiving ${nc.fps} fps` : nc.state}${nc.error ? ' (' + nc.error + ')' : ''}${nc.restarts ? ` · reconnected ${nc.restarts}×` : ''}${nc.ackMs != null ? ` · windows answer in ${nc.ackMs} ms${nc.ackMs > diagLimit('ackMs') ? ' ⚠' : ''} (slowest ${nc.ackMaxMs} ms)` : ''}${nc.skipped ? ` · ${nc.skipped} pictures skipped for a busy window` : ''}${nc.timeouts ? ` · ${nc.timeouts} answers late` : ''}${nc.suspendedNow ? ` · ⚠ ${nc.suspendedNow} window${nc.suspendedNow === 1 ? '' : 's'} not answering (paused)` : nc.suspensions ? ` · paused for a window ${nc.suspensions}×` : ''}${nc.process === 'waiting to reconnect' ? ` · reconnecting (try ${nc.reconnectTries})` : ''}${nc.pendingBytes > 1e6 ? ` · ${(nc.pendingBytes / 1e6).toFixed(1)} MB waiting ⚠` : ''}${nc.splitDropped ? ` · unreadable data dropped ${nc.splitDropped}×` : ''}` : ' · not connected';
    camRows.push([`${c.net ? '📡' : '📷'} ${c.name}`, s]);
  }
  sec('Cameras', camRows.length ? camRows : [['', 'No cameras.']]);
  { const r = libraryIntegrity(db); sec('Library', [[`${db.songs.length} songs · ${db.services.length} schedules · ${db.media.length} media`, r.count ? `⚠ ${r.count} thing${r.count === 1 ? '' : 's'} don't add up: ${r.list.slice(0, 4).join('; ')}${r.count > 4 ? '…' : ''}` : '✓ every schedule item, theme and background it points at is there'],
    ...(DB_DAMAGED ? [['', '⚠ the stored library could not be read at start-up: restore a backup (🛟 Backups)']] : []),
    ...(SAVE_ERROR ? [['', `⚠ changes are not being saved: ${SAVE_ERROR}`]] : []),
    ['Backup', (() => { let l = null; try { l = JSON.parse(localStorage.getItem('sanctuary-backup-last') || 'null'); } catch {} const s = backupStatus();
      return (!db.settings.backupRoot ? s + ' ⚠' : l && (!l.ok || Date.now() - l.t > diagLimit('backupDays') * 86400e3) ? s + ' ⚠' : s + (l && (l.missing || l.damaged) ? ' ⚠ (Backups → Check the whole backup… for details)' : ''))
        + (db.settings.backupRoot ? ` · ${fullCheckStatus()}` : ''); })()],
    ['Stored size', (n => `${(n / 1048576).toFixed(1)} MB${n > LIB_WARN_BYTES ? ' ⚠ getting close to the most SanctuaryCue can store (about 10 MB): remove old schedules or unused songs' : ''}`)((UNDO.cur || '').length)],
    ...(idb.lastError ? [['Media storage', `⚠ ${idb.lastError}`]] : [])]); }
  const mt = diag.meters && now - diag.meters.at < 2000 ? diag.meters : null, mx = mixCfg();
  sec('Stream sound', !mx.sources.length ? [['', 'No sound sources.']] : !mt ? [['', 'The Stream window is closed: the sound is mixed there.']]
    : [...mx.sources.map(s => [s.name, `${mt.st && mt.st[s.id] && !['live', 'ok'].includes(mt.st[s.id]) ? mt.st[s.id] + ' · ' : ''}${mt.lv[s.id] <= -60 ? 'silent' : mt.lv[s.id] + ' dB'}`]), ['Stream (master)', mt.lv.master <= -60 ? 'silent' : mt.lv.master + ' dB']]);
  if (m) sec('Recording', [['Now', m.rec.on ? `recording ${recClock(m.rec.since)} · ${mb(m.rec.bytes)}` : 'not recording'],
    ['Folder', `${m.recFolder}${m.recFree ? ` · ${mb(m.recFree)} free (about ${Math.floor(m.recFree / (1.1e6 * 3600))} hours)${m.recFree / (1.1e6 * 3600) < diagLimit('recHours') ? ' ⚠' : ''}` : ''}`],
    ...(m.rec.last ? [['Last', `${m.rec.last.file} · ${mb(m.rec.last.bytes)} · ${recClock(Date.now() - m.rec.last.secs * 1000)}`]] : []),
    ['FFmpeg', m.ffmpeg ? 'found (network cameras, MP4 copies)' : 'not found: network cameras and MP4 copies need it']]);
  if (m && m.remote) { const r = m.remote, on = [r.enabled && 'phone remote', r.obs && 'OBS overlay', r.api && 'control links'].filter(Boolean);
    sec('Remote and security', [['Remote', on.length ? `${on.join(', ')} · ${r.running ? `serving ${r.limitedToLocal || r.bind === 'local' ? 'this computer only' : r.bind === 'all' ? 'every network' : 'the network ' + r.bind}, port ${r.port}` : 'not running'}${r.error ? ' ⚠ ' + r.error : ''}${r.obsClients ? ` · ${r.obsClients} OBS source${r.obsClients === 1 ? '' : 's'} connected` : ''}` : 'off'],
      ...(r.obs && r.obsStatus ? [['OBS Browser Source', obsHealthText(r.obsStatus)]] : []),
      ['PIN and keys', (r.storage && !r.storage.saved ? `⚠ could not be saved (${r.storage.saveError}): a changed PIN or key would revert after a restart · ` : '') + (r.encrypted ? 'encrypted by Windows for this account' : `⚠ not encrypted (${r.storage && r.storage.encryptError ? 'encryption failed' : 'Windows can\'t on this account'})${r.limitedToLocal ? ': strict security keeps phones out' : r.strictSecure ? '' : '. Phone remote → Strict security keeps phones out'}`)],
      ...(r.addressesWithFailedTries ? [['Wrong PIN or key', `from ${r.addressesWithFailedTries} address${r.addressesWithFailedTries === 1 ? '' : 'es'} in the last 15 min${r.lockedOut ? ` · ${r.lockedOut} locked out for a minute ⚠` : ''}`]] : []),
      ...(r.legacyPin || r.shortPin || r.apiGet ? [['Older settings', [r.legacyPin && 'old PIN addresses on', r.shortPin && 'short PIN', r.apiGet && 'control links accept GET'].filter(Boolean).join(' · ')]] : [])]); }
  return S;
}
// OBS's Browser Sources (1.46.1): who keeps up, who was let go of, and the disk and transfers of the livestream's media
function obsHealthText(o){
  const n = k => o.clients.filter(c => c.health === k).length, m = o.media || {}, gb = b => (b / 1073741824).toFixed(1), s = [];
  s.push(o.count ? `${o.count} connected` : 'nothing connected');
  if (n('slow')) s.push(`${n('slow')} behind ⚠`); if (n('silent')) s.push(`${n('silent')} not answering ⚠`);
  if (o.cut) s.push(`${o.cut} let go of since the start because ${o.cut === 1 ? 'it' : 'they'} did not keep up`);
  if (o.refused) s.push(`${o.refused} refused (at most 10)`);
  if (m.files || m.coming) s.push(`media ${gb(m.bytes)} of ${gb(m.limit)} GB${m.coming ? `, ${m.coming} coming` : ''}`);
  if (m.problem) s.push(`⚠ ${m.problem.why}`);
  return s.join(' · ');
}
async function openDiagnostics(){
  const m = modal('🩺 Diagnostics', `<p class="muted" style="margin-top:0">Measured now, every second. Keep it open during a rehearsal to see how the computer copes.</p>
    <div id="dgBody" class="diag"></div><div class="row" style="margin-top:10px"><span class="grow"></span><button class="sm" id="dgLim">Warning levels…</button><button class="sm" id="dgSave">💾 Save report…</button><button class="sm" id="dgLog">Open the log</button></div>`);
  m.querySelector('.card').classList.add('wide');
  const draw = async () => { if (!m.isConnected) return clearInterval(t); const S = await diagSnapshot();
    $('#dgBody', m).innerHTML = S.map(s => `<div class="side-h">${esc(s.title)}</div><table>${s.rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>`).join(''); };
  const t = setInterval(draw, 1000); draw();
  $('#dgSave', m).onclick = async () => { const S = await diagSnapshot();
    const text = `SanctuaryCue diagnostics · ${new Date().toString()}\n\n` + S.map(s => `== ${s.title} ==\n` + s.rows.map(([a, b]) => (a ? a + ': ' : '') + b).join('\n')).join('\n\n') + '\n';
    const d = new Date(), p = await host?.saveFile?.(`SanctuaryCue diagnostics ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.txt`, new TextEncoder().encode(text), 'text');
    if (p) toast('Report saved'); };
  $('#dgLog', m).onclick = () => host?.logOpen?.();
  $('#dgLim', m).onclick = () => openDiagLimits();
  return m;
}
