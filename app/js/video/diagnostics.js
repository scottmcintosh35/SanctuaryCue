"use strict";
/* --- Diagnostics: how the screens, cameras, sound and recording are doing, measured while they run.
   Every picture window (Output, Alternate, Stream, Production) reports every two seconds on the BroadcastChannel: its
   frames a second and, for each camera picture, the frames decoded and dropped. The main process adds each process's
   CPU and memory, the network cameras' connections and the recording. The control window shows it all and can save it
   as a text report (no passwords or addresses with passwords in them). --- */
const diag = {perf: {}, meters: null};
if (VIEW !== 'control' && VIEW !== 'obs') {
  let frames = 0; const tick = () => { frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  const last = new Map();   // video -> {decoded, dropped, t}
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
  if (d.type === 'perf') diag.perf[d.title || d.view] = {...d, at: Date.now()};
  else if (d.type === 'meters') diag.meters = {...d, at: Date.now()};
}
const diagCamName = key => { const c = db.cameras.find(x => camKey(camDev(x)) === key); return c ? c.name : key.startsWith('net:') ? 'network camera' : 'camera'; };
const mb = n => n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.round(n / 1048576) + ' MB';
// one snapshot of everything, as rows for the window and lines for the report
async function diagSnapshot(){
  const m = host && host.diagInfo ? await host.diagInfo() : null, now = Date.now(), S = [];
  const sec = (title, rows) => S.push({title, rows});
  sec('This computer', m ? [['SanctuaryCue', m.summary], ['Graphics', m.gpu || '—'],
    ['Processor', `${m.cpus} cores · SanctuaryCue uses ${m.cpu.toFixed(0)} % of one core in all (${(m.cpu / m.cpus).toFixed(1)} % of the computer)`],
    ['Memory', `SanctuaryCue ${mb(m.mem)} · free ${mb(m.freeMem)} of ${mb(m.totalMem)}`],
    ...m.procs.map(p => ['  ' + p.name, p.note || `${p.cpu.toFixed(1)} % · ${mb(p.mem)}`])] : [['', 'Only in the SanctuaryCue app']]);
  const wins = Object.values(diag.perf).filter(p => now - p.at < 6000);
  sec('Screens and windows', wins.length ? wins.map(p => [p.title, `${p.fps} frames a second${p.fps < 50 && !p.hidden ? ' ⚠ (60 expected: the computer may be too busy)' : ''}${p.hidden ? ' · minimised or hidden' : ''} · ${p.mem} MB`])
    : [['', 'No Output, Stream or Production window is open.']]);
  const camRows = [];
  for (const c of db.cameras) {
    const key = camKey(camDev(c)), seen = wins.map(p => p.cams && p.cams[key]).filter(Boolean);
    const nc = m && m.netcams.find(n => n.id === c.id);
    let s = seen.length ? `${seen[0].w} × ${seen[0].h} · ${seen.map(x => x.fps.toFixed(0)).join(' / ')} fps shown${seen.some(x => x.dropped) ? ` · ${seen.reduce((a, x) => a + x.dropped, 0)} frames dropped in 2 s ⚠` : ''}` : 'not on any screen';
    if (c.net) s += nc ? ` · connection: ${nc.state === 'live' ? `receiving ${nc.fps} fps` : nc.state}${nc.error ? ' (' + nc.error + ')' : ''}${nc.restarts ? ` · reconnected ${nc.restarts}×` : ''}${nc.ackMs != null ? ` · windows answer in ${nc.ackMs} ms (slowest ${nc.ackMaxMs} ms)` : ''}${nc.skipped ? ` · ${nc.skipped} pictures skipped for a busy window` : ''}${nc.timeouts ? ` · ${nc.timeouts} answers late` : ''}${nc.suspendedNow ? ` · ⚠ ${nc.suspendedNow} window${nc.suspendedNow === 1 ? '' : 's'} not answering (paused)` : nc.suspensions ? ` · paused for a window ${nc.suspensions}×` : ''}${nc.process === 'waiting to reconnect' ? ` · reconnecting (try ${nc.reconnectTries})` : ''}${nc.pendingBytes > 1e6 ? ` · ${(nc.pendingBytes / 1e6).toFixed(1)} MB waiting ⚠` : ''}${nc.splitDropped ? ` · unreadable data dropped ${nc.splitDropped}×` : ''}` : ' · not connected';
    camRows.push([`${c.net ? '📡' : '📷'} ${c.name}`, s]);
  }
  sec('Cameras', camRows.length ? camRows : [['', 'No cameras.']]);
  { const r = libraryIntegrity(db); sec('Library', [[`${db.songs.length} songs · ${db.services.length} schedules · ${db.media.length} media`, r.count ? `⚠ ${r.count} thing${r.count === 1 ? '' : 's'} don't add up: ${r.list.slice(0, 4).join('; ')}${r.count > 4 ? '…' : ''}` : '✓ every schedule item, theme and background it points at is there'],
    ...(DB_DAMAGED ? [['', '⚠ the stored library could not be read at start-up: restore a backup (🛟 Backups)']] : [])]); }
  const mt = diag.meters && now - diag.meters.at < 2000 ? diag.meters : null, mx = mixCfg();
  sec('Stream sound', !mx.sources.length ? [['', 'No sound sources.']] : !mt ? [['', 'The Stream window is closed: the sound is mixed there.']]
    : [...mx.sources.map(s => [s.name, `${mt.st && mt.st[s.id] && !['live', 'ok'].includes(mt.st[s.id]) ? mt.st[s.id] + ' · ' : ''}${mt.lv[s.id] <= -60 ? 'silent' : mt.lv[s.id] + ' dB'}`]), ['Stream (master)', mt.lv.master <= -60 ? 'silent' : mt.lv.master + ' dB']]);
  if (m) sec('Recording', [['Now', m.rec.on ? `recording ${recClock(m.rec.since)} · ${mb(m.rec.bytes)}` : 'not recording'],
    ['Folder', `${m.recFolder}${m.recFree ? ` · ${mb(m.recFree)} free (about ${Math.floor(m.recFree / (1.1e6 * 3600))} hours)` : ''}`],
    ...(m.rec.last ? [['Last', `${m.rec.last.file} · ${mb(m.rec.last.bytes)} · ${recClock(Date.now() - m.rec.last.secs * 1000)}`]] : []),
    ['FFmpeg', m.ffmpeg ? 'found (network cameras, MP4 copies)' : 'not found: network cameras and MP4 copies need it']]);
  if (m && m.remote) { const r = m.remote, on = [r.enabled && 'phone remote', r.obs && 'OBS overlay', r.api && 'control links'].filter(Boolean);
    sec('Remote and security', [['Remote', on.length ? `${on.join(', ')} · ${r.running ? `serving ${r.limitedToLocal || r.bind === 'local' ? 'this computer only' : r.bind === 'all' ? 'every network' : 'the network ' + r.bind}, port ${r.port}` : 'not running'}${r.error ? ' ⚠ ' + r.error : ''}${r.obsClients ? ` · ${r.obsClients} OBS source${r.obsClients === 1 ? '' : 's'} connected` : ''}` : 'off'],
      ['PIN and keys', r.encrypted ? 'encrypted by Windows for this account' : `⚠ not encrypted (Windows can't on this account)${r.limitedToLocal ? ': strict security keeps phones out' : r.strictSecure ? '' : '. Phone remote → Strict security keeps phones out'}`],
      ...(r.addressesWithFailedTries ? [['Wrong PIN or key', `from ${r.addressesWithFailedTries} address${r.addressesWithFailedTries === 1 ? '' : 'es'} in the last 15 min${r.lockedOut ? ` · ${r.lockedOut} locked out for a minute ⚠` : ''}`]] : []),
      ...(r.legacyPin || r.shortPin || r.apiGet ? [['Older settings', [r.legacyPin && 'old PIN addresses on', r.shortPin && 'short PIN', r.apiGet && 'control links accept GET'].filter(Boolean).join(' · ')]] : [])]); }
  return S;
}
async function openDiagnostics(){
  const m = modal('🩺 Diagnostics', `<p class="muted" style="margin-top:0">Measured now, every second. Keep it open during a rehearsal to see how the computer copes.</p>
    <div id="dgBody" class="diag"></div><div class="row" style="margin-top:10px"><span class="grow"></span><button class="sm" id="dgSave">💾 Save report…</button><button class="sm" id="dgLog">Open the log</button></div>`);
  m.querySelector('.card').classList.add('wide');
  const draw = async () => { if (!m.isConnected) return clearInterval(t); const S = await diagSnapshot();
    $('#dgBody', m).innerHTML = S.map(s => `<div class="side-h">${esc(s.title)}</div><table>${s.rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>`).join(''); };
  const t = setInterval(draw, 1000); draw();
  $('#dgSave', m).onclick = async () => { const S = await diagSnapshot();
    const text = `SanctuaryCue diagnostics · ${new Date().toString()}\n\n` + S.map(s => `== ${s.title} ==\n` + s.rows.map(([a, b]) => (a ? a + ': ' : '') + b).join('\n')).join('\n\n') + '\n';
    const d = new Date(), p = await host?.saveFile?.(`SanctuaryCue diagnostics ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.txt`, new TextEncoder().encode(text), 'text');
    if (p) toast('Report saved'); };
  $('#dgLog', m).onclick = () => host?.logOpen?.();
  return m;
}
