// End-to-end tests: start the real SanctuaryCue (Electron) with a throwaway profile and drive it
// through the Chrome DevTools protocol, the way an operator would use it on a Sunday.
//   npm test                 run everything
//   npm run test:e2e -- schedule          run only the tests whose name contains "schedule"
//   npm run test:e2e -- "remote|privacy"  several, separated by |
//   E2E_SHARD=1/3                         the first of three parts, one after the other in the file: three at once are quicker
// Needs nothing beyond the app's own dependencies (Node 22+ for the built-in WebSocket).
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockObs } from './obs-mock.mjs';
import { AUDIT, REACH } from './a11y-audit.mjs';

const require = createRequire(import.meta.url);
const SECRETS_USED = [];   // passwords the tests type, checked against the logs at the end
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ELECTRON = require('electron');            // path to electron.exe (downloads it on first use)
// Ports that are free now (1.36). Windows reserves some ranges for Hyper-V and WSL (`netsh int ipv4 show
// excludedportrange protocol=tcp`; on the development PC 9359-9558): a DevTools or inspector port picked there can't
// be opened, and the run ended at once with "page not found".
const isFree = p => new Promise(r => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => s.close(() => r(true))); });
async function freePort(lo, hi, also = () => true) { for (let i = 0; i < 300; i++) { const p = lo + Math.floor(Math.random() * (hi - lo)); if (await isFree(p) && await also(p)) return p; } throw new Error(`no free port between ${lo} and ${hi}`); }
const PORT = await freePort(9400, 9800), IPORT = await freePort(9900, 10300);   // DevTools for the pages, and the inspector for the main process
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'sanctuarycue-test-'));
// several names: separated by | ("remote server|privacy lock")
const only = process.argv.slice(2).join(' ').toLowerCase().split('|').map(s => s.trim()).filter(Boolean);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// The phone remote's web server (OBS overlay and control links) on its own port and PIN, so a real
// SanctuaryCue on this computer is never touched.
const WEB = await freePort(18200, 18800, p => isFree(p + 1000)), PIN = '2468', OBS_PORT = WEB + 1000;
fs.writeFileSync(path.join(PROFILE, 'remote.json'), JSON.stringify({ enabled: false, obs: true, api: true, port: WEB, pin: PIN }));
// a backup folder inside the test profile, already allowed (as if chosen with the folder dialog)
const BKDIR = path.join(PROFILE, 'bk', 'SanctuaryCue Backup'); fs.mkdirSync(BKDIR, { recursive: true }); const BKDIR2 = path.join(PROFILE, 'bk', 'Second'); fs.mkdirSync(BKDIR2);
fs.writeFileSync(path.join(PROFILE, 'backup-folders.json'), JSON.stringify([BKDIR, BKDIR2]));
const api = async (cmd, pin = PIN) => { const r = await fetch(`http://127.0.0.1:${WEB}/api/${cmd}${cmd.includes('?') ? '&' : '?'}pin=${pin}`); return { status: r.status, body: await r.json().catch(() => null) }; };

/* ---------- a tiny DevTools client ---------- */
async function targets() { try { return await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { return []; } }
async function connect(match, timeout = 30000) {
  const end = Date.now() + timeout; let t;
  while (!(t = (await targets()).find(x => x.type === 'page' && match(x.url)))) { if (Date.now() > end) throw new Error('page not found'); await sleep(250); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(), errors = [];
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' ')); };
  // a page that has closed never answers: say so, rather than wait for ever
  let gone = false; ws.onclose = () => { gone = true; for (const r of pend.values()) r({ error: 'the page has closed' }); pend.clear(); };
  const call = (method, params = {}) => new Promise(r => { if (gone) return r({ error: 'the page has closed' }); const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await call('Runtime.enable');
  // Run an async function body in the page and return its (JSON-able) result.
  const run = async (body, timeoutMs = 20000) => {
    const r = await call('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true, timeout: timeoutMs });
    if (!r.result) throw new Error('DevTools: ' + JSON.stringify(r.error || r));
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description?.split('\n')[0] || r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  return { run, call, errors, close: () => ws.close() };
}

/* ---------- start the app ---------- */
// a simulated microphone that plays a 440 Hz tone at -12 dB, and a folder of its own for recordings
const TONE = path.join(PROFILE, 'tone.wav'), RECDIR = path.join(PROFILE, 'recordings');
{ const n = 48000 * 2, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(0.25 * 32767 * Math.sin(2 * Math.PI * 440 * i / 48000)), 44 + i * 2);
  fs.writeFileSync(TONE, b); }
const app = spawn(ELECTRON, [ROOT, `--remote-debugging-port=${PORT}`, `--inspect=${IPORT}`, `--user-data-dir=${PROFILE}`, '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${TONE}`],
  { stdio: 'ignore', env: { ...process.env, SANCTUARYCUE_REC_DIR: RECDIR } });   // a simulated camera for the live-camera test
// run code in the main process (to close the console window the way its ✕ button does)
async function inMain(expr) {
  const t = (await (await fetch(`http://127.0.0.1:${IPORT}/json/list`)).json())[0];
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const r = await new Promise(res => { ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) res(m.result?.result?.value); };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } })); });
  ws.close(); return r;
}
function stopApp() {
  try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); else app.kill('SIGKILL'); } catch {}
}
process.on('exit', () => { stopApp(); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} });

// reload the console the way View → Reload does (the page itself may not navigate)
async function reloadMain() {
  await inMain(`(() => { process.mainModule.require('./desktop/context').mainWin.webContents.reload(); return 1; })()`);
  await sleep(4000); page.close(); page = await connect(isMain);
  await page.run(`for (let i = 0; i < 100 && typeof svc !== 'function'; i++) await new Promise(r => setTimeout(r, 100)); return 1;`);
}
const isMain = u => u.startsWith('file:') && u.includes('index.html') && !u.includes('view=');
let page = await connect(isMain);
// on a busy computer DevTools can list the console while its page is still being put in: ask again then
for (let n = 0; ; n++) try { await page.run(`for (let i = 0; i < 100 && typeof svc !== 'function'; i++) await new Promise(r => setTimeout(r, 100)); return 1;`); break; } catch (e) { if (n > 5 || !/context was destroyed/i.test(e.message)) throw e; await sleep(500); }
await sleep(1500);
const output = async () => connect(u => u.includes('view=output'));

/* ---------- the tests ---------- */
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (v, what) => { if (!v) throw new Error(what); };
const W = ms => `await new Promise(r => setTimeout(r, ${ms}));`;

test('starts with the sample songs and schedule', async () => {
  const r = await page.run(`return {songs: db.songs.length, items: svc().items.length, title: document.title, version: (await host.updateState()).current};`);
  ok(r.songs >= 2, 'sample songs missing'); ok(r.items >= 1, 'schedule empty'); ok(/SanctuaryCue/.test(r.title), 'title');
  eq(r.version, JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version, 'version');
});

test('opens the Output screen and shows a song', async () => {
  await page.run(`openScreens(); ${W(2500)} const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 0); ${W(800)} return 1;`);
  const out = await output();
  const text = await out.run(`${W(500)} return document.body.innerText;`);
  const want = await page.run(`return live.slides[0].text.split('\\n')[0];`);
  ok(text.includes(want), `Output shows "${text.slice(0, 60)}", expected "${want}"`);
  out.close();
});

test('next slide flows to the following slide on the Output', async () => {
  const want = await page.run(`handleKey(new KeyboardEvent('keydown', {key: 'ArrowRight'})); ${W(900)} return {i: live.index, t: live.slides[live.index].text.split('\\n')[0]};`);
  eq(want.i, 1, 'live index after →');
  const out = await output(); const text = await out.run(`return document.body.innerText;`); out.close();
  ok(text.includes(want.t), 'Output did not move to slide 2');
});

test('Esc clears the screen', async () => {
  const r = await page.run(`handleKey(new KeyboardEvent('keydown', {key: 'Escape'})); ${W(700)} return {clearText: live.clearText, clearBg: live.clearBg};`);
  ok(r.clearText, 'words not cleared');
});

test('built-in KJV finds John 3:16 offline', async () => {
  const v = await page.run(`const v = localPassage(await builtinKJV(), 'John 3:16'); return v.map(x => x.text).join(' ');`);
  ok(/For God so loved the world/.test(v), 'John 3:16 text: ' + v.slice(0, 80));
});

test('a looping video background keeps playing when the words change', async () => {
  await page.run(`await importStock(); const m = db.media.find(x => x.type === 'video'); live.bg = {kind: 'video', mediaId: m.id, loop: true}; live.clearBg = false; broadcast(); ${W(2500)} return 1;`);
  const out = await output();
  const t1 = await out.run(`const v = [...document.querySelectorAll('video')].find(v => v.src && !v.paused); return v ? v.currentTime : -1;`);
  ok(t1 >= 0, 'no video playing on the Output');
  await page.run(`const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 0); ${W(400)} goLive(it.id, 1); ${W(800)} return 1;`);
  const t2 = await out.run(`const v = [...document.querySelectorAll('video')].find(v => v.src && !v.paused); return v ? v.currentTime : -1;`);
  out.close();
  ok(t2 > t1, `video restarted or stopped (before ${t1}s, after ${t2}s)`);
});

test('pre-service check finds a missing video and passes otherwise', async () => {
  const r = await page.run(`
    const before = await preflight(false);
    const ghost = {id: uid(), name: 'Missing test video', type: 'video'}; db.media.push(ghost);
    const item = {id: uid(), type: 'media', mediaId: ghost.id}; svc().items.push(item);
    const after = await preflight(false);
    svc().items = svc().items.filter(i => i.id !== item.id); db.media = db.media.filter(m => m.id !== ghost.id); save();
    return {before: before.bad, after: after.bad, text: after.items.filter(x => x.lvl === 'bad').map(x => x.text).join(' | ')};`);
  eq(r.before, 0, 'problems before');
  ok(r.after === 1 && /Missing test video/.test(r.text), 'missing video not reported: ' + r.text);
});

test('undo and redo a schedule change', async () => {
  const r = await page.run(`const n = svc().items.length; addToService({type: 'text', title: 'Undo test', text: 'hello'}); ${W(1200)}
    const added = svc().items.length; undoRedo(-1); ${W(300)} const undone = svc().items.length; undoRedo(1); ${W(300)}
    const redone = svc().items.length; svc().items = svc().items.filter(i => i.title !== 'Undo test'); save(); return [n, added, undone, redone];`);
  eq(r, [r[0], r[0] + 1, r[0], r[0] + 1], 'item counts (start, added, undone, redone)');
});

test('the library is saved and comes back after a reload', async () => {
  const t0 = await page.run(`db.settings.churchName = 'Test Chapel ' + 42; save(); host.flushStorage(); ${W(600)} return performance.timeOrigin;`);
  await reloadMain();
  eq(await page.run(`return [db.settings.churchName, performance.timeOrigin > ${t0}];`), ['Test Chapel 42', true], 'church name after a real reload');
});

test('library migrations: libraries from earlier versions load, keep everything, and migrate the same twice', async () => {
  const dir = path.join(ROOT, 'tests', 'fixtures', 'libraries');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const r = await page.run(`const d0 = JSON.parse(${JSON.stringify(src)}), d = migrate(structuredClone(d0)), again = migrate(JSON.parse(JSON.stringify(d)));
      const keys = ['media', 'designs', 'cameras', 'layouts', 'scenes', 'audio', 'youtube', 'bibles', 'ccliLog', 'svcTemplates', 'presentations'];
      return {problems: libraryProblems(d), arrays: keys.filter(k => !Array.isArray(d[k])), dbv: d.dbv, same: JSON.stringify(again) === JSON.stringify(d),
        songs: d.songs.map(s => [s.id, s.title, s.text, Array.isArray(s.arrangements)]), songs0: d0.songs.map(s => [s.id, s.title, s.text]),
        svc: d.services.map(s => [s.id, s.name, s.items.length]), svc0: d0.services.map(s => [s.id, s.name, s.items.length]),
        cur: d.services.some(s => s.id === d.currentServiceId), church: d.settings.churchName, church0: d0.settings.churchName,
        screens: Object.keys(d.settings.screens).sort(), aspect: d.settings.screens.output.aspect, aspect0: (d0.settings.screens || {}).output?.aspect,
        themes0: (d0.themes || []).every(t => d.themes.some(x => x.id === t.id)), use: d.songUse, future: d.futureThing, cams: (d.cameras || []).length, cams0: (d0.cameras || []).length,
        integ: libraryIntegrity(d), lower0: (d0.themes || []).some(t => t.id === 'lower'), scenes: (d.scenes || []).map(s => [s.id, s.src, s.privacy || '']), scenes0: (d0.scenes || []).map(s => [s.id, s.src, s.privacy || '']),
        net: (d.cameras || []).filter(c => c.net).map(c => c.url), priv: d.settings.privacy && d.settings.privacy.text, scrTheme: d.settings.scriptureThemeId,
        types: [...new Set(d.services.flatMap(s => s.items.map(i => i.type)))].sort(),
        outs: d.outputs.map(o => [o.id, o.name, !!o.builtin]), outs0: (d0.outputs || []).map(o => [o.id, o.name, !!o.builtin]), sc: d.settings.screens, sc0: d0.settings.screens || {},
        own: d.outputs.filter(o => !o.builtin).map(o => JSON.stringify(o)), own0: (d0.outputs || []).filter(o => !o.builtin).map(o => JSON.stringify({...o, pv: 2, layoutId: ''}))};`);   // (1.37.2 marks each output pv: 2, the one-time Choir Monitor correction; 1.38 adds layoutId '' = no screen layout, drawn as before; nothing else changes)
    eq(r.problems, [], f + ': problems after migrating'); eq(r.arrays, [], f + ': lists that should exist'); eq(r.dbv, 1, f + ': format version');
    ok(r.same, f + ': migrating twice changes it');
    eq(r.songs.map(s => s.slice(0, 3)), r.songs0, f + ': songs kept'); ok(r.songs.every(s => s[3]), f + ': songs have arrangements');
    eq(r.svc, r.svc0, f + ': schedules kept'); ok(r.cur, f + ': the current schedule exists');
    eq(r.church, r.church0, f + ': settings kept'); eq(r.screens, ['alt', 'foldback', 'foldback2', 'output'], f + ': every screen has settings');
    if (r.aspect0) eq(r.aspect, r.aspect0, f + ': screen settings kept'); ok(r.themes0, f + ': own themes kept'); eq(r.cams, r.cams0, f + ': cameras kept');
    if (f === 'v1.0.json') eq(r.use, { s1: ['2025-03-02', '2025-03-09'], s2: ['2025-03-02'] }, 'song use worked out from the CCLI log');
    if (f === 'v1.34.json') eq(r.future, { kept: true }, 'fields from a newer version are kept');
    // Known, left as it is: a library without the Lower Third theme gets streamThemeId 'lower' from migrate but not the
    // theme (migrate adds only built-in themes with a background), so the stream overlay falls back to the default theme.
    // Adding it would change those churches' livestream look; the library check reports it instead.
    eq(r.integ.list.filter(x => !(!r.lower0 && /setting streamThemeId/.test(x))), [], f + ': everything it points at is there');
    eq(r.scenes, r.scenes0, f + ': scenes kept');
    if (f === 'v1.27.json') { eq(r.scrTheme, 'scripture', 'v1.27: the scripture theme setting kept'); eq(r.types, ['countdown', 'header', 'playlist', 'scripture', 'song', 'text', 'youtube'], 'v1.27: every kind of item kept'); }
    if (f === 'v1.32.json') { eq(r.net, ['rtsp://192.168.1.50:554/stream1'], 'v1.32: the network camera kept'); eq(r.priv, 'Back soon', 'v1.32: privacy settings kept'); }
    // 1.37: every library gets the four screens as built-in outputs; the screens' own settings are not touched
    eq(r.outs.slice(0, 4).map(o => [o[0], o[2]]), [['main', true], ['alt', true], ['fb1', true], ['fb2', true]], f + ': the four built-in outputs');
    for (const [k, v] of Object.entries(r.sc0)) for (const [kk, vv] of Object.entries(v || {})) eq(r.sc[k][kk], vv, `${f}: screens.${k}.${kk} kept`);
    if (!r.outs0.length) eq(r.outs.length, 4, f + ': no outputs made up');
    else { eq(r.outs, r.outs0, f + ': outputs and their names kept'); eq(r.own, r.own0, f + ': the church\'s own outputs kept exactly'); }
  }
});

test('a stored library that cannot be read is kept aside, not lost', async () => {
  await page.run(`saveFlush(); localStorage.setItem('sanctuary-db-good', localStorage.getItem('sanctuary-db')); localStorage.setItem('sanctuary-db', '{"songs": [1, 2'); window.save = () => {}; host.flushStorage(); ${W(600)} return 1;`);
  try {
    await reloadMain();
    const r = await page.run(`let m = ''; for (let i = 0; i < 40 && !/could not be read/.test(m); i++) { ${W(200)} m = [...document.querySelectorAll('#modal, .modal')].map(x => x.textContent).join(' '); }
      const k = Object.keys(localStorage).filter(k => k.startsWith('sanctuary-db-damaged-'));
      return {damaged: DB_DAMAGED, kept: k.map(x => localStorage.getItem(x)), modal: m};`);
    ok(r.damaged && r.kept.includes('{"songs": [1, 2'), 'the unreadable library is kept: ' + JSON.stringify(r).slice(0, 300));
    ok(/could not be read/.test(r.modal) && /Restore from a backup/.test(r.modal), 'and the operator is told: ' + r.modal.slice(0, 200));
  } finally {   // put the real library back
    await page.run(`for (const k of Object.keys(localStorage)) if (k.startsWith('sanctuary-db-damaged-')) localStorage.removeItem(k);
      localStorage.setItem('sanctuary-db', localStorage.getItem('sanctuary-db-good')); localStorage.removeItem('sanctuary-db-good'); window.save = () => {}; host.flushStorage(); ${W(600)} return 1;`);
    await reloadMain();
  }
  eq(await page.run(`document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return [DB_DAMAGED, db.settings.churchName];`), ['', 'Test Chapel 42'], 'the real library is back');
});

test('run sheet, settings and help open without errors', async () => {
  const r = await page.run(`const html = runSheetHTML(false); openSettings(); ${W(400)} const st = !!document.querySelector('#stUpd');
    document.querySelector('#modal [data-x]').click(); openHelp('check'); ${W(300)} const help = document.querySelector('#modal').innerText;
    document.querySelector('#modal [data-x]')?.click(); return {html: html.length, st, help: /Before the service/.test(help)};`);
  ok(r.html > 500, 'run sheet empty'); ok(r.st, 'settings missing the updates section'); ok(r.help, 'help topic missing');
});

test('a new schedule from a template gets a date and fresh copies of the items', async () => {
  const r = await page.run(`
    const src = svc(), t = {id: uid(), name: 'Test template', items: copyItems(src.items)}; db.svcTemplates.push(t); save();
    const before = db.services.length; openNewSchedule(); ${W(200)}
    const m = document.querySelector('#modal'); m.querySelector('[name=nsSrc][value="t:' + t.id + '"]').checked = true;
    m.querySelector('#nsN').value = 'Template test service'; m.querySelector('#nsD').value = '2031-04-13'; m.querySelector('[data-s]').click(); ${W(300)}
    const s = svc(), ids = new Set(src.items.map(i => i.id));
    const res = {added: db.services.length - before, name: s.name, date: s.date, n: s.items.length, want: t.items.length, fresh: s.items.every(i => !ids.has(i.id)),
      grouped: svcGroups().upcoming.some(x => x.id === s.id)};
    openCalendar(); ${W(200)} res.cal = document.querySelector('#modal').innerText.includes('Template test service');
    document.querySelector('#modal [data-x]').click();
    db.services = db.services.filter(x => x.id !== s.id); db.svcTemplates = db.svcTemplates.filter(x => x.id !== t.id); db.currentServiceId = src.id; save(); renderAll();
    return res;`);
  eq([r.added, r.name, r.date, r.n], [1, 'Template test service', '2031-04-13', r.want], 'new schedule (added, name, date, items)');
  ok(r.fresh, 'copied items kept the old ids'); ok(r.grouped, 'not listed under Upcoming'); ok(r.cal, 'not shown in the calendar');
});

test('quick search finds songs, hymn numbers, lyrics and verses, and adds with Ctrl+Enter', async () => {
  const r = await page.run(`
    const s = db.songs.find(x => x.number) || db.songs[0], line = stripChords(s.text).split('\\n').find(l => l.trim().split(' ').length > 3).trim();
    const top = q => quickSearch(q)[0] || {};
    const res = {title: top(s.title.slice(0, 5)).t, num: s.number ? top(s.number).t : s.title, lyric: top(line.split(' ').slice(1, 4).join(' ')).t, verse: top('jn 3:16').t, want: s.title};
    handleKey(new KeyboardEvent('keydown', {key: 'k', ctrlKey: true})); ${W(200)}
    const inp = document.querySelector('#qsIn'); res.open = document.querySelector('#qs').classList.contains('open');
    inp.value = s.title; inp.dispatchEvent(new Event('input')); ${W(100)}
    const n = svc().items.length; inp.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', ctrlKey: true})); ${W(1200)}
    res.added = svc().items.length - n; res.closed = !document.querySelector('#qs').classList.contains('open');
    undoRedo(-1); ${W(300)} return res;`);
  eq([r.title, r.num, r.lyric], [r.want, r.want, r.want], 'top result for title, number and lyric');
  eq(r.verse, 'John 3:16', 'Bible reference'); ok(r.open && r.closed, 'Ctrl+K box did not open and close'); eq(r.added, 1, 'items added with Ctrl+Enter');
});

test('song use is remembered and shown, even after the CCLI log is cleared', async () => {
  const r = await page.run(`
    const it = svc().items.find(i => i.type === 'song'), s = db.songs.find(x => x.id === it.songId); delete db.songUse[s.id];
    goLive(it.id, 0); ${W(500)} db.ccliLog = []; save(); ui.tab = 'songs'; ui.songQ = ''; renderLeft(); ${W(100)}
    const row = document.querySelector('[data-song="' + s.id + '"]'); return {u: songUse(s.id), today: isoDay(new Date()), cell: row ? row.children[4].innerText : ''};`);
  eq([r.u.count, r.u.last], [1, r.today], 'use count and last date'); eq(r.cell.trim(), 'today', 'Last used column');
});

test('media tags filter the library, and a missing file can be replaced', async () => {
  const r = await page.run(`
    const img = db.media.find(m => m.type === 'image'); img.tags = ['Easter']; save();
    ui.tab = 'media'; ui.mediaF = 'all'; ui.mediaQ = ''; ui.mediaTag = 'Easter'; renderLeft(); ${W(300)}
    const shown = document.querySelectorAll('.media .m').length;
    const item = {id: uid(), type: 'media', mediaId: img.id}; svc().items.push(item); const keep = await idb.get(img.id); await idb.del(img.id); delete opMediaCache[img.id];
    const pf = await preflight(false), fix = pf.items.find(x => x.fix);
    const c = document.createElement('canvas'); c.width = 64; c.height = 36; const png = await new Promise(res => c.toBlob(res, 'image/png'));
    const click = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function(){ if (this.type !== 'file') return click.call(this); const dt = new DataTransfer(); dt.items.add(new File([png], 'replacement.png', {type: 'image/png'})); this.files = dt.files; this.dispatchEvent(new Event('change')); };
    const done = await replaceMediaFile('media', img.id); HTMLInputElement.prototype.click = click;
    const after = await preflight(false), size = (await idb.get(img.id))?.size;
    await idb.put(img.id, keep); delete opMediaCache[img.id]; delete img.tags; svc().items = svc().items.filter(i => i.id !== item.id); ui.mediaTag = ''; save(); renderLeft();
    return {shown, fix: fix && fix.fix.id === img.id, done, size: size === png.size, bad: after.bad};`);
  eq(r.shown, 1, 'pictures shown for the tag'); ok(r.fix, 'pre-service check did not offer Replace file…');
  ok(r.done && r.size, 'the new file was not stored'); eq(r.bad, 0, 'problems after replacing');
});

test('Stream Deck / Companion control links need the PIN and drive the slides', async () => {
  eq((await api('next', '0000')).status, 401, 'wrong PIN');
  eq((await api('nothing')).status, 404, 'unknown command');
  eq((await fetch(`http://127.0.0.1:${WEB}/`)).status, 404, 'phone remote page while the phone remote is off');
  const n = await page.run(`return svc().items.filter(i => i.type !== 'header').findIndex(i => i.type === 'song') + 1;`);   // the first song, by its place in the schedule
  const r1 = await api(`item?n=${n}`); await sleep(500);
  const a = await page.run(`return {title: itemTitle(findItem(live.itemId)), i: live.index, want: itemTitle(svc().items.filter(i => i.type !== 'header')[${n - 1}])};`);
  eq(r1.status, 200, 'item?n='); eq([a.title, a.i], [a.want, 0], 'live after item?n=');
  await api('next'); await sleep(400); eq(await page.run(`return live.index;`), 1, 'live slide after next');
  await api('msg?text=Car%20lights%20on&secs=20'); await sleep(300); eq(await page.run(`return live.message;`), 'Car lights on', 'alert');
  await api('hideMsg'); await api('black'); await sleep(300); eq(await page.run(`return [live.message, live.black];`), ['', true], 'after hideMsg and black');
  await api('black'); const st = await api('state'); ok(st.body && st.body.slide && st.body.slide.text, 'state has the live slide');
});

// a raw request (fetch won't send some headers, such as Origin)
const raw = (method, p, headers = {}, body) => new Promise((res, rej) => {
  const r = http.request({ host: '127.0.0.1', port: WEB, method, path: p, headers }, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => res({ status: x.statusCode, headers: x.headers, body: d })); });
  r.on('error', rej); if (body != null) r.write(body); r.end();
});
test('remote server: separate keys, checked methods, commands and bodies, no cross-site use', async () => {
  const info = await page.run(`return await host.remoteInfo();`), K = info.apiKey, J = { 'Content-Type': 'application/json' };
  ok(/^[\w-]{24}$/.test(K) && /^[\w-]{24}$/.test(info.obsKey) && K !== info.obsKey, 'keys');
  ok(info.legacyPin && info.perms.privacy && info.perms.record, 'an upgrade keeps the old PIN addresses and permissions');
  eq((await raw('GET', `/api/next?key=${K}`)).status, 200, 'control link with its key');
  eq((await raw('GET', `/api/prev?key=${info.obsKey}`)).status, 401, 'the OBS key on a control link');
  eq((await raw('GET', `/obs?key=${K}`)).status, 401, 'the control-link key on the OBS page');
  eq((await raw('GET', `/obs?key=${info.obsKey}`)).status, 200, 'the OBS page with its key');
  const h = (await raw('GET', `/api/state?key=${K}`)).headers;
  eq([h['access-control-allow-origin'], h['x-content-type-options'], h['cache-control']], [undefined, 'nosniff', 'no-store'], 'headers');
  eq((await raw('OPTIONS', `/api/next?key=${K}`)).status, 405, 'OPTIONS (no CORS)');
  eq((await raw('DELETE', `/api/next?key=${K}`)).status, 405, 'DELETE');
  eq((await raw('POST', `/api/state?key=${K}`)).status, 405, 'POST to state');
  eq((await raw('GET', `/api/item?n=abc&key=${K}`)).status, 400, 'a bad parameter');
  eq((await raw('GET', `/api/%E0%A4%A?key=${K}`)).status, 400, 'a badly encoded address');
  eq((await raw('POST', `/api/msg?key=${K}`, J, JSON.stringify({ text: 'Sent as JSON', secs: 5 }))).status, 200, 'POST with JSON');
  await sleep(300); eq(await page.run(`return live.message;`), 'Sent as JSON', 'alert from JSON'); await api('hideMsg');
  eq((await raw('POST', `/api/next?key=${K}`, { ...J, Origin: 'https://evil.example' }, '{}')).status, 403, 'POST from another web site');
  eq((await raw('POST', `/api/msg?key=${K}`, { 'Content-Type': 'text/plain' }, 'hi')).status, 415, 'not JSON');
  eq((await raw('POST', `/api/msg?key=${K}`, J, '[1,2]')).status, 400, 'JSON that is not an object');
  eq((await raw('POST', `/api/msg?key=${K}`, J, JSON.stringify({ text: 'x'.repeat(6000) }))).status, 413, 'too large');
  // permissions for privacy, recording and cameras
  await page.run(`return await host.remoteSet({perms: {privacy: false, record: false, production: false}});`);
  for (const c of ['privacy', 'recStart', 'camCut?cam=1']) eq((await raw('GET', `/api/${c}&key=${K}`.replace(/^(\/api\/\w+)&/, '$1?'))).status, 403, c + ' without permission');
  eq(await page.run(`return !!live.privacy;`), false, 'privacy unchanged');
  await page.run(`return await host.remoteSet({perms: {privacy: true, record: true, production: true}});`);
  // old PIN addresses can be turned off
  await page.run(`return await host.remoteSet({legacyPin: false});`);
  eq((await raw('GET', `/api/next?pin=${PIN}`)).status, 401, 'PIN on a control link once old addresses are off');
  eq((await raw('GET', `/obs?pin=${PIN}`)).status, 401, 'PIN on the OBS page once old addresses are off');
  await page.run(`return await host.remoteSet({legacyPin: true});`);
  // the phone remote: its own PIN, and only the commands its page offers
  await page.run(`return await host.remoteEnable(true);`);
  const P = { ...J, 'x-pin': PIN };
  eq((await raw('POST', '/cmd', P, JSON.stringify({ cmd: 'privacy' }))).status, 403, 'phone asking for privacy');
  eq((await raw('POST', '/cmd', P, JSON.stringify({ cmd: 'goto', itemId: '../../x' }))).status, 400, 'phone with a bad item');
  eq((await raw('POST', '/cmd', P, JSON.stringify({ cmd: 'nothing' }))).status, 404, 'phone with an unknown command');
  eq((await raw('POST', '/cmd', { ...J, 'x-key': K }, JSON.stringify({ cmd: 'next' }))).status, 401, 'the control-link key on the phone remote');
  eq((await raw('GET', '/cmd', P)).status, 405, 'GET /cmd');
  eq((await raw('POST', '/cmd', { ...P, Origin: `http://127.0.0.1:${WEB}` }, JSON.stringify({ cmd: 'next' }))).status, 204, 'the phone page itself');
  eq((await raw('GET', '/state', P)).status, 200, 'phone state');
  await page.run(`return await host.remoteEnable(false);`);
  // this computer only
  const loc = await page.run(`const i = await host.remoteSet({bind: 'local'}); await new Promise(r => setTimeout(r, 400)); return i;`);
  eq([loc.bind, loc.urls.length], ['local', 0], 'this computer only: no network addresses offered');
  eq((await raw('GET', `/api/state?key=${K}`)).status, 200, 'still answers on this computer');
  await page.run(`await host.remoteSet({bind: 'all'}); await new Promise(r => setTimeout(r, 400)); return 1;`);
});

test('remote server 1.35.1: POST preferred, keys in headers, host names and other sites refused, old addresses retired with the assistant', async () => {
  const info = await page.run(`return await host.remoteInfo();`), K = info.apiKey, J = { 'Content-Type': 'application/json' };
  ok(info.apiGet && info.legacyPin, 'an upgrade keeps GET and old PIN addresses');
  ok(info.shortPin, 'the 4-digit PIN is noticed');
  // the credentials are stored encrypted, not as text
  const file = fs.readFileSync(path.join(PROFILE, 'remote.json'), 'utf8');
  ok(info.encrypted && !file.includes(K) && !file.includes(info.obsKey) && !file.includes(`"${PIN}"`) && /"sec":"/.test(file), 'PIN and keys are not in remote.json as text');
  // the warning and the Sunday check
  eq(await page.run(`openRemote(); ${W(500)} const w = document.querySelector('#modal .rmwarn'); return [!!w, /Old PIN addresses are on/.test(w?.textContent), /only 4 digits/.test(w?.textContent)];`), [true, true, true], 'Phone remote warns');
  // POST with the key in a header; GET can be switched off
  eq((await raw('POST', `/api/next`, { authorization: `Bearer ${K}` })).status, 200, 'POST with Authorization: Bearer, no body');
  eq((await raw('POST', `/api/next`, { 'x-key': K, ...J }, '{}')).status, 200, 'POST with x-key and an empty JSON object');
  await page.run(`return await host.remoteSet({apiGet: false});`);
  const g = await raw('GET', `/api/next?key=${K}`); eq([g.status, g.headers.allow], [405, 'POST'], 'GET refused once switched off');
  eq((await raw('GET', `/api/state?key=${K}`)).status, 200, 'state is still GET');
  eq((await raw('POST', `/api/next?key=${K}`)).status, 200, 'POST to a key address');
  await page.run(`return await host.remoteSet({apiGet: true});`);
  // other web sites: by Origin, by Sec-Fetch-Site (an <img> on a web page), and by host name (DNS rebinding)
  eq((await raw('GET', `/api/next?key=${K}`, { 'Sec-Fetch-Site': 'cross-site' })).status, 403, 'GET from a link or picture on another site');
  eq((await raw('GET', `/api/state?key=${K}`, { Origin: 'https://evil.example' })).status, 403, 'reading state from another site');
  eq((await raw('GET', `/api/state?key=${K}`, { Host: `evil.example:${WEB}` })).status, 403, 'a web site name as the host');
  eq((await raw('GET', `/api/state?key=${K}`, { Host: `church-pc:${WEB}` })).status, 200, 'a computer name as the host');
  // body checks: bytes not characters, broken UTF-8, cut off half way
  eq((await raw('POST', `/api/msg?key=${K}`, J, JSON.stringify({ text: 'é'.repeat(2100) }))).status, 413, 'counted in bytes');
  eq((await raw('POST', `/api/msg?key=${K}`, J, Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d]))).status, 400, 'not UTF-8');
  await new Promise(r => { const c = net.connect(WEB, '127.0.0.1', () => { c.write(`POST /api/msg?key=${K} HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 400\r\n\r\n{"text":"cut`); setTimeout(() => { c.destroy(); r(); }, 300); }); c.on('error', r); });
  await sleep(300); ok(await page.run(`return live.message !== 'cut';`), 'a cut-off body runs nothing');
  eq((await raw('GET', `/api/state?key=${K}`)).status, 200, 'and the server carries on');
  // the migration assistant: OBS still on the old address is shown; finishing turns old addresses off with a new PIN
  await page.run(`return await host.remoteEnable(true, 'obs');`);
  eq((await raw('GET', `/obs?pin=${PIN}`)).status, 200, 'old OBS address still works before the assistant');
  const mg = await page.run(`openRemoteMigrate(); ${W(600)} return document.querySelector('#modal .mb').textContent + ' ' + document.querySelector('#mgObs').value;`);
  ok(/OBS at .* still used the old address/.test(mg) && mg.includes(info.obsKey), 'the assistant shows OBS still on the old address and the new one');
  const done = await page.run(`const c = window.confirm; let asked = ''; window.confirm = t => (asked = t, true); document.querySelector('#mgDone').click(); ${W(700)} window.confirm = c; const i = await host.remoteInfo(); return [asked, i.legacyPin, i.shortPin, i.pin.length];`);
  ok(/OBS at .* used the old address/.test(done[0]), 'finishing warns that OBS still uses the old address');
  eq(done.slice(1), [false, false, 6], 'old addresses off, new 6-digit PIN');
  eq((await raw('GET', `/obs?pin=${PIN}`)).status, 401, 'the old OBS address stops');
  eq((await raw('GET', `/obs?key=${info.obsKey}`)).status, 200, 'the new one works');
  ok(/old PIN addresses turned off, new PIN/.test(fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n')), 'logged');
  // put the test profile back as it was (other tests use the PIN and the old addresses)
  await inMain(`(() => { const s = process.mainModule.require('./desktop/settings'); Object.assign(s.cfg(), {pin: ${JSON.stringify(PIN)}, legacyPin: true}); s.saveCfg(); return 1; })()`);
  await page.run(`document.querySelector('#modal').classList.remove('open'); return 1;`);   // the OBS overlay stays on, as the test profile has it
});

// the refusals the IPC test causes on purpose (the last test checks there were no others)
const TEST_REFUSALS = new Set(['fonts: not an allowed window', 'displays: not an allowed window', 'remote-info: not an allowed window',
  'screens-config: too large', 'netcam-config: too large', 'netcam-sub: argument 1 is not str', 'remote-newkey: argument 1 is not str',
  'backup-list: argument 1 is not str', 'remote-set: argument 1 is not obj']);
test('remote credentials when Windows cannot encrypt: warned in Phone remote, Sunday check and Diagnostics; strict security keeps phones out', async () => {
  const SS = `process.mainModule.require('electron').safeStorage`;
  const lan = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal);
  const reach = host => new Promise(res => { const s = net.connect(WEB, host); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); setTimeout(() => { s.destroy(); res(false); }, 1500); });
  const before = await page.run(`return await host.remoteInfo();`);
  eq([before.encrypted, before.strictSecure, before.limitedToLocal], [true, false, false], 'normally: encrypted, strict security off');
  await inMain(`(() => { const s = ${SS}; globalThis.__keepEnc = s.isEncryptionAvailable; s.isEncryptionAvailable = () => false; return 1; })()`);
  try {
    const i = await page.run(`return await host.remoteInfo();`);
    eq([i.encrypted, i.limitedToLocal], [false, false], 'encryption unavailable; strict security off, so nothing is limited (as before)');
    const ui = await page.run(`openRemote(); ${W(500)} const w = document.querySelector('#modal .rmwarn')?.textContent || ''; const st = !!document.querySelector('#rmStrict');
      document.querySelector('#modal .rmEnc')?.click(); ${W(300)} const help = document.querySelector('#modal.open')?.textContent || ''; document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return {w, st, help};`);
    ok(/can't encrypt the PIN and keys/.test(ui.w) && ui.st && /Usually fixed by/.test(ui.help), 'Phone remote warns, offers strict security and explains the fix: ' + ui.w.slice(0, 160));
    const sun = await page.run(`openSundayCheck(); for (let i = 0; i < 60 && /Checking|Waiting/.test(document.querySelector('#sunL')?.innerText || 'Checking'); i++) ${W(250)}
      const t = document.querySelector('#sunL').innerText; sunTestSlide(false); document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return t;`, 30000);
    ok(/can't encrypt the PIN and keys/.test(sun), 'the Sunday check says so');
    const diagText = await page.run(`const S = await diagSnapshot(); return JSON.stringify(S.find(s => s.title === 'Remote and security'));`);
    ok(/not encrypted/.test(diagText), 'Diagnostics says so: ' + diagText.slice(0, 200));
    const info = await page.run(`return await host.remoteInfo();`);
    ok(![info.pin, info.apiKey, info.obsKey].some(k => diagText.includes(k)), 'no PIN or key in Diagnostics');
    // strict security on: the server moves to this computer only; phones on the network can't reach it
    const s = await page.run(`return await host.remoteSet({strictSecure: true});`); await sleep(600);
    eq([s.strictSecure, s.limitedToLocal, s.urls.length], [true, true, 0], 'strict: limited to this computer, no phone addresses shown');
    eq((await raw('GET', `/obs?key=${info.obsKey}`)).status, 200, 'OBS on this computer still works');
    if (lan) eq(await reach(lan.address), false, `not reachable from the network (${lan.address})`); else console.log('    (no network card: the network check was skipped)');
    ok(fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n').includes('only this computer is served'), 'logged');
  } finally {
    await inMain(`(() => { ${SS}.isEncryptionAvailable = globalThis.__keepEnc; return 1; })()`);
    await page.run(`await host.remoteSet({strictSecure: false}); return 1;`); await sleep(600);
  }
  // encryption back: the next save encrypts them again (the plain-text ones are gone from the file)
  const after = await page.run(`return await host.remoteInfo();`), file = fs.readFileSync(path.join(PROFILE, 'remote.json'), 'utf8');
  ok(after.encrypted && !after.limitedToLocal && !file.includes(after.apiKey) && /"sec":"/.test(file), 'encrypted again once Windows can, and served to the network again');
  if (lan) eq(await reach(lan.address), true, 'reachable from the network again');
});

test('credential storage 1.35.3: encryption that fails, a settings file that cannot be written, a camera password that cannot be saved', async () => {
  const SS = `process.mainModule.require('electron').safeStorage`, FS = `process.mainModule.require('fs')`, file = path.join(PROFILE, 'remote.json');
  const lan = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal);
  const reach = host => new Promise(res => { const s = net.connect(WEB, host); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); setTimeout(() => { s.destroy(); res(false); }, 1500); });
  const logs = () => fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  await page.run(`await host.remoteSet({strictSecure: true}); return 1;`); await sleep(600);
  const s0 = await page.run(`return await host.remoteInfo();`);
  eq([s0.encrypted, s0.limitedToLocal, s0.storage.saved], [true, false, true], 'strict security on, encrypted: phones allowed');
  // Windows says it can encrypt, but encrypting fails: counted as not encrypted, so strict security limits the remote at once
  await inMain(`(() => { const s = ${SS}; globalThis.__keepEncS = s.encryptString; s.encryptString = () => { throw new Error('Error while encrypting the text provided'); }; return 1; })()`);
  try {
    const i = await page.run(`return await host.remoteNewKey('api');`); SECRETS_USED.push(i.apiKey); await sleep(800);
    eq([i.encrypted, i.storage.available, !!i.storage.encryptError, i.storage.saved, i.limitedToLocal], [false, true, true, true, true], 'encryption failed: reported as not encrypted (not just "available"), strict security applies');
    eq((await raw('GET', `/obs?key=${i.obsKey}`)).status, 200, 'OBS on this computer still works');
    if (lan) eq(await reach(lan.address), false, `the network is refused at once (${lan.address})`); else console.log('    (no network card: the network check was skipped)');
    const w = await page.run(`openRemote(); ${W(500)} const t = document.querySelector('#modal .rmwarn')?.textContent || ''; document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return t;`);
    ok(/encrypting the PIN and keys failed/.test(w), 'Phone remote says encryption failed: ' + w.slice(0, 160));
    ok(/could not be encrypted, so they are saved unencrypted/.test(logs()), 'logged');
  } finally { await inMain(`(() => { ${SS}.encryptString = globalThis.__keepEncS; return 1; })()`); }
  const back = await page.run(`return await host.remoteSet({});`); await sleep(800);
  ok(back.encrypted && !back.limitedToLocal && /"sec":"/.test(fs.readFileSync(file, 'utf8')) && !fs.readFileSync(file, 'utf8').includes(back.apiKey), 'encrypted again on the next save; phones allowed again');
  if (lan) eq(await reach(lan.address), true, 'reachable from the network again');
  // the settings file can't be written: a new PIN works now, and the operator is told it would revert after a restart
  const keep = fs.readFileSync(file);
  await inMain(`(() => { const fs = ${FS}; globalThis.__keepRen = fs.renameSync; fs.renameSync = (a, b) => { if (String(b).endsWith('remote.json')) { const e = new Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e; } return globalThis.__keepRen(a, b); }; return 1; })()`);
  let pin;
  try {
    pin = await page.run(`return await host.remoteNewPin();`); SECRETS_USED.push(pin);
    const i = await page.run(`return await host.remoteInfo();`);
    eq([i.pin, i.storage.saved, i.storage.saveError], [pin, false, 'no permission (or the file is in use)'], 'the new PIN is in use, and the failed save is reported');
    ok(keep.equals(fs.readFileSync(file)) && !fs.existsSync(file + '.tmp'), 'the file on disk is as it was, no temporary file left');
    eq((await raw('GET', `/api/state`, { 'x-pin': pin })).status !== 500, true, 'the server keeps working');
    const w = await page.run(`openRemote(); ${W(500)} const t = document.querySelector('#modal .rmwarn')?.textContent || ''; document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return t;`);
    ok(/remote settings could not be saved/.test(w) && /old one would work again/.test(w), 'Phone remote warns: ' + w.slice(0, 200));
    const d = await page.run(`const S = await diagSnapshot(); return JSON.stringify(S.find(s => s.title === 'Remote and security'));`);
    ok(/could not be saved/.test(d) && !d.includes(pin), 'Diagnostics says so, without the PIN');
  } finally { await inMain(`(() => { ${FS}.renameSync = globalThis.__keepRen; const s = process.mainModule.require('./desktop/settings'); s.cfg().pin = ${JSON.stringify(PIN)}; return 1; })()`); }
  // (the test PIN is put back above: later tests use it; the save just below writes it)
  const ok2 = await page.run(`return (await host.remoteSet({})).storage;`);
  ok(ok2.saved && /remote.json saved again/.test(logs()), 'saved again once it can be');
  ok(!logs().includes(pin), 'the PIN is not in the log');
  // a camera password that can't be encrypted is refused without an error, and the stored one is unchanged
  const sec = path.join(PROFILE, 'netcam-secrets.json'), had = fs.existsSync(sec) ? fs.readFileSync(sec) : null;
  await inMain(`(() => { const s = ${SS}; globalThis.__keepEncS = s.encryptString; s.encryptString = () => { throw new Error('Error while encrypting the text provided'); }; return 1; })()`);
  try {
    const PW = 'cam-secret-' + Math.random().toString(36).slice(2, 8); SECRETS_USED.push(PW);
    const r = await page.run(`try { return await host.netcamPass('cx', ${JSON.stringify(PW)}); } catch (e) { return 'threw: ' + e.message; }`);
    eq(r, false, 'refused (false), not an error');
    ok(had === null ? !fs.existsSync(sec) || !fs.readFileSync(sec, 'utf8').includes('cx') : had.equals(fs.readFileSync(sec)), 'the stored passwords are unchanged');
  } finally { await inMain(`(() => { ${SS}.encryptString = globalThis.__keepEncS; return 1; })()`); }
  await page.run(`await host.remoteSet({strictSecure: false}); return 1;`); await sleep(600);
});

test('IPC: only registered SanctuaryCue windows, by role, with size limits', async () => {
  const ch = await inMain(`process.mainModule.require('./desktop/ipc').channels.map(c => c[2])`);
  ok(ch.length > 50 && !ch.includes('any'), 'no channel is open to any sender');
  // a window the shell didn't register, with the bridge and a SanctuaryCue page, gets nothing
  const r = await inMain(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'); const path = process.mainModule.require('path');
    const w = new BrowserWindow({ show: false, webPreferences: { preload: path.join(process.cwd(), 'preload.js'), sandbox: true, contextIsolation: true } });
    await w.loadFile(path.join(process.cwd(), 'app', 'remote.html'));
    const out = await w.webContents.executeJavaScript('Promise.all([window.sanctuaryHost.fonts(), window.sanctuaryHost.displays(), window.sanctuaryHost.remoteInfo()])');
    w.destroy(); return out; })()`);
  eq(r, [null, null, null], 'an unregistered window is refused, even for fonts and displays');
  // the console and a screen are registered with their roles
  ok(Array.isArray(await page.run(`return await host.displays();`)), 'the console gets displays');
  await page.run(`openWin('output', 'sanctuary-output', 'width=640,height=360'); ${W(2500)} return 1;`);
  const out = await connect(u => u.includes('view=output'));
  ok(Array.isArray(await out.run(`return await host.displays();`)), 'the Output gets displays (role app)');
  eq(await out.run(`return await host.remoteInfo();`), null, 'but not the console-only remote settings');
  out.close();
  // too large: refused and logged, the app carries on
  await page.run(`host.screensConfig({big: 'x'.repeat(300000)}); host.netcamConfig(Array.from({length: 40000}, (_, i) => ({id: 'n' + i, url: 'rtsp://x'}))); ${W(400)} return 1;`);
  const logs = fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  ok(/ipc fonts: refused \(not an allowed window\)/.test(logs) && /ipc screens-config: refused \(too large\)/.test(logs) && /ipc netcam-config: refused \(too large\)/.test(logs), 'refusals are logged');
  ok(!/x{1000}/.test(logs), 'the oversized message was not written');
  // arguments of the wrong kind: refused by the channel's schema before the handler sees them
  const wrong = await page.run(`host.netcamSub(5, true); return [await host.remoteNewKey(123), await host.backupList({}), await host.remoteSet(['bind', 'all'])];`);
  eq(wrong, [null, null, null], 'wrongly typed calls get nothing back');
  await sleep(300);
  const logs2 = fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  for (const r of ['netcam-sub: argument 1 is not str', 'remote-newkey: argument 1 is not str', 'backup-list: argument 1 is not str', 'remote-set: argument 1 is not obj'])
    ok(logs2.includes(`ipc ${r.replace(": ", ": refused (")}) from main`), "logged: " + r);
});

test('the OBS Browser Source gets the live words, and refuses a wrong PIN', async () => {
  eq((await fetch(`http://127.0.0.1:${WEB}/obs?pin=0000`)).status, 401, 'wrong PIN');
  const page0 = await fetch(`http://127.0.0.1:${WEB}/obs?pin=${PIN}`); eq(page0.status, 200, 'overlay page');
  const html0 = await page0.text();   // one self-contained page: the split stylesheet and scripts are put inside it
  ok(!/<script src=|<link rel="stylesheet"/.test(html0) && html0.includes('function runOutput(') && html0.includes('.slide{'), 'overlay page is not self-contained');
  const ac = new AbortController(), res = await fetch(`http://127.0.0.1:${WEB}/obs/events?pin=${PIN}`, { signal: ac.signal });
  const rd = res.body.getReader(), dec = new TextDecoder(); let got = '';
  const want = await page.run(`const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 2); ${W(300)} return live.slides[2].text.split('\\n')[0];`);
  const end = Date.now() + 5000;
  while (!got.includes(JSON.stringify(want).slice(1, -1)) && Date.now() < end) { const { value, done } = await Promise.race([rd.read(), sleep(1000).then(() => ({}))]); if (done) break; if (value) got += dec.decode(value); }
  ac.abort();
  ok(got.includes(JSON.stringify(want).slice(1, -1)), `overlay did not receive "${want}"`);
  ok(!/"notes":/.test(got), 'sermon notes were sent to the overlay');
});

test('slide actions run when their slide goes live', async () => {
  const r = await page.run(`
    const items = svc().items.filter(i => i.type !== 'header'), it = items.find(i => i.type === 'song'), after = items[items.indexOf(it) + 1];
    it.actions = {1: [{a: 'msg', text: 'From a slide action', secs: 0}, {a: 'logo'}, {a: 'next', secs: 1}]}; save();
    goLive(it.id, 0); ${W(300)} const before = [live.message, live.logo];
    goLive(it.id, 1); ${W(300)} const during = [live.message, live.logo];
    ${W(1400)} const moved = live.itemId === after.id;
    delete it.actions; showMessage('', 0); live.logo = false; save(); clearAll();
    return {before, during, moved};`);
  eq(r.before, ['', false], 'before slide 2'); eq(r.during, ['From a slide action', true], 'when slide 2 went live'); ok(r.moved, 'did not go to the next item after 1 s');
});

test('OBS scenes switch for videos, everything else, clearing and slide actions', async () => {
  const obs = await startMockObs(OBS_PORT);
  try {
    const r = await page.run(`
      localStorage.setItem('sanctuary-obs-pw', 'test-password');
      db.settings.obs = {on: true, url: 'ws://127.0.0.1:${OBS_PORT}', rules: {video: 'Video', other: 'Main', clear: 'Pre-service'}}; save(); obsConnect();
      for (let i = 0; i < 40 && !OBSC.ok; i++) await new Promise(r => setTimeout(r, 100));
      const res = {ok: OBSC.ok, scenes: OBSC.scenes.join(',')};
      const song = svc().items.find(i => i.type === 'song'), vid = {id: uid(), type: 'media', mediaId: db.media.find(m => m.type === 'video').id}; svc().items.push(vid);
      goLive(song.id, 0); ${W(300)} goLive(vid.id, 0); ${W(300)} clearAll(); ${W(300)}
      song.actions = {1: [{a: 'obs', scene: 'Video'}]}; goLive(song.id, 1); ${W(300)}
      delete song.actions; svc().items = svc().items.filter(i => i.id !== vid.id); db.settings.obs = {on: false}; localStorage.removeItem('sanctuary-obs-pw'); save(); obsConnect(); clearAll();
      return res;`);
    ok(r.ok, 'did not connect to OBS'); eq(r.scenes, 'Pre-service,Main,Video', 'scene list');
    eq(obs.switched, ['Main', 'Video', 'Pre-service', 'Video'], 'scenes switched (song, video, clear, slide action)');
  } finally { obs.close(); }
});

test('the Alternate output can show its own item while the Output shows something else', async () => {
  await page.run(`const sc = db.settings.screens; sc.alt.enabled = true; sc.alt.display = 'window'; save(); syncScreens(); openScreen('alt'); ${W(2500)} return 1;`);
  const want = await page.run(`const song = svc().items.find(i => i.type === 'song'), txt = svc().items.find(i => i.type === 'text');
    goLive(song.id, 0); ${W(300)} altShow(txt.id, 0); ${W(800)}
    return {out: live.slides[0].text.split('\\n')[0], alt: slidesFor(txt)[0].text.split('\\n')[0], bar: document.querySelector('#altBar').innerText};`);
  const alt = await connect(u => u.includes('view=alt'));
  const t1 = await alt.run(`return document.body.innerText;`);
  ok(t1.includes(want.alt) && !t1.includes(want.out), `Alternate output shows "${t1.slice(0, 60)}", expected "${want.alt}"`);
  ok(/Alternate:/.test(want.bar), 'no Alternate bar under the Live preview');
  await api('altMirror'); await sleep(800);
  const t2 = await alt.run(`return document.body.innerText;`); alt.close();
  ok(t2.includes(want.out), 'after Copy the Output, the Alternate output does not show the Output again');
  await page.run(`closeScreen('alt'); db.settings.screens.alt.enabled = false; save(); return 1;`);
});

test('foldback: your own layout, and a second foldback with its own layout', async () => {
  await page.run(`const sc = db.settings.screens;
    Object.assign(sc.foldback, {enabled: true, display: 'window', layout: 'custom', boxes: structuredClone(FB_PRESETS.preacher.boxes)});
    Object.assign(sc.foldback2, {enabled: true, display: 'window', layout: 'current'}); save(); syncScreens();
    openScreen('foldback'); openScreen('foldback2'); ${W(2500)} const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 1); ${W(600)} return 1;`);
  const want = await page.run(`return live.slides[1].text.split('\\n')[0];`);
  const f1 = await connect(u => u.endsWith('view=stage')), f2 = await connect(u => u.includes('fb=2'));
  const a = await f1.run(`return {boxes: document.querySelectorAll('.cbox').length, custom: document.body.classList.contains('custom'), cur: document.querySelector('.cbox .cur')?.textContent || '', clock: document.querySelector('.cbox .clk')?.textContent || ''};`);
  const b = await f2.run(`return {title: document.title, custom: document.body.classList.contains('custom'), cur: document.querySelector('.cur').textContent};`);
  eq([a.boxes, a.custom], [6, true], 'Foldback boxes'); ok(a.cur.includes(want), 'Foldback current slide'); ok(/\d:\d\d/.test(a.clock), 'Foldback clock');
  ok(/Foldback 2/.test(b.title) && !b.custom && b.cur.includes(want), 'Foldback 2: ' + JSON.stringify(b));
  // moving a box in the designer changes the screen straight away
  await page.run(`openFoldbackDesigner('foldback'); ${W(200)} db.settings.screens.foldback.boxes = db.settings.screens.foldback.boxes.filter(x => x.k !== 'notes'); broadcast(); ${W(500)} document.querySelector('#modal [data-x]').click(); return 1;`);
  eq(await f1.run(`return document.querySelectorAll('.cbox').length;`), 5, 'Foldback boxes after removing the notes');
  f1.close(); f2.close();
  await page.run(`closeScreen('foldback'); closeScreen('foldback2'); const sc = db.settings.screens; sc.foldback.enabled = false; sc.foldback2.enabled = false; sc.foldback.layout = 'current-next'; save(); return 1;`);
});

// ---- the Display Manager (1.37) ----
const outWinsInfo = () => inMain(`(() => { const { BrowserWindow } = process.mainModule.require('electron'), ctx = process.mainModule.require('./desktop/context');
  const mainPid = ctx.mainWin.webContents.getOSProcessId();
  return BrowserWindow.getAllWindows().filter(w => /[?&]view=out&/.test(w.webContents.getURL())).map(w => ({ url: w.webContents.getURL().split('?')[1], pid: w.webContents.getOSProcessId(), mainPid,
    title: w.getTitle(), visible: w.isVisible(), content: w.getContentSize() })); })()`);
const logText = () => fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');

test('outputs 1.37: several outputs of the church\'s own at once, each in its own process, with its own content, theme, layers and size', async () => {
  const ids = await page.run(`const t = db.themes.find(x => x.id !== db.settings.defaultThemeId && x.id !== (svc().items.find(i => i.type === 'song') || {}).themeId);
    const over = outFromPreset('overflow', db.outputs); over.themeId = t.id; db.outputs.push(over);
    const nur = outFromPreset('nursery', db.outputs); db.outputs.push(nur);
    const lob = outFromPreset('lobby', db.outputs); lob.ownItem = svc().items.find(i => i.type === 'text').id; lob.size = {w: 1280, h: 1024}; db.outputs.push(lob);
    save(); syncScreens();
    for (const o of [over, nur, lob]) { const r = await host.displayAssign(o.id, 'window'); if (!r.ok) throw new Error('assign ' + o.name); }
    for (const o of [over, nur, lob]) await openOutputWin(o.id);
    ${W(3000)} const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); ${W(1000)}
    return {over: over.id, nur: nur.id, lob: lob.id, theme: t.id, song: live.slides[0].text.split('\\n')[0], lobby: slidesFor(svc().items.find(i => i.type === 'text'))[0].text.split('\\n')[0]};`);
  const wins = await outWinsInfo();
  eq(wins.length, 3, 'three output windows');
  ok(wins.every(w => w.pid && w.pid !== w.mainPid), 'each output runs in a process of its own, not the console\'s: ' + JSON.stringify(wins.map(w => [w.pid, w.mainPid])));
  ok(new Set(wins.map(w => w.pid)).size === 3, 'and not in each other\'s');
  const lobWin = wins.find(w => w.url.includes(ids.lob));
  // exactly that size inside, unless the monitor is smaller: Windows keeps a window within the work area (the CI
  // runner's screen is smaller than 1280 x 1024), and the output is then drawn at its shape in what it gets
  const work = await inMain(`(() => process.mainModule.require('electron').screen.getPrimaryDisplay().workAreaSize)()`);
  const [cw, ch] = lobWin.content, fits = 1280 <= work.width && 1024 + 60 <= work.height;
  ok(fits ? cw === 1280 && ch === 1024
    : cw <= 1280 && ch <= 1024 && cw <= work.width && ch <= work.height && (cw === 1280 || cw >= work.width - 60) && (ch === 1024 || ch >= work.height - 60),
  `a custom size gives a window that size inside (or as much of it as the work area ${work.width}x${work.height} allows): ${lobWin.content}`);
  const over = await connect(u => u.includes('id=' + ids.over)), nur = await connect(u => u.includes('id=' + ids.nur)), lob = await connect(u => u.includes('id=' + ids.lob));
  const o = await over.run(`return {t: document.title, txt: document.querySelector('.layer.txt').innerText, theme: JSON.stringify(document.querySelector('.stage').className)};`);
  ok(/Overflow Room/.test(o.t) && o.txt.toLowerCase().includes(ids.song.toLowerCase()), 'Overflow Room shows the live song: ' + JSON.stringify(o));
  const n = await nur.run(`return {txt: document.querySelector('.layer.txt').innerText.trim()};`);
  ok(!n.txt.toLowerCase().includes(ids.song.toLowerCase()), 'the nursery output has its words turned off: ' + n.txt.slice(0, 50));
  const l = await lob.run(`return {txt: document.querySelector('.layer.txt').innerText, w: document.querySelector('.stage').style.width};`);
  ok(l.txt.toLowerCase().includes(ids.lobby.toLowerCase()) && !l.txt.toLowerCase().includes(ids.song.toLowerCase()), 'Lobby Announcements shows its own item while the service goes on: ' + l.txt.slice(0, 60));
  eq(l.w, '1350px', 'drawn at the custom size\'s shape (1280:1024 = 1350 wide at 1080 high)');
  // an audience alert: on the overflow screen, not on the lobby loop (alerts off there)
  await page.run(`live.message = 'Car lights on: ABC 123'; broadcast(); ${W(700)} return 1;`);
  ok((await over.run(`return document.querySelector('.layer.msg').innerText;`)).includes('Car lights on'), 'alert on the overflow screen');
  ok(!(await lob.run(`return document.querySelector('.layer.msg').innerText;`)).includes('Car lights on'), 'no alert on the lobby loop');
  ok((await nur.run(`return document.querySelector('.layer.msg').innerText;`)).includes('Car lights on'), 'alert on the nursery screen');
  await page.run(`live.message = ''; broadcast(); return 1;`);
  // its own theme: the overflow screen draws with its theme's font, while the Output keeps the song's theme
  const fontOf = async p => p.run(`const t = document.querySelector('.layer.txt *:not(br)'); return t ? getComputedStyle(t).fontFamily : '';`);
  const first = f => (f || '').split(',')[0].replace(/['"]/g, '').trim();
  const fonts = await page.run(`return {mine: theme(${JSON.stringify(ids.theme)}).font, song: itemTheme(svc().items.find(i => i.type === 'song')).font};`);
  const fo = await fontOf(over);
  ok(fo.includes(first(fonts.mine)), `the overflow screen uses its own theme's font ${first(fonts.mine)}: ${fo}`);
  ok(first(fonts.mine) === first(fonts.song) || !fo.includes(first(fonts.song)), `not the song's own theme (${first(fonts.song)})`);
  over.close(); nur.close(); lob.close();
  // switched off in the library: its window closes
  await page.run(`db.outputs.find(o => o.id === ${JSON.stringify(ids.nur)}).enabled = false; save(); syncScreens(); ${W(1200)} return 1;`);
  eq((await outWinsInfo()).length, 2, 'the switched-off output closed');
  await page.run(`const was = screenOpen('output'); closeScreens(); ${W(1500)} if (was) { openScreen('output'); ${W(1500)} } return 1;`);
  eq((await outWinsInfo()).length, 0, 'Close screens closes the church\'s own outputs too');
  ok(/Overflow Room opened at .* \(its own process\)/.test(logText()), 'the log says each opened in its own process');
});

test('outputs 1.37: a frozen output is reloaded on its own, the console keeps working, and Privacy Lock is back before anything is drawn', async () => {
  const id = await page.run(`const o = outFromPreset('livestream', db.outputs); db.outputs.push(o); save(); syncScreens(); await host.displayAssign(o.id, 'window');
    await openOutputWin(o.id); ${W(2500)} const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); ${W(500)} return o.id;`);
  let s = await connect(u => u.includes('id=' + id));
  ok((await s.run(`return document.querySelector('.layer.txt').innerText;`)).length > 0, 'the livestream output shows the words');
  await page.run(`privacySet(true); ${W(800)} return 1;`);
  const priv = await s.run(`return document.querySelector('.layer.txt').innerText;`);
  ok(priv.length > 0 && (await page.run(`return live.slides[0].text;`)).split('\n')[0] !== priv.split('\n')[0], 'Privacy Lock covers the livestream output: ' + priv.slice(0, 40));
  // freeze its page, and let the main process see it as not responding
  s.run(`while (true) {}`).catch(() => {}); await sleep(300);
  await inMain(`(() => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('id=${id}')); w.emit('unresponsive'); return 1; })()`);
  const t0 = Date.now(), pings = [];
  for (let i = 0; i < 8; i++) { const a = Date.now(); await page.run(`return live.index;`); pings.push(Date.now() - a); await sleep(1500); }
  ok(Math.max(...pings) < 1000, 'the console answers while the output is frozen: ' + pings.join(', ') + ' ms');
  for (let i = 0; i < 40 && !/Livestream did not respond for 15 s: reloading it/.test(logText()); i++) await sleep(500);
  ok(/Livestream did not respond for 15 s: reloading it/.test(logText()), 'reloaded after 15 s');
  await sleep(4000); s.close();
  s = await connect(u => u.includes('id=' + id));
  const after = await s.run(`for (let i = 0; i < 40 && !document.querySelector('.layer.txt')?.innerText; i++) await new Promise(r => setTimeout(r, 100)); return document.querySelector('.layer.txt').innerText;`);
  eq(after.split('\n')[0], priv.split('\n')[0], 'after the reload it shows the privacy screen again, not the service');
  ok(Date.now() - t0 < 40000, 'all within 40 s');
  s.close();
  await page.run(`privacySet(false); for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(1000)} return 1;`);
});

test('displays 1.37: named displays survive renumbering; identical monitors are confirmed, never guessed; unplugged and back; groups', async () => {
  const SC = `process.mainModule.require('electron').screen`;
  // simulated displays: the real main display, and two identical projectors to its right (Electron display objects)
  const fake = (id, x) => `{id: ${id}, label: 'TEST PJ', bounds: {x: p.bounds.x + ${x}, y: p.bounds.y, width: 1280, height: 720}, workArea: {x: p.bounds.x + ${x}, y: p.bounds.y, width: 1280, height: 720}, size: {width: 1280, height: 720}, scaleFactor: 1, rotation: 0, internal: false}`;
  const setDisplays = list => inMain(`(() => { const s = ${SC}; globalThis.__realAll ||= s.getAllDisplays; const p = s.getPrimaryDisplay(); s.getAllDisplays = () => [p, ${list.join(', ')}]; return 1; })()`);
  const state = () => page.run(`return await host.displayState();`);
  const disp = (st, name) => st.displays.find(d => d.name === name);
  const out = (st, id) => st.outputs.find(o => o.id === id);
  try {
    const W0 = 'p.bounds.width';
    await setDisplays([fake(901, W0), fake(902, `${W0} + 1280`)]);
    const ids = await page.run(`const a = outFromPreset('pastor', db.outputs, structuredClone(FB_PRESETS.preacher.boxes)); a.onMissing = 'hide'; db.outputs.push(a);
      const b = outFromPreset('overflow', db.outputs); db.outputs.push(b); save(); syncScreens(); ${W(300)} return {pastor: a.id, over: b.id};`);
    let st = await state();
    const left = st.displays.find(d => d.label === 'TEST PJ' && d.id === '901'), right = st.displays.find(d => d.label === 'TEST PJ' && d.id === '902');
    ok(left && right && left.name !== right.name, 'two identical displays get names of their own: ' + st.displays.map(d => d.name).join(', '));
    eq(out(st, ids.pastor).state, 'window', 'a new pastor monitor is not put on a display until one is chosen');
    await page.run(`await host.displayRename(${JSON.stringify(left.key)}, 'Pastor screen'); await host.displayRename(${JSON.stringify(right.key)}, 'Overflow TV');
      await host.displayAssign(${JSON.stringify(ids.pastor)}, 'id:${left.key}'); await host.displayAssign(${JSON.stringify(ids.over)}, 'id:${right.key}'); return 1;`);
    st = await state();
    eq([out(st, ids.pastor).on, out(st, ids.over).on], [['Pastor screen'], ['Overflow TV']], 'each output on its named display');
    // Windows renumbers them and lists them the other way round: each output stays with its own display
    await setDisplays([fake(912, `${W0} + 1280`), fake(911, W0)]);
    st = await state();
    eq([disp(st, 'Pastor screen').id, disp(st, 'Overflow TV').id], ['911', '912'], 'names follow the displays after renumbering');
    // 1.37.1: the overflow (an audience output) follows its display by position; the pastor's notes wait until the
    // operator confirms which identical monitor is the pastor's: renumbered, SanctuaryCue is not sure
    eq([out(st, ids.pastor).state, out(st, ids.over).on], ['unconfirmed', ['Overflow TV']], 'the audience output follows; the private one waits');
    ok(st.warnings.some(w => /Pastor screen: identical displays were renumbered or moved/.test(w)), 'and the Display Manager says why: ' + st.warnings.join(' | '));
    await page.run(`await host.displayConfirm(${JSON.stringify(disp(st, 'Pastor screen').key)}, '911'); return 1;`);
    st = await state();
    eq([out(st, ids.pastor).on, out(st, ids.over).on], [['Pastor screen'], ['Overflow TV']], 'confirmed: the outputs follow their displays');
    // the pastor's screen unplugged: its output is not moved anywhere, and is hidden (it asked to be)
    await setDisplays([fake(912, `${W0} + 1280`)]);
    st = await state();
    eq(out(st, ids.pastor).state, 'missing', 'unplugged: missing'); eq(out(st, ids.over).on, ['Overflow TV'], 'the other output stays');
    ok(st.warnings.some(w => /Pastor Monitor: its display is not connected \(hidden until it comes back\)/.test(w)), 'the Display Manager says so: ' + st.warnings.join(' | '));
    await page.run(`await openOutputWin(${JSON.stringify(ids.pastor)}); ${W(2500)} return 1;`);
    const pw = (await outWinsInfo()).find(w => w.url.includes(ids.pastor));
    ok(pw && !pw.visible, 'opened while its display is missing: rendering, but hidden from every display');
    await page.run(`closeOutputWin(${JSON.stringify(ids.pastor)}); ${W(800)} return 1;`);
    // both come back somewhere else (rearranged in Windows): identical, so SanctuaryCue asks instead of guessing
    await setDisplays([fake(921, `${W0} + 2560`), fake(922, `${W0} + 3840`)]);
    st = await state();
    eq([out(st, ids.pastor).state, out(st, ids.over).state], ['ambiguous', 'ambiguous'], 'neither output is placed while it is not certain which display is which');
    ok(st.warnings.some(w => /Pastor screen: SanctuaryCue cannot tell which of 2 identical displays it is/.test(w)), 'and it asks: ' + st.warnings.join(' | '));
    // the operator identifies display 922 as the pastor's screen: then the other one can only be the overflow TV
    await page.run(`await host.displayConfirm(${JSON.stringify(disp(st, 'Pastor screen').key)}, '922'); return 1;`);
    st = await state();
    eq([out(st, ids.pastor).on, out(st, ids.over).on], [['Pastor screen'], ['Overflow TV']], 'confirmed: both placed');
    eq([disp(st, 'Pastor screen').id, disp(st, 'Overflow TV').id], ['922', '921'], 'on the displays the operator said');
    // a group: the overflow shown on both projectors
    const g = await page.run(`return await host.displayGroup({name: 'Both projectors', members: [${JSON.stringify(left.key)}, ${JSON.stringify(right.key)}]});`);
    ok(g.ok, 'group made');
    await page.run(`await host.displayAssign(${JSON.stringify(ids.over)}, 'group:' + ${JSON.stringify(g.id)}); return 1;`);
    st = await state();
    eq(out(st, ids.over).on.sort(), ['Overflow TV', 'Pastor screen'], 'one output on both displays of its group');
    eq(st.groups.map(x => x.name), ['Both projectors'], 'the group is listed');
    // checked input: unknown displays, groups and outputs are refused
    const bad = await page.run(`return [await host.displayAssign(${JSON.stringify(ids.over)}, 'id:nope'), await host.displayAssign('zz9', 'auto'), await host.displayAssign(${JSON.stringify(ids.over)}, 'javascript:alert(1)')].map(r => r.ok);`);
    eq(bad, [false, false, false], 'unknown displays, outputs and odd targets are refused');
    // only a display that is not connected can be forgotten
    eq(await page.run(`return (await host.displayForget(${JSON.stringify(left.key)})).ok;`), false, 'a connected display is not forgotten');
    // this computer's displays are in displays.json, not in the library
    const file = JSON.parse(fs.readFileSync(path.join(PROFILE, 'displays.json'), 'utf8'));
    ok(file.format === 'sanctuarycue-displays' && file.identities.some(i => i.name === 'Pastor screen') && file.assignments[ids.pastor], 'saved in displays.json');
    ok(!(await page.run(`return JSON.stringify(db);`)).includes('Pastor screen'), 'and never in the library (backups, exports)');
    await page.run(`await host.displayGroupDelete(${JSON.stringify(g.id)}); return 1;`);
  } finally {
    await inMain(`(() => { const s = ${SC}; if (globalThis.__realAll) s.getAllDisplays = globalThis.__realAll; return 1; })()`);
    await page.run(`for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
  }
});

/* ---- 1.37.1: private outputs fail closed; public outputs are never sent private content. Simulated displays (Electron's
   screen replaced inside this test app through the inspector), as in the 1.37.0 tests: this checks SanctuaryCue's own
   decisions, not what real monitors, drivers or Windows do (RELEASE_CHECKLIST.md, the hardware checklist). ---- */
const SCR = `process.mainModule.require('electron').screen`;
// Electron-like display objects at the right of the real main display; label TEST TWIN = identical monitors
// (1.37.2) simulated displays are GAP pixels apart: a real window put full screen on one takes the size of the real
// monitor, which is often larger, and the whole-window check must not see it reach the next simulated display
const GAP = 8000;
const fakeD = (id, x, label = 'TEST TWIN') => `{id: ${id}, label: '${label}', bounds: {x: p.bounds.x + p.bounds.width + ${x}, y: p.bounds.y, width: 1280, height: 720}, workArea: {x: p.bounds.x + p.bounds.width + ${x}, y: p.bounds.y, width: 1280, height: 720}, size: {width: 1280, height: 720}, scaleFactor: 1, rotation: 0, internal: false}`;
const fakeDisplays = list => inMain(`(() => { const s = ${SCR}; globalThis.__realAll ||= s.getAllDisplays; const p = s.getPrimaryDisplay(); s.getAllDisplays = () => [p, ${list.join(', ')}]; return 1; })()`);
const realDisplays = () => inMain(`(() => { const s = ${SCR}; if (globalThis.__realAll) s.getAllDisplays = globalThis.__realAll; return 1; })()`);
// in the main process: the window of an output (by id), and (to simulate Windows putting it full screen somewhere)
// its reported bounds and full-screen state replaced until `unfake`
// A value as a JavaScript literal inside code run in the main process: JSON, with the characters that could end a string
// or a script escaped (CodeQL js/bad-code-sanitization).
const CHARS = { '<': '\\u003C', '>': '\\u003E', '/': '\\u002F', '\u2028': '\\u2028', '\u2029': '\\u2029' };
const lit = v => JSON.stringify(v).replace(/[<>/\u2028\u2029]/g, c => CHARS[c]);
const winOf = id => `require('electron').BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('id=${id}') && !x.webContents.getURL().includes('copy=1'))`;
const pretendFullScreenOn = (id, x) => inMain(`(() => { const require = process.mainModule.require, w = ${winOf(id)}, p = require('electron').screen.getPrimaryDisplay();
  w.getBounds = () => ({x: p.bounds.x + p.bounds.width + ${x}, y: p.bounds.y, width: 1280, height: 720}); w.isFullScreen = () => true; return w.isVisible(); })()`);
const unfake = id => inMain(`(() => { const require = process.mainModule.require, w = ${winOf(id)}; delete w.getBounds; delete w.isFullScreen; return 1; })()`);
const winState = id => inMain(`(() => { const require = process.mainModule.require, w = ${winOf(id)}, p = require('electron').screen.getPrimaryDisplay().bounds; if (!w) return null;
  const b = w.getBounds(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  return {visible: w.isVisible(), full: w.isFullScreen(), onPrimary: cx >= p.x && cx < p.x + p.width && cy >= p.y && cy < p.y + p.height}; })()`);
const dmState = () => page.run(`return await host.displayState();`);
const outOf = (st, id) => st.outputs.find(o => o.id === id);

test('displays 1.37.1: a full-screen pastor monitor whose display is unplugged is hidden at once, then shown only as a window on the operator\'s monitor', async () => {
  try {
    await fakeDisplays([fakeD(951, 0), fakeD(952, GAP)]);
    const id = await page.run(`const a = outFromPreset('pastor', db.outputs, structuredClone(FB_PRESETS.preacher.boxes)); db.outputs.push(a); save(); syncScreens(); ${W(300)} return a.id;`);
    let st = await dmState();
    const twin = st.displays.find(d => d.id === '951');
    ok(twin && twin.status === 'connected', 'the simulated display is seen');
    await page.run(`await host.displayAssign(${JSON.stringify(id)}, 'id:${twin.key}'); await openOutputWin(${JSON.stringify(id)}); ${W(2500)} return 1;`);
    st = await dmState();
    eq(outOf(st, id).state, 'display', 'chosen by the operator: on its display');
    // Windows has it full screen on that display
    ok(await pretendFullScreenOn(id, 0), 'its window is showing');
    // the display is unplugged: in the same moment the event arrives (no waiting for the displays to settle) it is hidden
    const at = await inMain(`(() => { const s = ${SCR}, p = s.getPrimaryDisplay(), require = process.mainModule.require; s.getAllDisplays = () => [p, ${fakeD(952, GAP)}];
      s.emit('display-removed', {}, p); return ${winOf(id)}.isVisible(); })()`);
    eq(at, false, 'hidden immediately');
    ok(/Pastor Monitor hidden at once \(not on a display it is trusted on\)/.test(logText()), 'and the log says so');
    await unfake(id); await sleep(2500);
    const ws = await winState(id);
    eq([ws.visible, ws.full, ws.onPrimary], [true, false, true], 'then shown again only as a window on the operator\'s monitor');
    ok(/Pastor Monitor shown as a window on the operator's monitor \(its display is not connected\)/.test(logText()), 'placed as a window: ' + logText().split('\n').filter(l => /Pastor Monitor/.test(l)).slice(-2).join(' | '));
    // plugged in again: back on its display (the window logic is simulated; real full screen needs real monitors)
    await fakeDisplays([fakeD(951, 0), fakeD(952, GAP)]);
    await inMain(`(() => { const s = ${SCR}; s.emit('display-added', {}, s.getPrimaryDisplay()); return 1; })()`); await sleep(2500);
    eq(outOf(await dmState(), id).state, 'display', 'back on its display when it comes back');
  } finally {
    await realDisplays();
    await page.run(`for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
  }
});

test('displays 1.37.1: a private Auto output meets identical displays that are not confirmed; identical monitors swap places; a group changed and deleted during a service', async () => {
  try {
    // four identical displays: the built-in screens on Auto (the Output, and the Alternate output if it is on) take the first
    await fakeDisplays([961, 962, 963, 964].map((d, i) => fakeD(d, i * GAP, 'TEST QUAD')));
    const ids = await page.run(`const s = outFromPreset('livestream', db.outputs); db.outputs.push(s); const o = outFromPreset('overflow', db.outputs); db.outputs.push(o);
      const c = outFromPreset('choir', db.outputs); db.outputs.push(c); save(); syncScreens(); ${W(300)}
      await host.displayAssign(s.id, 'auto'); await host.displayAssign(o.id, 'auto'); return {stream: s.id, over: o.id, choir: c.id};`);
    let st = await dmState();
    const quad = st.displays.filter(d => d.label === 'TEST QUAD').sort((a, b) => a.id.localeCompare(b.id));
    eq(quad.map(d => [d.status, d.confirmed]), Array(4).fill(['connected', false]), 'four identical displays, seen but not confirmed');
    const [, , Q, R] = quad;   // 963 and 964: never taken by the built-in screens or the overflow here
    eq(outOf(st, ids.stream).state, 'unconfirmed', 'the livestream output on Auto is not put on either');
    eq(outOf(st, ids.over).state, 'display', 'the overflow (an audience output) on Auto is placed as before');
    ok(st.warnings.some(w => /Livestream is private to the platform or the livestream/.test(w)), 'the Display Manager says why');
    await page.run(`await openOutputWin(${lit(ids.stream)}); ${W(2500)} return 1;`);
    let ws = await winState(ids.stream);
    eq([ws.full, ws.onPrimary], [false, true], 'opened as a window on the operator\'s monitor, not full screen');
    // the operator confirms one. 1.37.2: knowing which display it is does not let the livestream onto it
    await page.run(`await host.displayConfirm(${JSON.stringify(R.key)}, '964'); return 1;`);
    st = await dmState();
    ok(['window', 'unconfirmed'].includes(outOf(st, ids.stream).state) && !outOf(st, ids.stream).on.length, 'confirmed but not set for the livestream: not placed (' + outOf(st, ids.stream).state + ')');
    // the operator sets it for the livestream: it goes there
    await page.run(`await host.displayUse(${JSON.stringify(R.key)}, 'stream'); return 1;`);
    st = await dmState();
    eq(outOf(st, ids.stream).on, [R.name], 'set for the livestream: placed');
    // Windows puts it full screen there; then two identical monitors exchange places (same ids, positions swapped)
    await pretendFullScreenOn(ids.stream, 3 * GAP);
    const vis = await inMain(`(() => { const s = ${SCR}, p = s.getPrimaryDisplay(), require = process.mainModule.require;
      s.getAllDisplays = () => [p, ${fakeD(961, 0, 'TEST QUAD')}, ${fakeD(962, GAP, 'TEST QUAD')}, ${fakeD(964, 2 * GAP, 'TEST QUAD')}, ${fakeD(963, 3 * GAP, 'TEST QUAD')}];
      s.emit('display-metrics-changed', {}, p, ['bounds']); return ${winOf(ids.stream)}.isVisible(); })()`);
    eq(vis, false, 'swapped: hidden at once');
    await unfake(ids.stream); await sleep(2500);
    st = await dmState();
    eq(outOf(st, ids.stream).state, 'unconfirmed', 'and it waits for the operator');
    ok([Q.key, R.key].every(k => !st.displays.find(d => d.key === k).sure), 'neither of the two that swapped is sure any more');
    ws = await winState(ids.stream);
    eq([ws.visible, ws.full, ws.onPrimary], [true, false, true], 'meanwhile a window on the operator\'s monitor');
    // confirm both again (Identify, "It is display …")
    await page.run(`await host.displayConfirm(${JSON.stringify(Q.key)}, '963'); await host.displayConfirm(${JSON.stringify(R.key)}, '964'); return 1;`);
    // a group of both for the choir monitor (a private output on two displays: one window and one copy); choosing the
    // group for it sets both displays for confidence monitors (1.37.2). The overflow gets a group of its own: a display
    // can't be both a public screen and a confidence monitor.
    const g = await page.run(`return await host.displayGroup({name: 'Choir loft', members: [${JSON.stringify(Q.key)}, ${JSON.stringify(R.key)}]});`);
    const g2 = await page.run(`return await host.displayGroup({name: 'Overflow room', members: [${JSON.stringify(quad[1].key)}]});`);
    await page.run(`await host.displayAssign(${JSON.stringify(ids.choir)}, 'group:' + ${JSON.stringify(g.id)}); await host.displayAssign(${JSON.stringify(ids.over)}, 'group:' + ${JSON.stringify(g2.id)});
      await openOutputWin(${JSON.stringify(ids.choir)}); ${W(3000)} return 1;`);
    eq((await dmState()).displays.filter(d => [Q.key, R.key].includes(d.key)).map(d => d.use), ['confidence', 'confidence'], 'both displays of the group are now for confidence monitors');
    const copies = async id => (await outWinsInfo()).filter(w => w.url.includes('id=' + id)).length;
    eq(await copies(ids.choir), 2, 'the choir monitor on both displays of its group: a window and a copy');
    eq(outOf(await dmState(), ids.choir).load.windows, 2, 'and the load counts both windows');
    // the group changed during the service: one display taken out; its copy closes
    await page.run(`await host.displayGroup({id: ${JSON.stringify(g.id)}, name: 'Choir loft', members: [${JSON.stringify(Q.key)}]}); ${W(2000)} return 1;`);
    eq(await copies(ids.choir), 1, 'one display left: the copy is closed');
    // the group deleted: the choir monitor goes to a window on the operator's monitor, the overflow back to Auto
    await page.run(`await host.displayGroupDelete(${JSON.stringify(g.id)}); await host.displayGroupDelete(${JSON.stringify(g2.id)}); ${W(2000)} return 1;`);
    st = await dmState();
    eq([outOf(st, ids.choir).target, outOf(st, ids.choir).state, outOf(st, ids.over).target], ['window', 'window', 'auto'], 'deleted: private → a window, audience → Auto');
    ws = await winState(ids.choir);
    eq([ws.full, ws.onPrimary], [false, true], 'the choir monitor is a window on the operator\'s monitor');
  } finally {
    await realDisplays();
    await page.run(`for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
  }
});

test('displays 1.37.2: a private Auto output losing its display is never moved to a confirmed public one; private windows dragged onto, or spanning, a public display are hidden; delayed shows respect "hide" and closing', async () => {
  const WIN = `process.mainModule.require('./desktop/windows')`, DM = `process.mainModule.require('./desktop/display-manager')`;
  const pretendAt = (id, b, full = false) => inMain(`(() => { const require = process.mainModule.require, w = ${winOf(id)}, p = require('electron').screen.getPrimaryDisplay();
    w.getBounds = () => (${b}); w.isFullScreen = () => ${full}; w.emit('move'); return w.isVisible(); })()`);
  try {
    await fakeDisplays([fakeD(971, 0, 'TEST AUTH A'), fakeD(972, GAP, 'TEST AUTH B')]);
    const ids = await page.run(`const s = outFromPreset('livestream', db.outputs); db.outputs.push(s); const o = outFromPreset('overflow', db.outputs); db.outputs.push(o);
      save(); syncScreens(); ${W(300)} return {stream: s.id, over: o.id};`);
    let st = await dmState();
    const A = st.displays.find(d => d.id === '971'), B = st.displays.find(d => d.id === '972');
    // B: the overflow room (chosen for an audience output: confirmed, and set for audience screens). A: set for the livestream.
    await page.run(`await host.displayAssign(${JSON.stringify(ids.over)}, 'id:${B.key}'); await host.displayConfirm(${JSON.stringify(A.key)}, '971');
      await host.displayUse(${JSON.stringify(A.key)}, 'stream'); await host.displayAssign(${lit(ids.stream)}, 'auto'); return 1;`);
    st = await dmState();
    eq([st.displays.find(d => d.key === B.key).use, st.displays.find(d => d.key === B.key).confirmed, st.displays.find(d => d.key === A.key).use], ['audience', true, 'stream'], 'B is a confirmed public display, A is for the livestream');
    eq(outOf(st, ids.stream).on, [A.name], 'the livestream on Auto takes the display set for it');
    await page.run(`await openOutputWin(${lit(ids.stream)}); ${W(2500)} return 1;`);
    ok(await pretendFullScreenOn(ids.stream, 0), 'showing full screen on A');
    // A unplugged while B (confirmed, public) stays: hidden at once, then a window on the operator's monitor, never on B
    const at = await inMain(`(() => { const s = ${SCR}, p = s.getPrimaryDisplay(), require = process.mainModule.require; s.getAllDisplays = () => [p, ${fakeD(972, GAP, 'TEST AUTH B')}];
      s.emit('display-removed', {}, p); return ${winOf(ids.stream)}.isVisible(); })()`);
    eq(at, false, 'hidden the moment A goes');
    await unfake(ids.stream); await sleep(2500);
    st = await dmState();
    eq([outOf(st, ids.stream).state, outOf(st, ids.stream).on], ['missing', []], 'its display is missing: not moved to B, the confirmed public display that is free');
    let ws = await winState(ids.stream);
    eq([ws.visible, ws.full, ws.onPrimary], [true, false, true], 'a window on the operator\'s monitor meanwhile');
    // dragged wholly onto the public display B: hidden at once, then put back on the operator's monitor
    eq(await pretendAt(ids.stream, `{x: p.bounds.x + p.bounds.width + ${GAP} + 100, y: p.bounds.y + 50, width: 960, height: 540}`), false, 'dragged onto a public display: hidden at once');
    ok(/Livestream moved where it may not be/.test(logText()), 'and the log says so');
    await unfake(ids.stream); await sleep(2000);
    ws = await winState(ids.stream);
    eq([ws.visible, ws.full, ws.onPrimary], [true, false, true], 'then back on the operator\'s monitor');
    // a public display right beside the operator's monitor; the window spans both (most of it on the operator's): hidden
    await fakeDisplays([fakeD(972, GAP, 'TEST AUTH B'), fakeD(973, 0, 'TEST AUTH C')]);
    eq(await pretendAt(ids.stream, `{x: p.bounds.x + p.bounds.width - 966, y: p.bounds.y + 50, width: 960 + 12, height: 540}`) === false ? 'hidden' : 'kept', 'kept', 'a few pixels of invisible border over the edge do not count');
    eq(await pretendAt(ids.stream, `{x: p.bounds.x + p.bounds.width - 800, y: p.bounds.y + 50, width: 960, height: 540}`), false, 'spanning the operator\'s monitor and a public display: hidden');
    await unfake(ids.stream); await sleep(2000);
    ws = await winState(ids.stream);
    eq([ws.visible, ws.onPrimary], [true, true], 'and back on the operator\'s monitor');
    // a delayed show is pending (placement in progress) when the operator chooses "hide while its display is missing": it
    // must not show the window afterwards
    const held = await inMain(`(async () => { const require = process.mainModule.require, w = ${winOf(ids.stream)}, win = ${WIN}, dm = ${DM};
      w.hide(); win.placeScreens('test: a placement with a show pending');
      dm.setOutputs(dm.outputs().map(o => o.id === ${lit(ids.stream)} ? {...o, onMissing: 'hide'} : o));
      let seen = false; for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 50)); if (w.isVisible()) seen = true; } return seen; })()`);
    eq(held, false, 'set to stay hidden during recovery: the pending show did not bring it back');
    // and a window closing while a show is pending is never shown again
    await inMain(`(() => { const dm = ${DM}; dm.setOutputs(dm.outputs().map(o => o.id === ${lit(ids.stream)} ? {...o, onMissing: 'window'} : o)); return 1; })()`);
    const closing = await inMain(`(async () => { const require = process.mainModule.require, w = ${winOf(ids.stream)}, win = ${WIN};
      w.hide(); win.placeScreens('test: a placement with a show pending'); win.closeOutput(${lit(ids.stream)});
      let seen = false; for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 50)); if (!w.isDestroyed() && w.isVisible()) seen = true; } return seen; })()`);
    eq(closing, false, 'closed during recovery: never shown again while it closed');
  } finally {
    await realDisplays();
    await page.run(`for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
  }
});

test('displays 1.37.3: when Windows makes a projector primary, private outputs are hidden, not moved onto it; hidden group copies recover; public payloads stay shallow', async () => {
  const WIN = `process.mainModule.require('./desktop/windows')`;
  const copyOf = id => `require('electron').BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('id=${id}') && x.webContents.getURL().includes('copy=1'))`;
  const restore = () => inMain(`(() => { const s = ${SCR}; if (globalThis.__realAll) s.getAllDisplays = globalThis.__realAll; if (globalThis.__realPrim) s.getPrimaryDisplay = globalThis.__realPrim; return 1; })()`);
  try {
    // the console's own monitor was set for the operator when 1.37.3 first started (migrateOperator)
    let st = await dmState();
    const me = st.displays.find(d => d.id === st.primary);
    eq([me && me.use, me && me.confirmed], ['operator', true], 'the monitor the console is on is set for the operator, confirmed');
    // a pastor monitor with no display of its own: a window on the operator's monitor
    const ids = await page.run(`const a = outFromPreset('pastor', db.outputs, structuredClone(FB_PRESETS.preacher.boxes)); db.outputs.push(a);
      const c = outFromPreset('choir', db.outputs); db.outputs.push(c); save(); syncScreens(); ${W(300)} return {pastor: a.id, choir: c.id};`);
    await page.run(`await host.displayAssign(${lit(ids.pastor)}, 'window'); await openOutputWin(${lit(ids.pastor)}); ${W(2500)} return 1;`);
    let ws = await winState(ids.pastor);
    eq([ws.visible, ws.full, ws.onPrimary], [true, false, true], 'a window on the operator\'s monitor');
    // the operator's monitor is unplugged and Windows makes the projector primary (the case 1.37.2 got wrong: the
    // primary counted as the operator's monitor, so the window went onto the projector)
    const hid = await inMain(`(() => { const s = ${SCR}, require = process.mainModule.require, p = s.getPrimaryDisplay();
      globalThis.__realAll ||= s.getAllDisplays; globalThis.__realPrim ||= s.getPrimaryDisplay;
      const pj = {id: 981, label: 'TEST PROJECTOR', bounds: {x: p.bounds.x + p.bounds.width + ${GAP}, y: p.bounds.y, width: 1280, height: 720}, workArea: {x: p.bounds.x + p.bounds.width + ${GAP}, y: p.bounds.y, width: 1280, height: 720}, size: {width: 1280, height: 720}, scaleFactor: 1, rotation: 0, internal: false};
      s.getAllDisplays = () => [pj]; s.getPrimaryDisplay = () => pj; s.emit('display-removed', {}, p);
      return ${winOf(ids.pastor)}.isVisible(); })()`);
    eq(hid, false, 'hidden the moment the operator\'s monitor goes');
    await sleep(2500);
    const after = await inMain(`(() => { const s = ${SCR}, require = process.mainModule.require, w = ${winOf(ids.pastor)}, b = w.getBounds(), pj = s.getPrimaryDisplay().bounds;
      return {visible: w.isVisible(), onProjector: b.x < pj.x + pj.width && b.x + b.width > pj.x && b.y < pj.y + pj.height && b.y + b.height > pj.y}; })()`);
    eq(after, {visible: false, onProjector: false}, 'still hidden after the displays settled, and not moved onto the projector');
    ok(/kept hidden \(no display is set for the operator\)/.test(logText()), 'the log says why');
    st = await dmState();
    ok(st.warnings.some(w => /No connected, confirmed display is set for the operator/.test(w)), 'the Display Manager says so: ' + st.warnings.join(' | '));
    // a delayed placement while there is still no operator display never shows it
    await inMain(`(() => { ${WIN}.placeScreens('test: placed again without an operator display'); return 1; })()`);
    await sleep(1800);
    eq((await winState(ids.pastor)).visible, false, 'placing again does not show it');
    // the operator's monitor is back: shown again as a window there
    await inMain(`(() => { const s = ${SCR}; s.getAllDisplays = globalThis.__realAll; s.getPrimaryDisplay = globalThis.__realPrim; s.emit('display-added', {}, s.getPrimaryDisplay()); return 1; })()`);
    await sleep(3000);
    ws = await winState(ids.pastor);
    eq([ws.visible, ws.full, ws.onPrimary], [true, false, true], 'the operator\'s monitor back: shown again as a window there');

    // group copies: a choir monitor on a group of two stage displays; the copy on the second one is hidden by a guard
    // (a resolution change, sleep) while its display stays where it was. 1.37.2 left it hidden for good.
    await fakeDisplays([fakeD(982, 0, 'TEST STAGE L'), fakeD(983, GAP, 'TEST STAGE R')]);
    st = await dmState();
    const L = st.displays.find(d => d.id === '982'), R = st.displays.find(d => d.id === '983');
    const g = await page.run(`return await host.displayGroup({name: 'Stage', members: [${lit(L.key)}, ${lit(R.key)}]});`);
    await page.run(`await host.displayAssign(${lit(ids.choir)}, 'group:' + ${lit(g.id)}); await openOutputWin(${lit(ids.choir)}); ${W(3000)} return 1;`);
    st = await dmState();
    eq(outOf(st, ids.choir).state, 'display', 'the choir monitor is on its group');
    const fakeCopy = `const s = ${SCR}, require = process.mainModule.require, c = ${copyOf(ids.choir)}, d = s.getAllDisplays().find(x => x.id === 983); if (!c) return 'no copy';
      c.getBounds = () => ({...d.bounds}); c.isFullScreen = () => true;`;
    // (the copy's real window stands where the simulated display is, which no real monitor shows, so it was never shown:
    // from here Windows is made to report it full screen on that display, as it would on a real one)
    eq(await inMain(`(() => { ${fakeCopy} return 'copy'; })()`), 'copy', 'a copy window was made for the second stage display');
    const recovered = await inMain(`(async () => { ${fakeCopy}
      c.hide();   // as guardSensitive hides it
      ${WIN}.placeScreens('test: the displays settled');
      for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); if (c.isVisible()) return true; } return false; })()`);
    eq(recovered, true, 'a copy hidden while its display was away is shown again once it is back');
    // the second stage display is set for audience screens during the recovery: the copy is never shown on it
    const unauth = await inMain(`(async () => { ${fakeCopy} c.hide(); ${WIN}.placeScreens('test: a pending show');
      let seen = false; const dmm = process.mainModule.require('./desktop/display-manager'); dmm.setUse(${lit(R.key)}, 'audience', 'test');
      ${WIN}.placeScreens('test: the display is not set for it any more');
      for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); if (!c.isDestroyed() && c.isVisible()) seen = true; } return seen; })()`);
    eq(unauth, false, 'a copy whose display is no longer set for it is never shown during recovery');
    // a copy closed on purpose is never shown again by a pending recovery
    await page.run(`await host.displayUse(${lit(R.key)}, 'confidence'); ${W(2500)} return 1;`);
    const closed = await inMain(`(async () => { ${fakeCopy} c.hide(); ${WIN}.placeScreens('test: a pending show'); ${WIN}.closeOutput(${lit(ids.choir)});
      let seen = false; for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); if (!c.isDestroyed() && c.isVisible()) seen = true; } return seen; })()`);
    eq(closed, false, 'a copy closing is never shown again');
    // what the console sends public screens is well within the scrub's depth: nothing is dropped in normal use
    const depth = await page.run(`const d = (v, n = 0) => v && typeof v === 'object' ? Math.max(n, ...Object.values(v).map(x => d(x, n + 1))) : n;
      outScrub.dropped = 0; for (let i = 0; i < 5; i++) { sendLive(livePayload()); ${W(100)} } return {depth: d(livePayload()), max: OUT_MAX_DEPTH, dropped: outScrub.dropped};`);
    ok(depth.depth < depth.max - 4 && depth.dropped === 0, 'the live state is ' + depth.depth + ' levels deep (limit ' + depth.max + '), nothing dropped: ' + JSON.stringify(depth));
    await page.run(`await host.displayGroupDelete(${lit(g.id)}); return 1;`);
  } finally {
    await restore();
    await page.run(`for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
  }
});

test('displays 1.37.4: Foldback and Foldback 2 opened after the operator\'s monitor is unplugged and Windows makes a projector primary are never shown or sent private content', async () => {
  const WIN = `process.mainModule.require('./desktop/windows')`;
  const fbWin = n => `require('electron').BrowserWindow.getAllWindows().find(x => /view=stage${n === 2 ? '&fb=2' : ''}$/.test(x.webContents.getURL()))`;
  const restore = () => inMain(`(() => { const s = ${SCR}; if (globalThis.__realAll) s.getAllDisplays = globalThis.__realAll; if (globalThis.__realPrim) s.getPrimaryDisplay = globalThis.__realPrim;
    if (globalThis.__fbWatch) process.mainModule.require('electron').app.off('browser-window-created', globalThis.__fbWatch); globalThis.__fbWatch = null; return 1; })()`);
  const fbState = n => inMain(`(() => { const s = ${SCR}, require = process.mainModule.require, w = ${fbWin(n)}; if (!w) return null;
    const b = w.getBounds(), op = (globalThis.__realPrim || s.getPrimaryDisplay)().bounds, cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    return {visible: w.isVisible(), full: w.isFullScreen(), onOperator: cx >= op.x && cx < op.x + op.width && cy >= op.y && cy < op.y + op.height}; })()`);
  try {
    await page.run(`closeScreen('foldback'); closeScreen('foldback2'); const sc = db.settings.screens;
      Object.assign(sc.foldback, {enabled: true, display: 'window'}); Object.assign(sc.foldback2, {enabled: true, display: 'window'}); save(); syncScreens(); ${W(1200)} return 1;`);
    // every window made from now on is watched: any moment it is shown, and every private-state message it is sent
    await inMain(`(() => { const s = ${SCR}, { app } = process.mainModule.require('electron');
      globalThis.__fbShown = []; globalThis.__fbPriv = [];
      globalThis.__fbWatch = (_e, w) => { const url = () => { try { return w.webContents.getURL(); } catch { return ''; } };
        w.on('show', () => { const b = w.getBounds(); globalThis.__fbShown.push({url: url(), x: b.x, y: b.y, w: b.width, h: b.height}); });
        const send = w.webContents.send.bind(w.webContents); w.webContents.send = (ch, ...a) => { if (ch === 'private-state') globalThis.__fbPriv.push(url()); return send(ch, ...a); }; };
      app.on('browser-window-created', globalThis.__fbWatch); return 1; })()`);
    // the operator's monitor is unplugged and Windows makes the projector primary
    await inMain(`(() => { const s = ${SCR}, p = s.getPrimaryDisplay();
      globalThis.__realAll ||= s.getAllDisplays; globalThis.__realPrim ||= s.getPrimaryDisplay;
      const pj = {id: 984, label: 'TEST PROJECTOR', bounds: {x: p.bounds.x + p.bounds.width + ${GAP}, y: p.bounds.y, width: 1280, height: 720}, workArea: {x: p.bounds.x + p.bounds.width + ${GAP}, y: p.bounds.y, width: 1280, height: 720}, size: {width: 1280, height: 720}, scaleFactor: 1, rotation: 0, internal: false};
      s.getAllDisplays = () => [pj]; s.getPrimaryDisplay = () => pj; s.emit('display-removed', {}, p); return 1; })()`);
    await sleep(1200);
    // both built-in Foldbacks are opened now, live content with notes and a stage message goes out, the console asks
    // for an open Foldback again (it used to focus it, which shows a hidden window), and the screens are placed again
    await page.run(`openScreen('foldback'); openScreen('foldback2'); ${W(3000)}
      const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); live.stageMsg = 'PRIVATE-STAGE-1374'; broadcast(); ${W(600)}
      openScreen('foldback'); openScreen('foldback2'); ${W(800)} return 1;`);
    await inMain(`(() => { ${WIN}.placeScreens('test: placed again without an operator display'); return 1; })()`);
    await sleep(2000);
    const pj = await inMain(`(() => { const s = ${SCR}; return s.getPrimaryDisplay().bounds; })()`);
    for (const n of [1, 2]) {
      const st = await fbState(n);
      ok(st, `Foldback${n === 2 ? ' 2' : ''} was opened`);
      eq(st.visible, false, `Foldback${n === 2 ? ' 2' : ''} stays hidden with no display set for the operator`);
    }
    const seen = await inMain(`(() => ({shown: globalThis.__fbShown.filter(x => /view=stage/.test(x.url) || !x.url), priv: globalThis.__fbPriv.filter(u => /view=stage/.test(u) || !u)}))()`);
    eq(seen.shown, [], 'neither Foldback was shown for a moment, anywhere (the projector included: ' + JSON.stringify(pj) + ')');
    eq(seen.priv, [], 'neither Foldback was sent private content while it may not be seen');
    ok(/Foldback.*(kept hidden|was not shown)/.test(logText()), 'the log says why');
    // the operator's monitor is back: both shown as windows there, and sent their private content then
    await inMain(`(() => { const s = ${SCR}; s.getAllDisplays = globalThis.__realAll; s.getPrimaryDisplay = globalThis.__realPrim; s.emit('display-added', {}, s.getPrimaryDisplay()); return 1; })()`);
    await sleep(3500);
    for (const n of [1, 2]) {
      const st = await fbState(n);
      eq([st.visible, st.full, st.onOperator], [true, false, true], `Foldback${n === 2 ? ' 2' : ''} shown again as a window on the operator's monitor`);
    }
    const back = await inMain(`(() => globalThis.__fbPriv.filter(u => /view=stage/.test(u)).length)()`);
    ok(back >= 2, 'both are sent their private content once they may be seen (' + back + ')');
  } finally {
    await restore();
    await page.run(`closeScreen('foldback'); closeScreen('foldback2'); live.stageMsg = ''; const sc = db.settings.screens; sc.foldback.enabled = false; sc.foldback2.enabled = false; save(); syncScreens(); ${W(800)} return 1;`);
  }
});

test('live state 1.37.1: public outputs are never sent sermon notes, stage messages or speaker notes; confidence monitors still show what they may', async () => {
  const NOTE = 'Sermon point: PRIVATE-NOTE-7731', MSG = 'PRIVATE-STAGE-4410', SPK = 'PRIVATE-SPEAKER-9924';
  try {
    const ids = await page.run(`const over = outFromPreset('overflow', db.outputs); db.outputs.push(over); const ls = outFromPreset('livestream', db.outputs); db.outputs.push(ls);
      const pas = outFromPreset('pastor', db.outputs, structuredClone(FB_PRESETS.preacher.boxes)); db.outputs.push(pas);
      const band = outFromPreset('confidence', db.outputs); db.outputs.push(band); save(); syncScreens();
      for (const o of [over, ls, pas, band]) { await host.displayAssign(o.id, 'window'); await openOutputWin(o.id); }
      if (!screenOpen('output')) openScreen('output'); ${W(3000)} return {over: over.id, ls: ls.id, pas: pas.id, band: band.id};`);
    // every screen records everything it receives: the live state (BroadcastChannel and postMessage) and the private part
    const rec = `window.__got = []; const bc2 = new BroadcastChannel('sanctuary-live'); bc2.onmessage = e => window.__got.push(JSON.stringify(e.data));
      window.addEventListener('message', e => { try { window.__got.push(JSON.stringify(e.data)); } catch {} });
      if (window.sanctuaryHost && window.sanctuaryHost.onPrivate) window.sanctuaryHost.onPrivate(p => window.__got.push('PRIVATE ' + JSON.stringify(p))); return 1;`;
    const win = {};
    for (const [k, id] of Object.entries(ids)) { win[k] = await connect(u => u.includes('id=' + id)); await win[k].run(rec); }
    win.output = await output(); await win.output.run(rec);
    // the operator: sermon notes on, a stage message, and a PowerPoint-like slide with speaker notes and no words
    await page.run(`svc().notes = {text: ${JSON.stringify(NOTE)}, size: 100}; live.notesOn = true; live.stageMsg = ${JSON.stringify(MSG)};
      const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 0); ${W(300)}
      live.slides = [{label: 'Slide 1', text: '', notes: ${JSON.stringify(SPK)}}]; live.index = 0; broadcast(); ${W(1500)} return 1;`);
    const got = {};
    for (const [k, c] of Object.entries(win)) got[k] = await c.run(`return window.__got.join('\\n');`);
    for (const k of ['over', 'ls', 'output']) {
      ok(got[k].length > 100, `${k} received the live state`);
      for (const t of [NOTE, MSG, SPK]) ok(!got[k].includes(t), `${k} (a public output) was sent “${t}”`);
    }
    // the pastor monitor is sent all three, and shows the notes and the stage message
    for (const t of [NOTE, MSG, SPK]) ok(got.pas.includes(t), `the pastor monitor was sent “${t}”`);
    const pasText = await win.pas.run(`${W(300)} return document.body.innerText;`);
    ok(pasText.includes('PRIVATE-NOTE-7731') && pasText.includes(MSG), 'the pastor monitor shows the notes and the stage message');
    // the band's confidence monitor (sermon notes off): the stage message and speaker notes, never the sermon notes
    ok(!got.band.includes(NOTE) && got.band.includes(MSG) && got.band.includes(SPK), 'the confidence monitor: no sermon notes, but stage messages and speaker notes');
    ok((await win.band.run(`return document.body.innerText;`)).includes(SPK), 'it shows the speaker notes for a slide without words, as before');
    // and the OBS Browser Source (over the network) carries none of it
    const ac = new AbortController(), res = await fetch(`http://127.0.0.1:${WEB}/obs/events?pin=${PIN}`, { signal: ac.signal });
    const rd = res.body.getReader(), dec = new TextDecoder(); let obs = '';
    await page.run(`const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 1); ${W(200)} live.slides = [{label: 'Slide 2', text: 'Public words', notes: ${JSON.stringify(SPK)}}]; live.index = 0; broadcast(); return 1;`);
    const end = Date.now() + 2500; while (Date.now() < end) { const { value, done } = await Promise.race([rd.read(), sleep(500).then(() => ({}))]); if (done) break; if (value) obs += dec.decode(value); }
    ac.abort();
    ok(obs.includes('Public words'), 'the OBS page received the live words: ' + obs.slice(0, 80));
    ok(![NOTE, MSG, SPK].some(t => obs.includes(t)), 'the OBS page is sent none of it');
    for (const c of Object.values(win)) c.close();
  } finally {
    await page.run(`live.notesOn = false; live.stageMsg = ''; delete svc().notes; for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); broadcast(); ${W(800)} return 1;`);
  }
});

test('outputs 1.37.1: each output keeps its own theme, aspect ratio and size, and the Output\'s video controls do not reach an output showing its own content', async () => {
  try {
    const r = await page.run(`await importStock(); const vid = db.media.find(x => x.type === 'video');
      const t = db.themes.find(x => x.id !== db.settings.defaultThemeId);
      const a = outFromPreset('overflow', db.outputs); a.themeId = t.id; a.aspect = '4:3'; db.outputs.push(a);
      const b = outFromPreset('fellowship', db.outputs); b.size = {w: 800, h: 600}; db.outputs.push(b);
      const lob = outFromPreset('lobby', db.outputs); lob.ownItem = svc().items.find(i => i.type === 'text').id; db.outputs.push(lob);
      save(); syncScreens(); for (const o of [a, b, lob]) { await host.displayAssign(o.id, 'window'); await openOutputWin(o.id); }
      const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 0);
      live.bg = {kind: 'video', mediaId: vid.id, loop: true}; live.clearBg = false; broadcast(); ${W(3500)} return {a: a.id, b: b.id, lob: lob.id, theme: t.id};`);
    const ca = await connect(u => u.includes('id=' + r.a)), cb = await connect(u => u.includes('id=' + r.b)), cl = await connect(u => u.includes('id=' + r.lob));
    const shape = c => c.run(`const s = document.querySelector('.stage'); return s ? Math.round(s.offsetWidth / s.offsetHeight * 100) / 100 : 0;`);
    eq(await shape(ca), 1.33, 'the overflow at its own 4:3');
    eq(await shape(cb), 1.33, 'the fellowship hall at its custom 800×600');
    eq((await outWinsInfo()).find(w => w.url.includes(r.b)).content, [800, 600], 'drawn at exactly that size');
    // the Output's video controls: pause reaches the overflow (it shows the same video), not the lobby (its own item)
    const playing = c => c.run(`const v = [...document.querySelectorAll('video')].find(v => v.src && v.closest('.stage')); return v ? !v.paused : null;`);
    await page.run(`vidCmd('pause'); ${W(800)} return 1;`);
    eq(await playing(ca), false, 'the overflow follows the Output\'s pause');
    ok(await playing(cl) !== false, 'the lobby (its own item) is not paused by the Output\'s controls');
    await page.run(`vidCmd('play'); ${W(500)} return 1;`);
    for (const c of [ca, cb, cl]) c.close();
  } finally {
    await page.run(`live.bg = {kind: 'none'}; broadcast(); for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
  }
});

test('Display Manager window: add from the presets, rename, change, duplicate and delete outputs; kept after a reload; the Displays dialog still works', async () => {
  const r = await page.run(`await openDisplayManager(); ${W(600)}
    const pick = v => { const s = document.querySelector('#dmAdd'); s.value = v; s.onchange({target: s}); };
    pick('choir'); ${W(500)} pick('lobby'); ${W(500)} pick('livestream'); ${W(500)}
    const names = [...document.querySelectorAll('.dmo b')].map(b => b.textContent);
    // rename the selected (Livestream) and change its kind setting through the editor
    const nm = document.querySelector('#dmEd [data-o="name"]'); nm.value = 'Online service'; nm.onchange(); ${W(400)}
    // choose the choir monitor, switch its notes off (already off) and its stage messages off
    document.querySelector('.dmo[data-sel="' + db.outputs.find(o => o.preset === 'choir').id + '"]').click(); ${W(300)}
    const sm = document.querySelector('#dmEd [data-o="fb.stageMsg"]'); sm.checked = false; sm.onchange(); ${W(400)}
    document.querySelector('#dmDup').click(); ${W(500)}
    const after = [...document.querySelectorAll('.dmo b')].map(b => b.textContent);
    const copy = db.outputs.find(o => o.name === 'Choir Monitor copy');
    document.querySelector('.dmo[data-sel="' + copy.id + '"]').click(); ${W(300)}
    const keep = confirm; confirm = () => true; document.querySelector('#dmDel').click(); confirm = keep; ${W(500)}
    const final = [...document.querySelectorAll('.dmo b')].map(b => b.textContent);
    const choir = db.outputs.find(o => o.preset === 'choir');
    return {names, after, final, stageMsg: choir.fb.stageMsg, notes: choir.fb.notes, warn: document.querySelector('#dm').innerText.includes('Livestream')};`);
  eq(r.names, ['Output', 'Alternate output', 'Foldback', 'Foldback 2', 'Choir Monitor', 'Lobby Announcements', 'Livestream'], 'three outputs added from the presets');
  ok(r.after.includes('Online service') && r.after.includes('Choir Monitor copy'), 'renamed and duplicated: ' + r.after.join(', '));
  ok(!r.final.includes('Choir Monitor copy'), 'and the copy deleted');
  eq([r.stageMsg, r.notes], [false, false], 'the choir monitor without stage messages or notes');
  // built-in outputs can't be deleted (no Delete button), and they keep their settings in the 1.36 place
  const b = await page.run(`document.querySelector('.dmo[data-sel="alt"]').click(); ${W(300)} const del = !!document.querySelector('#dmDel');
    const ch = document.querySelector('#dmEd [data-o="layers.logo"]'); ch.checked = false; ch.onchange(); ${W(300)}
    return {del, logo: db.settings.screens.alt.showLogo};`);
  eq([b.del, b.logo], [false, false], 'the Alternate output: no Delete; its logo setting changed where 1.36 keeps it');
  await page.run(`db.settings.screens.alt.showLogo = true; save(); document.querySelector('#modal [data-x]').click(); return 1;`);
  await reloadMain();
  const kept = await page.run(`return db.outputs.map(o => o.name);`);
  eq(kept, ['Output', 'Alternate output', 'Foldback', 'Foldback 2', 'Choir Monitor', 'Lobby Announcements', 'Online service'], 'kept after a reload');
  // the Displays dialog still opens, lists the screens, and links to the Display Manager
  const d = await page.run(`await openDisplays(); ${W(300)} const t = document.querySelector('#modal').innerText; const has = !!document.querySelector('#dpDm');
    document.querySelector('#modal [data-x]').click(); return {t, has};`);
  ok(d.has && /Foldback 2/.test(d.t) && /Choir Monitor, Lobby Announcements, Online service/.test(d.t), 'the Displays dialog: ' + d.t.slice(0, 120));
  await page.run(`db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); return 1;`);
});

test('outputs 1.37: control links (Stream Deck / Companion), the phone remote\'s commands and the Sunday check, with outputs of the church\'s own', async () => {
  const id = await page.run(`const o = outFromPreset('overflow', db.outputs); db.outputs.push(o); save(); syncScreens(); await host.displayAssign(o.id, 'window');
    await openOutputWin(o.id); ${W(2500)} return o.id;`);
  const s = await connect(u => u.includes('id=' + id));
  const n = await page.run(`return svc().items.filter(i => i.type !== 'header').findIndex(i => i.type === 'song') + 1;`);
  const txt = () => s.run(`return document.querySelector('.layer.txt').innerText.toLowerCase();`);
  const want = i => page.run(`return live.slides[${i}].text.split('\\n')[0].toLowerCase();`);
  eq((await api(`item?n=${n}`)).status, 200, 'item?n= as before'); await sleep(600);
  ok((await txt()).includes(await want(0)), 'the overflow output follows item?n=');
  eq((await api('next')).status, 200, 'next as before'); await sleep(600);
  ok((await txt()).includes(await want(1)), 'and next');
  await api('output'); await sleep(600);
  eq(await s.run(`return !!document.querySelector('.stage.black, .layer.blk.on') || getComputedStyle(document.querySelector('.layer.txt')).opacity === '0' || document.querySelector('.layer.txt').innerText.trim() === '';`), true, 'Output OFF blanks it, as it blanks the Output');
  await api('output'); await sleep(400);
  eq((await api('msg?text=' + encodeURIComponent('Nursery: parents of 12, please'))).status, 200, 'msg as before'); await sleep(600);
  ok((await s.run(`return document.querySelector('.layer.msg').innerText;`)).includes('parents of 12'), 'an alert from a control link reaches the overflow output');
  await api('hideMsg'); eq((await api('altMirror')).status, 200, 'the Alternate output\'s commands still answer');
  eq((await api('outputs')).status, 404, 'no new command was invented: unknown ones are still refused');
  // the Sunday check: an output whose display is missing is reported, by its name
  const chk = await page.run(`
    await host.displayAssign(${JSON.stringify(id)}, '987654321');   // a display number that is not connected (as a library from another computer has)
    const res = await preflight(true); await host.displayAssign(${JSON.stringify(id)}, 'window');
    return JSON.stringify(res);`);
  ok(/The display chosen for Overflow Room isn't connected, so Overflow Room will open as a window/.test(chk), 'the Sunday check names the output: ' + chk.slice(0, 200));
  s.close();
  await page.run(`for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
});

test('service timing: planned lengths, time left and ahead / behind', async () => {
  const r = await page.run(`const s = svc(), items = s.items.filter(i => i.type !== 'header'), song = items.find(i => i.type === 'song');
    const d = new Date(Date.now() - 60e3); s.start = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); delete s.date;
    for (const it of items) delete it.plan; song.plan = 240; const before = items.slice(0, items.indexOf(song)); before.forEach(it => it.plan = 0); save(); renderService();
    const sc = db.settings.screens; Object.assign(sc.foldback, {enabled: true, display: 'window', layout: 'current-next'}); save(); syncScreens(); openScreen('foldback'); ${W(2500)}
    live.itemId = null; goLive(song.id, 0); ${W(500)}
    const st = planState(planNow()); const bar = document.querySelector('#planBar');
    const row = [...document.querySelectorAll('#svcList .it')].find(e => e.dataset.id === song.id).innerText;
    const pf = (await preflight(false)).items.map(x => x.text).join(' | '), rs = runSheetRows().rows, barText = bar.hidden ? '' : bar.innerText;
    live.itemSince = Date.now() - 300e3; broadcast(); ${W(500)}
    return {st, bar: barText, row, pf, rs: rs.includes('⏱'), over: document.querySelector('#planBar').className, parse: [parseLen('3:30'), parseLen('5'), parseLen('1:00:00'), parseLen('x')]};`);
  ok(r.st && r.st.left > 230 && r.st.left <= 240, 'time left ' + JSON.stringify(r.st));
  ok(r.st.drift >= 50 && r.st.drift < 125, 'drift ' + r.st.drift);
  ok(/left/.test(r.bar) && /on time|behind/.test(r.bar), 'Live panel bar: ' + r.bar);
  ok(/⏱ .*4 min/.test(r.row), 'schedule row: ' + r.row); ok(/Planned length 4 min/.test(r.pf), 'Check: ' + r.pf); ok(r.rs, 'run sheet has the plan');
  ok(/over/.test(r.over), 'an item past its length shows as over'); eq(r.parse.slice(0, 3), [210, 300, 3600], 'lengths typed'); ok(r.parse[3] === null || Number.isNaN(r.parse[3]), 'bad length');
  const f = await connect(u => u.endsWith('view=stage'));
  const fb = await f.run(`return {t: document.querySelector('.sdplan').innerText, cls: document.querySelector('.sdplan').className, hidden: document.querySelector('.sdplan').hidden};`); f.close();
  ok(!fb.hidden && /over/.test(fb.t) && /over/.test(fb.cls), 'foldback timing: ' + JSON.stringify(fb));
  await page.run(`closeScreen('foldback'); db.settings.screens.foldback.enabled = false; const s = svc(); delete s.start; for (const it of s.items) delete it.plan; save(); renderService(); return 1;`);
});

test('lower thirds: panel, Output, control links and slide actions', async () => {
  await page.run(`const sc = db.settings.screens; sc.alt.enabled = false; save(); openScreen('output'); ${W(2500)}
    document.querySelector('#ltL1').value = 'Pastor Sam Lee'; document.querySelector('#ltL2').value = 'Lead Pastor'; document.querySelector('#ltDur').value = '0';
    document.querySelector('#ltSave').click(); document.querySelector('#ltShow').click(); ${W(900)} return 1;`);
  const out = await output();
  eq(await out.run(`return document.querySelector('.layer.lt3 .ltbox')?.innerText || '';`), 'Pastor Sam Lee\nLead Pastor', 'lower third on the Output');
  ok(await out.run(`return document.querySelector('.layer.lt3 .ltbox').getBoundingClientRect().height < innerHeight / 3;`), 'the lower third is a small band, not the whole screen');
  eq((await api('ltHide')).status, 200, 'ltHide link'); await sleep(800);
  eq(await out.run(`return document.querySelectorAll('.layer.lt3 .ltbox').length;`), 0, 'hidden by the control link');
  eq((await api('lt?n=1&secs=1')).status, 200, 'lt link with a saved one'); await sleep(500);
  eq(await out.run(`return document.querySelector('.layer.lt3 .ltbox')?.innerText || '';`), 'Pastor Sam Lee\nLead Pastor', 'saved lower third 1');
  await sleep(1600); eq(await page.run(`return live.lt;`), null, 'hides itself after its seconds');
  await api('lt?l1=' + encodeURIComponent('John 3:16') + '&l2=' + encodeURIComponent('New King James')); await sleep(500);
  eq(await out.run(`return document.querySelector('.layer.lt3 .ltbox')?.innerText || '';`), 'John 3:16\nNew King James', 'typed lower third from a control link');
  const r = await page.run(`ltHide(); const song = svc().items.find(i => i.type === 'song'); song.actions = {1: [{a: 'lt', l1: 'Guest singer', l2: 'Jo Park', secs: 0}]};
    goLive(song.id, 0); ${W(200)} const before = live.lt; goLive(song.id, 1); ${W(300)} const after = live.lt && live.lt.l1; clearAll(); const cleared = live.lt;
    delete song.actions; save(); return {before, after, cleared};`);
  eq([r.before, r.after, r.cleared], [null, 'Guest singer', null], 'slide action shows it, Esc / Clear hides it');
  out.close();
});

test('media playlists: pictures and videos that play by themselves', async () => {
  const r = await page.run(`const imgs = db.media.filter(m => m.type === 'image').slice(0, 3);
    if (imgs.length < 2) return {skip: true};
    imgs[0].tags = [...new Set([...(imgs[0].tags || []), 'PL-test'])]; imgs[1].tags = [...new Set([...(imgs[1].tags || []), 'PL-test'])];
    addToService({type: 'playlist', title: 'Test playlist', mediaIds: imgs.map(m => m.id), secs: 1, loop: true});
    const it = svc().items[svc().items.length - 1];
    goLive(it.id, 0); const seq = [live.index]; for (let k = 0; k < 4; k++) { ${W(1050)} seq.push(live.index); }
    const bundle = [...scheduleBundle(svc()).media]; const tagged = {tag: 'PL-test'};
    const pf = (await preflight(false)).items.map(x => x.text).join(' | ');
    clearAll(); svc().items = svc().items.filter(i => i !== it); imgs.forEach(m => m.tags = (m.tags || []).filter(t => t !== 'PL-test')); save(); renderService();
    return {n: imgs.length, seq, inBundle: imgs.every(m => bundle.includes(m.id)), tagged: playlistMedia(tagged).length, taggedBefore: 2, pfEmpty: /playlist is empty/.test(pf)};`, 30000);
  if (r.skip) return;
  ok(r.seq[0] === 0 && r.seq.includes(1) && r.seq.includes(r.n - 1), 'it moves through the pictures: ' + r.seq);
  ok(r.seq.slice(1).some((x, i) => x < r.seq[i]), 'it starts again after the last one: ' + r.seq);
  ok(r.inBundle, 'saved schedule files include the pictures in a playlist');
  ok(!r.pfEmpty, 'the check does not call a full playlist empty');
});

test('Sunday check: screens, test slide (then back to what was showing) and the schedule check', async () => {
  const r = await page.run(`const sc = db.settings.screens; sc.alt.enabled = false; sc.foldback.enabled = false; sc.foldback2.enabled = false; save();
    const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 1); live.clearBg = false; broadcast(); ${W(300)}
    const before = {itemId: live.itemId, index: live.index, since: live.itemSince};
    document.querySelector('#sunBtn').click();
    for (let i = 0; i < 60 && /Checking|Waiting/.test(document.querySelector('#sunL')?.innerText || 'Checking'); i++) ${W(250)}
    const list = document.querySelector('#sunL').innerText;
    document.querySelector('#sunL [data-act="2"]').click(); ${W(800)}
    return {before, list, testLive: live.itemId};`, 40000);
  ok(/Open: Output/.test(r.list), 'screens opened: ' + r.list);
  ok(/checked|to fix|look at/.test(r.list), 'schedule checked: ' + r.list);
  eq(r.testLive, 'preview-suntest', 'the test slide is live');
  const out = await output();
  ok(/Test slide/.test(await out.run(`return document.querySelector('.layer.txt')?.innerText || '';`)), 'test slide on the Output');
  const after = await page.run(`document.querySelector('#sunL [data-yes="2"]').click(); ${W(600)}
    const res = {itemId: live.itemId, index: live.index, since: live.itemSince, clearBg: live.clearBg, sum: document.querySelector('#sunSum').textContent};
    document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return res;`);
  eq([after.itemId, after.index, after.since, after.clearBg], [r.before.itemId, r.before.index, r.before.since, false], 'back to exactly what was showing');
  ok(/step to go/.test(after.sum), 'one step (the sound) left: ' + after.sum);
  ok(!/Test slide/.test(await out.run(`${W(300)} return document.querySelector('.layer.txt')?.innerText || '';`)), 'test slide gone from the Output');
  out.close();
});

test('volunteer mode: only the live controls, and a PIN to leave', async () => {
  const set = async (sel, v) => page.run(`document.querySelector(${JSON.stringify(sel)}).value = ${JSON.stringify(v)}; return 1;`);
  await page.run(`openVolunteer(); ${W(200)} document.querySelector('[name=vpView][value=classic]').checked = true; return 1;`); await set('#vpPin', '7531');
  const on = await page.run(`document.querySelector('#modal [data-s]').click(); ${W(500)}
    const vis = s => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; };
    return {vol: document.body.classList.contains('vol'), settings: vis('#settingsBtn'), lib: vis('#lib'), next: vis('#outToggle'), exit: vis('#volExit'), sun: vis('#sunBtn'),
      drag: document.querySelector('#svcList .it')?.getAttribute('draggable'), pin: !!db.settings.volPin && db.settings.volPin !== '7531'};`);
  eq(on, {vol: true, settings: false, lib: false, next: true, exit: true, sun: true, drag: 'false', pin: true}, 'volunteer mode');
  await page.run(`volLeave(); ${W(300)} return 1;`); await set('#askIn', '0000');
  const wrong = await page.run(`document.querySelector('#modal [data-s]').click(); ${W(400)} return document.body.classList.contains('vol');`);
  eq(wrong, true, 'a wrong PIN keeps volunteer mode on');
  await page.run(`volLeave(); ${W(300)} return 1;`); await set('#askIn', '7531');
  const right = await page.run(`document.querySelector('#modal [data-s]').click(); ${W(500)} const r = {vol: document.body.classList.contains('vol'), settings: document.querySelector('#hmTools').offsetParent !== null && !!document.querySelector('#hmToolsL #settingsBtn')};
    delete db.settings.volPin; delete db.settings.vol; db.settings.volStart = false; save(); return r;`);
  eq(right, {vol: false, settings: true}, 'the right PIN goes back to the full app');
});

test('backups: back up, then restore from the list (keeping a copy of the library first)', async () => {
  const dir = JSON.stringify(BKDIR);
  const r = await page.run(`const st = db.settings; st.backupRoot = ${dir}; st.backupOn = true; save();
    await runBackup(true); const list1 = await host.backupList(st.backupRoot);
    const sg = db.songs[0], was = sg.title; sg.title = 'Changed after the backup'; save();
    const dirty = localStorage.getItem('sanctuary-backup-dirty');
    const conf = window.confirm; window.confirm = () => true;
    await restoreBackup(); ${W(300)} document.querySelector('[data-rs^="library-"]').click(); ${W(1500)}
    window.confirm = conf; document.querySelectorAll('#modal [data-x]').forEach(b => b.click());
    const list2 = await host.backupList(st.backupRoot); const dialogs = !!document.querySelector('#modal');
    return {list1: list1.map(x => x.name), dirty, was, now: db.songs[0].title, list2: list2.map(x => x.name), dialogs};`, 30000);
  eq(r.dialogs, true, 'dialogs still work after restoring');
  ok(r.list1.some(n => /^library-\d{4}-\d\d-\d\d\.json$/.test(n)), 'backup file: ' + r.list1);
  eq(r.dirty, '1', 'a change after the backup is noted');
  eq(r.now, r.was, 'the restored song title');
  ok(r.list2.some(n => /^before-restore-/.test(n)), 'safety copy before restoring: ' + r.list2);
  const copy = JSON.parse(fs.readFileSync(path.join(BKDIR, r.list2.find(n => /^before-restore-/.test(n))), 'utf8'));
  ok(copy.songs.some(s => s.title === 'Changed after the backup'), 'the safety copy has the library as it was before restoring');
});

test('backups are checked: written correctly, a damaged one refused, a file that is not a library refused', async () => {
  const lib = fs.readdirSync(BKDIR).find(n => /^library-\d{4}-\d\d-\d\d\.json$/.test(n)), file = path.join(BKDIR, lib);
  const sum = fs.readFileSync(file + '.sha256', 'utf8').split(/\s+/)[0];
  eq(sum, require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'), 'the checksum beside the backup matches it');
  ok(!fs.readdirSync(BKDIR).some(n => n.endsWith('.part')) && !fs.readdirSync(path.join(BKDIR, 'media')).some(n => n.endsWith('.part')), 'no half-written files left');
  const dir = JSON.stringify(BKDIR), keep = fs.readFileSync(file);
  try {
    fs.writeFileSync(file, Buffer.concat([keep.subarray(0, keep.length - 20), Buffer.from('"tampered": 1}      ')]));
    const r = await page.run(`const list = await host.backupList(${dir}), one = list.find(b => b.name === ${JSON.stringify(lib)});
      const before = db.songs.length, r = await restoreFrom(await host.backupRead(${dir}, ${JSON.stringify(lib)})), msg = (document.querySelector('#modal.open') || {}).textContent || '';
      document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return {check: one.check, others: list.filter(b => b !== one).map(b => b.check), restored: r, msg, same: db.songs.length === before};`);
    eq([r.check, r.restored, r.same], ['damaged', false, true], 'a damaged backup is marked and not restored'); ok(/damaged/.test(r.msg), 'and the operator is told: ' + r.msg.slice(0, 100));
    ok(r.others.every(c => c === 'ok' || c === 'none'), 'the other backups check out: ' + r.others);
  } finally { fs.writeFileSync(file, keep); }
  const bad = await page.run(`const before = JSON.stringify(db), r = await restoreFrom({text: JSON.stringify({songs: [{title: 'no id'}], services: 'x'}), name: 'odd.json', root: ${dir}, check: 'none'}),
    msg = (document.querySelector('#modal.open') || {}).textContent || ''; document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return {r, msg, same: JSON.stringify(db) === before};`);
  ok(bad.r === false && bad.same && /songs\[0\]\.id is missing/.test(bad.msg) && /services is not a list/.test(bad.msg), 'a file that is not a library is refused with the reasons: ' + bad.msg.slice(0, 200));
});

test('backups protect the library: a much smaller library keeps today\'s backup, restores warn about missing files, no backup while the library is damaged', async () => {
  const dir = JSON.stringify(BKDIR), day = await page.run(`return localDay();`), lib = `library-${day}.json`;
  // today's backup holds the real library (a dozen songs more for the test); a nearly empty one replacing it keeps the earlier file
  await page.run(`for (let i = 0; i < 12; i++) db.songs.push({id: 'bkx' + i, title: 'Backup test ' + i, text: 'x', arrangements: [], lines: '', copyright: ''}); await runBackup(true);
    db.songs = db.songs.filter(s => !/^bkx/.test(s.id)); save(); return 1;`);
  const before = fs.readFileSync(path.join(BKDIR, lib), 'utf8');
  // (1.35.3: the earlier backup is kept when the smaller one commits)
  const r = await page.run(`const w = await host.backupLibrary(${dir}, ${JSON.stringify(lib)}, JSON.stringify({songs: [], services: [{id: 'x', items: []}]}), 14);
    return await host.backupCommit(${dir}, ${JSON.stringify(lib)}, {media: [], bibles: []}, w.txn);`);
  ok(r.kept && /^library-\d{4}-\d\d-\d\d-kept-\d{6}\.json$/.test(r.kept), 'the earlier backup was kept: ' + JSON.stringify(r).slice(0, 200));
  eq(fs.readFileSync(path.join(BKDIR, r.kept), 'utf8'), before, 'with what it had');
  const list = await page.run(`return (await host.backupList(${dir})).map(b => [b.name, b.check]);`);
  ok(list.some(([n, c]) => n === r.kept && c === 'ok'), 'listed for restoring, checksum and all: ' + JSON.stringify(list));
  // a restore of a backup whose media files are gone says so before anything changes
  const media = path.join(BKDIR, 'media'), one = fs.readdirSync(media)[0], hold = path.join(PROFILE, 'held-' + one);
  fs.renameSync(path.join(media, one), hold);
  try {
    const asked = await page.run(`const c = window.confirm; let q = ''; window.confirm = t => { q = t; return false; }; const before = JSON.stringify(db);
      const ok = await restoreFrom(await host.backupRead(${dir}, ${JSON.stringify(r.kept)})); window.confirm = c; return {q, ok, same: JSON.stringify(db) === before};`);
    ok(/1 picture, video, audio or Bible file is not in the backup folder/.test(asked.q) && asked.ok === false && asked.same, 'the missing file is named before restoring, and saying no changes nothing: ' + asked.q.slice(0, 300));
  } finally { fs.renameSync(hold, path.join(media, one)); }
  // a backup whose schedules point at songs that aren't in it: said too
  const odd = await page.run(`const c = window.confirm; let q = ''; window.confirm = t => { q = t; return false; };
    await restoreFrom({text: JSON.stringify({songs: [{id: 'a', title: 'A'}, {id: 'a', title: 'A again'}], services: [{id: 's', name: 'Odd', items: [{id: 'i', type: 'song', songId: 'gone'}, {id: 'j', type: 'hologram'}]}]}), name: 'odd.json', root: ${dir}, check: 'none'});
    window.confirm = c; return q;`);
  ok(/things? in it don't add up/.test(odd) && /share the id/.test(odd + ''), 'duplicates and broken references are named: ' + odd.slice(0, 300));
  // while the stored library couldn't be read, automatic backups don't run
  const skip = await page.run(`DB_DAMAGED = 'test'; const t0 = (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(lib)}).t; await runBackup(false); ${W(300)}
    const t1 = (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(lib)}).t; DB_DAMAGED = ''; return t0 === t1;`);
  ok(skip, 'no automatic backup while the library is damaged');
  // put today's backup back as it was
  await page.run(`await runBackup(true); return 1;`);
  for (const f of fs.readdirSync(BKDIR).filter(f => f.includes('-kept-'))) fs.rmSync(path.join(BKDIR, f));
});

test('backup transactions: a manifest marks a complete backup, damaged files are found before restoring, backups run one at a time', async () => {
  const dir = JSON.stringify(BKDIR), day = await page.run(`return localDay();`), lib = `library-${day}.json`, man = path.join(BKDIR, `library-${day}.manifest.json`);
  // a .part left by an interrupted backup an hour ago is cleaned up by the next one
  const media = path.join(BKDIR, 'media'), stale = path.join(media, 'leftover.999-x-1.part');
  fs.writeFileSync(stale, 'half'); const old = new Date(Date.now() - 3600e3); fs.utimesSync(stale, old, old);
  // three backups asked for at once: one runs, the others wait for it (no interleaved files)
  // (each backup reads every media file from the library once: three at once must read them once, not three times)
  const r = await page.run(`const real = idb.get; let reads = 0; idb.get = function (...a) { reads++; return real.apply(this, a); };
    try { await runBackup(true); const one = reads; reads = 0;
      const waited = await Promise.all([runBackup(true), runBackup(false), runBackup(true)]).then(() => true);
      return {one, three: reads, waited, last: JSON.parse(localStorage.getItem('sanctuary-backup-last'))}; } finally { idb.get = real; }`, 30000);
  ok(r.one > 0 && r.three === r.one && r.waited && r.last.ok, `requests made while a backup runs wait for that one (one backup read ${r.one} files; three at once read ${r.three}; ${JSON.stringify(r.last)})`);
  ok(!fs.existsSync(stale), 'the leftover unfinished file was removed');
  const m = JSON.parse(fs.readFileSync(man, 'utf8')), sha = b => require('node:crypto').createHash('sha256').update(b).digest('hex');
  eq([m.format, m.library.name, m.library.sha256], ['sanctuarycue-backup-manifest', lib, sha(fs.readFileSync(path.join(BKDIR, lib)))], 'the manifest names the library and its hash');
  const keys = Object.keys(m.files); ok(keys.length > 0 && keys.every(k => m.files[k].sha256 === sha(fs.readFileSync(path.join(BKDIR, ...k.split('/'))))), `every file in it checks out (${keys.length})`);
  const listed = await page.run(`return (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(lib)});`);
  eq([listed.check, listed.manifest, listed.complete], ['ok', true, true], 'listed as checked and complete');
  // a media file damaged in the backup folder (same size): found before restoring, said, and not restored
  const key = keys.find(k => k.startsWith('media/')), f = path.join(BKDIR, ...key.split('/')), keep = fs.readFileSync(f), id = key.slice(6);
  const bad = Buffer.from(keep); bad[bad.length - 1] ^= 0xff; fs.writeFileSync(f, bad);
  try {
    const q = await page.run(`const c = window.confirm; let q = ''; window.confirm = t => { q = t; return false; };
      const v = await host.backupVerify(${dir}, ${JSON.stringify(lib)}); await restoreFrom(await host.backupRead(${dir}, ${JSON.stringify(lib)})); window.confirm = c; return {q, v};`);
    eq(q.v.damaged, [key], 'the damaged file is found');
    ok(/1 file has changed since the backup was made \(damaged\): it won't be restored/.test(q.q), 'and the operator is told before anything changes: ' + q.q.slice(0, 300));
    // restoring anyway: the good library comes back, the damaged file is not put into the library
    const done = await page.run(`const b = await idb.get(${JSON.stringify(id)}); await idb.del(${JSON.stringify(id)}); const c = window.confirm; window.confirm = () => true;
      const ok = await restoreFrom(await host.backupRead(${dir}, ${JSON.stringify(lib)})); window.confirm = c; document.querySelectorAll('#modal [data-x]').forEach(x => x.click());
      const after = await idb.get(${JSON.stringify(id)}); if (b) await idb.put(${JSON.stringify(id)}, b); return {ok, restoredDamaged: !!after};`, 30000);
    eq([done.ok, done.restoredDamaged], [true, false], 'restored, without the damaged file');
  } finally { fs.writeFileSync(f, keep); }
  // a library newer than its manifest (the backup stopped before finishing): listed as not complete, and said on restore
  const mkeep = fs.readFileSync(man); fs.writeFileSync(man, JSON.stringify({...m, library: {...m.library, sha256: 'ab'.repeat(32)}}));
  try {
    const q = await page.run(`const c = window.confirm; let q = ''; window.confirm = t => { q = t; return false; };
      await restoreFrom(await host.backupRead(${dir}, ${JSON.stringify(lib)})); window.confirm = c; return [q, (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(lib)}).complete];`);
    ok(/interrupted before all its files were copied/.test(q[0]) && q[1] === false, 'an unfinished backup is named as such: ' + q[0].slice(0, 200));
  } finally { fs.writeFileSync(man, mkeep); }
  // a full drive: the backup fails with a plain message, today's backup and its checksum are untouched
  const before = fs.readFileSync(path.join(BKDIR, lib));
  const full = await inMain(`(() => { const fs = process.mainModule.require('fs'); const k = fs.promises.statfs; fs.promises.statfs = async () => ({bavail: 1, bsize: 4096}); globalThis.__keepStatfs = k; return 1; })()`);
  try {
    const out = await page.run(`await runBackup(true); return JSON.parse(localStorage.getItem('sanctuary-backup-last'));`, 30000);
    ok(full && out.ok === false && /drive is full/.test(out.error), 'a full drive is said plainly: ' + JSON.stringify(out));
  } finally { await inMain(`(() => { process.mainModule.require('fs').promises.statfs = globalThis.__keepStatfs; return 1; })()`); }
  ok(before.equals(fs.readFileSync(path.join(BKDIR, lib))) && (await page.run(`return (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(lib)}).check;`)) === 'ok', "today's backup untouched and still checks out");
  await page.run(`await runBackup(true); return 1;`, 30000);
});

test('backups 1.35.3: same-size damage repaired, one commit per backup, an abandoned backup leaves the finished one, the full check', async () => {
  const dir = JSON.stringify(BKDIR), day = await page.run(`return localDay();`), lib = `library-${day}.json`, file = path.join(BKDIR, lib);
  const sha = b => require('node:crypto').createHash('sha256').update(b).digest('hex');
  await page.run(`await runBackup(true); return 1;`, 30000);
  const sums = () => JSON.parse(fs.readFileSync(path.join(BKDIR, 'checksums.json'), 'utf8'));
  const key = Object.keys(sums().files).find(k => k.startsWith('media/')), f = path.join(BKDIR, ...key.split('/')), keep = fs.readFileSync(f), st = fs.statSync(f);
  // same-size damage with the same time (bit rot): the next backup's rolling check finds it and copies it again from the library
  const bad = Buffer.from(keep); bad[0] ^= 0xff; fs.writeFileSync(f, bad); fs.utimesSync(f, st.atime, st.mtime);
  // (the test's media files are small, so the rolling check, 256 MB per backup, covers all of them each time)
  const r1 = await page.run(`await runBackup(true); return JSON.parse(localStorage.getItem('sanctuary-backup-last'));`, 60000);
  ok(r1.ok && r1.repaired >= 1 && keep.equals(fs.readFileSync(f)), 'the damaged file was found and repaired: ' + JSON.stringify(r1));
  ok(r1.health === 'healthy' && !sums().damaged[key], 'and the backup is healthy again');
  // two backups of the same library started one after the other: only the newer one may commit; the older is refused
  const t = await page.run(`const a = await host.backupLibrary(${dir}, ${JSON.stringify(lib)}, JSON.stringify({...db, songs: db.songs.slice(0, 1)}), 14);
    const b = await host.backupLibrary(${dir}, ${JSON.stringify(lib)}, JSON.stringify(db), 14);
    const ca = await host.backupCommit(${dir}, ${JSON.stringify(lib)}, {media: [], bibles: []}, a.txn);
    const cb = await host.backupCommit(${dir}, ${JSON.stringify(lib)}, {media: [], bibles: []}, b.txn);
    const again = await host.backupCommit(${dir}, ${JSON.stringify(lib)}, {media: [], bibles: []}, b.txn);
    const forged = await host.backupCommit(${dir}, ${JSON.stringify(lib)}, {media: [], bibles: []}, 'deadbeef');
    return {a: a.txn, b: b.txn, ca, cb, again, forged, songs: db.songs.length};`, 30000);
  ok(t.a && t.b && t.a !== t.b, 'each backup has its own transaction');
  ok(t.ca.error && /newer backup|interrupted or replaced/.test(t.ca.error), 'the older one is refused: ' + JSON.stringify(t.ca));
  ok(t.cb.ok && t.again.error && t.forged.error, 'the newer one commits once; a repeated or unknown commit is refused');
  eq(JSON.parse(fs.readFileSync(file, 'utf8')).songs.length, t.songs, 'the committed library is the newer one');
  ok(!fs.readdirSync(BKDIR).some(n => n.includes('.txn-')), 'no staged files left');
  // an abandoned backup (SanctuaryCue stopped before the commit): the finished backup is untouched and still healthy
  const before = fs.readFileSync(file);
  const ab = await page.run(`const w = await host.backupLibrary(${dir}, ${JSON.stringify(lib)}, JSON.stringify({songs: [], services: []}), 14); return w.txn;`);
  ok(fs.readdirSync(BKDIR).some(n => n.includes('.txn-' + ab)), 'staged beside it');
  ok(before.equals(fs.readFileSync(file)), 'the finished backup is untouched');
  const v = await page.run(`return await host.backupVerify(${dir}, ${JSON.stringify(lib)});`);
  eq([v.health, v.library, v.committed], ['healthy', 'ok', true], 'and still healthy');
  await page.run(`await runBackup(true); return 1;`, 30000);
  ok(!fs.readdirSync(BKDIR).some(n => n.includes('.txn-' + ab)), 'the next backup replaced the abandoned one and removed its files');
  // the full check from the Backups window: a damaged file is found and copied again; a file the library no longer has is reported
  fs.writeFileSync(f, bad);
  const scan = await page.run(`openBackups(); ${W(200)} document.querySelector('#bkScan').click(); ${W(4000)}
    const t = (document.querySelector('#modal.open') || {}).textContent || ''; document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return t;`, 60000);
  ok(/Backup checked/.test(scan) && /1 damaged/.test(scan) && /1 copied again from your library/.test(scan), 'the full check reports and repairs: ' + scan.slice(0, 300));
  ok(keep.equals(fs.readFileSync(f)), 'the file is right again');
  // a restore list entry says what's wrong with a backup without hashing everything
  const man = path.join(BKDIR, lib.replace(/\.json$/, '.manifest.json')), mk = fs.readFileSync(man), m = JSON.parse(mk);
  try {
    fs.writeFileSync(man, JSON.stringify({...m, missing: ['media/gone-1', 'media/gone-2']}));
    let li = await page.run(`return (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(lib)});`);
    eq([li.health, li.missing, li.complete], ['incomplete', 2, true], 'committed but missing files: not described as complete-and-healthy');
    fs.writeFileSync(man, JSON.stringify({...m, files: {...m.files, 'media/../../outside': {sha256: 'ab'.repeat(32), size: 1}}}));
    li = await page.run(`return (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(lib)});`);
    eq([li.manifest, li.health], ['invalid', 'unverified'], 'a manifest naming a path outside the folder is not used');
    const q = await page.run(`const c = window.confirm; let q = ''; window.confirm = t => { q = t; return false; }; await restoreFrom(await host.backupRead(${dir}, ${JSON.stringify(lib)})); window.confirm = c; return q;`);
    ok(/its list of files can't be used \(it names a file outside the backup folder/.test(q), 'and the operator is told before restoring: ' + q.slice(0, 300));
  } finally { fs.writeFileSync(man, mk); }
  eq(sha(fs.readFileSync(file)), JSON.parse(fs.readFileSync(man, 'utf8')).library.sha256, 'the manifest still matches today\'s library');
});

test('backups 1.36: a picture changed in the library is backed up again, older backups call it updated (not damaged), files only go into a running backup, links are not read', async () => {
  const dir = JSON.stringify(BKDIR), day = await page.run(`return localDay();`), lib = `library-${day}.json`;
  await page.run(`await runBackup(true); return 1;`, 30000);
  // yesterday's backup, as a copy of today's (its manifest lists the picture as it is now)
  const old = 'library-2000-01-01.json';
  for (const [a, b] of [[lib, old], [lib + '.sha256', old + '.sha256'], [lib.replace(/\.json$/, '.manifest.json'), old.replace(/\.json$/, '.manifest.json')]]) fs.copyFileSync(path.join(BKDIR, a), path.join(BKDIR, b));
  try {
    // a picture edited in SanctuaryCue (stored again under the same id, as Studio, media replace and audio replace do)
    const id = await page.run(`const m = db.media.find(x => x.type === 'image'); const c = document.createElement('canvas'); c.width = 64; c.height = 64; c.getContext('2d').fillRect(0, 0, 32, 32);
      await idb.put(m.id, await new Promise(r => c.toBlob(r, 'image/png'))); return m.id;`);
    ok(JSON.parse(await page.run(`return localStorage.getItem('sanctuary-backup-changed');`))['media/' + id], 'the change is remembered for the next backup');
    const want = Buffer.from(await page.run(`return [...new Uint8Array(await (await idb.get(${JSON.stringify(id)})).arrayBuffer())];`));
    const r = await page.run(`await runBackup(true); return JSON.parse(localStorage.getItem('sanctuary-backup-last'));`, 60000);
    ok(r.ok && r.replaced >= 1 && !r.repaired, 'sent again, counted as replaced (not as damage repaired): ' + JSON.stringify(r));
    ok(want.equals(fs.readFileSync(path.join(BKDIR, 'media', id))), 'the backup folder has the edited picture');
    ok(!JSON.parse(await page.run(`return localStorage.getItem('sanctuary-backup-changed') || '{}';`))['media/' + id], 'and it is no longer waiting');
    // yesterday's backup lists the picture as it was: updated since, not damaged
    const li = await page.run(`return (await host.backupList(${dir})).find(b => b.name === ${JSON.stringify(old)});`);
    eq([li.health, li.damaged, li.replaced >= 1], ['complete', 0, true], 'the list says updated, not damaged');
    const v = await page.run(`return await host.backupVerify(${dir}, ${JSON.stringify(old)});`);
    ok(v.health === 'healthy' && !v.damaged.length && v.replaced.includes('media/' + id), 'checked before restoring: healthy, the picture replaced by a newer version: ' + JSON.stringify([v.health, v.damaged, v.replaced]));
    const q = await page.run(`const c = window.confirm; let q = ''; window.confirm = t => { q = t; return false; }; await restoreFrom(await host.backupRead(${dir}, ${JSON.stringify(old)})); window.confirm = c; return q;`);
    ok(/changed in your library after this backup: the newer version comes back/.test(q) && !/damaged/.test(q), 'the restore question says so: ' + q.slice(0, 300));
  } finally { for (const f of fs.readdirSync(BKDIR)) if (f.startsWith('library-2000-01-01')) fs.unlinkSync(path.join(BKDIR, f)); }
  // a file sent outside a backup, or for a transaction that isn't running: refused, nothing written
  const put = await page.run(`const b = new Uint8Array([1, 2, 3]);
    return [await host.backupPut(${dir}, 'media', 'stray-1', b), await host.backupPut(${dir}, 'media', 'stray-2', b, 'deadbeef00')];`);
  ok(put.every(x => x.error && /interrupted or replaced/.test(x.error)), 'refused: ' + JSON.stringify(put));
  ok(!fs.existsSync(path.join(BKDIR, 'media', 'stray-1')) && !fs.existsSync(path.join(BKDIR, 'media', 'stray-2')), 'nothing written');
  // a junction in the backup folder's media/ pointing elsewhere is never read through
  const outside = fs.mkdtempSync(path.join(PROFILE, 'outside-')); fs.writeFileSync(path.join(outside, 'x'), 'outside');
  fs.symlinkSync(outside, path.join(BKDIR, 'media', 'linky'), 'junction');
  try {
    eq(await page.run(`return await host.backupGet(${dir}, 'media', 'linky');`), null, 'not read');
    const scan = await page.run(`return await host.backupScan(${dir});`, 60000);
    ok(scan.links && scan.links.includes('media/linky'), 'the full check reports it: ' + JSON.stringify(scan.links));
  } finally { fs.unlinkSync(path.join(BKDIR, 'media', 'linky')); }
  // the last full check is shown in the Backups window and Diagnostics
  await page.run(`openBackups(); ${W(200)} document.querySelector('#bkScan').click(); ${W(4000)} document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return 1;`, 60000);
  const shown = await page.run(`openBackups(); ${W(200)} const t = document.querySelector('#bkFull').textContent; document.querySelectorAll('#modal [data-x]').forEach(b => b.click());
    const d = JSON.stringify((await diagSnapshot()).find(s => s.title === 'Library')); return [t, d];`);
  ok(/last fully checked .*all sound/.test(shown[0]) && /last fully checked/.test(shown[1]), 'shown: ' + shown.join(' | ').slice(0, 300));
});

test('schedule files are checked before opening, and cannot change prototypes', async () => {
  const r = await page.run(`const mk = json => new Blob([zipStore([{name: 'schedule.json', data: new TextEncoder().encode(json)}])]);
    const tryOpen = async json => { try { await openScheduleFile(mk(json)); return 'opened'; } catch (e) { return e.message; } finally { document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); } };
    const n0 = db.services.length, conf = window.confirm; window.confirm = () => true;   // 'replace the schedule with the same name'
    const bad = [await tryOpen('{"format":"sanctuarycue-schedule","version":1,"schedule":{"name":"Bad","items":"nope"}}'),
      await tryOpen('{"format":"sanctuarycue-schedule","version":9,"schedule":{"items":[]}}'), await tryOpen('{"format":"other"}'), await tryOpen('not json')];
    const n1 = db.services.length, cur = db.currentServiceId;
    const proto = title => '{"format":"sanctuarycue-schedule","version":1,"schedule":{"name":"Proto test","items":[{"id":"x","type":"song","songId":"pp1"}]},' +
      '"songs":[{"id":"pp1","title":"' + title + '","text":"x","__proto__":{"polluted":true}}],"themes":[{"id":"ppt","name":"T","__proto__":{"polluted":true}}]}';
    const o1 = await tryOpen(proto('Proto')), o2 = await tryOpen(proto('Proto 2'));
    const s = db.songs.find(x => x.id === 'pp1'), t = db.themes.find(x => x.id === 'ppt');
    const res = {bad, added: n1 - n0, o1, o2, title: s && s.title, protoOk: !!s && Object.getPrototypeOf(s) === Object.prototype && Object.getPrototypeOf(t) === Object.prototype && s.polluted === undefined && ({}).polluted === undefined};
    window.confirm = conf; db.songs = db.songs.filter(x => x.id !== 'pp1'); db.themes = db.themes.filter(x => x.id !== 'ppt'); db.services = db.services.filter(x => !/^Proto test/.test(x.name)); db.currentServiceId = cur; save(); renderAll();
    return res;`);
  ok(/items is not a list/.test(r.bad[0]) && /newer version/.test(r.bad[1]) && /not a SanctuaryCue schedule/.test(r.bad[2]) && /not a SanctuaryCue schedule/.test(r.bad[3]), 'bad schedule files refused: ' + JSON.stringify(r.bad));
  eq(r.added, 0, 'nothing added by the refused files');
  eq([r.o1, r.o2, r.title, r.protoOk], ['opened', 'opened', 'Proto 2', true], 'a file with __proto__ keys opens without changing any prototype');
});

test('Studio: design a graphic, save it to Media, make a matching set and edit it again', async () => {
  const r = await page.run(`ui.tab = 'media'; renderLeft(); document.querySelector('#dsBtn').click(); ${W(800)}
    const out = {open: dsOpen(), els: DS.d.els.length};
    DS.tool = 'qr'; dsPane(); document.querySelector('#dsQrIn').value = 'https://example.org/give'; document.querySelector('#dsQrAdd').click(); ${W(200)}
    out.qr = dsEl(DS.sel)?.t;
    const t = DS.d.els.find(e => e.role === 'title'); DS.sel = t.id; dsProps(); const ta = document.querySelector('#dpText'); ta.value = 'Advent'; ta.dispatchEvent(new Event('input'));
    document.querySelector('#dsName').value = 'Advent'; document.querySelector('#dsName').dispatchEvent(new Event('input'));
    document.querySelector('#dsSave').click(); for (let i = 0; i < 40 && !DS.d.mediaId; i++) ${W(100)}
    const m = mediaItem(DS.d.mediaId); out.saved = !!m && m.designId === DS.d.id && m.type === 'image'; out.size1 = (await idb.get(m.id)).size;
    document.querySelector('#dsSet').click(); ${W(300)}
    document.querySelectorAll('[data-mk]').forEach(c => c.checked = ['welcome', 'offering', 'lyrics'].includes(c.dataset.mk));
    document.querySelector('#msName').value = 'Advent'; document.querySelector('#modal [data-s]').click();
    for (let i = 0; i < 60 && !db.themes.some(x => x.name === 'Advent lyrics'); i++) ${W(100)}
    out.set = db.media.filter(x => (x.tags || []).includes('Advent')).map(x => x.name).sort();
    const th = db.themes.find(x => x.name === 'Advent lyrics'); out.theme = !!th && th.bg.kind === 'image' && !!mediaItem(th.bg.mediaId);
    const lyr = db.designs.find(x => x.setTag === 'Advent' && x.setKind === 'lyrics'); out.lyricsWords = lyr.els.filter(e => e.t === 'text' || e.t === 'qr').length;
    out.offeringTitle = db.designs.find(x => x.setTag === 'Advent' && x.setKind === 'offering').els.find(e => e.role === 'title').text;
    DS.dirty = false; await dsClose(); out.closed = !dsOpen();
    // edit again from Media: the same picture is updated
    editMediaInfo(m.id); ${W(200)} out.editBtn = !!document.querySelector('#miStudio'); document.querySelector('#miStudio').click(); ${W(800)}
    out.reopened = DS.d.mediaId === m.id && DS.d.els.some(e => e.t === 'qr');
    const t2 = DS.d.els.find(e => e.role === 'title'); dsChange(() => { t2.text = 'Advent Sunday'; t2.color = '#ff0000'; });
    await dsSaveNow(true); out.sameId = DS.d.mediaId === m.id; out.size2 = (await idb.get(m.id)).size; out.mediaCount = db.media.filter(x => x.designId === DS.d.id).length;
    await dsClose(); return out;`, 60000);
  eq([r.open, r.els, r.qr, r.saved], [true, 7, 'qr', true], 'Studio opens on a template; QR code added; saved as a picture');
  eq(r.set, ['Advent · Lyrics background', 'Advent · Offering', 'Advent · Welcome'], 'matching set in Media');
  eq([r.theme, r.lyricsWords, r.offeringTitle], [true, 0, 'Offering'], 'lyrics theme without words; titles changed');
  eq([r.closed, r.editBtn, r.reopened, r.sameId, r.mediaCount], [true, true, true, true, 1], 'edit again from Media updates the same picture');
  ok(r.size2 !== r.size1, 'the picture changed');
});

test('Scripture themes: one look for every passage, with the reference styled by the theme', async () => {
  const r = await page.run(`ui.tab = 'bible'; renderLeft(); ${W(300)} document.querySelector('#bLook').click(); ${W(400)}
    const out = {cards: document.querySelectorAll('#modal [data-sct]').length};
    document.querySelector('#modal [data-sct="sc-lectern"] .th').click(); ${W(200)}
    out.setting = db.settings.scriptureThemeId; out.added = db.themes.filter(t => t.id === 'sc-lectern').length;
    out.marked = document.querySelector('#modal .card2.sel')?.dataset.sct; document.querySelector('#modal [data-x]').click();
    out.side = document.querySelector('#bLook').textContent;
    const it = {id: uid(), type: 'scripture', ref: 'John 3:16', title: 'John 3:16', translation: 'kjv', verses: localPassage(await builtinKJV(), 'John 3:16')};
    svc().items.push(it); save(); renderService(); out.theme = itemTheme(it).name; goLive(it.id, 0); ${W(700)} return out;`);
  eq([r.cards, r.setting, r.added, r.marked, r.theme], [11, 'sc-lectern', 1, 'sc-lectern', 'Lectern'], 'Lectern chosen for all Scripture');
  ok(r.side.includes('Lectern'), 'the Scriptures tab shows the look: ' + r.side);
  const out = await output();
  const o = await out.run(`const b = document.querySelector('.layer.txt .box2'), f = b.firstChild;
    return {first: f.className || '', ref: f.textContent, color: getComputedStyle(f).color, caps: getComputedStyle(f).textTransform,
      bg: getComputedStyle(document.querySelector('.layer.bg .bgfill')).backgroundImage.slice(0, 15), text: b.textContent.includes('For God so loved')};`);
  out.close();
  eq(o, {first: 'ref', ref: 'John 3:16 (KJV)', color: 'rgb(217, 164, 65)', caps: 'uppercase', bg: 'linear-gradient', text: true}, 'reference above the words, gold caps, on the theme background');
  const back = await page.run(`useScriptureTheme('scripture'); svc().items.pop(); save(); renderService(); return theme(itemThemeId({type: 'scripture'})).id;`);
  eq(back, 'scripture', 'back to the original Scripture theme');
});

test('live cameras: a camera behind the words, framing that moves smoothly, and a missing camera that keeps trying', async () => {
  // Chromium's simulated camera (--use-fake-device-for-media-stream) stands in for a real one: no physical camera is used here
  const r = await page.run(`const devs = await camDevices();
    const c = {id: uid(), name: 'Pulpit', deviceId: devs[0].deviceId, devLabel: devs[0].label, w: 1280, h: 720, fps: 30, presets: [{id: 'p1', name: 'Close-up', z: 2, x: 0.5, y: 0}]};
    db.cameras.push(c); save(); camShowBox(); renderCamBox();
    document.querySelector('[data-csel="main"]').value = c.id; document.querySelector('[data-csel="main"]').dispatchEvent(new Event('change'));
    document.querySelector('[data-cp="main:p1"]').click();
    const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 0); ${W(2500)}
    return {devs: devs.length, frame: live.cams.main.frame, on: document.querySelector('[data-cp="main:p1"]').classList.contains('on'), sent: livePayload().cams.main.dev.name};`);
  eq([r.devs > 0, r.frame, r.on, r.sent], [true, {z: 2, x: 0.5, y: 0}, true, 'Pulpit'], 'camera and preset chosen for the Output');
  const out = await output();
  const o = await out.run(`const v = document.querySelector('.layer.bg .campic video');
    return {playing: !!v && !v.paused && v.videoWidth > 0, w: v && v.videoWidth, zoomed: !!v && v.style.transform.startsWith('scale(2)'), words: !!document.querySelector('.layer.txt .slidetext')};`);
  eq(o, {playing: true, w: 1280, zoomed: true, words: true}, 'the Output plays the camera at 720p, zoomed, with the words over it');
  await page.run(`setScreenCam('main', live.cams.main.camId, {z: 1, x: 0, y: 0}); ${W(500)} return 1;`);
  const o2 = await out.run(`const els = document.querySelectorAll('.layer.bg .campic'); return {pictures: els.length, transform: els[0].querySelector('video').style.transform};`);
  eq(o2, {pictures: 1, transform: 'scale(1) translate(0%, 0%)'}, 'a new framing moves the same picture instead of starting another');
  out.close();
  const miss = await page.run(`const d = document.createElement('div'); d.style.cssText = 'position:fixed;width:320px;height:180px;left:0;top:0'; document.body.appendChild(d);
    createStage(d, opMediaURL).render({bg: {kind: 'camera', deviceId: 'no-such-camera', name: 'Balcony'}, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}}); ${W(1500)}
    const p = d.querySelector('.campic'), res = {off: p.classList.contains('off'), note: p.innerText}; d.remove();
    setScreenCam('main', null); db.cameras = []; save(); renderCamBox(); return res;`);
  ok(miss.off && /Balcony: not connected · trying again/.test(miss.note), 'a missing camera says so and keeps trying: ' + miss.note);
});

test('camera pictures 1.36: a picture taken off the screen lets go of its video and feed (no pile-up after many cuts)', async () => {
  // the stress test (tests/stress.mjs) found every cut kept the old picture, its <video> and the live feed: thousands of
  // DOM nodes a minute and the window's memory growing by gigabytes an hour
  const r = await page.run(`const devs = await camDevices(), d = {deviceId: devs[0].deviceId, name: 'Cut test'};
    const host0 = document.createElement('div'); host0.style.cssText = 'position:fixed;left:0;top:0;width:64px;height:36px'; document.body.appendChild(host0);
    const w0 = camWaiters.size, gone = [];
    // (the app sweeps every 4 s; here after each cut, as if each picture had been on screen through one)
    let most = 0;
    for (let i = 0; i < 25; i++) { const p = camPicture(d, {label: false}); host0.replaceChildren(p); gone.push(p); ${W(120)} camSweep(); most = Math.max(most, camWaiters.size); }
    const kept = gone.pop();
    const never = camPicture(d, {label: false});   // made but never shown (a cut replaced before it showed)
    never.camMade = Date.now() - 16000;
    camSweep(); ${W(200)}
    const res = {before: w0, most, after: camWaiters.size, released: gone.filter(p => !p.video.srcObject).length, of: gone.length,
      keptPlays: !!kept.video.srcObject, neverReleased: !never.video.srcObject};
    host0.remove(); camSweep();
    // and the camera itself is let go (8 s after the last picture), so the next test starts with it closed
    const key = camKey(d); let t = 0; while (camFeeds.has(key) && t < 20000) { ${W(500)} t += 500; }
    res.feedClosed = !camFeeds.has(key); return res;`, 60000);
  ok(r.most <= r.before + 2, 'cuts do not pile up pictures: ' + JSON.stringify(r));
  eq([r.after <= r.before + 1, r.released, r.keptPlays, r.neverReleased, r.feedClosed], [true, r.of, true, true, true],
    'pictures taken off the screen (and one never shown) let go of their feed; the one on screen keeps playing; the camera is closed after');
});

test('outputs 1.37: an output with a camera layer shows the camera; closing it ends its process and its camera, and the Output keeps its picture', async () => {
  // Chromium's simulated camera, as in the live-camera test: no physical camera is used
  const id = await page.run(`const devs = await camDevices(); const c = {id: uid(), name: 'Overflow test cam', deviceId: devs[0].deviceId, devLabel: devs[0].label, w: 1280, h: 720, fps: 30, presets: []};
    db.cameras.push(c); save(); camShowBox(); renderCamBox();
    const s = document.querySelector('[data-csel="main"]'); s.value = c.id; s.dispatchEvent(new Event('change'));
    goLive(svc().items.find(i => i.type === 'song').id, 0); if (!screenOpen('output')) openScreen('output'); ${W(2500)}
    const o = outFromPreset('overflow', db.outputs); o.camera = 'main'; db.outputs.push(o); save(); syncScreens(); await host.displayAssign(o.id, 'window');
    await openOutputWin(o.id); ${W(3500)} return o.id;`);
  const s = await connect(u => u.includes('id=' + id));
  const v = await s.run(`for (let i = 0; i < 30 && !(document.querySelector('.layer.bg .campic video')?.videoWidth); i++) await new Promise(r => setTimeout(r, 200));
    const v = document.querySelector('.layer.bg .campic video'); return {playing: !!v && !v.paused && v.videoWidth > 0, bg: document.querySelector('.layer.bg').innerHTML.slice(0, 300)};`);
  ok(v.playing, 'the overflow output shows the Output\'s camera behind the words: ' + JSON.stringify(v) + ' ' + JSON.stringify(s.errors));
  // Chromium's video capture service must not stop when the output closes (it did now and then before the output
  // was asked to stop its cameras first; every window's cameras stop with it)
  await inMain(`(() => { globalThis.__capGone = []; process.mainModule.require('electron').app.on('child-process-gone', (_e, d) => globalThis.__capGone.push(d.name || d.type)); return 1; })()`);
  const pid = (await outWinsInfo()).find(w => w.url.includes(id)).pid; s.close();
  await page.run(`closeOutputWin(${JSON.stringify(id)}); ${W(2000)} return 1;`);
  const pids = await inMain(`(() => process.mainModule.require('electron').app.getAppMetrics().map(m => m.pid))()`);
  ok(!pids.includes(pid), 'its process (and the camera it had open) is gone');
  const out = await output();
  const t = await out.run(`const v = document.querySelector('.layer.bg .campic video'); const a = v && v.currentTime; await new Promise(r => setTimeout(r, 1500)); return {a, b: v && v.currentTime, w: v && v.videoWidth};`);
  out.close();
  ok(t.w > 0 && t.b > t.a, 'the Output\'s camera picture keeps moving: ' + JSON.stringify(t));
  await sleep(3000);
  eq(await inMain(`(() => globalThis.__capGone)()`), [], 'no helper process stopped (the video capture service among them)');
  eq(await page.run(`return (await camDevices()).length;`), 1, 'the camera is still listed');
  await page.run(`const s = document.querySelector('[data-csel="main"]'); s.value = ''; s.dispatchEvent(new Event('change')); db.cameras = db.cameras.filter(c => c.name !== 'Overflow test cam'); renderCamBox(); for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); save(); syncScreens(); ${W(800)} return 1;`);
});

test('live production: Preview and Program, take with a mix, the T-bar, black, previous, and the backup camera when one stops', async () => {
  // two simulated cameras (one device at two sizes) stand in for real ones
  await page.run(`const devs = await camDevices(), d = devs[0];
    db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 1280, h: 720, fps: 30, presets: [{id: 'p1', name: 'Close-up', z: 2, x: 0, y: 0}]},
                  {id: 'c2', name: 'Pulpit', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}];
    save(); live.prod = null; prodCmd({cmd: 'targets', targets: ['main']}); prodCmd({cmd: 'settings', tr: {mode: 'mix', ms: 400}, fallback: {mode: 'backup', backup: 'Pulpit'}});
    goLive(svc().items.find(i => i.type === 'song').id, 0); openProduction(); ${W(2500)} return 1;`);
  const prod = await connect(u => u.includes('view=prod'));
  // At its usual size (inside 800 px or more high) everything fits; a shorter window (a small screen) scrolls a little instead
  const fit = await prod.run(`${W(1200)} const f = document.querySelector('.pdfoot').getBoundingClientRect();
    return {inner: innerHeight, bottom: Math.round(f.bottom + scrollY), page: document.body.scrollHeight, mon: Math.round(document.querySelector('#pvScr').getBoundingClientRect().width)};`);
  ok(fit.inner >= 800 ? fit.bottom <= fit.inner + 1 && fit.mon >= 400 : fit.page >= fit.bottom && fit.mon >= 240, 'the Production window fits its window, or scrolls on a short screen: ' + JSON.stringify(fit));
  const tiles = await prod.run(`${W(1500)} return [...document.querySelectorAll('.pdcam')].map(t => t.innerText.replace(/\\s+/g, ' ').trim());`);
  ok(tiles.length === 2 && /1 Wide \d+ fps · 720p/.test(tiles[0]) && /2 Pulpit \d+ fps · 360p/.test(tiles[1]), 'the Production window lists both cameras with their frames a second and size: ' + tiles);
  // keys in the Production window: 1 = Preview, Enter = cut
  await prod.run(`for (const k of ['1', 'Enter']) document.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true})); ${W(600)} return 1;`);
  eq(await page.run(`return [live.prod.program, live.cams.main.camId, live.cams.main.tr.mode];`), ['c1', 'c1', 'cut'], 'keys 1 then Enter cut to camera 1');
  const out = await output();
  eq(await out.run(`${W(1500)} const v = document.querySelector('.layer.bg .campic video');
    for (let i = 0; i < 20 && v && v.videoWidth < 100; i++) ${W(250)}   // the simulated camera's first frames can be tiny while it starts
    return [!!v && v.videoWidth, !!document.querySelector('.layer.txt .slidetext')];`), [1280, true], 'the Output shows camera 1 under the words');
  // the T-bar lays the Preview camera over the Program, and taking it all the way makes it the Program
  await page.run(`prodCmd({cmd: 'preview', cam: '2'}); prodCmd({cmd: 'tbar', a: 0.4}); ${W(1200)} return 1;`);
  eq(await out.run(`const m = document.querySelector('.layer.bg .campic .cammix'); return [!!m, m && m.style.opacity, m && m.querySelector('video').videoWidth];`), [true, '0.4', 640], 'at 40% the Output shows camera 2 over camera 1');
  await page.run(`prodCmd({cmd: 'tbar', a: 1}); ${W(1500)} return 1;`);
  eq(await out.run(`const p = document.querySelectorAll('.layer.bg .campic'); return [p.length, p[0].querySelector('video').videoWidth, !!p[0].querySelector('.cammix')];`), [1, 640, false], 'all the way down: camera 2 alone');
  // Auto takes with the chosen mix; Previous goes back; black and freeze
  const r = await page.run(`prodCmd({cmd: 'preset', cam: 'Wide', preset: 'Close-up'}); prodCmd({cmd: 'auto', cam: '1'}); const a = [live.prod.program, live.cams.main.tr, live.cams.main.frame];
    ${W(800)} prodCmd({cmd: 'previous'}); const b = live.prod.program; prodCmd({cmd: 'black'}); const c = livePayload().cams.main.black; ${W(500)}
    return {a, b, c};`);
  eq(r, {a: ['c1', {mode: 'mix', ms: 400}, {z: 2, x: 0, y: 0}], b: 'c2', c: true}, 'Auto mixes to camera 1 framed close; Previous goes back; Black');
  eq(await out.run(`${W(800)} return document.querySelector('.layer.blk .blackL').style.opacity;`), '1', 'fade to black blanks the Output');
  await page.run(`prodCmd({cmd: 'black'}); prodCmd({cmd: 'cut', cam: '1'}); ${W(2500)} return 1;`);
  // the Program camera stops: the backup camera takes over and the Production window says so
  const f = await page.run(`camFeeds.get(camKey(camDev(camById('c1')))).stream.getVideoTracks().forEach(t => t.stop()); ${W(5000)}
    return [live.prod.program, live.prod.failed, live.cams.main.camId];`);
  eq(f, ['c2', 'c1', 'c2'], 'camera 1 stopped: the backup camera (Pulpit) is on the Program');
  ok(/Wide stopped/.test(await prod.run(`return document.querySelector('#pdStatus').textContent;`)), 'the Production window shows which camera stopped');
  // the Companion / Stream Deck commands reach the same controls
  await page.run(`remoteCmd({cmd: 'camPreview', cam: '1'}); remoteCmd({cmd: 'camPreset', cam: 'Pulpit', preset: 'full'}); remoteCmd({cmd: 'camFreeze', on: '1'}); return 1;`);
  eq(await page.run(`return [live.prod.preview, live.prod.freeze, live.cams.main.freeze];`), ['c1', true, true], 'control-link commands: preview, preset, freeze');
  out.close(); prod.close();
  await page.run(`winByName['sanctuary-prod'] && winByName['sanctuary-prod'].close(); live.prod = null; db.settings.prod = undefined; live.cams = {}; db.cameras = []; save(); broadcast(); return 1;`);
});

test('layouts and scenes: picture in picture, camera over the slides, a scene with its lower third, and lower-third looks', async () => {
  const top = 'body > .host > .stage';   // the screen's own stage (a layout's slide box holds a small stage of its own)
  await page.run(`const d = (await camDevices())[0];
    db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 1280, h: 720, fps: 30, presets: [{id: 'p1', name: 'Close-up', z: 2, x: 0, y: 0}]},
                  {id: 'c2', name: 'Pulpit', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}];
    const pip = layStart('pip'), cs = layStart('camslide'); pip.id = 'L1'; cs.id = 'L2'; db.layouts = [pip, cs];
    db.scenes = [{id: 's1', name: 'Sermon', src: 'c1', frame: {z: 2, x: 0, y: 0}, tr: 'cut', lt: {l1: 'Pastor Sam Lee', l2: 'Lead Pastor'}, ltSecs: 0}];
    db.settings.ltStyle = {look: 'tag', anim: 'rise'}; save();
    goLive(svc().items.find(i => i.type === 'song').id, 0); setScreenCam('main', 'L1'); ${W(2500)} return 1;`);
  const out = await output();
  const o = await out.run(`${W(1500)} const lp = document.querySelector('${top} > .layer.bg .laypic'), bx = lp && lp.querySelector('.laybox');
    return {back: lp && lp.querySelector('.layback video').videoWidth, box: bx && bx.querySelector('video').videoWidth, left: bx && bx.style.left, words: !!document.querySelector('${top} > .layer.txt .slidetext')};`);
  eq(o, {back: 1280, box: 640, left: '66%', words: true}, 'picture in picture: camera 1 full, camera 2 in the corner, words over both');
  await page.run(`db.layouts[0].boxes[0].x = .04; db.layouts[0].boxes[0].r = 40; broadcast(); ${W(600)} return 1;`);
  eq(await out.run(`const ls = document.querySelectorAll('${top} > .layer.bg .laypic'), bx = ls[0].querySelector('.laybox'); return [ls.length, bx.style.left, bx.style.borderRadius];`), [1, '4%', '40px'],
    'moving a box changes the same picture (no new one)');
  await page.run(`setScreenCam('main', 'L2'); ${W(2500)} return 1;`);
  const c = await out.run(`const box = document.querySelector('${top} > .layer.bg .laypic .layback .slidetext');
    return {own: document.querySelector('${top} > .layer.txt').children.length, inBox: box && box.innerText.split('\\n')[0], cam: document.querySelector('${top} > .layer.bg .laybox video').videoWidth};`);
  ok(c.own === 0 && /Amazing grace/.test(c.inBox) && c.cam === 1280, 'camera over the slides: the words are drawn in the slide, with the camera on top: ' + JSON.stringify(c));
  // a scene: on Preview with its framing (the Program camera stays as it is), then taken with its lower third
  const sc = await page.run(`setScreenCam('main', null); live.prod = null; prodCmd({cmd: 'targets', targets: ['main']}); prodCmd({cmd: 'cut', cam: 'c1'});
    prodCmd({cmd: 'scene', scene: 'Sermon'}); const a = [live.prod.preview, live.prod.pvFrames.c1, live.cams.main.frame];
    remoteCmd({cmd: 'camScene', n: '1', go: '1'}); ${W(1500)} return {a, frame: live.cams.main.frame, lt: live.lt && live.lt.l1};`);
  eq(sc, {a: ['c1', {z: 2, x: 0, y: 0}, null], frame: {z: 2, x: 0, y: 0}, lt: 'Pastor Sam Lee'}, 'a scene waits on Preview without moving the Program, then goes live with its lower third');
  eq(await out.run(`${W(800)} const b = document.querySelector('${top} > .layer.lt3 .ltbox'); return [b && b.className, b && b.innerText.split('\\n')[0]];`), ['ltbox lt-left look-tag', 'Pastor Sam Lee'], 'the lower third has the chosen look');
  // the layout editor shows the layout with a box to drag
  const ed = await page.run(`const m = openLayouts('L1'); ${W(800)} const r = [m.querySelectorAll('.layol').length, m.querySelector('#lyName').value, m.querySelectorAll('#lyHost .laybox').length]; $('#modal').classList.remove('open'); return r;`);
  eq(ed, [1, 'Picture in picture', 1], 'the layout editor shows the layout and its box');
  out.close();
  await page.run(`ltHide(); live.prod = null; db.settings.prod = undefined; delete db.settings.ltStyle; live.cams = {}; db.cameras = []; db.layouts = []; db.scenes = []; save(); broadcast(); return 1;`);
});

test('Production window: the camera names are never cut off, at the usual window sizes (1.42)', async () => {
  await page.run(`const d = (await camDevices())[0]; db.cameras = ['Net st1', 'Net st2', 'A very long camera name for the balcony', 'Local'].map((name, i) => ({id: 'c' + i, name, deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}));
    live.prod = null; prodCmd({cmd: 'targets', targets: ['stream']}); prodCmd({cmd: 'cut', cam: 'c0'}); openProduction(); ${W(2500)} return 1;`);
  const pr = await connect(u => u.includes('view=prod'));
  for (const [w, h] of [[1426, 862], [1280, 720], [1366, 768], [1440, 900], [1920, 1080]]) {
    await pr.call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    const r = await pr.run(`${W(700)} const T = [...document.querySelectorAll('.pdcam')]; return {n: T.length, whole: T.every(t => { const a = t.getBoundingClientRect(), n = t.querySelector('.pdcn'), b = n.getBoundingClientRect(); return b.bottom <= a.bottom && b.height >= 24 && b.bottom <= innerHeight && n.scrollWidth <= n.clientWidth; }), foot: Math.round(document.querySelector('.pdfoot').getBoundingClientRect().bottom) <= h, mon: document.querySelector('#pvScr').getBoundingClientRect().width >= 300};`.replace('<= h,', `<= ${h},`));
    eq(r, { n: 4, whole: true, foot: true, mon: true }, `${w}×${h}`); }
  pr.close(); await page.run(`winByName['sanctuary-prod'] && winByName['sanctuary-prod'].close(); live.prod = null; db.settings.prod = undefined; live.cams = {}; db.cameras = []; save(); broadcast(); return 1;`);
});

test('sound mixer 1.42: gain, channels, balance, equalizer, compressor, gate, limiter, room and headphones, all measured in the finished sound', async () => {
  await page.run(`await mxDevices(); const ai = mxInputs(); db.settings.mix = undefined; live.mixSolo = []; live.prod = null; privacySet(false);
    openWin('stream', 'sanctuary-stream', 'width=640,height=360'); ${W(2500)} mixCmd({op: 'add', deviceId: ai[0].deviceId, label: ai[0].label, set: {name: 'Desk'}}); return 1;`);
  // the simulated input plays 440 Hz at -12 dB. m() waits for the change to settle (levels cover the last 170 ms)
  const m = async (js = '') => page.run(`const id = mixCfg().sources[0].id, set = (field, value) => mixCmd({op: 'set', id, field, value}); ${js} ${W(900)} const M = diag.meters, b = M.bus; return {src: M.lv[id], st: M.st[id], s: M.s[id], L: b.stream.l, R: b.stream.r, a: b.stream.a, gr: b.stream.gr, room: b.room, mon: b.mon};`);
  const near = (v, w, t, by = .7) => ok(Math.abs(v - w) <= by, `${t}: ${v} (expected ${w})`);
  let r = await m(W(1500)); near(r.src, -12, 'as it comes'); near(r.a, -15, 'average of a tone'); eq(r.st, 'ok');
  r = await m(`set('trim', 6);`); near(r.s.l, -6, 'input gain'); near(r.L, -6, 'input gain, stream'); r = await m(`set('trim', 0); set('pan', -100);`); ok(r.L > -13 && r.R <= -58, 'balance to the left: ' + [r.L, r.R]);
  r = await m(`set('pan', 0); set('eq.b', [{}, {f: 440, g: -12, q: 1}, {}, {}]); set('eq.on', true);`); near(r.L, -24, 'equalizer takes 12 dB out at 440 Hz'); near(r.s.l, -12, '…after the input meter');
  r = await m(`set('eq.on', false); set('cut', 400); set('ch', 'l');`); ok(r.L < -13.5 && r.L > -17, 'low cut at 400 Hz lowers 440 Hz a little: ' + r.L); r = await m(`set('cut', 0);`); near(r.L, -12, 'left channel only, in the middle'); near(r.R, r.L, 'both sides');
  r = await m(`set('comp.th', -24); set('comp.ratio', 4); set('comp.on', true); ${W(600)}`); near(r.L, -21, 'compressor 4:1 from -24 dB', 1.2); near(r.s.gr, 9, 'and says how much it turns down', 1.2);
  r = await m(`set('comp.on', false); set('gate.th', -6); set('gate.range', -30); set('gate.on', true); ${W(1200)}`); near(r.L, -42, 'noise gate shut', 2); r = await m(`set('gate.th', -30);`); near(r.L, -12, 'noise gate open');
  r = await m(`set('gate.on', false); mixCmd({op: 'master', field: 'gain', value: 12}); mixCmd({op: 'master', field: 'lim.ceil', value: -9}); mixCmd({op: 'master', field: 'lim.on', value: true});`); ok(r.L <= -8.9 && r.L > -10.5 && r.gr > 6, 'limiter holds the mix at -9 dB: ' + [r.L, r.gr]);
  // its own mix for the room: independent of the stream, also under privacy
  r = await m(`mixCmd({op: 'master', field: 'gain', value: 0}); mixCmd({op: 'master', field: 'lim.on', value: false}); mixCmd({op: 'room', field: 'on', value: true}); mixCmd({op: 'room', field: 'sink', value: mxOutputs()[0] ? mxOutputs()[0].deviceId : ''}); mixCmd({op: 'room', field: 'label', value: mxOutputs()[0] ? mxOutputs()[0].label : ''}); set('room', true); set('stream', false);`);
  ok(r.L <= -59 && r.room && r.room.l > -13, 'only in the room: ' + JSON.stringify([r.L, r.room])); r = await m(`set('stream', true); privacySet(true);`); ok(r.L <= -59 && r.room.l > -13, 'privacy mutes the stream, not the room: ' + JSON.stringify([r.L, r.room]));
  // solo goes to the headphones only
  r = await m(`privacySet(false); set('mute', true); const o = mxOutputs().at(-1); if (o) { mixCmd({op: 'mon', field: 'label', value: o.label}); mixCmd({op: 'mon', field: 'sink', value: o.deviceId}); mixCmd({op: 'mon', field: 'gain', value: 0}); mixCmd({op: 'solo', id}); } ${W(500)}`); ok(r.L <= -59, 'still muted on the stream'); if (r.mon) ok(r.mon.l > -13, 'solo is heard before the level: ' + JSON.stringify(r.mon));
  // two sources of one device share one capture; the same channel twice is refused
  const st = await connect(u => u.includes('view=stream')); r = await page.run(`const s = mixCfg().sources[0], n = v => mixCfg().sources.length; mixCmd({op: 'solo', id: s.id, value: false}); mixCmd({op: 'mon', field: 'sink', value: ''}); mixCmd({op: 'room', field: 'on', value: false}); mixCmd({op: 'set', id: s.id, field: 'mute', value: false}); const why = mixCmd({op: 'add', deviceId: s.deviceId, label: 'again', set: {ch: 'st'}}), a = n(); mixCmd({op: 'add', deviceId: s.deviceId, label: s.label, set: {name: 'Band', ch: 'r'}}); ${W(1500)} return [/already brings/.test(why), a, n()];`); eq(r, [true, 1, 2]);
  eq(await st.run(`return [SND.cap.size, SND.src.size, Object.keys(SND.out)];`), [1, 2, []], 'one capture, and nothing left of the room and the headphones');
  // the device goes away and comes back by itself
  await st.run(`const t = [...SND.cap.values()][0].stream.getAudioTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); return 1;`); eq(await st.run(`return SND.cap.size;`), 0, 'let go'); r = await m(W(2800)); eq(r.st, 'ok', 'opened again'); near(r.s.l, -12, 'and heard again');
  st.close();
});

test('sound mixer 1.42: the window, presets, record and listen, the guide for a new source, and what the checks say', async () => {
  await page.run(`await mxDevices(); const ai = mxInputs(); db.settings.mix = undefined; live.mixSolo = []; openWin('stream', 'sanctuary-stream', 'width=640,height=360'); ${W(2000)} mixCmd({op: 'add', deviceId: ai[0].deviceId, label: ai[0].label, set: {name: 'Desk', ch: 'l'}}); mixCmd({op: 'add', deviceId: ai[0].deviceId, label: ai[0].label, set: {name: 'Band', ch: 'r'}}); ${W(1200)} return 1;`);
  let r = await page.run(`await openMixer(); const s = mixCfg().sources; ${W(400)} const f = document.querySelector('[data-mx="' + s[0].id + '"] [data-a=gain]'); f.value = -20; f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change')); const g = mixCfg().sources[0].gain; mixPresetSave('Quiet'); mixCmd({op: 'set', id: s[0].id, field: 'gain', value: 3}); const ok1 = mixPresetUse('quiet'); ${W(300)}
    return {n: document.querySelectorAll('#mxStrips [data-mx]').length, g, ok1, back: mixCfg().sources[0].gain, sel: document.querySelector('#mxPre').selectedOptions[0].textContent, wide: document.querySelector('#modal .card').scrollWidth <= document.querySelector('#modal .card').clientWidth, no: mixPresetUse('nothing')};`);
  eq(r, { n: 3, g: -20, ok1: true, back: -20, sel: 'Quiet', wide: true, no: false });
  r = await page.run(`const play = HTMLMediaElement.prototype.play; let got = 0; HTMLMediaElement.prototype.play = function () { got = 1; setTimeout(() => this.onended && this.onended(), 50); return Promise.resolve(); }; document.querySelector('#mxTest').click(); for (let i = 0; i < 130 && !got; i++) ${W(100)} ${W(200)} HTMLMediaElement.prototype.play = play; return [got, document.querySelector('#mxTest').disabled];`); eq(r, [1, false], 'eight seconds of the mix came back and were played');
  // the guide: choose, channels, level, listen, add
  const step = () => page.run(`document.querySelector('#awN').click(); ${W(1500)} return [document.querySelector('.steps .now').textContent, document.querySelector('#awB').innerText];`);
  r = await page.run(`await openAudioWizard(); const no = document.querySelector('#awN').disabled; document.querySelectorAll('[name=awD]')[1].click(); return [no, document.querySelectorAll('[name=awD]').length >= 2, document.querySelector('#awN').disabled];`); eq(r, [true, true, false]);
  r = await step(); ok(r[0] === 'Channels' && /Both sides have sound/.test(r[1]), r.join(' | ')); r = await step(); ok(r[0] === 'Level' && /✓ Good level \(-1[12] dB\)/.test(r[1]), r.join(' | ')); r = await step(); ok(r[0] === 'Listen' && await page.run(`return !!AW.st;`), r[0]); r = await step(); ok(r[0] === 'Add' && !(await page.run(`return !!AW.st;`)), 'the guide lets go of the device');
  r = await page.run(`document.querySelector('#awNm').value = 'Pulpit'; document.querySelector('#awFor').value = 'speech'; document.querySelector('#awN').click(); ${W(1500)} const s = mixCfg().sources.at(-1); return [s.name, s.cut, s.eq.on, s.comp.on, mixCfg().sources.length, !!document.querySelector('#mxDet #mxNm') && document.querySelector('#mxNm').value];`); eq(r, ['Pulpit', 90, true, true, 3, 'Pulpit']);
  await page.run(`await openAudioWizard(); document.querySelectorAll('[name=awD]')[0].click(); await openAudioWizard(1); document.querySelector('#modal [data-x]').click(); return 1;`); eq(await page.run(`${W(300)} return !!AW.st;`), false, 'closed: the device is let go');
  // the checks: what is heard, what isn't there, a loop
  r = await page.run(`const g = async () => (await audioChecks()).map(x => x.lvl + ' ' + x.text); const a = await g(); mixCmd({op: 'dev', id: mixCfg().sources[2].id, deviceId: 'gone', label: 'Old desk'}); mixCfg().sources[1].label = 'Stereo Mix'; mixCmd({op: 'sink', value: mxOutputs()[0] ? mxOutputs()[0].deviceId : 'x', label: 'Speakers'}); ${W(1200)} const b = await g(); return [a, b, (await preflight(true)).items.some(x => /Old desk/.test(x.text)), (await streamReady()).some(x => /Old desk/.test(x.text))];`);
  ok(r[0].length === 3 && r[0].every(x => /^ok .*is heard/.test(x)), 'all heard: ' + r[0]); ok(r[1].some(x => /^bad .*“Pulpit” \(Old desk\) is not connected/.test(x)) && r[1].some(x => /^bad .*round and round/.test(x)), r[1].join(' | ')); eq(r.slice(2), [true, true]);
  await page.run(`document.querySelector('#modal').classList.remove('open'); winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); db.settings.mix = undefined; db.mixPresets = []; live.mixSolo = []; save(); broadcast(); return 1;`);
});

test('sound mixer 1.46.1: a device that never answers, is away for long, or comes back; Windows’ sound stopped; settings and presets changed quickly; nothing left behind', async () => {
  await page.run(`await mxDevices(); const ai = mxInputs(); db.settings.mix = undefined; db.mixPresets = []; live.mixSolo = []; live.prod = null; privacySet(false); streamBlack(false); openWin('stream', 'sanctuary-stream', 'width=640,height=360'); ${W(2500)} mixCmd({op: 'add', deviceId: ai[0].deviceId, label: ai[0].label, set: {name: 'Desk'}}); ${W(1500)} return 1;`);
  const st = await connect(u => u.includes('view=stream')), m = async (js = '') => page.run(`const id = mixCfg().sources[0].id, set = (field, value) => mixCmd({op: 'set', id, field, value}); ${js} ${W(900)} const M = diag.meters; return {st: M.st[id], src: M.lv[id], L: M.bus.stream.l, clip: !!M.bus.stream.clip};`);
  let r = await m(); eq(r.st, 'ok', 'heard to begin with'); ok(r.L > -13, 'level ' + r.L);
  // Windows' sound stops for longer than one try: asked again until it runs
  await st.run(`const c = SND.ctx, real = c.resume.bind(c); let no = 2; c.resume = () => no-- > 0 ? Promise.reject(new Error('away')) : real(); await c.suspend(); return 1;`); r = await st.run(`for (let i = 0; i < 120 && SND.ctx.state !== 'running'; i++) ${W(100)} delete SND.ctx.resume; return SND.ctx.state;`, 20000); eq(r, 'running', 'running again after two failed tries'); r = await m(); ok(r.L > -13, 'and heard: ' + r.L);
  // unplugged, and gone for a while: tried every few seconds, one try at a time; then back in another socket
  await st.run(`const md = navigator.mediaDevices, G = window.__g = {real: md.getUserMedia.bind(md), en: md.enumerateDevices.bind(md), tries: 0, now: 0, most: 0}; md.getUserMedia = async () => { G.tries++; G.now++; G.most = Math.max(G.most, G.now); await new Promise(r => setTimeout(r, 200)); G.now--; const e = new Error('gone'); e.name = 'NotFoundError'; throw e; }; const t = [...SND.cap.values()][0].stream.getAudioTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); return 1;`);
  for (let i = 0; i < 4; i++) await st.run(`navigator.mediaDevices.dispatchEvent(new Event('devicechange')); ${W(500)} return 1;`); r = await m(W(7000)); ok(r.st !== 'ok' && r.L <= -59, 'away: ' + JSON.stringify(r)); r = await st.run(`return [__g.most, __g.tries >= 2 && __g.tries <= 8, SND.cap.size];`); eq(r, [1, true, 1], 'one try at a time');
  await st.run(`const md = navigator.mediaDevices; delete md.getUserMedia; md.dispatchEvent(new Event('devicechange')); return 1;`); r = await m(W(5500)); eq(r.st, 'ok', 'back'); ok(r.L > -13, 'and heard: ' + r.L);
  // a driver that never answers does not hold the source for ever, and what it gives later is let go of
  await st.run(`const md = navigator.mediaDevices, real = md.getUserMedia.bind(md); window.__late = null; md.getUserMedia = o => { delete md.getUserMedia; return new Promise(ok => { window.__late = async () => { const s = await real(o); ok(s); await new Promise(r => setTimeout(r, 200)); return s.getTracks().every(t => t.readyState === 'ended'); }; }); }; const t = [...SND.cap.values()][0].stream.getAudioTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); return 1;`);
  r = await st.run(`for (let i = 0; i < 260 && !([...SND.cap.values()][0]?.state === 'ok'); i++) ${W(100)} return [...SND.cap.values()].map(k => k.state);`, 30000); eq(r, ['ok'], 'opened after the driver did not answer'); eq(await st.run(`return await __late();`), true, 'a late answer is let go of');
  // presets and settings changed as fast as someone can click: one capture, one source, no parts left over
  r = await page.run(`const id = mixCfg().sources[0].id, set = (f, v) => mixCmd({op: 'set', id, field: f, value: v}); mixPresetSave('Plain'); for (const [f, v] of [['eq.b', [{f: 100, g: -3}, {}, {}, {}]], ['eq.on', true], ['gate.th', -50], ['gate.on', true], ['comp.on', true], ['cut', 90], ['delay', 60]]) set(f, v); mixPresetSave('Full'); for (let i = 0; i < 40; i++) { mixPresetUse(i % 2 ? 'Plain' : 'Full'); ${W(30)} } mixPresetUse('Plain'); return 1;`); r = await m(W(800)); ok(r.st === 'ok' && r.L > -13, 'still heard: ' + JSON.stringify(r)); eq(await st.run(`return [SND.cap.size, SND.src.size, [...SND.src.values()].filter(e => e.old).length];`), [1, 1, 0], 'nothing left over');
  // too loud is said; Privacy Lock and livestream black with the mixer: silent for privacy, and the settings are as they were after it
  r = await m(`mixCmd({op: 'master', field: 'gain', value: 12}); set('trim', 6);`); ok(r.L >= -.1, 'as loud as it goes: ' + r.L); r = await m(`set('trim', 0); mixCmd({op: 'master', field: 'gain', value: 0}); privacyLockSet(true);`); ok(r.L <= -59, 'Privacy Lock: silent: ' + r.L); r = await m(`set('gain', 3); mixPresetUse('Full');`); ok(r.L <= -59, 'and stays silent whatever is changed: ' + r.L); r = await m(`mixPresetUse('Plain'); privacyLockSet(false); privacySet(false);`); ok(r.L > -13, 'heard again: ' + r.L);
  st.close(); await page.run(`winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); db.settings.mix = undefined; db.mixPresets = []; live.mixSolo = []; save(); broadcast(); return 1;`);
});

test('stream sound, privacy and recording: meters, level, follows a camera, privacy screen and mute, a recording written as it goes', async () => {
  await page.run(`const d = (await camDevices())[0]; db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []},
      {id: 'c2', name: 'Pulpit', deviceId: d.deviceId, devLabel: d.label, w: 320, h: 180, fps: 30, presets: []}];
    const ai = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'audioinput' && x.deviceId !== 'default' && x.deviceId !== 'communications');
    db.settings.mix = undefined; mixCmd({op: 'add', deviceId: ai[0].deviceId, label: 'Soundboard'}); mixCmd({op: 'add', deviceId: ai[1].deviceId, label: 'Pulpit mic'});
    mixCmd({op: 'set', id: mixCfg().sources[1].id, field: 'follow', value: 'c2'});
    live.prod = null; prodCmd({cmd: 'targets', targets: ['stream']}); prodCmd({cmd: 'cut', cam: 'c1'}); goLive(svc().items.find(i => i.type === 'song').id, 0);
    openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(4000)} return 1;`);
  // meters come from the Stream window, where the sound is mixed
  const meters = `new Promise(r => { const f = e => { if (e.data && e.data.type === 'meters') { bc.removeEventListener('message', f); r(e.data.lv); } }; bc.addEventListener('message', f); })`;
  const lv = () => page.run(`${W(900)} const lv = await ${meters}, [a, b] = mixCfg().sources.map(s => lv[s.id]); return [a, b, lv.master];`);
  eq(await lv(), [-12, -60, -12], 'the soundboard is heard at -12 dB; the pulpit mic follows camera 2, which is not on the stream');
  await page.run(`prodCmd({cmd: 'cut', cam: 'c2'}); mixCmd({op: 'set', id: mixCfg().sources[0].id, field: 'gain', value: -6}); return 1;`);
  const b = await lv(); ok(b[0] === -18 && b[1] === -12 && b[2] > -19 && b[2] < -6, 'camera 2 on the stream brings its mic in; the soundboard 6 dB down: ' + b);
  // privacy: the stream shows the privacy screen and goes quiet, the room's Output carries on
  const stream = await connect(u => u.includes('view=stream'));
  await page.run(`privCfg().text = 'Back soon'; privacySet(true); ${W(1200)} return 1;`);
  eq(await stream.run(`return [document.querySelector('body > .host > .stage > .layer.txt').innerText.trim(), !!document.querySelector('body > .host > .stage > .layer.bg .campic')];`), ['Back soon', false], 'privacy: the Stream window shows the privacy screen, no camera');
  eq((await lv())[2], -60, 'privacy mutes the stream');
  eq(await page.run(`return [document.querySelector('#csPriv').textContent, livePayload().privacy && livePayload().privacy.text];`), ['🔒 Privacy ON', 'Back soon'], 'the main window shows privacy is on');
  await page.run(`privacySet(false); ${W(500)} return 1;`);
  // recording: written to the file while it records (MKV), stopped cleanly, with sound and picture
  const r = await page.run(`const a = await host.recStart(); ${W(3500)} const mid = await host.recState(); ${W(1000)} await host.recStop(); ${W(2500)} return {a, mid: mid.bytes, last: (await host.recState()).last};`);
  ok(r.a.ok && r.mid > 20000 && r.last && r.last.bytes > r.mid, 'the recording grows while it records and is saved: ' + JSON.stringify(r));
  let files = fs.readdirSync(RECDIR); for (let i = 0; i < 20 && files.length !== 1; i++) { await sleep(500); files = fs.readdirSync(RECDIR); }   // (with FFmpeg, the MKV becomes an MP4)
  ok(files.length === 1 && /^SanctuaryCue \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.(mkv|mp4)$/.test(files[0]), 'one recording in the recordings folder: ' + files);
  const head = fs.readFileSync(path.join(RECDIR, files[0])).subarray(0, 12);
  ok(head.readUInt32BE(0) === 0x1a45dfa3 || head.toString('latin1', 4, 8) === 'ftyp', 'it is a real MKV or MP4 file');
  stream.close();
  await page.run(`winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); live.prod = null; db.settings.prod = undefined; db.settings.mix = undefined; live.cams = {}; db.cameras = []; save(); broadcast(); return 1;`);
});

test('network camera (SRT through FFmpeg): an encrypted passphrase, a wrong one refused, every frame shown, diagnostics', async () => {
  let ff = null; try { ff = execFileSync('where.exe', ['ffmpeg'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim(); } catch {}
  if (!ff) { console.log('    (skipped: FFmpeg is not installed on this computer)'); return; }
  const port = 20000 + Math.floor(Math.random() * 5000), PASS = 'test-pass-' + Math.random().toString(36).slice(2, 10); SECRETS_USED.push(PASS);
  const src = spawn(ff, ['-hide_banner', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-g', '30',
    '-f', 'mpegts', `srt://127.0.0.1:${port}?mode=listener&passphrase=${PASS}`], { stdio: 'ignore', windowsHide: true });
  try {
    const until = (cond, s) => `for (let i = 0; i < ${s * 4}; i++) { if (${cond}) break; ${W(250)} }`;
    await page.run(`db.cameras = [{id: 'n1', net: true, name: 'Balcony', deviceId: 'net:n1', url: 'srt://127.0.0.1:${port}', user: '', transport: 'tcp', w: 1280, h: 720, fps: 30, presets: []}];
      save(); broadcast(); await host.netcamPass('n1', 'wrong-pass-123'); const p = camPicture(camDev(db.cameras[0]), {}); p.id = 'netpic'; p.style.cssText = 'position:fixed;right:0;bottom:0;width:320px;height:180px'; document.body.appendChild(p); return 1;`);
    const bad = await page.run(`${until("(netStates.get('n1') || {}).state === 'error'", 20)} return [netStates.get('n1'), document.querySelector('#netpic .camnote').textContent];`);
    ok(bad[0] && bad[0].state === 'error' && /passphrase is wrong/.test(bad[0].error) && /Balcony/.test(bad[1]), 'a wrong passphrase gets no picture, and says so: ' + JSON.stringify(bad));
    const good = await page.run(`await host.netcamPass('n1', '${PASS}'); ${until("(netStates.get('n1') || {}).state === 'live'", 25)} ${W(2500)}
      const v = document.querySelector('#netpic video'); let n = 0; const f = () => { n++; v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); ${W(2000)}
      return {st: netStates.get('n1').state, w: v.videoWidth, h: v.videoHeight, shown: n / 2, health: camHealth(camDev(db.cameras[0])).state, note: document.querySelector('#netpic .camnote').textContent};`);
    ok(good.st === 'live' && good.w === 1280 && good.h === 720 && good.shown >= 24 && good.health === 'live' && !good.note, 'the right passphrase: 1280 × 720 at about 30 frames a second: ' + JSON.stringify(good));
    const d = await page.run(`const S = await diagSnapshot(); return S.find(s => s.title === 'Cameras').rows.map(r => r.join(' ')).join(' | ');`);
    ok(/Balcony/.test(d) && /receiving \d+ fps/.test(d), 'diagnostics shows the network camera receiving: ' + d);
    const secrets = fs.readFileSync(path.join(PROFILE, 'netcam-secrets.json'), 'utf8');
    ok(!secrets.includes(PASS) && JSON.parse(secrets).n1, 'the passphrase is stored encrypted');
    const logs = fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
    ok(/network camera Balcony: receiving/.test(logs) && !logs.includes(PASS) && !logs.includes('wrong-pass-123'), 'the log tells the story without the passphrase');
    eq(await page.run(`return !!(await host.netcamHasPass('n1')) && !JSON.stringify(db).includes('${PASS}');`), true, 'the schedule data never holds the passphrase');
  } finally {
    src.kill();
    await page.run(`document.querySelector('#netpic')?.remove(); await host.netcamPass('n1', ''); db.cameras = []; save(); broadcast(); return 1;`);
  }
});

test('network cameras recover: FFmpeg that cannot start, a picture that freezes, and no listeners piling up', async () => {
  let ff = null; try { ff = execFileSync('where.exe', ['ffmpeg'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim(); } catch {}
  if (!ff) { console.log('    (skipped: FFmpeg is not installed on this computer)'); return; }
  // a camera on a small web server that sends pictures for a moment, then nothing, keeping the connection open
  const jpg = path.join(PROFILE, 'frame.jpg');
  execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180', '-frames:v', '1', jpg], { windowsHide: true });
  const frame = fs.readFileSync(jpg); let conns = 0;
  const cam = http.createServer((req, res) => { conns++; res.writeHead(200, { 'Content-Type': 'image/jpeg' }); for (let i = 0; i < 150; i++) res.write(frame); });
  await new Promise(r => cam.listen(0, '127.0.0.1', r));
  const fake = path.join(PROFILE, 'not-ffmpeg.exe'); fs.writeFileSync(fake, 'this is not a program');
  const M = m => `process.mainModule.require('./desktop/${m}')`;
  const old = await inMain(`(() => { ${M('netcams')}.LIMITS.stallMs = 2500; return ${M('settings')}.cfg().ffmpeg || null; })()`);
  const state = `(netStates.get('h1') || {})`;
  try {
    await page.run(`db.cameras = [{id: 'h1', net: true, name: 'Frozen', deviceId: 'net:h1', url: 'http://127.0.0.1:${cam.address().port}/cam', user: '', transport: 'tcp', w: 320, h: 180, fps: 30, presets: []}];
      save(); broadcast(); const p = camPicture(camDev(db.cameras[0]), {}); p.id = 'netpic2'; document.body.appendChild(p); return 1;`);
    // live, then the pictures stop: noticed, and it reconnects by itself
    const seen = await page.run(`const seen = []; for (let i = 0; i < 120; i++) { const s = ${state}, k = s.state ? s.state + (s.error ? ': ' + s.error : '') : '';
      if (k && seen[seen.length - 1] !== k) seen.push(k); if (seen.some(x => /picture stopped/.test(x)) && s.state === 'live') break; ${W(200)} } return seen;`);
    ok(seen.includes('live') && seen.some(x => /error: the picture stopped: reconnecting/.test(x)) && seen[seen.length - 1] === 'live' && conns >= 2, 'a frozen camera is noticed and reconnected: ' + seen.join(' → ') + ` (${conns} connections)`);
    // showing and hiding the camera over and over adds no listeners
    const lc = `${M('context')}.mainWin.webContents.listenerCount('destroyed')`, before = await inMain(lc);
    await page.run(`for (let i = 0; i < 30; i++) { host.netcamSub('h1', false); host.netcamSub('h1', true); } ${W(400)} return 1;`);
    eq(await inMain(lc), before, 'destroyed listeners after 30 hide/show');
    // FFmpeg that cannot start: a plain message, the app carries on, and it works again once FFmpeg is right
    await inMain(`(() => { ${M('settings')}.cfg().ffmpeg = ${JSON.stringify(fake)}; return 1; })()`);
    const bad = await page.run(`await host.netcamPass('h1', 'x'); for (let i = 0; i < 40 && ${state}.state !== 'error'; i++) ${W(100)} return ${state};`);
    ok(bad.state === 'error' && /FFmpeg could not start/.test(bad.error), 'FFmpeg that cannot start: ' + JSON.stringify(bad));
    await inMain(`(() => { const c = ${M('settings')}.cfg(); ${old ? `c.ffmpeg = ${JSON.stringify(old)}` : 'delete c.ffmpeg'}; return 1; })()`);
    const good = await page.run(`await host.netcamPass('h1', ''); for (let i = 0; i < 60 && ${state}.state !== 'live'; i++) ${W(200)} return ${state}.state;`);
    eq(good, 'live', 'working again with the real FFmpeg');
  } finally {
    await inMain(`(() => { const c = ${M('settings')}.cfg(); ${old ? `c.ffmpeg = ${JSON.stringify(old)}` : 'delete c.ffmpeg'}; ${M('netcams')}.LIMITS.stallMs = 8000; return 1; })()`);
    await page.run(`document.querySelector('#netpic2')?.remove(); db.cameras = []; save(); broadcast(); return 1;`);
    cam.closeAllConnections(); cam.close();
  }
});

// SANCTUARYCUE_SOAK_SECS=3600 runs this for an hour (a soak test before a release); the suite runs it for 30 s.
test('network cameras over time: steady memory, one picture at a time for a busy window, released on reload, FFmpeg stopped', async () => {
  let ff = null; try { ff = execFileSync('where.exe', ['ffmpeg'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim(); } catch {}
  if (!ff) { console.log('    (skipped: FFmpeg is not installed on this computer)'); return; }
  const secs = Math.max(20, +process.env.SANCTUARYCUE_SOAK_SECS || 30);
  const jpg = path.join(PROFILE, 'soak.jpg');
  execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720', '-frames:v', '1', '-q:v', '3', jpg], { windowsHide: true });
  const frame = fs.readFileSync(jpg); let written = 0;
  // a camera sending 30 pictures a second for as long as it is connected
  const cam = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'image/jpeg' });
    const t = setInterval(() => { res.write(frame); written++; }, 33); res.on('close', () => clearInterval(t)); });
  await new Promise(r => cam.listen(0, '127.0.0.1', r));
  const M = m => `process.mainModule.require('./desktop/${m}')`, S = `${M('netcams')}.summary().find(n => n.id === 's1')`;
  const mem = () => inMain(`process.memoryUsage().heapUsed`);
  try {
    await page.run(`db.cameras = [{id: 's1', net: true, name: 'Soak', deviceId: 'net:s1', url: 'http://127.0.0.1:${cam.address().port}/cam', user: '', transport: 'tcp', w: 1280, h: 720, fps: 30, presets: []}];
      save(); broadcast(); const p = camPicture(camDev(db.cameras[0]), {}); p.id = 'soakpic'; document.body.appendChild(p);
      for (let i = 0; i < 100 && (netStates.get('s1') || {}).state !== 'live'; i++) ${W(200)} return (netStates.get('s1') || {}).state;`);
    await sleep(3000);
    const m0 = await mem(), r0 = await page.run(`return netFeeds.get('s1').frames;`), samples = [];
    const end = Date.now() + secs * 1000;
    while (Date.now() < end) { await sleep(Math.min(5000, end - Date.now())); samples.push({ s: await inMain(S), heap: await mem() }); }
    const r1 = await page.run(`return netFeeds.get('s1').frames;`), last = samples.at(-1).s;
    ok(r1 - r0 > secs * 30 * 0.6, `pictures drawn: ${r1 - r0} in ${secs} s (the camera sent ${written} in all)`);
    ok(samples.every(x => x.s.waiting <= 1 && x.s.pendingBytes < 2 * frame.length), 'never more than one picture waiting, nothing piling up in the splitter: ' + JSON.stringify(samples.map(x => [x.s.waiting, x.s.pendingBytes])));
    ok(Math.max(...samples.map(x => x.heap)) - m0 < 40e6, `main process memory steady: ${((Math.max(...samples.map(x => x.heap)) - m0) / 1e6).toFixed(1)} MB more than at the start`);
    eq([last.state, last.restarts, last.splitDropped], ['live', 0, 0], 'live all along, no reconnects, nothing unreadable');
    // a window that stops drawing for 3 seconds: the main process holds one picture for it, not 90
    const sk0 = last.skipped;
    await page.run(`const t = Date.now(); while (Date.now() - t < 3000) {} return 1;`);
    const busy = await inMain(S);
    ok(busy.skipped - sk0 > 40 && busy.waiting <= 1, `pictures for the busy window were replaced, not queued (${busy.skipped - sk0} skipped, ${busy.waiting} waiting)`);
    const after = await page.run(`const a = netFeeds.get('s1').frames; ${W(1500)} return [netFeeds.get('s1').frames - a, netFeeds.get('s1').skipped || 0];`);
    ok(after[0] > 20 && after[1] < 5, `drawing again at once, with no backlog to work through: ${after[0]} pictures in 1.5 s, ${after[1]} skipped in the page`);
    // the console reloads: it lets go of the camera, FFmpeg stops 5 s later
    const pid = (await inMain(S)).pid; ok(pid, 'FFmpeg running');
    await page.run(`document.querySelector('#soakpic')?.remove(); db.cameras = []; save(); return 1;`);
    await reloadMain();
    await sleep(7000);
    const gone = await inMain(`(() => { const s = ${S}; let alive = true; try { process.kill(${pid}, 0); } catch { alive = false; } return [s ? s.shownIn : 0, s ? s.pid : null, alive, ${M('procs')}.count()]; })()`);
    eq(gone, [0, null, false, 0], 'released on reload, FFmpeg stopped and gone');
    // (the page lets go when the picture is removed, or the reload does if it comes first: either is logged)
    ok(/Soak: released by a window \(reloaded\)|s1: stopped \(not shown\)/.test(fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n')), 'logged');
  } finally {
    await page.run(`document.querySelector('#soakpic')?.remove(); db.cameras = []; save(); broadcast(); return 1;`);
    cam.closeAllConnections(); cam.close();
  }
});

test('network cameras: a window that stops answering is suspended with a bounded queue, resumes, and made-up answers free nothing', async () => {
  let ff = null; try { ff = execFileSync('where.exe', ['ffmpeg'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim(); } catch {}
  if (!ff) { console.log('    (skipped: FFmpeg is not installed on this computer)'); return; }
  const jpg = path.join(PROFILE, 'gate.jpg');
  execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360', '-frames:v', '1', '-q:v', '5', jpg], { windowsHide: true });
  const frame = fs.readFileSync(jpg);
  const cam = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'image/jpeg' });
    const t = setInterval(() => res.write(frame), 33); res.on('close', () => clearInterval(t)); });
  await new Promise(r => cam.listen(0, '127.0.0.1', r));
  const L = `process.mainModule.require('./desktop/netcams').LIMITS`, keep = await inMain(`({...${L}})`);
  const S = `process.mainModule.require('./desktop/netcams').summary().find(n => n.id === 'g1')`;
  try {
    await inMain(`(() => { Object.assign(${L}, {suspendMs: 3000, probeMs: 2000, maxProbes: 3}); return 1; })()`);
    await page.run(`db.cameras = [{id: 'g1', net: true, name: 'Gate', deviceId: 'net:g1', url: 'http://127.0.0.1:${cam.address().port}/cam', user: '', transport: 'tcp', w: 640, h: 360, fps: 30, presets: []}];
      save(); broadcast(); const p = camPicture(camDev(db.cameras[0]), {}); p.id = 'gatepic'; document.body.appendChild(p);
      for (let i = 0; i < 100 && (netStates.get('g1') || {}).state !== 'live'; i++) ${W(200)} return (netStates.get('g1') || {}).state;`);
    await sleep(2500);
    const a = await inMain(S);
    ok(a.sent > 30 && a.ackMs !== null && a.suspendedNow === 0, `pictures flowing, answered in about ${a.ackMs} ms`);
    // answers for pictures that were never sent, or twice: counted, and they free nothing
    await page.run(`host.netcamAck('g1', 99999999); host.netcamAck('g1', 1); host.netcamAck('g1', 1); host.netcamAck('g1'); ${W(300)} return 1;`);
    const b = await inMain(S); ok(b.badAcks - a.badAcks >= 3 && b.onTheirWay <= 2, `made-up answers ignored (${b.badAcks - a.badAcks} counted), ${b.onTheirWay} on their way`);
    // the page freezes for 12 s: the main process sends at most 2 + 3 probes, then holds nothing more for it
    const s0 = (await inMain(S)).sent;
    page.run(`const t = Date.now(); while (Date.now() - t < 12000) {} return 1;`).catch(() => {});
    await sleep(11000);
    const f = await inMain(S);
    ok(f.suspendedNow === 1 && f.suspensions >= 1, 'the frozen window is suspended: ' + JSON.stringify({ suspendedNow: f.suspendedNow, suspensions: f.suspensions }));
    ok(f.sent - s0 <= 2 + 3, `at most 2 + 3 probe pictures went to it while frozen: ${f.sent - s0}`);
    ok(/a window stopped answering for 3 s; pictures paused for it/.test(fs.readdirSync(path.join(PROFILE, 'logs')).map(x => fs.readFileSync(path.join(PROFILE, 'logs', x), 'utf8')).join('\n')), 'logged');
    await sleep(3000);
    const g = await inMain(S), drawn = await page.run(`const a = netFeeds.get('g1').frames; ${W(1500)} return netFeeds.get('g1').frames - a;`);
    ok(g.suspendedNow === 0 && drawn > 20, `answering again: resumed, ${drawn} pictures drawn in 1.5 s`);
    // 1.35.3: a stalled page that keeps subscribing again (here: 60 times in 6 s, answering nothing) can't get more
    // pictures sent to it by doing so: at most 2 + 3 for every round together
    // (1.37.2: measured as the gate's own peak of unanswered pictures, and as pictures sent minus pictures answered.
    // Counting every picture sent from the moment h0 is read was timing-sensitive: one picture can still go, and be
    // answered normally, between reading h0 and the page's busy loop starting; 1.37.1 saw "6 sent, 1 on their way".)
    await inMain(`process.mainModule.require('./desktop/netcams').resetPeaks('g1')`);
    const h0 = await inMain(S);
    await page.run(`const t = Date.now(); let n = 0; while (Date.now() - t < 6000) { const u = Date.now(); while (Date.now() - u < 100) {} host.netcamSub('g1', true); n++; } return n;`);
    const h1 = await inMain(S);
    ok(h1.resubscribes - h0.resubscribes >= 50, `it subscribed again ${h1.resubscribes - h0.resubscribes} times`);
    const unanswered = (h1.sent - h0.sent) - ((h1.acked + h1.staleAcks) - (h0.acked + h0.staleAcks));
    ok(h1.peakInFlight <= 5 && unanswered <= 5 && h1.onTheirWay <= 5, `and never more than 5 pictures unanswered: at most ${h1.peakInFlight} at once, ${unanswered} sent and not answered (${h1.sent - h0.sent} sent in all), ${h1.onTheirWay} on their way`);
    await sleep(1500);
    const h2 = await inMain(S), drawn2 = await page.run(`const a = netFeeds.get('g1').frames; ${W(1500)} return netFeeds.get('g1').frames - a;`);
    ok(drawn2 > 20 && h2.onTheirWay <= 2 && h2.staleAcks >= 1, `then it draws again (${drawn2} in 1.5 s), its late answers counted as stale (${h2.staleAcks}), ${h2.onTheirWay} on their way`);
    // a second window showing the camera (the Production window) closes: its subscription and gate go with it
    await page.run(`openProduction(); ${W(3000)} return 1;`);
    const w1 = await inMain(S);
    await inMain(`(() => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('view=prod')); if (w) w.destroy(); return !!w; })()`);
    await sleep(1500);
    const w2 = await inMain(S);
    ok(w1.shownIn === 2 && w1.gates === 2, `shown in the console and the Production window: ${w1.shownIn} windows, ${w1.gates} gates`);
    eq([w2.shownIn, w2.gates, w2.state], [1, 1, 'live'], 'after the Production window is closed: only the console, still live');
  } finally {
    await inMain(`(() => { Object.assign(${L}, ${JSON.stringify(keep)}); return 1; })()`);
    await page.run(`document.querySelector('#gatepic')?.remove(); db.cameras = []; save(); broadcast(); return 1;`);
    cam.closeAllConnections(); cam.close();
  }
});

test('recording recovery: the Stream window crashing, reloading or getting stuck while recording', async () => {
  const L = `process.mainModule.require('./desktop/recording').LIMITS`, keep = await inMain(`({...${L}})`);
  const SW = `process.mainModule.require('./desktop/context').streamWin`;
  const screensOpen = await page.run(`return anyScreenOpen();`);   // a crash closes them (shared process); put them back after
  const rec = () => page.run(`return await host.recState();`);
  const start = async () => { const a = await page.run(`return await host.recStart('stream');`); ok(a.ok, 'recording starts: ' + JSON.stringify(a)); await sleep(3000); };
  const fileOk = s => { const f = path.join(RECDIR, s.last.file); return fs.existsSync(f) && fs.statSync(f).size > 10000; };
  const openStream = async () => { await page.run(`openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); return 1;`);
    (await connect(u => u.includes('view=stream'))).close(); await sleep(2000); };
  await openStream();
  try {
    // the page crashes: the file is closed with what it has. (The Stream window shares the console's page process, so
    // the console crashes too: it reloads and closes the screens, as it does after any crash.)
    await start();
    await inMain(`(() => { ${SW}.webContents.forcefullyCrashRenderer(); return 1; })()`);
    // the console is there again (1.46.1: waited for; on a busy computer it can take longer than the 2.5 s this slept)
    await sleep(2500); for (let i = 0; i < 60 && !(await page.run(`return typeof host === 'object' && !!host && typeof svc === 'function';`).catch(() => false)); i++) await sleep(250);
    let s = await rec();
    ok(!s.on && /stopped unexpectedly: the recording up to then is saved/.test(s.last.why) && s.last.bytes > 10000 && fileOk(s), 'closed after a crash, file kept: ' + JSON.stringify(s));
    page.close(); page = await connect(isMain); await page.run(`for (let i = 0; i < 100 && typeof svc !== 'function'; i++) await new Promise(r => setTimeout(r, 100)); return 1;`);
    await sleep(2000); await openStream();
    // reloaded
    await start();
    await inMain(`(() => { ${SW}.webContents.reload(); return 1; })()`);
    await sleep(1500); s = await rec();
    ok(!s.on && /reloaded: the recording up to then is saved/.test(s.last.why) && fileOk(s), 'closed after a reload: ' + JSON.stringify(s));
    await sleep(3000);
    // stuck: nothing arrives for a while (the page is busy); said, and cleared once pieces arrive again
    await inMain(`(() => { Object.assign(${L}, {stalledMs: 1500, checkMs: 500}); return 1; })()`);
    await start();
    const sw = await connect(u => u.includes('view=stream'));
    sw.run(`const t = Date.now(); while (Date.now() - t < 4000) {} return 1;`).catch(() => {});
    await sleep(3000);
    eq((await rec()).stalled, true, 'a stuck window is noticed');
    await sleep(3500);
    eq((await rec()).stalled, false, 'and cleared when pieces arrive again');
    sw.close();
    s = await page.run(`await host.recStop(); ${W(1500)} return await host.recState();`);
    ok(!s.on && s.last.bytes > 10000, 'and it still stops normally');
  } finally {
    await inMain(`(() => { Object.assign(${L}, ${JSON.stringify(keep)}); return 1; })()`);
    await page.run(`(await host.recState()).on && await host.recStop(); winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); return 1;`);
    await inMain(`(() => { const w = ${SW}; if (w && !w.isDestroyed()) w.close(); return 1; })()`);
    if (screensOpen) await page.run(`if (!anyScreenOpen()) { openScreens(); ${W(2500)} } return 1;`);
  }
});

test('recording: refuses to start without enough free space, and stops cleanly when the disk runs low', async () => {
  const L = `process.mainModule.require('./desktop/recording').LIMITS`, keep = await inMain(`({...${L}})`);
  await page.run(`openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} return 1;`);
  try {
    const count = () => fs.existsSync(RECDIR) ? fs.readdirSync(RECDIR).length : 0, n0 = count();
    await inMain(`(() => { ${L}.minFreeMB = 1e12; return 1; })()`);
    const a = await page.run(`return await host.recStart();`);
    ok(!a.ok && /GB free on the recordings drive/.test(a.error), 'not enough space to start: ' + JSON.stringify(a));
    eq(count(), n0, 'no file made');
    await inMain(`(() => { Object.assign(${L}, {minFreeMB: 0, stopFreeMB: 1e12, checkMs: 1500}); return 1; })()`);
    const b = await page.run(`const a = await host.recStart(); ${W(4500)} return {a, s: await host.recState()};`);
    ok(b.a.ok && !b.s.on && b.s.last && /nearly full/.test(b.s.last.why) && b.s.last.bytes > 0, 'the disk running low stops the recording, and the file is kept: ' + JSON.stringify(b.s));
  } finally {
    await inMain(`(() => { Object.assign(${L}, ${JSON.stringify(keep)}); return 1; })()`);
    await page.run(`winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); return 1;`);
  }
});

test('recording 1.46.1: a lost piece does not end it, a drive that is too slow ends it with what there is, and sound processing that did not load is tried again', async () => {
  const L = `process.mainModule.require('./desktop/recording').LIMITS`, KEEP = `globalThis.recLimitsBefore`; await inMain(`(() => { ${KEEP} = {...${L}}; return 1; })()`);
  await page.run(`await mxDevices(); const ai = mxInputs(); db.settings.mix = undefined; openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} mixCmd({op: 'add', deviceId: ai[0].deviceId, label: ai[0].label, set: {name: 'Desk'}}); ${W(1200)} return 1;`);
  const st = await connect(u => u.includes('view=stream'));
  try {
    // one piece can't be read: the ones after it still arrive, and it still stops
    const a = await page.run(`return await host.recStart();`); ok(a.ok, JSON.stringify(a)); await sleep(2500);
    await st.run(`const real = Blob.prototype.arrayBuffer; let n = 0; Blob.prototype.arrayBuffer = function () { if (!n++) { Blob.prototype.arrayBuffer = real; return Promise.reject(new Error('lost')); } return real.call(this); }; return 1;`); await sleep(2500);
    const one = (await page.run(`return await host.recState();`)).bytes; await sleep(2500); const two = await page.run(`const s = await host.recState(); await host.recStop(); ${W(1500)} return [s.bytes, (await host.recState()).on];`); ok(two[0] > one && !two[1], `it goes on after the lost piece: ${one} → ${two[0]}, and stops: ${!two[1]}`);
    // what waits for the drive passes the limit
    const b = await page.run(`return await host.recStart();`); ok(b.ok, JSON.stringify(b)); await sleep(2500);
    // (such a drive is slow to close the file too: meanwhile it is this recording that is the last one, not the one before; 1.46.3)
    await inMain(`(() => { const P = process.mainModule.require('fs').WriteStream.prototype, end = P.end; P.end = function (...a) { if (!/SanctuaryCue .*\\.(mp4|mkv|webm)$/.test(String(this.path))) return end.apply(this, a); P.end = end; setTimeout(() => end.apply(this, a), 1500); return this; }; ${L}.queueBytes = -1; return 1; })()`); let s; for (let i = 0; i < 40; i++) { await sleep(250); s = await page.run(`return await host.recState();`); if (!s.on) break; }
    ok(!s.on && s.last.file === b.file && /too slow/.test(s.last.why) && s.last.bytes > 10000, 'ended, and what there is was kept: ' + JSON.stringify(s));
    // the processing's code doesn't load the first time: the sound goes on without it, and has it later
    await st.run(`const T = window.setTimeout; window.setTimeout = (f, ms, ...x) => T(f, ms === 30000 ? 2500 : ms, ...x); window.__T = T; SND.wk = null; SND.wkOk = SND.wkBad = false; const w = SND.ctx.audioWorklet; w.addModule = () => { delete w.addModule; return Promise.reject(new Error('not now')); }; return 1;`);
    await page.run(`const id = mixCfg().sources[0].id, set = (field, value) => mixCmd({op: 'set', id, field, value}); set('comp.th', -24); set('comp.ratio', 4); set('comp.on', true); return 1;`); await sleep(1200);
    const lv = () => page.run(`return diag.meters.bus.stream.l;`), without = await lv(); let withIt = without; for (let i = 0; i < 30 && withIt > -18; i++) { await sleep(300); withIt = await lv(); } await st.run(`window.setTimeout = window.__T; return 1;`);
    ok(without > -14, 'heard without the compressor: ' + without); ok(withIt < -18, 'and with it after another try: ' + withIt);
  } finally { await inMain(`(() => { Object.assign(${L}, ${KEEP}); return 1; })()`); st.close(); await page.run(`(await host.recState()).on && await host.recStop(); winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); db.settings.mix = undefined; save(); broadcast(); return 1;`); }
});

// the first boxes of an MP4: ftyp,mdat,moov is an ordinary one, ftyp,moov,moof… one still in pieces
const mp4Boxes = f => { const b = fs.readFileSync(f), o = []; for (let i = 0; i + 16 <= b.length && o.length < 4;) { let n = b.readUInt32BE(i); if (n === 1) n = Number(b.readBigUInt64BE(i + 8)); o.push(b.toString('latin1', i + 4, i + 8)); if (n < 8) break; i += n; } return o.join(); };
test('recording 1.46.2: MP4 from the first second, an ordinary one with its length when it ends, in step after the sound was away, and finished at the next start after a crash', async () => {
  // each track's length in seconds, from its own header
  const lengths = f => { const b = fs.readFileSync(f), o = []; for (let i = b.lastIndexOf('moov'); (i = b.indexOf('mdhd', i)) > 0; i += 4) { const v1 = b[i + 4] === 1; o.push((v1 ? Number(b.readBigUInt64BE(i + 28)) : b.readUInt32BE(i + 20)) / b.readUInt32BE(i + (v1 ? 24 : 16))); } return o; };
  await page.run(`openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} return 1;`); const st = await connect(u => u.includes('view=stream'));
  try {
    if (!await st.run(`return MediaRecorder.isTypeSupported(REC_MP4);`)) { console.log('    (this Windows has no AAC encoder: recordings are MKV here)'); return; }
    const a = await page.run(`return await host.recStart();`); ok(a.ok && /\.mp4$/.test(a.file), 'the file is an MP4 at once: ' + JSON.stringify(a)); const f = path.join(RECDIR, a.file);
    await sleep(4000); const early = path.join(RECDIR, 'SanctuaryCue 2099-01-01 10-00-00.mp4'); fs.copyFileSync(f, early); eq(mp4Boxes(early), 'ftyp,moov,moof,mdat', 'while it records it is in pieces: what a crash leaves');
    await st.run(`await SND.ctx.suspend(); ${W(3000)} await SND.ctx.resume(); ${W(2500)} return 1;`);
    const s = await page.run(`await host.recStop(); ${W(1500)} return await host.recState();`); ok(!s.on && s.last.file === a.file, JSON.stringify(s)); eq(mp4Boxes(f), 'ftyp,mdat,moov', 'an ordinary MP4');
    const [v, d] = lengths(f); ok(v > 7 && Math.abs(v - d) < .35, `the picture is ${v.toFixed(2)} s, the sound ${d.toFixed(2)} s long, 3 s without sound included`);
    const seen = await page.run(`const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob('${fs.readFileSync(f).toString('base64')}'), c => c.charCodeAt(0))], {type: 'video/mp4'})); await new Promise((r, x) => { v.onloadedmetadata = r; v.onerror = () => x(new Error('does not play: ' + v.error.message)); }); v.currentTime = 6; await new Promise(r => v.onseeked = r); return [v.duration, v.videoWidth, v.currentTime];`, 30000);
    ok(Math.abs(seen[0] - Math.max(v, d)) < .1 && seen[1] === 1920 && seen[2] === 6, 'it plays, and can be wound: ' + seen);
    await inMain(`process.mainModule.require('./desktop/recording').finishLeft()`); for (let i = 0; i < 30 && mp4Boxes(early) !== 'ftyp,mdat,moov'; i++) await sleep(200);
    eq(mp4Boxes(early), 'ftyp,mdat,moov', 'one left by a crash is finished at the next start'); ok(lengths(early)[0] > 1, 'with its length'); fs.unlinkSync(early);
  } finally { st.close(); await page.run(`(await host.recState()).on && await host.recStop(); winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); return 1;`); }
});

test('recording 1.46.2: Record pressed twice at once (or a remote with it) makes one recording, not two in one file', async () => {
  await page.run(`openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} return 1;`); const st = await connect(u => u.includes('view=stream'));
  try {
    await st.run(`window.zMade = 0; const M = window.zM = MediaRecorder; window.MediaRecorder = class extends M { constructor(...a) { super(...a); zMade++; } }; return 1;`);
    const r = await page.run(`const p = [host.recStart(), host.recStart()]; ${W(300)} p.push(host.recStart()); return await Promise.all(p);`);
    ok(r.every(x => x.ok) && new Set(r.map(x => x.file)).size === 1, JSON.stringify(r)); eq(await st.run(`return zMade;`), 1, 'one recorder');
    await sleep(3500); const f = path.join(RECDIR, r[0].file); const s = await page.run(`await host.recStop(); ${W(1500)} return await host.recState();`); ok(!s.on, 'it stops');
    const b = fs.readFileSync(f); let heads = 0; for (const m of [Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('ftyp')]) for (let i = -1; (i = b.indexOf(m, i + 1)) >= 0;) heads++; eq(heads, 1, 'one recording in the file');
    // stopped while it is still starting: it does not go on by itself
    const q = await page.run(`const a = host.recStart(); const b = await host.recStop(); await a; ${W(1500)} return (await host.recState()).on;`); eq(q, false, 'stopped while starting');
  } finally { await st.run(`if (window.zM) window.MediaRecorder = zM; return 1;`).catch(() => {}); st.close(); await page.run(`(await host.recState()).on && await host.recStop(); winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); return 1;`); }
});

test('a picture in a layout, the standby picture when a camera in a layout stops, and recordings of a still scene at a fixed size', async () => {
  const id = await page.run(`if (!db.media.some(x => x.type === 'image')) await importStock(); const d = (await camDevices())[0], img = db.media.find(x => x.type === 'image');
    db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}];
    db.layouts = [{id: 'layP', name: 'Logo PiP', back: 'c1', boxes: [{src: 'media:' + img.id, x: .75, y: .05, w: .2, h: .2, r: 12}]}];
    live.prod = null; db.settings.prod = undefined; prodCmd({cmd: 'targets', targets: ['stream']}); prodCmd({cmd: 'settings', fallback: {mode: 'picture', media: img.id}});
    openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} prodCmd({cmd: 'cut', cam: 'layP'}); ${W(3000)} return img.id;`);
  const stream = await connect(u => u.includes('view=stream'));
  eq(await stream.run(`${W(500)} const i = document.querySelector('.layer.bg .laypic .laymedia img'); return [!!i && i.naturalWidth > 0, !!document.querySelector('.layer.bg .laypic .campic video')];`), [true, true], 'the layout shows the camera with the picture in its box');
  // the camera inside the layout stops: the standby picture takes the Program
  const f = await page.run(`camFeeds.get(camKey(camDev(camById('c1')))).stream.getVideoTracks().forEach(t => t.stop()); ${W(5000)} return [live.prod.program, live.prod.failed, live.prod.prev];`);
  eq(f, ['media:' + id, 'c1', 'layP'], 'a camera inside a layout on Program stopped: the standby picture is on');
  eq(await stream.run(`${W(1500)} const i = document.querySelector('.layer.bg .laymedia img'); return [!!i && i.naturalWidth > 0, document.querySelectorAll('.layer.bg .campic').length];`), [true, 0], 'the Stream window shows the standby picture');
  // a still scene recorded at 1280 × 720 still has a steady frame rate (window capture only sends a frame when something changes)
  await page.run(`onReceiverMsg({type: 'prod', cmd: 'recSize', size: '720'}); ${W(600)} await host.recStart(); ${W(4000)} await host.recStop(); ${W(3000)} return 1;`);
  let files = fs.readdirSync(RECDIR).filter(x => !x.startsWith('.')); for (let i = 0; i < 20 && files.some(x => x.endsWith('.mkv')) && files.length > 1; i++) { await sleep(500); files = fs.readdirSync(RECDIR); }
  const newest = files.map(x => path.join(RECDIR, x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  let ffprobe = null; try { ffprobe = execFileSync('where.exe', ['ffprobe'], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)[0].trim(); } catch {}
  if (ffprobe) {
    const [w, h, n] = execFileSync(ffprobe, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'csv=p=0', newest], { encoding: 'utf8', windowsHide: true }).trim().split(',').map(Number);
    ok(w === 1280 && h === 720 && n >= 90, `a 4-second recording of a still picture: ${w} × ${h}, ${n} frames`);
  } else ok(fs.statSync(newest).size > 20000, 'the recording was saved (FFprobe not installed: frames not counted)');
  stream.close();
  await page.run(`winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); db.settings.recSize = undefined; live.prod = null; db.settings.prod = undefined; db.layouts = []; db.cameras = []; live.cams = {}; save(); broadcast(); return 1;`);
});

test('scenes set the screens, brand, ticker and privacy; recording the Stream window and the Output as two files', async () => {
  await page.run(`const d = (await camDevices())[0]; db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}, {id: 'c2', name: 'Pulpit', deviceId: d.deviceId, devLabel: d.label, w: 320, h: 180, fps: 30, presets: []}];
    db.settings.tickerText = 'Welcome'; live.ticker = null; live.bug = false; live.privacy = false;
    db.scenes = [{id: 'sA', name: 'Pre-service', src: 'c1', tr: 'cut', lt: null, targets: ['main', 'stream'], bug: 'on', ticker: 'on', privacy: 'on'}, {id: 'sB', name: 'Sermon', src: 'c2', tr: 'cut', lt: null, targets: ['stream'], bug: 'off', ticker: 'off', privacy: 'off'}];
    live.prod = null; db.settings.prod = undefined; prodCmd({cmd: 'targets', targets: ['stream']}); save(); broadcast();
    if (!anyScreenOpen()) openScreens();   // recording 'both' needs the Output open
    openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} return 1;`);
  const st = () => page.run(`${W(1200)} return [prodCfg().targets.join(), !!live.bug, !!live.ticker, !!live.privacy, live.cams.main ? live.cams.main.camId : null, live.cams.stream ? live.cams.stream.camId : null];`);
  await page.run(`sceneRecall('Pre-service', true); return 1;`);
  eq(await st(), ['main,stream', true, true, true, 'c1', 'c1'], 'Pre-service: Program on the Output and the stream, brand, ticker and privacy on');
  await page.run(`sceneRecall('Sermon', true); return 1;`);
  eq(await st(), ['stream', false, false, false, null, 'c2'], 'Sermon: Program on the stream only, overlays off');
  // record both: two files, the Output's named so
  const r = await page.run(`db.settings.recWhat = 'both'; save(); broadcast(); ${W(600)} const a = await host.recStart(recWhatCfg()); ${W(3500)} const mid = await host.recState(); await host.recStop(); ${W(3000)} return {ok: a.ok, note: a.note || '', files: mid.files};`);
  ok(r.ok && !r.note && r.files.length === 2 && r.files.some(f => / Output\.(mp4|mkv|webm)$/.test(f)), 'recording both windows starts two files: ' + JSON.stringify(r));
  let files = []; for (let i = 0; i < 20; i++) { files = fs.readdirSync(RECDIR).filter(f => f.includes(r.files[0].replace(/\.(mkv|webm)$/, '')) || f.includes(r.files[1].replace(/\.(mkv|webm)$/, ''))); if (files.length === 2 && files.every(f => fs.statSync(path.join(RECDIR, f)).size > 5000)) break; await sleep(500); }
  ok(files.length === 2, 'both recordings are saved: ' + files);
  await page.run(`winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); db.settings.recWhat = undefined; db.scenes = []; db.cameras = []; live.prod = null; db.settings.prod = undefined; live.cams = {}; live.ticker = null; save(); broadcast(); return 1;`);
});

test('closing a screen or the Stream window does not count as a clean close of SanctuaryCue (privacy and recovery after a crash)', async () => {
  const rec = () => page.run(`${W(500)} return JSON.parse(localStorage.getItem(RECOVER_KEY) || 'null');`);
  await page.run(`live.privacy = true; live.privacyLock = false; broadcast(); openWin('stream', 'sanctuary-stream', 'width=640,height=360'); openWin('output', 'sanctuary-output', 'width=640,height=360'); ${W(2500)} return 1;`);
  let r = await rec(); eq([r && r.clean, r && r.privacy], [false, true], 'while running: not clean, privacy on');
  await page.run(`winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); winByName['sanctuary-output'] && winByName['sanctuary-output'].close(); ${W(1200)} return 1;`);
  r = await page.run(`return JSON.parse(localStorage.getItem(RECOVER_KEY) || 'null');`);
  eq(r && r.clean, false, 'after the screens close it is still not a clean close, so a crash now would bring privacy back');
  eq(await page.run(`const keep = RECOVER_PREV; RECOVER_PREV = JSON.parse(localStorage.getItem(RECOVER_KEY)); const p = live.privacy; live.privacy = false; const back = restorePrivacy(); const now = live.privacy; RECOVER_PREV = keep; live.privacy = p; return [back, now];`),
    [true, true], 'and restoring after a crash turns privacy back on');
  await page.run(`live.privacy = false; broadcast(); return 1;`);
});

test('Privacy Lock: remotes, control links, scenes and the Production window cannot turn it off; it survives a camera dropout and a reload', async () => {
  await page.run(`const d = (await camDevices())[0]; db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}];
    db.scenes = [{id: 'sOpen', name: 'Open', src: 'c1', tr: 'cut', lt: null, targets: ['stream'], privacy: 'off'}]; privCfg().mute = false; privCfg().text = 'Locked screen';
    live.prod = null; db.settings.prod = undefined; prodCmd({cmd: 'targets', targets: ['stream']}); prodCmd({cmd: 'cut', cam: 'c1'}); live.privacy = false; live.privacyLock = false; save(); broadcast();
    openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(3000)} privacyLockSet(true); ${W(500)} return 1;`);
  const st = () => page.run(`${W(400)} return [!!live.privacy, !!live.privacyLock];`);
  eq(await st(), [true, true], 'locking turns privacy on');
  await page.run(`remoteCmd({cmd: 'privacy', on: false}); remoteCmd({cmd: 'privacy'}); return 1;`);
  eq(await st(), [true, true], 'the phone remote / control links cannot turn it off');
  const K = (await page.run(`return await host.remoteInfo();`)).apiKey;
  eq((await raw('GET', `/api/privacy?on=0&key=${K}`)).status, 423, 'a control link is told privacy is locked');
  eq((await raw('GET', `/api/privacy?key=${K}`)).status, 423, 'a toggle is refused too');
  eq((await raw('GET', `/api/privacy?on=1&key=${K}`)).status, 200, 'turning it on is fine');
  await page.run(`sceneRecall('Open', true); return 1;`);
  eq(await st(), [true, true], 'a scene with privacy off cannot turn it off');
  eq(await page.run(`return live.cams.stream && live.cams.stream.camId;`), 'c1', 'the rest of the scene still happens');
  await page.run(`onReceiverMsg({type: 'prod', cmd: 'privacy'}); onReceiverMsg({type: 'prod', cmd: 'privacy', on: false}); return 1;`);
  eq(await st(), [true, true], 'the Production window cannot turn it off');
  eq(await page.run(`return [mixPayload() ? mixPayload().muted : 'no mix', privacyPayload().mute];`).then(r => r[1]), true, 'locked privacy mutes the stream even with "mute" unticked');
  const stream = await connect(u => u.includes('view=stream'));
  const shows = () => stream.run(`return [document.querySelector('body > .host > .stage > .layer.txt')?.innerText.trim(), !!document.querySelector('body > .host > .stage > .layer.bg .campic')];`);
  eq(await shows(), ['Locked screen', false], 'the Stream window shows the privacy screen, no camera');
  // the camera drops out and comes back: still private
  await stream.run(`document.querySelectorAll('video').forEach(v => v.srcObject && v.srcObject.getTracks().forEach(t => t.stop())); return 1;`);
  await sleep(3000); eq(await shows(), ['Locked screen', false], 'still private while the camera reconnects');
  // the console reloads (as after a crash): privacy comes back locked, and the Stream window never shows the camera
  stream.close();
  await reloadMain();
  await sleep(1500);
  eq(await page.run(`return [!!live.privacy, !!live.privacyLock, document.querySelector('#csPriv')?.textContent];`), [true, true, '🔐 Privacy LOCKED'], 'privacy comes back locked after a reload');
  const stream2 = await connect(u => u.includes('view=stream'));
  eq(await stream2.run(`${W(800)} return [document.querySelector('body > .host > .stage > .layer.txt')?.innerText.trim(), !!document.querySelector('body > .host > .stage > .layer.bg .campic')];`), ['Locked screen', false], 'the Stream window is still private after the reload');
  stream2.close();
  const logs = fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  ok(/stream privacy is locked: a scene could not turn it off/.test(logs) && /stream privacy restored and locked/.test(logs), 'the log tells the story');
  // 1.36: hours with nothing changing (an overnight vigil kept private): what a crash would restore is kept fresh
  const fresh = await page.run(`const k = 'sanctuary-recover', r = JSON.parse(localStorage.getItem(k)); r.t = Date.now() - 7 * 3600e3; localStorage.setItem(k, JSON.stringify(r));
    keepRecoveryFresh(); ${W(600)} const n = JSON.parse(localStorage.getItem(k)); return [Math.round((Date.now() - n.t) / 1000), n.privacyLock];`);
  ok(fresh[0] < 5 && fresh[1] === true, 'refreshed while privacy is locked, so it still comes back locked after a crash: ' + JSON.stringify(fresh));
  // only the main window unlocks it
  eq(await page.run(`const c = window.confirm; window.confirm = () => true; privacySet(false); window.confirm = c; ${W(300)} return [!!live.privacy, !!live.privacyLock];`), [false, false], 'the operator can unlock and turn it off');
  await inMain(`(() => { const w = process.mainModule.require('./desktop/context').streamWin; if (w && !w.isDestroyed()) w.close(); return 1; })()`); await sleep(500);
  await page.run(`privCfg().mute = true; db.scenes = []; db.cameras = []; live.prod = null; db.settings.prod = undefined; live.cams = {}; save(); broadcast(); return 1;`);
});

test('library storage: a full disk while saving is said and retried, media storage errors settle, oversized imports are refused', async () => {
  // saving when the storage is full: no exception out of save(), the operator is told, the stored library is the last good one
  const full = await page.run(`const before = localStorage.getItem('sanctuary-db'), real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'sanctuary-db') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); };
    let threw = false; try { db.songs[0].title += ' (unsaved)'; save(); saveFlush(); } catch { threw = true; }
    ${W(300)} const msg = document.querySelector('#modal.open')?.textContent || ''; document.querySelectorAll('#modal [data-x]').forEach(b => b.click());
    const diagRows = JSON.stringify((await diagSnapshot()).find(s => s.title === 'Library'));
    openSundayCheck(); for (let i = 0; i < 60 && /Checking|Waiting/.test(document.querySelector('#sunL')?.innerText || 'Checking'); i++) ${W(250)}
    const sun = document.querySelector('#sunL').innerText; sunTestSlide(false); document.querySelectorAll('#modal [data-x]').forEach(b => b.click());
    const kept = localStorage.getItem('sanctuary-db') === before, err = SAVE_ERROR;
    Storage.prototype.setItem = real; db.songs[0].title = db.songs[0].title.replace(' (unsaved)', ''); save(); saveFlush();
    return {threw, msg, diagRows, sun, kept, err, after: SAVE_ERROR, saved: localStorage.getItem('sanctuary-db') === JSON.stringify(db)};`, 30000);
  eq([full.threw, full.kept], [false, true], 'save() does not throw, and the stored library stays the last good one');
  ok(/Changes are not being saved/.test(full.msg) && /too big/.test(full.err), 'the operator is told: ' + full.msg.slice(0, 160));
  ok(/changes are not being saved/.test(full.diagRows) && /Stored size/.test(full.diagRows), 'Diagnostics says so, with the size');
  ok(/Changes are not being saved/.test(full.sun), 'and so does the Sunday check');
  eq([full.after, full.saved], ['', true], 'saved again once there is room');
  // media storage: an aborted transaction is an error, not a wait for ever; a closed connection is opened again
  const m = await page.run(`const t = (p, ms) => Promise.race([p.then(() => 'ok', e => 'error: ' + e.message), new Promise(r => setTimeout(() => r('never settled'), ms))]);
    const aborted = await t(idb.tx('readwrite', s => { s.put('x', 'abort-test'); s.transaction.abort(); }), 3000);
    (await idb.open()).close(); const reopened = await t(idb.put('reopen-test', new Blob(['x'])), 3000); await idb.del('reopen-test');
    return {aborted, reopened};`);
  ok(/^error: media storage could not be written/.test(m.aborted), 'an aborted write rejects: ' + m.aborted);
  eq(m.reopened, 'ok', 'a closed connection is opened again');
  // oversized imports: a big text file, and a zip entry that unpacks to far more than its limit
  const big = await page.run(`await importFilesNow([new File(['x'.repeat(6 * 1048576)], 'huge-song.txt')]); ${W(200)}
    const msg = document.querySelector('#modal.open')?.textContent || ''; document.querySelectorAll('#modal [data-x]').forEach(b => b.click());
    const zeros = new Uint8Array(8 * 1048576), packed = new Uint8Array(await new Response(new Blob([zeros]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    let bomb = ''; try { await inflateEntry({name: 'bible.xml', method: 8, data: packed}, 1048576); bomb = 'unpacked'; } catch (e) { bomb = e.message; }
    const z = new Uint8Array(await new Blob([zipStore([{name: 'a.xml', data: new Uint8Array(5000)}])]).arrayBuffer()), dv = new DataView(z.buffer);
    for (let i = 0; i < z.length - 4; i++) if (dv.getUint32(i, true) === 0x02014b50) { dv.setUint32(i + 20, 0x7fffffff, true); break; }   // claims far more than the file holds
    let cut = ''; try { await unzipEntries(new Blob([z])); cut = 'read'; } catch (e) { cut = e.message; }
    return {msg, bomb, packed: packed.length, cut};`, 30000);
  ok(/huge-song\.txt: too large to import \(6 MB; the limit for this kind of file is 5 MB\)/.test(big.msg), 'a big text file is refused with the reason: ' + big.msg.slice(0, 200));
  ok(/unpacks to more than 1 MB/.test(big.bomb), `a ${big.packed}-byte entry that unpacks to 8 MB stops at its limit: ${big.bomb}`);
  ok(/damaged/.test(big.cut), 'a zip that claims more than it holds is refused: ' + big.cut);
  // replacing the library from a file says how much each has, and warns when the file has far less
  const q = await page.run(`const c = window.confirm; let q = ''; window.confirm = t => { q = t; return false; };
    for (let i = 0; i < 10; i++) db.songs.push({id: 'rq' + i, title: 'Replace test ' + i, text: 'x', arrangements: [], lines: '', copyright: ''});
    await importFilesNow([new File([JSON.stringify({songs: [{id: 'one', title: 'Only one'}], services: [{id: 's1', name: 'S', items: []}]})], 'small-backup.json')]);
    window.confirm = c; db.songs = db.songs.filter(s => s.id !== 'one' && !/^rq/.test(s.id)); save(); document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); return q;`);
  ok(/with this backup \(1 songs, 1 schedules\)/.test(q) && /far less in it/.test(q), 'the replace question gives both sizes and warns: ' + q.slice(0, 200));
});

test('displays, diagnostics and privacy: screens go back after a display change, Diagnostics shows the computer and its levels, privacy says the room is still recorded', async () => {
  const SC = `process.mainModule.require('electron').screen`, logs = () => fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  await page.run(`if (!anyScreenOpen()) openScreens(); ${W(2000)} return 1;`);
  // a display connected (the same displays as now): checked, and nothing that is in place is moved
  await inMain(`(() => { ${SC}.emit('display-added', {}, ${SC}.getPrimaryDisplay()); return 1; })()`); await sleep(2500);
  const l1 = logs().split('\n').filter(x => /displays changed \(one connected\)/.test(x)).pop() || '';
  ok(l1 && !/shown as a window|back on its display/.test(l1), 'a display change is checked, and screens already in place stay: ' + l1.slice(25));
  // the Output's display unplugged: if it is full screen on another display, it becomes a window on the console's monitor; then back
  const st = await inMain(`(() => { const { BrowserWindow } = process.mainModule.require('electron'), s = ${SC}, p = s.getPrimaryDisplay();
    const w = BrowserWindow.getAllWindows().find(x => /Output/.test(x.getTitle()) || x.webContents.getURL().includes('view=output')); if (!w) return null;
    const b = w.getBounds(), d = s.getDisplayMatching(b); return {full: w.isFullScreen(), external: d.id !== p.id}; })()`);
  if (st && st.full && st.external) {
    await inMain(`(() => { const s = ${SC}; globalThis.__keepAll = s.getAllDisplays; const p = s.getPrimaryDisplay(); s.getAllDisplays = () => [p]; s.emit('display-removed', {}, p); return 1; })()`);
    await sleep(2500);
    ok(/Output shown as a window \(its display is not connected\)/.test(logs()), 'unplugged: the Output becomes a window instead of covering the console');
    await inMain(`(() => { const s = ${SC}; s.getAllDisplays = globalThis.__keepAll; s.emit('display-added', {}, s.getPrimaryDisplay()); return 1; })()`);
    await sleep(3000);
    ok(/Output back on its display/.test(logs()), 'plugged in again: back full screen on its display');
  } else console.log('    (the Output is not full screen on a second display here: the unplug check needs two displays)');
  // Diagnostics: the computer, and warning levels that change what is marked
  const d = await page.run(`const S = await diagSnapshot(), rows = S.find(s => s.title === 'This computer').rows.map(r => r[0].trim());
    db.settings.diagLimits = {fps: 200}; const fpsWarn = JSON.stringify((await diagSnapshot()).find(s => s.title === 'Screens and windows'));
    delete db.settings.diagLimits; save(); return {rows, fpsWarn, lib: JSON.stringify(S.find(s => s.title === 'Library'))};`);
  for (const r of ['Running for', 'Displays', 'Windows', 'Main process memory']) ok(d.rows.includes(r), `Diagnostics shows ${r}`);
  ok(/Backup/.test(d.lib), 'and the backup in the Library section');
  ok(/frames a second ⚠/.test(d.fpsWarn), 'a warning level of 200 frames a second marks the screens');
  // privacy while the room's screens are recorded: said plainly, in the box and as a message
  const pv = await page.run(`const keep = recNow; recNow = {on: true, since: Date.now(), files: ['SanctuaryCue test.mkv', 'SanctuaryCue test Output.mkv']};
    live.privacy = false; privacySet(true); ${W(200)} const t = document.querySelector('#toast')?.textContent || '', box = document.querySelector('#csPrivRec')?.textContent || '';
    privacySet(false); recNow = keep; renderStreamState(); return {t, box};`);
  ok(/Room recording continues: privacy does not cover it/.test(pv.box) && /room's screens \(Output\) carries on and is not covered/.test(pv.t), 'privacy says the room recording carries on: ' + pv.box);
});

// ---- the Layout Designer (1.38) ----
// SC_SHOTS=<folder>: screenshots of the designer and the screens, for the release notes and the PR
const SHOTS = process.env.SC_SHOTS || '';
const shot = async (name, match = '') => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const file = path.join(SHOTS, name + '.png');
  await inMain(`(async () => { const { BrowserWindow } = process.mainModule.require('electron'), ctx = process.mainModule.require('./desktop/context');
    const w = ${match ? `BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes(${lit(match)}))` : 'ctx.mainWin'}; if (!w) return 0;
    const img = await w.webContents.capturePage(); process.mainModule.require('fs').writeFileSync(${lit(file)}, img.toPNG()); return 1; })()`); };
// a key pressed on the console page (on the focused element, else the page itself)
const key = (k, mods = {}, on = 'document.activeElement || document.body') => `(${on}).dispatchEvent(new KeyboardEvent('keydown', {key: ${lit(k)}, ctrlKey: ${!!mods.ctrl}, shiftKey: ${!!mods.shift}, bubbles: true, cancelable: true}));`;
const layClean = `for (const id of [...OUT_OPEN]) closeOutputWin(id); db.outputs = db.outputs.filter(o => o.builtin); for (const s of Object.values(db.settings.screens)) if (s && typeof s === 'object') s.layoutId = '';
  db.screenLayouts = []; if (ldOpen()) await ldClose(); document.querySelectorAll('#modal.open [data-x]').forEach(b => b.click()); save(); syncScreens(); broadcast(); ${W(800)} return 1;`;
const layCount = c => c.run(`for (let i = 0; i < 60 && !document.querySelector('.layhost .layel'); i++) await new Promise(r => setTimeout(r, 100)); return document.querySelectorAll('.layhost .layel').length;`);

test('layout designer: opens from the header, the Display Manager and Themes; an empty state; fits at 1280 x 720, 1366 x 768 and 125% scaling', async () => {
  const wasB = await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; return {b: w.getBounds(), max: w.isMaximized(), z: w.webContents.getZoomFactor()}; })()`);
  try {
    const r = await page.run(`db.screenLayouts = []; save(); document.querySelector('#layoutsBtn').click(); ${W(400)}
      const a = {open: ldOpen(), empty: !document.querySelector('#ldEmpty').hidden, apply: document.querySelector('#ldApply').disabled, tab: LD.tab, tpls: document.querySelectorAll('#ldPane [data-tpl]').length};
      await ldClose();
      // Themes → ▦ Screen layouts…
      ui.tab = 'themes'; renderLeft(); ${W(200)} document.querySelector('#thLayL').click(); ${W(300)} const t = ldOpen(); await ldClose(); ui.tab = 'songs'; renderLeft();
      // the Display Manager: an output's Layout → New… opens the designer for it, and the Display Manager comes back after
      await openDisplayManager('main'); ${W(800)} document.querySelector('#dmLayNew').click(); ${W(500)}
      const d = {open: ldOpen(), forOutput: LD.forOutput, name: LD.l && LD.l.name, dmClosed: !document.querySelector('#modal').classList.contains('open')};
      await ldClose(); ${W(900)} d.dmBack = dmOpen(); document.querySelector('#modal [data-x]').click(); ${W(200)}
      return {a, t, d};`);
    eq([r.a.open, r.a.empty, r.a.apply, r.a.tab], [true, true, true, 'saved'], 'the header button opens it, with the empty state and nothing to apply');
    eq(r.t, true, 'Themes → Screen layouts… opens it');
    ok(r.d.open && r.d.forOutput === 'main' && /layout/.test(r.d.name) && r.d.dmClosed && r.d.dmBack, 'the Display Manager opens it for an output, out of the way, and comes back: ' + JSON.stringify(r.d));
    // common Windows sizes, and 125% scaling: every control in reach, the canvas usable
    await page.run(`openLayoutDesigner(db.screenLayouts[0].id); ${W(300)} ldAdd('lyrics'); ${W(200)} return 1;`);
    for (const [w, h, z] of [[1280, 720, 1], [1366, 768, 1], [1366, 768, 1.25], [1920, 1080, 1]]) {
      await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; if (w.isMaximized()) w.unmaximize(); w.setContentSize(${w}, ${h}); w.webContents.setZoomFactor(${z}); return 1; })()`);
      await sleep(700);
      const f = await page.run(`${W(200)} const inView = s => { const e = document.querySelector(s); if (!e) return s + ' missing'; const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 ? '' : s + ' ' + JSON.stringify([r.left, r.top, r.right, r.bottom]); };
        const st = document.querySelector('#ldStage').getBoundingClientRect(), cv = document.querySelector('#ldCv').getBoundingClientRect();
        return {size: [innerWidth, innerHeight], bad: ['#ldApply', '#ldClose', '#ldUndo', '#ldName', '.ldLeft', '#ldProps', '#ldLayers', '#ldStage'].map(inView).filter(Boolean),
          stage: [Math.round(st.width), Math.round(st.height)], canvasIn: cv.width > 100 && cv.left >= st.left - 1 && cv.right <= st.right + 1 && cv.top >= st.top - 1 && cv.bottom <= st.bottom + 1};`);
      eq(f.bad, [], `everything in reach at ${w} x ${h}, ${z * 100}% (${f.size})`);
      ok(f.stage[0] >= 320 && f.stage[1] >= 180 && f.canvasIn, `the canvas fits its area at ${w} x ${h}, ${z * 100}%: ${JSON.stringify(f)}`);
      if (w === 1366 && z === 1) await shot('designer-1366x768');
    }
  } finally {
    await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; w.webContents.setZoomFactor(${wasB.z}); w.setBounds(${lit(wasB.b)}); if (${wasB.max}) w.maximize(); return 1; })()`);
    await page.run(layClean);
  }
});

test('the console fits common Windows sizes and 125% scaling: nothing scrolls sideways, every header button is in view with its name', async () => {
  const wasB = await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; return {b: w.getBounds(), max: w.isMaximized(), z: w.webContents.getZoomFactor()}; })()`);
  try {
    for (const [w, h, z] of [[1280, 720, 1], [1366, 768, 1], [1366, 768, 1.25], [1920, 1080, 1]]) {
      await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; if (w.isMaximized()) w.unmaximize(); w.setContentSize(${w}, ${h}); w.webContents.setZoomFactor(${z}); return 1; })()`);
      await sleep(700);
      const f = await page.run(`${W(200)} const hd = document.querySelector('header');
        const btns = [...hd.querySelectorAll('button, select')].filter(b => b.offsetWidth);
        const out = btns.map(b => { const r = b.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 ? '' : b.id + ' ' + JSON.stringify([r.left, r.right]); }).filter(Boolean);
        const unnamed = btns.filter(b => b.tagName === 'BUTTON' && !(b.getAttribute('aria-label') || '').trim() && !/[A-Za-z]{2}/.test(b.innerText)).map(b => b.id);
        const cols = ['#left', '#center', '#right'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.right <= innerWidth + 1 && r.width > 0; });
        return {size: [innerWidth, innerHeight], page: document.documentElement.scrollWidth, header: [hd.scrollWidth, hd.clientWidth], out, unnamed, cols,
          words: getComputedStyle(document.querySelector('#helpBtn .hl')).display !== 'none', menus: (() => { const bad = []; for (const t of document.querySelectorAll('.hmt')) { t.click(); const r = document.getElementById(t.id + 'L').getBoundingClientRect(); if (!(r.width > 200 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)) bad.push(t.id + ' ' + JSON.stringify(r)); t.click(); } return bad; })(), screens: document.querySelector('#openOut').innerText};`);
      const full = await page.run(`const u = document.querySelector('#updBtn'), h = document.querySelector('header'), was = [u.hidden, u.textContent]; u.hidden = false; u.textContent = '⬆ Update to 10.47.10'; hmBadge(12); hdrFit(); const r = [h.scrollWidth, h.clientWidth]; u.hidden = was[0]; u.textContent = was[1]; hmBadge(0); hdrFit(); return r;`);
      const at = `at ${w} x ${h}, ${z * 100}% (${f.size})`;
      ok(full[0] <= full[1] + 1, `also with the update button and the red number ${at}: ${full}`);
      ok(f.page <= f.size[0], `the page is no wider than the window ${at}: ${f.page}`);
      ok(f.header[0] <= f.header[1] + 1, `the header fits without scrolling ${at}: ${f.header}`);
      eq([f.out, f.unnamed, f.cols], [[], [], [true, true, true]], `every header button in view and named, the three columns in the window ${at}`);
      ok(/screens/i.test(f.screens), `▶ Screens (or ■ Close screens) keeps its words ${at}: ${f.screens}`);
      eq(f.menus, [], `every tab's list opens inside the window ${at}`);
      if (w === 1920) eq(f.words, true, 'at 1920 the buttons keep their words');
      if (process.env.PDSHOT) { const s = await page.call('Page.captureScreenshot', {format: 'png'}); fs.writeFileSync(path.join(process.env.PDSHOT, `console-${w}x${h}-${z * 100}.png`), Buffer.from(s.result.data, 'base64')); }
    }
  } finally {
    await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; w.webContents.setZoomFactor(${wasB.z}); w.setBounds(${lit(wasB.b)}); if (${wasB.max}) w.maximize(); return 1; })()`);
  }
});

test('layout designer: make a layout, add and edit elements, the mouse, layers, undo and redo, keys that leave text fields and the live keys alone; kept after a reload', async () => {
  try {
    await page.run(`if (!screenOpen('output')) openScreen('output'); ${W(1500)} const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); ${W(400)} return 1;`);
    const a = await page.run(`openLayoutDesigner(); ${W(200)} ldNew(); ${W(200)}
      for (const t of ['lyrics', 'text', 'shape', 'clock']) document.querySelector('#ldPane [data-add="' + t + '"]').click();
      ${W(300)} const els = ldBody().elements;
      return {id: LD.id, draft: !!LD.l.draft, rev: LD.l.rev, types: els.map(e => e.type), ids: els.map(e => e.id), layers: document.querySelectorAll('#ldLayers [data-lid]').length,
        nodes: document.querySelectorAll('#ldCv .layel').length, sel: LD.sel, state: document.querySelector('#ldState').textContent};`);
    eq(a.types, ['lyrics', 'text', 'shape', 'clock'], 'four elements added from the Elements panel');
    eq([a.layers, a.nodes], [4, 4], 'four layers, and four elements drawn on the canvas');
    ok(a.draft && a.rev === 0 && /Draft/.test(a.state), 'a new layout is a draft: ' + a.state);
    const [lyr, txt, shp, clk] = a.ids;
    // the properties: the custom text's words, and its position typed in
    const p = await page.run(`document.querySelector('#ldLayers [data-lid="${txt}"]').click(); ${W(150)}
      const t = document.querySelector('#ldp-bind-text'); t.focus(); t.value = 'Welcome home'; t.dispatchEvent(new Event('input', {bubbles: true})); t.dispatchEvent(new Event('change', {bubbles: true}));
      const x = document.querySelector('#ldp-x'); x.value = '120'; x.dispatchEvent(new Event('change', {bubbles: true})); ${W(200)}
      return {text: ldEl('${txt}').bind.text, x: ldEl('${txt}').x, drawn: document.querySelector('#ldCv .layel[data-id="${txt}"]').innerText};`);
    eq([p.text, p.x], ['Welcome home', 120], 'the words and the position from the properties');
    ok(p.drawn.includes('Welcome home'), 'drawn on the canvas: ' + p.drawn);
    // the mouse: drag the text 200 screen pixels to the right, one undo step
    const box = await page.run(`document.activeElement.blur(); const r = document.querySelector('#ldCv .layel[data-id="${txt}"]').getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2, k: LD.zoom.scale};`);
    const m = (type, x, y) => page.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await m('mousePressed', box.x, box.y); for (let i = 1; i <= 10; i++) await m('mouseMoved', box.x + 20 * i, box.y); await m('mouseReleased', box.x + 200, box.y);
    const dr = await page.run(`${W(200)} return {x: ldEl('${txt}').x, sel: LD.sel};`);
    ok(Math.abs(dr.x - (120 + 200 / box.k)) <= 41, `dragged by about ${Math.round(200 / box.k)} canvas pixels (snapping to the grid): ${dr.x}`);
    eq(dr.sel, [txt], 'the dragged element is selected');
    // keys: undo and redo; a text field keeps its own Ctrl+Z; the arrows nudge the selection, not the slides
    const k = await page.run(`const x = () => ldEl('${txt}').x, out = {};
      ${key('z', { ctrl: true }, 'document.body')} out.undo = x(); ${key('y', { ctrl: true }, 'document.body')} out.redo = x();
      const nm = document.querySelector('#ldName'); nm.focus(); ${key('z', { ctrl: true }, 'nm')} out.inField = x(); nm.blur();
      const li = live.index; ${key('ArrowRight', {}, 'document.body')} out.nudge = x(); ${key('ArrowRight', { shift: true }, 'document.body')} out.grid = x(); out.liveSame = live.index === li;
      ${key('Escape', {}, 'document.body')} out.esc = [LD.sel.length, !!live.clearText];
      ${key('ArrowRight', {}, 'document.body')} ${W(300)} out.liveNext = live.index === li + 1; ${key('ArrowLeft', {}, 'document.body')} ${W(300)}
      LD.sel = ['${txt}']; ${key('a', { ctrl: true }, 'document.body')} out.all = LD.sel.length;
      ${key('c', { ctrl: true }, 'document.body')} ${key('v', { ctrl: true }, 'document.body')} out.pasted = ldBody().elements.length;
      ${key('z', { ctrl: true }, 'document.body')} out.unpasted = ldBody().elements.length;
      LD.sel = ['${clk}']; ${key('d', { ctrl: true }, 'document.body')} out.dup = ldBody().elements.length; ${key('Delete', {}, 'document.body')} out.del = ldBody().elements.length;
      return out;`);
    eq([k.undo, k.redo, k.inField], [120, dr.x, dr.x], 'Ctrl+Z / Ctrl+Y undo and redo the drag; Ctrl+Z in the name field is the field\'s own');
    eq([k.nudge, k.grid, k.liveSame], [dr.x + 1, dr.x + 41, true], 'arrows nudge 1 px, Shift+arrows a grid step, and the slides stay where they are');
    eq(k.esc, [0, false], 'Esc selects nothing and does not clear the screens');
    eq(k.liveNext, true, 'with nothing selected, → still goes to the next slide');
    eq([k.all, k.pasted, k.unpasted, k.dup, k.del], [4, 8, 4, 5, 4], 'Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+Z, Ctrl+D, Delete');
    // layers: lock, hide, order, group, rename (the rename dialog comes up above the designer)
    const L = await page.run(`document.querySelector('#ldLayers [data-lock="${shp}"]').click(); ${W(100)} LD.sel = ['${shp}']; ${key('Delete', {}, 'document.body')}
      const out = {locked: ldEl('${shp}').locked, kept: !!ldEl('${shp}')};
      document.querySelector('#ldLayers [data-vis="${clk}"]').click(); ${W(100)} out.hidden = ldEl('${clk}').hidden;
      LD.sel = ['${lyr}']; document.querySelector('#ldLayers [data-ord="front"]').click(); ${W(100)} out.front = ldBody().elements.at(-1).id;
      LD.sel = ['${lyr}', '${txt}']; ${key('g', { ctrl: true }, 'document.body')} const g = ldEl('${lyr}').group; out.grouped = !!g && ldEl('${txt}').group === g;
      ${key('g', { ctrl: true, shift: true }, 'document.body')} out.ungrouped = !ldEl('${lyr}').group;
      document.querySelector('#ldLayers [data-ren="${txt}"]').dispatchEvent(new MouseEvent('dblclick', {bubbles: true})); ${W(300)}
      const card = document.querySelector('#modal.open .card').getBoundingClientRect(), top = document.elementFromPoint(card.left + card.width / 2, card.top + 20);
      out.dialogOnTop = !!(top && top.closest('#modal')); document.querySelector('#askIn').value = 'Welcome'; document.querySelector('#modal [data-s]').click(); ${W(200)}
      out.renamed = ldEl('${txt}').name; out.layerName = document.querySelector('#ldLayers [data-ren="${txt}"]').textContent.trim();
      const nm = document.querySelector('#ldName'); nm.value = 'Sunday Morning Main'; nm.dispatchEvent(new Event('change')); out.name = LD.l.name;
      return out;`);
    eq([L.locked, L.kept, L.hidden, L.front], [true, true, true, lyr], 'a locked layer is not deleted; hide; bring to the front');
    eq([L.grouped, L.ungrouped], [true, true], 'Ctrl+G groups, Ctrl+Shift+G ungroups');
    eq([L.dialogOnTop, L.renamed, L.layerName], [true, 'Welcome', 'Welcome'], 'the rename dialog is above the designer, and the layer is renamed');
    eq(L.name, 'Sunday Morning Main', 'the layout renamed');
    await shot('designer-editing');
    // saved as it goes: still there after the console is reloaded, and opens again as it was
    await sleep(700); await reloadMain();
    const back = await page.run(`const l = slGet(${lit(a.id)}); openLayoutDesigner(l.id); ${W(500)}
      return {name: l.name, draft: !!l.draft, n: slWorking(l).elements.length, nodes: document.querySelectorAll('#ldCv .layel').length, text: slWorking(l).elements.find(e => e.type === 'text').bind.text};`);
    eq(back, { name: 'Sunday Morning Main', draft: true, n: 4, nodes: 4, text: 'Welcome home' }, 'the layout after a reload');
  } finally { await page.run(layClean); }
});

test('layout designer: layouts on outputs; a draft edited during the service stays off the screens until Apply to Live; several layouts at once; preview and revert in the Display Manager', async () => {
  const DRAFT = 'DRAFT-ONLY-5521';
  try {
    const ids = await page.run(`const tpl = id => slAdd(slTemplate(id));
      const a = tpl('t-classic-worship'), b = tpl('t-lobby-announcements'), c = tpl('t-livestream-lower-third'); for (const l of [a, b, c]) slApply(l);
      const over = outFromPreset('overflow', db.outputs); db.outputs.push(over); const lob = outFromPreset('lobby', db.outputs); db.outputs.push(lob);
      const ls = outFromPreset('livestream', db.outputs); db.outputs.push(ls); save(); syncScreens();
      for (const o of [over, lob, ls]) { await host.displayAssign(o.id, 'window'); await openOutputWin(o.id); }
      slAssign('main', a.id); slAssign(over.id, a.id); slAssign(lob.id, b.id); slAssign(ls.id, c.id);
      if (!screenOpen('output')) openScreen('output'); ${W(3000)}
      const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); ${W(1200)}
      const P = livePayload().lays; return {a: a.id, b: b.id, c: c.id, over: over.id, lob: lob.id, ls: ls.id, words: live.slides[0].text.split('\\n')[0],
        n: Object.fromEntries(Object.entries(P.byOut).map(([k, v]) => [k, P.defs[v].elements.length]))};`, 30000);
    const win = { output: await output(), over: await connect(u => u.includes('id=' + ids.over)), lob: await connect(u => u.includes('id=' + ids.lob)), ls: await connect(u => u.includes('id=' + ids.ls)) };
    const outIds = { output: 'main', over: ids.over, lob: ids.lob, ls: ids.ls };
    for (const [k, c] of Object.entries(win)) eq(await layCount(c), ids.n[outIds[k]], `${k} draws its layout's ${ids.n[outIds[k]]} elements`);
    const words = c => c.run(`return document.querySelector('.layhost').innerText;`);
    for (const k of ['output', 'over']) ok((await words(win[k])).toLowerCase().includes(ids.words.toLowerCase()), `${k}: the live words in the layout's lyrics`);
    ok(!(await words(win.lob)).toLowerCase().includes(ids.words.toLowerCase()), 'the lobby layout has no lyrics');
    eq(await win.output.run(`return document.querySelector('.layer.txt').innerText.trim();`), '', 'the Output\'s own words layer is empty under a layout (no double words)');
    await shot('output-classic-worship', 'view=output');
    // a draft during the service: the screens keep the applied version, and the slides go on
    await page.run(`openLayoutDesigner(${lit(ids.a)}); ${W(300)} ldAdd('text'); const id = LD.sel[0]; ldSetEl(id, e => { e.bind.text = ${lit(DRAFT)}; }); ${W(600)}
      const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 1); ${W(1000)} return 1;`);
    const next = await page.run(`return live.slides[1].text.split('\\n')[0];`);
    for (const k of ['output', 'over']) { const t = await words(win[k]); ok(!t.includes(DRAFT), `${k} does not show the draft`); ok(t.toLowerCase().includes(next.toLowerCase()), `${k} follows the service while the layout is edited`); }
    ok(!(await page.run(`return JSON.stringify(livePayload());`)).includes(DRAFT), 'the draft is not in the live state');
    await shot('designer-draft-during-service');
    await page.run(`document.querySelector('#ldApply').click(); ${W(1200)} return 1;`);
    for (const k of ['output', 'over']) ok((await words(win[k])).includes(DRAFT), `${k} shows it after ✓ Apply to Live`);
    eq(await page.run(`return [slGet(${lit(ids.a)}).rev, !!slGet(${lit(ids.a)}).draft, slGet(${lit(ids.a)}).history.length];`), [2, false, 1], 'version 2 applied, version 1 kept');
    // the Display Manager: preview a draft without touching the screen, then revert the output to its own rendering
    await page.run(`ldSetEl(LD.sel[0], e => { e.bind.text = 'SECOND-DRAFT-77'; }); await ldClose(); await openDisplayManager(${lit(ids.over)}); ${W(1200)}
      document.querySelector('#dmLayPv').click(); ${W(1500)} return 1;`);
    const pv = await page.run(`return document.querySelector('#dmPv').innerText;`);
    ok(pv.includes('SECOND-DRAFT-77'), 'the Display Manager previews the draft: ' + pv.slice(0, 80));
    ok(!(await words(win.over)).includes('SECOND-DRAFT-77'), 'and the screen does not change');
    await shot('display-manager-layout');
    await page.run(`document.querySelector('#dmLayOff').click(); ${W(1500)} return 1;`);
    eq(await win.over.run(`${W(300)} return document.querySelectorAll('.layhost').length;`), 0, 'Revert to standard: the layout is gone from the overflow screen');
    ok((await win.over.run(`return document.querySelector('.layer.txt').innerText;`)).toLowerCase().includes(next.toLowerCase()), 'and it draws the words itself again');
    eq(await layCount(win.output), ids.n.main + 1, 'the Output keeps its layout');
    for (const c of Object.values(win)) c.close();
  } finally { await page.run(layClean); }
});

test('layout designer: sermon notes and stage messages in a layout reach only a confidence monitor that may show them, even from a malformed layout; Privacy Lock covers a livestream layout', async () => {
  const NOTE = 'PRIVATE-LAYNOTE-8812', MSG = 'PRIVATE-LAYSTAGE-3307';
  try {
    const ids = await page.run(`const bad = {id: 'bad-layout', name: 'Malformed', rev: 4, schema: 1, canvas: {w: 1920, h: 1080}, background: {kind: 'color', color: '#000000'},
        elements: [{id: 'n1', type: 'sermonNotes', x: 0, y: 0, w: 900, h: 500, outputs: ['audience', 'stream', 'confidence'], style: {}, bind: {}},
          {id: 'm1', type: 'stageMessage', x: 0, y: 500, w: 900, h: 200, outputs: 'audience', style: {}, bind: {text: 1}},
          {id: 'l1', type: 'lyrics', x: 900, y: 0, w: 1000, h: 600, style: {size: 60}, bind: {only: 'notes'}, notes: 'x', outputs: ['audience', 'stream', 'confidence']},
          {id: 'c1', type: 'camera', x: 900, y: 600, w: 640, h: 360, bind: {cam: 'stream'}}, {type: 'nope'}, null, 'x']};
      db.screenLayouts.push(bad);   // straight into the library: not through the designer, a file or migrate()
      const over = outFromPreset('overflow', db.outputs); over.layoutId = bad.id; db.outputs.push(over);
      const ls = outFromPreset('livestream', db.outputs); ls.layoutId = bad.id; db.outputs.push(ls);
      const pas = outFromPreset('pastor', db.outputs, structuredClone(FB_PRESETS.preacher.boxes)); pas.layoutId = bad.id; db.outputs.push(pas);
      db.settings.screens.output.layoutId = bad.id; save(); syncScreens();
      for (const o of [over, ls, pas]) { await host.displayAssign(o.id, 'window'); await openOutputWin(o.id); }
      if (!screenOpen('output')) openScreen('output'); ${W(3000)} return {over: over.id, ls: ls.id, pas: pas.id};`, 30000);
    const rec = `window.__got = []; const bc2 = new BroadcastChannel('sanctuary-live'); bc2.onmessage = e => window.__got.push(JSON.stringify(e.data));
      window.addEventListener('message', e => { try { window.__got.push(JSON.stringify(e.data)); } catch {} });
      if (window.sanctuaryHost && window.sanctuaryHost.onPrivate) window.sanctuaryHost.onPrivate(p => window.__got.push('PRIVATE ' + JSON.stringify(p))); return 1;`;
    const win = { output: await output() };
    for (const k of ['over', 'ls', 'pas']) win[k] = await connect(u => u.includes('id=' + ids[k]));
    for (const c of Object.values(win)) await c.run(rec);
    await page.run(`svc().notes = {text: ${lit(NOTE)}, size: 100}; live.notesOn = true; live.stageMsg = ${lit(MSG)};
      const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 0); ${W(1500)} return 1;`);
    const pub = await page.run(`const P = livePayload().lays; return Object.entries(P.byOut).map(([o, k]) => [o, k, P.defs[k].elements.map(e => e.type)]);`);
    for (const [o, k, types] of pub) {
      if (k.endsWith('.confidence')) ok(types.includes('sermonNotes') && types.includes('stageMessage'), `the confidence copy keeps its private elements: ${types}`);
      else ok(!types.includes('sermonNotes') && !types.includes('stageMessage'), `${o} (${k}): no private elements in its public copy: ${types}`);
    }
    for (const k of ['output', 'over', 'ls']) {
      const got = await win[k].run(`return window.__got.join('\\n') + '\\n' + document.body.innerText;`);
      ok(got.length > 100, `${k} received the live state`);
      ok(!got.includes(NOTE) && !got.includes(MSG), `${k} (public) was never sent, nor shows, the notes or the stage message`);
      eq(await win[k].run(`return document.querySelectorAll('.layhost .layel').length;`), 2, `${k}: only the lyrics and the camera of the malformed layout`);
    }
    const pas = await win.pas.run(`${W(300)} return document.querySelector('.layhost') ? document.querySelector('.layhost').innerText : '';`);
    ok(pas.includes(NOTE) && pas.includes(MSG), 'the pastor\'s confidence monitor shows the notes and the stage message in its layout: ' + pas.slice(0, 80));
    await shot('pastor-confidence-layout', 'id=' + ids.pas);
    // Privacy Lock: the livestream output's layout (its camera included) gives way to the privacy screen, and comes back after
    await page.run(`privCfg().text = 'Locked screen'; privacyLockSet(true); ${W(1200)} return 1;`);
    const locked = await win.ls.run(`return {lay: document.querySelectorAll('.layhost').length, vids: [...document.querySelectorAll('video')].filter(v => v.srcObject && v.srcObject.active && !v.closest('[hidden]')).length, text: document.body.innerText};`);
    eq(locked.lay, 0, 'Privacy Lock: no layout on the livestream output');
    ok(/Locked screen/.test(locked.text) && !locked.text.toLowerCase().includes((await page.run(`return live.slides[0].text.split('\\n')[0];`)).toLowerCase()), 'it shows the privacy screen, not the words: ' + locked.text.slice(0, 60));
    ok(await win.over.run(`return document.querySelectorAll('.layhost').length;`) === 1, 'the overflow (audience) output keeps its layout');
    await page.run(`privacyLockSet(false); privacySet(false); ${W(1200)} return 1;`);
    eq(await win.ls.run(`${W(300)} return document.querySelectorAll('.layhost').length;`), 1, 'unlocked: the livestream layout is back');
    for (const c of Object.values(win)) c.close();
  } finally {
    await page.run(`privacyLockSet(false); privacySet(false); live.notesOn = false; live.stageMsg = ''; delete svc().notes; broadcast(); return 1;`);
    await page.run(layClean);
  }
});

test('layout designer: an output showing a layout stays right through a display change, and comes back after its page crashes', async () => {
  try {
    const id = await page.run(`const l = slAdd(slTemplate('t-classic-worship')); slApply(l); const o = outFromPreset('overflow', db.outputs); o.layoutId = l.id; db.outputs.push(o); save(); syncScreens();
      await host.displayAssign(o.id, 'window'); await openOutputWin(o.id); ${W(2500)} const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); ${W(800)} return o.id;`);
    let s = await connect(u => u.includes('id=' + id));
    const n = await layCount(s); ok(n > 0, 'the overflow output shows its layout');
    // a display connected and one taken away (as Windows reports them): checked, and the layout is drawn once, as before
    await inMain(`(() => { const s = ${SCR}; s.emit('display-added', {}, s.getPrimaryDisplay()); return 1; })()`); await sleep(1500);
    await inMain(`(() => { const s = ${SCR}, p = s.getPrimaryDisplay(); s.emit('display-removed', {}, {...p, id: 4242, label: 'TEST GONE'}); return 1; })()`); await sleep(2500);
    eq(await s.run(`return [document.querySelectorAll('.layhost').length, document.querySelectorAll('.layhost .layel').length];`), [1, n], 'after the display changes: one layout, all of it');
    // its page crashes: reloaded on its own, and the layout and live words come back
    const before = (logText().match(/stopped \(crashed\): reloading it/g) || []).length;
    await inMain(`(() => { const { BrowserWindow } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('id=${id}')); w.webContents.forcefullyCrashRenderer(); return 1; })()`);
    for (let i = 0; i < 30 && (logText().match(/stopped \(crashed\): reloading it/g) || []).length === before; i++) await sleep(300);
    ok((logText().match(/stopped \(crashed\): reloading it/g) || []).length > before, 'the crash is logged and the output reloaded');
    await sleep(3000); try { s.close(); } catch {}
    s = await connect(u => u.includes('id=' + id));
    eq(await layCount(s), n, 'the layout is drawn again after the crash');
    const w = await page.run(`return live.slides[live.index].text.split('\\n')[0];`);
    ok((await s.run(`return document.querySelector('.layhost').innerText;`)).toLowerCase().includes(w.toLowerCase()), 'with the live words');
    ok((await page.run(`return live.index;`)) >= 0, 'the console kept working');
    s.close();
  } finally { await page.run(layClean); }
});

test('layout designer: layouts are in backups and restored with them; layout files export without displays and import checked', async () => {
  const dir = JSON.stringify(BKDIR);
  try {
    const r = await page.run(`const l = slAdd(slTemplate('t-scripture-focus')); slApply(l); slAssign('main', l.id);
      const st = db.settings; st.backupRoot = ${dir}; st.backupOn = true; save(); await runBackup(true);
      const name = l.name; slRemove(l.id); const gone = !slGet(l.id);
      const conf = window.confirm; window.confirm = () => true;
      await restoreBackup(); ${W(300)} document.querySelector('[data-rs^="library-"]').click(); ${W(1500)}
      window.confirm = conf; document.querySelectorAll('#modal [data-x]').forEach(b => b.click());
      const back = slGet(l.id); return {id: l.id, name, gone, back: back && back.name, rev: back && back.rev, n: back && back.elements.length, assigned: db.settings.screens.output.layoutId};`, 30000);
    ok(r.gone, 'deleted before restoring');
    eq([r.back, r.rev, r.assigned], [r.name, 1, r.id], 'restored from the backup, still on the Output');
    const bk = fs.readdirSync(BKDIR).filter(n => /^library-\d{4}-\d\d-\d\d\.json$/.test(n)).sort().pop();
    ok(JSON.parse(fs.readFileSync(path.join(BKDIR, bk), 'utf8')).screenLayouts.some(l => l.id === r.id), 'the backup file holds the layout');
    // export and import: no display, computer or output in the file; a copy with a new id and name; bad files refused
    const x = await page.run(`const l = slGet(${lit(r.id)}); const text = JSON.stringify(slExportFile([l], db.media, '1.38.0'));
      const imp = slImportFile(text, slList(), db.media); const c = imp.layouts[0];
      const tries = {proto: '{"format":"sanctuarycue-layouts","version":1,"layouts":[{"id":"x","__proto__":{"polluted":1}}]}', big: 'x'.repeat(SL_LIMITS.fileBytes + 10),
        future: JSON.stringify({format: 'sanctuarycue-layouts', version: 99, layouts: []}), other: JSON.stringify({format: 'something-else', version: 1, layouts: []}), junk: '{"format":'};
      const refused = Object.fromEntries(Object.entries(tries).map(([k, t]) => { const r = slImportFile(t, slList(), db.media); return [k, r.problems.length > 0 && r.layouts.length === 0]; }));
      if (c) slList().push(c); save();
      return {text, newId: c && c.id, newName: c && c.name, rev: c && c.rev, problems: imp.problems, refused, polluted: ({}).polluted === 1};`);
    ok(!/layoutId|displayId|"display"|"screens"|"outputs":\[\{/.test(x.text), 'the file holds no display or output assignment');
    ok(/"format":"sanctuarycue-layouts"/.test(x.text) && /"version":1/.test(x.text), 'the documented format and version');
    ok(x.newId && x.newId !== r.id && x.newName !== r.name && x.rev === 0, 'imported as a copy, not applied yet: ' + JSON.stringify([x.newId, x.newName, x.rev]));
    eq(x.problems, [], 'no problems with a good file');
    eq(x.refused, { proto: true, big: true, future: true, other: true, junk: true }, 'bad files are refused whole');
    eq(x.polluted, false, 'nothing in a file reaches Object.prototype');
  } finally { await page.run(layClean); }
});

test('layout designer: a Foldback with a Pastor layout opened while the operator\'s monitor is unplugged stays hidden and is sent nothing private; shown with its notes when the monitor is back', async () => {
  const NOTE = 'PRIVATE-FBLAY-6603';
  const fbWin = `require('electron').BrowserWindow.getAllWindows().find(x => /view=stage$/.test(x.webContents.getURL()))`;
  const restore = () => inMain(`(() => { const s = ${SCR}; if (globalThis.__realAll) s.getAllDisplays = globalThis.__realAll; if (globalThis.__realPrim) s.getPrimaryDisplay = globalThis.__realPrim;
    if (globalThis.__fbWatch) process.mainModule.require('electron').app.off('browser-window-created', globalThis.__fbWatch); globalThis.__fbWatch = null; return 1; })()`);
  try {
    await page.run(`closeScreen('foldback'); const l = slAdd(slTemplate('t-pastor-confidence')); slApply(l); slAssign('fb1', l.id);
      Object.assign(db.settings.screens.foldback, {enabled: true, display: 'window'}); svc().notes = {text: ${lit(NOTE)}, size: 100}; live.notesOn = true; save(); syncScreens(); ${W(1000)} return 1;`);
    await inMain(`(() => { const { app } = process.mainModule.require('electron'); globalThis.__fbShown = []; globalThis.__fbPriv = [];
      globalThis.__fbWatch = (_e, w) => { const url = () => { try { return w.webContents.getURL(); } catch { return ''; } };
        w.on('show', () => globalThis.__fbShown.push(url()));
        const send = w.webContents.send.bind(w.webContents); w.webContents.send = (ch, ...a) => { if (ch === 'private-state') globalThis.__fbPriv.push(url()); return send(ch, ...a); }; };
      app.on('browser-window-created', globalThis.__fbWatch); return 1; })()`);
    await inMain(`(() => { const s = ${SCR}, p = s.getPrimaryDisplay(); globalThis.__realAll ||= s.getAllDisplays; globalThis.__realPrim ||= s.getPrimaryDisplay;
      const pj = {id: 985, label: 'TEST PROJECTOR', bounds: {x: p.bounds.x + p.bounds.width + ${GAP}, y: p.bounds.y, width: 1280, height: 720}, workArea: {x: p.bounds.x + p.bounds.width + ${GAP}, y: p.bounds.y, width: 1280, height: 720}, size: {width: 1280, height: 720}, scaleFactor: 1, rotation: 0, internal: false};
      s.getAllDisplays = () => [pj]; s.getPrimaryDisplay = () => pj; s.emit('display-removed', {}, p); return 1; })()`);
    await sleep(1200);
    await page.run(`openScreen('foldback'); ${W(3000)} const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); live.stageMsg = 'PRIVATE-FBSTAGE-1'; broadcast(); ${W(800)} openScreen('foldback'); ${W(800)} return 1;`);
    await inMain(`(() => { process.mainModule.require('./desktop/windows').placeScreens('test: placed again without an operator display'); return 1; })()`);
    await sleep(2000);
    const st = await inMain(`(() => { const require = process.mainModule.require, w = ${fbWin}; return w ? {visible: w.isVisible()} : null; })()`);
    ok(st, 'the Foldback was opened'); eq(st.visible, false, 'it stays hidden with no display set for the operator');
    const seen = await inMain(`(() => ({shown: globalThis.__fbShown.filter(u => /view=stage/.test(u) || !u), priv: globalThis.__fbPriv.filter(u => /view=stage/.test(u) || !u)}))()`);
    eq(seen, { shown: [], priv: [] }, 'never shown, never sent private content');
    const fb = await connect(u => /view=stage$/.test(u));
    const t = await fb.run(`${W(300)} return {lay: document.querySelectorAll('.layhost').length, text: document.body.innerText};`);
    eq(t.lay, 1, 'it draws its layout (hidden)'); ok(!t.text.includes(NOTE) && !t.text.includes('PRIVATE-FBSTAGE-1'), 'without the notes or the stage message');
    // the operator's monitor is back: shown as a window there, and sent its private content then; the layout shows the notes
    await inMain(`(() => { const s = ${SCR}; s.getAllDisplays = globalThis.__realAll; s.getPrimaryDisplay = globalThis.__realPrim; s.emit('display-added', {}, s.getPrimaryDisplay()); return 1; })()`);
    await sleep(3500);
    eq((await inMain(`(() => { const require = process.mainModule.require, w = ${fbWin}; return w && w.isVisible(); })()`)), true, 'shown again on the operator\'s monitor');
    const t2 = await fb.run(`${W(500)} return document.querySelector('.layhost').innerText;`);
    ok(t2.includes(NOTE) && t2.includes('PRIVATE-FBSTAGE-1'), 'its layout now shows the sermon notes and the stage message: ' + t2.slice(0, 80));
    fb.close();
  } finally {
    await restore();
    await page.run(`closeScreen('foldback'); live.stageMsg = ''; live.notesOn = false; delete svc().notes; db.settings.screens.foldback.enabled = false; broadcast(); ${W(500)} return 1;`);
    await page.run(layClean);
  }
});

test('layouts 1.38.1: pictures and videos show in the designer and Display Manager previews; a missing file is said; quick changes end on the last choice', async () => {
  try {
    const r = await page.run(`await importStock(); const imgs = db.media.filter(m => m.type === 'image'), vid = db.media.find(m => m.type === 'video');
      const l = slAdd(null, 'Media preview'); openLayoutDesigner(l.id); ${W(400)}
      const node = id => document.querySelector('#ldCv .layel[data-id="' + id + '"]');
      const ok = id => { const i = node(id) && node(id).querySelector('img'); return !!(i && i.complete && i.naturalWidth > 0); };
      ldAdd('image'); const im = LD.sel[0]; ldSetEl(im, e => { e.bind.mediaId = imgs[0].id; }); ${W(1500)}
      const picture = ok(im);
      ldAdd('video'); const vd = LD.sel[0]; ldSetEl(vd, e => { e.bind.mediaId = vid.id; }); ${W(2500)}
      const v = node(vd).querySelector('video'), video = !!(v && v.readyState >= 2 && !v.paused);
      ldSetEl(im, e => { e.bind.mediaId = 'missing-file-1'; }); ${W(800)}
      const missing = node(im).innerText;
      // four changes before any file arrives: the last one wins, shown once
      for (const m of [imgs[1], imgs[2], imgs[1], imgs[3]]) ldSetEl(im, e => { e.bind.mediaId = m.id; });
      ${W(1500)} const shown = [...node(im).querySelectorAll('img')].map(i => i.src), want = await opMediaURL(imgs[3].id);
      // the Display Manager's preview of the same draft, on an output using it
      const over = outFromPreset('overflow', db.outputs); db.outputs.push(over); save(); slApply(l); slAssign(over.id, l.id); await ldClose();
      await openDisplayManager(over.id); ${W(1200)} document.querySelector('#dmLayPv').click(); ${W(3000)}
      const pv = document.querySelector('#dmPv'), pi = pv.querySelector('.layhost img'), pvid = pv.querySelector('.layhost video');
      const dm = {img: !!(pi && pi.complete && pi.naturalWidth > 0), video: !!(pvid && pvid.readyState >= 2)};
      document.querySelectorAll('#modal.open [data-x]').forEach(b => b.click());
      return {picture, video, missing, shown, want, dm};`, 40000);
    ok(r.picture, 'the designer shows the picture');
    ok(r.video, 'the designer shows the video, playing');
    ok(/Missing picture/.test(r.missing), 'a missing picture is said: ' + r.missing);
    eq(r.shown, [r.want], 'after quick changes, only the last picture is shown');
    ok(r.dm.img && r.dm.video, 'the Display Manager previews the picture and the video: ' + JSON.stringify(r.dm));
  } finally { await page.run(layClean); }
});

test('layouts 1.38.1: fit, looping, QR colours, ticker, lower-third accent, sermon-notes size and the theme update at once without loading media again; a video shown twice survives losing its decoder', async () => {
  const r = await page.run(`await importStock(); const img = db.media.find(m => m.type === 'image'), vid = db.media.find(m => m.type === 'video');
    const hostEl = document.createElement('div'); hostEl.style.cssText = 'position:fixed;left:0;top:0;width:960px;height:540px;z-index:-1'; document.body.appendChild(hostEl);
    let draws = 0; const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function(...a){ draws++; return di.apply(this, a); };
    const v = createLayoutView(hostEl, {mediaURL: opMediaURL, kind: 'confidence', allowPrivate: true});
    const E = (id, type, x, y, style = {}, bind = {}, more = {}) => ({id, type, x, y, w: 600, h: 340, style, bind, outputs: ['confidence'], ...more});
    let els = [E('img1', 'image', 0, 0, {fit: 'cover'}, {mediaId: img.id}), E('vid1', 'video', 640, 0, {fit: 'cover'}, {mediaId: vid.id, loop: true}),
      E('vid2', 'video', 1280, 0, {fit: 'cover'}, {mediaId: vid.id, loop: true}), E('qr1', 'qr', 0, 360, {color: '#000000', bgColor: '#ffffff'}, {text: 'https://example.org'}),
      E('tk1', 'ticker', 640, 360, {speed: 'slow', size: 40}, {text: 'Coffee after the service', live: false}), E('lt1', 'lowerThird', 1280, 360, {accent: '#ff0000'}),
      E('sn1', 'sermonNotes', 0, 720, {size: 100}), E('ly1', 'lyrics', 640, 720, {size: 60})];
    const body = () => ({canvas: {w: 1920, h: 1080}, background: {kind: 'color', color: '#000000'}, elements: els.map((e, i) => slCleanEl(e, i))});
    const S = th => ({slide: {text: 'Amazing grace'}, theme: th, lt: {l1: 'Pastor Sam', l2: 'Welcome'}, notes: {text: 'Point\\n'.repeat(120), size: 100, page: 0}});
    v.render(body(), S({font: 'Georgia', color: '#ff0000'})); ${W(3500)}
    const n = id => v.node(id), q = (id, s) => n(id).querySelector(s);
    const before = {img: q('img1', 'img'), vid: q('vid1', 'video'), videos: hostEl.querySelectorAll('video').length, mirror: !!q('vid2', 'canvas'),
      tick: parseFloat(q('tk1', '.laytkin').style.animationDuration)};
    const t0 = before.vid.currentTime;
    const set = (id, f) => { const e = els.find(x => x.id === id); f(e); };
    set('img1', e => { e.style.fit = 'contain'; }); set('vid1', e => { e.bind.loop = false; e.style.fit = 'contain'; });
    set('qr1', e => { e.style.color = '#ff0000'; e.style.bgColor = '#00ff00'; }); set('tk1', e => { e.style.speed = 'fast'; e.style.size = 60; });
    set('lt1', e => { e.style.accent = '#00ff00'; }); set('sn1', e => { e.style.size = 80; });
    v.render(body(), S({font: 'Arial', color: '#00ff00'})); ${W(600)}
    const after = {sameImg: q('img1', 'img') === before.img, imgFit: before.img.style.objectFit, sameVid: q('vid1', 'video') === before.vid, loop: before.vid.loop,
      vidFit: before.vid.style.objectFit, kept: before.vid.currentTime >= t0, qr: [q('qr1', 'rect').getAttribute('fill'), q('qr1', 'path').getAttribute('fill')],
      tickSize: q('tk1', '.laytkin').style.fontSize, tick: parseFloat(q('tk1', '.laytkin').style.animationDuration), accent: q('lt1', '.laylt').style.getPropertyValue('--ac'),
      notes: q('sn1', '.laynotes').style.fontSize, ly: [getComputedStyle(n('ly1').firstElementChild).color, n('ly1').firstElementChild.style.fontFamily]};
    // the element decoding the shared video is deleted: the other one takes the video over, still playing, where it was
    const tBefore = before.vid.currentTime; els = els.filter(e => e.id !== 'vid1'); v.render(body(), S({font: 'Arial', color: '#00ff00'})); ${W(1500)}
    const v2 = q('vid2', 'video');
    const handed = {video: !!v2, same: v2 === before.vid, playing: !!(v2 && !v2.paused), on: !!(v2 && v2.currentTime >= tBefore), canvas: !!q('vid2', 'canvas'), videos: hostEl.querySelectorAll('video').length, stats: v._stats().videos};
    // shown again by a new element, it is drawn from vid2's decoder; then vid2 is hidden: the new one takes it over
    els.push(E('vid3', 'video', 1280, 720, {fit: 'cover'}, {mediaId: vid.id})); v.render(body(), S({font: 'Arial', color: '#00ff00'})); ${W(1500)}
    const mirror3 = {canvas: !!q('vid3', 'canvas'), drawn: q('vid3', 'canvas') ? q('vid3', 'canvas').width > 0 : false};
    set('vid2', e => { e.hidden = true; }); v.render(body(), S({font: 'Arial', color: '#00ff00'})); ${W(1500)}
    const v3 = q('vid3', 'video'), hid = {video: !!v3, playing: !!(v3 && !v3.paused), videos: hostEl.querySelectorAll('video').length};
    // destroyed: the video lets go of its file and no frames are drawn any more
    const last = v3; v.destroy(); const d0 = draws; ${W(800)}
    const gone = {draws: draws - d0, src: last ? last.getAttribute('src') : null, paused: last ? last.paused : true, left: hostEl.querySelectorAll('video,canvas').length};
    CanvasRenderingContext2D.prototype.drawImage = di; hostEl.remove();
    return {before: {videos: before.videos, mirror: before.mirror, tick: before.tick}, after, handed, mirror3, hid, gone};`, 40000);
  eq([r.before.videos, r.before.mirror], [1, true], 'one video decoded for two elements, the second drawn from it');
  ok(r.after.sameImg && r.after.imgFit === 'contain', 'picture fit changed in place: ' + JSON.stringify(r.after));
  ok(r.after.sameVid && r.after.loop === false && r.after.vidFit === 'contain' && r.after.kept, 'video fit and looping changed in place, still where it was');
  eq(r.after.qr, ['#00ff00', '#ff0000'], 'QR colours');
  ok(r.after.tickSize === '60px' && r.after.tick < r.before.tick, `ticker size and speed (${r.before.tick}s → ${r.after.tick}s)`);
  eq(r.after.accent, '#00ff00', 'lower-third accent'); eq(r.after.notes, '80px', 'sermon notes size');
  ok(r.after.ly[0] === 'rgb(0, 255, 0)' && /Arial/.test(r.after.ly[1]), 'text left on the theme follows a theme change: ' + r.after.ly);
  ok(r.handed.video && r.handed.same && r.handed.playing && r.handed.on && !r.handed.canvas && r.handed.videos === 1 && r.handed.stats === 1, 'the copy took the video over, playing on: ' + JSON.stringify(r.handed));
  ok(r.mirror3.canvas && r.mirror3.drawn, 'a new copy draws the moved video');
  ok(r.hid.video && r.hid.playing && r.hid.videos === 1, 'hidden on a screen, the decoder moves to the copy still shown: ' + JSON.stringify(r.hid));
  ok(r.gone.draws === 0 && !r.gone.src && r.gone.paused && r.gone.left === 0, 'destroyed: no frames drawn, the video let go: ' + JSON.stringify(r.gone));
});

test('layouts 1.38.1: Black and Output off cover layouts on every audience output, its own item included; Words, alerts, logo and timer switches work inside layouts', async () => {
  try {
    const ids = await page.run(`const l = slAdd(null, 'Layers'); const d = slEnsureDraft(l);
      d.elements = [{type: 'lyrics', x: 0, y: 0, w: 1920, h: 400}, {type: 'logo', x: 0, y: 420, w: 600, h: 200}, {type: 'countdown', x: 640, y: 420, w: 600, h: 200, bind: {mode: 'timer'}},
        {type: 'announcement', x: 1280, y: 420, w: 640, h: 200, bind: {text: 'STATIC-ANN-1'}}, {type: 'text', x: 0, y: 640, w: 900, h: 200, bind: {text: 'STATIC-TEXT-1'}},
        {type: 'nextSlide', x: 960, y: 640, w: 960, h: 400}].map((e, i) => slCleanEl(e, i));
      slApply(l); db.settings.logoMediaId = ''; db.settings.churchName = 'CHURCH-NAME-X';
      const over = outFromPreset('overflow', db.outputs); db.outputs.push(over);
      const lob = outFromPreset('lobby', db.outputs); lob.ownItem = svc().items.find(i => i.type === 'text').id; db.outputs.push(lob);
      save(); syncScreens(); for (const o of [over, lob]) { await host.displayAssign(o.id, 'window'); await openOutputWin(o.id); }
      slAssign(over.id, l.id); slAssign(lob.id, l.id);
      live.timer = {...live.timer, remaining: 125, running: false, showOnOutput: true}; live.message = 'LIVE-ALERT-1';
      const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); ${W(2500)}
      return {over: over.id, lob: lob.id, words: live.slides[0].text.split('\\n')[0].toLowerCase(), next: live.slides[1].text.split('\\n')[0].toLowerCase(), timer: fmtTime(125000),
        own: (svc().items.find(i => i.type === 'text').slides || [{}])[0].text || ''};`, 30000);
    const over = await connect(u => u.includes('id=' + ids.over)), lob = await connect(u => u.includes('id=' + ids.lob));
    const seen = c => c.run(`${W(200)} return document.body.innerText.toLowerCase();`);
    let t = await seen(over);
    for (const [what, s] of [['words', ids.words], ['next slide', ids.next], ['logo', 'church-name-x'], ['timer', ids.timer.toLowerCase()], ['alert', 'live-alert-1'], ['static text', 'static-text-1']])
      ok(t.includes(s), `overflow shows the ${what} (${s}): ${t.slice(0, 120)}`);
    t = await seen(lob);
    ok(!t.includes('live-alert-1') && t.includes('static-ann-1'), 'lobby (alerts off): the announcement keeps its own text, not the live alert');
    ok(!t.includes(ids.timer.toLowerCase()), 'lobby (timer off): no live timer');
    ok(t.includes('church-name-x'), 'lobby (its own item): the logo element still shows the logo');
    ok(!t.includes(ids.words), 'lobby: not the service\'s words');
    // the global Black, then Output off: both outputs' layouts (and the lobby's own item) are covered
    for (const [name, on, offJs] of [['Black', `live.black = true; broadcast();`, `live.black = false; broadcast();`], ['Output off', `toggleOutput();`, `toggleOutput();`]]) {
      await page.run(`${on} ${W(1200)} return 1;`);
      for (const [k, c] of [['overflow', over], ['lobby', lob]]) {
        // the layout is hidden, and the screen's black layer covers what its own stage draws (the lobby's own item too)
        const s = await c.run(`const h = document.querySelector('.layhost'), b = document.querySelector('.blackL');
          return {hidden: !h || h.hidden, black: !!b && getComputedStyle(b).opacity === '1' && getComputedStyle(b.parentElement).display !== 'none'};`);
        ok(s.hidden && s.black, `${name} covers the ${k} layout${k === 'lobby' ? ' and its own item' : ''}: ${JSON.stringify(s)}`);
      }
      await page.run(`${offJs} ${W(1200)} return 1;`);
      ok((await seen(over)).includes('static-text-1'), `${name} off: the layout is back`);
    }
    // the overflow output's own switches, inside its layout
    await page.run(`const o = db.outputs.find(x => x.id === ${lit(ids.over)}); o.layers = {...(o.layers || {}), slide: false, logo: false, timer: false, alerts: false}; save(); syncScreens(); broadcast(); ${W(1500)} return 1;`);
    t = await seen(over);
    ok(!t.includes(ids.words) && !t.includes(ids.next), 'Words off: no words, no next slide');
    ok(!t.includes('church-name-x'), 'Logo off: no logo'); ok(!t.includes(ids.timer.toLowerCase()), 'Timer off: no timer');
    ok(!t.includes('live-alert-1') && t.includes('static-ann-1'), 'Audience alerts off: the announcement\'s own text');
    ok(t.includes('static-text-1'), 'a static text element is unchanged');
    // the timer hidden by the operator hides it on outputs that would show it
    await page.run(`const o = db.outputs.find(x => x.id === ${lit(ids.over)}); o.layers = {...o.layers, timer: true}; live.timer.showOnOutput = false; save(); syncScreens(); broadcast(); ${W(1200)} return 1;`);
    ok(!(await seen(over)).includes(ids.timer.toLowerCase()), 'timer not shown on output: the countdown on the live timer is empty');
    over.close(); lob.close();
  } finally { await page.run(`live.black = false; if (live.outputOff) toggleOutput(); live.message = ''; live.timer.showOnOutput = false; db.settings.churchName = ''; broadcast(); return 1;`); await page.run(layClean); }
});

test('layouts 1.38.2: a shared video keeps at most one frame callback waiting per copy, cancels it when the copy stops, draws a paused video once, and lets go when deleted, hidden, replaced, orphaned or destroyed', async () => {
  const r = await page.run(`await importStock(); const vid = db.media.find(m => m.type === 'video');
    const P = HTMLVideoElement.prototype, rv = P.requestVideoFrameCallback, cvf = P.cancelVideoFrameCallback, waiting = new Set(); let max = 0;
    P.requestVideoFrameCallback = function(cb){ const rec = {v: this}; rec.id = rv.call(this, (...a) => { waiting.delete(rec); cb(...a); }); waiting.add(rec); max = Math.max(max, waiting.size); return rec.id; };
    P.cancelVideoFrameCallback = function(id){ for (const x of waiting) if (x.v === this && x.id === id) waiting.delete(x); return cvf.call(this, id); };
    let draws = 0; const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function(...a){ draws++; return di.apply(this, a); };
    const mk = () => { const h = document.createElement('div'); h.style.cssText = 'position:fixed;left:0;top:0;width:960px;height:540px;z-index:-1'; document.body.appendChild(h); return h; };
    const E = (id, x, more = {}) => slCleanEl({id, type: 'video', x, y: 0, w: 600, h: 340, style: {fit: 'cover'}, bind: {mediaId: vid.id, loop: true}, outputs: ['audience'], ...more}, 0);
    const body = els => ({canvas: {w: 1920, h: 1080}, background: {kind: 'color', color: '#000000'}, elements: els});
    const out = {}, hosts = [];
    try {
      let h = mk(); hosts.push(h); let v = createLayoutView(h, {mediaURL: opMediaURL, kind: 'audience'});
      v.render(body([E('va', 0), E('vb', 640), E('vc', 1280)]), {}); ${W(3000)}
      out.playing = {waiting: waiting.size, max, mirrors: v._stats().mirrors, videos: h.querySelectorAll('video').length};
      // paused: each copy draws the paused frame once, then nothing until it changes
      const vd = h.querySelector('video'); vd.pause(); ${W(700)} let d0 = draws; ${W(1500)}
      out.paused = {draws: draws - d0, waiting: waiting.size};
      d0 = draws; vd.currentTime = Math.max(0, vd.currentTime - 0.5); ${W(900)} out.seek = draws - d0;
      vd.play().catch(() => {}); ${W(800)} max = waiting.size;
      // the element decoding it deleted: the video moves to a copy, whose frame callbacks go
      v.render(body([E('vb', 640), E('vc', 1280)]), {}); ${W(900)}
      out.deleted = {waiting: waiting.size, mirrors: v._stats().mirrors, videos: h.querySelectorAll('video').length};
      // the remaining copy hidden on the screen: no copies, nothing waiting
      v.render(body([E('vb', 640), E('vc', 1280, {hidden: true})]), {}); ${W(700)}
      out.hidden = {waiting: waiting.size, mirrors: v._stats().mirrors};
      // the layout replaced by one without videos: the video is unloaded
      const owned = h.querySelector('video'); v.render(body([]), {}); ${W(700)}
      out.replaced = {waiting: waiting.size, src: owned ? owned.getAttribute('src') : 'none', videos: h.querySelectorAll('video,canvas').length};
      // the view's part of the page thrown away without destroy() (a preview's box emptied): it destroys itself
      v.render(body([E('va', 0), E('vb', 640)]), {}); ${W(2000)} const before = waiting.size, ov = h.querySelector('video');
      h.innerHTML = ''; ${W(1200)}
      out.orphan = {before, alive: v.alive, waiting: waiting.size, src: ov ? ov.getAttribute('src') : 'none'};
      // destroy() with a copy drawing
      h = mk(); hosts.push(h); v = createLayoutView(h, {mediaURL: opMediaURL, kind: 'audience'}); v.render(body([E('va', 0), E('vb', 640)]), {}); ${W(2000)}
      const dv = h.querySelector('video'); v.destroy(); d0 = draws; ${W(800)}
      out.destroyed = {waiting: waiting.size, draws: draws - d0, src: dv ? dv.getAttribute('src') : 'none'};
    } finally { P.requestVideoFrameCallback = rv; P.cancelVideoFrameCallback = cvf; CanvasRenderingContext2D.prototype.drawImage = di; hosts.forEach(x => x.remove()); }
    return out;`, 60000);
  ok(r.playing.videos === 1 && r.playing.mirrors === 2, 'one video decoded, two copies: ' + JSON.stringify(r.playing));
  ok(r.playing.max <= r.playing.mirrors, 'never more frame callbacks waiting than copies: ' + JSON.stringify(r.playing));
  ok(r.paused.draws <= 2 && r.paused.waiting === 0, 'paused: no drawing loop, no callbacks waiting: ' + JSON.stringify(r.paused));
  ok(r.seek >= 1, 'a seek while paused draws the new frame: ' + r.seek);
  ok(r.deleted.waiting <= r.deleted.mirrors && r.deleted.mirrors === 1 && r.deleted.videos === 1, 'owner deleted: ' + JSON.stringify(r.deleted));
  eq([r.hidden.waiting, r.hidden.mirrors], [0, 0], 'copy hidden: its callbacks cancelled');
  ok(r.replaced.waiting === 0 && !r.replaced.src && r.replaced.videos === 0, 'layout replaced: the video unloaded: ' + JSON.stringify(r.replaced));
  ok(r.orphan.before >= 1 && r.orphan.alive === false && r.orphan.waiting === 0 && !r.orphan.src, 'a view removed without destroy() cleans up after itself: ' + JSON.stringify(r.orphan));
  ok(r.destroyed.waiting === 0 && r.destroyed.draws === 0 && !r.destroyed.src, 'destroyed: ' + JSON.stringify(r.destroyed));
});

test('layouts 1.38.2: a background shows only the latest choice (A, B, A while loading; a missing file; its fit changed while loading); a background video is unloaded when it goes', async () => {
  const r = await page.run(`await importStock(); const imgs = db.media.filter(m => m.type === 'image'), vid = db.media.find(m => m.type === 'video');
    const h = document.createElement('div'); h.style.cssText = 'position:fixed;left:0;top:0;width:960px;height:540px;z-index:-1'; document.body.appendChild(h);
    // the first picture answers slowly, the others quickly
    const slow = id => new Promise(res => setTimeout(res, id === imgs[0].id ? 700 : 150)).then(() => opMediaURL(id));
    const v = createLayoutView(h, {mediaURL: slow, kind: 'audience', preview: true});
    const B = (bg) => ({canvas: {w: 1920, h: 1080}, background: {kind: 'media', fit: 'cover', ...bg}, elements: []});
    const shown = () => [...h.querySelectorAll('.laybg img, .laybg video')].map(x => x.src), out = {};
    try {
      v.render(B({mediaId: imgs[0].id}), {}); v.render(B({mediaId: imgs[1].id}), {}); v.render(B({mediaId: imgs[0].id}), {}); ${W(2000)}
      out.aba = {shown: shown(), want: await opMediaURL(imgs[0].id)};
      v.render(B({mediaId: imgs[1].id}), {}); v.render(B({mediaId: imgs[0].id}), {}); v.render(B({mediaId: imgs[1].id}), {}); ${W(1500)}
      out.bab = {shown: shown(), want: await opMediaURL(imgs[1].id)};
      v.render(B({mediaId: imgs[0].id, fit: 'cover'}), {}); v.render(B({mediaId: imgs[0].id, fit: 'contain'}), {}); ${W(1500)}
      const im = h.querySelector('.laybg img'); out.fit = {fit: im && im.style.objectFit, n: shown().length};
      v.render(B({mediaId: 'missing-bg-1'}), {}); v.render(B({mediaId: imgs[2].id}), {}); ${W(1200)}
      out.missThenReal = {shown: shown(), want: await opMediaURL(imgs[2].id), text: h.querySelector('.laybg').innerText};
      v.render(B({mediaId: imgs[2].id, fit: 'fill'}), {}); v.render(B({mediaId: 'missing-bg-2'}), {}); ${W(1200)}
      out.realThenMiss = {shown: shown(), text: h.querySelector('.laybg').innerText};
      v.render(B({mediaId: vid.id, video: true}), {}); ${W(2000)} const bv = h.querySelector('.laybg video');
      v.render({...B({}), background: {kind: 'color', color: '#112233'}}, {}); ${W(500)}
      out.video = {had: !!bv, src: bv ? bv.getAttribute('src') : 'none', left: h.querySelectorAll('.laybg *').length};
    } finally { v.destroy(); h.remove(); }
    return out;`, 40000);
  eq(r.aba.shown, [r.aba.want], 'A, B, A: A shown once');
  eq(r.bab.shown, [r.bab.want], 'B, A, B: B shown once (the slow answer for A is dropped)');
  eq([r.fit.fit, r.fit.n], ['contain', 1], 'the fit chosen while it loaded');
  ok(r.missThenReal.shown.length === 1 && r.missThenReal.shown[0] === r.missThenReal.want && !/Missing/.test(r.missThenReal.text), 'missing, then a real picture: ' + JSON.stringify(r.missThenReal));
  ok(r.realThenMiss.shown.length === 0 && /Missing/.test(r.realThenMiss.text), 'a real picture, then a missing one: said, nothing else shown');
  ok(r.video.had && !r.video.src && r.video.left === 0, 'a background video goes: unloaded: ' + JSON.stringify(r.video));
});

test('layouts 1.38.2: the Display Manager keeps one preview, and lets go of every earlier one, on changing output, previewing the draft, redrawing, reopening and closing', async () => {
  try {
    const r = await page.run(`await importStock(); const vid = db.media.find(m => m.type === 'video');
      const l = slAdd(null, 'DM life'); const d = slEnsureDraft(l);
      d.elements = [{type: 'video', x: 0, y: 0, w: 900, h: 500, bind: {mediaId: vid.id}}, {type: 'video', x: 960, y: 0, w: 900, h: 500, bind: {mediaId: vid.id}},
        {type: 'clock', x: 0, y: 600, w: 600, h: 200}].map((e, i) => slCleanEl(e, i)); slApply(l);
      const a = outFromPreset('overflow', db.outputs); db.outputs.push(a); const b = outFromPreset('lobby', db.outputs); db.outputs.push(b); save(); slAssign(a.id, l.id);
      const views = []; const grab = () => { if (DM && DM.pv && DM.pv.lv && !views.includes(DM.pv.lv)) views.push(DM.pv.lv); };
      const count = what => { grab(); return {what, pv: document.querySelectorAll('#dmPv .layhost').length, hosts: document.querySelectorAll('.layhost').length, alive: views.filter(v => v.alive).length,
        videos: document.querySelectorAll('.layhost video').length}; };
      const steps = [];
      await openDisplayManager(a.id); ${W(2500)} steps.push(count('opened'));
      document.querySelector('[data-sel="' + b.id + '"]').click(); ${W(1500)} steps.push(count('another output'));
      document.querySelector('[data-sel="' + a.id + '"]').click(); ${W(2000)} steps.push(count('back'));
      document.querySelector('#dmLayPv').click(); ${W(2000)} steps.push(count('draft preview'));
      document.querySelector('#dmLayPv').click(); ${W(2000)} steps.push(count('draft preview off'));
      dmDraw(); ${W(2000)} steps.push(count('drawn again'));
      await openDisplayManager(a.id); ${W(2500)} steps.push(count('opened again'));
      document.querySelectorAll('#modal.open [data-x]').forEach(x => x.click()); ${W(1600)}
      const closed = {...count('closed'), timer: !!(DM && DM.pvTimer), pvLeft: !!(DM && DM.pv)};
      return {steps, closed, made: views.length};`, 60000);
    for (const s of r.steps) ok(s.pv <= 1 && s.alive <= 1 && s.hosts <= 1 && s.videos <= 1, 'one preview at a time: ' + JSON.stringify(s));
    ok(r.made >= 3, 'the preview was made again several times: ' + r.made);
    ok(r.closed.alive === 0 && r.closed.hosts === 0 && r.closed.videos === 0 && !r.closed.timer && !r.closed.pvLeft, 'closed: nothing left: ' + JSON.stringify(r.closed));
  } finally { await page.run(layClean); }
});

test('layouts 1.38.2: a livestream output\'s layout shows the live timer only in a countdown set to show it there; the Stream window\'s own stage still shows none', async () => {
  try {
    const id = await page.run(`const l = slAdd(null, 'Stream timer'); const d = slEnsureDraft(l);
      d.elements = [{type: 'countdown', x: 0, y: 0, w: 900, h: 300, bind: {mode: 'timer', onStream: true}, outputs: ['stream']}].map((e, i) => slCleanEl(e, i)); slApply(l);
      const o = outFromPreset('livestream', db.outputs); db.outputs.push(o); save(); syncScreens(); await host.displayAssign(o.id, 'window'); await openOutputWin(o.id);
      slAssign(o.id, l.id); live.timer = {...live.timer, remaining: 187, running: false, showOnOutput: false}; broadcast(); ${W(2500)} return o.id;`, 30000);
    const w = await connect(u => u.includes('id=' + id)), want = await page.run(`return fmtTime(187000);`);
    const txt = () => w.run(`${W(300)} return document.body.innerText;`);
    ok((await txt()).includes(want), 'the countdown set to show on the livestream shows the timer (' + want + ')');
    await page.run(`const l = db.screenLayouts.find(x => x.name === 'Stream timer'); const d = slEnsureDraft(l); d.elements[0].bind.onStream = false; slApply(l); broadcast(); ${W(1500)} return 1;`);
    ok(!(await txt()).includes(want), 'not set: no timer on the livestream, as before');
    await page.run(`const l = db.screenLayouts.find(x => x.name === 'Stream timer'); const d = slEnsureDraft(l); d.elements[0].bind.onStream = true; slApply(l); toggleOutput(); ${W(1500)} return 1;`);
    ok(!(await txt()).includes(want), 'Output off: no timer');
    await page.run(`toggleOutput(); slAssign(${lit(id)}, ''); live.timer.showOnOutput = true; broadcast(); ${W(1500)} return 1;`);
    ok(!(await txt()).includes(want), 'without a layout, the livestream stage still never draws the timer');
  } finally { await page.run(`if (live.outputOff) toggleOutput(); live.timer.showOnOutput = false; broadcast(); return 1;`); await page.run(layClean); }
});

test('long services 1.46: slides that have gone are let go of while the window is not drawn (minimized, the screen asleep)', async () => {
  const r = await page.run(`const raf = window.requestAnimationFrame, RO = window.ResizeObserver, IO = window.IntersectionObserver, box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px;opacity:0'; document.body.append(box);
    const was = PD_VIEWS.size, vis = i => ({canvas: {w: 1920, h: 1080}, background: {kind: 'color', color: '#102030'}, elements: [{id: 'eundr001', type: 'rich', x: 100, y: 100, w: 900, h: 200, rot: 0, opacity: 1, doc: pdDocFromText('Slide ' + i), box: {size: 90}}]});
    const S = i => ({slide: {id: 'undrawn' + i, vis: vis(i)}, theme: {}, bg: {kind: 'none'}, transition: 200, timer: {showOnOutput: false}, logo: {}, bug: {}}); let st = null, stray = null;
    try { // what a window that isn't drawn is like: these three never call back
      window.requestAnimationFrame = () => 0; window.ResizeObserver = window.IntersectionObserver = class { observe(){} unobserve(){} disconnect(){} };
      st = createStage(box, () => null); for (let i = 0; i < 12; i++) { await st.render(S(i)); ${W(60)} } ${W(1600)}
      const out = {views: PD_VIEWS.size - was, layers: box.querySelectorAll('.layer.txt .pdlayer').length, text: box.querySelector('.layer.txt').textContent.trim(), seen: box.querySelector('.layer.txt .pdlayer').style.opacity, fitted: !!box.querySelector('.pdin').style.fontSize};
      for (let i = 0; i < 6; i++) { stray = document.createElement('div'); box.append(stray); createDeckView(stray, {mediaURL: () => null}).render(vis(i), 'x'); stray.remove(); } out.strays = PD_VIEWS.size - was; return out;
    } finally { window.requestAnimationFrame = raf; window.ResizeObserver = RO; window.IntersectionObserver = IO; for (const v of [...PD_VIEWS]) if (v.stray()) v.destroy(); if (st) st.destroy(); box.remove(); }`, 30000);
  eq([r.views, r.layers, r.text], [1, 1, 'Slide 11'], 'only the slide that is on is kept'); eq([r.seen, r.fitted], ['1', true], 'and it is shown, its words fitted'); ok(r.strays <= 2, 'views taken off the page go when the next one is made: ' + r.strays);
});

test('big library 1.46: a touch of the sound mixer or the branding, or a song shown, stores only that; nothing is lost, and an old copy is never used', async () => {
  const r = await page.run(`const songs = db.songs, mix = structuredClone(db.settings.mix), sg = structuredClone(db.settings.sg), use = structuredClone(db.songUse), log = structuredClone(db.ccliLog), set = Storage.prototype.setItem, wrote = []; let out = {};
    try { db.songs = [...songs, ...Array.from({length: 1500}, (_, i) => ({...structuredClone(songs[0]), id: 'aside' + i, title: 'Aside ' + i, text: 'Verse 1\\n' + 'words of a song '.repeat(60)}))]; save(); saveFlush();
      Storage.prototype.setItem = function(k, v){ if (String(k).startsWith('sanctuary-db')) wrote.push([k, String(v).length]); return set.call(this, k, v); };
      for (let i = 1; i <= 5; i++) mixCmd({op: 'master', field: 'gain', value: -i}); streamBrand(true); logSongUse(db.songs.at(-1)); logSongUse(db.songs.at(-1)); ${W(500)} out.touch = wrote.map(x => x[0]); out.max = Math.max(...wrote.map(x => x[1]));
      const raw = localStorage.getItem('sanctuary-db'), again = asideRead(JSON.parse(raw), raw); out.back = [again.settings.mix.master.gain, again.settings.sg.brand.on, (again.songUse.aside1499 || []).length, again.ccliLog.some(x => x.songId === 'aside1499')];
      const other = raw.slice(0, -1) + ' }'; out.other = asideRead(JSON.parse(other), other).settings.mix.master.gain; storedMark = libMark(raw);
      wrote.length = 0; db.songs[0].title += ' '; save(); mixCmd({op: 'master', field: 'gain', value: -7}); ${W(500)} out.song = wrote.map(x => x[0]); wrote.length = 0; saveWhole(); out.full = wrote.map(x => x[0]); out.kept = localStorage.getItem(ASIDE_KEY); out.stored = JSON.parse(localStorage.getItem('sanctuary-db')).settings.mix.master.gain;
    } finally { Storage.prototype.setItem = set; db.songs = songs; songs[0].title = songs[0].title.trimEnd(); if (mix) db.settings.mix = mix; else delete db.settings.mix; if (sg) db.settings.sg = sg; else delete db.settings.sg; if (use) db.songUse = use; else delete db.songUse; db.ccliLog = log; save(); saveFlush(); broadcast(); } return out;`, 60000);
  ok(r.touch.length === 7 && r.touch.every(k => k === 'sanctuary-db-aside') && r.max < 40000, 'only the settings are written: ' + JSON.stringify([r.touch, r.max])); eq(r.back, [-5, true, 1, true], 'and come back at the next start');
  ok(r.other !== -5, 'settings kept beside one library are not used with another'); eq([r.full, r.kept, r.stored], [['sanctuary-db'], null, -7], 'storing the library takes them in');
  eq(r.song, ['sanctuary-db-aside'], '1.46.1: nor does one changed song store all of it');
});

const BIGLIB = `const BL = {songs: db.songs, setItem: Storage.prototype.setItem, wrote: []};
  BL.make = n => { db.songs = [...BL.songs, ...Array.from({length: n}, (_, i) => ({...structuredClone(BL.songs[0]), id: 'blib' + i, title: 'Big ' + i, text: 'Verse 1\\n' + 'words of a song '.repeat(60)}))]; save(); saveFlush(); saveWhole(); Storage.prototype.setItem = function(k, v){ if (String(k).startsWith('sanctuary-db')) BL.wrote.push([k, String(v).length]); return BL.setItem.call(this, k, v); }; };
  BL.read = () => { const raw = localStorage.getItem('sanctuary-db'), keep = [storedMark, storedSnap, asideOn, asideP]; try { return asideRead(JSON.parse(raw), raw); } finally { [storedMark, storedSnap, asideOn, asideP] = keep; } };
  BL.same = () => { const by = d => JSON.stringify(Object.keys(d).sort().map(k => [k, d[k]])); return by(BL.read()) === by(JSON.parse(JSON.stringify(db))); };
  BL.end = () => { Storage.prototype.setItem = BL.setItem; db.songs = BL.songs; UNDO.past = []; UNDO.future = []; save(); saveFlush(); saveWhole(); };`;
test('big library 1.46.1: publishing, layouts, songs, schedules, undo and redo store only what changed, and all of it comes back', async () => {
  const r = await page.run(`${BIGLIB} const out = {}, step = async (name, f) => { BL.wrote.length = 0; await f(); ${W(400)} out[name] = [BL.wrote.map(x => x[0]).join(), Math.max(0, ...BL.wrote.map(x => x[1])), BL.same()]; };
    try { await (PD_READY || pdLoadAll()); const p = await pdCreate(pdFromTemplate('points', {canvas: {w: 1920, h: 1080}, title: 'Big library deck'})), l = slAdd(slTemplate('t-classic-worship')); if (!anyScreenOpen()) { openScreens(); ${W(2000)} } BL.make(1500); const n = svc().items.length;
      await step('publish', () => pdPublish(p.id, structuredClone(PD_PUB.get(p.id)))); await step('layout', () => { slEnsureDraft(l).elements[0].x = 77; slApply(l); }); await step('song', () => { db.songs[700].title = 'Corrected'; save(); });
      UNDO.t = 0; await step('schedule', () => { svc().items.push({id: 'blit', type: 'header', title: 'New part'}); save(); }); await step('remove', () => { db.songs.splice(900, 2); db.songs.push({...structuredClone(BL.songs[0]), id: 'blnew'}); UNDO.t = 0; save(); });
      out.count = db.songs.length; await step('undo', () => undoRedo(-1)); out.undone = db.songs.length; await step('undo2', () => undoRedo(-1)); out.items = svc().items.length - n; await step('redo', () => undoRedo(1)); await step('redo2', () => undoRedo(1)); out.redone = [db.songs.length, svc().items.length - n];
      const held = UNDO.past.reduce((a, x) => a + x.own, 0); out.held = held < UNDO.cur.length * 1.5; out.exact = String(UNDO.cur) === JSON.stringify(db);
      // the changes beside the library can't be written, then neither: said, nothing lost, and stored when it can be again
      const real = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v){ if (k === 'sanctuary-db-aside') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; await step('asideFull', () => { db.songs[5].title = 'Stored whole instead'; save(); }); out.err1 = SAVE_ERROR;
      const before = localStorage.getItem('sanctuary-db'); Storage.prototype.setItem = function(k, v){ if (String(k).startsWith('sanctuary-db')) throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); }; db.songs[6].title = 'Not stored'; save(); saveFlush(); out.err2 = [/too big/.test(SAVE_ERROR), localStorage.getItem('sanctuary-db') === before]; Storage.prototype.setItem = real; document.querySelector('#modal').classList.remove('open'); save(); saveFlush(); out.err3 = [SAVE_ERROR, BL.same()];
      // unsaved changes are not left out by a save that looked at a part only, once the library is stored whole
      db.songs[7].title = 'Changed without a save'; savePart('mix'); saveWhole(); out.whole = [BL.read().songs[7].title, localStorage.getItem('sanctuary-db-aside')];
      db.songs[8].title = 'x'; save(); saveFlush(); savedAt = 0; const open = anyScreenOpen(); out.tidyLive = open ? libTidy() : false; closeScreens(); ${W(1500)} out.tidy = [open, anyScreenOpen(), asideOn, libTidy(), asideOn, BL.same()];
      db.screenLayouts = db.screenLayouts.filter(x => x !== l); svc().items = svc().items.filter(i => i.id !== 'blit'); await pdRemove(p.id);
    } finally { BL.end(); openScreens(); ${W(1500)} } return out;`, 90000);
  for (const k of ['publish', 'layout', 'song', 'schedule', 'remove', 'undo', 'undo2', 'redo', 'redo2']) { ok(/^sanctuary-db-aside(-\d+)?(,sanctuary-db-aside(-\d+)?)*$/.test(r[k][0]) && r[k][1] < 200000 && r[k][2], k + ': only the changes are stored, and they are complete: ' + JSON.stringify(r[k])); }
  eq([r.undone - r.count, r.items, r.redone], [1, 0, [r.count, 1]], 'undo and redo'); eq([r.held, r.exact], [true, true], 'the undo steps share what did not change'); eq([r.asideFull[0], r.asideFull[2], r.err1], ['sanctuary-db', true, ''], 'the whole library instead'); eq([r.err2, r.err3], [[true, true], ['', true]], 'storage full');
  eq(r.whole, ['Changed without a save', null], 'stored whole: everything'); eq([r.tidyLive, r.tidy], [false, [true, false, true, true, false, true]], 'put together when nothing is on, never during a service');
});

test('big library 1.46.1: the changes are there after a real restart of the console; the screens never read the library', async () => {
  try { await page.run(`${BIGLIB} BL.make(1500); Storage.prototype.setItem = BL.setItem; localStorage.setItem('blkeep', JSON.stringify(BL.songs.length)); db.songs[1200].title = 'Corrected before the crash'; db.songs[1200].notes = 'PRIVATE-LIB-NOTE'; save(); saveFlush(); window.onpagehide = null; host.flushStorage(); ${W(800)} return 1;`, 60000);
    await reloadMain(); const r = await page.run(`return [db.songs[1200].title, asideOn, DB_DAMAGED, (await host.rehearsalOpen) ? 1 : 0];`); eq(r.slice(0, 3), ['Corrected before the crash', true, ''], 'after a restart');
    if (!(await page.run(`return anyScreenOpen();`))) await page.run(`openScreens(); ${W(2500)} return 1;`);
    const out = await output(); try { eq(await out.run(`return [db.songs.length < 10, JSON.stringify(db).includes('PRIVATE-LIB-NOTE'), UNDO.cur === null];`), [true, false, true], 'the Output has no library'); } finally { out.close(); }
  } finally { await page.run(`db.songs = db.songs.filter(s => !/^blib/.test(s.id)); UNDO.past = []; UNDO.future = []; save(); saveFlush(); saveWhole(); return 1;`); }
});

test('network cameras 1.46: pictures are decoded without waiting for the background thread, in the same colours', async () => {
  const r = await page.run(`const c = new OffscreenCanvas(64, 48), x = c.getContext('2d'); ['#c02020', '#20c020', '#2020c0', '#808080'].forEach((k, i) => { x.fillStyle = k; x.fillRect(i * 16, 0, 16, 48); });
    const bytes = new Uint8Array(await (await c.convertToBlob({type: 'image/jpeg', quality: 0.95})).arrayBuffer()), read = b => { const d = new OffscreenCanvas(64, 48), y = d.getContext('2d'); y.drawImage(b, 0, 0); b.close(); return [8, 24, 40, 56].flatMap(i => [...y.getImageData(i, 24, 1, 1).data.slice(0, 3)]); };
    const B = window.Blob; let blobs = 0; window.Blob = class extends B { constructor(...a){ super(...a); blobs++; } }; let p; try { p = await netPicture(bytes); } finally { window.Blob = B; }
    let bad = ''; try { await netPicture(new Uint8Array([1, 2, 3])); } catch (e) { bad = e.name; } return {size: [p.displayWidth || p.width, p.displayHeight || p.height], blobs, now: read(p), was: read(await createImageBitmap(new B([bytes], {type: 'image/jpeg'}))), bad};`);
  eq([r.size, r.blobs], [[64, 48], 0], 'the picture'); ok(r.now.every((v, i) => Math.abs(v - r.was[i]) <= 6), 'the same colours: ' + JSON.stringify([r.now, r.was])); ok(r.bad, 'a damaged picture is an error, not a wait');
});

test('big library: 5,000 songs stay quick to list, search and save', async () => {
  const r = await page.run(`const keep = db.songs;
    const W = 'grace love lord holy king glory praise mercy light heart song sing rise faith hope peace joy cross name'.split(' ');
    const line = i => Array.from({length: 7}, (_, k) => W[(i * 7 + k * 3) % W.length]).join(' ');
    db.songs = [...keep, ...Array.from({length: 5000}, (_, i) => ({id: 'big' + i, number: String(9000 + i), title: 'Big Song ' + i, author: 'Writer ' + (i % 300), ccli: '', copyright: '', arrangements: [], lines: '',
      text: Array.from({length: 6}, (_, v) => 'Verse ' + (v + 1) + '\\n' + [0, 1, 2, 3].map(k => line(i + v + k)).join('\\n')).join('\\n\\n') + (i === 4321 ? '\\n\\nEnd\\nzebra crossing lyric' : '')}))];
    ui.tab = 'songs'; ui.songView = 'all'; ui.songQ = ''; renderLeft();
    const time = f => { const a = performance.now(); f(); return performance.now() - a; };
    const M = document.querySelector('#libMain'), out = {};
    out.list = time(() => renderSongTable()); out.rows = M.querySelectorAll('tr[data-song]').length;
    M.querySelector('[data-more]').click(); out.more = M.querySelectorAll('tr[data-song]').length;
    ui.tab = 'themes'; renderLeft(); ui.tab = 'songs'; renderLeft(); out.again = M.querySelectorAll('tr[data-song]').length;   // 1.46: opened again, from the first page
    out.search = time(() => { ui.songQ = 'zebra'; renderSongTable(); }); out.found = [...M.querySelectorAll('tr[data-song]')].map(t => t.dataset.song);
    ui.songQ = '13321'; renderSongTable(); out.byNumber = M.querySelector('tr[data-song]')?.dataset.song;
    out.save = time(() => save()); out.undo = UNDO.past.length <= 40;
    ui.songQ = ''; db.songs = keep; save(); renderLeft(); return out;`, 60000);
  eq([r.rows, r.more, r.again], [200, 400, 200], 'draws 200 songs, then 200 more; opened again, 200');
  eq(r.found, ['big4321'], 'lyric search finds a song far down the list');
  eq(r.byNumber, 'big4321', 'number search');
  ok(r.list < 600 && r.search < 600 && r.save < 600, `quick: list ${r.list | 0} ms, search ${r.search | 0} ms, save ${r.save | 0} ms`);
});

test('no errors in the console', async () => {
  const errs = page.errors.filter(e => !/Electron Security Warning|favicon/i.test(e));
  ok(!errs.length, errs.slice(0, 5).join('\n'));
});

// last: closing the app brings today's backup up to date with changes made since
// After everything else: no PIN, key or camera password appeared in the logs at any point of the run.
test('credentials: no PIN, key or camera password in the logs of the whole run', async () => {
  const logs = fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  const i = await page.run(`return await host.remoteInfo();`);
  const found = [['PIN', i.pin], ['control-link key', i.apiKey], ['OBS key', i.obsKey], ['camera password', 'wrong-pass-123'], ...SECRETS_USED.map(s => ['camera password', s])]
    .filter(([, v]) => v && v.length >= 4 && new RegExp(`(^|[^\\d\\w])${v.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}([^\\d\\w]|$)`).test(logs)).map(([k]) => k);
  eq(found, [], 'none in the logs');
  ok(!/[?&](pin|key)=(?!\*\*\*)[^&\s]/.test(logs), 'addresses in the log have their pin= and key= hidden');
});

// Last: everything the app itself sent over IPC during the whole run fitted its channel's schema. (The IPC test sends
// a few deliberately wrong calls; those are from the test, and are told apart by their channels and reasons.)
test('Diagnostics 1.46: processor use is measured right: a page that keeps one core busy shows as about one core, whatever the computer', async () => {
  const r = await page.run(`await host.diagInfo(); const until = performance.now() + 2500; let x = 0; while (performance.now() < until) x += Math.sqrt(x + 1); const d = await host.diagInfo(); return {cpu: d.cpu, cpus: d.cpus, top: Math.max(...d.procs.map(p => p.cpu)), x: x > 0};`);
  ok(r.top > 45 && r.top < 400, `the busy page: ${r.top.toFixed(0)} % of a core`); ok(r.cpu >= r.top && r.cpu / r.cpus <= 100, `all: ${r.cpu.toFixed(0)} % of a core, ${r.cpus} processors`);
});

test('IPC: no call the app made during this run was refused for its arguments', async () => {
  const logs = fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  const refused = [...logs.matchAll(/ipc ([a-z0-9-]+): refused \(([^)]*)\)( from [^\n]*)?/g)].filter(m => !TEST_REFUSALS.has(`${m[1]}: ${m[2]}`)).map(m => m[0]);
  eq([...new Set(refused)], [], 'calls refused');
});

test('presentations 1.39: decks are kept apart from the library, drafts never reach the screens, publishing is atomic and keeps 10 versions, a republished live deck follows the slide showing, and backups carry the decks', async () => {
  const r = await page.run(`try { await pdLoadAll(); } catch (e) { return e.stack; } const out = {}; try {
    const deck = pdNewDeck(PD_DECK_ID, 'Test deck'); deck.slides[0].elements = [{id: 'tbody01', type: 'rich', ph: 'body', doc: pdDocFromText('First slide')}];
    deck.slides.push({...pdNewSlide(deck.masters[0].id, new Set(deck.slides.map(s => s.id))), id: 'ssecond1'}, {...pdNewSlide(deck.masters[0].id, new Set()), id: 'sthird01'});
    const p = await pdCreate(deck);
    const entry = JSON.parse(localStorage.getItem('sanctuary-db') || '{}').presentations.find(x => x.id === p.id);
    out.entry = {kind: entry.kind, rev: entry.rev, slides: entry.slides, small: JSON.stringify(entry).length < 1000, noDeck: !('masters' in entry)};
    const it = {id: uid(), type: 'presentation', presId: p.id}; svc().items.push(it); save();
    out.live = slidesFor(it).map(s => [s.id, s.text]);
    // a draft: saved and opened again, but the screens still show the published deck
    const o = await pdOpenDeck(p.id); o.deck.slides[0].elements[0].doc = pdDocFromText('Draft words'); await pdSaveDraft(p.id, o.deck);
    const o2 = await pdOpenDeck(p.id); out.draft = {draft: o2.draft, text: pdSlideText(pdResolve(o2.deck, o2.deck.slides[0])), screens: slidesFor(it)[0].text};
    // live on the second slide; the deck republished with a slide put before it: the screens stay on the same slide
    goLive(it.id, 1); const d3 = o2.deck; d3.slides.unshift({...pdNewSlide(d3.masters[0].id, new Set(d3.slides.map(s => s.id))), id: 'snew0001'});
    await pdPublish(p.id, d3); out.follow = {index: live.index, id: live.slides[live.index].id, text0: slidesFor(it)[1].text, draftGone: !(await pdDb.get(p.id + ':draft'))};
    // the live slide deleted: it stays on the screens until the operator moves, then the next one is the one after it
    const d4 = (await pdOpenDeck(p.id)).deck; pdDeleteSlides(d4, ['ssecond1']); await pdPublish(p.id, d4);
    out.stale = {id: live.slides[live.index].id, stale: !!live.pdStale}; step(1); out.after = {id: live.slides[live.index].id, stale: !!live.pdStale};
    // 12 more publishes: the last 10 versions are kept
    for (let i = 0; i < 12; i++) { const d = (await pdOpenDeck(p.id)).deck; d.title = 'Test deck ' + i; await pdPublish(p.id, d); }
    const vs = await pdVersions(p.id); out.versions = {n: vs.length, newest: vs[0].rev, oldest: vs[vs.length - 1].rev, rev: pdEntry(p.id).rev};
    // an earlier version becomes the draft, not what the screens show
    await pdRestoreVersion(p.id, vs[3].rev); out.restore = {draft: (await pdOpenDeck(p.id)).deck.title, screens: PD_PUB.get(p.id).title};
    // the app stopped after the deck was written but before the library was saved: the newer deck is adopted
    pdEntry(p.id).rev = 1; pdEntry(p.id).title = 'stale'; PD_PUB.clear(); PD_READY = null; await pdLoadAll();
    out.adopt = {rev: pdEntry(p.id).rev === PD_PUB.get(p.id).rev, title: pdEntry(p.id).title};
    // a backup carries the published deck and the draft; restoring puts them back
    const bk = (await pdBackupPayload()).decks; out.backup = {has: !!bk[p.id], draft: !!bk[p.id].draft};
    await pdDb.del(p.id); await pdDb.del(p.id + ':draft'); out.restored = (await pdReplaceLibrary(structuredClone(db), JSON.parse(JSON.stringify(bk)))).problems.length;
    out.afterRestore = {pub: !!(await pdDb.get(p.id)), draft: !!(await pdDb.get(p.id + ':draft')), live: slidesFor(it).length};
    // removed: the entry goes now, its records 30 days later
    svc().items = svc().items.filter(x => x.id !== it.id); await pdRemove(p.id);
    await pdPurgeGone(); out.kept = (await pdDb.keys(p.id)).length > 0;
    await pdPurgeGone(Date.now() + 31 * 86400e3); out.purged = (await pdDb.keys(p.id)).length;
    // a hostile deck is refused before anything is written
    try { await pdCreate({format: 'something-else'}); out.hostile = 'accepted'; } catch (e) { out.hostile = 'refused'; }
    out.leftover = db.presentations.filter(x => x.kind === 'visual').length;
    } catch (e) { return e.stack; }
    return out;`, 60000);
  if (typeof r === "string") throw new Error(r);
  eq(r.entry, { kind: 'visual', rev: 1, slides: 3, small: true, noDeck: true }, 'the library keeps only a small entry');
  eq(r.live, [['sfirst01', 'First slide'], ['ssecond1', ''], ['sthird01', '']], 'live slides from the published deck, with their ids');
  eq(r.draft, { draft: true, text: 'Draft words', screens: 'First slide' }, 'a draft is opened again but never shown');
  eq(r.follow, { index: 2, id: 'ssecond1', text0: 'Draft words', draftGone: true }, 'republished while live: same slide, new place');
  eq(r.stale, { id: 'ssecond1', stale: true }, 'a deleted live slide stays until the operator moves');
  eq(r.after, { id: 'sthird01', stale: false }, 'next goes to the slide after the deleted one');
  eq(r.versions.n, 10, '10 versions kept'); eq(r.versions.newest, r.versions.rev, 'the newest version is the published one'); eq(r.versions.oldest, r.versions.rev - 9, 'the oldest go');
  eq(r.restore, { draft: 'Test deck 8', screens: 'Test deck 11' }, 'an earlier version comes back as the draft');
  eq(r.adopt, { rev: true, title: 'Test deck 11' }, 'a deck newer than its entry is adopted at start');
  eq(r.backup, { has: true, draft: true }, 'backups carry the deck and its draft'); eq(r.restored, 0, 'restored, nothing left out');
  eq(r.afterRestore, { pub: true, draft: true, live: 3 }, 'restored deck and draft');
  ok(r.kept, 'a removed deck is kept for 30 days'); eq(r.purged, 0, 'and then removed');
  eq(r.hostile, 'refused', 'another format is refused'); eq(r.leftover, 0, 'nothing left behind');
});

test('presentations 1.39: a visual slide is drawn on the screens with every element type, its background stays (and its video carries on) while the next slide shares it, its transition is its own, and the stream and OBS get its words only', async () => {
  const r = await page.run(`await importStock(); await pdLoadAll(); const out = {};
    const pic = db.media.find(m => m.type === 'image'), vid = db.media.find(m => m.type === 'video');
    const deck = pdNewDeck(PD_DECK_ID, 'Render test'); const M = deck.masters[0].id;
    const els = [
      {id: 'erich001', type: 'rich', x: 100, y: 80, w: 1700, h: 200, doc: {paras: [{runs: [{t: 'Welcome ', b: true}, {t: 'home', i: true, color: '#ffcc00'}]}, {list: 'bullet', runs: [{t: 'One'}]}, {list: 'bullet', runs: [{t: '<b>not html</b>'}]}]}, box: {size: 90}},
      {id: 'escrip01', type: 'scripture', x: 100, y: 300, w: 900, h: 300, doc: pdDocFromText('For God so loved the world'), ref: 'John 3:16', tr: 'KJV'},
      {id: 'escref01', type: 'scriptureRef', x: 100, y: 620, w: 600, h: 80, doc: pdDocFromText('John 3:16')},
      {id: 'eimage01', type: 'image', x: 1100, y: 300, w: 400, h: 225, mediaId: pic.id, radius: 20},
      {id: 'evideo01', type: 'video', x: 1500, y: 300, w: 400, h: 225, mediaId: vid.id},
      {id: 'eshape01', type: 'shape', shape: 'ellipse', x: 100, y: 720, w: 200, h: 200, fill: '#3366ff'},
      {id: 'earrow01', type: 'shape', shape: 'arrow', x: 320, y: 800, w: 300, h: 40, stroke: '#ffffff', strokeWidth: 8},
      {id: 'edecor01', type: 'decor', preset: 'star', x: 650, y: 720, w: 200, h: 200},
      {id: 'eqrcode1', type: 'qr', x: 900, y: 720, w: 220, h: 220, text: 'https://example.org'},
      {id: 'elogo001', type: 'logo', x: 1150, y: 720, w: 300, h: 160},
      {id: 'ecount01', type: 'countdown', x: 1450, y: 720, w: 400, h: 120, mins: 5},
      {id: 'eclock01', type: 'clock', x: 1450, y: 860, w: 400, h: 100, format: '24'},
      {id: 'ehidden1', type: 'rich', x: 0, y: 0, w: 300, h: 100, hidden: true, doc: pdDocFromText('Hidden')}];
    const vbg = {kind: 'video', mediaId: vid.id, dim: 0.3};
    deck.slides = [{...pdNewSlide(M, new Set()), id: 'sone0001', elements: els, background: vbg, transition: {mode: 'slide-left', ms: 500}, notes: 'Private notes'},
      {...pdNewSlide(M, new Set()), id: 'stwo0001', elements: [{id: 'erich002', type: 'rich', x: 100, y: 100, w: 1000, h: 200, doc: pdDocFromText('Second')}], background: vbg, transition: {mode: 'cut', ms: 0}}];
    const p = await pdCreate(deck); const it = {id: uid(), type: 'presentation', presId: p.id}; svc().items.push(it); save();
    goLive(it.id, 0); const L = livePayload();
    out.payload = {vis: !!(L.slide && L.slide.vis), transition: L.transition, trMode: L.trMode, words: L.slide.text};
    const pub = outPublicLive(L); out.pub = {vis: !!pub.slide.vis, notes: pub.slide.notes === undefined, id: pub.slide.id};
    const st = screenState(pub, 'stream'); out.stream = {vis: st.slide && st.slide.vis === undefined, words: st.slide && st.slide.text};
    const h = document.createElement('div'); h.style.cssText = 'position:fixed;left:0;top:0;width:960px;height:540px;z-index:-1'; document.body.appendChild(h);
    const sg = createStage(h, opMediaURL, {yt: 'mute'}); await sg.render(pub); ${W(1500)}
    const lay = h.querySelector('.layer.txt .pdlayer'), bg = h.querySelector('.layer.bg .pdbg');
    out.drawn = {layer: !!lay, els: lay ? lay.querySelectorAll('.pdel').length : 0, hidden: !!lay?.querySelector('[data-id="ehidden1"]'),
      bgVideo: !!bg?.querySelector('video'), dim: !!bg?.querySelector('.pddim'), noScript: !lay?.querySelector('b'), html: lay?.querySelector('[data-id="erich001"]').textContent,
      list: lay?.querySelectorAll('[data-id="erich001"] li').length, svg: ['eshape01', 'earrow01', 'edecor01', 'eqrcode1'].map(id => !!lay?.querySelector('[data-id="' + id + '"] svg')),
      img: !!lay?.querySelector('[data-id="eimage01"] img'), video: !!lay?.querySelector('[data-id="evideo01"] video'),
      clock: /\\d:\\d\\d/.test(lay?.querySelector('[data-id="eclock01"]').textContent || ''), count: /^[45]:\\d\\d$/.test(lay?.querySelector('[data-id="ecount01"]').textContent || ''),
      ref: lay?.querySelector('[data-id="escrip01"] .pdref')?.textContent,
      fits: [...lay.querySelectorAll('.pd-rich .pdin, .pd-scripture .pdin')].filter(n => n.firstElementChild.scrollHeight > n.clientHeight + 2).map(n => [n.parentElement.dataset.id, n.style.fontSize, n.clientHeight, n.firstElementChild.scrollHeight, getComputedStyle(n.firstElementChild).fontFamily, document.hidden]), views: PD_VIEWS.size};
    const bgNode = h.querySelector('.layer.bg .pdbg'), v0 = bgNode.querySelector('video'), t0 = v0.currentTime, w0 = performance.now();
    const vstate = () => ({paused: v0.paused, ended: v0.ended, t: +v0.currentTime.toFixed(3), ready: v0.readyState, net: v0.networkState, err: v0.error ? v0.error.code + ' ' + (v0.error.message || '') : null, connected: v0.isConnected, src: !!(v0.currentSrc || v0.src)});
    const vBefore = vstate();
    step(1); const L2 = outPublicLive(livePayload()); await sg.render(L2); ${W(600)}
    out.next = {sameBg: h.querySelector('.layer.bg .pdbg') === bgNode, playing: !v0.paused && (v0.currentTime - t0 + v0.duration) % v0.duration <= (performance.now() - w0) / 1000 + 0.5,   // it loops: no further on than the time that passed, so a loop is fine and a restart isn't
       video: {before: vBefore, after: vstate()}, transition: L2.transition, text: h.querySelector('.layer.txt').textContent.trim(), layers: h.querySelectorAll('.layer.txt .pdlayer').length};
    // clear text: the elements go, the background stays
    live.clearText = true; await sg.render(outPublicLive(livePayload())); ${W(300)} out.clear = {layers: h.querySelectorAll('.layer.txt .pdlayer').length, bg: !!h.querySelector('.layer.bg .pdbg')};
    live.clearText = false;
    // leaving the deck: what was behind it comes back
    const song = svc().items.find(i => i.type === 'song'); goLive(song.id, 0); await sg.render(outPublicLive(livePayload())); ${W(700)}
    out.leave = {pdbg: !!h.querySelector('.layer.bg .pdbg'), words: !!h.querySelector('.layer.txt .slidetext')};
    sg.destroy(); h.remove(); ${W(100)} out.after = PD_VIEWS.size;
    svc().items = svc().items.filter(x => x.id !== it.id); await pdRemove(p.id);
    return out;`, 60000);
  if (typeof r === 'string') throw new Error(r);
  eq(r.payload, { vis: true, transition: 500, trMode: 'slide-left', words: 'Welcome home\nOne\n<b>not html</b>\nFor God so loved the world\nJohn 3:16' }, 'the live payload carries the slide, its words and transition');
  eq(r.pub, { vis: true, notes: true, id: 'sone0001' }, 'the screens get the design, never the notes');
  eq(r.stream, { vis: true, words: r.payload.words }, 'the stream gets the words only');
  eq(r.drawn.layer, true, 'drawn'); eq(r.drawn.els, 12, 'every visible element'); eq(r.drawn.hidden, false, 'hidden left out');
  ok(r.drawn.bgVideo && r.drawn.dim, 'video background, dimmed'); ok(r.drawn.noScript, 'text is never HTML'); ok(r.drawn.html.includes('<b>not html</b>'), 'shown as typed');
  eq(r.drawn.list, 2, 'bullets'); eq(r.drawn.svg, [true, true, true, true], 'shapes, arrow, decoration, QR'); ok(r.drawn.img && r.drawn.video, 'picture and video');
  ok(r.drawn.clock && r.drawn.count, 'clock and countdown tick'); eq(r.drawn.ref, 'John 3:16 (KJV)', 'scripture reference'); eq(r.drawn.fits, [], 'text fits its box');
  eq(r.next.sameBg, true, 'the shared background is not drawn again'); ok(r.next.playing, 'its video carries on' + (r.next.playing ? '' : ' (video state ' + JSON.stringify(r.next.video) + ')')); eq(r.next.transition, 0, 'the next slide cuts');
  eq(r.next.text, 'Second', 'the next slide is drawn'); eq(r.next.layers, 1, 'the old slide is gone');
  eq(r.clear, { layers: 0, bg: true }, 'clear text keeps the background'); eq(r.leave, { pdbg: false, words: true }, 'leaving the deck brings back the theme');
  eq(r.after, 0, 'no deck views left after the stage is destroyed');
});

test('presentations 1.39: a visual deck times its slides, then stops, loops or goes back to its first slide, as set; its private notes reach only the confidence screens', async () => {
  const r = await page.run(`await pdLoadAll(); const out = {};
    const mk = async end => { const d = pdNewDeck(PD_DECK_ID, 'Timing ' + end); d.defaults.end = end; const M = d.masters[0].id;
      d.slides = ['sa', 'sb', 'sc'].map((x, i) => ({...pdNewSlide(M, new Set()), id: x + 'slide1', notes: 'Notes ' + i, advance: {auto: 1}}));
      const p = await pdCreate(d), it = {id: uid(), type: 'presentation', presId: p.id}; svc().items.push(it); return [p, it]; };
    for (const end of ['stop', 'loop', 'first']) { const [p, it] = await mk(end); goLive(it.id, 0); ${W(3400)}
      out[end] = {index: live.index, timer: !!live.autoEnd}; goLive(it.id, 0, {noAuto: true});
      svc().items = svc().items.filter(x => x.id !== it.id); await pdRemove(p.id); }
    const [p, it] = await mk('stop'); goLive(it.id, 1, {noAuto: true}); const L = livePayload(), pr = privatePayload(L);
    out.notes = {fb1: pr.fb1.slideNotes, next: pr.fb1.nextNotes, pub: outPublicLive(L).slide.notes === undefined};
    svc().items = svc().items.filter(x => x.id !== it.id); await pdRemove(p.id); live.itemId = null;
    return out;`, 60000);
  eq(r.stop.index, 2, 'stop: stays on the last slide (its timer runs out there, as for any timed item)');
  ok(r.loop.index < 2 || r.loop.timer, 'loop: goes round again'); eq(r.loop.timer, true, 'loop: still timing');
  eq(r.first, { index: 0, timer: false }, 'first: back to the first slide, and stops');
  eq(r.notes, { fb1: 'Notes 1', next: 'Notes 2', pub: true }, 'notes go to Foldback only');
});

test('presentations 1.39: the designer makes a presentation from a template, edits elements, words and slides with undo, keeps a draft, publishes, and stays quick with 500 slides', async () => {
  const shot = async name => { if (!process.env.PDSHOT) return; const s = await page.call('Page.captureScreenshot', {format: 'png'}); fs.writeFileSync(path.join(process.env.PDSHOT, name + '.png'), Buffer.from(s.result.data, 'base64')); };
  const views0 = await page.run(`await pdLoadAll(); return PD_VIEWS.size;`);
  await page.run(`ui.tab = 'pres'; renderLeft(); pdNewVisualUI(); ${W(600)} return 1;`);
  await shot('pd-templates');
  const a = await page.run(`const n = document.querySelectorAll('#modal .pdTpl').length; document.querySelector('#modal [data-t="welcome"]').click();
    for (let i = 0; i < 50 && !pdOpen(); i++) ${W(100)} ${W(800)}
    return {tpl: n, open: pdOpen(), slides: document.querySelectorAll('#pdSlides [data-sl]').length, els: document.querySelectorAll('#pdCv .pdel').length, title: PD.deck.title, draft: PD.draft};`);
  await shot('pd-designer');
  eq(a.tpl, 23, '23 templates'); eq(a.open, true, 'the designer opened'); eq(a.slides, 3, 'the template\'s slides'); ok(a.els >= 3, 'the slide is drawn: ' + a.els); eq(a.draft, false, 'nothing to publish yet');
  const b = await page.run(`const out = {};
    document.querySelector('#pdIns [data-pdadd="rich"]').click(); const id = PD.sel[0]; out.added = !!pdEl(id);
    const sz = document.querySelector('#pdProps [data-k="box.size"]'); sz.value = 99; sz.dispatchEvent(new Event('input')); out.size = pdEl(id).box.size;
    pdSetEl([id], e => { e.x = 123; e.y = 45; }, 'move'); out.moved = [pdEl(id).x, pdEl(id).y];
    pdUndo(-1); out.undone = pdEl(id).x; pdUndo(1); out.redone = pdEl(id).x;
    // words: typed with bold and a pasted tag, read back as rich text (never HTML)
    pdRichStart(id); out.editing = !!PD.rich; const t = PD.rich.txt; t.innerHTML = '<div>Hello <b>bold</b> <span style="color: rgb(255, 0, 0)">red</span></div><div>&lt;script&gt;x&lt;/script&gt;</div>';
    pdRichStop(); const doc = pdEl(id).doc; out.runs = doc.paras[0].runs.map(r => [r.t, !!r.b, r.color || '']); out.line2 = pdDocText(doc).split('\\n')[1];
    out.notHtml = !document.querySelector('#pdCv script');
    // placeholder on a slide: moving it keeps the master's own place
    const ph = pdResolved().elements.find(e => e.ph === 'title'); pdSetEl([ph.id], e => { e.y = 10; }, 'ph'); out.phOv = pdPage().elements.find(e => e.id === ph.id).ov.y;
    out.masterY = PD.deck.masters[0].elements.find(e => e.ph === 'title').y !== 10;
    // slides: add, duplicate, move, delete
    pdAddSlide(); out.afterAdd = PD.deck.slides.length; const ns = PD.cur; out.newPh = pdPage().elements.filter(e => e.ph).length;
    pdDupSlidesUI([ns]); out.afterDup = PD.deck.slides.length;
    pdMoveSlidesTo([PD.deck.slides[0].id], 3); out.moved0 = PD.deck.slides[3].elements.some(e => e.id === id);
    const c = window.confirm; window.confirm = () => true; await pdDeleteSlidesUI([PD.cur]); window.confirm = c; out.afterDel = PD.deck.slides.length;
    out.notes = (() => { const n = document.querySelector('#pdNotesTx'); n.value = 'Only for the speaker'; n.dispatchEvent(new Event('input')); return pdPage().notes; })();
    await pdSaveNow(); out.draft = PD.draft; out.saved = !!(await pdDb.get(PD.id + ':draft'));
    out.screens = pdSlidesFor(pdEntry(PD.id)).length;   // still the published deck
    await pdDoPublish(); out.published = {draft: PD.draft, rev: pdEntry(PD.id).rev, slides: pdSlidesFor(pdEntry(PD.id)).length};
    return out;`, 60000);
  if (typeof b === 'string') throw new Error(b);
  await shot('pd-edited');
  eq(b.added, true, 'text added'); eq(b.size, 99, 'size from the properties'); eq(b.moved, [123, 45], 'moved'); eq(b.undone !== 123, true, 'undo'); eq(b.redone, 123, 'redo');
  eq(b.editing, true, 'editing words'); eq(b.runs, [['Hello ', false, ''], ['bold', true, ''], [' ', false, ''], ['red', false, '#ff0000']], 'bold and colour read back as runs');
  eq(b.line2, '<script>x</script>', 'a tag typed is just words'); ok(b.notHtml, 'nothing becomes HTML');
  eq(b.phOv, 10, 'a placeholder moved on its slide'); ok(b.masterY, 'the master stays');
  eq(b.afterAdd, 4, 'slide added'); eq(b.newPh, 2, 'with the master\'s placeholders'); eq(b.afterDup, 5, 'duplicated'); ok(b.moved0, 'moved'); eq(b.afterDel, 4, 'deleted');
  eq(b.notes, 'Only for the speaker', 'notes'); eq(b.draft, true, 'a draft'); eq(b.saved, true, 'saved as a draft'); eq(b.screens, 3, 'the screens still have the published deck');
  eq(b.published, { draft: false, rev: 2, slides: 4 }, 'published');
  // 500 slides: opens quickly, draws only the thumbnails in sight, moves between slides quickly
  const c = await page.run(`await pdClose(); const d = pdNewDeck(PD_DECK_ID, 'Big'); const M = d.masters[0].id, seen = new Set();
    d.slides = Array.from({length: 500}, (_, i) => { const s = pdSlideFromMaster(d, M, seen); seen.add(s.id); s.elements.forEach(e => { if (e.ph === 'title') e.doc = pdDocFromText('Slide ' + (i + 1)); if (e.ph === 'body') e.doc = pdDocFromText('Words for slide ' + (i + 1)); }); return s; });
    const p = await pdCreate(d); const t0 = performance.now(); await openPresDesigner(p.id); ${W(500)} const open = performance.now() - t0;
    const thumbs = PD_THUMBS.size, t1 = performance.now(); for (let i = 0; i < 40; i++) pdGoSlide(PD.deck.slides[i * 12].id); const nav = (performance.now() - t1) / 40;
    const t2 = performance.now(); pdSetEl([pdResolved().elements[0].id], e => { e.x += 5; }, 'perf'); const edit = performance.now() - t2;
    document.querySelector('#pdSlides').scrollTop = 1e6; ${W(500)} const thumbs2 = PD_THUMBS.size;
    await pdClose(); await pdRemove(p.id); for (const x of db.presentations.filter(x => x.kind === 'visual')) await pdRemove(x.id); renderPresGrid(); ${W(200)} const left = PD_VIEWS.size;
    return {open, thumbs, nav, edit, thumbs2, left, slides: d.slides.length};`, 120000);
  console.log('      500 slides: open ' + c.open.toFixed(0) + ' ms, next slide ' + c.nav.toFixed(1) + ' ms, an edit ' + c.edit.toFixed(1) + ' ms, thumbnails drawn ' + c.thumbs + ' then ' + c.thumbs2);
  ok(c.open < 3000, 'opens in under 3 s: ' + c.open.toFixed(0)); ok(c.thumbs < 60 && c.thumbs2 < 60, 'only the thumbnails in sight are drawn'); ok(c.nav < 100, 'moving between slides under 100 ms: ' + c.nav.toFixed(1));
  ok(c.edit < 100, 'an edit under 100 ms: ' + c.edit.toFixed(1)); ok(c.left <= views0, `every view is let go when the designer closes: ${c.left} after, ${views0} before`);
  await page.run(`for (const p of db.presentations.filter(x => x.kind === 'visual')) await pdRemove(p.id); return 1;`);
});

test('presentations 1.39: a designed presentation saves to a .sancuepres file and opens as a new one with its pictures, goes in schedule files, and saves as PNG, JPEG and PDF', async () => {
  const out = fs.mkdtempSync(path.join(PROFILE, 'pdexport-'));
  const a = await page.run(`await pdLoadAll();
    const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d'); g.fillStyle = '#c03'; g.fillRect(0, 0, 64, 36);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), mid = 'pdimg' + Date.now(); await idb.put(mid, blob); db.media.push({id: mid, name: 'Red.png', type: 'image'});
    const d = pdFromTemplate('welcome', {canvas: {w: 1280, h: 720}, title: 'Export me'}); d.slides[0].background = {kind: 'image', mediaId: mid, fit: 'cover'};
    d.slides[0].notes = 'Private words'; const p = await pdCreate(d, {tags: ['easter']});
    const r = await pdBuildFile(p.id), f = new File([r.zip], r.name);
    const before = db.presentations.length; await idb.del(mid); db.media = db.media.filter(m => m.id !== mid);
    const n = await pdImportFile(f), deck = PD_PUB.get(n.id);
    // a schedule file with the designed presentation in it opens it on another computer
    const s = {name: 'With a deck', items: [{id: uid(), type: 'presentation', presId: p.id}]}; const sf = await buildScheduleFile(s);
    const man = JSON.parse(new TextDecoder().decode((await unzipEntries(new Blob([sf.zip]))).find(e => e.name === 'schedule.json') ? await inflateEntry((await unzipEntries(new Blob([sf.zip]))).find(e => e.name === 'schedule.json')) : new Uint8Array()));
    const sid = p.id; await pdRemove(sid); db.presentations = db.presentations.filter(x => x.id !== sid); PD_PUB.delete(sid); await pdDb.del(sid);
    const svc0 = db.currentServiceId; await openScheduleFile(new File([sf.zip], sf.name)); document.querySelectorAll('#modal [data-x]').forEach(b => b.click()); $('#modal').classList.remove('open');
    const back = pres(sid), it = svc().items[0], shown = slidesFor(it);
    db.services = db.services.filter(x => x.id !== db.currentServiceId); db.currentServiceId = svc0; save();
    return {name: r.name, missing: r.missing, added: db.presentations.length - before, kind: n.kind, title: n.title, tags: n.tags, slides: deck.slides.length,
      bg: deck.slides[0].background.mediaId === mid, blob: !!(await idb.get(mid)), media: !!mediaItem(mid), notes: deck.slides[0].notes,
      sched: {deck: !!man.decks[sid], media: Object.keys(man.blobs).includes(mid), back: !!back && back.kind === 'visual', slides: shown.length, vis: !!(shown[0] && shown[0].vis)},
      newId: n.id, srcId: sid};`, 60000);
  if (typeof a === 'string') throw new Error(a);
  eq(a.name, 'Export me.sancuepres', 'file name'); eq(a.missing, [], 'nothing missing'); eq(a.added, 1, 'opened as a new presentation');
  eq([a.kind, a.title, a.tags, a.slides], ['visual', 'Export me (opened ' + a.title.split('(opened ')[1], ['easter'], 3], 'its title, tags and slides');
  eq([a.bg, a.blob, a.media], [true, true, true], 'its picture came with it'); eq(a.notes, 'Private words', 'notes kept in the file (they are the user\'s own)');
  eq(a.sched, {deck: true, media: true, back: true, slides: 3, vis: true}, 'schedule files carry designed presentations');
  // a file that is not a presentation is refused; a damaged deck is refused
  const bad = await page.run(`const t = async m => { try { await pdImportFile(new File([zipStore([{name: 'presentation.json', data: new TextEncoder().encode(JSON.stringify(m))}])], 'x.sancuepres')); return 'opened'; } catch (e) { return e.message; } };
    return [await t({format: 'sanctuarycue-schedule'}), await t({format: 'sanctuarycue-presentation', version: 99, deck: {}}), await t({format: 'sanctuarycue-presentation', version: 1, deck: {slides: 'x'}})];`);
  eq(bad, ['it is not a SanctuaryCue presentation file', 'it was saved by a newer version of SanctuaryCue', 'the presentation in it could not be read'], 'bad files refused');
  // pictures and PDF: the dialogs answer with a folder in the test profile
  const pdf = path.join(out, 'deck.pdf'), one = path.join(out, 'one.png');
  await inMain(`(() => { const d = process.mainModule.require('electron').dialog; globalThis.__dlg = [d.showSaveDialog, d.showOpenDialog];
    d.showSaveDialog = async (w, o) => ({canceled: false, filePath: /pdf/i.test(o.title) ? ${lit(pdf)} : ${lit(one)}}); d.showOpenDialog = async () => ({canceled: false, filePaths: [${lit(out)}]}); return 1; })()`);
  try {
    const r = await page.run(`const id = ${lit(a.newId)}; const s0 = PD_PUB.get(id).slides[0].id;
      return {pdf: await pdExportPictures(id, 'pdf'), png: await pdExportPictures(id, 'png'), jpeg: await pdExportPictures(id, 'jpeg'), one: await pdExportPictures(id, 'png', s0)};`, 120000);
    eq([r.pdf.count, r.png.count, r.jpeg.count, r.one.count], [3, 3, 3, 1], 'every slide saved');
    const files = fs.readdirSync(out).sort();
    ok(files.includes('deck.pdf') && files.includes('one.png'), 'PDF and one picture: ' + files);
    const pngs = files.filter(f => /^Export me .* - \d\.png$/.test(f)), jpgs = files.filter(f => /\.jpg$/.test(f));
    eq([pngs.length, jpgs.length], [3, 3], 'a picture for each slide');
    if (process.env.PDSHOT) { fs.copyFileSync(path.join(out, pngs[0]), path.join(process.env.PDSHOT, 'export-1.png')); fs.copyFileSync(path.join(out, pngs[1]), path.join(process.env.PDSHOT, 'export-2.png')); }
    const png = fs.readFileSync(path.join(out, pngs[0])); eq([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 720], 'the slide\'s own size');
    const pdfText = fs.readFileSync(pdf).toString('latin1'); eq((pdfText.match(/\/Type\s*\/Page[^s]/g) || []).length, 3, 'a PDF page for each slide'); ok(!pdfText.includes('Private words'), 'no notes in the PDF');
    // the first slide has the red picture behind it: its middle is red-ish in the PNG's raw size test above; the JPEG starts as a JPEG
    eq(fs.readFileSync(path.join(out, jpgs[0])).subarray(0, 2).toString('hex'), 'ffd8', 'a JPEG');
  } finally {
    await inMain(`(() => { const d = process.mainModule.require('electron').dialog; [d.showSaveDialog, d.showOpenDialog] = globalThis.__dlg; return 1; })()`);
    await page.run(`for (const p of db.presentations.filter(x => x.kind === 'visual')) await pdRemove(p.id); renderAll(); return 1;`);
  }
});

test('presentations 1.39: the slide strip draws designed slides in sight only, a deleted live slide is named, the check finds missing pictures and drafts, and the library filters', async () => {
  const r = await page.run(`await pdLoadAll(); const svc0 = db.currentServiceId;
    const d = pdFromTemplate('points', {canvas: {w: 1920, h: 1080}, title: 'Strip'}); const M = d.masters[0].id, seen = new Set(pdAllIds(d));
    for (let i = 0; i < 60; i++) { const s = pdSlideFromMaster(d, M, seen); seen.add(s.id); s.elements.forEach(e => { if (e.ph === 'title') e.doc = pdDocFromText('Point ' + i); }); d.slides.push(s); }
    d.slides[1].background = {kind: 'image', mediaId: 'gone-picture', fit: 'cover'};
    const p = await pdCreate(d, {folder: 'Sermons'}); const s = {id: uid(), name: 'Strip test', items: [{id: uid(), type: 'presentation', presId: p.id}]}; db.services.push(s); db.currentServiceId = s.id;
    ui.selItemId = s.items[0].id; ui.preview = null; renderAll(); ${W(600)}
    const views = PD_STRIP.views.size, slidesN = document.querySelectorAll('#slides .slide').length, edit = (document.querySelector('#itEdit') || {}).textContent || '';
    const theme = !!document.querySelector('#itTheme'), timer = !!document.querySelector('#itTime');
    goLive(s.items[0].id, 2); ${W(200)} const used = pdEntry(p.id).usedAt > 0;
    const pub = structuredClone(PD_PUB.get(p.id)); pub.slides.splice(2, 1); await pdPublish(p.id, pub); ${W(200)}
    const stale = (document.querySelector('.pdStale') || {}).textContent || '', still = live.index === 2 && !!live.pdStale;
    step(1); ${W(200)} const after = live.slides[live.index].id === pub.slides[2].id && !live.pdStale && !document.querySelector('.pdStale');
    await pdSaveDraft(p.id, {...pub, title: 'Draft'});
    const ck = await preflight(false); const msgs = ck.items.map(x => x.text).join(' | ');
    ui.tab = 'pres'; ui.presF = 'f:Sermons'; renderLeft(); const inFolder = document.querySelectorAll('#libMain [data-pdcard], #libMain .card2').length;
    ui.presF = 'recent'; renderPresGrid(); const recent = document.querySelectorAll('#libMain [data-pdcard], #libMain .card2').length;
    ui.presF = 'fav'; renderPresGrid(); const fav = document.querySelectorAll('#libMain [data-pdcard], #libMain .card2').length; ui.presF = ''; renderPres();
    live.itemId = null; live.slides = []; broadcast(); db.services = db.services.filter(x => x.id !== s.id); db.currentServiceId = svc0; ui.selItemId = null; renderAll(); ${W(200)}
    const left = PD_STRIP.views.size; await pdRemove(p.id); renderAll();
    return {views, slidesN, edit, theme, timer, used, stale, still, after, msgs, inFolder, recent, fav, left};`, 60000);
  if (typeof r === 'string') throw new Error(r);
  ok(r.slidesN >= 60, 'every slide listed: ' + r.slidesN); ok(r.views > 0 && r.views < 40, 'only the slides in sight are drawn: ' + r.views);
  eq([r.edit, r.theme, r.timer], ['✦ Designer', false, false], 'the designer button; no theme or words-only timer for a designed deck');
  ok(r.used, 'last used is noted'); ok(r.still && /deleted in the designer/.test(r.stale), 'a deleted live slide stays and is named: ' + r.stale); ok(r.after, 'next goes on from where it was');
  ok(/missing/.test(r.msgs) && /aren’t published/.test(r.msgs), 'the check names the missing picture and the draft: ' + r.msgs);
  eq([r.inFolder, r.recent, r.fav], [1, 1, 0], 'folder, recent and favourites filters'); eq(r.left, 0, 'the strip lets its slides go');
});

test('presentations 1.39: a designed presentation used as a template starts new ones as a copy; removing a picture it uses says so first', async () => {
  const r = await page.run(`await pdLoadAll(); const d = pdFromTemplate('events', {canvas: {w: 1280, h: 720}, title: 'Our notices'}); const p = await pdCreate(d);
    p.template = true; save(); const kept = pdCleanEntry(JSON.parse(JSON.stringify(p))).template;
    ui.tab = 'pres'; renderLeft(); pdNewVisualUI(); ${W(500)}
    const own = document.querySelectorAll('#modal [data-own]').length; $('#pdNT').value = 'From ours'; document.querySelector('#modal [data-own]').click();
    for (let i = 0; i < 50 && !(pdOpen() && PD.deck.title === 'From ours'); i++) ${W(100)}
    const n = pdEntry(PD.id), same = JSON.stringify(PD_PUB.get(n.id).slides.map(s => s.elements.length)) === JSON.stringify(PD_PUB.get(p.id).slides.map(s => s.elements.length));
    const out = {own, kept, title: n.title, canvas: n.canvas, same, notTpl: !n.template, views: PD_TPL_VIEWS.length};
    await pdClose();
    // a picture used by a deck: the confirm names it
    const mid = 'used' + Date.now(); await idb.put(mid, new Blob([new Uint8Array(10)], {type: 'image/png'})); db.media.push({id: mid, name: 'Used.png', type: 'image'});
    const pub = structuredClone(PD_PUB.get(n.id)); pub.slides[0].background = {kind: 'image', mediaId: mid}; await pdPublish(n.id, pub);
    ui.tab = 'media'; ui.mediaF = 'all'; renderLeft(); ${W(200)} let asked = ''; const c = window.confirm; window.confirm = t => { asked = t; return false; };
    const del = document.querySelector('[data-del="' + mid + '"]'); if (del) del.click(); ${W(100)} window.confirm = c;
    out.asked = asked; out.stillThere = !!mediaItem(mid);
    db.media = db.media.filter(m => m.id !== mid); await idb.del(mid); for (const x of db.presentations.filter(x => x.kind === 'visual')) await pdRemove(x.id); ui.tab = 'pres'; renderAll();
    return out;`, 60000);
  if (typeof r === 'string') throw new Error(r);
  eq([r.kept, r.own, r.title, r.canvas, r.same, r.notTpl, r.views], [true, 1, 'From ours', {w: 1280, h: 720}, true, true, 0], 'a copy of the template, in its own size; the views let go');
  ok(/used in:\n• the designed presentation “From ours” \(published\)/.test(r.asked) && r.stillThere, 'removing a used picture names the presentation first: ' + r.asked);
});

test('presentations 1.39: the designer keeps every control in reach and its canvas usable at common Windows sizes and 125% scaling', async () => {
  const shot = async name => { if (!process.env.PDSHOT) return; const s = await page.call('Page.captureScreenshot', {format: 'png'}); fs.writeFileSync(path.join(process.env.PDSHOT, name + '.png'), Buffer.from(s.result.data, 'base64')); };
  const wasB = await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; return {b: w.getBounds(), max: w.isMaximized(), z: w.webContents.getZoomFactor()}; })()`);
  try {
    await page.run(`await pdLoadAll(); const p = await pdCreate(pdFromTemplate('sermon', {canvas: {w: 1920, h: 1080}, title: 'Sizes'})); await openPresDesigner(p.id);
      for (let i = 0; i < 50 && !pdOpen(); i++) ${W(100)} ${W(500)} return 1;`, 30000);
    for (const [w, h, z] of [[1280, 720, 1], [1366, 768, 1], [1366, 768, 1.25], [1920, 1080, 1]]) {
      await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; if (w.isMaximized()) w.unmaximize(); w.setContentSize(${w}, ${h}); w.webContents.setZoomFactor(${z}); return 1; })()`);
      await sleep(700);
      const f = await page.run(`${W(200)} const inView = s => { const e = document.querySelector(s); if (!e) return s + ' missing'; const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 ? '' : s + ' ' + JSON.stringify([r.left, r.top, r.right, r.bottom]); };
        const st = document.querySelector('#pdStage').getBoundingClientRect(), cv = document.querySelector('#pdCv').getBoundingClientRect();
        // nothing wider than the window: no sideways scrolling, which would push the header's start out of sight
        // (the console underneath may be wider than a small window; the designer covers it and its scrollbars)
        const wide = [document.querySelector('#pdes'), ...document.querySelectorAll('#pdes *')]
          .filter(e => e && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'hidden' && !e.closest('#pdCv, #pdStage, #pdSlides'))
          .map(e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + [...e.classList].join('.')) + ' ' + e.scrollWidth + '>' + e.clientWidth);
        const scrolled = document.querySelector('#pdes').scrollLeft > 0 || document.documentElement.clientWidth < innerWidth || document.documentElement.clientHeight < innerHeight;
        return {size: [innerWidth, innerHeight], wide, scrolled, bad: ['#pdPublish', '#pdClose', '#pdUndo', '#pdName', '#pdIns', '#pdSlides', '#pdProps', '#pdStage', '#pdNotesTx', '#pdState'].map(inView).filter(Boolean),
          stage: [Math.round(st.width), Math.round(st.height)], canvasIn: cv.width > 100 && cv.left >= st.left - 1 && cv.right <= st.right + 1 && cv.top >= st.top - 1 && cv.bottom <= st.bottom + 1};`);
      eq(f.bad, [], `everything in reach at ${w} x ${h}, ${z * 100}% (${f.size})`);
      eq([f.wide, f.scrolled], [[], false], `nothing scrolls sideways at ${w} x ${h}, ${z * 100}%`);
      ok(f.stage[0] >= 320 && f.stage[1] >= 180 && f.canvasIn, `the canvas fits its area at ${w} x ${h}, ${z * 100}%: ${JSON.stringify(f)}`);
      await shot(`pd-designer-${w}x${h}-${z * 100}`);
    }
  } finally {
    await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; w.webContents.setZoomFactor(${wasB.z}); w.setBounds(${lit(wasB.b)}); if (${wasB.max}) w.maximize(); return 1; })()`);
    await page.run(`await pdClose(); for (const x of db.presentations.filter(x => x.kind === 'visual')) await pdRemove(x.id); renderAll(); return 1;`, 30000);
  }
});

/* ---------- 1.44: movement, tables, charts and the designer's tools ---------- */
test('designer 1.44: elements come in after the slide\'s transition and go out before the next slide; black, words and privacy never wait for them; a slide published anew does not move again', async () => {
  const r = await page.run(`const out = {}, box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px;z-index:999'; document.body.appendChild(box);
    const st = createStage(box, () => null), wait = ms => new Promise(r => setTimeout(r, ms)), an = (o, w) => ({anim: {[w]: {kind: 'fade', ms: 600, delay: 0}, order: 1}, ...o});
    const sl = (id, words, more = {}) => { const d = pdClean({slides: [{id, elements: [{id: 'etext001', type: 'rich', x: 100, y: 100, w: 900, h: 200, doc: pdDocFromText(words), ...more}]}]}); return {id, text: words, vis: pdResolve(d, d.slides[0])}; };
    const S = (slide, o = {}) => ({slide, bg: {kind: 'none'}, transition: 100, timer: {}, logo: {}, bug: {}, vid: {}, ...o}), words = () => [...box.querySelectorAll('.layer.txt .pdtxt, .layer.txt .slidetext')].map(n => n.textContent).join('|'), view = () => box.querySelector('.layer.txt').lastElementChild._pdv, op = () => +getComputedStyle(view().node('etext001').firstChild).opacity;
    const A = sl('saaaaaaa', 'Alpha', {anim: {in: {kind: 'fade', ms: 400, delay: 0}, out: {kind: 'fade', ms: 600, delay: 0}, order: 1}}), B = sl('sbbbbbbb', 'Beta');
    st.render(S(A)); await wait(60); out.held = op(); await wait(700); out.there = op(); out.still = view()._stats().moving;
    // published anew while it shows: no movement
    const A2 = sl('saaaaaaa', 'Alpha again', {anim: A.vis.elements[0].anim}); st.render(S(A2)); await wait(30); out.anew = [view()._stats().moving, op()]; await wait(200); st.render(S(A)); await wait(200);
    // the next slide waits for what goes out; a lower third does not
    st.render(S(B, {lt: {l1: 'Pastor', n: 1}})); await wait(250); out.going = [words(), op() < 1, !!box.querySelector('.ltbox')]; st.render(S(B, {lt: {l1: 'Pastor', n: 1}, message: 'Hello'})); await wait(100); out.msg = box.textContent.includes('Hello') && words() === 'Alpha';
    await wait(700); out.next = words();
    // back to A, on to B, and back at once: A is there, whole
    st.render(S(A)); await wait(800); st.render(S(B)); await wait(150); st.render(S(A)); await wait(150); out.back = [words(), op()];
    // black, words (a song, the privacy screen) and clearing never wait
    st.render(S(B)); await wait(100); st.render(S(null, {black: true})); await wait(250); out.black = [words(), box.querySelector('.blackL').style.opacity];
    st.render(S(A)); await wait(800); st.render(S({text: 'Private'}, {theme: {}})); await wait(250); out.words = words();
    st.render(S(A)); await wait(800); st.render(S(A, {clearText: true})); await wait(250); out.clear = words();
    st.render(S(A)); await wait(500); st.render(S(B)); await wait(50); st.destroy(); await wait(800); out.gone = box.childElementCount; box.remove(); return out;`, 30000);
  ok(r.held < 0.05, 'held back while the slide comes: ' + r.held); eq([r.there, r.still], [1, 0], 'then there, and nothing left running'); eq(r.anew, [0, 1], 'published anew: no movement');
  eq(r.going, ['Alpha', true, true], 'it goes out first; the lower third is there at once'); eq(r.msg, true, 'a message too'); eq(r.next, 'Beta', 'then the next slide'); eq(r.back, ['Alpha', 1], 'going back at once leaves it whole');
  eq(r.black, ['', '1'], 'black at once'); eq(r.words, 'Private', 'words at once'); eq(r.clear, '', 'clearing at once'); eq(r.gone, 0, 'a stage taken away while waiting');
});
test('designer 1.44: tables and charts are drawn from what is typed or pasted (as words, never HTML), cropped and adjusted pictures, more shapes, and all of it reaches the screens after publishing', async () => {
  const id = await pdrun(`const c = document.createElement('canvas'); c.width = 80; c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); const b = await new Promise(r => c.toBlob(r)); await idb.put('crop1', b); db.media.push({id: 'crop1', name: 'crop.png', type: 'image'});
    const p = await pdCreate(H.deck('Tools', 'Words')); await openPresDesigner(p.id); return p.id;`);
  try {
    const r = await pdrun(`const out = {}, wait = ms => new Promise(r => setTimeout(r, ms)), M = () => document.querySelector('#modal');
      pdAddElement('table'); const t = PD.sel[0]; out.sheet = M().querySelectorAll('[data-c]').length;
      const dt = new DataTransfer(); dt.setData('text/plain', 'Day\\tWhat\\tWhen\\tCost\\nFriday\\t<b>Youth</b>\\t6:30 pm\\t$5\\nSunday\\tLunch\\t12:30\\t$12\\nMonday\\t\\t\\t$3\\n');
      M().querySelector('[data-c="0.0"]').dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true})); out.pasted = M().querySelectorAll('[data-c]').length; M().querySelector('[data-s]').click(); await wait(150);
      const n = PD.view.node(t); out.cells = [...n.querySelectorAll('.pdcell')].map(x => x.textContent).slice(0, 8); out.html = !!n.querySelector('b'); out.right = n.querySelectorAll('.pdcell')[3].style.textAlign; out.head = getComputedStyle(n.querySelector('.pdcell')).fontWeight;
      pdAddElement('chart'); const ch = PD.sel[0]; M().querySelector('[data-c="1.1"]').value = '$1,250'; M().querySelector('[data-c="1.1"]').oninput(); M().querySelector('[data-c="2.1"]').value = 'lots'; M().querySelector('[data-c="2.1"]').oninput(); M().querySelector('[data-s]').click(); await wait(100);
      out.values = pdEl(ch).data.series[0].values; const svg = () => PD.view.node(ch).querySelector('svg'); out.bars = svg().querySelectorAll('path').length; out.aria = svg().getAttribute('aria-label');
      out.kinds = PD_CHARTS.map(([k]) => { pdSetEl([ch], e => { e.kind = k; e.goal = 2500; }); const s = svg(), B = s.viewBox.baseVal; const bad = [...s.querySelectorAll('text')].filter(x => { const b = x.getBBox(); return b.x < -2 || b.y < -0.2 * b.height || /* the line's box is taller than its letters */ b.x + b.width > B.width + 2 || b.y + b.height > B.height + 2; }).map(x => x.textContent); return [k, s.querySelectorAll('[data-v]').length > 0, bad.join()]; });
      pdAddElement('image'); M().classList.remove('open'); const im = PD.sel[0]; pdSetEl([im], e => { e.mediaId = 'crop1'; e.w = 400; e.h = 200; }); pdPanels(); await pdCropUI(im); await wait(250);
      M().querySelector('#pdCrS').value = '1'; M().querySelector('#pdCrS').onchange(); M().querySelector('[data-s]').click(); await wait(150); out.crop = [pdEl(im).crop, pdEl(im).w, pdEl(im).h];
      pdSetEl([im], e => { e.adj = {gray: 1, flipH: true}; }); await wait(150); const i = PD.view.node(im).querySelector('img'); out.img = [i.style.filter, i.style.transform, i.style.clipPath];
      // where the picture goes for each way of fitting
      const c = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); idb.get('crop1').then(b => f.readAsDataURL(b)); }); const hand = async (o) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:300px;height:300px;overflow:hidden'; document.body.appendChild(d); const g = new Image(); g.style.cssText = 'width:100%;height:100%'; pdPictureStyle(g, {w: 300, h: 300, crop: {l: 25, t: 0, r: 25, b: 0}, fit: 'cover', ...o}); d.appendChild(g); g.src = c; await wait(120); const s = g.style, r = [s.left, s.top, s.width, s.height].map(parseFloat).join(); const res = [r, s.clipPath, s.transformOrigin]; d.remove(); return res; };
      out.hand = [await hand({}), await hand({crop: {l: 50, t: 0, r: 0, b: 50}, fit: 'contain', focusY: 0}), await hand({crop: {l: 0, t: 50, r: 75, b: 0}, fit: 'fill'})];
      pdAddElement('shape', 'heart'); out.heart = !!PD.view.node(PD.sel[0]).querySelector('path'); await pdDoPublish(); out.schema = PD_PUB.get(PD.id).schema; const s = pdSlidesFor(pdEntry(PD.id))[0]; out.types = s.vis.elements.map(e => e.type); out.words = s.text.includes('Friday · <b>Youth</b> · 6:30 pm · $5'); return out;`);
    eq([r.sheet, r.pasted], [9, 16], 'pasted cells make the table larger'); eq(r.cells, ['Day', 'What', 'When', 'Cost', 'Friday', '<b>Youth</b>', '6:30 pm', '$5'], 'cells'); eq(r.html, false, 'typed tags stay words'); eq([r.right, r.head], ['right', '700'], 'numbers on the right, the heading bold');
    eq(r.values, [1250, null, 60], 'numbers as people type them; the rest left out'); eq(r.bars, 2, 'a bar for each number'); ok(r.aria.includes('One: 1,250'), 'the chart in words: ' + r.aria);
    for (const [k, drawn, bad] of r.kinds) eq([drawn, bad], [true, ''], `the ${k} chart is drawn, its words inside it`);
    eq(r.crop, [{ l: 25, t: 0, r: 25, b: 0 }, 400, 400], 'cropped square, the box with it'); eq(r.img[0], 'grayscale(1)', 'black and white'); eq(r.img[1], 'scale(-1, 1)', 'mirrored'); ok(/inset\(0%? 25%/.test(r.img[2]), 'the crop is drawn: ' + r.img[2]);
    eq(r.hand.map(x => x[0]), ['-150,0,600,300', '-300,0,600,300', '0,-300,1200,600'], 'where the picture goes: filling, whole, stretched'); eq([r.hand[0][1], r.hand[0][2]], ['inset(0% 25%)', '300px 150px'], 'only what is left shows; mirrored about its own middle');
    eq(r.heart, true, 'a heart'); eq(r.schema, 2, 'marked as needing 1.44'); eq(r.types, ['rich', 'table', 'chart', 'image', 'shape'], 'on the screens'); eq(r.words, true, 'its words for the remote');
  } finally { await pdrun(`await pdClose(); await pdRemove(${lit(id)}); db.media = db.media.filter(m => m.id !== 'crop1'); await H.clean(); return 1;`); }
});
test('designer 1.44: animations and their order from the panels, several elements changed at once, lining up, looks, keys, My elements, words that do not fit, and thumbnails that follow the master', async () => {
  const id = await pdrun(`const d = H.deck('Many', 'Words'); d.slides[0].elements.push({id: 'eshape01', type: 'shape', x: 100, y: 100, w: 200, h: 100, fill: '#112233'}, {id: 'eshape02', type: 'shape', x: 600, y: 300, w: 100, h: 200, fill: '#445566'}, {id: 'eshape03', type: 'shape', x: 900, y: 700, w: 300, h: 60, fill: '#445566'}, {id: 'etext001', type: 'rich', x: 200, y: 800, w: 500, h: 90, doc: pdDocFromText('Some words')});
    const p = await pdCreate(d); await openPresDesigner(p.id); return p.id;`);
  try {
    const r = await pdrun(`const out = {}, wait = ms => new Promise(r => setTimeout(r, ms)), P = s => document.querySelector('#pdProps ' + s), sel = ids => { PD.sel = ids; pdPanels(); pdDrawOverlay(); }, key = (k, o = {}) => { document.querySelector('#pdStage').focus(); document.querySelector('#pdStage').dispatchEvent(new KeyboardEvent('keydown', {key: k, ctrlKey: true, bubbles: true, cancelable: true, ...o})); };
      const pick = (s, v) => { const x = P(s); x.value = v; x.onchange(); };
      sel(['eshape01']); pick('[data-an="in.kind"]', 'slide'); pick('[data-an="in.dir"]', 'right'); pick('[data-an="in.ms"]', '300'); sel(['eshape02', 'eshape03']); pick('[data-an="in.kind"]', 'zoom'); out.orders = ['eshape01', 'eshape02', 'eshape03'].map(i => pdEl(i).anim.order);
      sel([]); out.rows = document.querySelectorAll('#pdAnimL .pdAnR').length; P('[data-ad="0"]').click(); out.moved = pdAnimList().map(e => e.id + e.anim.order); P('[data-aw="1"]').click(); out.with = pdAnimList().map(e => e.anim.order);
      out.ms = pdPlayAnim(); out.moving = PD.view._stats().moving; await wait(out.ms + 150); out.after = PD.view._stats().moving;
      // several at once
      sel(['eshape01', 'eshape02', 'etext001']); const f = P('[data-k="fill"]'); f.value = '#ff0000'; f.oninput(); out.fill = [pdEl('eshape01').fill, pdEl('eshape02').fill, pdEl('etext001').fill || '']; const z = P('[data-k="box.size"]'); z.focus(); z.value = '9'; z.oninput(); z.value = '90'; z.oninput(); out.typing = document.activeElement === z; out.size = pdEl('etext001').box.size;
      sel(['eshape01', 'eshape02', 'eshape03']); P('[data-align="vmiddle"]').click(); out.middle = new Set(['eshape01', 'eshape02', 'eshape03'].map(i => pdEl(i).y + pdEl(i).h / 2)).size; P('#pdAlTo').value = 'slide'; P('#pdAlTo').onchange(); P('[data-align="h"]').click(); out.spread = ['eshape01', 'eshape02', 'eshape03'].map(i => pdEl(i).x);
      P('[data-same="w"]').click(); out.same = ['eshape01', 'eshape02', 'eshape03'].map(i => pdEl(i).w);
      // looks and keys
      pdSetEl(['eshape01'], e => { e.stroke = '#00ff00'; e.strokeWidth = 7; }); sel(['eshape01']); key('C', {shiftKey: true}); sel(['eshape02']); key('V', {shiftKey: true}); out.look = [pdEl('eshape02').strokeWidth, pdEl('eshape02').w === pdEl('eshape01').w];
      sel(['etext001']); key('b'); out.bold = pdEl('etext001').box.bold; key('>', {shiftKey: true, code: 'Period'}); out.larger = pdEl('etext001').box.size; key('[', {code: 'BracketLeft', shiftKey: true}); out.back = pdPage().elements[0].id; key('Tab', {ctrlKey: false}); out.tab = PD.sel[0] !== 'etext001'; sel(['eshape01']); const n0 = pdPage().elements.length; key('x'); out.cut = n0 - pdPage().elements.length; key('v'); out.paste = pdPage().elements.length === n0;
      // My elements
      sel(['eshape02', 'eshape03']); const kp = pdKeepPart(); await wait(50); document.querySelector('#askIn').value = 'Pair'; document.querySelector('#modal [data-s]').click(); await kp; out.kept = db.pdParts.map(p => [p.name, p.els.length]); pdShapesUI(); await wait(50); const views = PD_VIEWS.size; document.querySelector('#modal [data-pt]').click(); await wait(80); out.part = [PD.sel.length, !!pdEl(PD.sel[0]).group, views - PD_VIEWS.size];
      // words that don't fit
      pdSetEl(['etext001'], e => { e.box.size = 80; e.box.minSize = 60; e.w = 300; e.h = 70; e.doc = pdDocFromText('Far too many words for a box as small as this one is'); }); await wait(120); out.over = [PD.over, !!document.querySelector('#pdOv .pdOver'), await pdOverflowSlides(PD.deck)]; if (!out.over[2].length) { const b = document.createElement('div'); b.style.cssText = 'position:fixed;left:0;top:0;width:1920px;height:1080px;visibility:hidden'; document.body.append(b); const v = createDeckView(b, {mediaURL: () => null, still: true, noBackground: true}); v.render(pdResolve(PD.deck, PD.deck.slides[0]), 'x'); v.refit(); const n = v.node('etext001'), i = n && n.querySelector('.pdin'), t = n && n.querySelector('.pdtxt'); out.over.push({hidden: PD.deck.slides[0].hidden, slides: PD.deck.slides.length, cur: PD.cur, first: PD.deck.slides[0].id, on: v.overflow(), font: i && i.style.fontSize, box: i && [i.clientWidth, i.clientHeight], words: t && [t.scrollWidth, t.scrollHeight, getComputedStyle(t).fontFamily], html: n && n.outerHTML.slice(0, 400)}); v.destroy(); b.remove(); } sel(['etext001']); out.warned = !P('#pdOverW').hidden; P('[data-act="fitbox"]').click(); await wait(120); out.fits = [PD.over.length, PD.view.sizeOf('etext001')];
      pdSetEl(['etext001'], e => { e.box.fit = 'grow'; e.box.size = 20; e.w = 900; e.h = 300; e.doc = pdDocFromText('Big'); }); await wait(120); out.grown = PD.view.sizeOf('etext001') > 150;
      // the thumbnails follow the size of the slides
      const th = () => { const t = PD_THUMBS.get(PD.cur); return t && t.view._stats && document.querySelector('#pdSlides .pdcv').style.width; }; await wait(200); out.th1 = th(); pdChangeDeck(d => { d.canvas = {w: 1024, h: 768}; }); await wait(400); out.th2 = th(); return out;`, 60000);
    eq(r.orders, [1, 2, 2], 'one after the other; those chosen together move together'); eq(r.rows, 3, 'listed on the slide'); eq(r.moved, ['eshape021', 'eshape012', 'eshape032'], 'moved later in the list; the row below still goes with the one above it'); eq(r.with, [1, 1, 1], 'together with the one before');
    ok(r.ms >= 600 && r.moving === 3 && r.after === 0, `played on the canvas, and nothing left: ${r.ms} ms, ${r.moving}, ${r.after}`);
    eq(r.fill, ['#ff0000', '#ff0000', ''], 'the fill goes to the shapes'); eq([r.typing, r.size], [true, 90], 'the field keeps the cursor while typing'); eq(r.middle, 1, 'in the middle of each other'); eq(r.spread, [330, 860, 1290], 'equal gaps across the slide'); eq(r.same, [200, 200, 200], 'the same width');
    eq(r.look, [7, true], 'a look copied, its size not'); eq(r.bold, true, 'Ctrl+B'); eq(r.larger, 99, 'larger'); eq(r.back, 'etext001', 'to the back'); eq(r.tab, true, 'Tab'); eq([r.cut, r.paste], [1, true], 'cut and paste');
    eq(r.kept, [['Pair', 2]], 'kept'); eq(r.part, [2, true, 1], 'put on the slide as a group; the little pictures are let go'); eq(r.over, [['etext001'], true, [1]], 'words that do not fit are pointed out'); eq(r.warned, true, 'also in the panel'); eq(r.fits, [0, 80], 'the box made to fit'); eq(r.grown, true, 'words that fill their box');
    eq([r.th1, r.th2], ['1920px', '1024px'], 'the thumbnail has the slides\' new size');
  } finally { await pdrun(`await pdClose(); await pdRemove(${lit(id)}); db.pdParts = []; await H.clean(); return 1;`); }
});

/* ---------- 1.39.2: presentation data integrity ---------- */
// A designed presentation with one slide saying `words`; helpers put on the page for the tests below.
const PD_HELP = `await pdLoadAll(); await PD_TIDY; window.H = {
  deck: (title, words) => { const d = pdNewDeck(PD_DECK_ID, title); d.slides[0].elements = [{id: 'tbody01', type: 'rich', ph: 'body', doc: pdDocFromText(words)}]; return d; },
  words: d => d ? pdSlideText(pdResolve(d, d.slides[0])) : null,
  say: (d, words) => { const c = structuredClone(d); c.slides[0].elements[0].doc = pdDocFromText(words); return c; },
  edit: words => pdChangePage(s => { s.elements[0].doc = pdDocFromText(words); }),
  msg: () => (document.querySelector('#modal.open') || {}).textContent || '', shut: () => $('#modal').classList.remove('open'),
  clean: async () => { for (const x of db.presentations.filter(x => x.kind === 'visual')) await pdRemove(x.id); H.shut(); renderAll(); },
  yes: async fn => { const c = window.confirm; let q = ''; window.confirm = t => { q += t + '\\n'; return true; }; try { const r = await fn(); return {r, q}; } finally { window.confirm = c; } },
  // storage that fails: writes are aborted by the real transaction (so what was asked in it is undone by the browser)
  failWrites: async (when, fn) => { const real = pdDb.tx; pdDb.tx = function (mode, f, a) { return real.call(this, mode, mode === 'readwrite' && when() ? (s, l) => { const r = f(s, l); s.transaction.abort(); return r; } : f, a); }; try { return await fn(); } finally { pdDb.tx = real; } },
  // storage that is slow: writes wait until go() is called
  slowWrites: () => { const real = pdDb.tx; let go; const gate = new Promise(r => { go = r; }); pdDb.tx = async function (mode, f, a) { if (mode === 'readwrite') await gate; return real.call(this, mode, f, a); }; return {go: () => { pdDb.tx = real; go(); }}; },
  last: () => JSON.parse(localStorage.getItem('sanctuary-backup-last')), read: async n => host.backupRead(db.settings.backupRoot, n)};
  db.settings.backupRoot = ${JSON.stringify(BKDIR)};`;
const pdrun = async (body, t = 60000) => { const r = await page.run(`${PD_HELP} try { ${body} } catch (e) { return 'THREW ' + (e && e.stack || e); }`, t); if (typeof r === 'string' && r.startsWith('THREW')) throw new Error(r); return r; };

test('presentations 1.39.2: a backup that could not read a presentation is never called good, names it, and keeps the earlier backup that has it', async () => {
  const r = await pdrun(`const lib = 'library-' + localDay() + '.json', out = {};
    const a = await pdCreate(H.deck('Alpha notices', 'Alpha words')), b = await pdCreate(H.deck('Beta notices', 'Beta words'));
    await runBackup(true); out.good = {ok: H.last().ok, health: H.last().health, both: (d => !!d[a.id].pub && !!d[b.id].pub)(JSON.parse((await H.read(lib)).text)._backup.decks)};
    // the published record can't be read, but it is in memory: saved from there; whether there is a draft isn't known, so the backup isn't a good one
    const many = pdDb.many; pdDb.many = function (k) { return k[0] === b.id ? Promise.reject(new Error('read failed')) : many.call(this, k); };
    try { await runBackup(true); out.mem = {last: H.last(), dirty: localStorage.getItem('sanctuary-backup-dirty'), msg: H.msg(), pub: H.words(JSON.parse((await H.read(lib)).text)._backup.decks[b.id].pub)}; H.shut();
      // not in memory either: left out, and said
      const keep = PD_PUB.get(b.id); PD_PUB.delete(b.id); await runBackup(true); PD_PUB.set(b.id, keep);
      const list = await host.backupList(db.settings.backupRoot), one = list.find(x => x.name === lib), kept = list.filter(x => /-kept-/.test(x.name));
      out.lost = {last: H.last(), msg: H.msg(), status: backupStatus(), health: one.health, problems: one.problems, verify: (await host.backupVerify(db.settings.backupRoot, lib)).health,
        alpha: !!JSON.parse((await H.read(lib)).text)._backup.decks[a.id], kept: kept.length, keptHas: kept.length && !!JSON.parse((await H.read(kept[0].name)).text)._backup.decks[b.id].pub};
      restoreBackup(); ${W(400)} out.listed = H.msg(); H.shut();
    } finally { pdDb.many = many; }
    // the record gone from storage but in memory: put back, and the backup is good
    await pdDb.del(b.id); await runBackup(true); out.healed = {ok: H.last().ok, back: H.words(await pdDb.get(b.id))};
    // gone from storage and memory: its version record is used; without that either, it is missing
    await pdDb.del(b.id); PD_PUB.delete(b.id); await runBackup(true); out.version = {ok: H.last().ok, back: H.words(await pdDb.get(b.id))};
    for (const k of await pdDb.keys(b.id)) await pdDb.del(k); await runBackup(true); out.missing = {ok: H.last().ok, error: H.last().error, health: H.last().health}; H.shut();
    // a damaged record: named as such
    await pdDb.put(b.id, {format: 'junk', slides: 5}); await runBackup(true); out.damaged = H.last().error; H.shut();
    // one made while a backup is reading the media: not in that backup at all, instead of there without its slides
    const get = idb.get; let made = null; idb.get = async function (...a) { if (!made) made = pdCreate(H.deck('Meanwhile', 'x')); await made; return get.apply(this, a); }; if (!db.media.length) { await idb.put('mwpic', new Blob(['x'])); db.media.push({id: 'mwpic', name: 'x', type: 'image'}); }
    try { await runBackup(true); } finally { idb.get = get; } H.shut(); const mb = JSON.parse((await H.read(lib)).text); out.meanwhile = [!!made, mb.presentations.filter(x => x.kind === 'visual' && x.id !== b.id && !mb._backup.decks[x.id]).length];
    db.media = db.media.filter(x => x.id !== 'mwpic'); await idb.del('mwpic');
    await H.clean(); await runBackup(true); out.after = H.last().ok; return out;`, 90000);
  for (const f of fs.readdirSync(BKDIR).filter(f => f.includes('-kept-'))) fs.rmSync(path.join(BKDIR, f));
  eq(r.good, {ok: true, health: 'healthy', both: true}, 'a whole backup is healthy');
  eq([r.mem.last.ok, r.mem.last.health, r.mem.dirty, r.mem.pub], [false, 'incomplete', '1', 'Beta words'], 'a failed read: not a good backup, tried again, the published deck saved from memory');
  ok(/Beta notices.*its unpublished changes could not be read/.test(r.mem.msg), 'said: ' + r.mem.msg.slice(0, 200));
  eq([r.lost.last.ok, r.lost.health, r.lost.problems, r.lost.verify, r.lost.alpha], [false, 'incomplete', 1, 'incomplete', true], 'left out: incomplete in the list and when verified, the rest saved');
  ok(/not complete/.test(r.lost.msg) && /Beta notices/.test(r.lost.msg) && /not complete.*Beta notices/.test(r.lost.status), 'named in the message and the status: ' + r.lost.status);
  ok(r.lost.kept >= 1 && r.lost.keptHas, 'the earlier backup that has it is kept'); ok(/1 presentation not complete/.test(r.listed), 'and the list says which is not complete');
  eq(r.healed, {ok: true, back: 'Beta words'}, 'a record missing from storage is written again from memory'); eq(r.version, {ok: true, back: 'Beta words'}, 'or from its version record');
  eq([r.missing.ok, r.missing.health], [false, 'incomplete'], 'nothing left of it: not a good backup'); ok(/Beta notices” \(missing\)/.test(r.missing.error), r.missing.error); ok(/Beta notices” \(damaged\)/.test(r.damaged), r.damaged);
  eq(r.meanwhile, [true, 0], 'no presentation in a backup without its slides'); ok(r.after, 'and good again once it is gone from the library');
});

test('presentations 1.39.2: backups carry PowerPoint slide pictures and pictures only a draft uses, and bring them back', async () => {
  const r = await pdrun(`const lib = 'library-' + localDay() + '.json', png = n => new Blob([new Uint8Array([n, n, n])], {type: 'image/png'});
    await idb.put('pptpic1', png(1)); await idb.put('draftpic1', png(2)); const pp = {id: uid(), title: 'From PowerPoint', themeId: '', text: '', pptx: {slides: [{mediaId: 'pptpic1', text: 'x', notes: '', adv: 0}], loop: false, mode: 'off'}}; db.presentations.push(pp); save();
    const p = await pdCreate(H.deck('Pics', 'Words')); const o = await pdOpenDeck(p.id); o.deck.slides[0].background = {kind: 'image', mediaId: 'draftpic1', fit: 'cover'}; await pdSaveDraft(p.id, o.deck);
    await runBackup(true); const names = Object.keys(JSON.parse((await H.read(lib)).text)._backup.blobs);
    await idb.del('pptpic1'); await idb.del('draftpic1'); await H.yes(async () => restoreFrom(await H.read(lib)));
    const back = [await idb.get('pptpic1'), await idb.get('draftpic1')].map(b => b && b.size); H.shut();
    db.presentations = db.presentations.filter(x => x.id !== pp.id); await H.clean(); await idb.del('pptpic1'); await idb.del('draftpic1'); await runBackup(true); return {has: ['pptpic1', 'draftpic1'].map(x => names.includes(x)), back};`, 60000);
  eq(r, {has: [true, true], back: [3, 3]}, 'in the backup, and restored');
});

test('presentations 1.39.2: a restore brings back every deck and draft or changes nothing: failed writes, a full library, damaged records, and what the message says', async () => {
  const r = await pdrun(`const lib = 'library-' + localDay() + '.json', out = {}; const snap = async p => ({title: pdEntry(p.id) && pdEntry(p.id).title, rev: pdEntry(p.id) && pdEntry(p.id).rev, pub: H.words(await pdDb.get(p.id)), draft: H.words((await pdDb.get(p.id + ':draft') || {}).deck), live: H.words(PD_PUB.get(p.id)), song: db.songs[0].title});
    const p = await pdCreate(H.deck('Restore me', 'Backed up')); await pdSaveDraft(p.id, H.say(PD_PUB.get(p.id), 'Backed up draft')); const song0 = db.songs[0].title; await runBackup(true);
    await pdPublish(p.id, H.say(PD_PUB.get(p.id), 'Newer')); db.songs[0].title = 'Newer song'; const extra = {id: 'rsblob', name: 'x.png', type: 'image'}; save(); const now = await snap(p), text = (await H.read(lib)).text;
    const go = async (t = text) => { const x = await H.yes(async () => restoreFrom({...await H.read(lib), text: t, name: t === text ? lib : 'edited.json', check: 'none'})); const m = H.msg(); H.shut(); return {ok: x.r, q: x.q, m}; };
    // the decks can't be written: nothing changes, and it isn't called restored; a picture it had already added goes again
    const d1 = JSON.parse(text); d1._backup.blobs.rsblob = 'image/png'; const get = host.backupGet, gets = {...host}; void gets;
    let k = 0; const f1 = await H.failWrites(() => true, () => go()); out.fail = {ok: f1.ok, said: f1.m.slice(0, 200), same: JSON.stringify(await snap(p)) === JSON.stringify(now)};
    // the library doesn't fit (storage full): the decks go back too
    const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'sanctuary-db' && JSON.parse(v).songs[0].title === song0) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); };
    try { const f2 = await go(); out.full = {ok: f2.ok, said: f2.m.slice(0, 200), snap: await snap(p), stored: JSON.parse(localStorage.getItem('sanctuary-db')).songs[0].title, err: SAVE_ERROR}; } finally { Storage.prototype.setItem = set; }
    // a real one
    const g = await go(); out.good = {ok: g.ok, said: g.m.slice(0, 40), snap: await snap(p), song: db.songs[0].title === song0, versions: (await pdVersions(p.id)).length};
    // records missing and damaged in the backup: named before, and the end doesn't say "Backup restored"
    const dd = JSON.parse(text); dd.presentations.push({...dd.presentations.find(x => x.id === p.id), id: 'ghostdeck', title: 'Ghost'}); dd._backup.decks[p.id].draft.deck.slides = 'x';
    const b = await go(JSON.stringify(dd)); out.part = {ok: b.ok, q: b.q, said: b.m, broken: !!pdEntry('ghostdeck').broken};
    // a backup from 1.39.0 that silently left a deck out: the one here stays, and is named
    const de = JSON.parse(text); delete de._backup.decks[p.id]; const e = await go(JSON.stringify(de)); out.old = {said: e.m, live: H.words(PD_PUB.get(p.id))};
    db.presentations = db.presentations.filter(x => x.id !== 'ghostdeck'); db.songs[0].title = song0; await H.clean(); await runBackup(true); return {...out, now};`, 90000);
  eq([r.fail.ok, r.fail.same], [false, true], 'failed writes: library, published deck and draft as they were'); ok(/was not restored/.test(r.fail.said) && /as they were/.test(r.fail.said), r.fail.said);
  eq([r.full.ok, r.full.stored, r.full.err], [false, 'Newer song', ''], 'the library could not be stored: the old one is stored again'); eq(r.full.snap, r.now, 'with its decks'); ok(/was not restored/.test(r.full.said), r.full.said);
  eq([r.good.ok, r.good.song, r.good.snap.pub, r.good.snap.live, r.good.snap.draft], [true, true, 'Backed up', 'Backed up', 'Backed up draft'], 'a restore brings back the deck and its draft'); ok(/^Backup restored/.test(r.good.said), r.good.said);
  ok(r.good.versions >= 2, 'the newer version published here is still in Earlier versions');
  ok(/Ghost” \(missing\)/.test(r.part.q) && /Restore me” \(its unpublished changes damaged\)/.test(r.part.q), 'named before anything changes: ' + r.part.q.slice(0, 400));
  ok(/^Not everything was restored/.test(r.part.said) && /Ghost/.test(r.part.said) && r.part.broken, 'and after: ' + r.part.said.slice(0, 200));
  ok(/^Not everything was restored/.test(r.old.said) && /still as it was on this computer/.test(r.old.said) && r.old.live === 'Backed up', r.old.said.slice(0, 300));
});

test('presentations 1.39.2: a restore stopped half way is taken back at the next start', async () => {
  const id = await pdrun(`const p = await pdCreate(H.deck('Interrupted', 'Before')); await pdSaveDraft(p.id, H.say(PD_PUB.get(p.id), 'Before draft')); saveFlush();
    // the decks of a restore written, and then the app stops before the library is
    await pdRestoreDecks([{id: p.id, title: 'x', pub: H.say(PD_PUB.get(p.id), 'Half restored'), draft: null}], db.deckGen || '', 'halfwaygen'); return p.id;`);
  await reloadMain();
  const r = await pdrun(`const id = ${lit(id)}, g = await pdDb.get('~gen'); const out = {pub: H.words(await pdDb.get(id)), live: H.words(PD_PUB.get(id)), draft: H.words((await pdDb.get(id + ':draft')).deck), rev: pdEntry(id).rev === PD_PUB.get(id).rev,
      gen: g.cur === (db.deckGen || ''), sets: (await pdDb.keys('~set:')).length}; await H.clean(); return out;`);
  eq(r, {pub: 'Before', live: 'Before', draft: 'Before draft', rev: true, gen: true, sets: 0}, 'the deck and draft from before it, matching the library');
});

test('presentations 1.39.2: undo and redo keep the library and the stored decks together, also across a restore', async () => {
  const r = await pdrun(`const lib = 'library-' + localDay() + '.json', out = {}, both = async id => [pdEntry(id) ? H.words(PD_PUB.get(id)) : 'none', H.words(await pdDb.get(id)), pdEntry(id) ? pdEntry(id).rev === (await pdDb.get(id)).rev && pdEntry(id).title === (await pdDb.get(id)).title : null];
    const p = await pdCreate(H.deck('Undo me', 'Version A')); await runBackup(true);
    // a change to the library, then a publish: undoing the change leaves the entry saying what is published
    UNDO.t = 0; const s0 = db.songs[0].title; db.songs[0].title = 'Changed'; save(); await pdPublish(p.id, {...H.say(PD_PUB.get(p.id), 'Version B'), title: 'Undo me B'});
    undoRedo(-1); ${W(200)} out.undo = [db.songs[0].title === s0, ...await both(p.id)]; undoRedo(1); ${W(200)} out.redo = [db.songs[0].title, ...await both(p.id)];
    await pdSaveDraft(p.id, H.say(PD_PUB.get(p.id), 'Draft C')); const q = await pdCreate(H.deck('Made after', 'Q words'));
    // restore, undo, redo
    await H.yes(async () => restoreFrom(await H.read(lib))); H.shut(); out.restored = [...await both(p.id), !!pdEntry(q.id), !!(await pdDb.get(p.id + ':draft'))];
    await undoRedo(-1); ${W(200)} out.back = [db.songs[0].title, ...await both(p.id), H.words((await pdDb.get(p.id + ':draft')).deck), ...await both(q.id)];
    await undoRedo(1); ${W(200)} out.again = [...await both(p.id), !!pdEntry(q.id), !!(await pdDb.get(p.id + ':draft'))];
    // the decks can't be put back: the undo doesn't happen at all
    await H.failWrites(() => true, () => undoRedo(-1)); ${W(200)} out.failed = [db.songs[0].title === s0, ...await both(p.id), UNDO.busy];
    await undoRedo(-1); ${W(200)} out.last = [db.songs[0].title, ...await both(p.id)];
    // removed, and brought back with undo
    await pdRemove(p.id); undoRedo(-1); ${W(200)} out.removed = await both(p.id);
    db.songs[0].title = s0; await H.clean(); await runBackup(true); return out;`, 90000);
  eq(r.undo, [true, 'Version B', 'Version B', true], 'undo leaves the published version and says so in the library'); eq(r.redo, ['Changed', 'Version B', 'Version B', true], 'redo too');
  eq(r.restored, ['Version A', 'Version A', true, false, false], 'restored: the deck from the backup'); eq(r.back, ['Changed', 'Version B', 'Version B', true, 'Draft C', 'Q words', 'Q words', true], 'undone: library, published deck, draft and the later presentation');
  eq(r.again, ['Version A', 'Version A', true, false, false], 'redone'); eq(r.failed, [true, 'Version A', 'Version A', true, false], 'an undo that can’t bring the decks back changes nothing'); eq(r.last, ['Changed', 'Version B', 'Version B', true], 'and works the next time');
  eq(r.removed, ['Version B', 'Version B', true], 'a removed presentation comes back whole');
});

test('presentations 1.39.2: publishing takes exactly the version it was asked for: edits meanwhile stay a draft, double clicks publish once, a failed one keeps the draft', async () => {
  const r = await pdrun(`const out = {}, p = await pdCreate(H.deck('Publish me', 'One')), stored = async () => H.words((await pdDb.get(p.id + ':draft') || {}).deck); await openPresDesigner(p.id);
    // edited while it is being published
    H.edit('Two'); let w = H.slowWrites(); const a = pdDoPublish(), b = pdDoPublish(); $('#pdPublish').click(); const during = [$('#pdPublish').disabled, $('#pdState').textContent]; H.edit('Three'); w.go(); await a; await b;
    out.during = during; out.edited = {screens: H.words(PD_PUB.get(p.id)), deck: H.words(PD.deck), draft: PD.draft, rev: pdEntry(p.id).rev, button: $('#pdPublish').disabled}; ${W(1000)} out.edited.stored = await stored();
    // an autosave asked for while the same version is being published doesn't bring it back as a draft
    w = H.slowWrites(); const c = pdDoPublish(), s = pdSaveNow(); w.go(); await c; await s; ${W(100)} out.auto = {draft: PD.draft, stored: await stored(), screens: H.words(PD_PUB.get(p.id)), rev: pdEntry(p.id).rev};
    // an autosave already on its way when publishing starts is written first
    H.edit('Four'); w = H.slowWrites(); const s2 = pdSaveNow(); const c2 = pdDoPublish(); w.go(); await s2; await c2; out.before = {draft: PD.draft, stored: await stored(), screens: H.words(PD_PUB.get(p.id))};
    // failed: the screens and the draft stay, and the draft is stored
    H.edit('Five'); const f = await H.failWrites(() => true, () => pdDoPublish()); ${W(1000)} out.fail = {f, draft: PD.draft, stored: await stored(), screens: H.words(PD_PUB.get(p.id)), rev: pdEntry(p.id).rev, v: (await pdVersions(p.id)).length, button: $('#pdPublish').disabled};
    // cancelled at the warning: the draft's own save still happens
    pdChangeDeck(d => { d.slides[0].hidden = true; }); H.edit('Six'); const cf = window.confirm; window.confirm = () => false; const x = await pdDoPublish(); window.confirm = cf; ${W(1000)} out.cancel = {x, draft: PD.draft, stored: await stored(), screens: H.words(PD_PUB.get(p.id))};
    // straight to the store, several at once: one after another, each its own version, the last one shown
    await H.yes(pdDiscard); const base = PD_PUB.get(p.id), r0 = base.rev; const all = await Promise.all(['a', 'b', 'c'].map(t => pdPublish(p.id, H.say(base, t)))); out.many = {revs: all.map(d => d.rev - r0), screens: H.words(PD_PUB.get(p.id)), stored: H.words(await pdDb.get(p.id)), rev: pdEntry(p.id).rev - r0};
    await pdClose(); await H.clean(); return out;`, 60000);
  ok(r.during[0] && /Publishing/.test(r.during[1]), 'the button is off and the state says so: ' + r.during);
  eq(r.edited, {screens: 'Two', deck: 'Three', draft: true, rev: 2, button: false, stored: 'Three'}, 'the version asked for is published once; the edit is a draft, stored');
  eq(r.auto, {draft: false, stored: null, screens: 'Three', rev: 3}, 'no stray draft'); eq(r.before, {draft: false, stored: null, screens: 'Four'}, 'the earlier autosave goes with the publish');
  eq(r.fail, {f: false, draft: true, stored: 'Five', screens: 'Four', rev: 4, v: 4, button: false}, 'a failed publish'); eq(r.cancel, {x: false, draft: true, stored: 'Six', screens: 'Four'}, 'a cancelled publish');
  eq(r.many, {revs: [1, 2, 3], screens: 'c', stored: 'c', rev: 3}, 'overlapping publishes');
});

test('presentations 1.39.2: closing, discarding, opening an earlier version and renaming never lose or bring back the wrong draft', async () => {
  const r = await pdrun(`const out = {}, p = await pdCreate(H.deck('Close me', 'One')), stored = async () => H.words((await pdDb.get(p.id + ':draft') || {}).deck); await openPresDesigner(p.id);
    H.edit('Two'); await pdClose(); out.close = [pdOpen(), await stored()];
    await openPresDesigner(p.id); H.edit('Three'); const w = H.slowWrites(); const a = pdDoPublish(); H.edit('Four'); const c = pdClose(); w.go(); await a; await c; out.closing = [pdOpen(), H.words(PD_PUB.get(p.id)), await stored()];
    // the draft can't be stored: closing asks, and No keeps the designer open with the changes
    await openPresDesigner(p.id); H.edit('Five'); const cf = window.confirm; let q = ''; window.confirm = t => { q = t; return false; }; await H.failWrites(() => true, () => pdClose()); window.confirm = cf;
    out.refused = [pdOpen(), H.words(PD.deck), /could not be saved/.test(q), /NOT saved/.test($('#pdState').textContent)]; await pdSaveNow(); out.later = [await stored(), /NOT saved/.test($('#pdState').textContent)];
    // discarded while an autosave is on its way: it doesn't come back
    H.edit('Six'); const w2 = H.slowWrites(); const s = pdSaveNow(); const d = H.yes(pdDiscard); H.edit('Seven'); w2.go(); await s; await d; ${W(1000)} out.discard = [await stored(), PD.draft, H.words(PD.deck)];
    // discarding fails: the changes stay
    H.edit('Eight'); await pdSaveNow(); await H.failWrites(() => true, () => H.yes(pdDiscard)); out.discardFail = [PD.draft, H.words(PD.deck), await stored()];
    // an earlier version opened over a draft asks first
    const v1 = (await pdVersions(p.id)).pop().rev; pdVersionsUI(); ${W(300)} const cf2 = window.confirm; window.confirm = () => false; document.querySelector('[data-rev="' + v1 + '"]').click(); ${W(200)} out.verNo = await stored(); window.confirm = () => true; document.querySelector('[data-rev="' + v1 + '"]').click(); ${W(500)} window.confirm = cf2; out.verYes = [await stored(), PD.draft];
    await pdClose();
    // renamed from its card: published under the new name, the draft still a draft
    const as = window.ask; pdCardMenu(p.id); ${W(100)} document.querySelector('#modal [data-a=ren]').click(); ${W(300)} const inp = document.querySelector('#modal input'); if (inp) { inp.value = 'New name'; (document.querySelector('#modal [data-s]') || document.querySelector('#modal .acc')).click(); } ${W(600)} void as;
    out.rename = [pdEntry(p.id).title, PD_PUB.get(p.id).title, await stored(), ((await pdDb.get(p.id + ':draft')) || {deck: {}}).deck.title]; H.shut(); await H.clean(); return out;`, 60000);
  eq(r.close, [false, 'Two'], 'closing stores the last change'); eq(r.closing, [false, 'Three', 'Four'], 'closing while publishing waits for it, and keeps the later change');
  eq(r.refused, [true, 'Five', true, true], 'closing with changes that can’t be stored'); eq(r.later, ['Five', false], 'stored when storage works again');
  eq(r.discard, [null, false, 'Three'], 'discarded for good'); eq(r.discardFail, [true, 'Eight', 'Eight'], 'a failed discard'); eq(r.verNo, 'Eight', 'saying no keeps the draft'); eq(r.verYes, ['One', true], 'yes opens the version');
  eq(r.rename, ['New name', 'New name', 'One', 'New name'], 'renaming keeps the draft');
});

test('presentations 1.39.2: an imported file with a picture that has the number of another one here: both are kept, the import uses its own; the same picture is used again; a failed import leaves nothing', async () => {
  const r = await pdrun(`const out = {}, bytes = async id => { const b = await idb.get(id); return b ? [...new Uint8Array(await b.arrayBuffer())].join() : null; }, blob = (...n) => new Blob([new Uint8Array(n)], {type: 'image/png'});
    const put = async (id, name, ...n) => { await idb.put(id, blob(...n)); db.media.push({id, name, type: 'image'}); };
    await put('clash1', 'Theirs.png', 1, 1, 1); await put('same1', 'Same.png', 5, 5);
    const d = H.deck('Clash', 'Words'); d.masters[0].background = {kind: 'image', mediaId: 'clash1', fit: 'cover'}; d.slides[0].background = {kind: 'image', mediaId: 'same1', fit: 'cover'};
    d.slides[0].elements.push({id: 'epic0001', type: 'image', x: 0, y: 0, w: 100, h: 100, mediaId: 'clash1'}); const p = await pdCreate(d), f = new File([(await pdBuildFile(p.id)).zip], 'c.sancuepres');
    // here, clash1 is now another picture
    await idb.put('clash1', blob(2, 2, 2)); mediaItem('clash1').name = 'Ours.png'; const n0 = db.media.length, notes = [];
    const a = await pdImportFile(f, notes), da = PD_PUB.get(a.id), nid = da.masters[0].background.mediaId;
    out.first = {ours: await bytes('clash1'), oursName: mediaItem('clash1').name, isNew: nid !== 'clash1', theirs: await bytes(nid), el: da.slides[0].elements.find(e => e.type === 'image').mediaId === nid, same: da.slides[0].background.mediaId, added: db.media.length - n0, name: (mediaItem(nid) || {}).name, notes};
    // opened again: the copy added the first time is used
    const b = await pdImportFile(f, []); out.second = {id: PD_PUB.get(b.id).masters[0].background.mediaId === nid, added: db.media.length - n0};
    // a file with a damaged picture in it, and storage that fails: nothing is left behind
    const count = async () => [db.media.length, db.presentations.length, (await idb.tx('readonly', s => s.getAllKeys())).length, (await pdDb.keys()).filter(k => !String(k).endsWith(':gone')).length].join(), c0 = await count();
    await idb.put('clash1', blob(3, 3, 3)); const z = new Uint8Array(await f.arrayBuffer()), at = z.findIndex((x, i) => x === 1 && z[i + 1] === 1 && z[i + 2] === 1 && String.fromCharCode(...z.slice(i - 6, i)) === 'clash1'); z[at] = 9;
    try { await pdImportFile(new File([z], 'bad.sancuepres')); out.bad = 'opened'; } catch (e) { out.bad = e.message; } out.badLeft = await count() === c0;
    for (const x of db.media.filter(x => x.id === nid)) await idb.del(nid); db.media = db.media.filter(x => x.id !== nid); const c1 = await count();
    try { await H.failWrites(() => true, () => pdImportFile(f, [])); out.fail = 'opened'; } catch (e) { out.fail = 'refused'; } out.failLeft = await count() === c1;
    db.media = db.media.filter(x => !['clash1', 'same1', nid].includes(x.id)); for (const k of ['clash1', 'same1', nid]) await idb.del(k); await H.clean(); return out;`, 60000);
  eq([r.first.ours, r.first.oursName, r.first.isNew, r.first.theirs, r.first.el, r.first.same, r.first.added, r.first.name], ['2,2,2', 'Ours.png', true, '1,1,1', true, 'same1', 1, 'Theirs.png'], 'ours kept; the master and the slide use the added one; the same picture used again');
  ok(r.first.notes.length === 1 && /Theirs\.png.*yours was kept/.test(r.first.notes[0]), 'said: ' + r.first.notes); eq(r.second, {id: true, added: 1}, 'no second copy');
  ok(/damaged/.test(r.bad), 'a damaged file is refused: ' + r.bad); eq([r.badLeft, r.fail, r.failLeft], [true, 'refused', true], 'and nothing is left behind');
});

test('presentations 1.39.2: schedule files keep their themes and YouTube entries, resolve picture conflicts everywhere, and leave a local draft alone', async () => {
  const r = await pdrun(`const out = {}, blob = (...n) => new Blob([new Uint8Array(n)], {type: 'image/png'}), bytes = async id => [...new Uint8Array(await (await idb.get(id)).arrayBuffer())].join(), cur0 = db.currentServiceId;
    await idb.put('sclash', blob(1, 2, 3)); db.media.push({id: 'sclash', name: 'Theirs.png', type: 'image'}); await idb.put('sppt', blob(4, 4)); await idb.put('saudio', blob(7, 7)); db.audio.push({id: 'saudio', name: 'Theirs.mp3', file: 'a.mp3'});
    db.themes.push({...structuredClone(db.themes[0]), id: 'sth', name: 'File theme', bg: {kind: 'image', mediaId: 'sclash'}}); db.youtube.push({id: 'syt', title: 'A video', vid: 'abcdefghijk'});
    const d = H.deck('In a schedule', 'V1'); d.slides[0].background = {kind: 'image', mediaId: 'sclash', fit: 'cover'}; const p = await pdCreate(d); await pdPublish(p.id, H.say(PD_PUB.get(p.id), 'V2'));
    const pp = {id: 'spp', title: 'PP', themeId: '', text: '', pptx: {slides: [{mediaId: 'sppt', text: '', notes: '', adv: 0}], loop: false, mode: 'off'}}; db.presentations.push(pp);
    const s = {name: 'Conflicts', items: [{id: 'i1', type: 'media', mediaId: 'sclash'}, {id: 'i2', type: 'text', title: 'T', text: 'x', themeId: 'sth', bgMediaId: 'sclash'}, {id: 'i3', type: 'youtube', ytId: 'syt'}, {id: 'i4', type: 'presentation', presId: p.id}, {id: 'i5', type: 'presentation', presId: 'spp'}, {id: 'i6', type: 'audio', audioId: 'saudio'}]};
    const sf = await buildScheduleFile(s), man = JSON.parse(new TextDecoder().decode(await inflateEntry((await unzipEntries(new Blob([sf.zip]))).find(e => e.name === 'schedule.json')))); out.file = [man.themes.map(t => t.id), man.youtube.map(y => y.id)];
    // another computer: the same numbers are other pictures; the presentation is an older version, with a draft
    await idb.put('sclash', blob(9)); await idb.put('sppt', blob(8)); await idb.put('saudio', blob(6)); db.themes = db.themes.filter(t => t.id !== 'sth'); db.youtube = db.youtube.filter(y => y.id !== 'syt'); db.presentations = db.presentations.filter(x => x.id !== 'spp');
    const v1 = await pdDb.get(p.id + ':v:1'); await pdDb.put(p.id, v1); await pdDb.del(p.id + ':v:2'); PD_PUB.set(p.id, pdClean(v1)); PD_PUB.get(p.id).id = p.id; pdEntry(p.id).rev = 1; await pdSaveDraft(p.id, H.say(v1, 'My draft')); save();
    const open = async () => { await openScheduleFile(new File([sf.zip], sf.name)); const m = H.msg(); H.shut(); return m; }; const said = await open(), it = svc().items, nid = it[0].mediaId, th = db.themes.find(t => t.id === 'sth');
    out.open = {said, ours: await bytes('sclash'), isNew: nid !== 'sclash', theirs: await bytes(nid), text: it[1].bgMediaId === nid, theme: th && th.bg.mediaId === nid, yt: db.youtube.some(y => y.id === 'syt'), deck: H.words(PD_PUB.get(p.id)), bg: PD_PUB.get(p.id).slides[0].background.mediaId === nid,
      rev: pdEntry(p.id).rev, draft: H.words((await pdDb.get(p.id + ':draft')).deck), ppt: await bytes(pres('spp').pptx.slides[0].mediaId), pptOurs: await bytes('sppt'), audio: await bytes(it[5].audioId), audioOurs: await bytes('saudio')};
    const n = [db.media.length, db.audio.length]; db.services = db.services.filter(x => x.id !== svc().id); db.currentServiceId = cur0; await open(); out.twice = [db.media.length - n[0], db.audio.length - n[1], pdEntry(p.id).rev, svc().items[0].mediaId === nid];
    db.services = db.services.filter(x => x.id !== svc().id); db.currentServiceId = cur0; const ids = [nid, it[5].audioId, pres('spp').pptx.slides[0].mediaId, 'sclash', 'sppt', 'saudio']; for (const k of ids) await idb.del(k);
    db.media = db.media.filter(x => !ids.includes(x.id)); db.audio = db.audio.filter(x => !ids.includes(x.id)); db.themes = db.themes.filter(t => t.id !== 'sth'); db.youtube = db.youtube.filter(y => y.id !== 'syt'); db.presentations = db.presentations.filter(x => x.id !== 'spp'); await H.clean(); return out;`, 60000);
  eq(r.file, [['sth'], ['syt']], 'the file has the themes and YouTube entries');
  const {said, ...o} = r.open; eq(o, {ours: '9', isNew: true, theirs: '1,2,3', text: true, theme: true, yt: true, deck: 'V2', bg: true, rev: 2, draft: 'My draft', ppt: '4,4', pptOurs: '8', audio: '7,7', audioOurs: '6'}, 'every reference moved to the added files; ours kept; the draft kept');
  ok(/Theirs\.png/.test(said) && /yours was kept/.test(said), 'said: ' + said); eq(r.twice, [0, 0, 2, true], 'opened again: nothing more is added');
});

test('presentations 1.39.2: removing a picture names drafts, earlier versions, masters, templates and the brand that need it; a removed PowerPoint keeps the pictures still needed', async () => {
  const r = await pdrun(`const out = {}, blob = n => new Blob([new Uint8Array([n])], {type: 'image/png'}); for (const k of ['uDraft', 'uOld', 'uMaster', 'uGone', 'uLogo', 'uFree', 'uP1', 'uP2', 'uP3', 'uP4']) await idb.put(k, blob(1)); for (const k of ['uDraft', 'uOld', 'uMaster', 'uGone', 'uLogo', 'uFree']) db.media.push({id: k, name: k, type: 'image'});
    const bg = (d, id) => { const c = structuredClone(d); c.slides[0].background = {kind: 'image', mediaId: id, fit: 'cover'}; return c; };
    const a = await pdCreate(bg(H.deck('Has versions', 'x'), 'uOld')); await pdPublish(a.id, H.deck('Has versions', 'y')); await pdSaveDraft(a.id, bg(PD_PUB.get(a.id), 'uDraft'));
    const t = H.deck('Our template', 'x'); t.masters[0].background = {kind: 'image', mediaId: 'uMaster', fit: 'cover'}; const b = await pdCreate(t); b.template = true; const g = await pdCreate(bg(H.deck('Removed one', 'x'), 'uGone')); await pdRemove(g.id);
    db.settings.brand = {...(db.settings.brand || {}), logoMediaId: 'uLogo'}; save();
    ui.tab = 'media'; ui.mediaF = 'all'; ui.mediaQ = ''; ui.mediaTag = ''; renderLeft(); ${W(200)} const c = window.confirm; for (const k of ['uDraft', 'uOld', 'uMaster', 'uGone', 'uLogo', 'uFree']) { let q = ''; window.confirm = x => { q = x; return false; }; document.querySelector('[data-del="' + k + '"]').click(); for (let i = 0; i < 40 && !q; i++) ${W(50)} out[k] = q; } window.confirm = c;
    // a PowerPoint whose pictures a draft, an earlier version and nothing else use
    const pp = {id: 'upp', title: 'PP', themeId: '', text: '', pptx: {slides: ['uP1', 'uP2', 'uP3', 'uP4'].map(x => ({mediaId: x, text: '', notes: '', adv: 0})), loop: false, mode: 'off'}}; db.presentations.push(pp); save();
    const e = await pdCreate(bg(H.deck('Designed copy', 'x'), 'uP1')); await pdPublish(e.id, H.deck('Designed copy', 'y')); await pdSaveDraft(e.id, bg(PD_PUB.get(e.id), 'uP2')); await pdRemove(e.id); await H.yes(() => deletePres(pp)); out.undoable = !!(await idb.get('uP3')); saveFlush(); return out;`, 60000);
  await reloadMain();
  const s = await pdrun(`const has = {}; for (const k of ['uP1', 'uP2', 'uP3', 'uP4']) has[k] = !!(await idb.get(k)); const trash = mediaTrashList().filter(k => /^uP/.test(k)).sort();   // (earlier tests’ removed presentations may hold others)

    db.settings.brand.logoMediaId = ''; for (const k of ['uDraft', 'uOld', 'uMaster', 'uGone', 'uLogo', 'uFree', 'uP1', 'uP2']) await idb.del(k); db.media = db.media.filter(m => !/^u[A-Z]/.test(m.id)); localStorage.setItem('sanctuary-media-trash', '[]'); ui.tab = 'songs'; await H.clean(); return {has, trash};`);
  ok(/“Has versions” \(its draft\)/.test(r.uDraft), 'a draft: ' + r.uDraft); ok(/“Has versions” \(an earlier version\)/.test(r.uOld), 'an earlier version: ' + r.uOld); ok(/template “Our template”/.test(r.uMaster), 'a template’s master: ' + r.uMaster);
  ok(/“Removed one” \(removed, but it can still be brought back\)/.test(r.uGone), 'a removed presentation: ' + r.uGone); ok(/brand kit/.test(r.uLogo), 'the brand: ' + r.uLogo); ok(r.uFree && !/used in/.test(r.uFree), 'nothing: ' + r.uFree);
  ok(r.undoable, 'removing the PowerPoint deletes nothing at once, so undo works'); eq(s, {has: {uP1: true, uP2: true, uP3: false, uP4: false}, trash: ['uP1', 'uP2']}, 'at the next start only the pictures nothing needs are gone');
});

test('presentations 1.39.2: Export has the designed presentations, and importing that file brings them back or changes nothing', async () => {
  const r = await pdrun(`const out = {}, p = await pdCreate(H.deck('Exported', 'Export words')), dl = window.download; let text = ''; window.download = (n, t) => { text = t; };
    try { await $('#exportBtn').onclick(); } finally { window.download = dl; } const s0 = db.songs[0].title; db.songs[0].title = 'After export'; save(); await pdPublish(p.id, H.say(PD_PUB.get(p.id), 'Later words'));
    const imp = async t => { const x = await H.yes(() => importFiles([new File([t], 'lib.json')])); const m = H.msg(); H.shut(); return m; };
    const m1 = await H.failWrites(() => true, () => imp(text)); out.fail = [/your library is as it was/.test(m1), db.songs[0].title, H.words(await pdDb.get(p.id))];
    const m2 = await imp(text); out.done = [m2, db.songs[0].title === s0, H.words(await pdDb.get(p.id)), H.words(PD_PUB.get(p.id)), '_backup' in db];
    await undoRedo(-1); ${W(200)} out.undo = [db.songs[0].title, H.words(PD_PUB.get(p.id))];
    // a file exported before 1.39.2 has only the names: what is here stays, and it says so
    const old = JSON.parse(text); delete old._backup; const m3 = await imp(JSON.stringify(old)); out.old = [/Exported.*stays as it was on this computer/.test(m3), H.words(PD_PUB.get(p.id))];
    db.songs[0].title = s0; await H.clean(); return out;`);
  eq(r, {fail: [true, 'After export', 'Later words'], done: ['', true, 'Export words', 'Export words', false], undo: ['After export', 'Later words'], old: [true, 'Later words']}, 'export and import');
});

// Last of all: it closes the app.
test('Full service: chosen in Stream Overlay, the Stream window shows what the Output shows, silently; Privacy covers it, Output off is black, a camera still wins, and it is remembered after a reload', async () => {
  const win = async v => connect(u => u.includes('view=' + v));
  const look = `const L = n => document.querySelector('body > .host > .stage > .layer.' + n), b = L('bg').lastElementChild;
    return {bg: b ? b.tagName + '.' + b.className + '|' + (b.style.background || '').slice(0, 20) : '', words: L('txt').textContent.trim(), deck: L('txt').querySelectorAll('.pdel').length, logo: !!L('logo').firstChild,
      timer: !!L('tmr').textContent, msg: L('msg').textContent.trim(), lt: L('lt3').textContent.trim(), black: L('blk').firstChild.style.opacity, shape: L('bg').parentElement.style.width};`;
  const ids = await page.run(`await importStock(); await pdLoadAll(); live.cams = {}; live.prod = null; live.privacy = false; live.privacyLock = false; live.outputOff = false; live.message = ''; live.lt = null; live.ticker = null;
    const pic = db.media.find(m => m.type === 'image'), vid = db.media.find(m => m.type === 'video'), deck = pdNewDeck(PD_DECK_ID, 'Full service deck');
    deck.slides = [{...pdNewSlide(deck.masters[0].id, new Set()), id: 'sfull001', background: {kind: 'color', color: '#204060'}, elements: [{id: 'erichf01', type: 'rich', x: 100, y: 100, w: 1500, h: 300, doc: pdDocFromText('Designed words')}]}];
    const p = await pdCreate(deck), add = it => { const x = {id: uid(), ...it}; svc().items.push(x); return x.id; };
    const song = svc().items.find(i => i.type === 'song'); const r = {song: song.id, was: song.bgMediaId || '', pic: add({type: 'media', mediaId: pic.id}), vid: add({type: 'media', mediaId: vid.id}), deck: add({type: 'presentation', presId: p.id})};
    song.bgMediaId = pic.id; save(); openWin('output', 'sanctuary-output', 'width=960,height=540');
    document.querySelector('#openStream').click(); ${W(700)} r.def = [document.querySelector('#soWords').checked, document.querySelector('#soFull').checked];
    goLive(song.id, 0); document.querySelector('#soWin').click(); ${W(2500)} return r;`);
  eq(ids.def, [true, false], 'words only is the default');
  let st = await win('stream'), out = await win('output');
  let s = await st.run(look); ok(/rgb\(0, 177, 64\)/.test(s.bg) && s.words, 'by default: words over the key colour ' + JSON.stringify(s));
  await page.run(`document.querySelector('#openStream').click(); ${W(700)} document.querySelector('#soFull').click(); ${W(1200)} return 1;`);
  eq(await page.run(`return [document.querySelector('#soFull').checked, document.querySelector('#soWin').textContent, db.settings.streamFull];`), [true, 'Open the Stream window', true], 'chosen');
  await page.run(`document.querySelector('#modal').classList.remove('open'); return 1;`);
  const same = async (what, check) => { await sleep(1800); const a = await st.run(look), b = await out.run(look); eq(a, b, what + ': the Stream window shows what the Output shows'); ok(check(a), what + ': ' + JSON.stringify(a)); };
  await same('song', a => a.words && /bgfill/.test(a.bg) && !/rgb/.test(a.bg));
  await page.run(`goLive('${ids.pic}', 0); return 1;`); await same('picture', a => /^DIV\.bgfill/.test(a.bg) && !/rgb/.test(a.bg));
  await page.run(`goLive('${ids.vid}', 0); return 1;`); await same('video', a => /^VIDEO/.test(a.bg));
  await page.run(`vidCmd('sound', {muted: false, vol: 1}); return 1;`); await sleep(400);
  eq(await st.run(`const v = document.querySelector('.layer.bg video'); return [v.muted, v.paused];`), [true, false], 'the video plays, silently');
  await page.run(`goLive('${ids.deck}', 0); return 1;`); await same('designed slide', a => a.deck === 1 && /Designed words/.test(a.words));
  await page.run(`live.message = 'Car lights'; live.lt = {l1: 'Sam Lee', l2: 'Pastor', n: 1}; live.timer.showOnOutput = true; broadcast(); return 1;`);
  await same('alert, lower third and timer', a => a.msg === 'Car lights' && /Sam Lee/.test(a.lt) && a.timer);
  await page.run(`live.message = ''; live.lt = null; live.timer.showOnOutput = false; live.logo = true; broadcast(); return 1;`); await same('logo', a => a.logo);
  await page.run(`live.logo = false; live.black = true; broadcast(); return 1;`); await same('Black', a => a.black === '1');
  await page.run(`live.black = false; live.outputOff = true; broadcast(); return 1;`); await same('Output off', a => a.black === '1' && !/rgb\(0, 177, 64\)/.test(a.bg));
  await page.run(`live.outputOff = false; privCfg().text = 'Back soon'; privacySet(true); return 1;`); await sleep(1500);
  s = await st.run(look); ok(s.words === 'Back soon' && !s.deck, 'Privacy covers the stream ' + JSON.stringify(s)); ok(/Designed words/.test((await out.run(look)).words), 'and the room carries on');
  await page.run(`privacySet(false); const d = (await camDevices())[0]; db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}];
    prodCmd({cmd: 'targets', targets: ['stream']}); prodCmd({cmd: 'cut', cam: 'c1'}); return 1;`); await sleep(3000);
  s = await st.run(look); ok(/campic/.test(s.bg) && !s.deck && /Designed words/.test(s.words), 'a camera on the Stream window: the camera with the words, as before ' + JSON.stringify(s));
  await page.run(`live.cams = {}; live.prod = null; db.settings.prod = undefined; db.cameras = []; save(); broadcast(); return 1;`); await same('camera taken off', a => a.deck === 1);
  st.close(); await page.run(`['sanctuary-stream', 'sanctuary-output'].forEach(n => winByName[n] && winByName[n].close()); save(); ${W(1500)} return 1;`); out.close();
  await reloadMain();
  await page.run(`goLive('${ids.pic}', 0); openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); return 1;`); await sleep(3000); st = await win('stream');
  s = await st.run(look); ok(/bgfill/.test(s.bg) && !/rgb/.test(s.bg), 'after a reload the stream still has the whole picture ' + JSON.stringify(s));
  eq(st.errors, [], 'no errors in the Stream window'); st.close();
  await page.run(`winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); db.settings.streamFull = false; const sv = svc(); sv.items = sv.items.filter(i => !${JSON.stringify([ids.pic, ids.vid, ids.deck])}.includes(i.id));
    const so = sv.items.find(i => i.id === '${ids.song}'); if (so) so.bgMediaId = '${ids.was}' || undefined; goLive(so.id, 0); save(); broadcast(); return 1;`);
});

/* ---------- 1.41: the livestream's own graphics and safety, the full-service OBS page, OBS ---------- */
const SG_LOOK = `const L = n => document.querySelector('.stage > .layer.' + n), b = L('bg').lastElementChild, sg = L('sg');
  return {bg: b ? b.tagName + '|' + (b.style.background || b.className || '').slice(0, 40) : '', words: L('txt').textContent.trim(), lt: L('lt3').textContent.trim(), msg: L('msg').textContent.trim(), black: L('blk').firstChild.style.opacity,
    ref: sg?.querySelector('.sgref')?.textContent.trim() || '', brand: sg?.querySelector('.sgbrand')?.textContent.trim() || '', brandPic: sg?.querySelector('.sgbrand img, .sgbrand video')?.tagName || ''};`;
test('livestream graphics 1.41: own lower third, reference and branding on the stream only; stream black and screens leave the room alone; privacy is above them all', async () => {
  const id = await page.run(`live.cams = {}; live.prod = null; live.privacy = false; live.privacyLock = false; live.outputOff = false; live.message = ''; live.lt = null; live.sg = null; db.settings.sg = sgClean(null); db.settings.streamFull = false;
    openWin('output', 'sanctuary-output', 'width=960,height=540'); openWin('stream', 'sanctuary-stream', 'width=960,height=540');
    const x = {id: uid(), type: 'text', title: 'Reading', text: 'For God so loved'}; svc().items.push(x); save(); goLive(x.id, 0); live.slides[0].ref = 'John 3:16 (KJV)'; broadcast(); ${W(2500)} return x.id;`);
  const st = await connect(u => u.includes('view=stream')), out = await connect(u => u.includes('view=output')), both = async (ms = 900) => { await sleep(ms); return [await st.run(SG_LOOK), await out.run(SG_LOOK)]; };
  await page.run(`sltShow('Sam Lee', 'Lead Pastor', 0); streamRef(true); db.settings.sg.brand.text = 'Grace Church'; streamBrand(true); return 1;`);
  let [s, o] = await both(); ok(/Sam Lee/.test(s.lt) && /John 3:16/.test(s.ref) && /KJV/.test(s.ref) && /Grace Church/.test(s.brand), 'on the stream ' + JSON.stringify(s)); eq([o.lt, o.ref, o.brand], ['', '', ''], 'nothing of it in the room'); eq(await page.run(`return [...document.querySelectorAll('#livePrev .sgref, #livePrev .sgbrand, #right .stage .sgref, #right .stage .sgbrand')].length;`), 0, 'nor in the console’s Live preview');
  await page.run(`live.lt = {l1: 'Room Name', l2: '', n: Date.now()}; broadcast(); return 1;`); [s, o] = await both(); ok(/Sam Lee/.test(s.lt) && /Room Name/.test(o.lt), 'two different lower thirds ' + JSON.stringify([s.lt, o.lt]));
  await page.run(`sltHide(); db.settings.sg.roomLt = false; broadcast(); return 1;`); [s, o] = await both(1200); ok(!s.lt && /Room Name/.test(o.lt), 'the room’s lower third kept off the stream');
  await page.run(`document.querySelector('#stBlack').click(); return 1;`); [s, o] = await both(); ok(s.black === '1' && !s.words && !s.ref && !s.brand, 'stream black ' + JSON.stringify(s)); ok(o.black !== '1' && /loved/.test(o.words), 'the room carries on');
  eq(await page.run(`return [document.querySelector('#stBlack').getAttribute('aria-pressed'), sgMuted()];`), ['true', true], 'button and sound');
  await page.run(`streamBlack(false); streamScreen('standby'); return 1;`); [s, o] = await both(); ok(/be right back/.test(s.words) && !s.brand && s.black !== '1', 'standby ' + JSON.stringify(s)); ok(/loved/.test(o.words), 'the room carries on');
  await page.run(`goLive('${id}', 0); return 1;`); [s] = await both(); ok(/be right back/.test(s.words), 'the screen stays when the operator goes on');
  await page.run(`privCfg().text = 'Private moment'; privacySet(true); return 1;`); [s] = await both(); eq([s.words, s.brand, s.lt, s.ref], ['Private moment', '', '', ''], 'privacy above a screen');
  await page.run(`streamBlack(true); return 1;`); [s] = await both(); eq(s.words, 'Private moment', 'privacy above black');
  await page.run(`privacySet(false); streamBlack(false); streamScreen('pre'); db.settings.sg.screens.pre.cd = 'mins'; broadcast(); return 1;`); [s] = await both(1500); ok(/\d:\d\d/.test(s.words), 'a countdown on the screen ' + s.words);
    await page.run(`streamScreen(''); clearAll(); streamBrand(false); streamRef(false); db.settings.sg = sgClean(null); live.lt = null; svc().items = svc().items.filter(i => i.id !== '${id}'); save(); broadcast(); return 1;`);
  eq(st.errors, [], 'no errors in the Stream window'); eq(out.errors, [], 'no errors in the Output'); st.close(); await page.run(`['sanctuary-stream', 'sanctuary-output'].forEach(n => winByName[n] && winByName[n].close()); ${W(800)} return 1;`); out.close();
});

test('livestream graphics 1.41: every tab of the window works, presets bring everything back, slide actions and timed lower thirds run, and a crash keeps the stream covered', async () => {
  const errs = page.errors.length;
  const r = await page.run(`const res = {}; for (const [k] of SG_TABS) { openStreamStudio(k); ${W(150)} res[k] = !!document.querySelector('#sgF').children.length && !!document.querySelector('#sgPv .stage'); }
    openStreamStudio('speakers'); document.querySelector('#spAdd').click(); let f = document.querySelector('[data-sp] [data-f=name]'); f.value = 'Ana Cruz'; f.dispatchEvent(new Event('change')); f = document.querySelector('[data-sp] [data-f=title]'); f.value = 'Worship'; f.dispatchEvent(new Event('change'));
    openStreamStudio('screens'); const t = document.querySelector('#cT'); t.value = 'One moment'; t.dispatchEvent(new Event('change')); openStreamStudio('show'); const w = document.querySelector('#wA'); w.click();
    openStreamStudio('presets'); document.querySelector('#prN').value = 'Sunday'; document.querySelector('#prS').click();
    db.settings.sg = sgClean(null); db.settings.streamFull = true; save(); openStreamStudio('presets'); document.querySelector('[data-use]').click(); ${W(100)}
    res.sp = db.sgSpeakers.map(x => [x.name, x.title]); res.pre = [db.settings.sg.screens.standby.text, db.settings.sg.alerts, db.settings.streamFull]; document.querySelector('#modal').classList.remove('open'); ${W(100)} res.stage = sgStage === null;
    res.box = [...document.querySelectorAll('#stSpk option')].map(o => o.textContent);
    const x = {id: uid(), type: 'text', title: 'T', text: 'a\\n\\nb', actions: {0: [{a: 'slt', l1: 'From a slide', l2: '', secs: 0}, {a: 'sscr', scr: 'standby'}]}}; svc().items.push(x); svc().ltCues = [{id: uid(), on: 'item', itemId: x.id, after: 1, time: '', to: 'stream', l1: 'Timed one', l2: '', secs: 30}];
    goLive(x.id, 0); ${W(300)} res.act = [live.sg.lt.l1, live.sg.screen]; ${W(2300)} res.timed = live.sg.lt.l1; streamBlack(true); rememberLive(); res.id = x.id; save(); return res;`);
  for (const k of ['lt', 'speakers', 'ref', 'brand', 'screens', 'timed', 'show', 'presets']) ok(r[k], 'tab ' + k);
  eq(r.sp, [['Ana Cruz', 'Worship']], 'the speaker'); eq(r.pre, ['One moment', false, false], 'the preset brought it back'); ok(r.stage, 'the preview is taken down with the window'); ok(r.box.some(x => /Ana Cruz/.test(x)), 'in the Livestream box');
  const cp = await page.run(`const s = svc(), n = db.services.length, c = copyPlan(s), f = await buildScheduleFile(s); const conf = window.confirm; window.confirm = () => false; await openScheduleFile(new Blob([f.zip])); window.confirm = conf; const o = svc(), out = {copy: c.ltCues.map(q => [q.l1, c.items.some(i => i.id === q.itemId), s.items.some(i => i.id === q.itemId)]), file: (o.ltCues || []).map(q => [q.l1, o.items.some(i => i.id === q.itemId)]), other: o.id !== s.id};
    db.services = db.services.filter(x => x.id !== o.id); db.currentServiceId = s.id; save(); renderAll(); document.querySelector('#modal').classList.remove('open'); return out;`);
  eq(cp, {copy: [['Timed one', true, false]], file: [['Timed one', true]], other: true}, 'timed lower thirds go along with a copied schedule and a schedule file');
  eq(r.act, ['From a slide', 'standby'], 'slide actions'); eq(r.timed, 'Timed one', 'timed lower third'); eq(page.errors.slice(errs), [], 'no errors');
  await page.run(`${W(600)} Storage.prototype.setItem = () => {}; return 1;`);   // as in a crash: nothing says it was closed
  await reloadMain(); await sleep(800); eq(await page.run(`return [!!sgNow().black, sgNow().screen, livePayload().sg.black];`), [true, 'standby', true], 'after a restart that wasn’t a normal close the stream is still covered');
  eq(await page.run(`return [DB_DAMAGED, svc().items.some(i => i.id === '${r.id}'), svc().ltCues.length, db.sgSpeakers.length, db.sgPresets.length, Object.keys(localStorage).filter(k => /damaged/.test(k)).length];`), ['', true, 1, 1, 1, 0], 'and the library was read as it was');
  await page.run(`const x = document.querySelector('#modal.open [data-x]'); if (x) x.click(); live.sg = null; delete svc().ltCues; svc().items = svc().items.filter(i => i.id !== '${r.id}'); db.sgPresets = []; db.sgSpeakers = []; db.settings.sg = sgClean(null); clearAll(); save(); rememberLive(); broadcast(); return 1;`);
});

test('OBS Browser Source 1.46.1: a page that lost its connection comes back by itself, with the picture as it is then; a frozen one is noticed and never holds anything up', async () => {
  const key = await page.run(`live.privacy = false; live.outputOff = false; db.settings.sg = sgClean(null); showMessage('Before the break', 0); return (await host.remoteInfo()).obsKey;`), OBS = `process.mainModule.require('./desktop/obs-server')`;
  await inMain(`(() => { const { BrowserWindow } = process.mainModule.require('electron'); globalThis.__obs = new BrowserWindow({ width: 640, height: 360, show: true, webPreferences: { sandbox: true, backgroundThrottling: false } }); globalThis.__obs.loadURL('http://127.0.0.1:${WEB}/obs?key=${key}'); return 1; })()`);
  const ob = await connect(u => u.includes('/obs?key=')), words = () => ob.run(`return document.body ? document.body.innerText : '';`), until = async (f, ms = 15000) => { const end = Date.now() + ms; let v; while (!(v = await f()) && Date.now() < end) await sleep(200); return v; }, st = () => inMain(`${OBS}.status()`);
  try { ok(await until(async () => (await words()).includes('Before the break')), 'the alert is on: ' + JSON.stringify([await words(), await st()])); ok(await until(async () => (await st()).clients.some(c => c.health === 'ok')), 'the page answers: ' + JSON.stringify(await st()));
    // the server refuses for a while (SanctuaryCue restarting, too many overlays): EventSource alone would give up for good
    await inMain(`(() => { const o = ${OBS}; globalThis.__add = o.addClient; o.addClient = () => false; o.endAll(false); return 1; })()`); await sleep(2500); await page.run(`showMessage('While it was away', 0); return 1;`); eq(await inMain(`${OBS}.count()`), 0, 'no connection'); ok((await words()).includes('Before the break'), 'the picture stays meanwhile');
    await inMain(`(() => { ${OBS}.addClient = globalThis.__add; return 1; })()`); ok(await until(async () => (await words()).includes('While it was away')), 'back, with the picture as it is now: ' + await words());
    // OBS freezes: the page's thread is held for 4 s while slides and alerts go on
    const busy = ob.run(`const t = Date.now(); while (Date.now() - t < 4000) {} return 1;`, 20000); let most = 0, slowest = 0; for (let i = 0; i < 40; i++) { const t = Date.now(); await page.run(`showMessage('Quick ${i}', 0); return 1;`); slowest = Math.max(slowest, Date.now() - t); most = Math.max(most, ...(await st()).clients.map(c => c.bytes)); await sleep(50); }
    await busy; ok(most < 4e6 && slowest < 1000, `bounded: ${most} bytes waited, the console took ${slowest} ms at most`); await page.run(`showMessage('After the freeze', 0); return 1;`); ok(await until(async () => (await words()).includes('After the freeze')), 'it goes on');
    const d = await page.run(`const i = await host.remoteInfo(); return [i.obsStatus.count, JSON.stringify(i.obsStatus).includes(i.obsKey)];`); eq(d, [1, false], 'what the console is told, without the key'); const dg = await page.run(`const S = await diagSnapshot(); return S.find(s => s.title === 'Remote and security').rows?.find(r => r[0] === 'OBS Browser Source')?.[1] || JSON.stringify(S.find(s => s.title === 'Remote and security'));`); ok(/1 connected/.test(dg), 'Diagnostics says so: ' + dg); eq(ob.errors.filter(e => !/EventSource|Failed to load|503/.test(e)), [], 'no errors on the page');
  } finally { ob.close(); await inMain(`(() => { if (globalThis.__add) ${OBS}.addClient = globalThis.__add; globalThis.__obs.destroy(); return 1; })()`); await page.run(`showMessage('', 0); return 1;`); }
});
test('full-service OBS page 1.41: pictures and videos reach the OBS Browser Source, only while they are live, never under privacy or with another key', async () => {
  const ids = await page.run(`await importStock(); live.cams = {}; live.privacy = false; live.outputOff = false; db.settings.sg = sgClean(null); const add = it => { const x = {id: uid(), ...it}; svc().items.push(x); return x.id; }, p = db.media.find(m => m.type === 'image'), v = db.media.find(m => m.type === 'video');
    const i = await host.remoteInfo(); return {p: p.id, v: v.id, pi: add({type: 'media', mediaId: p.id}), vi: add({type: 'media', mediaId: v.id}), key: i.obsKey, on: i.obs, api: i.apiKey};`);
  ok(ids.on, 'the OBS page is on'); const at = (id, key = ids.key, h = {}) => fetch(`http://127.0.0.1:${WEB}/obs/media/${id}?key=${key}`, { headers: h });
  await inMain(`(() => { const { BrowserWindow } = process.mainModule.require('electron'); globalThis.__obs = new BrowserWindow({ width: 960, height: 540, show: true, webPreferences: { sandbox: true } }); globalThis.__obs.loadURL('http://127.0.0.1:${WEB}/obs?key=${ids.key}'); return 1; })()`);
  const ob = await connect(u => u.includes('/obs?key=')); try {
    await page.run(`goLive('${ids.pi}', 0); return 1;`); await sleep(1500); let s = await ob.run(SG_LOOK); ok(/transparent/.test(s.bg) || !s.bg, 'words only: see-through ' + s.bg);
    eq((await at(ids.p)).status, 404, 'no media for the words-only page');
    await page.run(`db.settings.sg.obsFull = true; broadcast(); return 1;`); await sleep(2000); s = await ob.run(`const b = document.querySelector('.layer.bg').lastElementChild; return b ? b.outerHTML.slice(0, 300) : '';`); ok(s.includes('/obs/media/' + ids.p), 'the picture ' + s);
    const g = await at(ids.p); eq([g.status, /^image\//.test(g.headers.get('content-type'))], [200, true], 'served'); eq((await at(ids.p, ids.api)).status, 401, 'another key'); eq((await at(ids.v)).status, 404, 'a video that isn’t live');
    await page.run(`goLive('${ids.vi}', 0); return 1;`); await sleep(3500); const v1 = await ob.run(`const v = document.querySelector('.layer.bg video'); return v && [v.src.includes('/obs/media/'), v.muted, v.paused, v.currentTime > 0.3, v.error && v.error.code];`); eq(v1, [true, true, false, true, null], 'the video plays, silently');
    await page.run(`document.querySelector('#vbPlay').click(); return 1;`); await sleep(900); eq(await ob.run(`return document.querySelector('.layer.bg video').paused;`), true, 'pause reaches OBS'); await page.run(`document.querySelector('#vbPlay').click(); return 1;`);
    const rg = await at(ids.v, ids.key, { Range: 'bytes=0-99' }); eq([rg.status, (await rg.arrayBuffer()).byteLength], [206, 100], 'a part of the video');
    await page.run(`privCfg().text = 'Private moment'; privacySet(true); return 1;`); await sleep(1500); s = await ob.run(SG_LOOK); eq(s.words, 'Private moment', 'privacy on the OBS page'); eq((await at(ids.v)).status, 404, 'no media under privacy'); eq((await at(ids.p)).status, 404, 'none at all');
    const sent = await ob.run(`return JSON.stringify([...document.querySelectorAll('video, img')].map(x => x.src));`); ok(!sent.includes(ids.v), 'the video is gone from the page ' + sent);
    await page.run(`privacySet(false); streamScreen('technical'); return 1;`); await sleep(1200); s = await ob.run(SG_LOOK); ok(/technical difficulties/.test(s.words), 'a livestream screen on the OBS page'); eq(ob.errors, [], 'no errors on the page');
  } finally { ob.close(); await inMain(`(() => { globalThis.__obs.destroy(); return 1; })()`);
    await page.run(`streamScreen(''); privacySet(false); clearAll(); db.settings.sg = sgClean(null); svc().items = svc().items.filter(i => !['${ids.pi}', '${ids.vi}'].includes(i.id)); save(); broadcast(); return 1;`); }
});

test('OBS 1.41: scenes by kind of item, Preview and Take, status, and a lost or hung OBS is found again with the scene that was wanted', async () => {
  const P = OBS_PORT; let obs = await startMockObs(P); const conn = n => `for (let i = 0; i < ${n} && !OBSC.ok; i++) await new Promise(r => setTimeout(r, 100));`;
  try {
    const r = await page.run(`localStorage.setItem('sanctuary-obs-pw', 'test-password'); live.sg = null; const c = panelCfg(); c.hidden = c.hidden.filter(x => x !== 'strm'); applyPanels();
      db.settings.obs = obsClean({on: true, url: 'ws://127.0.0.1:${P}', rules: {other: 'Main', clear: 'Pre-service', type: {text: 'Video'}}}); save(); obsConnect(); ${conn(40)}
      const song = svc().items.find(i => i.type === 'song'), x = {id: uid(), type: 'text', title: 'T', text: 'hello'}; svc().items.push(x); goLive(song.id, 0); ${W(300)} goLive(x.id, 0); ${W(300)} clearAll(); ${W(300)}
      const strip = [...document.querySelectorAll('#stObs [data-osc]')].map(b => b.textContent + (b.classList.contains('pgm') ? '*' : '')); document.querySelector('#soSt').click(); ${W(500)}
      [...document.querySelectorAll('#stObs [data-osc]')].find(b => b.textContent === 'Main').click(); ${W(400)} const pv = [OBSC.last, OBSC.preview]; document.querySelector('#soTk').click(); ${W(500)} const tk = [OBSC.last, OBSC.preview];
      db.settings.obs.auto = 'preview'; goLive(x.id, 0); ${W(400)} const au = [OBSC.last, OBSC.preview]; db.settings.obs.auto = ''; obsStudio(false); ${W(400)} return {strip, pv, tk, au, song: song.id, x: x.id};`);
    eq(obs.switched.slice(0, 3), ['Main', 'Video', 'Pre-service'], 'by kind'); eq(r.strip, ['Pre-service*', 'Main', 'Video'], 'the scenes in the box, the one on Program marked'); eq(r.pv, ['Pre-service', 'Main'], 'waits on Preview'); eq(r.tk, ['Main', 'Pre-service'], 'Take'); eq(r.au, ['Main', 'Video'], 'an automatic rule goes to Preview when asked to');
    obs.choose('Video'); obs.stream(true); await sleep(5600); const h = await page.run(`return [OBSC.last, streamHealth().obs];`); eq(h[0], 'Video', 'a scene chosen in OBS is seen'); ok(h[1].lvl === 'ok' && /streaming/.test(h[1].t), 'streaming ' + JSON.stringify(h[1]));
    obs.close(); await sleep(1200); const lost = await page.run(`goLive('${r.song}', 0); ${W(200)} return [OBSC.ok, streamHealth().obs.lvl, document.querySelector('#stHealth').textContent];`); eq(lost.slice(0, 2), [false, 'bad'], 'lost'); ok(/OBS:/.test(lost[2]), lost[2]);
    obs = await startMockObs(P, 'test-password'); await page.run(`${conn(200)} ${W(600)} return OBSC.ok;`, 30000).then(v => ok(v, 'connected again by itself')); eq(obs.switched, ['Main'], 'the scene that was wanted meanwhile');
    obs.mute(true); const hung = await page.run(`for (let i = 0; i < 250 && OBSC.ok; i++) await new Promise(r => setTimeout(r, 100)); return OBSC.ok;`, 40000); eq(hung, false, 'an OBS that stops answering counts as lost'); obs.mute(false);
    await page.run(`${conn(250)} return OBSC.ok;`, 40000).then(v => ok(v, 'and is found again'));
    await page.run(`svc().items = svc().items.filter(i => i.id !== '${r.x}'); clearAll(); return 1;`);
  } finally { obs.close(); await page.run(`db.settings.obs = obsClean({on: false}); localStorage.removeItem('sanctuary-obs-pw'); save(); obsConnect(); return 1;`); }
});

/* ---------- 1.46.3: a livestream that keeps going ---------- */
const TWO_CAMS = `const d = (await camDevices())[0]; db.cameras = [{id: 'c1', name: 'Wide', deviceId: d.deviceId, devLabel: d.label, w: 1280, h: 720, fps: 30, presets: []}, {id: 'c2', name: 'Pulpit', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}];
    live.prod = null; db.settings.prod = undefined; live.cams = {}; live.sg = null; live.privacy = false; db.settings.streamFull = false; prodCmd({cmd: 'targets', targets: ['stream']});`;
const TWO_CAMS_OFF = `for (const w of ['sanctuary-stream', 'sanctuary-output', 'sanctuary-prod']) winByName[w] && winByName[w].close(); ltHide(); sltHide(); live.prod = null; db.settings.prod = undefined; live.cams = {}; live.sg = null; db.cameras = []; db.scenes = []; clearAll(); save(); broadcast(); return 1;`;
const STOP_CAM = id => `window.realGUM ||= navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('gone', 'NotFoundError'); };   // unplugged: it can't be opened again
      camFeeds.get(camKey(camDev(camById('${id}')))).stream.getVideoTracks().forEach(t => t.stop());`;
const CAMS_BACK = `if (window.realGUM) navigator.mediaDevices.getUserMedia = window.realGUM; camWake();`;
// the livestream's picture: its background colour (the newest), whether a camera is in it, and its words
const STREAM_PIC = `const top = 'body > .host > .stage', bg = [...document.querySelectorAll(top + ' > .layer.bg > *')].at(-1), v = bg && bg.querySelector('video'), t = document.querySelector(top + ' > .layer.txt .slidetext');
    return {color: bg ? getComputedStyle(bg).backgroundColor : '', cam: v ? v.videoWidth : 0, words: t ? t.innerText.split('\\n')[0] : ''};`;

test('1.46.3: a Program camera that stops never leaves the livestream on the key colour; “Ready?” says so before', async () => {
  await page.run(`${TWO_CAMS} goLive(svc().items.find(i => i.type === 'song').id, 0); openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); prodCmd({cmd: 'cut', cam: 'c1'}); save(); ${W(3000)} return 1;`);
  const stream = await connect(u => u.includes('view=stream')), GREEN = 'rgb(0, 177, 64)';
  try {
    eq((await stream.run(STREAM_PIC)).cam, 1280, 'camera 1 is on the livestream');
    const ready = () => page.run(`return (await streamReady()).filter(x => /backup camera|standby picture/i.test(x.text)).map(x => [x.lvl, x.text.split('.')[0]]);`);
    eq(await ready(), [['warn', 'No backup camera is chosen']], '“Ready?” warns that nothing would take over');
    eq(await page.run(`prodCmd({cmd: 'settings', fallback: {mode: 'backup', backup: 'c2'}}); const a = prodNoBackup(); prodCmd({cmd: 'settings', fallback: {mode: 'backup', backup: 'c1'}}); const b = prodNoBackup(); prodCmd({cmd: 'settings', fallback: {mode: 'hold'}}); return [a, /is the one on Program/.test(b), prodNoBackup()];`), ['', true, ''], 'a backup chosen; the backup itself on Program; hold');
    // each choice that ends without a camera: the words, over the standby screen's background
    for (const [mode, toast] of [['backup', 'no backup camera is chosen'], ['words', 'showing the slides'], ['picture', 'showing the slides']]) {
      await page.run(`prodCmd({cmd: 'settings', fallback: {mode: '${mode}', backup: '', media: ''}}); prodCmd({cmd: 'cut', cam: 'c1'}); ${W(2500)} ${STOP_CAM('c1')} ${W(5000)} return 1;`);
      const p = await stream.run(STREAM_PIC), t = await page.run(`const r = [live.prod.program, live.prod.lost, document.querySelector('#toast').textContent]; ${CAMS_BACK} ${W(3500)} return r;`);
      eq(t.slice(0, 2), [null, true], mode + ': no camera'); ok(t[2].includes(toast), mode + ': the message: ' + t[2]);
      ok(p.color !== GREEN && p.color === 'rgb(16, 19, 26)' && p.cam === 0, mode + ': not the key colour: ' + JSON.stringify(p)); ok(/Amazing grace/.test(p.words), mode + ': the words stay: ' + p.words);
    }
    // it stays so while the black is switched on and off; Full service shows the room's picture; the operator's own choice of no camera is the key colour as before
    await page.run(`prodCmd({cmd: 'black'}); prodCmd({cmd: 'black'}); ${W(1200)} return 1;`); ok((await stream.run(STREAM_PIC)).color !== GREEN, 'after black');
    await page.run(`prodCmd({cmd: 'cut', cam: 'c2'}); ${W(2500)} return 1;`); eq((await stream.run(STREAM_PIC)).cam, 640, 'another camera is taken as usual');
    await page.run(`setScreenCam('stream', null); ${W(1200)} return 1;`); eq((await stream.run(STREAM_PIC)).color, GREEN, 'no camera on purpose: words over the key colour, as before');
  } finally { stream.close(); await page.run(`${CAMS_BACK} ${TWO_CAMS_OFF}`); }
});

test('1.46.3: after a crash the cameras, the Stream window and the Production window come back, also with no slide on', async () => {
  const crash = async () => { await page.run(`${W(600)} Storage.prototype.setItem = () => {}; for (const w of ['sanctuary-stream', 'sanctuary-prod']) winByName[w] && winByName[w].close(); ${W(500)} return 1;`); await reloadMain(); };
  const back = `const m = document.querySelector('#modal.open'); const text = m ? m.innerText : ''; const b = m && [...m.querySelectorAll('button')].find(x => /Go back now/.test(x.textContent)); if (b) b.click(); ${W(4000)}
      return {text, item: !!live.itemId, cam: live.cams.stream && live.cams.stream.camId, pg: live.prod && live.prod.program, pv: live.prod && live.prod.preview, fr: live.prod && live.prod.frames.c1, open: [winOpen('sanctuary-stream'), winOpen('sanctuary-prod')]};`;
  const want = { cam: 'c1', pg: 'c1', pv: 'c2', fr: { z: 2, x: 0, y: 0 } };
  try {
    await page.run(`${TWO_CAMS} openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); openProduction(); goLive(svc().items.find(i => i.type === 'song').id, 1); prodCmd({cmd: 'cut', cam: 'c1'}); prodCmd({cmd: 'preset', cam: 'c1', preset: 'full', on: 'pg'}); live.prod.frames.c1 = {z: 2, x: 0, y: 0}; prodApply(null); prodCmd({cmd: 'preview', cam: 'c2'}); save(); ${W(2500)} return 1;`);
    await crash(); let r = await page.run(back, 30000);
    ok(/Wide on .*Stream/.test(r.text) && /Stream window open/.test(r.text), 'the message says what was on: ' + r.text); delete r.text;
    eq(r, { item: true, ...want, open: [true, true] }, 'slide, cameras and windows');
    const stream = await connect(u => u.includes('view=stream')); eq((await stream.run(`${W(1500)} ${STREAM_PIC}`)).cam, 1280, 'and the camera’s picture is on the livestream'); stream.close();
    // a livestream with a camera and no slide on
    await page.run(`clearAll(); live.itemId = null; live.slides = []; live.index = 0; broadcast(); ${W(600)} return 1;`);
    await crash(); r = await page.run(back, 30000); delete r.text; eq(r, { item: false, ...want, open: [true, true] }, 'with no slide on');
    // a normal close: nothing is offered
    await page.run(`for (const w of ['sanctuary-stream', 'sanctuary-prod']) winByName[w] && winByName[w].close(); ${W(500)} return 1;`); await reloadMain(); await sleep(1500);
    eq(await page.run(`return [!!document.querySelector('#modal.open'), live.prod || null];`), [false, null], 'after a normal close nothing is offered');
  } finally { await page.run(TWO_CAMS_OFF); }
});

test('1.46.3: a scene’s lower third goes where the Program goes: the livestream alone, or every screen', async () => {
  await page.run(`${TWO_CAMS} db.scenes = [{id: 's1', name: 'Sermon', src: 'c1', tr: 'cut', lt: {l1: 'Pastor Sam', l2: 'Lead'}, ltSecs: 0}, {id: 's2', name: 'Both', src: 'c2', tr: 'cut', lt: {l1: 'Ana Cruz', l2: ''}, ltSecs: 0, targets: ['main', 'stream']}, {id: 's3', name: 'Off', src: 'c1', tr: 'cut', lt: 'hide', targets: ['stream']}];
    save(); openWin('output', 'sanctuary-output', 'width=960,height=540'); openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} sltShow('Old name', '', 0); return 1;`);
  const out = await output(), stream = await connect(u => u.includes('view=stream'));
  const lt = async s => { const g = `${W(4000)} return [...document.querySelectorAll('body > .host > .stage > .layer.lt3 .ltbox')].map(b => b.innerText.split('\\n')[0]).join();`;   // (a window behind another draws slowly)
    await page.run(`sceneRecall('${s}', true); return 1;`); return Promise.all([out.run(g), stream.run(g)]); };
  try {
    eq(await lt('Sermon'), ['', 'Pastor Sam'], 'Program on the livestream only: not in the room, and the older name on the stream is replaced');
    eq(await lt('Both'), ['Ana Cruz', 'Ana Cruz'], 'Program on both: on both');
    eq(await lt('Off'), ['', ''], 'a scene that hides it hides it everywhere');
  } finally { out.close(); stream.close(); await page.run(TWO_CAMS_OFF); }
});

test('1.46.3: a cut never shows black while a slow camera starts, and the Preview camera is already running', async () => {
  await page.run(`${TWO_CAMS} openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); prodCmd({cmd: 'cut', cam: 'c1'}); save(); ${W(3000)} return 1;`);
  const stream = await connect(u => u.includes('view=stream'));
  try {
    // cameras take 2.5 s to start in the Stream window; every picture drawn is watched: is the one on top without a frame?
    await stream.run(`const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async c => { await new Promise(r => setTimeout(r, 2500)); return g(c); };
      window.T = {blank: 0, at: 0, t0: 0}; (function look(){ const p = document.querySelectorAll('body > .host > .stage > .layer.bg .campic'), v = p.length && p[p.length - 1].querySelector('video'); if (!v || v.readyState < 2) T.blank++; else if (v.videoWidth === T.want && !T.at) T.at = performance.now() - T.t0; requestAnimationFrame(look); })(); return 1;`);
    const begin = w => stream.run(`Object.assign(T, {blank: 0, at: 0, t0: performance.now(), want: ${w}}); return 1;`), seen = () => stream.run(`return T;`);
    await begin(640); await page.run(`prodCmd({cmd: 'cut', cam: 'c2'}); ${W(4500)} return 1;`); let t = await seen();
    eq(t.blank, 0, 'straight to a camera that isn’t running: the camera before stays until the new one has a picture'); ok(t.at > 2000, 'then it changes: ' + Math.round(t.at) + ' ms');
    // a slide that comes in the same change as a slow camera doesn't wait for it
    await page.run(`db.cameras.push({...db.cameras[0], id: 'c4', name: 'Slow', w: 480, h: 270}); live.cams.stream = {camId: 'c4', frame: null, tr: {mode: 'cut', ms: 0}}; live.prod.program = 'c4'; goLive(svc().items.find(i => i.type === 'song').id, 0); ${W(1900)} return 1;`);
    const w = await stream.run(`const c = document.querySelectorAll('body > .host > .stage > .layer.bg .campic'), t = document.querySelector('body > .host > .stage > .layer.txt .slidetext'); return [c[c.length - 1].querySelector('video').videoWidth, !!t && /Amazing grace/.test(t.innerText)];`);
    eq(w, [640, true], 'the words are there while the camera is still starting, over the camera before'); await sleep(2500);
    // (a third size: a camera not open yet) put on Preview first: it starts there, unseen, and the cut is immediate
    await page.run(`db.cameras.push({...db.cameras[0], id: 'c3', name: 'Side', w: 320, h: 180}); prodCmd({cmd: 'preview', cam: 'c3'}); ${W(4500)} return 1;`);
    eq(await stream.run(`return [document.querySelectorAll('.camwarm').length, document.querySelector('.camwarm video').videoWidth];`), [1, 320], 'the Preview camera runs unseen in the Stream window');
    await begin(320); await page.run(`prodCmd({cmd: 'cut'}); ${W(1500)} return 1;`); t = await seen();
    ok(t.blank === 0 && t.at > 0 && t.at < 700, 'and is there at once: ' + JSON.stringify(t));
    // none of them pile up: nothing on Preview, nothing kept running
    await page.run(`live.prod.preview = null; broadcast(); ${W(4000)} return 1;`); eq(await stream.run(`return [document.querySelectorAll('.camwarm').length, camWarmed.size];`), [0, 0], 'let go of');
    // a camera that can't be opened doesn't hold the cut up
    await stream.run(`navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('in use', 'NotReadableError'); }; return 1;`);
    eq(await stream.run(`const p = camPicture({name: 'x', deviceId: 'none', devLabel: 'none', w: 111, h: 111, fps: 30}); const t = performance.now(); await p.ready(); const ms = performance.now() - t; p.letGo(); return ms < 1500;`), true, 'a missing camera answers at once');
  } finally { stream.close(); await page.run(TWO_CAMS_OFF); }
});

test('1.46.3: OBS that stops streaming is said in a bar that stays, also with the Livestream box hidden', async () => {
  const P = OBS_PORT + 7; let obs = await startMockObs(P);
  const bar = () => page.run(`${W(500)} const b = document.querySelector('#obsAlarm'); return [b ? b.querySelector('b').textContent : '', streamHealth().obs.lvl];`);
  try {
    await page.run(`localStorage.setItem('sanctuary-obs-pw', 'test-password'); const c = panelCfg(); window.stHid = [...c.hidden]; if (!c.hidden.includes('strm')) c.hidden.push('strm'); applyPanels();
      db.settings.obs = obsClean({on: true, url: 'ws://127.0.0.1:${P}'}); save(); obsConnect(); for (let i = 0; i < 40 && !OBSC.ok; i++) ${W(100)} ${W(600)} return 1;`);
    eq(await bar(), ['', 'warn'], 'connected and not streaming yet: no warning');
    obs.stream(true); eq(await bar(), ['', 'ok'], 'streaming');
    obs.stream(false); const a = await bar(); eq(a, ['⚠ OBS stopped streaming', 'bad'], 'stopped: the bar');
    await sleep(6000); eq(await bar(), a, 'it stays, longer than a message would');
    eq(await page.run(`const r = document.querySelector('#obsAlarm').getBoundingClientRect(); return r.width > 200 && r.top >= 0 && r.bottom < 200 && document.elementFromPoint(r.left + 20, r.top + r.height / 2).closest('#obsAlarm') !== null;`), true, 'on top, in sight');
    obs.stream(true); eq(await bar(), ['', 'ok'], 'streaming again: it goes by itself');
    obs.stream(true, 'RECONNECTING'); eq(await bar(), ['⚠ OBS lost the streaming service and is trying again', 'bad'], 'the internet went');
    obs.stream(true, 'RECONNECTED'); eq(await bar(), ['', 'ok'], 'and came back');
    obs.stream(false); await bar(); await page.run(`document.querySelector('#obsAlarm button').click(); return 1;`); await sleep(5500); eq(await bar(), ['', 'warn'], 'closed by someone: it stays closed');
    obs.stream(true); await bar(); obs.close(); await sleep(800); eq((await bar())[0], '⚠ OBS was streaming and is not connected any more', 'OBS itself gone');
    obs = await startMockObs(P); await page.run(`for (let i = 0; i < 200 && !OBSC.ok; i++) ${W(100)} ${W(800)} return 1;`, 30000); eq((await bar())[0], '⚠ OBS stopped streaming', 'OBS is back, the stream isn’t');
    await page.run(`db.settings.obs = obsClean({on: false}); save(); obsConnect(); return 1;`); eq((await bar())[0], '', 'OBS switched off in SanctuaryCue: nothing to warn about');
  } finally { obs.close(); await page.run(`db.settings.obs = obsClean({on: false}); localStorage.removeItem('sanctuary-obs-pw'); panelCfg().hidden = window.stHid; applyPanels(); save(); obsConnect(); return 1;`); }
});

test('OBS 1.41: the setup guide finds OBS, connects, adds the Browser Source, sets scenes; wrong password and missing scenes are said; saved sets of scenes', async () => {
  const obs = await startMockObs(OBS_PORT, 'right-one', { scenes: ['Camera'] });
  try {
    const r = await page.run(`const res = {}, q = s => document.querySelector('#modal ' + s), wait = async f => { for (let i = 0; i < 60 && !f(); i++) await new Promise(r => setTimeout(r, 100)); return !!f(); };
      db.settings.sg = sgClean(null); db.settings.obs = obsClean({on: false, url: 'ws://127.0.0.1:${OBS_PORT}'}); save(); openObsWizard(); res.found = await wait(() => q('.pfsum.ok')); q('#wzN').click();
      q('#wzW').value = 'wrong'; q('#wzC').click(); await wait(() => /password/i.test(q('#wzS').textContent)); res.wrong = [q('#wzS').textContent, q('#wzN').disabled]; q('#wzW').value = 'right-one'; q('#wzC').click(); res.conn = await wait(() => OBSC.ok && !q('#wzN').disabled); q('#wzN').click();
      await wait(() => q('#wzAdd')); [...document.querySelectorAll('#modal [name=wzK]')].find(x => x.value === 'full').click(); q('#wzSc').value = 'Camera'; q('#wzAdd').click(); await wait(() => /Added|said/.test(q('#wzR').textContent)); res.add = q('#wzR').textContent; q('#wzAdd').click(); await wait(() => /Updated|said/.test(q('#wzR').textContent)); res.upd = q('#wzR').textContent; res.full = db.settings.sg.obsFull;
      q('#wzN').click(); await wait(() => q('[data-w=video]')); q('[data-w=video]').value = 'Video'; q('[data-w=video]').dispatchEvent(new Event('change')); res.rule = db.settings.obs.rules.video; q('#wzN').click(); res.check = await wait(() => q('.pf li')); res.list = q('.pf') && q('.pf').textContent; q('#wzN').click();
      openObsSetup(); q('[data-rule=other]').value = 'Gone scene'; q('#obPreS').click(); q('#obPreN').value = 'Funeral'; q('#obPreG').click(); res.pre = db.settings.obs.presets.map(p => [p.name, p.rules.other]); q('[data-x]').click(); res.miss = obsMissingScenes(); res.ready = (await streamReady()).filter(x => x.lvl === 'bad').map(x => x.text).join(' ');
      res.pw = JSON.stringify(db).includes('right-one'); res.obsKey = (await host.remoteInfo()).obsKey; return res;`, 60000);
    ok(r.found, 'found'); ok(/password/i.test(r.wrong[0]) && r.wrong[1], 'a wrong password is said ' + r.wrong[0]); ok(r.conn, 'connected'); ok(/Added/.test(r.add), r.add); ok(/Updated/.test(r.upd), r.upd); ok(r.full && r.check, 'full service chosen, check shown');
    const inp = obs.inputs.get('SanctuaryCue'); eq([inp.kind, inp.settings.width, inp.settings.height, inp.settings.url], ['browser_source', 1920, 1080, `http://127.0.0.1:${WEB}/obs?key=${r.obsKey}`], 'the Browser Source'); eq(obs.items.get('Camera'), ['SanctuaryCue'], 'once, in the chosen scene'); eq(obs.switched, [], 'the guide switches nothing');
    eq(r.rule, 'Video', 'rule'); eq(r.pre, [['Funeral', 'Gone scene']], 'saved set'); eq(r.miss, ['Gone scene'], 'missing scene'); ok(/Gone scene/.test(r.ready), 'named by the readiness list'); ok(!r.pw, 'the OBS password is not in the library');
  } finally { obs.close(); await page.run(`document.querySelector('#modal').classList.remove('open'); db.settings.obs = obsClean({on: false}); db.settings.sg = sgClean(null); localStorage.removeItem('sanctuary-obs-pw'); save(); obsConnect(); return 1;`); }
});

test('service planning 1.43: times, team, notes and to-dos; copies, templates, regular services, archive, printing and schedule files keep them', async () => {
  const r = await page.run(`const res = {}, conf = window.confirm, q = s => document.querySelector('#modal ' + s), keep = structuredClone(db), set = (e, v) => { e.value = v; e.dispatchEvent(new Event('change')); }; window.confirm = () => true;
    try {
      const s = {id: uid(), name: 'Planned', date: '2031-05-04', items: [{id: 'pa', type: 'header', title: 'H'}, {id: 'pb', type: 'text', title: 'Welcome', text: 'Hi'}, {id: 'pc', type: 'song', songId: db.songs[0].id}]}; db.services.push(s); db.currentServiceId = s.id; save(); renderAll();
      document.querySelector('#svcTiming').click(); set(q('#tmStart'), '10:00'); set(q('[data-len=pb]'), '3:30'); set(q('[data-fix=pc]'), '10:10'); set(q('[data-who=pc]'), 'Ann Baker'); set(q('[data-tech=pb]'), 'Mic <3>');
      res.order = [s.start, s.items[1].plan, s.items[2].at, s.items[2].who, s.items[1].tech, q('[data-at=pc]').textContent.replace(/\\s/g, ' '), q('#tmTot').textContent.length > 5]; res.row = document.querySelector('#svcList [data-id=pc]').innerText.includes('Ann Baker');
      q('[data-plt=team]').click(); q('#plUsual').click(); const row = [...q('#plBody').querySelectorAll('[data-tm]')].find(t => t.querySelector('[data-k=role]').value === 'Sound'); set(row.querySelector('[data-k=name]'), 'Sam Reed'); ${W(80)}
      const row2 = [...q('#plBody').querySelectorAll('[data-tm]')].find(t => t.querySelector('[data-k=name]').value === 'Sam Reed'); set(row2.querySelector('[data-k=ok]'), 'yes'); ${W(80)} res.team = [s.plan.team.length, s.plan.team.find(t => t.role === 'Sound'), db.people.map(p => p.name + ':' + p.roles)];
      q('[data-plt=notes]').click(); set(q('[data-pn=tech]'), 'Two extra mics'); q('[data-plt=tasks]').click(); q('#plAddT').value = 'Baptism video'; q('#plAddTb').click(); q('[data-tk] input').click(); set(q('#plStatus'), 'ready'); res.tasks = [s.plan.tasks.map(t => [t.t, t.done]), s.plan.notes.tech, s.plan.status];
      const html = runSheetHTML(false, {team: true, tech: true, notes: true, tasks: true}, s); res.sheet = ['Sam Reed', 'Mic &lt;3&gt;', 'Two extra mics', '☑ Baptism video', 'Ann Baker'].filter(x => !html.includes(x)); res.noScript = !/<3>/.test(html); res.over = ['Sam Reed', 'Planned'].filter(x => !planOverviewHTML('2031-05-01', '2031-05-31', {songs: true}).includes(x));
      // a copy and a template: the people stay, nobody is confirmed, nothing is done
      const c = copyPlan(s); res.copy = [c.start, c.plan.status, c.plan.team.find(t => t.name).ok, c.plan.tasks[0].done, c.items[2].who, c.items[2].id !== 'pc'];
      const t = {id: 'tpl1', name: 'Usual', ...copyPlan(s)}; db.svcTemplates.push(t); db.recur = recurClean([{id: 'rec1', name: 'Every Sunday', tplId: 'tpl1', dow: 0, start: '09:30', from: isoDay(new Date()), ahead: 2}]); save();
      recurAhead.day = ''; const n = recurAhead(), made = db.services.filter(x => x.recurId === 'rec1'); recurAhead.day = ''; res.recur = [n >= 2 && n <= 3, made.length === n, made[0].start, made[0].plan.team.length, recurAhead()];
      deleteSchedule(made[0].id); recurAhead.day = ''; res.skip = [recurAhead(), db.recur[0].skip.length];
      CAL.day = dayOf('2031-05-04'); openCalendar('month'); res.month = !!q('[data-day="2031-05-04"] [data-sv]') && !!q('[data-day="2031-05-11"] .ghost'); q('[data-calt=week]').click(); res.week = q('[data-day="2031-05-04"]').innerText.includes('Sam Reed');
      CAL.day = dayOf('2031-05-11'); openCalendar('week'); q('[data-day="2031-05-11"] .ghost').click(); ${W(200)} res.byClick = [svc().name, svc().date, svc().recurId]; db.currentServiceId = s.id;
      openCalendar('arch'); archiveSchedule(made[1], true); res.arch = [svcGroups().archived.length, svcGroups().upcoming.includes(made[1])]; openCalendar('arch'); q('[data-arch]').click(); res.back = svcGroups().archived.length;
      // through a schedule file, and through a file somebody tampered with
      const f = await buildScheduleFile(s); window.confirm = () => false; await openScheduleFile(new Blob([f.zip])); const o = svc(); res.file = [o.id !== s.id, o.start, o.plan.team.find(t => t.name).name, o.items[2].who, o.items[2].at];
      const bad = zipStore([{name: 'schedule.json', data: new TextEncoder().encode(JSON.stringify({format: 'sanctuarycue-schedule', version: 1, schedule: {name: 'Bad', start: 'x', plan: {team: [{role: {}, name: 5}, {role: 'R'.repeat(500)}], tasks: 'x', status: '<b>'}, items: [{id: 'z', type: 'text', title: 'a', text: 'b', plan: {}, at: 9, who: ['x'], tech: 'ok'}]}}))}]); await openScheduleFile(new Blob([bad]));
      res.bad = [svc().start, svc().plan.team.map(t => t.role.length), svc().plan.status, Object.keys(svc().items[0]).sort().join()];
      return res; } finally { window.confirm = conf; document.querySelector('#modal').classList.remove('open'); for (const k of Object.keys(db)) delete db[k]; Object.assign(db, keep); save(); renderAll(); }`, 60000);
  eq(r.order.slice(0, 5), ['10:00', 210, '10:10', 'Ann Baker', 'Mic <3>'], 'order'); ok(/^10:10/.test(r.order[5]) && r.order[6], 'the item starts at its fixed time ' + r.order[5]); ok(r.row, 'who shows in the schedule');
  eq([r.team[0], r.team[1].name, r.team[1].ok], [8, 'Sam Reed', 'yes'], 'team'); eq(r.team[2], ['Ann Baker:', 'Sam Reed:Sound'], 'names are remembered'); eq(r.tasks, [[['Baptism video', true]], 'Two extra mics', 'ready'], 'to-dos, notes and status');
  eq(r.sheet, [], 'missing on the run sheet'); ok(r.noScript, 'escaped'); eq(r.over, [], 'missing in the overview'); eq(r.copy, ['10:00', 'plan', '', false, 'Ann Baker', true], 'copy');
  eq(r.recur, [true, true, '09:30', 8, 0], 'made ahead, once'); eq(r.skip, [0, 1], 'a deleted one is not made again'); ok(r.month && r.week, 'calendar'); eq(r.byClick, ['Every Sunday', '2031-05-11', 'rec1'], 'made by a click'); eq(r.arch, [1, false], 'archived'); eq(r.back, 0, 'back from the archive');
  eq(r.file, [true, '10:00', 'Sam Reed', 'Ann Baker', '10:10'], 'schedule file'); eq(r.bad, [null, [60], 'plan', 'id,tech,text,title,type'], 'what is not usable goes');
});

test('rehearsal 1.43: the whole service in its own window; the screens, the stored library, OBS and the livestream stay as they were', async () => {
  const obs = await startMockObs(OBS_PORT); let rh = null;
  try {
    const a = await page.run(`localStorage.setItem('sanctuary-obs-pw', 'test-password'); db.settings.obs = obsClean({on: true, url: 'ws://127.0.0.1:${OBS_PORT}', rules: {other: 'Main', clear: '', type: {text: 'Gone scene'}}}); live.sg = null;
      const s = {id: 'rhsvc001', name: 'Rehearse me', start: '09:00', items: [{id: 'r1', type: 'countdown', title: 'Soon', mode: 'time', time: '00:01', atZero: 'next'}, {id: 'r2', type: 'song', songId: db.songs[0].id, plan: 60}, {id: 'r3', type: 'text', title: 'Word', text: 'one\\n\\ntwo', actions: {0: [{a: 'slt', l1: 'Rev. Sam', l2: 'Guest'}]}}]};
      db.services.push(s); db.currentServiceId = s.id; save(); renderAll(); obsConnect(); for (let i = 0; i < 50 && !OBSC.ok; i++) await new Promise(r => setTimeout(r, 100)); if (!anyScreenOpen()) openScreens(); ${W(2000)}
      goLive('r3', 1); showMessage('Console alert', 0); ${W(600)} openRehearsal(); return {obs: OBSC.ok, use: JSON.stringify(db.songUse), stored: localStorage.getItem('sanctuary-db'), rec: localStorage.getItem('sanctuary-recover')};`, 30000);
    ok(a.obs, 'the console has OBS'); const sw0 = obs.switched.length, out = await output(), seen = () => out.run(`return document.body.innerText.replace(/\\s+/g, ' ').trim();`), before = await seen();
    rh = await connect(u => u.includes('view=rehearse'));
    const w = await rh.run(`for (let i = 0; i < 80 && !document.querySelector('#rhGo'); i++) await new Promise(r => setTimeout(r, 100)); ${W(600)} const res = {bar: document.querySelector('#rhBar').innerText.includes('REHEARSAL'), title: document.title, svc: svc().name, bridge: Object.keys(window.sanctuaryHost).sort().join(), scenes: RH.scenes, pw: [obsPw(), localStorage.getItem('sanctuary-obs-pw'), localStorage.getItem('sanctuary-recover')], opener: !!window.opener};
      // everything that could reach out
      const t = async f => { try { const v = await f(); return v == null ? 'nothing' : 'did it'; } catch (e) { return 'refused'; } };
      res.walls = [await t(() => idb.put('x', new Blob(['x']))), await t(() => pdDb.tx('readwrite', s => s.put({}, 'x'))), await t(() => window.open('?view=output', 'sanctuary-output')), await t(() => new WebSocket('ws://127.0.0.1:${OBS_PORT}')), await t(() => indexedDB.deleteDatabase('sanctuary'))];
      new BroadcastChannel('sanctuary-live').postMessage({type: 'live', live: {slide: {text: 'LEAK'}}}); bc.postMessage({type: 'live', live: {slide: {text: 'LEAK'}}});
      document.querySelector('#rhGo').click(); ${W(400)} const left = Math.round((live.cdEnd - Date.now()) / 1000); res.cd = [live.itemId, left > 280 && left <= 300]; document.querySelector('#rhSkip').click(); res.skip = Math.round((live.cdEnd - Date.now()) / 1000);
      for (let i = 0; i < 150 && live.itemId !== 'r2'; i++) await new Promise(r => setTimeout(r, 100)); res.next = live.itemId; ${W(2200)} const u = db.songUse[svc().items[1].songId]; goLive('r3', 0); ${W(500)} res.slt = document.querySelector('#rhPv').innerText.includes('Rev. Sam');
      document.querySelector('[data-clr=black]').click(); recSet(true); ${W(200)} goLive('r3', 0); openScreens(); ${W(300)} save(); res.log = RH.log.map(x => x.kind + ' ' + x.text); rhReport(); ${W(100)} res.report = document.querySelector('#modal').innerText; return res;`, 60000);
    ok(w.bar && /Rehearsal/.test(w.title), 'marked as a rehearsal'); eq(w.svc, 'Rehearse me', 'the schedule'); eq(w.bridge, 'displays,fonts,log,netcamAck,netcamSub,onNetcamFrame,onNetcamState', 'its bridge'); eq(w.pw, ['', null, null], 'the OBS password and what was live are not to be seen'); ok(!w.opener, 'no way back to the console page');
    eq(w.walls, ['refused', 'refused', 'nothing', 'refused', 'refused'], 'storage, windows and connections'); eq(w.cd, ['r1', true], 'a countdown whose time is past runs for 5 minutes'); ok(w.skip <= 10, 'skip the wait'); eq(w.next, 'r2', 'and at zero the next item'); ok(w.slt, 'the livestream picture has its lower third');
    eq(w.scenes, ['Pre-service', 'Main', 'Video'], 'the console told it OBS’s scenes'); for (const x of ['sim OBS would switch to “Main”', 'bad OBS has no scene called “Gone scene”', 'sim A recording would have started', 'sim A window or screen would have opened']) ok(w.log.includes(x), 'in the log: ' + x + ' / ' + w.log.join(' | ')); ok(/problem/.test(w.report) && /Amazing/.test(w.report), 'report');
    // from the outside: nothing moved
    const b = await page.run(`return {live: [live.itemId, live.index, live.black, live.message], use: JSON.stringify(db.songUse), stored: localStorage.getItem('sanctuary-db'), rec: JSON.parse(localStorage.getItem('sanctuary-recover')).itemId, recOn: recNow.on};`);
    eq(b.live, ['r3', 1, false, 'Console alert'], 'the console is where it was'); ok(b.use === a.use && b.stored === a.stored, 'the library is untouched'); eq([b.rec, b.recOn], ['r3', false], 'recovery and recording'); eq(await seen(), before, 'the Output'); eq(obs.switched.length, sw0, 'OBS was not touched');
    const roles = await inMain(`(() => { const c = process.mainModule.require('./desktop/context'), w = process.mainModule.require('electron').BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('view=rehearse')); const e = {sender: w.webContents, senderFrame: w.webContents.mainFrame}; return [c.senderRole(e), c.fromMain(e), w.webContents.getOSProcessId() !== c.mainWin.webContents.getOSProcessId()]; })()`); eq(roles, ['rehearsal', false, true], 'its role and process');
    // OBS for real: only after saying yes
    const real = await rh.run(`document.querySelector('#modal').classList.remove('open'); window.confirm = () => false; const c = document.querySelector('#rhObs'); c.click(); const no = [RH.obsReal, c.checked]; window.confirm = () => true; c.click(); for (let i = 0; i < 60 && !OBSC.ok; i++) await new Promise(r => setTimeout(r, 100)); goLive('r2', 1); goLive('r2', 2); ${W(500)} obsScene('Video'); ${W(400)} const on = [RH.obsReal, OBSC.ok, document.body.classList.contains('rhreal')]; c.click(); obsScene('Main'); ${W(300)} return {no, on, off: RH.obsReal};`, 20000);
    eq(real, { no: [false, false], on: [true, true, true], off: false }, 'asked first'); eq(obs.switched.slice(sw0).at(-1), 'Video', 'OBS switched while it was on, and not after');
    // the times go to the console, which asks
    const t = await rh.run(`rhReport(); document.querySelector('#modal [data-s]').click(); ${W(200)} return Math.round(RHT.times.r2);`); ok(t >= 2, 'measured ' + t);
    const took = await page.run(`${W(300)} const m = document.querySelector('#modal'), rows = [...m.querySelectorAll('[data-rt]')].map(x => x.dataset.rt); m.querySelector('[data-rt=r2]').checked = true; m.querySelector('[data-s]').click(); const p = svc().items[1].plan; rhTakeTimes({type: 'times', svcId: 'rhsvc001', times: {r2: 'x', __proto__: 5, zz: 9}}); return {rows, p, again: document.querySelector('#modal').classList.contains('open')};`); ok(took.rows.includes('r2') && took.p >= 2 && took.p !== 60, 'used ' + JSON.stringify(took)); eq(took.again, false, 'unusable times are left');
    eq(rh.errors.filter(x => !/ReadOnly|Rehearsal:/.test(x)), [], 'page errors in the rehearsal'); out.close();
  } finally { if (rh) { try { await rh.run(`setTimeout(() => window.close(), 50); return 1;`); } catch {} rh.close(); } obs.close();
    await page.run(`document.querySelector('#modal').classList.remove('open'); clearAll(); live.itemId = null; db.services = db.services.filter(s => s.id !== 'rhsvc001'); db.currentServiceId = db.services[0].id; db.settings.obs = obsClean({on: false}); localStorage.removeItem('sanctuary-obs-pw'); save(); obsConnect(); renderAll(); return 1;`); }
});

test('readiness 1.43: a file that will not play, OBS, a camera that is gone, the disk and memory, and the plan', async () => {
  const r = await page.run(`const keep = structuredClone(db), res = {}, t = l => l.map(x => x.lvl + ' ' + x.text);
    try { const id = uid(), id2 = uid(); await idb.put(id, new Blob([new Uint8Array(5000).fill(7)], {type: 'video/mp4'})); db.media.push({id, name: 'Odd film', type: 'video'}); await idb.put(id2, new Blob([new Uint8Array(500).fill(7)], {type: 'image/png'})); db.media.push({id: id2, name: 'Odd picture', type: 'image'});
      const s = {id: uid(), name: 'Ready?', items: [{id: 'm1', type: 'media', mediaId: id}, {id: 'm2', type: 'text', title: 'W', text: 'x', bgMediaId: id2}], plan: planClean({team: [{role: 'Sound', name: 'Sam', ok: 'no'}, {role: 'Slides', name: 'Kim'}], tasks: [{t: 'Film', done: false}]})}; db.services.push(s); db.currentServiceId = s.id;
      const pf = await preflight(true); res.media = pf.items.filter(x => /won.t play/.test(x.text)).map(x => [x.lvl, x.itemId, x.fix.kind, x.text]); res.plan = pf.items.filter(x => /come|The plan/.test(x.text)).map(x => x.lvl + ' ' + x.text); res.quick = (await preflight(false)).items.some(x => /won.t play/.test(x.text));
      s.items = [{id: 'm3', type: 'media', mediaId: db.media.find(m => m.type === 'video' && m.id !== id).id}]; res.good = t(await readyMedia(s));
      db.settings.obs = obsClean({on: true, url: 'ws://127.0.0.1:9', rules: {other: 'Main'}}); res.obs = t(readyObs()); db.settings.obs = obsClean({on: false}); res.obsOff = readyObs().length;
      db.cameras = [{id: 'c1', name: 'Pulpit', deviceId: 'gone', devLabel: 'Gone cam'}]; res.cam = t(await readyCams()); const d = (await navigator.mediaDevices.enumerateDevices()).find(x => x.kind === 'videoinput'); db.cameras = [{id: 'c2', name: 'Wide', deviceId: d.deviceId, devLabel: d.label}]; res.camOk = t(await readyCams());
      const G = 1073741824, base = {dataFree: 90 * G, recFree: 90 * G, freeMem: 6 * G, totalMem: 16 * G, gpu: 'compositing enabled, video decode enabled', cpus: 8, cpu: 40}; res.pc = []; for (const o of [{}, {dataFree: G / 4}, {recFree: 5 * G}, {freeMem: G / 2}, {gpu: 'compositing disabled_software, video decode disabled_software'}, {cpu: 8 * 70}]) res.pc.push(t(await readyComputer({...base, ...o})).join(' ')); res.real = (await readyComputer()).length;
      openSundayCheck(); for (let i = 0; i < 150 && [...document.querySelectorAll('#sunL li')].some(l => l.classList.contains('run')); i++) await new Promise(r => setTimeout(r, 100)); res.sun = [...document.querySelectorAll('#sunL b')].map(b => b.textContent); return res;
    } finally { document.querySelector('#modal').classList.remove('open'); for (const k of Object.keys(db)) delete db[k]; Object.assign(db, keep); save(); renderAll(); }`, 60000);
  eq(r.media.map(x => x.slice(0, 3)), [['bad', 'm1', 'media'], ['bad', 'm2', 'media']], 'found by opening them ' + JSON.stringify(r.media)); ok(!r.quick, 'only when asked for, not at every change'); ok(/^ok/.test(r.good[0]), 'a good one ' + r.good); eq(r.plan.length, 2, 'plan ' + r.plan); ok(/^warn Can’t come: Sam \(Sound\)/.test(r.plan[0]) && /1 thing still to do, 1 person hasn’t/.test(r.plan[1]), r.plan.join(' | '));
  ok(/^warn .*isn’t connected/.test(r.obs[0]), r.obs[0]); eq(r.obsOff, 0, 'OBS not used'); ok(/^warn .*Pulpit/.test(r.cam[0]), r.cam[0]); ok(/^ok/.test(r.camOk[0]), r.camOk[0]);
  ok(/^ok/.test(r.pc[0]) && /^bad .*library is nearly full/.test(r.pc[1]) && /^warn .*1\.4 hours of recording/.test(r.pc[2]) && /memory free/.test(r.pc[3]) && /graphics chip/.test(r.pc[4]) && /70 %/.test(r.pc[5]), r.pc.join(' | ')); ok(r.real >= 1, 'this computer'); ok(r.sun.includes('This computer') && r.sun.includes('Cameras, OBS and sound inputs'), 'Sunday check');
});

/* ---------- 1.45: volunteers and accessibility ---------- */
const VOLQ = `db.settings.vol = volClean({view: 'simple', perms: {order: true, words: true, timer: false}, call: 'Sam at the desk', quick: [{id: 'qa', a: 'msg', text: 'Blue car'}, {id: 'qt', a: 'timer', mins: 3}, {id: 'ql', a: 'lt', l1: 'Rev. Ann', l2: 'Guest'}]});`;
const press = async (k, o = {}) => { const code = { Enter: 13, ' ': 32, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, F1: 112 }[k] || k.toUpperCase().charCodeAt(0), e = { key: k, code: k === ' ' ? 'Space' : k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: code, modifiers: (o.alt ? 1 : 0) | (o.ctrl ? 2 : 0) | (o.shift ? 8 : 0) };
  await page.call('Input.dispatchKeyEvent', { type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', ...e, ...(k === 'Enter' ? { text: '\r' } : {}) }); if (k === ' ') await page.call('Input.dispatchKeyEvent', { type: 'char', text: ' ' }); await page.call('Input.dispatchKeyEvent', { type: 'keyUp', ...e }); await sleep(60); };
const volReset = `volEmergency(false); volMore(false); db.settings.volOn = false; delete db.settings.vol; delete db.settings.volPin; db.settings.volStart = false; save(); volApply(); clearAll(); stopAudio(); if (live.timer.running) timerToggle(); live.black = false; live.stageMsg = ''; a11ySet({text: 100, contrast: 'normal', motion: 'system'}); document.querySelector('#modal').classList.remove('open'); helpSideClose(); broadcast();`;

test('volunteer 1.45: the simple screen shows what is live and next, its large buttons work, the signs say and undo what is on, and it fits at every size', async () => {
  const r = await page.run(`const out = {}, c = s => document.querySelector(s), W8 = ms => new Promise(r => setTimeout(r, ms)); ${VOLQ} const s = {id: 'volsvc1', name: 'Volunteers', items: [{id: 'v1', type: 'text', title: 'Hello', text: 'one\\n\\ntwo\\n\\nthree'}, {id: 'v2', type: 'song', songId: db.songs[0].id}]}; db.services.push(s); db.currentServiceId = s.id; ui.selItemId = null; clearAll(); renderAll();
    const home = c('#preview').parentElement; volEnter(true); await W8(300); out.moved = [c('#preview').closest('#vtLive') !== null, c('#cueView').closest('#vtNext') !== null, document.querySelectorAll('.stage').length];
    c('#svcList .it[data-id=v1] .vgo').click(); await W8(200); out.go = [live.itemId, live.index]; c('#vbNext').click(); out.next = live.index; c('#vbBack').click(); out.back = live.index; volDraw(); out.live = c('#vtL').textContent; out.nx = c('#vtN').textContent;
    c('#vbBlack').click(); volDraw(); const sign = () => [...document.querySelectorAll('#vsChips .vs')].map(x => x.textContent.replace(/[✕▶]/g, '')); out.black = [live.black, sign().includes('BLACK'), c('#vbBlack').getAttribute('aria-pressed'), /BLACK/.test(c('#vsSay').textContent)]; c('[data-vs=black]').click(); out.undo = live.black;
    const q = id => c('[data-vq=' + id + ']'); q('qa').click(); out.msg = [live.message, q('qa').classList.contains('on')]; q('qa').click(); out.msgOff = live.message; q('ql').click(); out.lt = live.lt && live.lt.l1; q('ql').click(); out.ltOff = live.lt; q('qt').click(); out.tm = [live.timer.running, Math.round(live.timer.remaining / 60)]; q('qt').click(); out.tm2 = live.timer.running;
    c('#vbEm').click(); c('[data-em=black]').click(); out.em = [live.black, c('#volEm').innerText.includes('Sam at the desk')]; c('[data-em=black]').click(); out.emOff = live.black; c('#vecX').click(); out.emGone = !c('#volEm');
    c('#vbMore').click(); const vis = x => { const e = c('#right [data-panel=' + x + ']'); return e.offsetParent !== null; }; out.more = [vis('alert'), vis('timer'), vis('live')]; c('#vbMore').click(); return out;`, 40000);
  eq(r, { moved: [true, true, r.moved[2]], go: ['v1', 0], next: 1, back: 0, live: 'Hello · 1 of 3', nx: r.nx, black: [true, true, 'true', true], undo: false, msg: ['Blue car', true], msgOff: '', lt: 'Rev. Ann', ltOff: null, tm: [true, 3], tm2: false, em: [true, true], emOff: false, emGone: true, more: [true, false, false] }, 'the simple screen'); ok(/2/.test(r.nx), 'next: ' + r.nx);
  // every size, and the text at 100 and 125%: nothing outside the window, every large button a finger wide
  try { for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080], [1536, 864]]) for (const z of [100, 125]) { await page.call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w === 1536 ? 1.25 : 1, mobile: false });
    const f = await page.run(`a11ySet({text: ${z}}); ${W(250)} const R = s => document.querySelector(s).getBoundingClientRect(), small = [...document.querySelectorAll('#volBar button, .vgo')].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 47.5 || b.getBoundingClientRect().width < 47.5)).map(b => b.textContent), out = [...document.querySelectorAll('#volBar button,#volStat *,#preview,#cueView,header button')].filter(b => b.offsetParent && (b.getBoundingClientRect().right > innerWidth + 1 || b.getBoundingClientRect().bottom > innerHeight + 1)).map(b => b.id || b.className); return {scroll: document.scrollingElement.scrollWidth > innerWidth || document.scrollingElement.scrollHeight > innerHeight, small, out, slides: Math.round(R('#slides').height), p: Math.round(R('#preview').height)};`);
    eq([f.scroll, f.small, f.out], [false, [], []], `${w}×${h} at ${z}%`); ok(f.slides > 110 && f.p > 110, `${w}×${h} at ${z}%: room for the slides ${f.slides} and the preview ${f.p}`); } } finally { await page.call('Emulation.clearDeviceMetricsOverride'); }
  const back = await page.run(`${volReset} ${W(200)} return [document.querySelector('#preview').closest('[data-panel]')?.dataset.panel, document.querySelector('#cueView').closest('[data-panel]')?.dataset.panel, document.querySelector('#planBar').closest('[data-panel]')?.dataset.panel, !!document.querySelector('#volBar,#volStat,#volTop'), document.body.className];`);
  eq(back, ['live', 'next', 'live', false, ''], 'and the full app is as it was');
});

test('volunteer 1.45: what is not allowed can’t be done with a key, a click or a file either; a word is corrected with its chords; the PIN and older set-ups stay', async () => {
  const r = await page.run(`const out = {}, c = s => document.querySelector(s), M = () => c('#modal'), shut = () => M().classList.remove('open'), K = k => handleKey(new KeyboardEvent('keydown', {key: k})); shut(); ${VOLQ} volEnter(true); const T0 = live.timer.running, N0 = live.notesOn;
    K('t'); out.key = live.timer.running === T0; const opened = []; for (const [n, f] of Object.entries({openSettings, openDisplays, openDisplayManager, openMixer, openCameras, openBackups, openObsSetup, openObsWizard, openStreamOverlay, openStreamStudio, openPlan, openNewSchedule, openCalendar, openRemote, openAudioWizard, openGuides, editNotes})) { shut(); await f(); if (M().classList.contains('open')) opened.push(n); } editSong(db.songs[0].id); if (c('#editor').classList.contains('open')) opened.push('editor'); openQuickSearch(); if (c('#qs')?.classList.contains('open')) opened.push('search'); openLayoutDesigner(); if (c('#laydes.open')) opened.push('layouts'); out.opened = opened;
    const s = svc(), n = s.items.length; const before = s.items.map(i => i.id).join(); svcMove(s.items[0].id, 1); out.moved = s.items.map(i => i.id).join() !== before; svcMove(s.items[1].id, -1); out.same = s.items.map(i => i.id).join() === before && s.items.length === n;
    db.settings.vol.perms.order = false; svcMove(s.items[0].id, 1); out.locked = s.items.map(i => i.id).join() === before; volApply(); out.drag = c('#svcList .it').getAttribute('draggable');
    db.songs.push({id: 'typo', title: 'Typo', author: '', text: '[Chorus]\\nHow [G]graet thou art\\n\\n[Verse 1]\\nO Lord my God\\n\\n[Chorus]\\nHow graet thou art'}); s.items.push({id: 'ty', type: 'song', songId: 'typo'}); ui.selItemId = 'ty'; goLive('ty', 0); renderAll(); c('#itWords').click(); const i0 = M().querySelector('[data-vw]'); out.shown = i0.value; i0.value = ''; M().querySelector('[data-s]').click(); out.err = [M().classList.contains('open'), M().querySelector('[role=alert]').textContent]; i0.value = 'How great thou art'; M().querySelector('[data-s]').click(); ${W(200)}
    out.fixed = song('typo').text; out.live = live.slides[0].text; db.settings.vol.perms.words = false; renderSlides(); out.noBtn = !c('#itWords'); s.items = s.items.filter(i => i.id !== 'ty'); db.songs = db.songs.filter(x => x.id !== 'typo');
    const m = x => migrate(JSON.parse(JSON.stringify({...db, settings: {...db.settings, ...x}}))).settings.vol; out.old = m({vol: undefined, volStart: true}); out.none = m({vol: undefined, volStart: false, volOn: false, volPin: undefined}); return out;`, 40000);
  eq([r.key, r.opened, r.moved, r.same, r.locked, r.drag], [true, [], true, true, true, 'false'], 'keys, windows and the order'); eq(r.shown, 'How great thou art'.replace('great', 'graet'), 'the line to correct'); eq(r.err[0], true, 'an empty line is refused'); ok(/empty/.test(r.err[1]), r.err[1]);
  eq(r.fixed, '[Chorus]\nHow [G]great thou art\n\n[Verse 1]\nO Lord my God\n\n[Chorus]\nHow great thou art', 'corrected everywhere, with its chord'); ok(/great/.test(r.live) && !/graet/.test(r.live), 'also on the screens'); eq(r.noBtn, true, 'no button without the permission');
  eq([r.old.view, r.old.perms.setup, r.none], ['classic', true, undefined], 'a church that used volunteer mode before keeps it as it was');
  const d = await page.run(`${volReset} ${W(100)} openVolunteer(); const m = document.querySelector('#modal'), out = {}; document.querySelector('#vpAdd').value = 'msg'; document.querySelector('#vpAdd').onchange({target: document.querySelector('#vpAdd')}); m.querySelector('[data-s]').click(); ${W(150)} out.need = m.querySelector('[role=alert]').textContent; const t = m.querySelector('.vpq [data-f=text]'); t.value = 'Doors are open'; t.onchange(); document.querySelector('#vpPin').value = '12'; m.querySelector('[data-s]').click(); ${W(150)} out.pin = m.querySelector('[role=alert]').textContent; document.querySelector('#vpPin').value = '2468'; m.querySelector('[data-vp=ticker]').click(); m.querySelector('[data-s]').click(); ${W(400)} out.on = [document.body.classList.contains('vsimple'), db.settings.vol.quick[0].text, db.settings.vol.perms.ticker, !!db.settings.volPin]; volLeave(); ${W(200)} document.querySelector('#askIn').value = '2468'; m.querySelector('[data-s]').click(); ${W(300)} out.off = document.body.className; ${volReset} return out;`);
  ok(/filled in/.test(d.need), d.need); ok(/4 digits/.test(d.pin), d.pin); eq([d.on, d.off], [[true, 'Doors are open', false, true], ''], 'the set-up window');
});

test('practice 1.45: the coach goes through every exercise in a window of its own; nothing reaches the screens or the library, and what was done is remembered', async () => {
  let w = null; try {
    const a = await page.run(`${volReset} localStorage.removeItem(TRAIN_KEY); if (!anyScreenOpen()) openScreens(); ${W(1200)} const s = svc().items.find(i => i.type !== 'header'); goLive(s.id, 0); save(); saveFlush(); openTraining(); ${W(150)} document.querySelector('#trGo').click(); ${W(300)} return {stored: localStorage.getItem('sanctuary-db'), live: [live.itemId, live.index], n: TRAIN.length};`, 30000);
    const out = await output(), seen = () => out.run(`return document.body.innerText.replace(/\\s+/g, ' ').trim();`), before = await seen(); w = await connect(u => u.includes('training=1'));
    const r = await w.run(`const c = s => document.querySelector(s), W8 = ms => new Promise(r => setTimeout(r, ms)); for (let i = 0; i < 80 && !c('#tcHint'); i++) await W8(100); const out = {svc: svc().name, bar: c('#rhBar').innerText, obs: c('#rhObsL').offsetParent !== null, bad: []}; for (let i = 0; i < 30 && !out.hint; i++) { c('#tcHint').click(); await W8(100); out.hint = !!c('.tcHi'); }
      const act = {start: () => c(trGo('Welcome')).click(), next: () => c('#vbNext').click(), back: () => c('#vbBack').click(), song: () => c(trGo('Amazing Grace')).click(), jump: () => c('#slides .slide[data-i="2"]').click(), clear: () => c('#vbClear').click(), words: () => c('#vbClear').click(), black: () => c('#vbBlack').click(), light: () => c('#vbBlack').click(), alert: () => { c('#vbMore').click(); c('#msgIn').value = 'PRACTICE ALERT'; c('#msgShow').click(); }, alertoff: () => { volDraw(); c('[data-vs=msg]').click(); }, name: () => { c('#ltL1').value = 'PRACTICE NAME'; c('#ltShow').click(); }, timer: () => c('#tmGo').click(), wrong: () => c(trGo('Amazing Grace')).click(), emergency: () => { c('#vbEm').click(); c('[data-em=black]').click(); }, calm: () => c('[data-em=black]').click(), end: () => c(trGo('Goodbye')).click()};
      for (const x of TR.list) { const i = TR.i; await W8(250); if (TR.ok || TR.i !== i) { out.bad.push(x[0] + ' was done before anything was pressed'); break; } act[x[0]](); for (let k = 0; k < 40 && TR.i === i; k++) await W8(100); if (TR.i === i) { out.bad.push('stuck at ' + x[0]); break; } } out.end = c('#tcBar').textContent; return out;`, 60000);
    eq([r.svc, r.obs, r.hint, r.bad], ['Practice service', false, true, []], 'the practice window'); ok(/PRACTICE/.test(r.bar), r.bar); ok(/run a service/.test(r.end), r.end); eq(await seen(), before, 'the Output did not move');
    const b = await page.run(`${W(200)} return {stored: localStorage.getItem('sanctuary-db'), live: [live.itemId, live.index], done: Object.keys(trainRead()).length};`); ok(b.stored === a.stored, 'the library is untouched'); eq([b.live, b.done], [a.live, a.n], 'the console did not move, and every exercise is remembered'); eq(w.errors.filter(x => !/ReadOnly|Rehearsal:/.test(x)), [], 'page errors'); out.close();
  } finally { try { if (w) await w.run('window.close(); return 1;'); } catch {} await page.run(`localStorage.removeItem(TRAIN_KEY); return 1;`); }
});

test('guides 1.45: eight set-up guides say what is done, open the real window and lead back; the printed guide follows what volunteers may do', async () => {
  const r = await page.run(`const out = {}, c = s => document.querySelector(s), m = c('#modal'), W8 = ms => new Promise(r => setTimeout(r, ms)), name = db.settings.churchName; openGuides(); await W8(1500); out.n = m.querySelectorAll('[data-g]').length; out.said = [...m.querySelectorAll('[data-g] em')].filter(e => /Done|of/.test(e.textContent)).length;
    db.settings.churchName = 'Our Church'; await guideOpen('brand'); out.todo = m.querySelector('.gs li').className; db.settings.churchName = 'Grace <b>Chapel</b>'; await guideOpen('brand'); out.ok = [m.querySelector('.gs li').className, m.querySelector('.gs .gst').textContent, !!m.querySelector('.gs .gst b')]; for (const g of GUIDES) { await guideOpen(g.id); if (m.querySelectorAll('.gs li').length !== g.steps.length || /undefined|\\[object|Could not look/.test(m.innerText)) (out.bad ||= []).push(g.id + ': ' + m.innerText.slice(0, 300)); }
    await guideOpen('backup'); m.querySelector('[data-gb="0"]').click(); await W8(200); out.open = [c('#mTitle').textContent, c('#guideBack').classList.contains('on')]; m.querySelector('.foot [data-x]').click(); await W8(50); out.back = c('#guideBack').classList.contains('on'); c('#gbGo').click(); await W8(800); out.again = c('#mTitle').textContent; m.querySelector('.foot [data-x]').click(); await W8(50); out.gone = c('#guideBack').classList.contains('on');
    ${VOLQ} const h = quickCardHTML({practise: true}); out.card = [/Sam at the desk/.test(h), /A countdown/.test(h), /Blue car/.test(h), /Correct the words/.test(h), h.includes('<b>Chapel')]; db.settings.vol = volClean({view: 'classic', perms: {alert: false}}); out.card2 = [/Double-click/.test(quickCardHTML()), /An alert/.test(quickCardHTML())]; db.settings.churchName = name; ${volReset} return out;`, 60000);
  eq(r, { n: 8, said: 8, todo: 'todo', ok: ['ok', 'Done: Grace <b>Chapel</b>', false], open: [r.open[0], false], back: true, again: '🧭 Backups, step by step', gone: false, card: [true, false, true, true, false], card2: [true, false] }, 'the guides'); ok(/Backups/.test(r.open[0]), r.open[0]);
});

test('accessibility 1.45: the whole console by keyboard: lists with the arrows, Space and Enter press, the mouse keeps Space for the next slide, dialogs hold the focus and Esc closes them', async () => {
  await page.run(`${volReset} const s = {id: 'keysvc1', name: 'Keys', items: [{id: 'k1', type: 'text', title: 'First', text: 'one\\n\\ntwo\\n\\nthree'}, {id: 'k2', type: 'text', title: 'Second', text: 'four\\n\\nfive'}, {id: 'k3', type: 'text', title: 'Third', text: 'six'}]}; db.services.push(s); db.currentServiceId = s.id; ui.selItemId = null; ui.tab = 'songs'; renderAll(); ${W(300)} document.querySelector('#hmSchedule').focus(); return 1;`);
  const at = () => page.run(`const a = document.activeElement; return [a.dataset.id || a.dataset.i || a.id || a.dataset.song || a.tagName, a.matches(':focus-visible')];`);
  // to the schedule with Tab
  let found = false; for (let i = 0; i < 60 && !found; i++) { await press('Tab'); found = (await at())[0] === 'k1'; } ok(found, 'Tab reaches the schedule'); eq(await at(), ['k1', true], 'with a ring round it');
  await press('ArrowDown'); eq((await at())[0], 'k2', 'the arrows go through the list'); eq((await page.run(`return live.itemId;`)) !== 'k2', true, 'and show nothing'); await press(' '); eq(await page.run(`${W(200)} return [ui.selItemId, live.itemId === 'k2'];`), ['k2', false], 'Space chooses it'); eq((await at())[0], 'k2', 'the focus stays, though the list was drawn again');
  await press('Enter'); eq(await page.run(`${W(200)} return [live.itemId, live.index];`), ['k2', 0], 'Enter shows it'); await press('ArrowUp', { alt: true }); eq(await page.run(`${W(200)} return svc().items.map(i => i.id).join();`), 'k2,k1,k3', 'Alt + ↑ moves it'); eq((await at())[0], 'k2', 'and the focus goes with it');
  await page.run(`document.querySelector('#slides .slide').focus({focusVisible: true}); return 1;`); await press('ArrowRight'); await press(' '); eq(await page.run(`${W(200)} return [live.itemId, live.index];`), ['k2', 1], 'a slide with Space');
  // after a click with the mouse, the keys run the service
  const b = await page.run(`const r = document.querySelector('#svcList .it[data-id=k1]').getBoundingClientRect(); return [r.x + 60, r.y + r.height / 2];`); for (const type of ['mousePressed', 'mouseReleased']) await page.call('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', clickCount: 1 }); await page.run(`goLive('k1', 0); ${W(100)} return 1;`); await press(' '); eq(await page.run(`return [live.itemId, live.index];`), ['k1', 1], 'Space is the next slide after a click'); await press('ArrowRight'); eq(await page.run(`return live.index;`), 2, 'and so is →');
  // songs: Enter adds
  await page.run(`document.querySelector('#libMain tr[data-song]').focus({focusVisible: true}); return 1;`); const n = await page.run(`return svc().items.length;`); await press('Enter'); eq(await page.run(`${W(200)} return svc().items.length;`), n + 1, 'Enter on a song adds it');
  // a dialog
  await page.run(`document.querySelector('#qsBtn').focus({focusVisible: true}); document.querySelector('#hmSchedule').focus({focusVisible: true}); return 1;`); await press('Enter'); await press('ArrowDown'); await press('ArrowDown'); await press('Enter'); const d = await page.run(`${W(300)} const c = document.querySelector('#modal .card'); return [document.querySelector('#modal').classList.contains('open'), c.getAttribute('role'), document.getElementById(c.getAttribute('aria-labelledby')).textContent, c.contains(document.activeElement)];`); eq([d[0], d[1], d[3]], [true, 'dialog', true], 'a button with Enter opens its window, which takes the focus: ' + d[2]);
  let left = false; for (let i = 0; i < 70; i++) { await press('Tab', { shift: i % 9 === 8 }); if (!(await page.run(`return document.querySelector('#modal .card').contains(document.activeElement);`))) left = true; } eq(left, false, 'Tab stays inside'); const live0 = await page.run(`return live.cleared === true;`); await press('Escape'); eq(await page.run(`${W(150)} return [document.querySelector('#modal').classList.contains('open'), document.activeElement.id, live.cleared === true];`), [false, 'hmSchedule', live0], 'Esc closes it, the focus goes back, and the screens are not cleared');
  await press('Escape'); eq(await page.run(`return live.clearText;`), true, 'with no window open Esc clears the screens');
  // help about the part you are in, beside an open window
  const h = await page.run(`openBackups(); ${W(150)} return 1;`) && (await press('F1', { shift: true }), await page.run(`${W(150)} const s = document.querySelector('#helpSide'), a = s.getBoundingClientRect(), b = document.querySelector('#modal .card').getBoundingClientRect(); return [s.classList.contains('open'), /Backup/.test(s.innerText), document.querySelector('#modal').classList.contains('open'), b.right <= a.left + 1];`)); eq(h, [true, true, true, true], 'help at the side, the window still there and not covered'); await press('Escape'); eq(await page.run(`return [document.querySelector('#helpSide').classList.contains('open'), document.querySelector('#modal').classList.contains('open')];`), [false, true], 'Esc closes the help first');
  await page.run(`document.querySelector('#modal').classList.remove('open'); clearAll(); return 1;`);
});

test('1.47: the tabs of the top bar: each button is in its list and does what it did; Esc closes only the list; the keyboard; the red number; volunteer mode has its buttons in the bar', async () => {
  const click = async sel => { const b = await page.run(`const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];`); for (const type of ['mousePressed', 'mouseReleased']) await page.call('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', clickCount: 1 }); await sleep(250); };
  const open = () => page.run(`return [...document.querySelectorAll('.hmenu:popover-open')].map(l => l.id).join();`), dialog = () => page.run(`const m = document.querySelector('#modal'); return m.classList.contains('open') ? document.querySelector('#mTitle').textContent : '';`), shut = () => page.run(`document.querySelector('#modal').classList.remove('open'); return 1;`);
  await page.run(`${volReset} const it = svc().items.find(i => i.type === 'song'); goLive(it.id, 0); ${W(200)} return 1;`);
  const all = await page.run(`return Object.fromEntries([...document.querySelectorAll('.hmenu')].map(l => [l.id, [...l.querySelectorAll('button')].map(b => b.id)]));`);
  eq(all, { hmScheduleL: ['svcNew', 'svcCal', 'svcRen', 'svcSave', 'svcOpen', 'svcPrint', 'svcDel'], hmChecksL: ['sunBtn', 'svcCheck'], hmScreensL: ['displaysBtn', 'layoutsBtn', 'openStream'], hmToolsL: ['remoteBtn', 'importBtn', 'exportBtn', 'settingsBtn'] }, 'what is in each tab');
  // with the mouse: every list opens under its tab, inside the window; another tab or a click elsewhere closes it
  for (const t of Object.keys(all)) { await click('#' + t.slice(0, -1)); eq(await open(), t, 'one list open');
    const g = await page.run(`const L = document.getElementById('${t}'), r = L.getBoundingClientRect(), b = document.getElementById('${t.slice(0, -1)}').getBoundingClientRect(); return [r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, Math.abs(r.left - b.left) < 3, r.top >= b.bottom - 1 && r.top < b.bottom + 12, [...L.querySelectorAll('button')].every(x => x.offsetWidth && x.querySelector('b').textContent.trim())];`); eq(g, [true, true, true, true], 'placed under its tab, with names: ' + t); }
  await click('#hmTools'); eq(await open(), '', 'a second click closes it'); await click('#hmTools'); await click('#svcBox .boxhead > span'); eq(await open(), '', 'a click elsewhere closes it');
  // Esc closes the list and does not clear the screens; the keys go on moving the slides after the mouse
  await click('#hmScreens'); await press('ArrowDown'); eq(await page.run(`return live.index;`), 1, 'with the mouse, ↓ is still the next slide'); eq(await open(), 'hmScreensL', 'and the list stays'); await press('Escape'); eq([await open(), await page.run(`return !!(live.clearText || live.black || live.cleared);`)], ['', false], 'Esc closes the list only'); await press(' '); eq([await open(), await page.run(`return live.index;`)], ['', 2], 'Space is the next slide, not the tab again');
  await press('Escape'); eq(await page.run(`return live.clearText;`), true, 'with no list open Esc clears the screens'); await page.run(`live.clearText = false; broadcast(); return 1;`);
  // what is chosen opens, and the list is gone
  for (const [t, b, re] of [['hmScreens', 'openStream', /Stream overlay/], ['hmScreens', 'displaysBtn', /Displays|screens/i], ['hmTools', 'settingsBtn', /Settings/], ['hmSchedule', 'svcNew', /schedule/i], ['hmChecks', 'svcCheck', /Pre-service check/], ['hmTools', 'remoteBtn', /remote/i]]) { await click('#' + t); await click('#' + b); await sleep(300); ok(re.test(await dialog()), `${b} opens: ${await dialog()}`); eq(await open(), '', 'the list has closed'); await shut(); }
  // the keyboard: ↓ opens and goes through, round the end, Enter chooses, and the dialog gives the focus back to the tab
  await page.run(`document.querySelector('#hmScreens').focus({focusVisible: true}); return 1;`); const at = () => page.run(`return document.activeElement.id;`), i0 = await page.run(`return live.index;`);
  await press('ArrowDown'); eq([await open(), await at()], ['hmScreensL', 'displaysBtn'], '↓ opens it'); await press('ArrowUp'); eq(await at(), 'openStream', 'round the end'); await press('Escape'); eq([await open(), await at()], ['', 'hmScreens'], 'Esc goes back to the tab');
  await press('Enter'); eq(await open(), 'hmScreensL', 'Enter opens it'); await press('ArrowUp'); await press('Enter'); await sleep(400); ok(/Stream overlay/.test(await dialog()), 'Enter chooses'); await press('Escape'); await sleep(150); eq([await dialog(), await at(), await page.run(`return live.index;`)], ['', 'hmScreens', i0], 'the focus is on the tab again, and no slide moved');
  // the red number of the check is on the tab too
  eq(await page.run(`hmBadge(3); const t = document.querySelector('#hmChecks'), r = [t.dataset.n, document.querySelector('#svcCheck').dataset.n, t.getAttribute('aria-label')]; hmBadge(0); return [...r, t.dataset.n === undefined, t.getAttribute('aria-label')];`), ['3', '3', 'Checks: 3 problems to fix', true, null], 'the red number');
  // larger text
  const big = await page.run(`const was = A11Y.text; a11ySet({text: 125}); ${W(300)} document.querySelector('#hmTools').click(); ${W(200)} const r = document.querySelector('#hmToolsL').getBoundingClientRect(), b = document.querySelector('#hmTools').getBoundingClientRect(), x = [uiz() > 1, Math.abs(r.left - b.left) < 4, r.right <= innerWidth, r.top >= b.bottom - 1 && r.top < b.bottom + 14]; document.querySelector('#hmTools').click(); a11ySet({text: was}); return x;`); eq(big, [big[0], true, true, true], 'under its tab with larger text');
  // volunteer mode: no tabs, its buttons in the bar; back in the lists afterwards
  const wasB = await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; return {b: w.getBounds(), max: w.isMaximized()}; })()`), wide = (w, h) => inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; if (w.isMaximized()) w.unmaximize(); w.setContentSize(${w}, ${h}); return 1; })()`);
  await wide(1900, 900); await sleep(500);
  const v = await page.run(`const vis = () => [...document.querySelectorAll('header button')].filter(b => b.offsetWidth).map(b => b.id), out = {}; db.settings.vol = volClean({view: 'classic', perms: {}}); volEnter(true); ${W(300)} out.vol = vis(); out.words = document.querySelector('#sunBtn').innerText.trim(); db.settings.volOn = false; volApply(); ${W(200)} out.back = Object.fromEntries([...document.querySelectorAll('.hmenu')].map(l => [l.id, [...l.querySelectorAll('button')].map(b => b.id)])); out.hr = document.querySelector('#svcDel').previousElementSibling.tagName; out.bar = vis(); ${volReset} return out;`);
  ok(!v.vol.some(x => x.startsWith('hm')) && ['svcPrint', 'svcCheck', 'sunBtn', 'openOut', 'volExit', 'helpBtn'].every(x => v.vol.includes(x)) && !['settingsBtn', 'svcDel', 'openStream', 'importBtn'].some(x => v.vol.includes(x)), 'volunteer mode: ' + v.vol); ok(/Sunday check/.test(v.words), v.words); eq([v.back, v.hr], [all, 'HR'], 'back in their lists, in the same order'); eq(v.bar.filter(x => x !== 'updBtn'), ['hmSchedule', 'hmChecks', 'hmScreens', 'hmTools', 'qsBtn', 'undoB', 'redoB', 'openOut', 'helpBtn'], 'the bar');
  await wide(1100, 700); await sleep(500); const nar = await page.run(`const s = svc(), n = s.name; s.name = 'A very long name for a schedule, with the date and the preacher'; renderHeader(); db.settings.vol = volClean({view: 'classic', perms: {}}); volEnter(true); ${W(400)} const h = document.querySelector('header'), b = document.querySelector('#sunBtn'), r = [h.scrollWidth <= h.clientWidth + 1, b.offsetWidth > 20, b.getAttribute('aria-label')]; s.name = n; renderHeader(); ${volReset} return r;`); eq(nar, [true, true, 'Sunday check'], 'volunteer mode in a narrow window: it fits, and the button keeps its name');
  await inMain(`(() => { const w = process.mainModule.require('./desktop/context').mainWin; w.setBounds(${lit(wasB.b)}); if (${wasB.max}) w.maximize(); return 1; })()`);
  await page.run(`clearAll(); return 1;`);
});

test('1.48: the left box of the library: dragged wider and narrower in every tab, remembered, kept through a small window, double-click puts it back; also with larger text', async () => {
  const at = () => page.run(`const r = s => document.querySelector(s).getBoundingClientRect(), b = r('#libSide'), g = r('#splitL'), m = r('#libMain'); return {w: Math.round(b.width / uiz()), x: g.x + g.width / 2, y: g.y + 60, main: Math.round(m.width / uiz()), in: m.right <= r('#lib').right + 1, page: document.documentElement.scrollWidth <= innerWidth, kept: db.settings.libSideWidth ?? null};`);
  const mouse = (type, x, y, n = 1) => page.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: n });
  const drag = async dx => { const a = await at(); await mouse('mousePressed', a.x, a.y); await mouse('mouseMoved', a.x + dx / 2, a.y); await mouse('mouseMoved', a.x + dx, a.y); await mouse('mouseReleased', a.x + dx, a.y); await sleep(120); return at(); };
  const was = await page.run(`const t = ui.tab; delete db.settings.libSideWidth; window.dispatchEvent(new Event('resize')); return t;`);
  try {
    await page.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(300);
    eq((await at()).w, 250, 'as it was before');
    for (const tab of ['songs', 'bible', 'media', 'pres', 'themes']) { await page.run(`document.querySelector('#libTabs [data-tab=${tab}]').click(); ${W(150)} return 1;`); const a = await at(), b = await drag(40); ok(Math.abs(b.w - a.w - 40) <= 1 && b.in && b.page, `${tab}: 40 wider: ${JSON.stringify([a, b])}`); }
    eq((await at()).w, 450, 'the same width in every tab');
    eq(await page.run(`${W(600)} return [document.body.classList.contains('resizing'), document.querySelector('#splitL').classList.contains('drag'), JSON.parse(localStorage.getItem('sanctuary-db')).settings.libSideWidth];`), [false, false, 450], 'let go, and saved');
    eq((await drag(900)).w, 600, 'no wider than 600'); eq((await drag(-900)).w, 160, 'no narrower than 160');
    await drag(390); await page.call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false }); await sleep(300);
    const s = await at(); ok(s.w < 300 && s.main >= 300 && s.in && s.page, 'a small window: the list on the right keeps its room: ' + JSON.stringify(s)); eq(s.kept, 550, 'what was chosen is kept');
    await page.call('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(300); eq((await at()).w, 550, 'and is back in a large window');
    await page.run(`a11ySet({text: 125}); ${W(300)} return 1;`); const z0 = await at(), z1 = await drag(-100); ok(Math.abs(z0.x - z1.x - 100) < 3 && z1.in, `with larger text it follows the mouse: ${z0.x - z1.x}`); await page.run(`a11ySet({text: 100}); ${W(300)} return 1;`);
    const d = await at(); for (const n of [1, 2]) { await mouse('mousePressed', d.x, d.y, n); await mouse('mouseReleased', d.x, d.y, n); } await sleep(150); const e = await at(); eq([e.w, e.kept], [250, null], 'double-click: as it was');
  } finally { await page.call('Emulation.clearDeviceMetricsOverride'); await page.run(`a11ySet({text: 100}); delete db.settings.libSideWidth; save(); ui.tab = ${lit(was)}; renderLeft(); window.dispatchEvent(new Event('resize')); return 1;`); }
});

// every window of the console, and how to open it
test('accessibility 1.45: the ? in the sound mixer opens help about the mixer', async () => {
  const r = await page.run(`await openMixer(); ${W(300)} const title = document.querySelector('#mTitle').textContent, id = helpForTitle(title), t = HELP.find(x => x[0] === id); document.querySelector('#modal').classList.remove('open');
    return {id, says: /equalizer/i.test(t ? t[2] : '')};`);
  eq(r, { id: 'mixer', says: true }, 'help for the sound mixer');
});
const EVERY_WINDOW = { help: 'openHelp()', displays: 'openDisplays()', manager: 'openDisplayManager()', settings: 'openSettings()', calendar: 'openCalendar()', 'new schedule': 'openNewSchedule()', plan: "openPlan('team')", 'Sunday check': 'openSundayCheck()', mixer: 'openMixer()', cameras: 'openCameras()', overlay: 'openStreamOverlay()', graphics: 'openStreamStudio()', 'OBS wizard': 'openObsWizard()', 'OBS scenes': 'openObsSetup()', backups: 'openBackups()', check: 'openPreflight()', remote: 'openRemote()', volunteer: "openVolunteer(); document.querySelectorAll('#modal details').forEach(d => d.open = true)", guides: 'openGuides()', guide: "guideOpen('obs')", accessibility: 'openAccess()', practise: 'openTraining()', notes: 'editNotes()', search: 'openQuickSearch()', 'song editor': 'editSong(db.songs[0].id)', studio: 'openStudio()', 'layout designer': 'openLayoutDesigner()', 'media chosen': "ui.tab = 'media'; renderAll(); mediaPick(db.media[0].id, true)", 'media file': 'mediaPreview(db.media[0].id)', 'media details': 'editMediaInfo(db.media[0].id)', 'media packs': 'openMediaPacks()', 'media check': 'openMediaCheck()', 'media tags': "mediaBulkTags([db.media[0].id])", 'recycle bin': "await mediaDelete([db.media[0].id], true); ui.mediaF = 'bin'; renderMedia()", 'library check': "undoRedo(-1); ui.mediaF = 'all'; openLibraryCheck()", 'songs chosen': "ui.tab = 'songs'; renderAll(); songPick(db.songs[0].id, true)" };
test('accessibility 1.45: everything has a name, can be reached without a mouse and is readable (4.5:1), in the console and its windows', async () => {
  const bad = []; const look = async (n, js) => { const r = await page.run(`${AUDIT} const shut = () => { for (const s of ['#modal', '#qs', '#editor', '#studio', '#laydes', '#pdes']) document.querySelector(s)?.classList.remove('open'); }; ${js} ${W(350)} return audit();`, 30000); for (const k of ['noName', 'mouseOnly', 'lowContrast']) if (r[k].length) bad.push(`${n}: ${k}: ${r[k].slice(0, 6).join(' | ')}`); };
  // 1.46.1: songs used on several days, so "(2×)" is looked at too (it used to show only when the tests ran past midnight)
  await page.run(`window.auditUse = db.songUse; db.songUse = Object.fromEntries(db.songs.map(s => [s.id, ['2026-01-04', '2026-01-11']])); return 1;`);
  await look('songs used twice', `shut(); ui.tab = 'songs'; renderAll(); if (!document.querySelector('#libMain').textContent.includes('(2×)')) throw Error('no (2×) in the list');`);
  await page.run(`db.songUse = window.auditUse; delete window.auditUse; renderAll(); return 1;`);
  for (const t of ['songs', 'bible', 'media', 'pres', 'themes']) await look(t, `shut(); ui.tab = '${t}'; renderAll();`);
  for (const [n, js] of Object.entries(EVERY_WINDOW)) await look(n, `shut(); await ${js.includes(';') ? `(async () => { ${js}; })()` : js};`);
  // 1.46.1: a saved layout whose picture shows no words is still named
  await look('saved layouts', `shut(); window.auditLayout = slAdd(null, 'Without words').id; await openLayoutDesigner(); LD.tab = 'saved'; ldLeft();`); await page.run(`slRemove(window.auditLayout); delete window.auditLayout; ldLoad(''); return 1;`);
  const id = await pdrun(`const p = await pdCreate(H.deck('Audit', 'Words')); await openPresDesigner(p.id); return p.id;`); await look('presentation designer', ''); await pdrun(`await pdClose?.(); await pdRemove('${id}'); return 1;`).catch(() => 0);
  await look('simple screen', `shut(); ${VOLQ} volEnter(true); volMore(true);`); await look('emergency', `volMore(false); volEmergency(true);`); await look('high contrast', `volEmergency(false); a11ySet({contrast: 'high'});`); await page.run(`${volReset} for (const s of ['#pdes', '#laydes', '#studio', '#editor']) document.querySelector(s)?.classList.remove('open'); return 1;`); await page.run(`SONG_SEL.clear(); MEDIA_SEL.clear(); ui.tab = 'songs'; renderAll(); return 1;`); eq(bad, [], 'names, keyboard and contrast');
});

// 1.46.1: the room Windows leaves on real screens: resolution and Windows' own scaling (100–200%), less the taskbar and the
// title bar. A few that are different enough; SC_ALL_SIZES=1 goes through all twenty-five.
const SIZES = [1280, 720, 1366, 768, 1920, 1080, 2560, 1440, 3840, 2160].flatMap((w, i, a) => i % 2 ? [] : [100, 125, 150, 175, 200].map(z => [w, a[i + 1], z])).filter(([w, , z]) => process.env.SC_ALL_SIZES || ['1280@100', '1280@150', '1280@200', '1366@125', '1920@175', '2560@200', '3840@100'].includes(w + '@' + z));
test('accessibility 1.46.1: on small screens and with Windows at 125–200% nothing is out of reach: the console, every window, the designers, the simple screen and the Production window', async () => {
  const bad = [], shut = `for (const s of ['#modal', '#qs', '#editor', '#studio', '#laydes', '#pdes']) document.querySelector(s)?.classList.remove('open');`, look = async (n, js) => { const r = await page.run(`${REACH} ${js} ${W(120)} return reach();`, 30000); if (r.length) bad.push(`${n}: ${r.length}: ${[...new Set(r)].slice(0, 5).join(' | ')}`); };
  const size = (p, [w, h, z]) => p.call('Emulation.setDeviceMetricsOverride', { width: Math.floor(w / z * 100), height: Math.floor((h - 48 * z / 100 - 31 * z / 100) / z * 100), deviceScaleFactor: z / 100, mobile: false });
  await page.run(`const d = (await camDevices())[0]; db.cameras = ['Wide', 'Pulpit', 'Balcony', 'Piano'].map((name, i) => ({id: 'rc' + i, name, deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []})); live.prod = null; prodCmd({cmd: 'targets', targets: ['stream']}); prodCmd({cmd: 'cut', cam: 'rc0'}); openProduction(); ${W(2500)} return 1;`);
  const pr = await connect(u => u.includes('view=prod')), id = await pdrun(`const p = await pdCreate(H.deck('Sizes', 'Words')); return p.id;`);
  try { for (const S of SIZES) { const at = `${S[0]}×${S[1]} at ${S[2]}%`; await size(page, S); await size(pr, S);
      for (const t of ['songs', 'bible', 'media', 'pres', 'themes']) await look(`${at}, ${t}`, `${shut} ui.tab = '${t}'; renderAll();`);
      for (const [n, js] of Object.entries(EVERY_WINDOW)) await look(`${at}, ${n}`, `${shut} await (async () => { ${js}; })();`);
      await look(`${at}, presentation designer`, `${shut} await openPresDesigner('${id}'); ${W(300)}`); await pdrun(`await pdClose?.(); return 1;`);
      await look(`${at}, simple screen`, `${shut} SONG_SEL.clear(); MEDIA_SEL.clear(); ${VOLQ} volEnter(true); volMore(false);`); await page.run(`${volReset} return 1;`);
      const p = await pr.run(`${REACH} ${W(400)} return reach();`, 30000); if (p.length) bad.push(`${at}, Production: ${p.length}: ${[...new Set(p)].slice(0, 5).join(' | ')}`); } }
  finally { await page.call('Emulation.clearDeviceMetricsOverride'); await pr.call('Emulation.clearDeviceMetricsOverride'); pr.close();
    await page.run(`${shut} winByName['sanctuary-prod'] && winByName['sanctuary-prod'].close(); live.prod = null; db.settings.prod = undefined; live.cams = {}; db.cameras = []; SONG_SEL.clear(); MEDIA_SEL.clear(); ui.tab = 'songs'; ${volReset} renderAll(); save(); broadcast(); return 1;`); await pdrun(`await pdRemove('${id}'); return 1;`).catch(() => 0); }
  eq(bad, [], 'everything can be reached');
  // the smallest size a window may have is never more than its display
  const min = await inMain(`(() => { const {BrowserWindow, screen} = process.mainModule.require('electron'), w = BrowserWindow.getAllWindows().find(x => x.getTitle && x.webContents.getURL().endsWith('index.html')) , a = screen.getDisplayMatching(w.getBounds()).workArea, m = w.getMinimumSize(); return [m[0] <= a.width, m[1] <= a.height, m[0] > 0]; })()`); eq(min, [true, true, true], 'the console fits its display');
});

test('accessibility 1.46: with less motion (also when Windows has animations off) words still fit their boxes, at once', async () => {
  const r = await page.run(`const was = A11Y.motion, one = () => { const b = document.createElement('div'); b.style.cssText = 'position:fixed;left:0;top:0;width:1920px;height:1080px;visibility:hidden'; document.body.append(b); const v = createDeckView(b, {mediaURL: () => null, still: true, noBackground: true}), box = (id, y, size, min) => ({id, type: 'rich', x: 0, y, w: 300, h: 70, rot: 0, opacity: 1, doc: pdDocFromText('Far too many words for a box as small as this one is'), box: {size, minSize: min}});
    v.render({canvas: {w: 1920, h: 1080}, background: {kind: 'none'}, elements: [box('efits001', 0, 80, 8), box('eover001', 200, 80, 60)]}, 'x'); v.refit(); const o = [v.overflow(), v.sizeOf('efits001')]; v.destroy(); b.remove(); return o; };
    try { a11ySet({motion: 'system'}); const a = one(); a11ySet({motion: 'less'}); ${W(100)} return {on: document.documentElement.classList.contains('lessmo'), a, b: one()}; } finally { a11ySet({motion: was}); }`);
  ok(r.on, 'less motion is on'); eq(r.b[0], ['eover001'], 'the one that does not fit'); ok(r.b[1] < 40, 'made smaller: ' + r.b[1]); eq(r.b, r.a, 'the same as with motion');
});

test('accessibility 1.45: larger text keeps the console and its editors whole and exact, stays on this computer, and never reaches the screens', async () => {
  const out = await page.run(`if (!anyScreenOpen()) { openScreens(); ${W(1500)} } return 1;`) && await output(), html = () => out.run(`const s = document.documentElement; return [s.className, getComputedStyle(s).getPropertyValue('--uiz').trim(), getComputedStyle(document.body).zoom, getComputedStyle(s).colorScheme, !!document.querySelector('style[data-hc]')];`), before = await html();
  try { for (const [w, h, z] of [[1280, 720, 125], [1366, 768, 100], [1920, 1080, 150]]) { await page.call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      const f = await page.run(`a11ySet({text: ${z}, contrast: 'high', motion: 'less'}); ${W(300)} const over = s => { const b = document.querySelector(s).getBoundingClientRect(); return b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.left < -1 || b.top < -1; }, bad = []; if (document.scrollingElement.scrollWidth > innerWidth || document.scrollingElement.scrollHeight > innerHeight || over('#right') || over('#lib')) bad.push('console'); for (const [n, f] of Object.entries({help: openHelp, settings: openSettings, displays: openDisplays, manager: openDisplayManager, plan: openPlan, graphics: openStreamStudio, mixer: openMixer})) { document.querySelector('#modal').classList.remove('open'); await f(); ${W(150)} if (over('#modal .card')) bad.push(n); } document.querySelector('#modal').classList.remove('open'); return [bad, +uiz().toFixed(2), localStorage.getItem('sanctuary-db').includes('"motion"')];`, 30000);
      eq(f, [[], Math.min(z / 100, w / 1000, h / 560) === z / 100 ? z / 100 : +Math.min(w / 1000, h / 560).toFixed(2), false], `${w}×${h} at ${z}%`); }
    // the splitter and the designer follow the mouse exactly
    const drag = async (a, b) => { for (const [type, p] of [['mousePressed', a], ['mouseMoved', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]], ['mouseMoved', b], ['mouseReleased', b]]) await page.call('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }); await sleep(120); };
    const s0 = await page.run(`const r = document.querySelector('#splitV').getBoundingClientRect(); return [r.x + r.width / 2, r.y + 200];`); await drag(s0, [s0[0] + 90, s0[1]]); const s1 = await page.run(`const r = document.querySelector('#splitV').getBoundingClientRect(); return r.x + r.width / 2;`); ok(Math.abs(s1 - s0[0] - 90) < 4, `the splitter followed: ${s1 - s0[0]} of 90`);
    const id = await pdrun(`const p = await pdCreate(H.deck('Zoomed', 'Drag me')); await openPresDesigner(p.id); ${W(500)} return p.id;`); const e0 = await page.run(`const e = PD.deck.slides[0].elements[0], b = pdStageBox(), r = document.querySelector('#pdStage .pdStageIn,#pdStage [data-id=tbody01],#pdStage')?.getBoundingClientRect(); return {x: e.x, y: e.y, w: e.w, h: e.h, z: b.r.width / b.w, r: [b.r.left, b.r.top], at: (() => { for (let y = b.r.top + 5; y < b.r.bottom; y += 12) for (let x = b.r.left + 5; x < b.r.right; x += 12) { const t = document.elementFromPoint(x, y); if (t && t.closest('[data-el="tbody01"],[data-id="tbody01"]')) return [x + 24, y + 24]; } return null; })()};`);
    ok(e0.z > 1.3, 'the designer is larger too: ' + e0.z); await page.run(`${W(50)} return 1;`); const P = await page.run(`const s = document.querySelector('#pdStage'); const r = s.getBoundingClientRect(); const a = pdPt({clientX: r.left, clientY: r.top}), b = pdPt({clientX: r.right, clientY: r.bottom}), q = pdStageBox(); return [Math.abs(a.x) < 1, Math.abs(b.x - q.w) < 2, Math.abs(b.y - q.h) < 2];`); eq(P, [true, true, true], 'the mouse and the canvas agree'); await pdrun(`await pdClose?.(); await pdRemove('${id}'); document.querySelector('#pdes').classList.remove('open'); return 1;`).catch(() => 0);
  } finally { await page.call('Emulation.clearDeviceMetricsOverride'); }
  eq(await html(), before, 'the Output has none of it'); ok(!before[0].includes('ctl') && before[1] === '1', 'the Output: ' + before.join()); await page.run(`${volReset} return 1;`); out.close();
});

/* ---- 1.46: the media library ---- */
// pictures made here: a colour each, so each has contents of its own
const MLH = `const ML = {pic: async (col, w = 64, h = 36) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, w, h); return new Promise(r => c.toBlob(r, 'image/png')); },
  put: async (id, col, more = {}, bin) => { const b = typeof col === 'string' ? await ML.pic(col) : col; await idb.put(id, b); db.media.push({id, name: id + '.png', type: 'image', added: Date.now(), ...more}); return b; }, ids: () => [...document.querySelectorAll('#libMain .media .m')].map(e => e.dataset.id), show: async (f = 'all', q = '') => { ui.tab = 'media'; ui.mediaF = f; ui.mediaQ = q; mediaFilterOff(); ui.mediaSort = ''; renderLeft(); await new Promise(r => setTimeout(r, 250)); },
  confirm: async (a, fn) => { const c = window.confirm; let said = ''; window.confirm = t => { said = t; return a; }; try { await fn(); for (let i = 0; i < 60 && !said; i++) await new Promise(r => setTimeout(r, 50)); await new Promise(r => setTimeout(r, 250)); } finally { window.confirm = c; } return said; }, shut: () => $('#modal').classList.remove('open'),
  clean: async () => { ML.shut(); MEDIA_SEL.clear(); for (const id of [...db.media, ...db.audio, ...db.mediaBin].map(m => m.id).filter(id => /^zz/.test(id))) await idb.del(id); db.media = db.media.filter(m => !/^zz/.test(m.id)); db.audio = db.audio.filter(m => !/^zz/.test(m.id)); db.mediaBin = db.mediaBin.filter(m => !/^zz/.test(m.id)); db.mediaCols = []; db.mediaFolders = []; for (const s of db.services) s.items = s.items.filter(i => !/^zz/.test(i.mediaId || '')); save(); ui.mediaQ = ''; ui.mediaF = 'all'; ui.tab = 'songs'; renderAll(); }}; `;
const mlrun = (js, ms) => page.run(MLH + js, ms);

test('media 1.46: folders, collections, tags and favourites for several at once; searching and sorting; cards show small pictures, not the files', async () => {
  try { const r = await mlrun(`await ML.clean(); for (const [i, c] of ['red', 'green', 'blue', 'white'].entries()) await ML.put('zz' + i, c, {name: ['Red snow.png', 'Green hill.png', 'Blue snow.png', 'White.png'][i]}); save(); const out = {}; await ML.show(); for (let i = 0; i < 400 && ['zz0', 'zz1', 'zz2', 'zz3'].some(x => { const e = document.querySelector('[data-id=' + x + '] .vis'); if (!e.style.backgroundImage) e.scrollIntoView(); return !e.style.backgroundImage; }); i++) ${W(50)}
    out.thumb = document.querySelector('[data-id=zz0] .vis').style.backgroundImage.startsWith('url("blob:'); out.info = [mediaInfo('zz0').w, mediaInfo('zz0').h, mediaInfo('zz0').size > 0, mediaInfo('zz0').thumb.size > 0]; out.cache = Object.keys(opMediaCache).filter(k => /^zz/.test(k)).length;
    const box = id => document.querySelector('[data-mck="' + id + '"]').click(); box('zz0'); box('zz2'); out.bar = document.querySelector('#mBulk b').textContent; const live0 = live.bg.mediaId; document.querySelector('[data-id=zz1] .vis').click(); out.pick = [MEDIA_SEL.has('zz1'), live.bg.mediaId === live0]; box('zz1');
    document.querySelector('#mBulk [data-b=folder]').click(); ${W(80)} $('#maIn').value = 'Winter / 2026'; document.querySelector('#modal [data-s]').click(); ${W(150)} out.folder = [mediaItem('zz0').folder, mediaItem('zz2').folder, mediaItem('zz1').folder || ''];
    document.querySelector('#mBulk [data-b=tags]').click(); ${W(80)} $('#btAdd').value = 'Christmas, calm'; document.querySelector('#modal [data-s]').click(); ${W(150)} out.tags = mediaItem('zz2').tags;
    document.querySelector('#mBulk [data-b=col]').click(); ${W(80)} $('#maIn').value = 'Eve'; document.querySelector('#modal [data-s]').click(); ${W(150)} out.col = db.mediaCols.map(c => [c.name, c.ids]); document.querySelector('#mBulk [data-b=fav]').click(); ${W(100)} out.fav = [mediaItem('zz0').fav, mediaItem('zz1').fav || false];
    document.querySelector('[data-mfo="Winter"]').click(); ${W(100)} out.inFolder = ML.ids(); document.querySelector('[data-mfo="Winter"]').click(); document.querySelector('[data-mco]').click(); ${W(100)} out.inCol = ML.ids(); await ML.show('fav'); out.favs = ML.ids(); const q = async t => { await ML.show('all', t); return ML.ids().filter(x => /^zz/.test(x)); };
    out.q = [await q('snow blue'), await q('tag:christmas -red'), await q('folder:winter'), await q('is:unused snow')]; for (let i = 0; i < 40 && out.q[3].length < 2; i++) { ${W(100)} out.q[3] = ML.ids().filter(x => /^zz/.test(x)); } ui.mediaQ = 'png'; ui.mediaSort = 'name'; renderMedia(); ${W(150)} out.sorted = ML.ids().filter(x => /^zz/.test(x));
    ui.mediaFolder = 'Winter'; renderMedia(); mediaFolderMove('Winter', 'Snow'); out.renamed = [mediaItem('zz0').folder, [...db.mediaFolders].sort()]; await ML.show(); ui.drag = {t: 'media', id: 'zz3'}; const d = document.querySelector('[data-mfo="Snow"]'); d.ondrop({preventDefault(){}, stopPropagation(){}}); ui.drag = null; out.dropped = mediaItem('zz3').folder; return out;`, 60000);
    ok(r.thumb, 'the card has its small picture'); eq(r.info, [64, 36, true, true], 'what is known of the file'); eq(r.cache, 0, 'the files themselves are not opened for the cards'); eq(r.bar, '2 chosen'); eq(r.pick, [true, true], 'while choosing, a click chooses: nothing goes on the screens');
    eq(r.folder, ['Winter/2026', 'Winter/2026', ''], 'folder'); eq(r.tags, ['Christmas', 'calm']); eq(r.col, [['Eve', ['zz0', 'zz2']]]); eq(r.fav, [true, false]); eq([r.inFolder, r.inCol, r.favs], [['zz0', 'zz2'], ['zz0', 'zz2'], ['zz0', 'zz2']], 'the folder (with those in it), the collection, the favourites');
    eq(r.q, [['zz2'], ['zz2'], ['zz0', 'zz2'], ['zz0', 'zz2']], 'searches'); eq(r.sorted, ['zz2', 'zz1', 'zz0', 'zz3'], 'by name'); eq(r.renamed, ['Snow/2026', ['Snow/2026']]); eq(r.dropped, 'Snow');
  } finally { await mlrun('await ML.clean(); return 1;'); }
});

test('media 1.46: the recycle bin: what uses a file is named, it goes on working and comes back; nothing still needed is ever deleted by itself', async () => {
  try { const r = await mlrun(`await ML.clean(); await ML.put('zzused', 'red'); await ML.put('zzfree', 'green'); await ML.put('zztpl', 'blue'); await ML.put('zzvol', 'white'); svc().items.push({id: 'zzit', type: 'media', mediaId: 'zzused'}); db.svcTemplates.push({id: 'zzt', name: 'T', items: [{id: 'q1', type: 'song', songId: 'amazing', bgMediaId: 'zztpl'}]}); save(); const out = {}; await ML.show(); const del = id => document.querySelector('[data-del="' + id + '"]').click();
    out.asked = await ML.confirm(true, () => del('zzused')); out.gone = [!mediaItem('zzused'), !!mediaBinned('zzused'), !!(await idb.get('zzused')), svc().items.some(i => i.id === 'zzit')]; out.title = itemTitle(svc().items.find(i => i.id === 'zzit')); out.check = (await preflight(false)).items.filter(x => x.itemId === 'zzit').map(x => x.text); out.askFree = await ML.confirm(true, () => del('zzfree')); out.askTpl = await ML.confirm(true, () => del('zztpl'));
    undoRedo(-1); ${W(150)} out.undone = !!mediaItem('zztpl') && !mediaBinned('zztpl'); undoRedo(1); ${W(150)} for (const b of db.mediaBin) if (/^zz/.test(b.id)) b.at = Date.now() - 40 * 864e5; db.settings.binDays = 0; out.never = await mediaBinSweep(); db.settings.binDays = 30; out.swept = await mediaBinSweep(); out.left = [!!(await idb.get('zzused')), !!(await idb.get('zztpl')), !!(await idb.get('zzfree')), db.mediaBin.map(b => b.id).filter(x => /^zz/.test(x)).sort()];
    const boom = pdDb.tx; pdDb.tx = () => Promise.reject(new Error('no storage')); out.unsure = [await mediaBinSweep(), !!(await idb.get('zzused'))]; pdDb.tx = boom; await ML.show('bin'); ${W(300)} out.row = document.querySelector('[data-use=zzused]').textContent; document.querySelector('[data-back=zzused]').click(); ${W(150)} out.back = [!!mediaItem('zzused'), itemTitle(svc().items.find(i => i.id === 'zzit'))];
    await ML.show('bin'); out.last = await ML.confirm(true, () => document.querySelector('[data-gone=zztpl]').click()); ${W(200)} out.purged = [!!(await idb.get('zztpl')), db.svcTemplates.find(t => t.id === 'zzt').items[0].bgMediaId || '', !!mediaInfo('zztpl').size]; const p = db.settings.volOn; db.svcTemplates = db.svcTemplates.filter(t => t.id !== 'zzt');
    db.settings.vol = {...(db.settings.vol || {}), quick: [{id: 'q', a: 'audio', audioId: 'zzvol'}]}; out.vol = await mediaUses('zzvol'); delete db.settings.vol; save(); return out;`, 60000);
    ok(/used in:\n• a schedule/.test(r.asked) && /recycle bin/.test(r.asked), r.asked); eq(r.gone, [true, true, true, true], 'in the bin; its file and the schedule item stay'); eq(r.title, 'zzused.png (in the recycle bin)'); ok(/recycle bin/.test(r.check.join()), 'the pre-service check says so: ' + r.check); ok(!/used in/.test(r.askFree), r.askFree); ok(/a schedule template/.test(r.askTpl), r.askTpl);
    ok(r.undone, 'Ctrl+Z brings it back'); eq([r.never, r.swept], [0, 1], 'kept for good when asked to; after its days only the one nothing uses goes'); eq(r.left, [true, true, false, ['zztpl', 'zzused']]); eq(r.unsure, [0, true], 'what uses it can’t be read: nothing goes'); eq(r.row, 'a schedule'); eq(r.back, [true, 'zzused.png']); ok(/STILL USED/.test(r.last), r.last); eq(r.purged, [false, '', false], 'deleted for good, on purpose, and taken off where it was'); eq(r.vol, ['a button of the volunteers']);
  } finally { await mlrun(`db.svcTemplates = db.svcTemplates.filter(t => t.id !== 'zzt'); db.settings.binDays = 30; await ML.clean(); return 1;`); }
});

test('media 1.46.1: a file restored, or used again, while the recycle bin is being emptied keeps its contents', async () => {
  try { const r = await mlrun(`await ML.clean(); for (const id of ['zza', 'zzb', 'zzc']) await ML.put(id, 'red'); await mediaDelete(['zza', 'zzb', 'zzc'], true); const out = {}, del = idb.del.bind(idb); let n = 0;
      idb.del = async (id, s) => { n++; if (id === 'zza') { out.half = mediaRestore(['zza']); mediaRestore(['zzb']); } await new Promise(r => setTimeout(r, 60)); return del(id, s); }; try { out.gone = await mediaPurge(['zza', 'zzb', 'zzc']); } finally { idb.del = del; }
      out.left = [!!(await idb.get('zza')), !!(await idb.get('zzb')), !!mediaItem('zzb'), !!mediaItem('zza')]; out.n = n;
      // the sweep: something changes between looking up what uses the files and deleting them
      await ML.put('zzd', 'red'); await mediaDelete(['zzd'], true); for (const b of db.mediaBin) if (b.id === 'zzd') b.at = Date.now() - 40 * 864e5; db.settings.binDays = 30; save(); const look = window.mediaUseIndex, each = pdEachRecord; const get = pdDb.tx; let once = 0; pdDb.tx = async function(...a){ const v = await get.apply(this, a); if (!once++) { svc().items.push({id: 'zzi', type: 'media', mediaId: 'zzd'}); save(); } return v; };
      try { out.swept = await mediaBinSweep(); } finally { pdDb.tx = get; } out.kept = [once > 0, !!(await idb.get('zzd'))]; svc().items = svc().items.filter(i => i.id !== 'zzi'); save(); return out;`, 60000);
    eq([r.half, r.gone, r.n], [0, 2, 2], 'one being deleted is not restored half-way; one restored is not deleted'); eq(r.left, [false, true, true, false]); eq([r.swept, r.kept], [0, [true, true]], 'the library changed: looked up again next time, nothing deleted now');
  } finally { await mlrun(`await ML.clean(); return 1;`); }
});
test('media 1.46: the check finds missing, damaged, double and unused files; the kept copy takes the place of the others, and designed presentations stay whole', async () => {
  try { const r = await pdrun(MLH + `await ML.clean(); const red = await ML.pic('red'); await ML.put('zzA', red, {name: 'First.png', added: 1}); await ML.put('zzB', new Blob([red], {type: 'image/png'}), {name: 'Copy.png', tags: ['keep'], added: 2}); await ML.put('zzC', new Blob([red], {type: 'image/png'}), {name: 'In a deck.png', added: 3}); await ML.put('zzBad', new Blob(['not a picture at all'], {type: 'image/png'})); await ML.put('zzNo', 'pink'); await idb.del('zzNo'); await idb.put('zzLost', await ML.pic('gold'));
    svc().items.push({id: 'zzi', type: 'song', songId: 'amazing', bgMediaId: 'zzB'}); db.themes[0].bg0 = db.themes[0].bg; db.themes[0].bg = {kind: 'image', mediaId: 'zzB'}; const dk = H.deck('Has the copy', 'x'); dk.slides[0].background = {kind: 'image', mediaId: 'zzC', fit: 'cover'}; const p = await pdCreate(dk); save(); const out = {}; await ML.show(); for (let i = 0; i < 400 && ['zzNo', 'zzBad'].some(x => { const c = document.querySelector('[data-id=' + x + ']'), ok = x === 'zzNo' ? !!c.querySelector('.miss') : c.querySelector('.vis').textContent.includes('shown'); if (!ok) c.scrollIntoView(); return !ok; }); i++) ${W(50)} out.card = [document.querySelector('[data-id=zzNo] .miss').innerText.split('\\n')[0], document.querySelector('[data-id=zzBad] .vis').textContent];
    const c = await mediaCheck(), z = l => l.map(m => m.id).filter(x => /^zz/.test(x)).sort(); out.found = [z(c.missing), z(c.bad), c.dups.map(z).filter(g => g.length), z(c.orphans)]; out.unused = z(c.unused); await openMediaCheck(); for (let i = 0; i < 60 && !$('#mkDup'); i++) ${W(100)} out.words = document.querySelector('#modal').innerText.includes('Duplicates'); $('#mkDup').click(); ${W(200)} for (let i = 0; i < 60 && !db.mediaBin.some(b => /^zz/.test(b.id)); i++) ${W(50)}
    const keep = c.dups.find(g => g.some(m => /^zz/.test(m.id)))[0].id; out.keep = keep; out.after = {bg: svc().items.find(i => i.id === 'zzi').bgMediaId, theme: db.themes[0].bg.mediaId, bin: db.mediaBin.map(b => b.id).filter(x => /^zz/.test(x)).sort(), deck: !!mediaItem('zzC'), tags: mediaItem(keep).tags}; ${W(1500)} if ($('#mkOrph')) $('#mkOrph').click(); ${W(200)} out.orphan = (mediaBinned('zzLost') || {}).kind; db.themes[0].bg = db.themes[0].bg0; delete db.themes[0].bg0; await pdRemove(p.id); await H.clean(); return out;`, 90000);
    eq(r.card, ['The file is missing', '⚠ Can’t be shown'], 'the cards say it'); eq(r.found, [['zzNo'], ['zzBad'], [['zzA', 'zzB', 'zzC']], ['zzLost']], 'missing, damaged, the same contents, left over'); ok(r.unused.includes('zzA') && !r.unused.includes('zzB') && !r.unused.includes('zzC'), 'unused: ' + r.unused); ok(r.words, 'the window');
    eq([r.after.bg, r.after.theme], [r.keep, r.keep], 'everything uses the kept one'); eq(r.after.deck, true, 'the copy a designed presentation uses stays'); ok(!r.after.bin.includes('zzC') && !r.after.bin.includes(r.keep), 'in the bin: ' + r.after.bin); ok(r.after.tags.includes('keep'), 'the tags go along'); eq(r.orphan, 'media', 'a left-over file can be looked at before it goes');
  } finally { await mlrun(`await idb.del('zzLost'); svc().items = svc().items.filter(i => i.id !== 'zzi'); await ML.clean(); return 1;`); }
});

test('media 1.46: a collection goes to another computer as one file and comes back once; a damaged or strange file changes nothing; the same file added twice is one', async () => {
  try { const r = await mlrun(`await ML.clean(); await ML.put('zzp', 'red', {name: 'A/B.png', folder: 'Easter', tags: ['one'], licence: 'Ours', designId: 'secret'}); await ML.put('zzq', 'blue', {name: 'Blue.png'}); const wav = new Uint8Array(44 + 800); wav.set(new TextEncoder().encode('RIFF')); const dv = new DataView(wav.buffer); dv.setUint32(4, 836, true); wav.set(new TextEncoder().encode('WAVEfmt '), 8); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); wav.set(new TextEncoder().encode('data'), 36); dv.setUint32(40, 800, true); await idb.put('zzs', new Blob([wav], {type: 'audio/wav'})); db.audio.push({id: 'zzs', name: 'Bell', file: 'bell.wav', dur: .1});
    db.mediaCols = [{id: 'zc', name: 'Sunrise', ids: ['zzp', 'zzs']}]; save(); const out = {}, f = await mediaFileBuild(['zzp', 'zzs', 'nope'], 'Sunrise', db.mediaCols); out.man = [f.man.media, f.man.audio.map(a => a.name), f.man.cols, f.missing.length, Object.values(f.man.blobs).map(b => b.path)]; const file = new File([f.zip], 'sunrise.sancuemedia'), n = () => [db.media.length, db.audio.length].join();
    const n0 = n(), again = mediaFileImport(file); for (let i = 0; i < 60 && !document.querySelector('[name=mfH]'); i++) ${W(50)} out.ask = document.querySelector('#modal').innerText.includes('2 of them are in Media already'); mediaItem('zzp').tags = []; document.querySelector('#modal [data-s]').click(); out.same = (await again).said; out.n1 = n() === n0; out.merged = mediaItem('zzp').tags;
    // on a computer that has none of it
    for (const id of ['zzp', 'zzs']) await idb.del(id); db.media = db.media.filter(m => m.id !== 'zzp'); db.audio = db.audio.filter(m => m.id !== 'zzs'); db.mediaCols = []; await importFiles([file]); ${W(300)} const p = mediaItem('zzp'); out.fresh = [p.name, p.folder, p.tags, p.licence, p.designId || '', db.audio.some(a => a.name === 'Bell'), db.mediaCols.map(c => [c.name, c.ids.length]), (await idb.get('zzp')).type];
    const bad = async (z, name = 'x.sancuemedia') => { const b0 = n(), k0 = (await idb.tx('readonly', s => s.getAllKeys())).length; let e = ''; try { await mediaFileImport(new File([z], name)); } catch (x) { e = x.message; } return [e, n() === b0 && (await idb.tx('readonly', s => s.getAllKeys())).length === k0]; }; const hurt = f.zip.slice(), at = hurt.length - 700; const man = m => zipStore([{name: 'media.json', data: new TextEncoder().encode(JSON.stringify(m))}]);
    { let i = 0; const s = new TextDecoder('latin1').decode(hurt); i = s.indexOf('RIFF'); hurt[i + 100] ^= 255; } out.bad = [await bad(hurt), await bad(man({format: 'x'})), await bad(man({format: 'sanctuarycue-media', version: 9, media: []})), await bad(man({format: 'sanctuarycue-media', version: 1, media: [{id: 'q', name: 'q', type: 'image'}], blobs: {q: {path: '../../q', type: 'image/png'}}})), await bad(new Uint8Array(50))];
    const twin = new File([await idb.get('zzq')], 'Another name.png', {type: 'image/png'}), t0 = n(); await importFiles([twin]); out.twin = n() === t0; await mediaDelete(['zzq'], true); await importFiles([twin]); out.fromBin = [!!mediaItem('zzq'), !mediaBinned('zzq')];
    const saved = []; const real = window.saveFileAs; mediaExportUI(['zzq'], ''); ${W(300)} out.warn = document.querySelector('#modal').innerText.includes('licence'); ML.shut(); return out;`, 60000);
    eq(r.man, [[{id: 'zzp', name: 'A/B.png', type: 'image', licence: 'Ours', tags: ['one'], folder: 'Easter'}], ['Bell'], [{id: 'zc', name: 'Sunrise', ids: ['zzp', 'zzs']}], 1, ['files/A_B.png', 'files/Bell.wav']], 'the list: only what belongs in it'); ok(r.ask, 'asks about what is here already'); eq([r.same, r.n1, r.merged], ['2 already here', true, ['one']], 'nothing twice; its tags come along');
    eq(r.fresh, ['A/B.png', 'Easter', ['one'], 'Ours', '', true, [['Sunrise', 2]], 'image/png'], 'on another computer'); for (const [e, still] of r.bad) ok(e && still, 'refused, and nothing changed: ' + e); ok(/damaged/.test(r.bad[0][0]), r.bad[0][0]); ok(/newer version/.test(r.bad[2][0]), r.bad[2][0]); eq(r.twin, true, 'the same picture under another name'); eq(r.fromBin, [true, true], 'added again: it comes back out of the bin'); ok(r.warn, 'says to look at the licence');
  } finally { await mlrun(`db.audio = db.audio.filter(a => a.name !== 'Bell'); await ML.clean(); return 1;`); }
});

test('media 1.46: 1500 pictures: the library opens and searches quickly, draws a page at a time and lets its small pictures go', async () => {
  try { const r = await mlrun(`await ML.clean(); const b = await ML.pic('teal', 320, 180); await idb.putAll(Array.from({length: 1500}, (x, i) => ({id: 'zz' + i, blob: b}))); for (let i = 0; i < 1500; i++) db.media.push({id: 'zz' + i, name: 'Picture ' + i + (i % 50 ? '' : ' special') + '.png', type: 'image', tags: i % 3 ? [] : ['third'], folder: 'F' + (i % 40)}); save(); const out = {}, t = async fn => { const a = performance.now(); fn(); document.body.offsetHeight; return Math.round(performance.now() - a); };
    ui.tab = 'media'; ui.mediaF = 'all'; ui.mediaQ = ''; mediaFilterOff(); out.open = await t(renderLeft); out.cards = ML.ids().length; ${W(1500)} out.made = [...MI.map.keys()].filter(k => /^zz/.test(k)).length; ui.mediaQ = 'special tag:third'; out.search = await t(renderMediaGrid); out.hits = ML.ids().length; ui.mediaQ = ''; renderMediaGrid(); const P = $('#libMain'); for (let i = 0; i < 6; i++) { P.scrollTop = P.scrollHeight; ${W(250)} } out.more = ML.ids().length; const u = performance.now(); await mediaUseIndex(); out.uses = Math.round(performance.now() - u); out.urls = MI.urls.size; ui.tab = 'songs'; renderLeft(); ui.tab = 'media'; renderLeft(); out.after = MI.urls.size; return out;`, 90000);
    ok(r.open < 1500, `opened in ${r.open} ms`); eq(r.cards >= 100 && r.cards < 260, true, 'a page of cards: ' + r.cards); ok(r.made < 400, 'only those in sight are looked at: ' + r.made); ok(r.search < 700, `searched in ${r.search} ms`); eq(r.hits, 10); ok(r.more > r.cards, 'more as you scroll: ' + r.more); ok(r.uses < 3000, `what uses what in ${r.uses} ms`); ok(r.after <= 130, `small pictures let go: ${r.urls} → ${r.after}`); console.log('      ' + JSON.stringify(r));
  } finally { await mlrun('await ML.clean(); return 1;', 60000); }
});

test('library 1.46: several songs and presentations at once, folders and tags for all of them, songs that come in twice, and the library check', async () => {
  try { const r = await pdrun(MLH + `SONG_SEL.clear(); PRES_SEL.clear(); const out = {}, keep = structuredClone(db.songs), pk = db.presentations.length; db.songs.push({id: 'zs1', title: 'Zebra song', text: '[Verse 1]\\nStripes and grace', author: 'Ann', arrangements: [], lines: ''}, {id: 'zs2', title: 'Zulu hymn', text: 'Far and wide', arrangements: [], lines: ''}); svc().items.push({id: 'zzi1', type: 'song', songId: 'zs1'}); save(); ui.tab = 'songs'; ui.songView = 'all'; ui.songQ = ''; renderLeft(); const rows = () => songShown.filter(x => /^zs/.test(x)); for (const id of ['zs1', 'zs2']) document.querySelector('[data-sck=' + id + ']').click(); out.bar = document.querySelector('#sBulk b').textContent;
    document.querySelector('#sBulk [data-b=tags]').click(); ${W(60)} $('#btAdd').value = 'zoo'; document.querySelector('#modal [data-s]').click(); ${W(100)} out.tags = [song('zs1').tags, song('zs2').tags]; document.querySelector('#sBulk [data-b=fav]').click(); ${W(60)} const q = t => { ui.songQ = t; renderSongTable(); return rows(); }; out.q = [q('tag:zoo'), q('grace stripes'), q('is:fav zulu'), q('"far and wide"'), q('zebra -ann')]; ui.songQ = ''; ui.songView = 't:zoo'; renderSongs(); out.view = rows();
    // coming in: the same, the same title with other words, a new one
    const f = new File([JSON.stringify({format: 'sanctuarycue-songs', version: 1, songs: [{id: 'x1', title: 'zebra song', text: '[Verse 1]\\nStripes and grace'}, {id: 'x2', title: 'Zulu hymn', text: 'Other words', evil: {a: 1}}, {id: 'x3', title: 'Zz new', text: 'New'}]})], 'songs.json'), n0 = db.songs.length, p = importFiles([f]); for (let i = 0; i < 60 && !document.querySelector('[name=scH]'); i++) ${W(50)} out.ask = document.querySelector('#modal').innerText.includes('Zulu hymn'); document.querySelector('[name=scH][value=new]').click(); document.querySelector('#modal [data-s]').click(); await p; ${W(100)} out.songs = [db.songs.length - n0, song('zs2').text, song('zs2').tags, song('zs2').evil || '', db.songs.some(s => s.title === 'Zz new')];
    ui.songView = 'all'; renderSongs(); for (const id of ['zs1', 'zs2']) SONG_SEL.add(id); songPicks(); out.del = await ML.confirm(true, () => document.querySelector('#sBulk [data-b=del]').click()); out.gone = [!song('zs1'), !svc().items.some(i => i.id === 'zzi1')]; undoRedo(-1); ${W(100)} out.back = [!!song('zs1'), svc().items.some(i => i.id === 'zzi1')];
    db.presentations.push({id: 'zp1', title: 'Words one', text: 'Hello there', themeId: ''}); const d = await pdCreate(H.deck('Designed zz', 'body text')); save(); ui.tab = 'pres'; ui.presF = ''; ui.presQ = ''; renderLeft(); for (const id of ['zp1', d.id]) document.querySelector('[data-pck="' + id + '"]').click(); document.querySelector('#pBulk [data-b=folder]').click(); ${W(60)} $('#maIn').value = 'Talks/2026'; document.querySelector('#modal [data-s]').click(); ${W(120)} out.folder = [pres('zp1').folder, pres(d.id).folder]; const grid = () => [...document.querySelectorAll('#libMain [data-p]')].map(e => e.dataset.p); ui.presF = 'f:Talks'; renderPres(); out.inF = grid().length; ui.presF = ''; ui.presQ = 'body designed'; renderPresGrid(); out.found = grid().length === 1; ui.presQ = ''; ui.presSort = 'name'; renderPresGrid(); out.sorted = grid().indexOf(d.id) < grid().indexOf('zp1'); ui.presSort = '';
    ui.tab = 'themes'; ui.themeQ = 'classic'; renderLeft(); out.themes = document.querySelectorAll('#libMain [data-t]').length; ui.themeQ = ''; song('zs1').themeId = 'nothere'; song('zs1').bgMediaId = 'nothere'; save(); openLibraryCheck(); ${W(80)} out.bad = document.querySelector('#modal').innerText.includes('Zebra song'); $('#lcFix').click(); ${W(150)} out.fixed = [song('zs1').themeId, song('zs1').bgMediaId || '', document.querySelector('#mTitle').textContent]; ML.shut();
    await pdRemove(d.id); db.presentations = db.presentations.filter(p => p.id !== 'zp1'); db.songs = keep; svc().items = svc().items.filter(i => i.id !== 'zzi1'); SONG_SEL.clear(); PRES_SEL.clear(); ui.tab = 'songs'; ui.songView = 'all'; save(); renderAll(); await H.clean(); return out;`, 90000);
    eq(r.bar, '2 chosen'); eq(r.tags, [['zoo'], ['zoo']]); eq(r.q, [['zs1', 'zs2'], ['zs1'], ['zs2'], ['zs2'], []], 'searches'); eq(r.view, ['zs1', 'zs2'], 'the tag at the side'); ok(r.ask, 'asks once about other words'); eq(r.songs, [1, 'Other words', ['zoo'], '', true], 'one new, one with the new words and its own tags, one not twice');
    ok(/In 1 schedule/.test(r.del), r.del); eq([r.gone, r.back], [[true, true], [true, true]], 'deleted, and back with Ctrl+Z'); eq([r.folder, r.inF, r.found, r.sorted], [['Talks/2026', 'Talks/2026'], 2, true, true], 'presentations of every kind'); eq(r.themes, 1, 'themes'); eq([r.bad, r.fixed], [true, ['', '', 'Library checked']], 'the check');
  } finally { await page.run(`$('#modal').classList.remove('open'); return 1;`); }
});

test('backups 1.46: earlier versions of a presentation and what is in the recycle bin are in the backup, and come back', async () => {
  const dir = path.join(BKDIR, 'v146'); fs.mkdirSync(dir, {recursive: true});
  const r = await pdrun(MLH + `await ML.clean(); const out = {}, a = await pdCreate(H.deck('Versions', 'one')); await pdPublish(a.id, H.deck('Versions', 'two')); await pdPublish(a.id, H.deck('Versions', 'three')); const {decks} = await pdBackupPayload(); out.vers = decks[a.id].vers.map(v => v.rev); out.text = H.words(decks[a.id].vers.at(-1)); const lib = JSON.parse(JSON.stringify(db)); await pdDb.tx('readwrite', s => { for (const x of [1, 2]) s.delete(a.id + ':v:' + x); }); out.lost = (await pdVersions(a.id)).length;
    const junk = structuredClone(decks); junk[a.id].vers.push({rev: 'x'}, null, 5); const res = await pdReplaceLibrary(migrate(lib), junk); out.problems = res.problems.length; out.back = (await pdVersions(a.id)).map(v => v.rev).sort(); out.now = H.words(PD_PUB.get(a.id)); await pdRemove(a.id); await H.clean(); return out;`, 60000);
  eq(r.vers, [2, 1], 'both earlier versions, the newest first'); ok(/one/.test(r.text), r.text); ok(r.lost < 3, 'gone from this computer'); eq([r.problems, r.back], [0, [1, 2, 3]], 'and back again, without the damaged ones'); ok(/three/.test(r.now), r.now);
});

test('backups 1.46.1: a real backup folder brings back everything 1.41 to 1.46 added: versions, drafts, their pictures, mixer and livestream presets, speakers, plans and tags', async () => {
  const dir = BKDIR2;
  const r = await pdrun(MLH + `await ML.clean(); const out = {}, kept = JSON.stringify(db), root = db.settings.backupRoot, real = window.confirm; window.confirm = () => true;
    const a = await pdCreate(H.deck('Kept', 'one')); await pdPublish(a.id, H.deck('Kept', 'two')); await idb.put('bkdraftpic', await ML.pic('green')); const d = H.deck('Kept', 'a draft'); d.slides[0].elements.push({id: 'epicture', type: 'image', mediaId: 'bkdraftpic', x: 10, y: 10, w: 100, h: 60}); await pdSaveDraft(a.id, d);
    await idb.put('bkmedia', await ML.pic('blue')); db.media.push({id: 'bkmedia', name: 'Sunset', type: 'image', tags: ['advent']});
    await mxDevices(); db.settings.mix = undefined; mixCmd({op: 'add', deviceId: 'desk', label: 'Desk', set: {name: 'Desk'}}); mixPresetSave('Sunday'); streamPresetSave('Whole service'); db.sgSpeakers = sgCleanSpeakers([{id: 'sp1', name: 'Pat Lee', title: 'Pastor'}]);
    const sv = {id: 'bkplan', name: 'Planned', items: [{id: 'bkit', type: 'text', title: 'Welcome', text: 'Hello'}], start: '10:30', plan: planClean({status: 'plan', team: [{id: 't1', role: 'Sound', name: 'Pat', ok: ''}], notes: {tech: 'Doors at ten'}, tasks: [{id: 'k1', t: 'Test the lights', done: true}]})}; db.services.push(sv); save();
    const pick = async () => { const {decks} = await pdBackupPayload(), dk = decks[a.id]; return JSON.stringify([db.mixPresets, db.sgPresets, db.sgSpeakers, db.services.find(x => x.id === 'bkplan'), db.media.find(x => x.id === 'bkmedia'), dk, await Promise.all(['bkmedia', 'bkdraftpic'].map(async i => { const b = await idb.get(i); return b ? [b.type, b.size] : null; }))], (k, v) => k === 'at' && typeof v === 'number' ? undefined : v); };
    const was = await pick(); db.settings.backupRoot = ${JSON.stringify(dir)}; await runBackup(true); const last = JSON.parse(localStorage.getItem(BK_LAST)); out.made = [last.ok, last.missing, last.health];
    // all of it gone from this computer
    await pdRemove(a.id); await H.clean(); db.media = db.media.filter(x => x.id !== 'bkmedia'); await idb.del('bkmedia'); await idb.del('bkdraftpic'); db.mixPresets = []; db.sgPresets = []; db.sgSpeakers = []; db.services = db.services.filter(x => x.id !== 'bkplan'); save();
    out.gone = [await idb.get('bkmedia'), db.mixPresets.length].map(x => x || 0); const list = await host.backupList(${JSON.stringify(dir)}), f = list.find(x => /^library-/.test(x.name)); await restoreFrom(await host.backupRead(${JSON.stringify(dir)}, f.name)); ${W(500)}
    const now = await pick(); out.same = now === was; if (!out.same) { const A = JSON.parse(was), B = JSON.parse(now); out.differs = A.map((x, i) => JSON.stringify(x) === JSON.stringify(B[i]) ? 0 : [i, JSON.stringify(x).slice(0, 300), JSON.stringify(B[i]).slice(0, 300)]).filter(Boolean); }
    window.confirm = real; document.querySelector('#modal').classList.remove('open'); await pdRemove(a.id).catch(() => 0); await H.clean(); await pdReplaceLibrary(migrate(JSON.parse(kept)), {}).catch(() => 0); db.settings.backupRoot = root; save(); renderAll(); return out;`, 90000);
  eq(r.made, [true, 0, 'healthy'], 'a good backup'); eq(r.gone, [0, 0], 'gone from this computer'); ok(r.same, 'all of it back as it was: ' + JSON.stringify(r.differs));
});

test('performance 1.46: video backgrounds make no players in the lists, addresses of files stay bounded but never one that is shown, and the Studio lets its pictures go', async () => {
  try { const r = await mlrun(`await ML.clean(); await importStock(); const out = {}, vid = db.media.find(m => m.type === 'video'), it = svc().items.find(i => i.type === 'song'), was = it.bgMediaId; it.bgMediaId = vid.id; save(); renderAll(); ui.selItemId = it.id; ui.preview = null; renderService(); renderSlides(); const pic = () => { const v = document.querySelector('#slides .slide .vis'); return !!v && v.style.backgroundImage.startsWith('url("blob:'); }; for (let i = 0; i < 100 && !pic(); i++) ${W(50)}
    out.pic = pic(); out.players = document.querySelectorAll('#slides video, #svcList video').length; if (was) it.bgMediaId = was; else delete it.bgMediaId;
    const b = await ML.pic('red'); await idb.putAll(Array.from({length: 260}, (x, i) => ({id: 'zz' + i, blob: b}))); for (let i = 0; i < 260; i++) db.media.push({id: 'zz' + i, name: 'P' + i, type: 'image'}); const im = document.createElement('img'), dv = document.createElement('div'); document.body.append(im, dv); im.src = await opMediaURL('zz0'); dv.style.backgroundImage = 'url("' + await opMediaURL('zz1') + '")'; const third = await opMediaURL('zz2'); for (let i = 3; i < 260; i++) await opMediaURL('zz' + i);
    const works = u => fetch(u).then(r => r.ok).catch(() => false); out.n = Object.keys(opMediaCache).length; out.shown = [await works(im.src), await works(opMediaCache.zz1)]; out.gone = await works(third); out.again = await works(await opMediaURL('zz2')); im.remove(); dv.remove();
    for (let i = 0; i < 20; i++) await dsBitmap('zz' + i); out.bmp = DS_BMP.size; await openStudio(); ${W(200)} DS.dirty = false; await dsClose(); out.closed = DS_BMP.size; for (const id of Object.keys(opMediaCache)) if (/^zz/.test(id)) { URL.revokeObjectURL(opMediaCache[id]); delete opMediaCache[id]; } save(); return out;`, 60000);
    ok(r.pic, 'the slides show the video’s picture'); eq(r.players, 0, 'no video player in the slides or the schedule'); ok(r.n <= 150, 'addresses kept: ' + r.n); eq(r.shown, [true, true], 'what is shown stays'); eq([r.gone, r.again], [false, true], 'the oldest is let go, and there again when asked for'); eq([r.bmp, r.closed], [12, 0], 'decoded pictures of the Studio');
  } finally { await mlrun('await ML.clean(); return 1;'); }
});

test('performance 1.46: a presentation of 500 slides opens, is searched, published and put live without delay, and draws only what is in sight', async () => {
  const r = await pdrun(`const out = {}, t = async (k, fn) => { const a = performance.now(); const v = await fn(); document.body.offsetHeight; out[k] = Math.round(performance.now() - a); return v; }, d = H.deck('Five hundred', 'Slide one'), s0 = d.slides[0]; d.slides = Array.from({length: 500}, (x, i) => { const s = structuredClone(s0); s.id = 'sl' + String(i).padStart(6, '0'); s.elements[0].id = 'el' + String(i).padStart(6, '0'); s.elements[0].doc = pdDocFromText('Slide ' + (i + 1) + ' of many'); return s; });
    const p = await t('create', () => pdCreate(d)); out.slides = PD_PUB.get(p.id).slides.length; const it = {id: 'zz500', type: 'presentation', presId: p.id}; svc().items.push(it); save(); ui.selItemId = it.id; ui.preview = null; await t('list', () => { renderSlides(); }); await t('golive', () => goLive(it.id, 250)); out.live = live.slides[live.index].text; await t('next', () => step(1)); ${W(400)} out.views = PD_VIEWS.size; ui.tab = 'pres'; ui.presQ = 'slide 499 of'; await t('search', () => renderLeft()); out.found = document.querySelectorAll('#libMain [data-p]').length; ui.presQ = '';
    await t('open', () => openPresDesigner(p.id)); ${W(500)} out.thumbs = PD_THUMBS.size; H.edit('Changed words'); await t('publish', () => pdDoPublish()); out.rev = PD_PUB.get(p.id).rev; await pdClose(); clearAll(); svc().items = svc().items.filter(i => i.id !== 'zz500'); await pdRemove(p.id); await H.clean(); ${W(200)} out.left = PD_THUMBS.size; ui.tab = 'songs'; save(); renderAll(); return out;`, 90000);
  console.log('      ' + JSON.stringify(r)); eq(r.slides, 500); ok(/Slide 251 /.test(r.live), r.live); ok(r.views < 60, 'slides drawn: ' + r.views); eq(r.found, 1); ok(r.thumbs < 40, 'pictures in the designer: ' + r.thumbs); eq([r.rev, r.left], [2, 0]); for (const [k, most] of Object.entries({create: 1500, list: 1500, golive: 500, next: 300, search: 800, open: 2500, publish: 2500})) ok(r[k] < most, `${k}: ${r[k]} ms`);
});

test('security 1.46: names, tags, notes and words with HTML in them, in everything a library or an imported file can hold, are shown as text in every window', async () => {
  // every piece of text of the library (but ids, colours, addresses and kinds) becomes one that would make an element, if a window forgot to escape it
  const r = await pdrun(MLH + `const keep = JSON.stringify(db), BAD = '<img src=x data-pwn onerror="window.__pwn=1">"\\'><u data-pwn>x</u>', out = {hits: [], seen: 0}; const NOT = /^(id|kind|type|color|c1|c2|bg|font|deviceId|url|sink|date|time|at|start|from|to|mode|align|valign|pos|anim|ref|book|translation|view|role|status|repeat|freq|a|k|t|x|source|target|display|displayId|size|w|h|ch|preset|lang|style|shape|scene|key|deckGen|dbv|vid|videoId|format|src|day|every|until|days|ends|ticker.*Mode|look|layout)$|Id$|Ids$|Color$|Colour$|Url$|At$/;
    await ML.put('zzh', 'red', {name: 'x', folder: 'x', cat: 'x', tags: ['x'], licence: 'x', fav: true}); db.mediaCols = [{id: 'zc', name: 'x', ids: ['zzh']}]; db.mediaFolders = ['x']; db.mediaBin = [{id: 'zzb', kind: 'media', at: Date.now(), item: {id: 'zzb', name: 'x', type: 'image'}}]; db.people = [{id: 'zp', name: 'x', role: 'x', contact: 'x'}]; svc().plan = {...(svc().plan || {}), notes: 'x', team: [{role: 'x', name: 'x'}], todo: [{id: 'z', text: 'x', done: false}]}; svc().notes = 'x'; svc().items.forEach(i => { i.notes = 'x'; i.plan = {...(i.plan || {}), mins: 3, who: 'x', tech: 'x'}; });
    db.songs.push({id: 'zzs', title: 'x', author: 'x', copyright: 'x', ccli: 'x', number: 'x', text: '[Verse 1]\\nx', tags: ['x'], arrangements: [{id: 'zr', name: 'x', order: ['Verse 1']}], lines: ''}); db.svcTemplates.push({id: 'zt', name: 'x', items: [{id: 'zi', type: 'text', title: 'x', text: 'x'}]}); db.presentations.push({id: 'zzp', title: 'x', text: 'x', folder: 'x', tags: ['x'], themeId: ''}); db.sgPresets = [{id: 'zg', name: 'x', data: {}}]; db.settings.vol = {view: 'simple', quick: [{id: 'zq', a: 'msg', name: 'x', text: 'x'}], call: 'x'}; db.settings.churchName = 'x';
    const walk = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 9) return; for (const k of Object.keys(o)) { const v = o[k]; if (typeof v === 'string') { if (v && !NOT.test(k) && !/^(#|rgb|https?:|blob:|data:)/.test(v) && !(Array.isArray(o) && /^[\\w-]{3,}$/.test(v) && v !== 'x' && d > 6)) o[k] = BAD; } else walk(v, d + 1); } }; for (const k of ['songs', 'presentations', 'services', 'svcTemplates', 'media', 'audio', 'mediaCols', 'mediaFolders', 'mediaBin', 'people', 'sgPresets', 'msgs', 'lts']) walk(db[k]); db.themes.forEach(t => { t.name = BAD; }); walk(db.settings.vol); db.settings.churchName = BAD; for (const s of db.services) s.name = BAD;
    db = migrate(db); out.stays = db.songs.find(s => s.id === 'zzs').title.includes('data-pwn') && db.media.find(m => m.id === 'zzh').tags[0].includes('<'); const wins = ${JSON.stringify(EVERY_WINDOW)}, AF = Object.getPrototypeOf(async function(){}).constructor; const look = async n => { ${W(200)} out.seen++; if (document.body.innerText.includes('data-pwn') || [...document.querySelectorAll('input,textarea')].some(e => e.value.includes('data-pwn'))) out.shown = (out.shown || 0) + 1; if (document.querySelector('[data-pwn]') || window.__pwn) { out.hits.push(n + ': ' + (document.querySelector('[data-pwn]')?.parentElement?.outerHTML || '').slice(0, 160)); document.querySelectorAll('[data-pwn]').forEach(e => e.remove()); window.__pwn = 0; } };
    const shut = () => { for (const s of ['#modal', '#qs', '#editor', '#studio', '#laydes', '#pdes']) document.querySelector(s)?.classList.remove('open'); }; { const d = document.createElement('div'); d.innerHTML = BAD; document.body.append(d); await look('planted'); d.remove(); out.planted = out.hits.length; out.hits = []; } try { for (const t of ['songs', 'bible', 'media', 'pres', 'themes']) { ui.tab = t; ui.mediaF = 'all'; renderAll(); await look(t); } for (const f of ['fav', 'recent', 'bin', 'audio']) { ui.tab = 'media'; ui.mediaF = f; renderMedia(); await look('media ' + f); } ui.mediaF = 'all'; for (const it of svc().items.slice(0, 4)) { ui.selItemId = it.id; ui.preview = null; renderService(); renderSlides(); await look('slides of ' + it.type); }
      for (const [n, js] of Object.entries({...wins, 'library check': 'openLibraryCheck()', 'song from the list': "ui.tab = 'songs'; ui.preview = {songId: 'zzs'}; renderAll(); editSong('zzs')", 'bad media': "mediaPreview('zzh')", 'bad details': "editMediaInfo('zzh')", 'bad menu': "presMenu('zzp')", simple: 'volEnter(true); volMore(true)', emergency: 'volMore(false); volEmergency(true)'})) { if (n === 'recycle bin') continue; shut(); try { await new AF(js)(); } catch (e) { out.err = (out.err || '') + n + ': ' + e.message + '; '; } await look(n); } for (const [n, f] of [['run sheet', () => runSheetHTML(true, {team: true, notes: true, tech: true, tasks: true, times: true})], ['team plan', () => planOverviewHTML('2000-01-01', '2099-12-31', {songs: true, open: true})], ['volunteer guide', () => quickCardHTML({practise: true})]]) { const h = f(), d = new DOMParser().parseFromString(h, 'text/html'); out.paper = (out.paper || 0) + (h.includes('data-pwn') ? 1 : 0); if (d.querySelector('[data-pwn]')) out.hits.push('printed ' + n); }
      openSearch: { shut(); openQuickSearch(); const q = document.querySelector('#qs input'); if (q) { q.value = 'img'; q.dispatchEvent(new Event('input', {bubbles: true})); await look('search results'); } }
    } finally { volEmergency(false); shut(); db = migrate(JSON.parse(keep)); db.settings.volOn = false; save(); await idb.del('zzh'); ui.tab = 'songs'; ui.preview = null; ui.selItemId = null; volApply(); renderAll(); await H.clean(); } return out;`, 110000);
  ok(r.stays, 'the names are really in the library'); eq(r.err || '', '', 'every window opened'); ok(r.seen > 50, 'windows looked at: ' + r.seen); eq(r.planted, 1, 'one put there on purpose is found'); ok(r.shown > 40, 'windows that showed such a name: ' + r.shown); eq(r.paper, 3, 'the printed pages had such names too'); eq(r.hits, [], 'nothing became an element');
});

test('closing the app saves a backup of the latest changes, and finishes a recording first', async () => {
  await page.run(`db.songs[0].title = 'Saved when closing'; save(); openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(2500)} return 1;`);
  // the designer open with a change made a moment ago: it is in the backup too (1.39.2)
  await pdrun(`const p = await pdCreate(H.deck('Open at closing', 'x')); await openPresDesigner(p.id); return 1;`);
  const rec = await page.run(`const a = await host.recStart(); ${W(2500)} return a;`);
  ok(rec.ok, 'recording before closing: ' + JSON.stringify(rec));
  // the backup is named for the day it is made: closing just after midnight writes a new day's file (CI failed so once)
  const days = () => fs.readdirSync(BKDIR).filter(n => /^library-\d{4}-\d\d-\d\d\.json$/.test(n)).map(n => ({ n, t: fs.statSync(path.join(BKDIR, n)).mtimeMs }));
  const before = Math.max(...days().map(d => d.t));
  await page.run(`H.edit('Typed just before closing'); return 1;`);
  const said = await inMain(`(() => { const w = process.mainModule.require('electron').BrowserWindow.getAllWindows().find(x => /Worship Presentation/.test(x.getTitle())); if (!w) return 'none'; w.close(); return 'ok'; })()`);
  eq(said, 'ok', 'console window found');
  const end = Date.now() + 25000; let txt = '';
  while (Date.now() < end) { await sleep(300); try { const d = days().find(x => x.t > before); if (d) { await sleep(300); txt = fs.readFileSync(path.join(BKDIR, d.n), 'utf8'); if (txt.includes('Saved when closing')) break; } } catch {} }
  ok(txt.includes('Saved when closing'), 'the backup made when closing has the latest change');
  ok(txt.includes('Typed just before closing'), 'and the designer’s last change, as a draft');
  let gone = false; for (let i = 0; i < 40 && !gone; i++) { await sleep(250); gone = !(await targets()).some(x => x.type === 'page' && isMain(x.url)); }
  ok(gone, 'the app closed after the backup');
  const said2 = new RegExp('recording saved: ' + rec.file.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&') + '.*SanctuaryCue was closed'), read = () => fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n');
  let logs = read(); for (let i = 0; i < 20 && !said2.test(logs); i++) { await sleep(250); logs = read(); }   // the window is gone first, then the file is finished (1.46.2)
  ok(/closing: finishing the recording first/.test(logs) && said2.test(logs), 'the recording was finished before closing');
  const f2 = path.join(RECDIR, rec.file); ok(fs.existsSync(f2) && fs.statSync(f2).size > 20000, 'the recording file is there and complete'); if (f2.endsWith('.mp4')) eq(mp4Boxes(f2), 'ftyp,mdat,moov', 'and an ordinary MP4');
});

/* ---------- run ---------- */
let pass = 0, fail = 0;
const [part, parts] = (process.env.E2E_SHARD || '1/1').split('/').map(Number), per = Math.ceil(tests.length / parts);
if (part > 1 && !only.length) await page.run(`openScreens(); ${W(2500)} return 1;`);   // the parts before leave the Output open, and later tests use it
for (const t of tests.slice((part - 1) * per, part * per)) {
  if (only.length && !only.some(o => t.name.toLowerCase().includes(o))) continue;
  const t0 = Date.now();
  try { await t.fn(); pass++; console.log(`  ✓ ${t.name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`); }
  catch (e) { fail++; console.log(`  ✕ ${t.name}\n      ${String(e.message || e).replace(/\n/g, '\n      ')}`); }
  // TRACEPROCS=1: name any of Chromium's helper processes that stopped during each test. The simulated camera's video
  // capture service crashes now and then on this suite (also on 1.36.0); the simulated camera is then gone for the
  // rest of the run, and every later camera test fails with it
  if (process.env.TRACEPROCS) { const g = await inMain(`(() => { const e = process.mainModule.require('electron'); if (!globalThis.__tp) { globalThis.__tp = []; e.app.on('child-process-gone', (_e, d) => globalThis.__tp.push((d.name || d.type) + ':' + d.reason)); } const r = globalThis.__tp.splice(0); return r; })()`).catch(() => []); if (Array.isArray(g) && g.length) console.log('    TRACE gone: ' + g.map(x => String(x).replace(/[\r\n]/g, '').replace(/[^\w .:()-]/g, '?').slice(0, 80)).join(', ')); }
}
console.log(`\n${pass} passed, ${fail} failed`);
try { page.close(); } catch {} stopApp(); await sleep(500);
process.exit(fail ? 1 : 0);
