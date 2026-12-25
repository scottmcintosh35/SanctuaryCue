// Pictures and videos for the full-service OBS Browser Source (1.41): GET /obs/media/<id>, with the OBS key.
// Only files the livestream shows now (or showed a few seconds ago, while it fades out) are given: the ids come from
// the live state the console sends (setLive), never from the request. While stream privacy is on there are none, and
// downloads already going are cut. The console sends a file's bytes in pieces when it is first asked for; they are
// kept in a temporary folder of this run, which is removed when SanctuaryCue closes (one left by a crash: at the next start).
// 1.46.1: everything here has a limit that is kept (LIMITS): the disk space of all files together, also those on their
// way; one file; how many files come from the console at once, and how many wait; how many downloads are open; how long
// a transfer may take or stand still; and the disk always keeps `freeBytes`. When a limit stops a file, the livestream
// carries on without it and `problem` says why (once per file and reason).
// No Electron here, so it can be tested on its own.
const fs = require('fs');
const path = require('path');

const GB = 1024 ** 3, PIECE = 8 * 1024 * 1024, KEEP_MS = 4000;
const LIMITS = { cacheBytes: 4 * GB, fileBytes: 4 * GB, freeBytes: 1 * GB, coming: 3, waiting: 24, asking: 40, open: 32, waitMs: 20000, comingMs: 15 * 60000, stallMs: 30000, openMs: 6 * 3600e3 };
const ID = /^[\w:.-]{1,80}$/;
const TYPE = /^(image|video)\/[\w.+-]{1,60}$/;

// every picture and video id in the live state (mediaId, however deep; a slide's design has them inside its elements)
function mediaIds(o, out = new Set(), depth = 0) {
  if (!o || typeof o !== 'object' || depth > 16) return out;
  for (const [k, v] of Object.entries(o)) {
    if (k === 'mediaId' && typeof v === 'string' && ID.test(v)) out.add(v);
    else if (v && typeof v === 'object') mediaIds(v, out, depth + 1);
  }
  return out;
}
// "bytes=a-b" for a file of n bytes: [from, to], null for the whole file, false when it can't be met
function byteRange(h, n) {
  if (!h) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h).trim()); if (!m || (!m[1] && !m[2])) return null;
  let a = m[1] ? +m[1] : Math.max(0, n - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  return a > b || a >= n ? false : [a, b];
}

// Folders left by a SanctuaryCue that ended without tidying up: named after its process, which is gone.
function sweep(dir, alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }) {
  const root = path.dirname(dir), m = /^(.*-)(\d+)$/.exec(path.basename(dir)); let n = 0; if (!m) return 0;
  let names; try { names = fs.readdirSync(root); } catch { return 0; }
  for (const name of names) {
    if (!name.startsWith(m[1])) continue; const x = /^(\d+)-[A-Za-z0-9]{6}$/.exec(name.slice(m[1].length));
    if (!x || (+x[1] !== +m[2] && alive(+x[1]))) continue;
    try { fs.rmSync(path.join(root, name), { recursive: true, force: true }); n++; } catch {}
  }
  return n;
}

function createObsMedia({ dir, ask, log = () => {}, now = () => Date.now(), problem = () => {}, limits = {}, free = null }) {
  const L = { ...LIMITS, ...limits };
  let allowed = new Map();            // id -> until (Infinity while the livestream shows it)
  const files = new Map();            // id -> {file, type, size, at, open}
  const coming = new Map();           // id -> {token, fh, file, type, size, total, seq, waiters, timer, started, chain, dead}
  const queue = [];                   // ids whose turn it is not yet (their entry in coming has started: 0)
  const open = new Map();             // response -> {id, end}
  const leaving = new Set();          // files being removed: their space counts until they are gone
  let n = 0, home = '', tokens = 0;   // home: this run's folder, made when first needed, with a name nobody can guess
  const told = new Map(), totals = { served: 0, refused: 0, evicted: 0, failed: 0 };
  const ok = id => { const u = allowed.get(id); return u !== undefined && u > now(); };
  const tell = (id, why, code) => { const k = id + '|' + code; if (told.has(k) && now() - told.get(k) < 60000) return; told.set(k, now()); if (told.size > 200) told.delete(told.keys().next().value); log('warn', `obs media: ${why}`); problem({ id, why, code }); };
  const used = (all = true) => { let s = 0; for (const f of files.values()) s += f.size; for (const c of coming.values()) s += Math.max(c.size, c.total || 0); for (const f of leaving) if (all || f.stuck) s += f.size; return s; };
  const freeSpace = () => { if (free) return free(); try { const s = fs.statfsSync(home || path.dirname(dir)); return s.bavail * s.bsize; } catch { return Infinity; } };

  function setLive(state) {
    const ids = state && !state.privacy ? mediaIds(state) : new Set(), t = now(), next = new Map();
    for (const id of ids) next.set(id, Infinity);
    if (state && !state.privacy) for (const [id, u] of allowed) if (!next.has(id)) { const e = Math.min(u, t + KEEP_MS); if (e > t) next.set(id, e); }
    allowed = next;
    for (const [res, o] of [...open]) if (!ok(o.id)) { o.end(); res.destroy(); }
    // what is no longer wanted isn't fetched to the end (it may be a big video, and the next one is waiting)
    for (const id of [...coming.keys()]) if (!ids.has(id)) fail(id, '');
  }
  function remove(f) { leaving.add(f); const tries = (k = 0) => fs.rm(f.file, { force: true }, e => { if (e) f.stuck = true; if (e && k < 20) setTimeout(tries, 500, k + 1).unref(); else leaving.delete(f); }); tries(); }
  const drop = id => { const f = files.get(id); if (!f) return; files.delete(id); remove(f); };
  // room for `more` bytes, of which `write` are still to be written: the files used longest ago go first, never one the
  // livestream shows or somebody is reading (one just removed doesn't count, unless Windows wouldn't let it go)
  function room(more, write) {
    let sum = used(false);
    for (const [id, f] of [...files].sort((a, b) => a[1].at - b[1].at)) { if (sum + more <= L.cacheBytes) break; if (ok(id) || f.open) continue; sum -= f.size; totals.evicted++; drop(id); }
    if (sum + more > L.cacheBytes) return 'cache';
    return freeSpace() - write < L.freeBytes ? 'disk' : '';
  }
  const WHY = { cache: 'there is no room for it in the space kept for OBS', disk: 'the disk is almost full' };
  function fail(id, why, code) {
    const c = coming.get(id); if (!c) return; coming.delete(id); clearTimeout(c.timer); c.dead = true;
    const q = queue.indexOf(id); if (q >= 0) queue.splice(q, 1);
    // after the piece being written: closed first, then removed
    if (c.started) { const f = { file: c.file, size: c.size }; if (c.file) leaving.add(f); c.chain = c.chain.then(async () => { try { if (c.fh) await c.fh.close(); } catch {} leaving.delete(f); if (c.file) remove(f); }); }
    if (why) { totals.failed++; tell(id, why, code || 'failed'); }
    c.waiters.forEach(w => w(null)); next();
  }
  function start(id, c) {
    c.started = now(); c.arm = () => { clearTimeout(c.timer); c.timer = setTimeout(() => fail(id, 'the console did not send a file', 'silent'), L.waitMs); if (c.timer.unref) c.timer.unref(); };
    c.arm(); ask(id, c.token);
  }
  function next() { while (queue.length && [...coming.values()].filter(c => c.started).length < L.coming) { const id = queue.shift(), c = coming.get(id); if (c) start(id, c); } }
  function want(id) {
    const f = files.get(id); if (f) { f.at = now(); return Promise.resolve(f); }
    return new Promise(res => {
      let c = coming.get(id);
      if (c) { if (c.waiters.length >= L.asking) { totals.refused++; return res(null); } c.waiters.push(res); return; }
      if (coming.size >= L.coming + L.waiting) { totals.refused++; tell(id, 'too many files are wanted at once', 'busy'); return res(null); }
      c = { token: ++tokens, fh: null, file: '', type: '', size: 0, total: 0, seq: 0, waiters: [res], timer: null, started: 0, chain: Promise.resolve(), dead: false };
      coming.set(id, c); queue.push(id); next();
    });
  }
  // One piece from the console, in order; the last one makes the file ready. false: not wanted (any more). Otherwise a
  // promise: true when it is on the disk, false when it could not be put there.
  // token: which request it answers (a file asked for again must not get the rest of an earlier answer); total: its size.
  function piece(id, seq, type, bytes, last, token, total) {
    const c = coming.get(id); if (!c || !c.started || (token !== undefined && token !== null && token !== c.token)) return false;
    if (!ok(id) || seq !== c.seq || bytes.byteLength > PIECE) { fail(id, ''); return false; }
    if (seq === 0) { if (!TYPE.test(type)) { fail(id, 'not a picture or video', 'type'); return false; } }
    const size = c.size + bytes.byteLength, was = Math.max(c.size, c.total), all = Math.max(size, c.total, seq === 0 && Number.isFinite(total) && total > 0 ? total : 0);
    if (all > L.fileBytes) { fail(id, `a file is bigger than ${Math.round(L.fileBytes / 1048576)} MB`, 'big'); return false; }
    if (now() - c.started > L.comingMs) { fail(id, 'a file took too long to come', 'slow'); return false; }
    const no = room(all - was, all - c.size); if (no) { fail(id, WHY[no], no); return false; }
    c.seq++; c.size = size; c.total = all;
    if (seq === 0) { try { if (!home) home = fs.mkdtempSync(dir + '-'); } catch (e) { fail(id, e.message, e.code); return false; } c.file = path.join(home, `m${++n}`); c.type = type; }
    clearTimeout(c.timer);
    const b = Buffer.from(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength), done = c.chain.then(async () => {
      if (c.dead) return false;
      try {
        if (!c.fh) c.fh = await fs.promises.open(c.file, 'wx', 0o600);
        for (let at = 0; at < b.length;) at += (await c.fh.write(b, at, b.length - at)).bytesWritten;
        if (last) { await c.fh.close(); c.fh = null; }
      } catch (e) { if (!c.dead) fail(id, e.code === 'ENOSPC' ? 'the disk is full' : e.message, e.code === 'ENOSPC' ? 'disk' : e.code); return false; }
      if (c.dead) return false;
      if (!last) { c.arm(); return true; }
      coming.delete(id); clearTimeout(c.timer);
      const f = { file: c.file, type: c.type, size: c.size, at: now(), open: 0 }; files.set(id, f); c.waiters.forEach(w => w(f)); next(); return true;
    });
    c.chain = done.catch(() => {}); return done;
  }
  async function serve(req, res, id) {
    const no = (code, text, more) => { if (code !== 404) totals.refused++; res.writeHead(code, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', ...more }); res.end(text); };
    if (!ID.test(id) || !ok(id)) return no(404, 'Not on the livestream now');
    if (open.size >= L.open) return no(503, 'Too many downloads at once', { 'Retry-After': '2' });
    let gone = false; req.on('close', () => { gone = true; });
    const f = await want(id); if (gone && res.destroyed) return;
    if (!f || !ok(id)) return no(404, 'Not on the livestream now');   // privacy may have come on while it was being fetched
    if (open.size >= L.open) return no(503, 'Too many downloads at once', { 'Retry-After': '2' });
    const r = byteRange(req.headers.range, f.size); if (r === false) { res.writeHead(416, { 'Content-Range': `bytes */${f.size}` }); return res.end(); }
    const [a, b] = r || [0, f.size - 1];
    res.writeHead(r ? 206 : 200, { 'Content-Type': f.type, 'Content-Length': f.size ? b - a + 1 : 0, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", ...(r ? { 'Content-Range': `bytes ${a}-${b}/${f.size}` } : {}) });
    if (req.method === 'HEAD' || !f.size) return res.end();
    f.open++; totals.served++;
    const s = fs.createReadStream(f.file, { start: a, end: b }), t0 = now();
    // a page that has stopped reading keeps neither the file open nor the connection: it asks for the rest when it wants it
    let sent = -1, still = null; const every = Math.max(20, Math.min(5000, L.stallMs / 4)); let quiet = 0;
    still = setInterval(() => { const at = s.bytesRead - (res.writableLength || 0); if (at !== sent) { sent = at; quiet = 0; } else quiet += every; if (quiet >= L.stallMs || now() - t0 > L.openMs) res.destroy(); }, every); if (still.unref) still.unref();
    const end = () => { if (!open.delete(res)) return; clearInterval(still); s.destroy(); f.open--; };
    open.set(res, { id, end }); res.on('close', end); s.on('error', () => res.destroy()); s.pipe(res);
  }
  function forget(id) { fail(id, ''); for (const [res, o] of [...open]) if (o.id === id) { o.end(); res.destroy(); } drop(id); }   // the file was replaced: asked for again next time
  function clear() { allowed = new Map(); for (const id of [...coming.keys()]) fail(id, ''); for (const [r, o] of [...open]) { o.end(); r.destroy(); } open.clear(); files.clear(); leaving.clear(); if (home) try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch {} home = ''; }
  return { setLive, piece, forget, serve, clear, sweep: () => sweep(dir), stats: () => ({ files: files.size, bytes: used(), coming: coming.size, waiting: queue.length, open: open.size, limit: L.cacheBytes, ...totals, allowed: [...allowed.keys()].filter(ok) }) };
}
module.exports = { createObsMedia, mediaIds, byteRange, sweep, PIECE, LIMITS };
