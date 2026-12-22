// Diagnostics: each process's CPU and memory, the network cameras, the recording and the disk it goes to; and the
// diagnostic log (lines from the page, opening the folder, saving a copy to send).
const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ctx = require('./context');
const ipc = require('./ipc');
const { log, logFile, systemSummary, gpuStatus } = require('./log');
const netcams = require('./netcams');
const recording = require('./recording');
const { findFfmpeg } = require('./ffmpeg');
const remote = require('./remote-server');
const children = require('./procs');
const { screen } = require('electron');
const { monitorEventLoopDelay } = require('perf_hooks');

// How quickly the main process answers (1.36): the event loop's delays since the last look (Diagnostics looks every
// second). Long delays here hold up every window's messages, camera pictures and remote commands.
let loopH = null; const LOOP_RES = 20;
function loopDelay() {
  if (!loopH) { loopH = monitorEventLoopDelay({ resolution: LOOP_RES }); loopH.enable(); return null; }
  // the histogram holds each whole interval (the sampling interval plus the delay): the delay is what is over it
  const ms = v => Math.max(0, Math.round(((v || 0) / 1e6 - LOOP_RES) * 10) / 10), r = { meanMs: ms(loopH.mean), p99Ms: ms(loopH.percentile(99)), maxMs: ms(loopH.max) };
  loopH.reset(); return r;
}
// What keeps the main process busy (1.36): timers, network connections and servers, files and programs in use. A count
// that keeps rising over a long service is a leak (the stress test watches it).
function resources() {
  const all = typeof process.getActiveResourcesInfo === 'function' ? process.getActiveResourcesInfo() : [], by = {};
  for (const t of all) by[t] = (by[t] || 0) + 1;
  return { total: all.length, timers: (by.Timeout || 0) + (by.Immediate || 0), sockets: (by.TCPSocketWrap || 0) + (by.TCPServerWrap || 0) + (by.PipeWrap || 0), programs: by.ProcessWrap || 0 };
}

// Memory of the programs SanctuaryCue started (FFmpeg): one tasklist call, at most every 5 s.
let childMem = { t: 0, map: new Map() };
function childMemory() {
  const mine = children.list();
  if (!mine.length || process.platform !== 'win32') return Promise.resolve(new Map());
  if (Date.now() - childMem.t < 5000) return Promise.resolve(childMem.map);
  return new Promise(res => {
    children.execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 4000, maxBuffer: 4 << 20 }, (err, out) => {
      const map = new Map(), want = new Set(mine.map(p => p.pid));
      if (!err) for (const line of String(out).split(/\r?\n/)) {
        const f = line.match(/"([^"]*)"/g); if (!f || f.length < 5) continue;
        const pid = +f[1].slice(1, -1); if (want.has(pid)) map.set(pid, +f[4].replace(/[^\d]/g, '') * 1024);
      }
      childMem = { t: Date.now(), map }; res(map);
    });
  });
}

function register() {
  loopDelay();
  ipc.handle('diag-info', 'main', async () => {
    const wins = new Map(BrowserWindow.getAllWindows().map(w => { try { return [w.webContents.getOSProcessId(), w.getTitle().replace(/^SanctuaryCue — /, '')]; } catch { return [0, '']; } }));
    const procs = app.getAppMetrics().map(p => ({ name: p.type === 'Browser' ? 'Main process' : p.type === 'GPU' ? 'Graphics (GPU process)' : p.type === 'Tab' ? (wins.get(p.pid) || 'Window') : (p.name || p.type),
      cpu: (p.cpu.percentCPUUsage || 0) * os.cpus().length,   // Electron gives the share of the whole computer; here: of one core
      mem: (p.memory.workingSetSize || 0) * 1024 }));
    const ffs = netcams.running(), recFolder = recording.recFolder();
    let recFree = 0; try { const st = await fs.promises.statfs(fs.existsSync(recFolder) ? recFolder : app.getPath('videos')); recFree = st.bavail * st.bsize; } catch {}
    const kids = children.list(), kidMem = await childMemory();
    let dataFree = 0; try { const st = await fs.promises.statfs(app.getPath('userData')); dataFree = st.bavail * st.bsize; } catch {}
    const mu = process.memoryUsage();
    return { uptime: Math.round(process.uptime()), started: Date.now() - Math.round(process.uptime() * 1000),
      main: { rss: mu.rss, heap: mu.heapUsed, loop: loopDelay(), resources: resources() }, windows: BrowserWindow.getAllWindows().length, registered: ctx.registeredCount(),
      displays: screen.getAllDisplays().map(d => ({ w: Math.round(d.bounds.width * d.scaleFactor), h: Math.round(d.bounds.height * d.scaleFactor), hz: d.displayFrequency || 0, primary: d.id === screen.getPrimaryDisplay().id })),
      children: kids.map(k => ({ ...k, mem: kidMem.get(k.pid) || 0 })), dataFree,
      summary: systemSummary().replace(/ · graphics:.*$/, ''), gpu: gpuStatus().replace(/^graphics: /, ''), cpus: os.cpus().length,
      cpu: procs.reduce((a, p) => a + p.cpu, 0), mem: procs.reduce((a, p) => a + p.mem, 0), freeMem: os.freemem(), totalMem: os.totalmem(),
      procs: [...procs, ...(ffs ? [{ name: `FFmpeg for network cameras (${ffs})`, cpu: 0, mem: 0, note: 'running (its own programs: see Task Manager for their use)' }] : [])].filter(p => p.cpu >= 0.05 || p.mem > 30e6 || p.note),
      netcams: netcams.summary(), rec: recording.recState(), recFolder, recFree, ffmpeg: !!findFfmpeg(), remote: remote.status() };
  });
  const FROM = { rehearsal: 'rehearsal: ', stream: 'livestream window: ' };   // the livestream window mixes the sound (1.42)
  ipc.on('log', ['main', 'rehearsal', 'stream'], (e, level, msg) => { if (['info', 'warn', 'error'].includes(level) && typeof msg === 'string') log(level, (FROM[ctx.senderRole(e)] || '') + msg.slice(0, 2000)); });
  ipc.handle('log-open', 'main', () => { log('info', 'log folder opened'); shell.showItemInFolder(logFile()); });
  ipc.handle('log-save', 'main', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(ctx.mainWin, { title: 'Save the diagnostic log', defaultPath: path.join(app.getPath('documents'), `SanctuaryCue log ${day}.txt`), filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    let text = `${systemSummary()}\nSaved ${new Date().toString()}\n\n`;
    for (const f of [logFile().replace(/\.log$/, '.old.log'), logFile()]) { try { text += fs.readFileSync(f, 'utf8'); } catch {} }
    fs.writeFileSync(r.filePath, text); return { path: r.filePath };
  });
}
module.exports = { register, loopDelay, resources };
