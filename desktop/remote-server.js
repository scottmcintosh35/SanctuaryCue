// The phone remote: a small web server on the local network, protected by a PIN. The same server also carries the
// OBS Browser Source overlay (/obs) and the control links for Stream Deck / Bitfocus Companion (/api/...).
// Each is switched on separately.
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const settings = require('./settings');

const ROOT = path.join(__dirname, '..');
let remoteState = {};
let server = null;
const C = () => settings.cfg();
const newPin = () => String(Math.floor(1000 + Math.random() * 9000));
const cfgDefaults = saved => ({ enabled: false, obs: false, api: false, port: 18080, pin: newPin(), ...(saved || {}) });
function lanUrls() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(a => a && a.family === 'IPv4' && !a.internal).map(a => `http://${a.address}:${C().port}`);
}

const failures = new Map();   // ip -> {n, until}: slow down PIN guessing
let obsLive = null; const obsClients = new Set();
const API_CMDS = new Set(['next', 'prev', 'take', 'clear', 'clearText', 'clearBg', 'logo', 'bug', 'black', 'output', 'timer', 'notes', 'ticker',
  'notesUp', 'notesDown', 'hideMsg', 'msg', 'goto', 'item', 'audioPlay', 'audioStop', 'audioFade', 'nextItem', 'prevItem', 'altItem', 'altNext', 'altPrev', 'altMirror', 'lt', 'ltHide',
  'camPreview', 'camCut', 'camAuto', 'camBlack', 'camFreeze', 'camPrevious', 'camPreset', 'camScene', 'privacy', 'recStart', 'recStop']);
// The OBS Browser Source gets the app as one page: the stylesheet and scripts index.html lists are put inside it,
// so OBS needs nothing else from this server (and the PIN in the page's address covers everything).
function obsPage() {
  const app = path.join(ROOT, 'app');
  const read = rel => { const p = path.resolve(app, rel); if (!p.startsWith(app + path.sep)) throw new Error('outside the app: ' + rel); return fs.readFileSync(p, 'utf8'); };
  return fs.readFileSync(path.join(app, 'index.html'), 'utf8')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => '<style>\n' + read(f) + '</style>')
    .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => '<script>\n' + read(f) + '</script>');
}
function syncServer() { if (C().enabled || C().obs || C().api) startRemote(); else stopRemote(); }
function startRemote() {
  if (server) return;
  server = http.createServer((req, res) => {
    const ip = req.socket.remoteAddress;
    const u = new URL(req.url, 'http://local');
    const isObs = u.pathname === '/obs' || u.pathname === '/obs/events', isApi = u.pathname.startsWith('/api/');
    if ((isObs && !C().obs) || (isApi && !C().api) || (!isObs && !isApi && !C().enabled)) { res.writeHead(404); return res.end('Switched off in SanctuaryCue'); }
    if (req.method === 'GET' && u.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(ROOT, 'app', 'remote.html')));
    }
    const f = failures.get(ip);
    if (f && f.until > Date.now()) { res.writeHead(429); return res.end('Too many attempts, wait a minute'); }
    if ((req.headers['x-pin'] || u.searchParams.get('pin')) !== C().pin) {
      const n = (f?.n || 0) + 1;
      failures.set(ip, { n, until: n >= 8 ? Date.now() + 60000 : 0 }); if (n === 3 || n === 8) log('warn', `phone remote: ${n} wrong PINs from ${ip}`);
      res.writeHead(401); return res.end('Wrong PIN');
    }
    failures.delete(ip);
    if (req.method === 'GET' && u.pathname === '/obs') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(obsPage());
    }
    if (req.method === 'GET' && u.pathname === '/obs/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 1500\n\n'); if (obsLive) res.write(`data: ${obsLive}\n\n`);
      obsClients.add(res); log('info', `OBS overlay connected from ${ip} (${obsClients.size} open)`);
      req.on('close', () => obsClients.delete(res));
      return;
    }
    if (isApi) {
      const cmd = decodeURIComponent(u.pathname.slice(5).replace(/\/+$/, ''));
      const reply = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(o)); };
      if (cmd === 'state') return reply(200, { service: remoteState.service, slide: remoteState.slide, next: remoteState.next, flags: remoteState.flags, timer: remoteState.timer });
      if (!API_CMDS.has(cmd)) return reply(404, { ok: false, error: 'unknown command', commands: [...API_CMDS, 'state'] });
      const q = Object.fromEntries(u.searchParams); delete q.pin;
      ctx.toMain('remote-cmd', { ...q, cmd, via: 'api' });
      return reply(200, { ok: true, cmd });
    }
    if (req.method === 'GET' && u.pathname === '/state') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ...remoteState, serverNow: Date.now() }));
    }
    if (req.method === 'POST' && u.pathname === '/cmd') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 10000) req.destroy(); });
      req.on('end', () => {
        try { const cmd = JSON.parse(body); ctx.toMain('remote-cmd', cmd); res.writeHead(204); res.end(); }
        catch { res.writeHead(400); res.end(); }
      });
      return;
    }
    res.writeHead(404); res.end();
  });
  server.on('error', e => { log('error', `phone remote: ${e.code || ''} ${e.message}`);
    server = null;
    ctx.toMain('remote-error', e.code === 'EADDRINUSE' ? `port ${C().port} is already in use` : e.message);
  });
  server.listen(C().port, '0.0.0.0', () => log('info', `phone remote on, port ${C().port}`));
}
function stopRemote() { if (server) { for (const r of obsClients) r.end(); obsClients.clear(); server.close(); log('info', 'phone remote off'); } server = null; }
setInterval(() => { for (const r of obsClients) r.write(': ping\n\n'); }, 15000).unref();

const remoteInfo = () => ({ enabled: C().enabled, obs: C().obs, api: C().api, pin: C().pin, port: C().port, urls: lanUrls(), local: `http://127.0.0.1:${C().port}`, running: !!server, obsClients: obsClients.size });
function register() {
  ipc.on('remote-state', 'main', (_e, s) => { remoteState = s; });
  ipc.handle('remote-info', 'any', () => remoteInfo());
  ipc.handle('remote-enable', 'main', (_e, on, which = 'enabled') => {
    if (!['enabled', 'obs', 'api'].includes(which)) return null;
    C()[which] = !!on; settings.saveCfg(); syncServer();
    if (which === 'obs' && !on) { for (const r of obsClients) r.end(); obsClients.clear(); obsLive = null; } log('info', `${which === 'enabled' ? 'phone remote' : which === 'obs' ? 'OBS overlay' : 'control links'} ${on ? 'on' : 'off'}`);
    return remoteInfo();
  });
  ipc.on('obs-live', 'main', (_e, s) => { if (typeof s !== 'string') return; obsLive = s; for (const r of obsClients) r.write(`data: ${s}\n\n`); });
  ipc.handle('remote-newpin', 'main', () => { C().pin = newPin(); settings.saveCfg(); return C().pin; });
}
module.exports = { register, syncServer, stopRemote, cfgDefaults };
