// Production stress test (1.36): SanctuaryCue running a long, busy service with SIMULATED sources, measured as it goes.
//
//   npm run test:stress                      10 minutes (the default)
//   npm run test:stress -- --minutes 240     a four-hour service
//   npm run test:stress -- --minutes 30 --cameras 4 --clients 8 --out C:\somewhere
//   npm run test:stress -- --minutes 20 --outputs 6   six of the church's own outputs open as well (1.37)
//   npm run test:endurance                   (1.37.2) eight hours with six outputs and --full: a long day of services
//
// Needs FFmpeg (network cameras go through it), as SanctuaryCue does.
// Everything here is simulated: cameras are HTTP picture streams made by this script (plus Chromium's fake camera and
// microphone), remote clients are this script, the low disk is the recording's own limits turned up, and the network
// is switched off inside Chromium. It shows how the software copes; it says nothing about a particular computer's
// cameras, capture cards, displays or network. Nothing outside a temporary profile is touched, and a SanctuaryCue the
// person has open is never used (its own profile, its own ports).
//
// What runs, all at once, for the whole time:
//   a library of 5,000 extra songs and 300 extra pictures; song and Scripture changes every few seconds; a looping
//   motion background on the Output; network cameras (MJPEG over HTTP, received through FFmpeg) and a local one; production
//   cuts and mixes between them; the Stream window recording; remote clients polling and sending commands; and, on
//   their own schedules: the Output window closed and opened again, a camera disconnecting and coming back, a window
//   too busy to draw for 2 s, and near the end, the recording drive "running low" (then recording again).
// Measured every sample: CPU and memory of every process, the main process's JavaScript memory, event-loop delay and
// open timers/connections, each window's JavaScript memory, DOM nodes and event listeners, camera pictures delivered,
// skipped and late, how quickly windows answer camera pictures, remote response times, the recording's size, the number
// of windows and FFmpeg processes. At the end everything is closed, and what is left over is counted.
// The report (stress-report.md and stress-samples.json) says PASS or CHECK for each measure, with its numbers.
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { format } from 'node:util';
import { startFull } from './stress-full.mjs';

const require = createRequire(import.meta.url);
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : def; };
const MINUTES = +arg('minutes', process.env.SANCTUARYCUE_STRESS_MINUTES || 10);
const NCAMS = Math.max(1, Math.min(8, +arg('cameras', 3))), NCLIENTS = Math.max(1, Math.min(20, +arg('clients', 5)));
// --outputs N (1.37): N of the church's own outputs (Display Manager), each in its own process, shown as windows on the
// main display (never put on the computer's other displays); one of them is blocked for 2 s now and then, and the
// console's answer time is measured meanwhile
const NOUTS = Math.max(0, Math.min(32, Math.round(+arg('outputs', 0)) || 0));
const SAMPLE_MS = MINUTES >= 60 ? 60e3 : 15e3;
// --only slides,cams,remote,reopen,unplug,block,lowdisk: just those actions (to find which one a measure follows)
// --snapshots: heap snapshots of the windows at the end, in the results folder (large files)
const SNAPSHOTS = process.argv.includes('--snapshots');
// --no-layouts (1.38): the outputs draw themselves; by default every other output shows a screen layout, and one of
// them is edited and applied again now and then during the run
const LAYOUTS = !process.argv.includes('--no-layouts');
// --layout-video (1.38.2): the audience layout also shows one video twice (one element decodes it, the other draws its
// frames), so the shared-video code runs all through the test; off by default, so runs stay comparable
const LAYVID = LAYOUTS && process.argv.includes('--layout-video');
// --no-presentations (1.39): no designed presentation; by default one of 40 slides (pictures, a muted video background,
// pushes) goes live every few cycles, and now and then is edited in the Presentation Designer and published while live
const DECKS = !process.argv.includes('--no-presentations');
// --livestream (1.46): a livestream's own work as well: a sound mix of three sources, each with equalizer, gate and
// compressor, a limiter on the mix, and the levels moved every cycle; livestream lower thirds, reference, branding,
// standby screens and livestream black in turn; and the Media, Songs and Presentations tabs browsed and searched. Off by
// default, so runs stay comparable with earlier versions
// --full (1.46.1): that, and everything in stress-full.mjs: OBS pages that are slow, freeze or come and go, big videos,
// Privacy Lock, crashes, backups, changes in the big library, the Alternate output and the foldback
const FULL = process.argv.includes('--full'), LIVESTREAM = FULL || process.argv.includes('--livestream');
// --changed 1100 (1.46.1): begin as late in a long day: with that many songs changed since the library was stored whole
const CHANGED = +(process.argv[process.argv.indexOf('--changed') + 1] || 0) * process.argv.includes('--changed');
const ACTIONS = ['slides', 'cams', 'remote', 'reopen', 'unplug', 'block', 'lowdisk', 'outputs', 'layouts', 'decks'];
const ONLY = new Set(String(arg('only', ACTIONS.join(','))).split(',').map(s => s.trim()).filter(a => ACTIONS.includes(a)));
if (!(MINUTES >= 1)) throw new Error('--minutes: at least 1');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(arg('out', path.join(ROOT, 'stress-results')));
const ELECTRON = require('electron');
// Ports that are free now (1.36). Windows reserves some ranges for Hyper-V and WSL (`netsh int ipv4 show
// excludedportrange protocol=tcp`; on the development PC 9359-9558): a DevTools or inspector port picked there can't
// be opened, and the run ended at once with "page not found".
const isFree = p => new Promise(r => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => s.close(() => r(true))); });
async function freePort(lo, hi, also = () => true) { for (let i = 0; i < 300; i++) { const p = lo + Math.floor(Math.random() * (hi - lo)); if (await isFree(p) && await also(p)) return p; } throw new Error(`no free port between ${lo} and ${hi}`); }
const PORT = await freePort(9400, 9800), IPORT = await freePort(9900, 10300);
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'sanctuarycue-stress-'));
const RECDIR = path.join(PROFILE, 'recordings');
const WEB = await freePort(18200, 18800), PIN = '2468';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = ms => `await new Promise(r => setTimeout(r, ${ms}));`;
// one log line per call: line breaks and escape codes in a value (a page's text, a path) can't make lines of their own
const oneLine = v => String(v).replaceAll(String.fromCharCode(27), ' ').replace(/[\r\n]+/g, ' ');
const log = (...a) => console.log(oneLine(format(new Date().toISOString().slice(11, 19), ...a)));
const say = (...a) => console.log(oneLine(format(...a)));   // the same, without the time
fs.writeFileSync(path.join(PROFILE, 'remote.json'), JSON.stringify({ enabled: true, obs: true, api: true, port: WEB, pin: PIN }));
fs.mkdirSync(OUT, { recursive: true });
if (FULL) { fs.mkdirSync(path.join(PROFILE, 'backup')); fs.writeFileSync(path.join(PROFILE, 'backup-folders.json'), JSON.stringify([path.join(PROFILE, 'backup')])); }   // as if chosen in the folder dialog

/* ---------- DevTools client (as in tests/e2e.mjs) ---------- */
async function targets() { try { return await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { return []; } }
async function connect(match, timeout = 30000) {
  const end = Date.now() + timeout; let t;
  while (!(t = (await targets()).find(x => x.type === 'page' && match(x.url)))) { if (Date.now() > end) throw new Error('page not found'); await sleep(250); }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(), errors = [];
  let chunks = null;
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.method === 'HeapProfiler.addHeapSnapshotChunk') { chunks && chunks.push(m.params.chunk); return; }
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' ')); };
  let closed = false; ws.onclose = () => { closed = true; for (const r of pend.values()) r({ result: { exceptionDetails: { text: 'window closed' } } }); pend.clear(); };
  const call = (method, params = {}) => new Promise(r => { if (closed) return r({ result: { exceptionDetails: { text: 'window closed' } } }); const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await call('Runtime.enable'); await call('Performance.enable');
  const run = async (body, timeoutMs = 30000) => {
    const r = await call('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true, timeout: timeoutMs });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description?.split('\n')[0] || r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  // JSHeapUsedSize, Nodes, JSEventListeners, Documents… for this window
  // (after a full garbage collection, so what is counted is what is still kept, not garbage waiting to be collected)
  const metrics = async () => { await call('HeapProfiler.collectGarbage'); const r = await call('Performance.getMetrics'); return Object.fromEntries(((r.result && r.result.metrics) || []).map(m => [m.name, m.value])); };
  // detached DOM nodes still kept (not in any page), counted by kind: a growing count is a leak. DevTools' DOM agent
  // keeps every node it has reported, so it is switched off again at once (left on, it was itself the leak it measured)
  const detached = async () => { await call('DOM.enable'); await call('HeapProfiler.collectGarbage'); const r = await call('DOM.getDetachedDomNodes'); await call('DOM.disable');
    const list = (r.result && r.result.detachedNodes) || [], by = {};
    for (const d of list) { const n = d.treeNode || {}, k = (n.nodeName || '?') + (n.attributes ? (i => i >= 0 ? '.' + n.attributes[i + 1] : '')(n.attributes.indexOf('class')) : '');
      by[k] = (by[k] || 0) + 1 + (d.retainedNodeIds ? d.retainedNodeIds.length : 0); }
    return { trees: list.length, nodes: Object.values(by).reduce((a, b) => a + b, 0), top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 8), error: r.error && r.error.message }; };
  // a heap snapshot of this window (for Chrome DevTools' Memory panel: Load, then search "Detached")
  const snapshot = async file => { chunks = []; await call('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); fs.writeFileSync(file, chunks.join('')); chunks = null; };
  return { run, metrics, detached, snapshot, errors, close: () => { closed = true; ws.close(); }, get closed() { return closed; } };
}
async function inMain(expr) {
  const t = (await (await fetch(`http://127.0.0.1:${IPORT}/json/list`)).json())[0];
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const r = await new Promise(res => { ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) res(m.result?.result?.value); };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } })); });
  ws.close(); return r;
}
const M = m => `process.mainModule.require('./desktop/${m}')`;

/* ---------- simulated sources ---------- */
// A JPEG test card per camera, made without FFmpeg: an uncompressed BMP would do for Chromium, but cameras send JPEG, so
// the page makes one with a canvas once the app is up (see below) and hands it back.
const cams = [];   // {id, server, port, frame, sent, down}
function startCamera(i, frame) {
  const cam = { id: 'st' + i, frame, sent: 0, down: false, conns: new Set() };
  cam.server = http.createServer((req, res) => {
    if (cam.down) { req.socket.destroy(); return; }
    res.writeHead(200, { 'Content-Type': 'image/jpeg' }); cam.conns.add(res);
    const t = setInterval(() => { if (!cam.down) { res.write(cam.frame); cam.sent++; } }, 33);   // 30 pictures a second
    res.on('close', () => { clearInterval(t); cam.conns.delete(res); });
  });
  return new Promise(r => cam.server.listen(0, '127.0.0.1', () => { cam.port = cam.server.address().port; cams.push(cam); r(cam); }));
}
// the camera's cable pulled for `ms`: its connections dropped and new ones refused, then it comes back
function unplug(cam, ms) { cam.down = true; for (const res of cam.conns) res.destroy(); setTimeout(() => { cam.down = false; }, ms); }

// Remote clients: phones polling the state, and one sending commands. Each response time is kept.
const remoteTimes = [], remoteErrors = [];
let stopClients = false;
async function remoteClient(n) {
  while (!stopClients) {
    const t0 = performance.now();
    if (ONLY.has('remote')) try { const r = await fetch(`http://127.0.0.1:${WEB}/api/state?pin=${PIN}`); await r.text(); remoteTimes.push({ t: Date.now(), ms: performance.now() - t0, status: r.status }); if (r.status !== 200) remoteErrors.push(`client ${n}: ${r.status}`); }
    catch (e) { remoteErrors.push(`client ${n}: ${e.message}`); }
    await sleep(1000 + Math.random() * 500);
  }
}

/* ---------- start ---------- */
log(`SanctuaryCue stress test: ${MINUTES} min, ${NCAMS} network cameras + 1 local, ${NCLIENTS} remote clients${NOUTS ? `, ${NOUTS} outputs of the church's own` : ''} (all simulated)`);
const app = spawn(ELECTRON, [ROOT, `--remote-debugging-port=${PORT}`, `--inspect=${IPORT}`, `--user-data-dir=${PROFILE}`, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  { stdio: 'ignore', env: { ...process.env, SANCTUARYCUE_REC_DIR: RECDIR } });
function stopApp() { try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); else app.kill('SIGKILL'); } catch {} }
process.on('exit', () => { stopApp(); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} });
process.on('SIGINT', () => process.exit(130));

const isMain = u => u.startsWith('file:') && u.includes('index.html') && !u.includes('view=');
let page = await connect(isMain, 60000);
// (asked again if the page was still loading: the first start of a new copy is slower)
for (let i = 0; ; i++) try { await page.run(`for (let i = 0; i < 100 && typeof svc !== 'function'; i++) ${W(100)} return 1;`); break; } catch (e) { if (i > 10) throw e; await sleep(1000); }
await sleep(2000);

// The test card for the cameras, as JPEG, drawn by the page
const card = Buffer.from(await page.run(`const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 1280, 720); grd.addColorStop(0, '#203a43'); grd.addColorStop(1, '#c0561e'); g.fillStyle = grd; g.fillRect(0, 0, 1280, 720);
  g.fillStyle = '#fff'; g.font = 'bold 80px sans-serif'; g.fillText('SIMULATED CAMERA', 230, 380);
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8)); return [...new Uint8Array(await b.arrayBuffer())];`));
for (let i = 0; i < NCAMS; i++) await startCamera(i + 1, card);

// The library: 5,000 extra songs and 300 extra pictures (small, made by the page), the sample video, a Scripture item
const setup = await page.run(`const t0 = performance.now(), keep = db.songs;
  const Wd = 'grace love lord holy king glory praise mercy light heart song sing rise faith hope peace joy cross name'.split(' ');
  const line = i => Array.from({length: 7}, (_, k) => Wd[(i * 7 + k * 3) % Wd.length]).join(' ');
  db.songs = [...keep, ...Array.from({length: 5000}, (_, i) => ({id: 'big' + i, number: String(9000 + i), title: 'Stress Song ' + i, author: 'Writer ' + (i % 300), ccli: '', copyright: '', arrangements: [], lines: '',
    text: Array.from({length: 6}, (_, v) => 'Verse ' + (v + 1) + '\\n' + [0, 1, 2, 3].map(k => line(i + v + k)).join('\\n')).join('\\n\\n')}))];
  const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
  for (let i = 0; i < 300; i++) { g.fillStyle = 'hsl(' + (i * 37 % 360) + ',60%,40%)'; g.fillRect(0, 0, 320, 180); g.fillStyle = '#fff'; g.fillText('Picture ' + i, 20, 90);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.7)), id = 'stress-pic-' + i; await idb.put(id, b); db.media.push({id, name: 'Stress picture ' + i + '.jpg', type: 'image'}); }
  await importStock(); const video = db.media.find(x => x.type === 'video');
  // a schedule of songs and Scripture
  const s = svc(), songs = db.songs.filter(x => x.id.startsWith('big')).slice(0, 12);
  for (const so of songs) s.items.push({id: uid(), type: 'song', songId: so.id, title: so.title});
  const kjv = await builtinKJV();
  const refs = [];
  for (const ref of ['John 3:16-18', 'Psalms 23:1-6', 'Romans 8:28-39', 'Isaiah 40:28-31', 'Matthew 5:1-12'])
    try { s.items.push({id: uid(), type: 'scripture', ref, title: ref, translation: 'KJV', verses: localPassage(kjv, ref)}); refs.push(ref); } catch {}
  if (!refs.length) throw new Error('no Scripture passage could be read from the built-in KJV');
  save(); renderAll();
  return {ms: Math.round(performance.now() - t0), songs: db.songs.length, media: db.media.length, items: s.items.length, video: video && video.id, refs};`, 300000);
log(`library: ${setup.songs} songs, ${setup.media} media, ${setup.items} schedule items, Scripture ${setup.refs.join(', ')} (set up in ${setup.ms} ms)`);

// Cameras: the network ones and the fake local one; production cuts between them on the Output and the Stream
await page.run(`const d = (await camDevices())[0];
  db.cameras = [${cams.map(c => `{id: '${c.id}', net: true, name: 'Net ${c.id}', deviceId: 'net:${c.id}', url: 'http://127.0.0.1:${c.port}/cam', user: '', transport: 'tcp', w: 1280, h: 720, fps: 30, presets: []}`).join(',')},
    ...(d ? [{id: 'loc1', name: 'Local', deviceId: d.deviceId, devLabel: d.label, w: 640, h: 360, fps: 30, presets: []}] : [])];
  save(); live.prod = null; prodCmd({cmd: 'targets', targets: ['stream']}); prodCmd({cmd: 'settings', tr: {mode: 'mix', ms: 400}, fallback: {mode: 'backup', backup: 'Local'}});
  openScreens(); ${W(2500)} openProduction(); ${W(1500)} openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); ${W(4000)}
  live.bg = {kind: 'video', mediaId: '${setup.video}', loop: true}; live.clearBg = false; broadcast(); return 1;`, 60000);
// 1.39: a designed presentation in the schedule
const deckItem = DECKS && ONLY.has('decks') ? await page.run(`await (PD_READY || pdLoadAll()); const d = pdFromTemplate('points', {canvas: {w: 1920, h: 1080}, title: 'Stress deck'});
  const M = d.masters[0].id, seen = new Set(pdAllIds(d)), pic = db.media.find(m => m.type === 'image'), vid = db.media.find(m => m.type === 'video');
  for (let i = 0; i < 38; i++) { const s = pdSlideFromMaster(d, M, seen); seen.add(s.id);
    s.elements.forEach(e => { if (e.ph === 'title') e.doc = pdDocFromText('Point ' + (i + 1)); if (e.ph === 'body') e.doc = pdDocFromText('Words for point ' + (i + 1)); });
    if (i % 5 === 1 && pic) s.background = {kind: 'image', mediaId: pic.id, fit: 'cover'}; if (i % 7 === 3 && vid) s.background = {kind: 'video', mediaId: vid.id, fit: 'cover'};
    if (i % 4 === 0) s.transition = {mode: 'slide-left', ms: 500}; d.slides.push(s); }
  const p = await pdCreate(d), it = {id: uid(), type: 'presentation', presId: p.id}; svc().items.push(it); save(); renderAll(); return it.id;`, 60000) : null;
if (deckItem) log('presentation: a designed one of 40 slides in the schedule');
// the church's own outputs (1.37): a mix of the presets, each a window on the main display, in its own process
let outIds = [];
if (NOUTS) {
  outIds = await page.run(`const keys = ['overflow', 'choir', 'livestream', 'nursery', 'lobby', 'pastor', 'fellowship', 'altAudience', 'confidence', 'sanctuary'], ids = [];
    const own = svc().items.find(i => i.type === 'song');
    for (let i = 0; i < ${NOUTS}; i++) { const o = outFromPreset(keys[i % keys.length], db.outputs, structuredClone(FB_PRESETS.preacher.boxes));
      if (o.source === 'own') o.ownItem = own.id; if (o.kind === 'audience' && i % 3 === 0) o.camera = 'main'; o.size = o.kind === 'audience' ? {w: 640, h: 360} : null; db.outputs.push(o); ids.push(o.id); }
    // 1.38: screen layouts on every other output, one per kind of output (a clock and countdown on the pastor's)
    if (${LAYOUTS}) { const tpl = {audience: 't-classic-worship', confidence: 't-pastor-confidence', stream: 't-livestream-lower-third'}, made = {};
      ids.forEach((id, i) => { if (i % 2) return; const o = db.outputs.find(x => x.id === id);
        const l = made[o.kind] ||= (() => { const n = slAdd(slTemplate(tpl[o.kind])); if (o.kind === 'audience') { const vm = ${LAYVID} && db.media.find(m => m.type === 'video'), vids = vm ? [0, 1].map(k => ({id: 'evid' + k, type: 'video', x: 1000 + k * 460, y: 40, w: 440, h: 250, style: {fit: 'cover'}, bind: {mediaId: vm.id, loop: true}})) : [];
          n.draft = {...slWorking(n), elements: [...slWorking(n).elements, {id: 'estress', type: 'text', x: 60, y: 40, w: 900, h: 90, style: {size: 60}, bind: {text: 'Welcome'}}, ...vids.map((e, i) => slCleanEl(e, 90 + i))]}; } slPublish(n); return n; })();
        o.layoutId = l.id; }); }
    save(); syncScreens(); ${W(300)}
    for (const id of ids) { await host.displayAssign(id, 'window'); }
    for (const id of ids) { await openOutputWin(id); ${W(400)} }
    ${W(3000)} return ids;`, 120000);
  log(`outputs: ${outIds.length} opened${LAYOUTS ? ', every other one with a screen layout' : ''}${LAYVID ? ' (the audience layout shows a video twice)' : ''}`);
}
if (LIVESTREAM) { const n = await page.run(`await mxDevices(); const ai = mxInputs(); db.settings.mix = undefined; if (!ai.length) return 0;
    for (const [name, ch] of [['Desk left', 'l'], ['Desk right', 'r']]) mixCmd({op: 'add', deviceId: ai[0].deviceId, label: ai[0].label, set: {name, ch}}); if (ai[1]) mixCmd({op: 'add', deviceId: ai[1].deviceId, label: ai[1].label, set: {name: 'Room microphone'}});
    for (const s of mixCfg().sources) { const set = (field, value) => mixCmd({op: 'set', id: s.id, field, value}); set('eq.b', [{f: 100, g: -3}, {f: 400, g: -2, q: 1}, {f: 2500, g: 3, q: 1}, {f: 8000, g: 1}]); set('eq.on', true); set('gate.th', -50); set('gate.on', true); set('comp.on', true); set('cut', 90); set('delay', 40); }
    mixCmd({op: 'master', field: 'lim.on', value: true}); return mixCfg().sources.length;`, 60000); log(`livestream: a sound mix of ${n} sources with their processing, graphics, and the library browsed`); }
const outsOpen = () => inMain(`(() => process.mainModule.require('electron').BrowserWindow.getAllWindows().filter(w => !w.isDestroyed() && w.webContents.getURL().includes('view=out&id=')).length)()`);
const outWin = {};   // DevTools connections to the outputs, made as needed
// how long the console takes to answer, in ms
const ping = async () => { const t0 = performance.now(); await page.run('return 1;', 10000).catch(() => {}); return Math.round(performance.now() - t0); };
const blockPings = [];
// offline: Chromium's network switched off for every window (cameras and remotes go through the main process)
await inMain(`(() => { process.mainModule.require('electron').session.defaultSession.enableNetworkEmulation({offline: true}); return 1; })()`);
const rec0 = await page.run(`return await host.recStart();`);
log(`recording: ${rec0 && rec0.ok ? 'started' : 'could not start: ' + JSON.stringify(rec0)}`);
for (let i = 0; i < NCLIENTS; i++) remoteClient(i + 1);

/* ---------- the service ---------- */
const samples = [], events = [], start = Date.now(), end = start + MINUTES * 60e3;
const event = (what) => { events.push({ t: Math.round((Date.now() - start) / 1000), what }); };
let output = null, prod = null, stream = null;
const windowOf = async (match) => { try { return await connect(match, 8000); } catch { return null; } };
let full = null;
async function sample() {
  const t = Math.round((Date.now() - start) / 1000);
  const d = await page.run(`return await host.diagInfo();`, 20000).catch(e => ({ error: e.message }));
  const main = await inMain(`(() => { const r = ${M('diagnostics')}.resources(), mu = process.memoryUsage(); return {heap: mu.heapUsed, rss: mu.rss, ext: mu.external, ab: mu.arrayBuffers, res: r, procs: ${M('procs')}.count(),
    camProcs: ${M('netcams')}.summary().filter(n => n.pid).length, convs: ${M('recording')}.converting ? ${M('recording')}.converting() : 0,
    nc: ${M('netcams')}.summary().map(n => ({id: n.id, state: n.state, fps: n.fps, ackMs: n.ackMs, ackMaxMs: n.ackMaxMs, skipped: n.skipped, timeouts: n.timeouts, restarts: n.restarts, waiting: n.waiting, staleAcks: n.staleAcks, gates: n.gates}))}; })()`).catch(() => null);
  if (!output || output.closed) output = await windowOf(u => u.includes('view=output'));
  if (!prod || prod.closed) prod = await windowOf(u => u.includes('view=prod'));
  if (!stream || stream.closed) stream = await windowOf(u => u.includes('view=stream'));
  // nodes/listeners/docs are for the whole renderer process (the screens share the console's); dom: this window's own
  // elements in its document now
  const win = async (w, extra) => { if (!w) return null; try { const m = await w.metrics(); return { heap: m.JSHeapUsedSize, nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents, frames: m.Frames,
    dom: await w.run(`return document.getElementsByTagName('*').length;`, 8000),
    waiters: await w.run(`return typeof camWaiters === 'undefined' ? null : camWaiters.size;`, 8000), ...(extra ? await w.run(extra, 8000) : {}) }; } catch { return null; } };
  const feeds = `return {feeds: typeof netFeeds === 'undefined' ? {} : Object.fromEntries([...netFeeds.entries()].map(([k, v]) => [k, v.frames]))};`;
  // (the simulated microphone beeps about once a second, so the mix is listened to for 2.5 s)
  const ctl = await win(page, `let snd = null; if (${LIVESTREAM}) for (let i = 0; i < 25; i++) { const b = diag.meters && diag.meters.bus && diag.meters.bus.stream; if (b) snd = Math.max(snd ?? -99, b.l, b.r); ${W(100)} }
    return {pd: typeof PD_VIEWS === 'undefined' ? null : PD_VIEWS.size, urls: typeof opMediaCache === 'undefined' ? null : Object.keys(opMediaCache).length + Object.keys(MI_PICS).length + MI.urls.size, snd};`);
  const out = await win(output, `const v = [...document.querySelectorAll('video')].find(v => v.src && !v.paused); return {bgTime: v ? v.currentTime : -1, pd: typeof PD_VIEWS === 'undefined' ? null : PD_VIEWS.size, pdBg: !!document.querySelector('.pdlayer') && !document.querySelector('.pdbg video')};`);
  const pr = await win(prod, feeds);   // the Production window shows every camera
  const top = `const c = {}; for (const e of document.getElementsByTagName('*')) c[e.tagName] = (c[e.tagName] || 0) + 1; return {top: Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5)};`;
  const sw = await win(stream, top);
  for (const [w, m] of [[page, ctl], [output, out], [prod, pr], [stream, sw]]) if (w && m) try { m.detached = await w.detached(); } catch {}
  // the church's own outputs: how many are open, and each one's JavaScript memory and elements
  let outs = null;
  // 1.38.2: and the layout views drawn in them: views, elements, videos decoding, copies drawing a shared video, frame
  // callbacks and timers waiting (slViewStats in render.js)
  const layStats = `return typeof slViewStats === 'function' ? {lay: slViewStats()} : {};`;
  if (NOUTS) { outs = { open: await outsOpen(), heap: 0, dom: 0, measured: 0, lay: {views: 0, nodes: 0, videos: 0, mirrors: 0, callbacks: 0, timers: 0} };
    for (const id of outIds) { if (!outWin[id] || outWin[id].closed) outWin[id] = await windowOf(u => u.includes('id=' + id));
      const m = await win(outWin[id], layStats); if (m) { outs.heap += m.heap; outs.dom += m.dom; outs.measured++; if (m.lay) for (const k in outs.lay) outs.lay[k] += m.lay[k] || 0; } } }
  const rt = remoteTimes.splice(0), ms = rt.map(x => x.ms).sort((a, b) => a - b), q = p => ms.length ? Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * p))]) : null;
  const s = { t, cpu: d && d.cpu, cpus: d && d.cpus, mem: d && d.mem, windows: d && d.windows, loop: d && d.main && d.main.loop, rec: d && d.rec && { on: d.rec.on, bytes: d.rec.bytes },
    main, ctl, out, prod: pr, stream: sw, outs, remote: { n: ms.length, p50: q(0.5), p95: q(0.95), max: ms.length ? Math.round(ms.at(-1)) : null },
    camSent: Object.fromEntries(cams.map(c => [c.id, c.sent])), procs: d && d.procs && d.procs.map(p => ({ name: p.name, cpu: Math.round(p.cpu * 10) / 10, mb: Math.round(p.mem / 1048576) })) };
  if (full) s.full = await full.sample().catch(e => { event('measuring failed: ' + e.message); return null; });
  samples.push(s);
  try { fs.writeFileSync(path.join(OUT, 'stress-samples-running.json'), JSON.stringify({ minutes: MINUTES, samples, events })); } catch {}
  log(`t=${t}s cpu ${s.cpu != null ? (s.cpu / (s.cpus || 1)).toFixed(1) : '?'}% of the computer · mem ${s.mem ? Math.round(s.mem / 1048576) : '?'} MB · main heap ${main ? Math.round(main.heap / 1048576) : '?'} MB · loop p99 ${s.loop ? s.loop.p99Ms : '?'} ms · timers ${main ? main.res.timers : '?'} · nodes ${ctl ? ctl.nodes : '?'} (console ${ctl ? ctl.dom : '?'}, output ${out ? out.dom : '-'}, prod ${pr ? pr.dom : '-'}, stream ${sw ? sw.dom : '-'}) · camera pictures waiting ${[ctl, out, pr, sw].map(w => w ? w.waiters : '-').join('/')} · detached ${[ctl, out, pr, sw].map(w => w && w.detached ? w.detached.nodes : '-').join('/')} · listeners ${ctl ? ctl.listeners : '?'} · windows ${s.windows} · ffmpeg ${main ? main.procs : '?'} · remote p95 ${s.remote.p95} ms · rec ${s.rec && s.rec.on ? Math.round(s.rec.bytes / 1048576) + ' MB' : 'off'}`);
}

if (FULL) { full = await startFull({ page, inMain, WEB, PROFILE, event, outIds, windowOf, stopped: () => stopClients }); log('full: OBS pages, protection, crashes, backups, the Alternate output and the foldback as well'); }
if (CHANGED) { await page.run(`for (let i = 0; i < ${CHANGED}; i++) { db.songs[1000 + i].title += ' ~'; save(); saveFlush(); if (i % 5 === 0) await new Promise(r => setTimeout(r, 1)); } return 1;`, 300000); log(`library: ${CHANGED} songs changed already`); }
let cycle = 0, lowDiskDone = false, nextSample = Date.now() + 5000;
const songItems = await page.run(`return svc().items.filter(i => i.type === 'song').map(i => i.id);`);
const scriptItems = await page.run(`return svc().items.filter(i => i.type === 'scripture').map(i => i.id);`);
try {
  while (Date.now() < end) {
    cycle++;
    // songs and Scripture: a new item, then through its slides
    const item = cycle % 3 === 0 ? scriptItems[cycle % scriptItems.length] : songItems[cycle % songItems.length];
    if (ONLY.has('slides')) await page.run(`goLive('${item}', 0); for (let k = 0; k < 3; k++) { ${W(700)} handleKey(new KeyboardEvent('keydown', {key: 'ArrowRight'})); } return 1;`).catch(e => event('slide change failed: ' + e.message));
    // 1.39: the designed presentation live now and then; every 20 cycles edited in the designer and published while live
    if (deckItem && cycle % 4 === 2) await page.run(`goLive('${deckItem}', ${(cycle * 7) % 36}); for (let k = 0; k < 3; k++) { ${W(600)} handleKey(new KeyboardEvent('keydown', {key: 'ArrowRight'})); } return 1;`).catch(e => event('presentation slide change failed: ' + e.message));
    if (deckItem && cycle % 20 === 11) await page.run(`const it = findItem('${deckItem}'); await openPresDesigner(it.presId); ${W(800)}
      const s = PD.deck.slides[${cycle} % PD.deck.slides.length]; pdGoSlide(s.id); ${W(300)} const e = pdResolved().elements.find(x => x.ph === 'title');
      if (e) pdSetEl([e.id], x => { x.y = 100 + (${cycle} % 5) * 10; }, 'stress'); await pdSaveNow(); await pdPublish(PD.id, PD.deck); await pdClose(); ${W(300)} return 1;`, 60000).catch(e => event('presentation edit failed: ' + e.message));
    if (LIVESTREAM) await page.run(`const c = ${cycle}, S = mixCfg().sources, s = S[c % Math.max(1, S.length)]; if (s) { mixCmd({op: 'set', id: s.id, field: 'gain', value: -(c % 7)}); mixCmd({op: 'set', id: s.id, field: 'pan', value: (c % 5) * 20 - 40}); }
      if (c % 3 === 0) sltShow('Speaker ' + c, 'Guest', 4); if (c % 5 === 0) streamRef(c % 10 === 0); if (c % 7 === 0) streamBrand(c % 14 === 0); if (c % 8 === 0) { streamScreen('standby', true); ${W(1200)} streamScreen('standby', false); } if (c % 11 === 0) { streamBlack(true); ${W(600)} streamBlack(false); }
      if (c % 4 === 1) { ui.tab = ['media', 'songs', 'pres', 'themes'][(c >> 2) % 4]; ui.mediaQ = c % 8 === 1 ? 'picture ' + (c % 9) : ''; ui.mediaF = 'all'; renderLeft(); ${W(500)} $('#libMain').scrollTop = 1e6; } return 1;`, 30000).catch(e => event('livestream step failed: ' + e.message));
    if (full) await full.step(cycle).catch(e => event('full step failed: ' + e.message));
    // production: cut or mix to another camera
    if (ONLY.has('cams')) await page.run(`const ids = db.cameras.map(c => c.id); prodCmd({cmd: ${cycle % 2 ? "'cut'" : "'auto'"}, cam: ids[${cycle} % ids.length]}); return 1;`).catch(e => event('camera change failed: ' + e.message));
    // a remote command (as a Stream Deck would send)
    try { const r = await fetch(`http://127.0.0.1:${WEB}/api/${cycle % 2 ? 'next' : 'prev'}?pin=${PIN}`); if (r.status !== 200) remoteErrors.push('command ' + r.status); } catch (e) { remoteErrors.push('command ' + e.message); }
    // the Output window closed and opened again
    if (ONLY.has('reopen') && cycle % 12 === 0) { event('Output window closed and opened again'); await page.run(`closeScreen('output'); ${W(1500)} openScreen('output'); ${W(2500)} return 1;`).catch(e => event('reopen failed: ' + e.message)); output = null; }
    // a camera's cable pulled for 8 s
    if (ONLY.has('unplug') && cycle % 15 === 0) { const c = cams[cycle % cams.length]; event(`camera ${c.id} disconnected for 8 s`); unplug(c, 8000); }
    // a window too busy to draw for 2 s (the Output, then the Production window)
    if (ONLY.has('block') && cycle % 9 === 0) { const w = cycle % 18 === 0 ? prod : output; if (w && !w.closed) { event(`${w === prod ? 'Production' : 'Output'} window blocked for 2 s`); await w.run(`const t = Date.now(); while (Date.now() - t < 2000) {} return 1;`).catch(() => {}); } }
    // one of the church's own outputs too busy to draw for 2 s, while the console's answer time is measured
    if (NOUTS && ONLY.has('outputs') && cycle % 9 === 4) { const id = outIds[cycle % outIds.length];
      if (!outWin[id] || outWin[id].closed) outWin[id] = await windowOf(u => u.includes('id=' + id));
      if (outWin[id]) { event(`output ${id} blocked for 2 s`); const busy = outWin[id].run(`const t = Date.now(); while (Date.now() - t < 2000) {} return 1;`, 10000).catch(() => {});
        await sleep(300); const p = [await ping(), (await sleep(500), await ping()), (await sleep(500), await ping())]; await busy; blockPings.push(Math.max(...p)); } }
    // 1.38: a screen layout edited and applied while the outputs show it (the draft, then Apply to Live)
    if (NOUTS && LAYOUTS && ONLY.has('layouts') && cycle % 10 === 7) await page.run(`const l = (db.screenLayouts || []).find(x => slWorking(x).elements.some(e => e.id === 'estress')); if (!l) return 0;
      const d = slEnsureDraft(l), e = d.elements.find(x => x.id === 'estress'); e.bind.text = 'Welcome ' + ${cycle}; e.x = 60 + (${cycle} % 5) * 20; slApply(l); return 1;`).catch(e => event('layout apply failed: ' + e.message));
    // near the end, once: the recording drive running low (the recording's own limits), then recording again
    if (ONLY.has('lowdisk') && !lowDiskDone && Date.now() > end - Math.min(4, MINUTES / 3) * 60e3) {
      lowDiskDone = true; event('recording drive low (simulated)');
      // the limits are kept and put back inside the main process: no values travel back into code
      const L = `${M('recording')}.LIMITS`;
      await inMain(`(() => { globalThis.__stressLimits = {...${L}}; Object.assign(${L}, {stopFreeMB: 1e12, checkMs: 1500}); return 1; })()`);
      const st = await page.run(`let s; for (let i = 0; i < 30; i++) { ${W(1000)} s = await host.recState(); if (!s.on) break; } return s;`, 60000);
      event(`recording after low disk: ${st.on ? 'STILL ON' : 'stopped: ' + (st.last && st.last.why)}, file kept ${st.last ? Math.round(st.last.bytes / 1048576) + ' MB' : 'none'}`);
      await inMain(`(() => { Object.assign(${L}, globalThis.__stressLimits); delete globalThis.__stressLimits; return 1; })()`);
      const again = await page.run(`return await host.recStart();`); event(`recording again: ${again && again.ok ? 'ok' : JSON.stringify(again)}`);
    }
    if (Date.now() >= nextSample) { await sample(); nextSample = Date.now() + SAMPLE_MS; }
    await sleep(1500);
  }
  await sample();
  if (SNAPSHOTS) for (const [name, w] of [['console', page], ['output', output], ['production', prod], ['stream', stream]]) if (w && !w.closed) {
    const f = path.join(OUT, `heap-${name}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.heapsnapshot`);
    try { await w.snapshot(f); log(`heap snapshot: ${f}`); } catch (e) { log(`heap snapshot of ${name} failed: ${e.message}`); } }
} catch (e) { event('STOPPED: ' + e.stack); console.error(e); }

/* ---------- the end: close everything, count what is left ---------- */
stopClients = true;
const fullEnd = full ? await full.finish() : null;
const recEnd = await page.run(`return await host.recStop();`).catch(e => ({ error: e.message }));
await sleep(3000);
await page.run(`${FULL ? "closeScreen('alt'); closeScreen('foldback'); " : ''}closeScreens(); winByName['sanctuary-stream'] && winByName['sanctuary-stream'].close(); winByName['sanctuary-prod'] && winByName['sanctuary-prod'].close();
  for (const w of outWins) try { w.close(); } catch {} db.cameras = []; save(); broadcast(); return 1;`).catch(() => {});
// network cameras stop 5 s after the last picture lets go (pictures are let go within about 4 s): wait up to 30 s
const closedAt = Date.now(); let left;
for (;;) {
  await sleep(1000);
  left = (await inMain(`(() => { const e = process.mainModule.require('electron'); return {windows: e.BrowserWindow.getAllWindows().length, procs: ${M('procs')}.count(), res: ${M('diagnostics')}.resources(),
    nc: ${M('netcams')}.summary().map(n => ({id: n.id, pid: n.pid, shownIn: n.shownIn})), heap: process.memoryUsage().heapUsed}; })()`)) || { windows: -1, procs: -1, res: { timers: -1, sockets: -1, total: -1 }, nc: [], heap: 0 };
  if ((left.nc.every(n => !n.pid && !n.shownIn) && left.procs === 0) || Date.now() - closedAt > 30000) break;
}
left.releasedIn = Math.round((Date.now() - closedAt) / 1000);
const recFiles = fs.existsSync(RECDIR) ? fs.readdirSync(RECDIR).map(f => ({ f, mb: Math.round(fs.statSync(path.join(RECDIR, f)).size / 1048576) })) : [];
const logs = fs.existsSync(path.join(PROFILE, 'logs')) ? fs.readdirSync(path.join(PROFILE, 'logs')).map(f => fs.readFileSync(path.join(PROFILE, 'logs', f), 'utf8')).join('\n') : '';
// (an output crashed on purpose is an error in the log, once each time; anything else counts)
let onPurpose = full ? full.R.crashes : 0;
const errLines = logs.split('\n').filter(l => /\bERROR\b/.test(l)).filter(l => !(onPurpose > 0 && /stopped \((crashed|killed)\): reloading it/.test(l) && onPurpose--));
for (const c of cams) { c.server.closeAllConnections(); c.server.close(); }

/* ---------- the report ---------- */
const S = samples.filter(s => s.main), warm = S.filter(s => s.t >= Math.min(120, MINUTES * 60 / 4));
const slope = (pts) => { if (pts.length < 3) return 0; const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
  const num = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0), den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0); return den ? num / den : 0; };
const perHour = (get) => slope(warm.map(s => [s.t / 3600, get(s)]).filter(p => p[1] != null && Number.isFinite(p[1])));
// steady: rising slower than `limit` an hour, or, in a short run where an hourly rate means little, by less in all than
// ten minutes at that rate (a real leak, like the camera pictures' in 1.36, fails both)
const warmHours = warm.length > 1 ? (warm.at(-1).t - warm[0].t) / 3600 : 0;
const steady = (get, limit) => { const r = perHour(get); return r < limit || r * warmHours < limit / 6; };
const MB = 1048576, r1 = v => Math.round(v * 10) / 10;
const max = (get) => Math.max(...S.map(get).filter(Number.isFinite)), avg = (get) => { const v = S.map(get).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
// pictures drawn in the Production window between the first and last samples that have the camera (the window is the
// same one all along: it is never closed by the test), against what the camera sent meanwhile
const feedDelta = id => { const has = s => s.prod && s.prod.feeds && s.prod.feeds[id] != null, a = S.find(has), b = [...S].reverse().find(has);
  return a && b && a !== b ? { shown: b.prod.feeds[id] - a.prod.feeds[id], sent: b.camSent[id] - a.camSent[id] } : null; };
const ncLast = S.at(-1) && S.at(-1).main.nc || [];
// (1.39: a designed slide with its own picture or colour background is not the motion background, so not counted)
const bgTimes = S.filter(s => !(s.out && s.out.pdBg)).map(s => s.out && s.out.bgTime).filter(v => v != null), bgDeck = S.filter(s => s.out && s.out.pdBg).length;
const checks = [];
// pass: true, false, or null for a measure this run did not exercise (--only)
const check = (name, pass, detail) => checks.push({ name, pass: pass === null ? null : !!pass, detail });
const dur = S.length ? S.at(-1).t : 0;
check('ran for the time asked', dur >= MINUTES * 60 - 90, `${Math.round(dur / 60)} of ${MINUTES} min, ${cycle} cycles, ${S.length} samples`);
check('main process JavaScript memory steady', steady(s => s.main.heap / MB, 30), `${r1(perHour(s => s.main.heap / MB))} MB an hour after warm-up (from ${Math.round(S[0]?.main.heap / MB)} to ${Math.round(S.at(-1)?.main.heap / MB)} MB, most ${Math.round(max(s => s.main.heap / MB))} MB)`);
check('console window memory steady', steady(s => s.ctl && s.ctl.heap / MB, 60), `${r1(perHour(s => s.ctl && s.ctl.heap / MB))} MB an hour after warm-up (most ${Math.round(max(s => s.ctl && s.ctl.heap / MB))} MB)`);
check('Production window memory steady', steady(s => s.prod && s.prod.heap / MB, 60), `${r1(perHour(s => s.prod && s.prod.heap / MB))} MB an hour after warm-up`);
check('all of SanctuaryCue\'s memory steady', steady(s => s.mem / MB, 200), `${r1(perHour(s => s.mem / MB))} MB an hour after warm-up (from ${Math.round(S[0]?.mem / MB)} to ${Math.round(S.at(-1)?.mem / MB)} MB in all processes)`);
check('event listeners do not pile up (console)', steady(s => s.ctl && s.ctl.listeners, 200), `${Math.round(perHour(s => s.ctl && s.ctl.listeners))} an hour (from ${S[0]?.ctl?.listeners} to ${S.at(-1)?.ctl?.listeners})`);
check('event listeners do not pile up (Production)', steady(s => s.prod && s.prod.listeners, 200), `${Math.round(perHour(s => s.prod && s.prod.listeners))} an hour (from ${S.find(s => s.prod)?.prod.listeners} to ${[...S].reverse().find(s => s.prod)?.prod.listeners})`);
check('DOM nodes do not pile up (console)', steady(s => s.ctl && s.ctl.nodes, 2000), `${Math.round(perHour(s => s.ctl && s.ctl.nodes))} an hour (from ${S[0]?.ctl?.nodes} to ${S.at(-1)?.ctl?.nodes})`);
check('main process timers do not pile up', steady(s => s.main.res.timers, 20), `${r1(perHour(s => s.main.res.timers))} an hour (from ${S[0]?.main.res.timers} to ${S.at(-1)?.main.res.timers}; most ${max(s => s.main.res.timers)})`);
check('main process answers quickly', max(s => s.loop ? s.loop.p99Ms : NaN) < 200, `event-loop delay p99 at most ${max(s => s.loop ? s.loop.p99Ms : NaN)} ms, longest single wait ${max(s => s.loop ? s.loop.maxMs : NaN)} ms`);
// (no timings at all: the remote clients were not exercised, which is not a pass)
check('remote clients answered', !S.some(s => s.remote.n) ? (remoteErrors.length ? false : null) : !remoteErrors.length && max(s => s.remote.p95 ?? NaN) < 500, `p95 at most ${max(s => s.remote.p95 ?? NaN)} ms, slowest ${max(s => s.remote.max ?? NaN)} ms, ${remoteErrors.length} errors${remoteErrors.length ? ': ' + [...new Set(remoteErrors)].slice(0, 3).join('; ') : ''}`);
for (const c of cams) { const f = feedDelta(c.id), n = ncLast.find(x => x.id === c.id);
  check(`camera ${c.id}: pictures delivered`, f && f.shown > f.sent * 0.5, f ? `${f.shown} drawn of ${f.sent} sent (${Math.round(100 * f.shown / Math.max(1, f.sent))} %); ${n ? `${n.skipped || 0} skipped for a busy window, ${n.timeouts || 0} answers late, ${n.restarts || 0} reconnects, answers in ${n.ackMs ?? '?'} ms (slowest ${n.ackMaxMs ?? '?'} ms)` : ''}` : 'no data'); }
// (1.37.2: camera FFmpeg processes are counted by the cameras' own process ids; the FFmpeg that copies a finished
// recording to MP4 is a different program run, counted on its own. 1.37.1 counted every child process here, so a
// recording stopped for low disk, whose MP4 copy was running at that sample, made it look like a fourth camera FFmpeg.)
check('FFmpeg: at most one per network camera, none left over', max(s => s.main ? s.main.camProcs ?? s.main.procs : NaN) <= NCAMS && !(max(s => s.main ? s.main.procs - (s.main.camProcs ?? s.main.procs) - (s.main.convs || 0) : NaN) > 0) && left.procs === 0,
  `at most ${max(s => s.main ? s.main.camProcs ?? s.main.procs : NaN)} camera FFmpeg at once for ${NCAMS} cameras; recording MP4 copies seen running in ${S.filter(s => s.main && s.main.convs).length} sample(s); no other program; ${left.procs} left after closing`);
check('motion background kept playing', bgTimes.length >= 2 && bgTimes.filter(v => v >= 0).length >= bgTimes.length * 0.8, `${bgTimes.filter(v => v >= 0).length} of ${bgTimes.length} samples had it playing${bgDeck ? ` (${bgDeck} more showed a designed slide with its own background)` : ''}`);
check('recording written throughout', S.filter(s => s.rec && s.rec.on).length >= S.length * 0.7 && recFiles.length >= 1, `${recFiles.length} file(s): ${recFiles.map(x => `${x.f} ${x.mb} MB`).join(', ')}; stopped at the end: ${recEnd && recEnd.ok !== false ? 'ok' : JSON.stringify(recEnd)}`);
check('low disk stopped the recording cleanly', !ONLY.has('lowdisk') ? null : events.some(e => /recording after low disk: stopped/.test(e.what)), events.filter(e => /low disk|recording again/.test(e.what)).map(e => e.what).join('; ') || 'not reached');
if (NOUTS) {
  const os = S.filter(s => s.outs);
  check(`the ${NOUTS} outputs of the church's own stayed open`, os.length && os.every(s => s.outs.open === NOUTS), `open in each sample: ${[...new Set(os.map(s => s.outs.open))].join(', ')}`);
  check('outputs\' memory steady', steady(s => s.outs && s.outs.heap / MB, 30 * NOUTS), `${r1(perHour(s => s.outs && s.outs.heap / MB))} MB an hour after warm-up, all ${NOUTS} together (from ${Math.round((os[0]?.outs.heap || 0) / MB)} to ${Math.round((os.at(-1)?.outs.heap || 0) / MB)} MB)`);
  // 1.38.2: the layout views in the outputs: no more than one per output, and no frame callbacks or timers piling up
  const lv = os.filter(s => s.outs.lay);
  if (LAYOUTS && lv.length) check('layout views, frame callbacks and timers do not pile up', lv.every(s => s.outs.lay.views <= NOUTS && s.outs.lay.callbacks <= s.outs.lay.mirrors && s.outs.lay.timers <= s.outs.lay.views + s.outs.lay.mirrors),
    `views ${[...new Set(lv.map(s => s.outs.lay.views))].join('/')}, elements ${lv[0].outs.lay.nodes} → ${lv.at(-1).outs.lay.nodes}, frame callbacks at most ${Math.max(...lv.map(s => s.outs.lay.callbacks))}, timers at most ${Math.max(...lv.map(s => s.outs.lay.timers))}`);
  check('outputs\' elements do not pile up', steady(s => s.outs && s.outs.dom, 500 * NOUTS), `${Math.round(perHour(s => s.outs && s.outs.dom))} an hour (from ${os[0]?.outs.dom} to ${os.at(-1)?.outs.dom}, all together)`);
  check('the console answers while an output is busy', !ONLY.has('outputs') ? null : blockPings.length > 0 && Math.max(...blockPings) < 500, `${blockPings.length} times an output was blocked for 2 s: console answered in at most ${blockPings.length ? Math.max(...blockPings) : '–'} ms (each: ${blockPings.join(', ')})`);
}
// 1.39: designed-slide views: the console's strip draws only what is in sight (and the designer lets go of its own when
// it closes); the Output has one for the slide showing, and briefly a second during a transition
if (deckItem) { const pc = S.filter(s => s.ctl && s.ctl.pd != null), po = S.filter(s => s.out && s.out.pd != null);
  check('designed-slide views do not pile up', pc.length > 0 && pc.every(s => s.ctl.pd <= 80) && po.every(s => s.out.pd <= 3),
    `console at most ${Math.max(0, ...pc.map(s => s.ctl.pd))}, Output at most ${Math.max(0, ...po.map(s => s.out.pd))}; ${events.filter(e => /presentation/.test(e.what)).length} presentation problems`); }
if (LIVESTREAM) { const v = S.filter(s => s.ctl && s.ctl.snd != null), u = S.map(s => s.ctl && s.ctl.urls).filter(x => x != null);
  check('the sound mix kept playing', v.length >= S.length * .8 && v.filter(s => s.ctl.snd > -50).length >= v.length * .9, `${v.filter(s => s.ctl.snd > -50).length} of ${S.length} samples had sound in the mix (${Math.round(Math.min(...v.map(s => s.ctl.snd)))} to ${Math.round(Math.max(...v.map(s => s.ctl.snd)))} dB)`);
  check('addresses of files do not pile up (console)', u.length > 0 && Math.max(...u) <= 700, `at most ${Math.max(0, ...u)}`);
  check('livestream graphics and library steps all ran', !events.some(e => /livestream step failed/.test(e.what)), `${events.filter(e => /livestream step failed/.test(e.what)).length} failed`); }
if (full) full.report(check, S, fullEnd);
check('windows closed again at the end', left.windows === 1, `${left.windows} window(s) left (the console only expected)`);
check('cameras released at the end', left.nc.every(n => !n.pid && !n.shownIn), `after ${left.releasedIn} s: ${JSON.stringify(left.nc)}`);
check('timers and connections back down at the end', left.res.timers <= (S[0]?.main.res.timers ?? 0) + 5, `timers ${left.res.timers} (at the first sample ${S[0]?.main.res.timers}), connections ${left.res.sockets}, in all ${left.res.total}`);
check('no errors in the log', !errLines.length, errLines.slice(0, 5).join(' | ') || 'none');
check('no errors in the console window', !page.errors.length, page.errors.slice(0, 3).join(' | ') || 'none');

// which process grows: each process name's memory, first and last sample after warm-up, and its slope
const procNames = [...new Set(S.flatMap(s => (s.procs || []).map(p => p.name)))];
const growth = procNames.map(n => { const pts = warm.map(s => [s.t / 3600, ((s.procs || []).find(p => p.name === n) || {}).mb]).filter(p => p[1] != null);
  return { n, first: pts[0]?.[1], last: pts.at(-1)?.[1], perHour: Math.round(slope(pts)), samples: pts.length }; }).filter(g => g.samples >= 3).sort((a, b) => b.perHour - a.perHour);
// 1.37.2: the growth of each half of the time after warm-up, and of the main process's memory outside JavaScript
// (native, Buffers): which part grows, and whether it keeps growing or levels off
const halfRates = get => { const pts = warm.map(s => [s.t / 3600, get(s)]).filter(p => p[1] != null && Number.isFinite(p[1])), m = Math.floor(pts.length / 2);
  return pts.length >= 8 ? [Math.round(slope(pts.slice(0, m))), Math.round(slope(pts.slice(m)))] : ['–', '–']; };
const procMb = n => s => ((s.procs || []).find(p => p.name === n) || {}).mb;
const halves = [['all of SanctuaryCue', s => s.mem / MB], ['main process, outside JavaScript (native)', s => s.main && (s.main.rss - s.main.heap) / MB],
  ['main process, Buffers (camera pictures, recording)', s => s.main && s.main.ab != null ? s.main.ab / MB : null], ...procNames.map(n => [n, procMb(n)])]
  .map(([n, get]) => { const [a, b] = halfRates(get); return { n, a, b }; });
// 1.46.1: hours compared (runs of two hours or more): the first against the last, and the first half against the second.
// The first hour starts after warm-up. For each measure the average of the samples in it.
const hourly = [['Memory, all processes (MB)', s => s.mem / MB], ['Processor (% of the computer)', s => s.cpu / (s.cpus || 1)], ['Console JavaScript (MB)', s => s.ctl && s.ctl.heap / MB], ['Main process JavaScript (MB)', s => s.main.heap / MB], ['Console elements', s => s.ctl && s.ctl.nodes], ['Console listeners', s => s.ctl && s.ctl.listeners], ['Main process timers', s => s.main.res.timers], ['Main process p99 delay (ms)', s => s.loop && s.loop.p99Ms],
  ...(FULL ? [['Graphics chip (%)', s => s.full && s.full.gpu], ['Console answer, slowest (ms)', s => s.full && s.full.console.max], ['OBS media on disk (MB)', s => s.full && s.full.tmp], ['Library, pictures, logs on disk (MB)', s => s.full && s.full.profile], ['Longest gap in the sound (ms)', s => s.full && s.full.stream && s.full.stream.snd]] : []), ...procNames.map(n => [`${n} (MB)`, procMb(n)])];
const meanOf = (get, from, to) => { const v = warm.filter(s => s.t >= from && s.t <= to).map(get).filter(x => x != null && Number.isFinite(x)); return v.length ? r1(v.reduce((a, b) => a + b, 0) / v.length) : '–'; };
const w0 = warm[0]?.t ?? 0, w1 = warm.at(-1)?.t ?? 0, mid = (w0 + w1) / 2, hours = MINUTES >= 120 ? hourly.map(([n, g]) => [n, meanOf(g, w0, w0 + 3600), meanOf(g, w1 - 3600, w1), meanOf(g, w0, mid), meanOf(g, mid, w1)]) : [];
const cpuAvg = avg(s => s.cpu / (s.cpus || 1)), cpuMax = max(s => s.cpu / (s.cpus || 1));
const md = `# SanctuaryCue stress test: ${MINUTES} minutes

${new Date().toString()} · SanctuaryCue ${JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version} · ${os.cpus().length} cores (${os.cpus()[0]?.model.trim()}), ${Math.round(os.totalmem() / 2 ** 30)} GB · ${os.type()} ${os.release()}

**Simulated, not physical:** ${NCAMS} network cameras (MJPEG over HTTP from this script, 1280 × 720 at 30 a second), Chromium's fake
camera and microphone, ${NCLIENTS} remote clients from this script, the network switched off inside Chromium, and a "low disk"
made by the recording's own limits. No real camera, capture card, display, network or drive was tested.

**Load:** ${setup.songs} songs, ${setup.media} media, a looping motion background, a song or Scripture change with three slide
changes every cycle, a production cut or mix every cycle, the Output, Production and Stream windows open, the Stream window
recording, a remote command every cycle. The Output closed and reopened every 12 cycles, a camera unplugged for 8 s every 15,
a window blocked for 2 s every 9.${LIVESTREAM ? ' Livestream work: a sound mix with processing moved every cycle, livestream graphics in turn, the library browsed.' : ''}${FULL ? ' Everything of stress-full.mjs as well: five OBS pages (two that keep up, a slow one, one that freezes, one that comes and goes), an 80 MB video, malformed requests, Privacy Lock and livestream black, crashed outputs, a backup every 10 minutes, songs and layouts changed, the Alternate output and the foldback.' : ''}

## Result: ${checks.every(c => c.pass !== false) ? 'PASS' : `CHECK (${checks.filter(c => c.pass === false).length} of ${checks.length})`}

| | Measure | Numbers |
|---|---|---|
${checks.map(c => `| ${c.pass === null ? 'not run' : c.pass ? 'PASS' : '**CHECK**'} | ${c.name} | ${String(c.detail).replace(/\|/g, '/')} |`).join('\n')}

## CPU and memory

- CPU: on average ${r1(cpuAvg)} % of the computer, at most ${r1(cpuMax)} % (all SanctuaryCue processes).
- Memory, all processes: ${Math.round(S[0]?.mem / MB)} MB at the first sample, ${Math.round(S.at(-1)?.mem / MB)} MB at the last, at most ${Math.round(max(s => s.mem / MB))} MB.
- Main process JavaScript: ${Math.round(S[0]?.main.heap / MB)} → ${Math.round(S.at(-1)?.main.heap / MB)} MB; after closing everything ${Math.round(left.heap / MB)} MB.
- By process at the last sample: ${(S.at(-1)?.procs || []).map(p => `${p.name} ${p.cpu} % ${p.mb} MB`).join(' · ')}

Growth in the first and the second half of the time after warm-up (1.37.2), in MB an hour. Memory that grows while
caches fill and then levels off shows a smaller second half; a leak grows as fast in both halves.

| What | first half | second half |
|---|---|---|
${halves.map(h => `| ${h.n} | ${h.a} | ${h.b} |`).join('\n')}

| Process | MB after warm-up | MB at the end | MB an hour |
|---|---|---|---|
${growth.map(g => `| ${g.n} | ${g.first} | ${g.last} | ${g.perHour} |`).join('\n')}

${hours.length ? `## Hours compared (averages)\n\n| Measure | first hour | last hour | first half | second half |\n|---|---|---|---|---|\n${hours.map(h => `| ${h.join(' | ')} |`).join('\n')}\n` : ''}
## Events

${events.map(e => `- ${Math.floor(e.t / 60)}:${String(e.t % 60).padStart(2, '0')} ${e.what}`).join('\n') || '- none'}

## Samples

| t (min) | CPU % | Memory MB | Main heap MB | Loop p99 ms | Timers | Console heap MB | Console listeners | Prod. listeners | Remote p95 ms | Recording MB |
|---|---|---|---|---|---|---|---|---|---|---|
${S.map(s => `| ${r1(s.t / 60)} | ${r1(s.cpu / (s.cpus || 1))} | ${Math.round(s.mem / MB)} | ${Math.round(s.main.heap / MB)} | ${s.loop ? s.loop.p99Ms : ''} | ${s.main.res.timers} | ${s.ctl ? Math.round(s.ctl.heap / MB) : ''} | ${s.ctl ? s.ctl.listeners : ''} | ${s.prod ? s.prod.listeners : ''} | ${s.remote.p95 ?? ''} | ${s.rec && s.rec.on ? Math.round(s.rec.bytes / MB) : 'off'} |`).join('\n')}
`;
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
fs.writeFileSync(path.join(OUT, `stress-report-${stamp}.md`), md);
fs.writeFileSync(path.join(OUT, `stress-samples-${stamp}.json`), JSON.stringify({ minutes: MINUTES, cameras: NCAMS, clients: NCLIENTS, setup, samples, events, left, checks, recFiles }, null, 1));
log(`report: ${path.join(OUT, `stress-report-${stamp}.md`)}`);
for (const c of checks) say(`  ${c.pass === null ? 'SKIP ' : c.pass ? 'PASS ' : 'CHECK'} ${c.name}: ${c.detail}`);
say('  growth by half (MB an hour, first → second half): ' + halves.map(h => `${h.n} ${h.a} → ${h.b}`).join(' · '));
say('  memory by process (MB after warm-up → end, MB an hour): ' + growth.map(g => `${g.n} ${g.first}→${g.last} (${g.perHour}/h)`).join(' · '));
page.close(); output?.close(); prod?.close();
process.exit(checks.every(c => c.pass !== false) ? 0 : 1);
