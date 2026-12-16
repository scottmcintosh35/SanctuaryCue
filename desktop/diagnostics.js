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

function register() {
  ipc.handle('diag-info', 'main', async () => {
    const wins = new Map(BrowserWindow.getAllWindows().map(w => { try { return [w.webContents.getOSProcessId(), w.getTitle().replace(/^SanctuaryCue — /, '')]; } catch { return [0, '']; } }));
    const procs = app.getAppMetrics().map(p => ({ name: p.type === 'Browser' ? 'Main process' : p.type === 'GPU' ? 'Graphics (GPU process)' : p.type === 'Tab' ? (wins.get(p.pid) || 'Window') : (p.name || p.type),
      cpu: p.cpu.percentCPUUsage || 0, mem: (p.memory.workingSetSize || 0) * 1024 }));
    const ffs = netcams.running(), recFolder = recording.recFolder();
    let recFree = 0; try { const st = await fs.promises.statfs(fs.existsSync(recFolder) ? recFolder : app.getPath('videos')); recFree = st.bavail * st.bsize; } catch {}
    return { summary: systemSummary().replace(/ · graphics:.*$/, ''), gpu: gpuStatus().replace(/^graphics: /, ''), cpus: os.cpus().length,
      cpu: procs.reduce((a, p) => a + p.cpu, 0), mem: procs.reduce((a, p) => a + p.mem, 0), freeMem: os.freemem(), totalMem: os.totalmem(),
      procs: [...procs, ...(ffs ? [{ name: `FFmpeg for network cameras (${ffs})`, cpu: 0, mem: 0, note: 'running (its own programs: see Task Manager for their use)' }] : [])].filter(p => p.cpu >= 0.05 || p.mem > 30e6 || p.note),
      netcams: netcams.summary(), rec: recording.recState(), recFolder, recFree, ffmpeg: !!findFfmpeg(), remote: remote.status() };
  });
  ipc.on('log', 'main', (_e, level, msg) => { if (['info', 'warn', 'error'].includes(level) && typeof msg === 'string') log(level, msg.slice(0, 2000)); });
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
module.exports = { register };
