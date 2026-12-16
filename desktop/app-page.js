// Is a URL SanctuaryCue's own app page? Without Electron (tested in tests/unit/ipc-path.test.mjs).
// The URL is turned into a file path by Node's fileURLToPath (drive letters, %-encoding, UNC hosts and separators
// handled the way the platform does), normalised, and compared with the app page's path: without case on Windows,
// exactly elsewhere. Anything that isn't a file: URL, or doesn't parse, is not the app page. A query or #fragment is
// allowed (the screens use ?view=…).
const path = require('path');
const { fileURLToPath } = require('url');

function appPageCheck(appFile, { windows = process.platform === 'win32' } = {}) {
  const P = windows ? path.win32 : path.posix;
  const key = p => { const n = P.normalize(p); return windows ? n.toLowerCase() : n; };
  const want = key(P.resolve(appFile));
  return url => {
    if (typeof url !== 'string' || url.length > 32768) return false;
    let u; try { u = new URL(url); } catch { return false; }
    if (u.protocol !== 'file:') return false;
    let file; try { u.search = ''; u.hash = ''; file = fileURLToPath(u, { windows }); } catch { return false; }
    if (file.includes('\0')) return false;
    return key(file) === want;
  };
}
module.exports = { appPageCheck };
