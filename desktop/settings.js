// The desktop shell's own settings (remote.json in the app's data folder): the phone remote, OBS overlay and
// control links, and where FFmpeg is. The library itself lives in the page's storage, not here.
//
// The remote credentials (PIN, OBS key, control-link key) are stored encrypted with Windows' data protection
// (safeStorage: readable only by this Windows account on this computer) in `sec`, not as plain text. If Windows
// can't encrypt (rare), they are stored as before. If they can't be decrypted (the profile was copied to another
// account or computer), new ones are made and the log says so; nothing else in the file is lost.
//
// 1.35.3: what is reported is what was actually written, not whether Windows says it could encrypt. Encryption
// failing (Windows says it can, then the call fails) stores them as when it can't, and counts as not encrypted, so
// the warnings and Strict security apply. A file that can't be written is reported too: a new PIN or key then works
// until SanctuaryCue closes, but the old one would come back after a restart, and the operator is told so. Error
// messages here never contain the PIN or keys (only the file's error code and Windows' own message).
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
// What the last save did: encrypted (the credentials in the file are encrypted), saved (the file was written),
// error (why not, in plain words), at (when).
const state = { encrypted: null, saved: null, error: '', encryptError: '', at: 0 };
function loadCfg(defaults) {
  C = defaults(readSaved());
  saveCfg();
  return C;
}
// What goes into the file: the credentials encrypted when Windows can. Written to a temporary file first and then
// renamed, so a crash half way through can't leave a damaged file (and lose the keys).
// Returns {text, encrypted}.
function fileContent() {
  if (!canEncrypt()) return { text: JSON.stringify(C), encrypted: false, why: 'not available' };
  const out = { ...C }, sec = {};
  for (const k of SECRET_FIELDS) { sec[k] = C[k]; delete out[k]; }
  let enc;
  try {
    enc = safeStorage.encryptString(JSON.stringify(sec));
    // check it reads back before relying on it (a profile whose keys Windows can't use any more fails here)
    if (safeStorage.decryptString(enc) !== JSON.stringify(sec)) throw new Error('read back different');
  } catch (e) { return { text: JSON.stringify(C), encrypted: false, why: `encryption failed (${String(e && e.message || e).slice(0, 80)})` }; }
  out.sec = enc.toString('base64');
  return { text: JSON.stringify(out), encrypted: true };
}
const plainFsError = e => ({ EPERM: 'no permission (or the file is in use)', EACCES: 'no permission', ENOSPC: 'the disk is full', EROFS: 'the disk is read-only', EBUSY: 'the file is in use' })[e && e.code] || (e && e.code) || 'unknown error';
// Returns true when the file was written.
function saveCfg() {
  const c = fileContent(), f = cfgPath(), tmp = f + '.tmp';
  if (!c.encrypted && c.why !== 'not available' && state.encryptError !== c.why) log('warn', `remote: the PIN and keys could not be encrypted, so they are saved unencrypted: ${c.why}`);
  state.encryptError = c.encrypted || c.why === 'not available' ? '' : c.why;
  try { fs.writeFileSync(tmp, c.text); fs.renameSync(tmp, f); }
  catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    const why = plainFsError(e);
    if (state.saved !== false || state.error !== why) log('error', `remote.json could not be saved: ${why}; a new PIN or key works until SanctuaryCue closes, but the old one would come back after a restart`);
    Object.assign(state, { saved: false, error: why, at: Date.now() });
    // the file keeps what it had: if that was encrypted it still is, but it no longer holds the current credentials
    return false;
  }
  if (state.saved === false) log('info', 'remote.json saved again');
  Object.assign(state, { encrypted: c.encrypted, saved: true, error: '', at: Date.now() });
  return true;
}
const cfg = () => C;
// Whether the PIN and keys as stored are encrypted (before anything is saved: whether Windows can).
const credentialsEncrypted = () => state.encrypted === null ? canEncrypt() : state.encrypted && canEncrypt();
const storage = () => ({ encrypted: credentialsEncrypted(), available: canEncrypt(), encryptError: state.encryptError, saved: state.saved !== false, saveError: state.error, at: state.at });
module.exports = { loadCfg, saveCfg, cfg, cfgPath, credentialsEncrypted, storage };
