// Credentials for the remote server, kept separate for each kind of client:
//   phone  – the phone remote page: a PIN people type in (6 digits on new installs)
//   obs    – the OBS Browser Source: a long random key in its address
//   api    – control links (Stream Deck / Companion): another long random key
// All three come from the operating system's secure random generator (crypto), never Math.random, and are
// compared in constant time. No Electron here, so it can be tested on its own.
const crypto = require('crypto');
const net = require('net');
const { headerKey } = require('./http-util');

const newPin = (digits = 6) => String(crypto.randomInt(10 ** (digits - 1), 10 ** digits));
const newKey = () => crypto.randomBytes(18).toString('base64url');   // 24 characters, 144 bits
const isPin = p => typeof p === 'string' && /^\d{4,8}$/.test(p);
const isKey = k => typeof k === 'string' && /^[\w-]{16,64}$/.test(k);
// Constant-time comparison (hashing first makes the lengths equal, so the length is not given away either).
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const h = s => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b)) && a.length === b.length;
}

const PERMS = ['production', 'privacy', 'record'];
const isBind = b => b === 'all' || b === 'local' || (typeof b === 'string' && net.isIPv4(b));

// remote.json, brought up to date. `saved` is the file as read (null on a new install).
// Version 2 (1.35) adds the separate keys, permissions and network binding. An install from before 1.35 keeps its
// PIN, and its old addresses (?pin=) keep working for OBS and control links until the operator turns that off, so
// Companion buttons and OBS sources already set up don't stop working on the day of the update.
// Version 3 (1.35.1) adds apiGet: whether control links may change things with GET as well as POST. Installs that
// already had control links keep GET (their buttons use it); new installs take POST only.
const CFG_VER = 3;
function migrateCfg(saved) {
  const old = saved && typeof saved === 'object' ? saved : null;
  const upgrade = !!old && !(old.ver >= 2);
  const before3 = !!old && !(old.ver >= 3);
  const c = {
    enabled: !!(old && old.enabled), obs: !!(old && old.obs), api: !!(old && old.api),
    port: old && Number.isInteger(old.port) && old.port >= 1024 && old.port <= 65535 ? old.port : 18080,
    bind: old && isBind(old.bind) ? old.bind : 'all',
    pin: old && isPin(old.pin) ? old.pin : newPin(),
    obsKey: old && isKey(old.obsKey) ? old.obsKey : newKey(),
    apiKey: old && isKey(old.apiKey) ? old.apiKey : newKey(),
    legacyPin: upgrade ? true : !!(old && old.legacyPin),
    apiGet: before3 ? true : !!(old && old.apiGet),
    perms: {},
    ver: CFG_VER,
  };
  // control-link permissions: an upgrade keeps everything it could do before; a new install starts with privacy and
  // recording switched off (they change what reaches the livestream)
  const p = old && old.perms && typeof old.perms === 'object' ? old.perms : null;
  for (const k of PERMS) c.perms[k] = p && typeof p[k] === 'boolean' ? p[k] : upgrade ? true : k === 'production';
  // 1.35.2: refuse network access while Windows can't encrypt the PIN and keys (off unless chosen)
  c.strictSecure = !!(old && old.strictSecure === true);
  if (old && typeof old.ffmpeg === 'string') c.ffmpeg = old.ffmpeg;
  return c;
}

// Which credential each kind of client must show. `q` is the address's query (URLSearchParams), `h` the headers.
// Returns how the request proved itself: 'header' (key in Authorization: Bearer or x-key), 'key' (key in the address),
// 'pin' (the phone PIN, or an old pre-1.35 PIN address), or '' when it didn't.
function credentialHow(scope, cfg, q, h) {
  const pin = h['x-pin'] || q.get('pin') || '', hk = headerKey(h), key = hk || q.get('key') || '';
  if (scope === 'phone') return safeEqual(String(pin), cfg.pin) ? 'pin' : '';
  const k = scope === 'obs' ? cfg.obsKey : scope === 'api' ? cfg.apiKey : null;
  if (!k) return '';
  if (key) return safeEqual(String(key), k) ? hk ? 'header' : 'key' : '';
  return cfg.legacyPin && safeEqual(String(pin), cfg.pin) ? 'pin' : '';
}
const credentialOk = (scope, cfg, q, h) => !!credentialHow(scope, cfg, q, h);
// A PIN from before 1.35 (4 digits) is easier to guess than the 6-digit ones made now.
const shortPin = pin => typeof pin === 'string' && pin.length < 6;

// Wrong credentials, per address: after `limit` wrong tries the address waits `lockMs`. The list is bounded, so a flood
// of addresses can't fill memory; the oldest entries go first.
class FailureTracker {
  constructor({ limit = 8, lockMs = 60000, max = 500, forgetMs = 15 * 60000, now = Date.now } = {}) {
    Object.assign(this, { limit, lockMs, max, forgetMs, now }); this.map = new Map();
  }
  locked(ip) { const f = this.map.get(ip); return !!(f && f.until > this.now()); }
  fail(ip) {
    const t = this.now(), f = this.map.get(ip);
    const n = f && t - f.last < this.forgetMs ? f.n + 1 : 1;
    this.map.delete(ip); this.map.set(ip, { n, last: t, until: n >= this.limit ? t + this.lockMs : 0 });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
    return n;
  }
  ok(ip) { this.map.delete(ip); }
  get size() { return this.map.size; }
}
module.exports = { newPin, newKey, safeEqual, migrateCfg, credentialOk, credentialHow, shortPin, FailureTracker, isBind, PERMS, CFG_VER };
