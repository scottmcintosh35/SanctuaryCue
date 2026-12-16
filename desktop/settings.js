// The desktop shell's own settings (remote.json in the app's data folder): the phone remote, OBS overlay and
// control links, and where FFmpeg is. The library itself lives in the page's storage, not here.
//
// The remote credentials (PIN, OBS key, control-link key) are stored encrypted with Windows' data protection
// (safeStorage: readable only by this Windows account on this computer) in `sec`, not as plain text. If Windows
// can't encrypt (rare), they are stored as before. If they can't be decrypted (the profile was copied to another
// account or computer), new ones are made and the log says so; nothing else in the file is lost.
const { app, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { log } = require('./log');

const SECRET_FIELDS = ['pin', 'obsKey', 'apiKey'];
const cfgPath = () => path.join(app.getPath('userData'), 'remote.json');
let C = null;
const canEncrypt = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };

function readSaved() {
  let saved; try { saved = JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch { return null; }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
  if (typeof saved.sec === 'string') {
    try {
      const s = JSON.parse(safeStorage.decryptString(Buffer.from(saved.sec, 'base64')));
      for (const k of SECRET_FIELDS) if (typeof s[k] === 'string') saved[k] = s[k];
    } catch { log('warn', 'remote: the saved PIN and keys could not be read on this Windows account; new ones were made'); }
    delete saved.sec;
  }
  return saved;
}
function loadCfg(defaults) {
  C = defaults(readSaved());
  saveCfg();
  return C;
}
// What goes into the file: the credentials encrypted when Windows can. Written to a temporary file first and then
// renamed, so a crash half way through can't leave a damaged file (and lose the keys).
function fileContent() {
  if (!canEncrypt()) return JSON.stringify(C);
  const out = { ...C }, sec = {};
  for (const k of SECRET_FIELDS) { sec[k] = C[k]; delete out[k]; }
  out.sec = safeStorage.encryptString(JSON.stringify(sec)).toString('base64');
  return JSON.stringify(out);
}
function saveCfg() {
  try { const f = cfgPath(), tmp = f + '.tmp'; fs.writeFileSync(tmp, fileContent()); fs.renameSync(tmp, f); }
  catch (e) { log('error', `remote.json could not be saved: ${e.message}`); }
}
const cfg = () => C;
const credentialsEncrypted = () => canEncrypt();
module.exports = { loadCfg, saveCfg, cfg, cfgPath, credentialsEncrypted };
