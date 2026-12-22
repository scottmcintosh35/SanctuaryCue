"use strict";
/* --- Sunday check: get the screens, sound and schedule ready, step by step --- */
function testToneURL(){
  if (testToneURL.u) return testToneURL.u;
  const sr = 44100, n = sr * 1.6, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const t = i / sr, f = t < .8 ? 660 : 880, env = Math.min(1, t * 40) * Math.max(0, 1 - ((t % .8) / .8)) ** 1.5; v.setInt16(44 + i * 2, Math.sin(2 * Math.PI * f * t) * env * 0.35 * 32767, true); }
  return testToneURL.u = URL.createObjectURL(new Blob([b], {type: 'audio/wav'}));
}
async function playTestTone(){ const a = new Audio(testToneURL()); if (a.setSinkId && db.settings.audioSink) try { await a.setSinkId(db.settings.audioSink); } catch {} await a.play().catch(() => {}); }
let sunTestOn = false;
function sunTestSlide(on){
  if (on) { if (!sunTestOn) sunTestOn = {prev: {itemId: live.itemId, slides: live.slides, index: live.index, since: live.itemSince, bg: live.bg, clearText: live.clearText, clearBg: live.clearBg, black: live.black, logo: live.logo, out: live.outputOff, sel: ui.selItemId}};
    ui.preview = {id: 'preview-suntest', type: 'text', title: 'Test slide', text: `Test slide · ${db.settings.churchName || 'SanctuaryCue'}\nCan you read this from the back row?\n${new Date().toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}`};
    live.outputOff = false; goLive('preview-suntest', 0); }
  else if (sunTestOn) { const p = sunTestOn.prev; sunTestOn = false; ui.preview = null;
    // put back exactly what was showing, without starting the item again (no slide actions, timing keeps counting)
    Object.assign(live, {itemId: p.itemId, slides: p.slides, index: p.index, itemSince: p.since, bg: p.bg, clearText: p.clearText, clearBg: p.clearBg, black: p.black, logo: p.logo, outputOff: p.out});
    const it = p.itemId && findItem(p.itemId); if (it) scheduleAuto(it, p.index); ui.selItemId = p.sel && findItem(p.sel) ? p.sel : null;
    broadcast(); renderService(); renderSlides(); }
}
async function openSundayCheck(){
  const s = svc(), st = db.settings, sc = st.screens, roles = ['output', ...['alt', 'foldback', 'foldback2'].filter(r => sc[r] && sc[r].enabled)];
  const steps = [
    {k: 'disp', t: 'Displays', run: async () => { let ds = []; try { ds = host && host.displays ? await host.displays() : []; } catch {}
      if (!host || !host.displays) return ['info', 'Displays can only be counted in the desktop app.'];
      const ext = ds.filter(d => !d.primary).length;
      return [ext ? 'ok' : 'warn', `${ds.length} display${ds.length === 1 ? '' : 's'} connected${ext ? '' : ': only this monitor. Is the projector on and plugged in?'}`, {label: 'Show numbers', run: () => host.identifyDisplays && host.identifyDisplays()}]; }},
    {k: 'scr', t: 'Open the screens', run: async () => { if (!roles.every(screenOpen)) { openScreens(); await new Promise(r => setTimeout(r, 2500)); }
      const open = roles.filter(screenOpen); return [open.length === roles.length ? 'ok' : 'bad', open.length === roles.length ? `Open: ${roles.map(r => SCREEN_NAMES[r]).join(', ')}` : `Didn't open: ${roles.filter(r => !screenOpen(r)).map(r => SCREEN_NAMES[r]).join(', ')}`]; }},
    {k: 'slide', t: 'Test slide', hint: 'Puts a test slide on the screens for you to check, then goes back to what was showing', ask: 'Can you read the test slide on every screen, from the back?', act: {label: 'Show the test slide', run: () => sunTestSlide(true)}},
    {k: 'sound', t: 'Test sound', hint: `Plays two chimes through ${st.audioSink ? 'the sound output chosen for audio' : 'the computer\'s sound output'}`, ask: `Did you hear the two chimes${st.audioSink ? ' through the sound system' : ''}?`, act: {label: '♪ Play the test sound', run: playTestTone}},
    {k: 'check', t: 'Check the schedule', run: async () => { const r = await preflight(true); preflightBadge();
      return [r.bad ? 'bad' : r.warn ? 'warn' : 'ok', r.bad ? `${r.bad} problem${r.bad === 1 ? '' : 's'} to fix in “${s.name}”` : r.warn ? `Ready, with ${r.warn} thing${r.warn === 1 ? '' : 's'} to look at` : `“${s.name}” is ready: ${r.checked} item${r.checked === 1 ? '' : 's'} checked`, {label: 'See the details', run: openPreflight}]; }},
    {k: 'comp', t: 'This computer', run: async () => { const l = await readyComputer(), b = l.find(x => x.lvl === 'bad') || l.find(x => x.lvl === 'warn'); if (!l.length) return ['info', 'Only in the desktop app.'];
      return b ? [b.lvl, l.filter(x => x.lvl !== 'ok').map(x => x.text).join(' '), b.fix] : ['ok', l[0].text]; }},   // 1.43
    {k: 'cams', t: 'Cameras, OBS and sound inputs', run: async () => { const l = [...await readyCams(), ...readyObs(), ...await audioChecks()], w = l.filter(x => x.lvl === 'bad' || x.lvl === 'warn'), f = w.find(x => x.fix);
      return !l.length ? ['ok', 'No cameras, OBS or sound inputs are set up'] : w.length ? [w.some(x => x.lvl === 'bad') ? 'bad' : 'warn', w.map(x => x.text).join(' '), f && f.fix] : ['ok', l.map(x => x.text).join(' ')]; }},
    {k: 'lib', t: 'Library and backup', run: async () => {
      if (SAVE_ERROR) return ['bad', `Changes are not being saved: ${SAVE_ERROR}. Make a backup now.`, {label: 'Backups…', run: () => openBackups()}];
      if (DB_DAMAGED) return ['bad', 'The stored library could not be read at start-up: restore a backup', {label: 'Backups…', run: () => openBackups()}];
      const size = (UNDO.cur || JSON.stringify(db)).length, l = (() => { try { return JSON.parse(localStorage.getItem('sanctuary-backup-last') || 'null'); } catch { return null; } })();
      const w = [size > LIB_WARN_BYTES && `the library is ${(size / 1048576).toFixed(1)} MB, close to the most that can be stored`, !db.settings.backupRoot ? 'no backup folder chosen' : l && !l.ok ? `the last backup ${l.partial ? 'is' : 'failed:'} ${l.error}` : l && Date.now() - l.t > 8 * 86400e3 && 'no backup for over a week'].filter(Boolean);
      return w.length ? ['warn', w.join('; '), {label: 'Backups…', run: () => openBackups()}] : ['ok', `Saved · ${db.songs.length} songs · ${backupStatus()}`]; }},
    {k: 'remote', t: 'Remote control', run: async () => { if (!host || !host.remoteInfo) return ['info', 'Only in the desktop app.'];
      const i = await host.remoteInfo(); if (!i.enabled && !i.obs && !i.api) return ['ok', 'Phone remote, OBS overlay and control links are off'];
      const w = [i.encrypted === false && (i.limitedToLocal ? 'Windows can\'t encrypt the PIN and keys, so strict security serves this computer only (phones can\'t connect)' : 'Windows can\'t encrypt the PIN and keys: they are saved as plain text'),
        i.storage && !i.storage.saved && `the remote settings could not be saved (${i.storage.saveError}): a new PIN or key would go back to the old one after a restart`,
        i.legacyPin && 'old PIN addresses are on (the phone PIN also works for OBS and control links)', i.shortPin && `the PIN has only ${i.pin.length} digits`, i.error && i.error].filter(Boolean);
      return w.length ? ['warn', w.join('; '), {label: 'Phone remote…', run: () => openRemote()}] : ['ok', `On: ${[i.enabled && 'phone remote', i.obs && 'OBS overlay', i.api && 'control links'].filter(Boolean).join(', ')}, each with its own key`]; }},
    {k: 'time', t: 'Time', run: async () => { const base = planBase(s), pi = planInfo(s);
      if (s.start && base) { const mins = Math.round((base - Date.now()) / 60000);
        return ['ok', mins > 0 ? `The service starts at ${clock12(s.start)}, in ${mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min'}${pi.total ? `; planned length ${fmtLen(pi.total)}` : ''}` : `The service started at ${clock12(s.start)}`]; }
      return ['info', `It's ${clockStr()}.${s.date && s.date !== localDay() ? ` This schedule is for ${fmtDay(s.date)}, not today.` : ''} Set a start time with 📋 Plan to see ahead / behind during the service.`]; }}
  ];
  const state = {};
  const m = modal('☀ Sunday check', `<p class="muted" style="margin-top:0">Getting “${esc(s.name)}” ready. Each step runs by itself; the test slide and sound need you to look and listen.</p><ul class="sun" id="sunL"></ul>
    <div class="row" style="margin-top:12px;align-items:center"><span id="sunSum" class="grow" style="font-weight:600"></span><button id="sunAgain" class="sm">↻ Run again</button></div>`, null);
  m.querySelector('.card').style.width = 'min(720px, 95vw)';
  const ICON = {ok: '✓', warn: '!', bad: '✕', info: 'i', run: '…', ask: '?', todo: '○'};
  const draw = () => {
    $('#sunL', m).innerHTML = steps.map((x, i) => { const r = state[x.k] || ['run', 'Waiting…'];
      return `<li class="${r[0]}"><span class="i">${ICON[r[0]] || '?'}</span><span class="t"><b>${esc(x.t)}</b><small>${esc(r[1])}</small></span>
        ${x.ask ? `<button class="sm" data-act="${i}">${esc(x.act.label)}</button>${r[0] === 'ask' ? `<button class="sm acc" data-yes="${i}">Yes</button><button class="sm" data-no="${i}">No</button>` : ''}` : r[2] ? `<button class="sm" data-more="${i}">${esc(r[2].label)}</button>` : ''}</li>`; }).join('');
    const vals = Object.values(state).map(r => r[0]), bad = vals.filter(v => v === 'bad').length, warn = vals.filter(v => v === 'warn').length, todo = steps.filter(x => !state[x.k] || ['run', 'ask', 'todo'].includes(state[x.k][0])).length;
    $('#sunSum', m).textContent = todo ? `${todo} step${todo === 1 ? '' : 's'} to go` : bad ? `✕ ${bad} thing${bad === 1 ? '' : 's'} to fix` : warn ? `! Ready, with ${warn} thing${warn === 1 ? '' : 's'} to look at` : '✓ All set. Have a good service!';
    m.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => { const x = steps[+b.dataset.act]; await x.act.run(); state[x.k] = ['ask', x.ask]; draw(); });
    m.querySelectorAll('[data-yes]').forEach(b => b.onclick = () => { const x = steps[+b.dataset.yes]; state[x.k] = ['ok', x.k === 'slide' ? 'Readable on every screen' : 'Heard it']; if (x.k === 'slide') sunTestSlide(false); draw(); });
    m.querySelectorAll('[data-no]').forEach(b => b.onclick = () => { const x = steps[+b.dataset.no]; if (x.k === 'slide') sunTestSlide(false);
      state[x.k] = ['bad', x.k === 'slide' ? 'Not readable: check the projector, its input and focus, or choose the display again in 🖥 Displays' : 'No sound: check the mixer channel and volume, and the sound output under Media → Audio']; draw(); });
    m.querySelectorAll('[data-more]').forEach(b => b.onclick = () => { const r = state[steps[+b.dataset.more].k]; r && r[2] && r[2].run(); });
  };
  const runAll = async () => { for (const x of steps) if (!x.ask) delete state[x.k]; for (const x of steps) if (x.ask && !state[x.k]) state[x.k] = ['todo', x.hint];
    draw(); for (const x of steps) { if (x.ask) continue; state[x.k] = ['run', 'Checking…']; draw(); try { state[x.k] = await x.run(); } catch (e) { state[x.k] = ['warn', String(e.message || e)]; } draw(); } };
  $('#sunAgain', m).onclick = runAll;
  const mo = new MutationObserver(() => { if (!m.classList.contains('open') || !$('#sunL', m)) { mo.disconnect(); if (sunTestOn) sunTestSlide(false); } });
  mo.observe(m, {attributes: true, attributeFilter: ['class'], childList: true});
  host && host.log && host.log('info', 'Sunday check started');
  await runAll();
}

