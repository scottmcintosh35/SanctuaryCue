// Automatic updates: looks on GitHub for a newer version and downloads it in the background. It never restarts by
// itself: the new version installs when SanctuaryCue closes, or straight away if the operator clicks Restart (1.36: which
// closes SanctuaryCue the usual way first, with its last backup and recordings finished: see update-install.js).
// The portable copy can't replace itself, so it only says that a new version is out.
const { app } = require('electron');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const { createInstaller } = require('./update-install');

const PORTABLE = !!process.env.PORTABLE_EXECUTABLE_DIR;
let updater = null, upd = { state: 'idle' };
const updState = () => ({ ...upd, current: app.getVersion(), portable: PORTABLE, packaged: app.isPackaged });
function sendUpd(patch) { upd = { ...upd, ...patch }; ctx.toMain('update-state', updState()); }
function getUpdater() {
  if (updater || !app.isPackaged) return updater;
  try { updater = require('electron-updater').autoUpdater; } catch (err) { log('error', 'updater: ' + err.message); return null; }
  updater.autoDownload = !PORTABLE; updater.autoInstallOnAppQuit = !PORTABLE; updater.allowPrerelease = false; updater.allowDowngrade = false; updater.disableWebInstaller = true;
  updater.logger = { info: m => log('info', 'update: ' + m), warn: m => log('warn', 'update: ' + m), error: m => log('error', 'update: ' + m), debug: () => {} };
  updater.on('checking-for-update', () => sendUpd({ state: 'checking', error: '' }));
  updater.on('update-available', i => sendUpd({ state: PORTABLE ? 'portable' : 'downloading', latest: i.version, percent: 0 }));
  updater.on('update-not-available', () => sendUpd({ state: 'none', checked: Date.now() }));
  updater.on('download-progress', p => sendUpd({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  updater.on('update-downloaded', i => sendUpd({ state: 'ready', latest: i.version }));
  updater.on('error', err => sendUpd({ state: 'error', error: String(err && err.message || err).split('\n')[0].slice(0, 200) }));
  return updater;
}
function register() {
  const installer = createInstaller({ app, log, getUpdater: () => updater,
    closeMain: () => { if (!ctx.mainWin) return false; ctx.mainWin.close(); return true; } });
  ipc.handle('update-check', 'main', async () => {
    if (['checking', 'downloading', 'ready'].includes(upd.state)) return updState();
    const u = getUpdater(); if (!u) return updState();
    try { await u.checkForUpdates(); } catch (err) { sendUpd({ state: 'error', error: String(err.message || err).split('\n')[0].slice(0, 200) }); }
    return updState();
  });
  ipc.handle('update-state', 'main', () => updState());
  ipc.handle('update-install', 'main', () => {
    if (upd.state !== 'ready' || !updater) return false;
    return installer.request(upd.latest);
  }, false);
}
module.exports = { register };
