// 1.37.3: which main-process activity grows the main process's native memory (outside JavaScript)? The stress test
// showed it growing 20–40 MB an hour while the JavaScript heap stayed at 7 MB and Buffers stayed flat. This repeats,
// one at a time and in isolation (no SanctuaryCue code), the things the stress test does over and over in the main
// process, and measures the main process before, after, and after a full garbage collection:
//   idle            nothing (the baseline drift)
//   windows         a sandboxed window opened, loaded and closed (the stress test reopens the Output every 12 cycles)
//   ipc-frames      a 250 KB picture sent to a window and answered, like a network camera picture (30 a second)
//   child-procs     a child process started and ended (FFmpeg restarted when a camera is unplugged)
//   http            HTTP requests to a server in this process (the phone remote, the OBS page)
// and since 1.46.1: storage-big (the whole library stored, as before 1.46.1), storage-small (only a change), blobs, idb,
// pipe-in (a camera's pictures from FFmpeg), file-out (a recording), send-many (the live state), metrics (Diagnostics)
// Run:  npx electron tests/memory-probe.cjs [--scale 1] [--phases idle,windows,windows]   (a few minutes; a table on the console)
// "after GC" lower than "after" means the growth is garbage that JavaScript had not collected yet (its small heap
// rarely needs a full collection); growth that stays after GC is kept by something.
const { app, BrowserWindow, ipcMain } = require('electron');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

app.commandLine.appendSwitch('js-flags', '--expose-gc');
const scale = Number((process.argv.find((a, i) => process.argv[i - 1] === '--scale')) || 1);
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'sc-memprobe-')));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gc = async () => { for (let i = 0; i < 3; i++) { global.gc && global.gc(); await sleep(200); } };
async function mem() {
  const p = await process.getProcessMemoryInfo(), u = process.memoryUsage();
  return { privMB: p.private / 1024, rssMB: u.rss / 1048576, heapMB: u.heapUsed / 1048576, extMB: u.external / 1048576, abMB: u.arrayBuffers / 1048576 };
}
const PRELOAD = path.join(app.getPath('userData'), 'probe-preload.js');
fs.writeFileSync(PRELOAD, `const { ipcRenderer } = require('electron'); ipcRenderer.on('frame', (_e, seq, bytes) => ipcRenderer.send('ack', seq, bytes.length));`);
const winOpts = { show: false, width: 640, height: 360, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: PRELOAD } };
const page = 'data:text/html,<html><body style="background:#123">probe</body></html>';

const phases = {
  async idle() { await sleep(30000 * scale); return '30 s'; },
  async windows() {
    const n = Math.round(150 * scale);
    for (let i = 0; i < n; i++) { const w = new BrowserWindow(winOpts); await w.loadURL(page); w.destroy(); await sleep(20); }
    return `${n} windows`;
  },
  async 'ipc-frames'() {
    const w = new BrowserWindow(winOpts); await w.loadURL(page);
    const n = Math.round(9000 * scale), bytes = new Uint8Array(250 * 1024).fill(7);
    let acked = 0; const onAck = () => { acked++; }; ipcMain.on('ack', onAck);
    for (let i = 0; i < n; i++) { w.webContents.send('frame', i, bytes); if (i % 30 === 29) await sleep(5); while (i - acked > 2) await sleep(1); }
    while (acked < n) await sleep(10);
    ipcMain.off('ack', onAck); w.destroy();
    return `${n} pictures (250 KB)`;
  },
  async 'child-procs'() {
    const n = Math.round(200 * scale);
    for (let i = 0; i < n; i++) {
      await new Promise(res => { const p = spawn(process.execPath, ['-e', 'process.stdout.write(Buffer.alloc(65536)); setTimeout(()=>{}, 5000)'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        p.stdout.once('data', () => p.kill()); p.on('exit', res); });
    }
    return `${n} processes`;
  },
  async http() {
    const srv = http.createServer((_q, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ ok: true, pad: 'x'.repeat(2000) })); });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port, n = Math.round(4000 * scale);
    const agent = new http.Agent({ keepAlive: false });
    for (let i = 0; i < n; i++) await new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: '/state', agent }, r => { r.resume(); r.on('end', res); }).on('error', rej));
    await new Promise(r => srv.close(r));
    return `${n} requests`;
  },
  // 1.46.1: what a window makes the main process keep for it
  async 'storage-big'() { return inPage(`for (let i = 0; i < ${Math.round(150 * scale)}; i++) { localStorage.setItem('lib', String(i).padEnd(5800000, 'x' + i)); await new Promise(r => setTimeout(r, 60)); } return '${Math.round(150 * scale)} × 5.8 MB stored';`); },
  async 'storage-small'() { return inPage(`localStorage.setItem('lib', 'x'.repeat(5800000)); for (let i = 0; i < ${Math.round(600 * scale)}; i++) { localStorage.setItem('aside', String(i).padEnd(2000, 'x' + i)); await new Promise(r => setTimeout(r, 15)); } return '${Math.round(600 * scale)} × 2 KB stored';`); },
  async blobs() { return inPage(`for (let i = 0; i < ${Math.round(4000 * scale)}; i++) { const u = URL.createObjectURL(new Blob([new Uint8Array(300000).fill(i)])); await fetch(u).then(r => r.arrayBuffer()).catch(() => {}); URL.revokeObjectURL(u); } return '${Math.round(4000 * scale)} files of 300 KB';`); },
  async idb() { return inPage(`const d = await new Promise(r => { const q = indexedDB.open('p', 1); q.onupgradeneeded = () => q.result.createObjectStore('m'); q.onsuccess = () => r(q.result); }); for (let i = 0; i < ${Math.round(500 * scale)}; i++) await new Promise((a, b) => { const t = d.transaction('m', 'readwrite'); t.objectStore('m').put(new Blob([new Uint8Array(400000).fill(i)]), i % 20); t.oncomplete = a; t.onerror = b; }); return '${Math.round(500 * scale)} pictures stored';`); },
  // a network camera's pictures coming in: a program's output, read all the time
  async 'pipe-in'() { const p = spawn(process.execPath, ['-e', 'const b=Buffer.alloc(250000,7);const t=setInterval(()=>process.stdout.write(b),4)'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'ignore'] }); let n = 0; p.stdout.on('data', d => { n += d.length; }); await sleep(30000 * scale); p.kill(); await new Promise(r => p.on('exit', r)); return `${Math.round(n / 1048576)} MB read`; },
  // a recording: pieces of 1 MB written to a file
  async 'file-out'() { const f = path.join(app.getPath('userData'), 'rec.bin'), o = fs.createWriteStream(f), n = Math.round(1500 * scale); for (let i = 0; i < n; i++) { if (!o.write(Buffer.alloc(1048576, i))) await new Promise(r => o.once('drain', r)); if (i % 10 === 9) await sleep(5); } await new Promise(r => o.end(r)); fs.rmSync(f); return `${n} MB written`; },
  // the live state sent to eight windows
  async 'send-many'() { const w = []; for (let i = 0; i < 8; i++) { const x = new BrowserWindow(winOpts); await x.loadURL(page); w.push(x); } const n = Math.round(3000 * scale), s = { words: 'x'.repeat(20000) }; for (let i = 0; i < n; i++) { for (const x of w) x.webContents.send('state', s); await sleep(5); } for (const x of w) x.destroy(); return `${n} × 8 states`; },
  // Diagnostics' own look at the processes, once a second in the stress test's windows
  async metrics() { const n = Math.round(1500 * scale); for (let i = 0; i < n; i++) { app.getAppMetrics(); process.getActiveResourcesInfo(); await sleep(5); } return `${n} looks`; },
};
// code run in a window of its own, on a page that may store things
async function inPage(code) { const f = path.join(app.getPath('userData'), 'probe.html'); fs.writeFileSync(f, '<!doctype html><title>probe</title>'); const w = new BrowserWindow(winOpts), other = new BrowserWindow(winOpts); await w.loadFile(f); await other.loadFile(f); await other.webContents.executeJavaScript('localStorage.length'); const r = await w.webContents.executeJavaScript(`(async () => { ${code} })()`); w.destroy(); other.destroy(); return r; }

app.whenReady().then(async () => {
  app.on('window-all-closed', () => {});   // keep running between phases
  const rows = [];
  await gc(); await sleep(2000);
  // --phases http,http,windows: run these (repeated: does it keep growing, or level off?)
  const pick = (process.argv.find((x, i) => process.argv[i - 1] === '--phases') || Object.keys(phases).join(',')).split(',').filter(n => phases[n]);
  for (const name of pick) { const fn = phases[name];
    await gc(); const a = await mem(); const t0 = Date.now();
    const what = await fn();
    await sleep(1000); const b = await mem(); await gc(); await sleep(1000); const c = await mem();
    rows.push({ name, what, s: Math.round((Date.now() - t0) / 1000), a, b, c });
    console.log(`${name.padEnd(12)} ${what.padEnd(22)} private ${a.privMB.toFixed(1)} → ${b.privMB.toFixed(1)} → after GC ${c.privMB.toFixed(1)} MB (${(c.privMB - a.privMB >= 0 ? '+' : '')}${(c.privMB - a.privMB).toFixed(1)}) · heap ${a.heapMB.toFixed(1)} → ${c.heapMB.toFixed(1)} · external ${a.extMB.toFixed(1)} → ${b.extMB.toFixed(1)} → ${c.extMB.toFixed(1)}`);
  }
  console.log('PROBE ' + JSON.stringify(rows));
  app.exit(0);
});
