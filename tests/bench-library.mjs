// Large-library benchmark (1.46.1): how long the operations that store the library take, and how long they hold up the
// console, the messages between windows, and a camera's pictures.
//   npm run test:library                        1,000, 5,000, 10,000 and 20,000 songs, 1,500 pictures, a deck of 500 slides
//   npm run test:library -- --songs 5000 --out results.json     --root <folder of another version, to compare with>
// Each size starts SanctuaryCue afresh with a throwaway profile. The camera is simulated (JPEG pictures over HTTP, 30 a
// second, through FFmpeg). Times are for this computer only; compare versions on the same one.
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
const SIZES = String(arg('songs', '1000,5000,10000,20000')).split(',').map(Number).filter(n => n >= 0), MEDIA = +arg('media', 1500), SLIDES = +arg('slides', 500), ROUNDS = +arg('rounds', 3);
const ELECTRON = createRequire(path.join(ROOT, 'package.json'))('electron');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isFree = p => new Promise(r => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => s.close(() => r(true))); });
async function freePort(lo, hi) { for (let i = 0; i < 300; i++) { const p = lo + Math.floor(Math.random() * (hi - lo)); if (await isFree(p)) return p; } throw new Error('no free port'); }
const isMain = u => u.startsWith('file:') && u.includes('index.html') && !u.includes('view=');

async function connect(PORT, match, timeout = 60000) {
  const end = Date.now() + timeout; let t;
  while (!t) { try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page' && match(x.url)); } catch {} if (!t) { if (Date.now() > end) throw new Error('page not found'); await sleep(200); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  ws.onclose = () => { for (const r of pend.values()) r({ result: { exceptionDetails: { text: 'window closed' } } }); pend.clear(); };
  const call = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await call('Runtime.enable');
  const run = async (body, ms = 60000) => { const r = await call('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true, timeout: ms });
    const x = r.result && r.result.exceptionDetails; if (!r.result || x) throw new Error(x ? (x.exception?.description || x.text) : JSON.stringify(r)); return r.result.result.value; };
  return { run, call, close: () => ws.close() };
}

async function one(songs) {
  const PORT = await freePort(9400, 9800), PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'sanctuarycue-bench-'));
  const app = spawn(ELECTRON, [ROOT, `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], { stdio: 'ignore', env: { ...process.env, SANCTUARYCUE_REC_DIR: path.join(PROFILE, 'rec') } });
  let frame = Buffer.alloc(0); const srv = http.createServer((q, s) => { s.writeHead(200, { 'Content-Type': 'image/jpeg' }); const t = setInterval(() => s.write(frame), 33); s.on('close', () => clearInterval(t)); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const stop = () => { try { execFileSync('taskkill', ['/pid', String(app.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} srv.closeAllConnections(); srv.close(); };
  try {
    let page = await connect(PORT, isMain); const ready = `for (let i = 0; i < 600 && !(typeof svc === 'function' && typeof pdLoadAll === 'function' && document.readyState === 'complete'); i++) await new Promise(r => setTimeout(r, 100));`;
    for (let i = 0; ; i++) try { await page.run(ready + 'return 1;'); break; } catch (e) { if (i > 20) throw e; await sleep(500); }
    await sleep(2000);
    frame = Buffer.from(await page.run(`const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); g.fillStyle = '#345'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#fff'; g.font = '80px sans-serif'; g.fillText('CAMERA', 300, 300); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .8)); return [...new Uint8Array(await b.arrayBuffer())];`));
    const setup = await page.run(`await (PD_READY || pdLoadAll()); 
      const Wd = 'grace love lord holy king glory praise mercy light heart song sing rise faith hope peace joy cross name'.split(' '), line = i => Array.from({length: 7}, (_, k) => Wd[(i * 7 + k * 3) % Wd.length]).join(' ');
      db.songs = [...db.songs, ...Array.from({length: ${songs}}, (_, i) => ({id: 'big' + i, number: String(9000 + i), title: 'Stress Song ' + i, author: 'Writer ' + (i % 300), ccli: '', copyright: '', arrangements: [], lines: '', text: Array.from({length: 6}, (_, v) => 'Verse ' + (v + 1) + '\\n' + [0, 1, 2, 3].map(k => line(i + v + k)).join('\\n')).join('\\n\\n')}))];
      const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); const add = [];
      for (let i = 0; i < ${MEDIA}; i++) { g.fillStyle = 'hsl(' + (i * 37 % 360) + ',60%,40%)'; g.fillRect(0, 0, 160, 90); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .6)); add.push({id: 'bp' + i, blob: b}); db.media.push({id: 'bp' + i, name: 'Picture ' + i + '.jpg', type: 'image'}); }
      await idb.putAll(add);
      const d = pdFromTemplate('points', {canvas: {w: 1920, h: 1080}, title: 'Bench deck'}), M = d.masters[0].id, seen = new Set(pdAllIds(d));
      while (d.slides.length < ${SLIDES}) { const s = pdSlideFromMaster(d, M, seen); seen.add(s.id); s.elements.forEach(e => { if (e.ph === 'title') e.doc = pdDocFromText('Point ' + d.slides.length); }); d.slides.push(s); }
      const p = await pdCreate(d); window.B = {deck: p.id}; const it = {id: uid(), type: 'presentation', presId: p.id}; svc().items.push(it);
      const l = slAdd(slTemplate('t-classic-worship')); slPublish(l); slAssign('main', l.id); B.lay = l.id;
      save(); renderAll(); await new Promise(r => setTimeout(r, 3000)); if (typeof saveFlush === 'function') await saveFlush();
      return {chars: JSON.stringify(db).length, error: SAVE_ERROR};`, 300000);
    await page.run(`db.cameras = [{id: 'c1', net: true, name: 'Net', deviceId: 'net:c1', url: 'http://127.0.0.1:${srv.address().port}/cam', user: '', transport: 'tcp', w: 1280, h: 720, fps: 30, presets: []}]; save(); live.prod = null;
      prodCmd({cmd: 'targets', targets: ['stream']}); openScreens(); await new Promise(r => setTimeout(r, 2500)); openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); await new Promise(r => setTimeout(r, 2500)); prodCmd({cmd: 'cut', cam: 'c1'}); await new Promise(r => setTimeout(r, 6000)); document.querySelectorAll('.modal .x').forEach(b => b.click()); return 1;`);
    const stream = await connect(PORT, u => u.includes('view=stream'));
    // the longest time between two pictures arriving in the Stream window
    await stream.run(`window.G = {max: 0, n: -1, t: performance.now()}; const ch = new MessageChannel(); setInterval(() => { const f = [...netFeeds.values()][0], n = f ? f.frames : 0, t = performance.now(); if (n !== G.n) { if (G.n >= 0) G.max = Math.max(G.max, t - G.t); G.n = n; G.t = t; } }, 4); return 1;`);
    const M = `const wait = ms => new Promise(r => setTimeout(r, ms));
      async function timed(fn, settle = 1200){ let on = true, block = 0, ipc = 0, last = performance.now();
        const ch = new MessageChannel(), beat = () => { const n = performance.now(); block = Math.max(block, n - last); last = n; if (on) ch.port2.postMessage(0); }; ch.port1.onmessage = beat; ch.port2.postMessage(0);
        const pings = (async () => { while (on) { const t = performance.now(); await host.recState(); ipc = Math.max(ipc, performance.now() - t); await wait(5); } })();
        await wait(150); block = 0; ipc = 0; const t0 = performance.now(); await fn(); const ms = performance.now() - t0; await wait(settle); on = false; await pings; return {ms, block, ipc}; }`;
    const ops = {
      idle: `async () => {}`,
      publish: `async () => { const d = structuredClone(PD_PUB.get(B.deck)); d.slides[0].elements[0].x = 100 + i; await pdPublish(B.deck, d); }`,
      layout: `async () => { const l = slGet(B.lay), d = slEnsureDraft(l); d.elements[0].x = 60 + i; slApply(l); }`,
      song: `async () => { db.songs[i + 5].title = 'Edited ' + i; save(); }`,
      schedule: `async () => { svc().items.push({id: uid(), type: 'header', title: 'Part ' + i}); save(); }`,
      late: `async () => { db.songs[i + 5].title = 'Late ' + i; save(); }`,   // the same as song, at the end of a long day: after 1,100 other songs were changed
    };
    const res = {}; let lateMax = null;
    for (const [k, fn] of Object.entries(ops)) { const all = [];
      if (k === 'late') { if (songs < 1500) continue; lateMax = await page.run(`let m = 0; for (let i = 0; i < 1100; i++) { const t = performance.now(); db.songs[i + 50].title = 'Day ' + i; save(); saveFlush(); m = Math.max(m, performance.now() - t); if (i % 5 === 0) await new Promise(r => setTimeout(r, 1)); } return Math.round(m);`, 300000); }
      for (let i = 0; i < ROUNDS; i++) { await stream.run('G.max = 0; return 1;'); const r = await page.run(`${M} const i = ${i}; return await timed(${fn});`); r.camera = await stream.run('return G.max;'); all.push(r); }
      const med = f => { const a = all.map(x => x[f]).sort((x, y) => x - y); return Math.round(a[a.length >> 1]); }, max = f => Math.round(Math.max(...all.map(x => x[f])));
      res[k] = { ms: med('ms'), block: med('block'), blockMax: max('block'), ipc: med('ipc'), ipcMax: max('ipc'), camera: med('camera'), cameraMax: max('camera') }; }
    // undo and redo
    const undo = await page.run(`const t = performance.now(); undoRedo(-1); const a = performance.now() - t, t2 = performance.now(); undoRedo(1); return {undo: Math.round(a), redo: Math.round(performance.now() - t2)};`);
    await sleep(1500);
    const mem = await page.run(`const d = await host.diagInfo(); return {all: Math.round(d.mem / 1048576), procs: d.procs.map(p => [p.name, Math.round(p.mem / 1048576)])};`);
    const stored = await page.run(`return {error: SAVE_ERROR, undo: UNDO.past.length};`);
    // starting again: does what was stored come back whole, and how long until the console is there
    await page.run(`B.want = JSON.stringify([db.songs.length, db.songs.at(-1)?.id, svc().items.length, slWorking(slGet(B.lay)).elements[0].x, db.media.length]); sessionStorage.setItem('want', B.want); return 1;`);
    await page.run(`if (typeof saveFlush === 'function') await saveFlush(); return 1;`); stream.close();
    await page.call('Page.reload'); await sleep(4000); page.close(); page = await connect(PORT, isMain); await page.run(ready + 'return 1;');
    const again = await page.run(`const n = performance.getEntriesByType('navigation')[0], got = JSON.stringify([db.songs.length, db.songs.at(-1)?.id, svc().items.length, db.screenLayouts[0] && slWorking(db.screenLayouts[0]).elements[0].x, db.media.length]); return {start: Math.round(n.domContentLoadedEventEnd), whole: got === sessionStorage.getItem('want'), got, want: sessionStorage.getItem('want'), reloaded: typeof B === 'undefined'};`);
    page.close();
    return { songs, chars: setup.chars, saveError: setup.error || stored.error, ops: res, lateMax, undo, undoSteps: stored.undo, mem, again };
  } finally { stop(); await sleep(1500); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} }
}
const all = { root: path.basename(ROOT), version: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version, when: new Date().toISOString(), cpu: os.cpus()[0].model, media: MEDIA, slides: SLIDES, results: [] };
for (const n of SIZES) {
  let r; try { r = await one(n); } catch (e) { r = { songs: n, failed: String(e.message).slice(0, 300) }; }
  all.results.push(r); console.log(JSON.stringify(r)); if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(all, null, 1));
}
process.exit(all.results.some(r => r.failed) ? 1 : 0);
