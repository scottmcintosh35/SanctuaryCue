// "Restart and install" (1.36), without Electron (tested in tests/unit/update-install.test.mjs).
//
// electron-updater's quitAndInstall() starts the installer first and quits after, and SanctuaryCue's own close was
// skipped (closeOk), so a restart to update made no last backup and could have the installer replacing the app while a
// recording was still being finished. Now SanctuaryCue closes the usual way (the console's last backup, recordings
// finished, programs stopped) and the installer starts only at will-quit, the last moment, then runs SanctuaryCue again.
// If the operator cancels nothing; if closing stalls, the console's own 20 s limit still closes it.
function createInstaller({ app, closeMain, getUpdater, log }) {
  let pending = null;
  app.on('will-quit', () => {
    if (!pending) return;
    const u = getUpdater(); if (!u) return;
    try { log('info', `closed: installing ${pending} and starting SanctuaryCue again`); u.install(true, true); }
    catch (err) { log('error', 'update: could not start the installer: ' + (err && err.message || err)); }
  });
  return {
    // start closing; the update installs once everything has closed
    request(version) {
      if (pending) return false;
      pending = version || 'the update';
      log('info', `restarting to install ${pending}: closing the usual way first (last backup, recordings finished)`);
      if (!closeMain()) app.quit();
      return true;
    },
    get pending() { return pending; },
  };
}
module.exports = { createInstaller };
