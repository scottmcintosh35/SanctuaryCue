// The rest of 1.41–1.46 for the stress test (--full, 1.46.1; the endurance test uses it): what stress.mjs does not do by
// itself. All simulated, like everything there.
//   OBS          four Browser Sources made of plain sockets: one that keeps up and answers (and fetches what is shown),
//                one on a slow network, one that freezes for good each time, one that comes and goes; malformed requests
//   media        pictures, the motion background and an 80 MB video on the OBS page; downloads broken off half-way
//   protection   Privacy Lock on and off, livestream black, with a check that the OBS page never gets content under them
//   recovery     one of the church's own outputs crashes and comes back; the OBS connections all dropped at once
//   storage      songs corrected and schedules changed in the big library, layouts published, a backup every so often
//   more screens the Alternate output and the foldback
// and it measures: the longest time without a camera picture or without sound in the Stream window, how quickly the
// console answers, what the OBS connections and media hold, the disk space of temporary files, and the graphics chip.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = ms => `await new Promise(r => setTimeout(r, ${ms}));`;
const dirMB = d => { let n = 0; try { for (const f of fs.readdirSync(d, { withFileTypes: true, recursive: true })) if (f.isFile()) try { n += fs.statSync(path.join(f.parentPath || f.path, f.name)).size; } catch {} } catch {} return Math.round(n / 1048576); };

export async function startFull({ page, inMain, WEB, PROFILE, event, outIds, windowOf, stopped }) {
  const X = `process.mainModule.require('./desktop/obs-server')`, R = { obs: { states: 0, pings: 0, answered: 0, gapMax: 0, media: 0, mediaBytes: 0, mediaErr: [], leaks: [], reconnects: 0, frozenCut: 0, flaps: 0 }, privacy: 0, crashes: 0, back: 0, backups: 0, backupBad: [], console: [], bad: 0, badAnswers: {}, saves: 0 };
  const pid = await inMain('process.pid'), backupDir = path.join(PROFILE, 'backup');   // (stress.mjs makes it and allows it before the app starts)
  const key = await page.run(`const o = db.settings.screens; db.settings.sg = sgClean({...(db.settings.sg || {}), obsFull: true}); o.alt.enabled = true; o.foldback.enabled = true; db.settings.backupRoot = ${JSON.stringify(backupDir)}; db.settings.backupOn = true;
    // an 80 MB video: a real one, with an empty part (EBML Void) behind it that players skip
    const v = db.media.find(m => m.type === 'video'), b = await idb.get(v.id), pad = new Uint8Array(80 * 1048576); crypto.getRandomValues(pad.subarray(0, 65536)); const n = pad.length - 9; pad[0] = 0xEC; pad[1] = 1; for (let i = 0; i < 7; i++) pad[8 - i] = Math.floor(n / 256 ** i) % 256;
    await idb.put('stressbig', new Blob([b, pad], {type: b.type})); db.media.push({id: 'stressbig', name: 'Big video.webm', type: 'video'}); svc().items.push({id: 'stbigit', type: 'media', mediaId: 'stressbig'}); save(); openScreen('alt'); openScreen('foldback'); broadcast(); ${W(2500)} return (await host.remoteInfo()).obsKey;`, 90000);
  const base = { host: '127.0.0.1', port: WEB, agent: false }, q = `key=${encodeURIComponent(key)}`;
  const ids = (o, s = new Set()) => { if (Array.isArray(o)) o.forEach(x => ids(x, s)); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === 'mediaId' && typeof v === 'string' && v) s.add(v); else ids(v, s); } return s; };
  let hiddenSince = 0;   // when the livestream was hidden (privacy or black): from a moment later the page may get no content
  const get = (p, { headers = {}, method = 'GET', cut = 0, slow = 0 } = {}) => new Promise(res => { let n = 0, done = false; const end = v => { if (!done) { done = true; res(v); } };
    const r = http.request({ ...base, path: p, method, headers, timeout: 60000 }, m => { m.on('data', d => { n += d.length; if (cut && n >= cut) { r.destroy(); end([m.statusCode, n]); } else if (slow) { m.pause(); setTimeout(() => m.resume(), slow); } }); m.on('end', () => end([m.statusCode, n])); m.on('error', () => end(['cut', n])); }); r.on('timeout', () => { r.destroy(); end(['timeout', n]); }); r.on('error', () => end(['error', n])); r.end(); });
  // a Browser Source. how: 'good', 'slow' (reads 32 KB, then nothing for 700 ms), 'frozen' (stops reading after 10 s)
  async function client(how) {
    while (!stopped()) {
      await new Promise(done => {
        const r = http.get({ ...base, path: `/obs/events?${q}` }, m => {
          if (m.statusCode !== 200) { m.resume(); return done(); }
          let buf = '', last = Date.now(), n = 0, frozen = false; m.setEncoding('utf8');
          if (how === 'frozen') { setTimeout(() => { frozen = true; m.pause(); }, 10000); setTimeout(() => { if (m.destroyed) return; m.resume(); setTimeout(() => r.destroy(), 2000); }, 75000); }   // (a stream that isn't read doesn't notice that it was closed: looked at again after 75 s)
          if (how === 'flap') setTimeout(() => { R.obs.flaps++; r.destroy(); }, 4000 + Math.random() * 6000);
          m.on('data', d => {
            const now = Date.now(); if (how === 'good') R.obs.gapMax = Math.max(R.obs.gapMax, now - last); last = now;
            if (how === 'slow') { m.pause(); setTimeout(() => m.resume(), 700); }
            buf += d; let i; while ((i = buf.indexOf('\n\n')) >= 0) { const e = buf.slice(0, i), data = (/^data: (.*)$/m.exec(e) || [])[1], ev = (/^event: (.*)$/m.exec(e) || [])[1]; buf = buf.slice(i + 2);
              if (ev === 'hello') r.id = data; else if (ev === 'ping') { R.obs.pings++; if (!frozen) { R.obs.answered++; get(`/obs/alive?${q}&c=${encodeURIComponent(r.id)}&n=${n}`); } }
              else if (data) { n = +(/^id: (\d+)$/m.exec(e) || [])[1] || n; R.obs.states++; let L; try { L = JSON.parse(data); } catch { R.obs.mediaErr.push('state not whole'); continue; }
                const since = hiddenSince; if (since && how === 'good' && now - since > 1500 && !L.privacy && !(L.sg && L.sg.black)) R.obs.leaks.push(`${how}: content ${now - since} ms after it was hidden`);
                if (how === 'good') fetchMedia(L); } }
          });
          const over = () => { if (how === 'frozen' && frozen) R.obs.frozenN = (R.obs.frozenN || 0) + 1; R.obs.reconnects++; done(); }; m.on('close', over);
        }); r.on('error', () => done()); });
      await sleep(how === 'frozen' ? 20000 : 1000);
    }
  }
  const have = new Set(); async function fetchMedia(L) { for (const id of ids(L)) { if (have.has(id)) continue; have.add(id); setTimeout(() => have.delete(id), 45000); const [st, n] = await get(`/obs/media/${encodeURIComponent(id)}?${q}`, id.length % 2 ? { headers: { Range: 'bytes=0-' } } : {}); if (st === 200 || st === 206) { R.obs.media++; R.obs.mediaBytes += n; } else if (![404, 'cut', 'error'].includes(st)) R.obs.mediaErr.push(`${st}`); } }
  for (const how of ['good', 'good', 'slow', 'frozen', 'flap']) client(how);
  // requests that are not right: every one refused, nothing in the log as an error, nothing left open
  async function malformed() { const bad = [[`/obs/media/..%2F..%2Fpackage.json?${q}`], [`/obs/media/${'x'.repeat(5000)}?${q}`], [`/obs/media/stressbig?key=wrong`], [`/obs/events`], [`/obs/alive?${q}&c=nobody&n=zz`], [`/obs/media/stressbig?${q}`, { headers: { Range: 'bytes=99999999999-' } }], [`/obs/media/stressbig?${q}`, { headers: { Range: 'bytes=5-1' } }], [`/obs/media/stressbig?${q}`, { method: 'POST' }], [`/obs/media/%?${q}`], [`/obs?${q}&view=control`, { method: 'DELETE' }], [`/obs/media/stressbig?${q}`, { cut: 200000 }], [`/obs/media/stressbig?${q}`, { cut: 3e6, slow: 5 }]];
    for (const [p, o] of bad) { const [st] = await get(p, o); R.bad++; R.badAnswers[st] = (R.badAnswers[st] || 0) + 1; if (st === 500 || st === 'timeout') event(`malformed request answered ${st}: ${p.slice(0, 60)}`); } }

  // measured inside the Stream window: the longest time without a picture from the camera on air, and without sound going on
  let stream = null; const WATCH = `if (!window.__sw) { const S = window.__sw = {pic: 0, snd: 0, picN: 0, sndN: 0, last: 0, n: -1, t: performance.now(), at: -1, st: performance.now()}; setInterval(() => { const now = performance.now(), on = [...netFeeds.values()], n = on.reduce((a, f) => a + f.frames, 0);
      if (n !== S.n || !on.length) { const g = now - S.t; if (on.length && S.n >= 0) { if (g > S.pic) S.pic = g; if (g > 500) S.picN++; } S.n = n; S.t = now; }
      const c = typeof SND !== 'undefined' && SND.ctx; if (c) { if (S.at >= 0) { const lost = now - S.st - (c.currentTime - S.at) * 1000;   // time that passed without sound going on (a page held up is not that: its sound goes on)
        S.run = lost > 20 ? (S.run || 0) + lost : 0; if (S.run > S.snd) S.snd = S.run; if (S.run > 500 && S.run - lost <= 500) S.sndN++; } S.at = c.currentTime; S.st = now; } }, 40); }`;
  const gpuPid = () => inMain(`(process.mainModule.require('electron').app.getAppMetrics().find(p => p.type === 'GPU') || {}).pid`);
  // the graphics chip, as Task Manager shows it: the busiest of its engines, this program's share
  const gpu = async () => { const p = await gpuPid(); if (!p || process.platform !== 'win32') return null; return new Promise(res => execFile('typeperf', ['-sc', '1', `\\GPU Engine(pid_${+p}_*)\\Utilization Percentage`], { windowsHide: true, timeout: 15000, maxBuffer: 4 << 20 }, (e, out) => {
    const l = String(out || '').split(/\r?\n/).filter(x => x.startsWith('"')); if (l.length < 2) return res(null); const cut = x => x.slice(1, -1).split('","'), h = cut(l[0]), v = cut(l[1]), by = {}; h.forEach((n, i) => { const k = (/engtype_(\w+)/.exec(n) || [])[1]; if (k) by[k] = (by[k] || 0) + (parseFloat(v[i]) || 0); }); res(Object.keys(by).length ? Math.round(Math.max(...Object.values(by)) * 10) / 10 : null); })); };

  let last = 0;
  async function step(cycle) {
    const t0 = performance.now(); await page.run('return 1;', 15000).catch(() => {}); R.console.push(Math.round(performance.now() - t0));
    // the big library changed the way a service changes it: a correction, an item, a layout on the screens
    if (cycle % 3 === 1) { R.saves++; await page.run(`const s = db.songs[${100 + cycle % 4000}]; s.title = s.title.replace(/ ·.*$/, '') + ' · ${cycle}'; save(); if (${cycle} % 2) { const l = (db.screenLayouts || [])[0]; if (l) { const d = slEnsureDraft(l); if (d.elements[0]) d.elements[0].x = 60 + ${cycle} % 40; slApply(l); } } return 1;`).catch(e => event('library change failed: ' + e.message)); }
    if (cycle % 9 === 2) await page.run(`goLive('stbigit', 0); return 1;`).catch(e => event('big video failed: ' + e.message));
    if (cycle % 6 === 5) await malformed();
    // Privacy Lock, or livestream black
    if (cycle % 7 === 3) { const black = cycle % 14 === 3; R.privacy++; await page.run(black ? `streamBlack(true); return 1;` : `privacyLockSet(true); return 1;`).catch(e => event('protection failed: ' + e.message)); hiddenSince = Date.now(); await sleep(2500);
      const live = await inMain(`${X}.media.stats().allowed.length`), room = await page.run(`return [live.outputOff, live.privacy, live.privacyLock];`); if (!black && live) R.obs.leaks.push(`${live} files could still be fetched under Privacy Lock`); if (room[0]) R.obs.leaks.push('the room went dark'); const m = await get(`/obs/media/stressbig?${q}`); if (!black && m[0] !== 404) R.obs.leaks.push(`a file was served under Privacy Lock (${m[0]})`);
      hiddenSince = 0; await page.run(black ? `streamBlack(false); return 1;` : `privacyLockSet(false); privacySet(false); return 1;`).catch(e => event('protection failed: ' + e.message)); }
    // all OBS connections lost at once
    if (cycle % 17 === 8) await inMain(`(() => { ${X}.endAll(false); return 1; })()`);
    // one of the church's own outputs crashes and comes back by itself
    if (outIds.length && cycle % 40 === 21) { const id = outIds[(cycle / 40 | 0) % outIds.length]; R.crashes++; event(`output ${id} crashed (on purpose)`); await inMain(`(() => { const w = process.mainModule.require('electron').BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('id=${id}')); if (w) w.webContents.forcefullyCrashRenderer(); return 1; })()`); await sleep(6000);
      const w = await windowOf(u => u.includes('id=' + id)); if (w) { if (await w.run(`return document.body.children.length > 0;`, 8000).catch(() => false)) R.back++; w.close(); } }
    // a backup every 10 minutes
    if (Date.now() - last > 10 * 60e3) { last = Date.now(); const b = await page.run(`await runBackup(false); return JSON.parse(localStorage.getItem('sanctuary-backup-last') || '{}');`, 180000).catch(e => ({ ok: false, error: e.message })); if (b.ok) R.backups++; else R.backupBad.push(String(b.error).slice(0, 150)); }
  }
  async function sample() {
    if (!stream || stream.closed) stream = await windowOf(u => u.includes('view=stream'));
    const w = stream ? await stream.run(`${WATCH} const S = window.__sw, r = {pic: Math.round(S.pic), picN: S.picN, snd: Math.round(S.snd), sndN: S.sndN, urls: typeof opMediaCache === 'undefined' ? null : Object.keys(opMediaCache).length, ctx: typeof SND !== 'undefined' && SND.ctx ? SND.ctx.state : ''}; S.pic = 0; S.snd = 0; S.picN = 0; S.sndN = 0; return r;`, 15000).catch(() => null) : null;
    const st = await inMain(`(() => { const s = ${X}.status(); return {count: s.count, cut: s.cut, skipped: s.skipped, refused: s.refused, bytes: s.clients.reduce((a, c) => a + c.bytes, 0), media: s.media}; })()`).catch(() => null);
    const tmp = fs.readdirSync(os.tmpdir()).filter(n => n.startsWith(`sanctuarycue-obs-${pid}-`)).reduce((a, n) => a + dirMB(path.join(os.tmpdir(), n)), 0), c = R.console.splice(0).sort((a, b) => a - b);
    const lib = await page.run(`return {undo: UNDO.past.length, held: UNDO.past.reduce((a, x) => a + (x.own ?? x.length), 0), aside: (localStorage.getItem('sanctuary-db-aside') || '').length + asideP.chars, pieces: asideP.n, err: SAVE_ERROR};`).catch(() => null);
    return { stream: w, obs: st, tmp, profile: dirMB(path.join(PROFILE, 'logs')) + dirMB(path.join(PROFILE, 'IndexedDB')) + dirMB(path.join(PROFILE, 'Local Storage')), gpu: await gpu(), console: { n: c.length, p50: c[c.length >> 1], max: c.at(-1) }, lib };
  }
  // the end: what was stored is what is there
  async function finish() { return await page.run(`saveWhole(); const raw = localStorage.getItem('sanctuary-db'), by = d => JSON.stringify(Object.keys(d).sort().map(k => [k, d[k]])); return {whole: by(JSON.parse(raw)) === by(JSON.parse(JSON.stringify(db))), aside: localStorage.getItem('sanctuary-db-aside'), err: SAVE_ERROR};`, 60000).catch(e => ({ err: e.message })); }
  function report(check, S, end) {
    const F = S.map(s => s.full).filter(Boolean), mx = f => Math.max(0, ...F.map(f).filter(Number.isFinite)), o = R.obs, MBs = b => Math.round(b / 1048576);
    check('OBS: a page that keeps up is never left without a sign of life', o.states > 0 && o.gapMax < 15000, `${o.states} states, ${o.pings} pings, the longest time without either ${o.gapMax} ms, ${o.reconnects} times connected again, ${o.flaps} by a page that comes and goes`);
    check('OBS: a frozen page is let go of, and little waits for slow ones', mx(f => f.obs && f.obs.cut) > 0 && mx(f => f.obs && f.obs.bytes) < 16e6, `${mx(f => f.obs && f.obs.cut)} let go of, of ${o.frozenN || 0} that froze; at most ${Math.round(mx(f => f.obs && f.obs.bytes) / 1024)} KB waiting for all connections; ${F.at(-1)?.obs?.skipped ?? '?'} older states left out; at most ${mx(f => f.obs && f.obs.count)} connected`);
    check('OBS: nothing hidden ever goes out', !o.leaks.length && R.privacy > 0, `${R.privacy} times Privacy Lock or livestream black; ${o.leaks.length ? [...new Set(o.leaks)].slice(0, 3).join('; ') : 'no content after it, and no file'}`);
    check('OBS: pictures and videos are served within their limits', o.media > 0 && !o.mediaErr.length && F.every(f => !f.obs || f.obs.media.bytes <= f.obs.media.limit), `${o.media} files, ${MBs(o.mediaBytes)} MB; the cache held at most ${MBs(mx(f => f.obs && f.obs.media.bytes))} MB (on disk ${mx(f => f.tmp)} MB), ${mx(f => f.obs && f.obs.media.open)} downloads open${o.mediaErr.length ? '; ' + [...new Set(o.mediaErr)].join(', ') : ''}`);
    check('malformed requests are refused and harm nothing', R.bad > 0 && !R.badAnswers[500] && !R.badAnswers.timeout, `${R.bad}: ${Object.entries(R.badAnswers).map(([k, v]) => `${k} × ${v}`).join(', ')}`);
    check('crashed outputs come back', !outIds.length || !R.crashes ? null : R.back === R.crashes, `${R.back} of ${R.crashes}`);
    check('backups were made', R.backups > 0 && !R.backupBad.length, `${R.backups} good${R.backupBad.length ? '; ' + R.backupBad.slice(0, 3).join('; ') : ''}`);
    check('the library was stored throughout, and is stored whole at the end', !F.some(f => f.lib && f.lib.err) && end.whole && !end.aside && !end.err, `${R.saves} changes; undo steps held at most ${Math.round(mx(f => f.lib && f.lib.held) / 1e5) / 10} M characters; changes beside the library at most ${Math.round(mx(f => f.lib && f.lib.aside) / 1000)} K${end.err ? '; ' + end.err : ''}`);
    check('the console answers', mx(f => f.console.max) < 500, `at most ${mx(f => f.console.max)} ms`);
    check('the camera on the livestream went on', null, `longest time between two pictures ${mx(f => f.stream && f.stream.pic)} ms (a camera is unplugged for 8 s now and then); over half a second ${F.reduce((a, f) => a + (f.stream ? f.stream.picN : 0), 0)} times`);
    check('the sound went on', F.some(f => f.stream && f.stream.ctx) ? mx(f => f.stream && f.stream.snd) < 1000 : null, `longest stop ${mx(f => f.stream && f.stream.snd)} ms, ${F.reduce((a, f) => a + (f.stream ? f.stream.sndN : 0), 0)} over half a second`);
    check('the space used on the disk levels off', F.length > 8 ? F.at(-1).profile - F[F.length >> 1].profile < 200 : null, `library, pictures and logs ${F[0]?.profile} → ${F.at(-1)?.profile} MB (without recordings and backups)`);
    const g = F.map(f => f.gpu).filter(Number.isFinite); check('graphics chip', null, g.length ? `on average ${Math.round(g.reduce((a, b) => a + b, 0) / g.length)} %, at most ${Math.round(Math.max(...g))} % of its busiest engine` : 'not measured');
  }
  return { step, sample, finish, report, R };
}
