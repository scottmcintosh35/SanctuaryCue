// Network camera passwords: kept encrypted with Windows' protection (safeStorage) in netcam-secrets.json,
// never sent back to the pages and never written to the log (redact() takes them out of any text).
const { app, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { log } = require('./log');

const secretsFile = () => path.join(app.getPath('userData'), 'netcam-secrets.json');
let secrets = null;
const loadSecrets = () => secrets ||= (() => { try { return JSON.parse(fs.readFileSync(secretsFile(), 'utf8')); } catch { return {}; } })();
const getSecret = id => { const s = loadSecrets()[id]; if (!s || !safeStorage.isEncryptionAvailable()) return ''; try { return safeStorage.decryptString(Buffer.from(s, 'base64')); } catch { return ''; } };
const hasSecret = id => !!loadSecrets()[id];
// Store (or with an empty password, remove) a password. False when Windows can't encrypt it, the encryption fails,
// or the file can't be written (1.35.3: written to a temporary file and renamed, and a failure no longer throws; the
// password already stored stays as it was). Nothing logged here contains the password.
function setSecret(id, pass) {
  const s = { ...loadSecrets() };
  if (!pass) delete s[id];
  else {
    if (!safeStorage.isEncryptionAvailable()) return false;
    try { s[id] = safeStorage.encryptString(String(pass).slice(0, 200)).toString('base64'); }
    catch (e) { log('warn', `network camera password not saved: Windows could not encrypt it (${String(e && e.message || e).slice(0, 80)})`); return false; }
  }
  const f = secretsFile(), tmp = f + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, f); }
  catch (e) { try { fs.unlinkSync(tmp); } catch {} log('warn', `network camera password not saved: ${e && e.code || 'the file could not be written'}`); return false; }
  secrets = s;
  return true;
}
// Text for the log or the screen with user names, passwords and passphrases taken out.
const redact = (s, id) => { let t = String(s || '').replace(/(\w+:\/\/)[^/@\s]*@/g, '$1***@').replace(/(passphrase|password|pass|pwd)=[^&\s]*/gi, '$1=***');
  const p = id && getSecret(id); if (p) t = t.split(p).join('***'); return t; };
module.exports = { getSecret, hasSecret, setSecret, redact };
