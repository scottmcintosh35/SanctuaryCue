// SanctuaryCue — desktop shell: application lifecycle. Everything else lives in desktop/ (see docs/ARCHITECTURE.md):
//   windows.js        windows, displays, closing          remote-server.js  phone remote, OBS overlay, control links
//   netcams.js        network cameras (FFmpeg)            recording.js      recording the Stream window / Output
//   files.js          opening and saving files            backups.js        automatic backups
//   updates.js        automatic updates                   diagnostics.js    the Diagnostics window and log
//   media-tools.js    fonts, audio, PowerPoint            web-windows.js    SongSelect, YouTube
//   ipc.js            IPC registration and sender checks  log.js, settings.js, secrets.js, ffmpeg.js, context.js
//   display-manager.js  named displays, outputs and groups (with display-registry.js, displays-store.js, display-plan.js)
const { app, screen, session, Menu } = require('electron');
const ctx = require('./desktop/context');
const { log, systemSummary, gpuStatus } = require('./desktop/log');
const settings = require('./desktop/settings');
const windows = require('./desktop/windows');
const remote = require('./desktop/remote-server');
const files = require('./desktop/files');
const webWindows = require('./desktop/web-windows');
const procs = require('./desktop/procs');

// Windows treats a window that other windows cover completely as hidden, and Chromium then stops drawing it. The screens,
// the Stream window (captured by OBS and recorded) and the Production window must keep drawing when covered.
// Cameras: Chromium's camera service (the "Video Capture" process) normally puts each camera's frames into Direct3D 11
// textures it makes on the graphics card (the feature MediaFoundationD3D11VideoCapture). On Intel graphics the driver
// (igd10um64xe.dll) now and then crashes in there, about once in 200 camera starts in testing; the camera service stops and
// with it every camera picture. With the feature off the camera service doesn't load Direct3D at all and the frames come
// in ordinary memory, at the cost of a little processor time per camera. See docs/LIVE_VIDEO_ARCHITECTURE.md.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,MediaFoundationD3D11VideoCapture');
process.on('uncaughtExceptionMonitor', err => log('error', 'main: ' + (err && err.stack || err)));
process.on('unhandledRejection', err => log('error', 'main (promise): ' + (err && err.stack || err)));

// Programs SanctuaryCue started (FFmpeg, PowerShell) never outlive it.
app.on('will-quit', () => { const n = procs.killAll(); if (n) log('info', `closing: stopped ${n} program${n === 1 ? '' : 's'} still running`); });
for (const m of [windows, require('./desktop/display-manager'), remote, files, webWindows, require('./desktop/ffmpeg'), require('./desktop/media-tools'), require('./desktop/netcams'),
  require('./desktop/recording'), require('./desktop/backups'), require('./desktop/updates'), require('./desktop/diagnostics')]) m.register();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => { const w = ctx.mainWin; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } files.sendOpenFiles(files.fileArgs(argv)); });
  app.whenReady().then(() => {
    // Cameras: only SanctuaryCue's own pages (file://) may open a camera or microphone; web pages shown inside it
    // (a YouTube player, for instance) may not. Other permissions are left as they were.
    const appPage = u => /^file:\/\//i.test(u || '');
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb(perm !== 'media' || appPage((details && details.requestingUrl) || wc.getURL())));
    // a recording window (the Stream window or the Output) may capture its own picture; nothing else may capture the screen
    session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
      const ok = req.frame && [ctx.streamWin, ctx.outputWin].some(w => w && !w.isDestroyed() && req.frame === w.webContents.mainFrame);
      if (ok) cb({ video: req.frame }); else cb({});
    });
    session.defaultSession.setPermissionCheckHandler((wc, perm, origin, details) => perm !== 'media' || appPage((details && details.requestingUrl) || origin) || origin === 'file:///');
    log('info', '---- started: ' + systemSummary().replace(/ · graphics:.*$/, ''));
    setTimeout(() => log('info', gpuStatus()), 8000);   // the graphics process is only ready after a few seconds
    screen.on('display-added', (_e, d) => log('info', `display connected: ${d.size.width}x${d.size.height}`));
    screen.on('display-removed', (_e, d) => log('warn', `display disconnected: ${d.size.width}x${d.size.height}`));
    windows.watchDisplays();   // screens go back to their displays after a change or waking up
    app.on('child-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit') log('error', `${d.type} process stopped (${d.reason}, code ${d.exitCode})`); });
    app.on('before-quit', () => log('info', 'closing'));
    settings.loadCfg(remote.cfgDefaults);
    webWindows.youtubeEmbedReferer();
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'File', submenu: [{ role: 'quit' }] },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }] }
    ]));
    const mainWin = windows.createMain();
    files.sendOpenFiles(files.fileArgs(process.argv));
    mainWin.webContents.on('did-finish-load', () => { if (files.hasPending()) mainWin.webContents.send('open-files'); });
    remote.syncServer();
  });
  app.on('window-all-closed', () => app.quit());
}
