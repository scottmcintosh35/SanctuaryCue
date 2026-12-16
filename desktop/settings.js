// The desktop shell's own settings (remote.json in the app's data folder): the phone remote, OBS overlay and
// control links, and where FFmpeg is. The library itself lives in the page's storage, not here.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');

const cfgPath = () => path.join(app.getPath('userData'), 'remote.json');
let C = null;
function loadCfg(defaults) {
  let saved; try { saved = JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch { saved = null; }
  C = defaults(saved && typeof saved === 'object' ? saved : null);
  saveCfg();
  return C;
}
function saveCfg() { try { fs.writeFileSync(cfgPath(), JSON.stringify(C)); } catch {} }
const cfg = () => C;
module.exports = { loadCfg, saveCfg, cfg, cfgPath };
