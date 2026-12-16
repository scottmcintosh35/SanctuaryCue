// Request checks for the remote server that don't need Electron, so they can be tested on their own
// (tests/unit/http-util.test.mjs runs them against a real HTTP server).
const net = require('net');

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) {
  if (res.headersSent || res.writableEnded || res.destroyed) { try { res.end(); } catch {} return; }
  res.writeHead(code, { ...HEADERS, 'Content-Type': type, ...extra }); res.end(body);
}

// The Host header must name this computer by address, by "localhost", or by a plain computer name (CHURCH-PC,
// church-pc.local). A web site's own name (evil.example) is refused: that is how a web page could otherwise reach
// SanctuaryCue through DNS rebinding.
function hostOk(hostHeader) {
  const h = String(hostHeader || '').trim().toLowerCase();
  if (!h) return false;
  const name = h.startsWith('[') ? h.slice(1, h.indexOf(']')) : h.replace(/:\d+$/, '');
  if (net.isIP(name)) return true;
  if (name === 'localhost') return true;
  return /^[a-z0-9-]{1,63}(\.local)?$/.test(name);
}
// Requests from a web page on another site are refused. Browsers say where a request comes from (Origin, and
// Sec-Fetch-Site); Companion, Stream Deck and OBS's own requests send neither, and SanctuaryCue's pages are same-origin.
function originOk(req) {
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const o = req.headers.origin;
  if (!o) return true;
  if (o === 'null') return false;
  try { return new URL(o).host === String(req.headers.host || '').toLowerCase(); } catch { return false; }
}
// A key sent as "Authorization: Bearer <key>" (the usual header), or as x-key.
function headerKey(headers) {
  const a = String(headers.authorization || '');
  const m = /^Bearer\s+(\S+)$/i.exec(a);
  return m ? m[1] : headers['x-key'] || '';
}

// Read a JSON request body: counted in bytes as they arrive (not characters), capped at `max`, decoded as strict
// UTF-8. Calls done(text) once with the whole body; otherwise answers 400 / 413 / 415 itself, or, when the client
// goes away half way, just stops. An error inside done() becomes a 500 and goes to onError.
// An empty body needs no Content-Type (Companion's POST without a body); anything in it must be JSON.
function readBody(req, res, max, done, onError = () => {}) {
  const chunks = []; let bytes = 0, finished = false;
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const notJson = () => send(res, 415, 'Send JSON (Content-Type: application/json)');
  if (type && type !== 'application/json') { notJson(); req.resume(); return; }
  const declared = req.headers['content-length'];
  if (declared !== undefined && !/^\d+$/.test(declared)) { refuse(400, 'Bad Content-Length'); return; }
  if (declared !== undefined && +declared > max) { refuse(413, 'Too large'); return; }
  function refuse(code, msg) {
    finished = true;
    res.once('finish', () => { try { req.socket && req.socket.destroy(); } catch {} });
    send(res, code, msg, undefined, { Connection: 'close' });
  }
  req.on('data', c => {
    if (finished) return;
    bytes += c.length;
    if (bytes > max) { refuse(413, 'Too large'); return; }
    chunks.push(c);
  });
  req.on('end', () => {
    if (finished) return; finished = true;
    if (!type && bytes) { notJson(); return; }
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes)); }
    catch { send(res, 400, 'The body is not UTF-8 text'); return; }
    try { done(text); }
    catch (err) { onError(err); send(res, 500, 'Something went wrong'); }
  });
  req.on('aborted', () => { if (!finished) { finished = true; onError(Object.assign(new Error('the request was cut off'), { code: 'ECUT', quiet: true })); } });
  req.on('error', err => { if (!finished) { finished = true; onError(Object.assign(err || new Error('request error'), { quiet: true })); } try { res.destroy(); } catch {} });
}
module.exports = { HEADERS, send, hostOk, originOk, headerKey, readBody };
