// The rehearsal window's bridge (1.43): it practises a service away from the screens, so it gets only what can't be seen or
// heard outside it. No screens, no private notes to the foldback, no OBS page, no remote, no files, no recording.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('sanctuaryHost', {
  displays: () => ipcRenderer.invoke('displays'),
  fonts: () => ipcRenderer.invoke('fonts'),
  log: (level, msg) => ipcRenderer.send('log', level, String(msg).slice(0, 1500)),
  netcamSub: (id, on) => ipcRenderer.send('netcam-sub', id, !!on),
  netcamAck: (id, seq) => ipcRenderer.send('netcam-ack', id, seq),
  onNetcamFrame: cb => ipcRenderer.on('netcam-frame', (_e, id, bytes, seq) => cb(id, bytes, seq)),
  onNetcamState: cb => ipcRenderer.on('netcam-state', (_e, s) => cb(s)),
});
