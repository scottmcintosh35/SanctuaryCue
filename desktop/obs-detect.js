// OBS Studio on this computer (1.41): is it installed, and is its WebSocket server switched on? OBS 28 and later keep
// that in %APPDATA%\obs-studio\plugin_config\obs-websocket\config.json, next to the password. Only the switch, the port
// and whether a password is asked for leave this function.
const fs = require('fs');
const path = require('path');
function obsLocal(appData) {
  const r = { installed: false, server: null, port: 4455, auth: null };
  if (!appData) return r;
  const dir = path.join(appData, 'obs-studio');
  try { r.installed = fs.statSync(dir).isDirectory(); } catch { return r; }
  try {
    const fd = fs.openSync(path.join(dir, 'plugin_config', 'obs-websocket', 'config.json'), 'r'), b = Buffer.alloc(65537); let n = 0;
    try { n = fs.readSync(fd, b, 0, b.length, 0); } finally { fs.closeSync(fd); }
    if (n > 65536) return r; const c = JSON.parse(b.toString('utf8', 0, n).replace(/^\ufeff/, ''));
    if (typeof c.server_enabled === 'boolean') r.server = c.server_enabled;
    if (typeof c.auth_required === 'boolean') r.auth = c.auth_required;
    if (Number.isInteger(c.server_port) && c.server_port > 0 && c.server_port < 65536) r.port = c.server_port;
  } catch { /* never opened, or an older OBS: not known */ }
  return r;
}
module.exports = { obsLocal };
