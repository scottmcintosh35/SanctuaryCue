// The OBS Browser Source: the app as one self-contained page (/obs), and the live slides as server-sent events
// (/obs/events; the connections themselves, and their limits, are in obs-clients.js). At most MAX_CLIENTS overlays at once.
const fs = require('fs');
const path = require('path');
const os = require('os');
const ctx = require('./context');
const { log } = require('./log');
const { createObsMedia } = require('./obs-media');
const { createObsClients, MAX_CLIENTS, PING_MS } = require('./obs-clients');

const ROOT = path.join(__dirname, '..');
// the pictures and videos of the full-service page (1.41): only what the livestream shows now
let lastProblem = null;
const media = createObsMedia({ dir: path.join(os.tmpdir(), `sanctuarycue-obs-${process.pid}`), ask: (id, token) => ctx.toMain('obs-media-need', id, token), problem: p => { lastProblem = { ...p, t: Date.now() }; ctx.toMain('obs-media-problem', { id: p.id, why: p.why, code: p.code }); }, log });
process.on('exit', () => media.clear());
// what a SanctuaryCue that crashed left in the temporary folder (after the start, so it holds nothing up)
setTimeout(() => { const n = media.sweep(); if (n) log('info', `obs media: removed ${n} temporary folder${n === 1 ? '' : 's'} left from before`); }, 20000).unref();
const clients = createObsClients({ log });
setInterval(() => clients.tick(), PING_MS).unref();

// The stylesheet and scripts index.html lists are put inside the page, so OBS needs nothing else from this server.
function obsPage() {
  const app = path.join(ROOT, 'app');
  const read = rel => { const p = path.resolve(app, rel); if (!p.startsWith(app + path.sep)) throw new Error('outside the app: ' + rel); return fs.readFileSync(p, 'utf8'); };
  return fs.readFileSync(path.join(app, 'index.html'), 'utf8')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => '<style>\n' + read(f) + '</style>')
    .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => '<script>\n' + read(f) + '</script>');
}
const addClient = (req, res, ip) => clients.add(req, res, ip);
// Privacy first: the media are cut off before the new state goes out.
function setLive(s) { let o = null; try { o = JSON.parse(s); } catch { return; } media.setLive(o); clients.setLive(s, o); }
function endAll(clear) { clients.endAll(clear); if (clear) media.setLive(null); }
const status = () => { const m = media.stats(); delete m.allowed; return { ...clients.status(), media: { ...m, problem: lastProblem && Date.now() - lastProblem.t < 600000 ? { why: lastProblem.why, code: lastProblem.code, t: lastProblem.t } : null } }; };
module.exports = { media, obsPage, addClient, setLive, endAll, alive: clients.alive, status, count: clients.count, MAX_CLIENTS };
