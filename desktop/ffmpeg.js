// FFmpeg: SanctuaryCue never ships it; it uses the one the church installed (the one picked in the Cameras or
// audio dialog, or ffmpeg.exe on the PATH).
const { dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const ctx = require('./context');
const ipc = require('./ipc');
const settings = require('./settings');

function findFfmpeg() {
  const C = settings.cfg();
  if (C && C.ffmpeg && fs.existsSync(C.ffmpeg)) return C.ffmpeg;
  try {
    const out = require('child_process').execFileSync('where.exe', ['ffmpeg'], { windowsHide: true, encoding: 'utf8', timeout: 5000 });
    const p = out.split(/\r?\n/)[0].trim(); if (p && fs.existsSync(p)) return p;
  } catch {}
  return null;
}
function register() {
  ipc.handle('ffmpeg-info', 'main', () => findFfmpeg());
  ipc.handle('ffmpeg-choose', 'main', async () => {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Find ffmpeg.exe', filters: [{ name: 'FFmpeg', extensions: ['exe'] }], properties: ['openFile'] });
    if (!r.canceled && r.filePaths[0] && /ffmpeg/i.test(path.basename(r.filePaths[0]))) { settings.cfg().ffmpeg = r.filePaths[0]; settings.saveCfg(); }
    return findFfmpeg();
  });
}
module.exports = { findFfmpeg, register };
