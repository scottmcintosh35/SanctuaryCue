// The diagnostic log: a plain text file to send when something goes wrong (start-up details, screens, crashes
// and errors). It never holds song words, PINs, keys, passwords or anything typed into the app.
const { app, screen } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');

const logFile = () => path.join(app.getPath('logs'), 'sanctuarycue.log');
let logOpen = false, logCount = 0, logMinute = 0;
const logRecent = new Map();
function log(level, msg) {
  const text = String(msg == null ? '' : msg).replace(/\s+/g, ' ').trim().slice(0, 1500);
  const now = Date.now(), last = logRecent.get(text);
  if (last && now - last < 10000) return;          // the same message over and over
  logRecent.set(text, now); if (logRecent.size > 200) logRecent.clear();
  if (Math.floor(now / 60000) !== logMinute) { logMinute = Math.floor(now / 60000); logCount = 0; }
  if (++logCount > 120) return;                      // never flood the disk
  try {
    if (!logOpen) {
      fs.mkdirSync(path.dirname(logFile()), { recursive: true });
      const f = logFile();
      if (fs.existsSync(f) && fs.statSync(f).size > 2e6) fs.renameSync(f, f.replace(/\.log$/, '.old.log'));
      logOpen = true;
    }
    fs.appendFileSync(logFile(), `${new Date().toISOString()} ${String(level).toUpperCase().padEnd(5)} ${text}\n`);
  } catch {}
}
function gpuStatus() { try { const g = app.getGPUFeatureStatus(); return `graphics: compositing ${g.gpu_compositing}, video decode ${g.video_decode}`; } catch { return ''; } }
function systemSummary() {
  const ds = screen.getAllDisplays().map(d => `${d.size.width}x${d.size.height}@${d.scaleFactor}${d.id === screen.getPrimaryDisplay().id ? ' (main)' : ''}`).join(', ');
  return `SanctuaryCue ${app.getVersion()}${process.env.PORTABLE_EXECUTABLE_DIR ? ' portable' : ''} · Electron ${process.versions.electron} · Chrome ${process.versions.chrome} · Windows ${os.release()} ${process.arch} · ${Math.round(os.totalmem() / 1073741824)} GB · displays: ${ds} · ${gpuStatus()}`;
}
module.exports = { log, logFile, systemSummary, gpuStatus };
