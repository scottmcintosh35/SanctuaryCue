// The OBS Browser Source: the app as one self-contained page (/obs), and the live slides as server-sent events
// (/obs/events). At most MAX_CLIENTS overlays at once.
const fs = require('fs');
const path = require('path');
const { log } = require('./log');

const ROOT = path.join(__dirname, '..');
const MAX_CLIENTS = 10;
let obsLive = null;
const clients = new Set();

// The stylesheet and scripts index.html lists are put inside the page, so OBS needs nothing else from this server.
function obsPage() {
  const app = path.join(ROOT, 'app');
  const read = rel => { const p = path.resolve(app, rel); if (!p.startsWith(app + path.sep)) throw new Error('outside the app: ' + rel); return fs.readFileSync(p, 'utf8'); };
  return fs.readFileSync(path.join(app, 'index.html'), 'utf8')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => '<style>\n' + read(f) + '</style>')
    .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => '<script>\n' + read(f) + '</script>');
}
// A new overlay connection. False when there are already too many.
function addClient(req, res, ip) {
  if (clients.size >= MAX_CLIENTS) return false;
  req.socket.setTimeout(0);   // stays open; kept alive by the pings below
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
  res.write('retry: 1500\n\n'); if (obsLive) res.write(`data: ${obsLive}\n\n`);
  clients.add(res); log('info', `OBS overlay connected from ${ip} (${clients.size} open)`);
  const gone = () => clients.delete(res);
  req.on('close', gone); res.on('error', gone);
  return true;
}
function setLive(s) { obsLive = s; for (const r of clients) r.write(`data: ${s}\n\n`); }
function endAll(clear) { for (const r of clients) { try { r.end(); } catch {} } clients.clear(); if (clear) obsLive = null; }
setInterval(() => { for (const r of clients) r.write(': ping\n\n'); }, 15000).unref();
module.exports = { obsPage, addClient, setLive, endAll, count: () => clients.size, MAX_CLIENTS };
