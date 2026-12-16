// The remote server: one small web server on the local network for three kinds of client, each switched on
// separately and each with its own credential (see auth.js):
//   phone remote  GET /  (the page, no credential), GET /state, POST /cmd           – PIN
//   OBS overlay   GET /obs, GET /obs/events                                         – OBS key
//   control links GET or POST /api/<command>, GET /api/state                        – control-link key
// Every request is checked for method, credential, command and parameters (control-api.js) before anything reaches
// the app. Bounded: connections, request size, time to send a request, wrong-credential tracking.
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const settings = require('./settings');
const auth = require('./auth');
const api = require('./control-api');
const obs = require('./obs-server');

const ROOT = path.join(__dirname, '..');
const C = () => settings.cfg();
const LIMITS = { connections: 50, bodyBytes: 4096, headersMs: 10000, requestMs: 15000, idleMs: 30000, keepAliveMs: 5000 };
let remoteState = {};
let server = null, serverErr = '';
const failures = new auth.FailureTracker();

function lanUrls() {
  const bind = C().bind;
  if (bind === 'local') return [];
  return Object.values(os.networkInterfaces()).flat()
    .filter(a => a && a.family === 'IPv4' && !a.internal && (bind === 'all' || a.address === bind)).map(a => `http://${a.address}:${C().port}`);
}
// The address to listen on: every network, only this computer, or one network card's address (which must be on this
// computer now; if it isn't, the server stays off rather than listening everywhere).
function listenHost() {
  const b = C().bind;
  if (b === 'local') return '127.0.0.1';
  if (b === 'all' || !b) return '0.0.0.0';
  const here = Object.values(os.networkInterfaces()).flat().some(a => a && a.address === b);
  if (!here) throw Object.assign(new Error(`the network address ${b} is not on this computer now (choose another in Phone remote)`), { code: 'ENOADDR' });
  return b;
}

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const send = (res, code, body, type = 'text/plain; charset=utf-8', extra = {}) => {
  if (res.headersSent) { try { res.end(); } catch {} return; }
  res.writeHead(code, { ...HEADERS, 'Content-Type': type, ...extra }); res.end(body);
};
const json = (res, code, o, extra) => send(res, code, JSON.stringify(o), 'application/json', extra);
const methodNotAllowed = (res, allow) => send(res, 405, 'Method not allowed', undefined, { Allow: allow });

// A browser page on another site must not drive SanctuaryCue: a request that says it comes from a web page (Origin)
// is accepted only from this server's own pages. Companion, Stream Deck and OBS send no Origin.
function sameOrigin(req) {
  const o = req.headers.origin; if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}
function readBody(req, res, max, done) {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') { send(res, 415, 'Send JSON'); req.resume(); return; }
  if (+req.headers['content-length'] > max) { send(res, 413, 'Too large', undefined, { Connection: 'close' }); req.destroy(); return; }
  let body = '', over = false;
  req.setEncoding('utf8');
  req.on('data', c => { if (over) return; body += c; if (body.length > max) { over = true; send(res, 413, 'Too large', undefined, { Connection: 'close' }); req.destroy(); } });
  req.on('end', () => { if (!over) done(body); });
  req.on('error', () => {});
}
// Pass a checked command to the operator console.
function toApp(cmd, via) { ctx.toMain('remote-cmd', { ...cmd, via }); }

function route(req, res) {
  const ip = req.socket.remoteAddress || '';
  const u = new URL(req.url, 'http://local');
  const p = u.pathname;
  const scope = p === '/obs' || p === '/obs/events' ? 'obs' : p === '/api' || p.startsWith('/api/') ? 'api' : 'phone';
  const on = scope === 'obs' ? C().obs : scope === 'api' ? C().api : C().enabled;
  if (!on) return send(res, 404, 'Switched off in SanctuaryCue');
  if (req.method === 'OPTIONS') return methodNotAllowed(res, 'GET, POST');   // no cross-site requests (no CORS)
  if (scope === 'phone' && p === '/') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed(res, 'GET');
    return send(res, 200, req.method === 'HEAD' ? '' : fs.readFileSync(path.join(ROOT, 'app', 'remote.html')), 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
  }
  if (failures.locked(ip)) return send(res, 429, 'Too many attempts, wait a minute', undefined, { 'Retry-After': '60' });
  if (!auth.credentialOk(scope, C(), u.searchParams, req.headers)) {
    const n = failures.fail(ip); if (n === 3 || n === 8) log('warn', `remote: ${n} wrong ${scope === 'phone' ? 'PINs' : 'keys'} from ${ip}`);
    return send(res, 401, scope === 'phone' ? 'Wrong PIN' : 'Wrong key');
  }
  failures.ok(ip);

  if (scope === 'obs') {
    if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
    if (p === '/obs') return send(res, 200, obs.obsPage(), 'text/html; charset=utf-8');
    if (!obs.addClient(req, res, ip)) return send(res, 503, `Too many overlays (${obs.MAX_CLIENTS})`);
    return;
  }
  if (scope === 'api') {
    let name; try { name = decodeURIComponent(p.slice(5).replace(/\/+$/, '')); } catch { return json(res, 400, { ok: false, error: 'bad address' }); }
    if (name === 'state') {
      if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
      return json(res, 200, { service: remoteState.service, slide: remoteState.slide, next: remoteState.next, flags: remoteState.flags, timer: remoteState.timer });
    }
    if (req.method !== 'GET' && req.method !== 'POST') return methodNotAllowed(res, 'GET, POST');
    const run = params => {
      const r = api.checkCommand('api', name, params, { perms: C().perms, privacyLocked: !!(remoteState.flags && remoteState.flags.privacyLock) });
      if (!r.ok) return json(res, r.status, { ok: false, error: r.error, ...(r.status === 404 ? { commands: [...api.API_NAMES, 'state'] } : {}) });
      toApp(r.cmd, 'api'); return json(res, 200, { ok: true, cmd: name });
    };
    const q = Object.fromEntries(u.searchParams); delete q.pin; delete q.key;
    if (req.method === 'GET') return run(q);
    if (!sameOrigin(req)) return json(res, 403, { ok: false, error: 'not from another web site' });
    if (!+req.headers['content-length'] && !req.headers['transfer-encoding']) return run(q);
    return readBody(req, res, LIMITS.bodyBytes, body => { const o = api.parseJsonObject(body, LIMITS.bodyBytes); if (!o) return json(res, 400, { ok: false, error: 'the body must be a JSON object' }); run({ ...q, ...o }); });
  }
  // the phone remote
  if (p === '/state') {
    if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
    return json(res, 200, { ...remoteState, serverNow: Date.now() });
  }
  if (p === '/cmd') {
    if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
    if (!sameOrigin(req)) return send(res, 403, 'Not from another web site');
    return readBody(req, res, LIMITS.bodyBytes, body => {
      const o = api.parseJsonObject(body, LIMITS.bodyBytes);
      if (!o) return send(res, 400, 'The body must be a JSON object');
      const r = api.checkCommand('phone', o.cmd, o, {});
      if (!r.ok) return send(res, r.status, r.error);
      toApp(r.cmd, 'phone'); res.writeHead(204, HEADERS); res.end();
    });
  }
  send(res, 404, 'Not found');
}

function syncServer() { if (C().enabled || C().obs || C().api) startRemote(); else stopRemote(); }
function startRemote() {
  if (server) return;
  let host; try { host = listenHost(); } catch (e) { serverErr = e.message; log('warn', 'remote: ' + e.message); ctx.toMain('remote-error', e.message); return; }
  const s = server = http.createServer((req, res) => {
    try { route(req, res); }
    catch (err) { log('error', `remote: ${req.method} ${String(req.url).replace(/([?&](pin|key)=)[^&]*/g, '$1***').slice(0, 120)}: ${err && err.message}`); try { send(res, 500, 'Something went wrong'); } catch {} }
  });
  s.maxConnections = LIMITS.connections;
  s.headersTimeout = LIMITS.headersMs; s.requestTimeout = LIMITS.requestMs; s.keepAliveTimeout = LIMITS.keepAliveMs;
  s.setTimeout(LIMITS.idleMs, sock => sock.destroy());
  s.on('clientError', (_e, sock) => { try { sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch {} });
  s.on('error', e => { log('error', `remote: ${e.code || ''} ${e.message}`);
    if (server === s) server = null;
    serverErr = e.code === 'EADDRINUSE' ? `port ${C().port} is already in use` : e.message;
    ctx.toMain('remote-error', serverErr);
  });
  s.listen(C().port, host, () => { serverErr = ''; log('info', `remote server on, port ${C().port}, ${host === '0.0.0.0' ? 'all networks' : host === '127.0.0.1' ? 'this computer only' : host}`); });
}
function stopRemote() { if (server) { obs.endAll(); server.close(); server.closeAllConnections?.(); log('info', 'remote server off'); } server = null; }
function restart() { stopRemote(); syncServer(); }

const remoteInfo = () => ({ enabled: C().enabled, obs: C().obs, api: C().api, pin: C().pin, obsKey: C().obsKey, apiKey: C().apiKey,
  legacyPin: !!C().legacyPin, perms: { ...C().perms }, bind: C().bind, port: C().port, urls: lanUrls(),
  local: `http://127.0.0.1:${C().port}`, running: !!server, error: serverErr, obsClients: obs.count(),
  nets: Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address) });
function register() {
  ipc.on('remote-state', 'main', (_e, s) => { if (s && typeof s === 'object') remoteState = s; });
  ipc.handle('remote-info', 'main', () => remoteInfo());
  ipc.handle('remote-enable', 'main', (_e, on, which = 'enabled') => {
    if (!['enabled', 'obs', 'api'].includes(which)) return null;
    C()[which] = !!on; settings.saveCfg(); syncServer();
    if (which === 'obs' && !on) obs.endAll(true);
    log('info', `${which === 'enabled' ? 'phone remote' : which === 'obs' ? 'OBS overlay' : 'control links'} ${on ? 'on' : 'off'}`);
    return remoteInfo();
  });
  // Remote settings: network, control-link permissions, whether old PIN addresses still work.
  ipc.handle('remote-set', 'main', (_e, o) => {
    if (!o || typeof o !== 'object') return remoteInfo();
    let rebind = false;
    if (o.bind !== undefined && auth.isBind(o.bind) && o.bind !== C().bind) { C().bind = o.bind; rebind = true; }
    if (o.perms && typeof o.perms === 'object') for (const k of auth.PERMS) if (typeof o.perms[k] === 'boolean') C().perms[k] = o.perms[k];
    if (typeof o.legacyPin === 'boolean') C().legacyPin = o.legacyPin;
    settings.saveCfg(); log('info', `remote settings: network ${C().bind}, control links may change ${auth.PERMS.filter(k => C().perms[k]).join(', ') || 'slides only'}${C().legacyPin ? ', old PIN addresses on' : ''}`);
    if (rebind) restart();
    return remoteInfo();
  });
  ipc.on('obs-live', 'main', (_e, s) => { if (typeof s === 'string') obs.setLive(s); });
  ipc.handle('remote-newpin', 'main', () => { C().pin = auth.newPin(); settings.saveCfg(); log('info', 'remote: new PIN'); return C().pin; });
  ipc.handle('remote-newkey', 'main', (_e, which) => {
    if (which !== 'obs' && which !== 'api') return null;
    C()[which + 'Key'] = auth.newKey(); settings.saveCfg(); log('info', `remote: new ${which === 'obs' ? 'OBS' : 'control-link'} key`);
    if (which === 'obs') obs.endAll();
    return remoteInfo();
  });
}
module.exports = { register, syncServer, stopRemote, cfgDefaults: auth.migrateCfg, LIMITS };
