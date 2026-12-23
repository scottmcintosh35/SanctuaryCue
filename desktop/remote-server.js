// The remote server: one small web server on the local network for three kinds of client, each switched on
// separately and each with its own credential (see auth.js):
//   phone remote  GET /  (the page, no credential), GET /state, POST /cmd           – PIN
//   OBS overlay   GET /obs, /obs/events, /obs/alive                                     – OBS key
//   control links POST /api/<command> (GET too, if allowed), GET /api/state        – control-link key
// Every request is checked for host name, origin, method, credential, command and parameters (control-api.js) before
// anything reaches the app. Bounded: connections, request size, time to send a request, wrong-credential tracking.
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
const { obsLocal } = require('./obs-detect');
const { HEADERS, send, hostOk, originOk, readBody } = require('./http-util');

const ROOT = path.join(__dirname, '..');
const C = () => settings.cfg();
const LIMITS = { connections: 50, bodyBytes: 4096, headersMs: 10000, requestMs: 15000, idleMs: 30000, keepAliveMs: 5000 };
let remoteState = {};
let server = null, serverErr = '';
const failures = new auth.FailureTracker();

// Strict security: with the PIN and keys not encrypted (Windows can't, on this account), only this computer is served.
const strictLocal = () => !!C().strictSecure && !settings.credentialsEncrypted();
function lanUrls() {
  const bind = C().bind;
  if (bind === 'local' || strictLocal()) return [];
  return Object.values(os.networkInterfaces()).flat()
    .filter(a => a && a.family === 'IPv4' && !a.internal && (bind === 'all' || a.address === bind)).map(a => `http://${a.address}:${C().port}`);
}
// The address to listen on: every network, only this computer, or one network card's address (which must be on this
// computer now; if it isn't, the server stays off rather than listening everywhere).
function listenHost() {
  const b = C().bind;
  if (b === 'local' || strictLocal()) return '127.0.0.1';
  if (b === 'all' || !b) return '0.0.0.0';
  const here = Object.values(os.networkInterfaces()).flat().some(a => a && a.address === b);
  if (!here) throw Object.assign(new Error(`the network address ${b} is not on this computer now (choose another in Phone remote)`), { code: 'ENOADDR' });
  return b;
}

const json = (res, code, o, extra) => send(res, code, JSON.stringify(o), 'application/json', extra);
const methodNotAllowed = (res, allow) => send(res, 405, 'Method not allowed', undefined, { Allow: allow });

const safeUrl = req => String(req.url).replace(/([?&](pin|key)=)[^&]*/g, '$1***').slice(0, 120);
// Errors after the request was read (in a body callback): logged without credentials; a client that went away is
// only a note.
const bodyError = req => err => err && err.quiet ? log('info', `remote: ${req.method} ${safeUrl(req)}: ${err.message}`)
  : log('error', `remote: ${req.method} ${safeUrl(req)}: ${err && err.message}`);
// Old pre-1.35 PIN addresses still in use, for the migration assistant: when and from where each was last used.
const legacyUse = { obs: null, api: null }, legacySince = Date.now();
// Pass a checked command to the operator console.
function toApp(cmd, via) { ctx.toMain('remote-cmd', { ...cmd, via }); }

function route(req, res) {
  const ip = req.socket.remoteAddress || '';
  const u = new URL(req.url, 'http://local');
  const p = u.pathname;
  const scope = p === '/obs' || p === '/obs/events' || p === '/obs/alive' || p.startsWith('/obs/media/') ? 'obs' : p === '/api' || p.startsWith('/api/') ? 'api' : 'phone';
  const on = scope === 'obs' ? C().obs : scope === 'api' ? C().api : C().enabled;
  if (!on) return send(res, 404, 'Switched off in SanctuaryCue');
  // Strict security: whatever the server is listening on, nothing from another computer is answered (1.35.3; the
  // server is also moved to this computer only, but a request already on its way, or a rebind still pending, is refused)
  if (strictLocal() && !/^(127\.|::1$|::ffff:127\.)/.test(ip)) return send(res, 403, 'Strict security: this computer only');
  if (!hostOk(req.headers.host)) return send(res, 403, 'Use this computer\'s address');
  if (req.method === 'OPTIONS') return methodNotAllowed(res, 'GET, POST');   // no cross-site requests (no CORS)
  if (scope === 'phone' && p === '/') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed(res, 'GET');
    return send(res, 200, req.method === 'HEAD' ? '' : fs.readFileSync(path.join(ROOT, 'app', 'remote.html')), 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
  }
  if (failures.locked(ip)) return send(res, 429, 'Too many attempts, wait a minute', undefined, { 'Retry-After': '60' });
  if (!originOk(req)) return send(res, 403, 'Not from another web site');
  const how = auth.credentialHow(scope, C(), u.searchParams, req.headers);
  if (!how) {
    const n = failures.fail(ip); if (n === 3 || n === 8) log('warn', `remote: ${n} wrong ${scope === 'phone' ? 'PINs' : 'keys'} from ${ip}`);
    return send(res, 401, scope === 'phone' ? 'Wrong PIN' : 'Wrong key');
  }
  failures.ok(ip);
  if (how === 'pin' && scope !== 'phone') {
    const first = !legacyUse[scope]; legacyUse[scope] = { t: Date.now(), ip, n: (legacyUse[scope] ? legacyUse[scope].n : 0) + 1 };
    if (first) log('info', `remote: ${scope === 'obs' ? 'the OBS overlay' : 'a control link'} at ${ip} still uses an old PIN address`);
  }

  if (scope === 'obs') {
    if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
    if (p === '/obs') return send(res, 200, obs.obsPage(), 'text/html; charset=utf-8');
    if (p === '/obs/alive') return send(res, obs.alive(String(u.searchParams.get('c') || ''), parseInt(u.searchParams.get('n'), 10)) ? 200 : 410, '');   // 1.46.1: a page's answer to a ping
    if (p.startsWith('/obs/media/')) { let id = ''; try { id = decodeURIComponent(p.slice(11)); } catch {} return obs.media.serve(req, res, id).catch(e => { log('warn', 'obs media: ' + e.message); res.destroy(); }); }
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
    if (req.method === 'GET') {
      if (!C().apiGet) return json(res, 405, { ok: false, error: 'use POST (or allow GET in SanctuaryCue: Phone remote → control links)' }, { Allow: 'POST' });
      return run(q);
    }
    return readBody(req, res, LIMITS.bodyBytes, body => { if (!body.trim()) return run(q); const o = api.parseJsonObject(body, LIMITS.bodyBytes); if (!o) return json(res, 400, { ok: false, error: 'the body must be a JSON object' }); run({ ...q, ...o }); }, bodyError(req));
  }
  // the phone remote
  if (p === '/state') {
    if (req.method !== 'GET') return methodNotAllowed(res, 'GET');
    return json(res, 200, { ...remoteState, serverNow: Date.now() });
  }
  if (p === '/cmd') {
    if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
    return readBody(req, res, LIMITS.bodyBytes, body => {
      const o = api.parseJsonObject(body, LIMITS.bodyBytes);
      if (!o) return send(res, 400, 'The body must be a JSON object');
      const r = api.checkCommand('phone', o.cmd, o, {});
      if (!r.ok) return send(res, r.status, r.error);
      toApp(r.cmd, 'phone'); res.writeHead(204, HEADERS); res.end();
    }, bodyError(req));
  }
  send(res, 404, 'Not found');
}

// Save remote.json; if what is stored changed between encrypted and not, and Strict security is on, move the server
// at once (to this computer only, or back to the network). Returns whether the file was written.
function save() {
  const before = strictLocal(), ok = settings.saveCfg();
  if (strictLocal() !== before && server) { log('warn', `remote: the PIN and keys are ${settings.credentialsEncrypted() ? 'encrypted again' : 'no longer encrypted'}; strict security ${strictLocal() ? 'limits the remote to this computer' : 'lets phones connect again'}`); restart(); }
  return ok;
}
function syncServer() { if (C().enabled || C().obs || C().api) startRemote(); else stopRemote(); }
function startRemote() {
  if (server) return;
  let host; try { host = listenHost(); } catch (e) { serverErr = e.message; log('warn', 'remote: ' + e.message); ctx.toMain('remote-error', e.message); return; }
  const s = server = http.createServer((req, res) => {
    try { route(req, res); }
    catch (err) { log('error', `remote: ${req.method} ${safeUrl(req)}: ${err && err.message}`); try { send(res, 500, 'Something went wrong'); } catch {} }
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
  if (strictLocal() && C().bind !== 'local') log('warn', 'remote: Windows cannot encrypt the PIN and keys on this account and strict security is on, so only this computer is served (no phones)');
  s.listen(C().port, host, () => { serverErr = ''; log('info', `remote server on, port ${C().port}, ${host === '0.0.0.0' ? 'all networks' : host === '127.0.0.1' ? 'this computer only' : host}`); });
}
function stopRemote() { if (server) { obs.endAll(); server.close(); server.closeAllConnections?.(); log('info', 'remote server off'); } server = null; }
function restart() { stopRemote(); syncServer(); }

const remoteInfo = () => ({ enabled: C().enabled, obs: C().obs, api: C().api, pin: C().pin, obsKey: C().obsKey, apiKey: C().apiKey,
  legacyPin: !!C().legacyPin, legacyUse: { ...legacyUse }, legacySince, shortPin: auth.shortPin(C().pin), apiGet: !!C().apiGet,
  encrypted: settings.credentialsEncrypted(), storage: settings.storage(), strictSecure: !!C().strictSecure, limitedToLocal: strictLocal() && C().bind !== 'local', perms: { ...C().perms }, bind: C().bind, port: C().port, urls: lanUrls(),
  local: `http://127.0.0.1:${C().port}`, running: !!server, error: serverErr, obsClients: obs.count(), obsStatus: obs.status(),
  nets: Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a.address) });
function register() {
  ipc.on('remote-state', 'main', (_e, s) => { if (s && typeof s === 'object') remoteState = s; });
  ipc.handle('remote-info', 'main', () => remoteInfo());
  ipc.handle('remote-enable', 'main', (_e, on, which = 'enabled') => {
    if (!['enabled', 'obs', 'api'].includes(which)) return null;
    C()[which] = !!on; save(); syncServer();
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
    if (typeof o.apiGet === 'boolean') C().apiGet = o.apiGet;
    if (typeof o.strictSecure === 'boolean' && o.strictSecure !== !!C().strictSecure) { C().strictSecure = o.strictSecure; rebind = true; log('info', `remote: strict security ${o.strictSecure ? 'on' : 'off'}`); }
    save(); log('info', `remote settings: network ${C().bind}, control links may change ${auth.PERMS.filter(k => C().perms[k]).join(', ') || 'slides only'}${C().apiGet ? ', GET allowed' : ''}${C().legacyPin ? ', old PIN addresses on' : ''}`);
    if (rebind) restart();
    return remoteInfo();
  });
  ipc.on('obs-live', 'main', (_e, s) => { if (typeof s === 'string') obs.setLive(s); });
  ipc.handle('obs-media-piece', 'main', (_e, id, seq, type, bytes, last, token, total) => obs.media.piece(id, seq, type, bytes, last, token, total), false);
  ipc.on('obs-media-forget', 'main', (_e, id) => obs.media.forget(id));
  // is OBS on this computer set up for SanctuaryCue? Its own settings file says whether the WebSocket server is on and
  // on which port. The password in that file is not read out of it, logged or passed on (1.41).
  ipc.handle('obs-detect', 'main', () => obsLocal(process.env.APPDATA));
  ipc.handle('remote-newpin', 'main', () => { C().pin = auth.newPin(); save(); log('info', 'remote: new PIN'); return C().pin; });
  // The migration assistant's last step: old PIN addresses off and a new 6-digit PIN, in one go.
  ipc.handle('remote-retire-pin', 'main', () => { C().legacyPin = false; C().pin = auth.newPin(); legacyUse.obs = legacyUse.api = null; save(); log('info', 'remote: old PIN addresses turned off, new PIN'); return remoteInfo(); });
  ipc.handle('remote-newkey', 'main', (_e, which) => {
    if (which !== 'obs' && which !== 'api') return null;
    C()[which + 'Key'] = auth.newKey(); save(); log('info', `remote: new ${which === 'obs' ? 'OBS' : 'control-link'} key`);
    if (which === 'obs') obs.endAll();
    return remoteInfo();
  });
}
// For Diagnostics: the remote's state with no PIN, keys or addresses carrying them.
const status = () => ({ enabled: !!C().enabled, obs: !!C().obs, api: !!C().api, running: !!server, error: serverErr, bind: C().bind, port: C().port,
  encrypted: settings.credentialsEncrypted(), storage: settings.storage(), strictSecure: !!C().strictSecure, limitedToLocal: strictLocal() && C().bind !== 'local',
  legacyPin: !!C().legacyPin, shortPin: auth.shortPin(C().pin), apiGet: !!C().apiGet, obsClients: obs.count(), obsStatus: obs.status(), addressesWithFailedTries: [...failures.map.values()].filter(f => Date.now() - f.last < failures.forgetMs).length, lockedOut: [...failures.map.values()].filter(f => f.until > Date.now()).length });
module.exports = { register, syncServer, stopRemote, status, cfgDefaults: auth.migrateCfg, LIMITS };
