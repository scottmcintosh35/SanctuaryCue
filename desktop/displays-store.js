// displays.json (1.37): this computer's displays and which output goes on which. It lives in the app data folder
// beside remote.json and is never in a backup or an export: display identities and assignments belong to this
// computer, while what each output shows belongs to the church's library (db.outputs) and travels with backups.
// No Electron here: the file is read and written by path, so it is unit tested (tests/unit/displays-store.test.mjs).
//
// { format: 'sanctuarycue-displays', v: 1,
//   identities: [{ key, name, label, size: [w, h], scale, pos: [x, y], lastSeen, lastId, confirmed }],   (display-registry.js)
//   trust: 1   (1.37.1) the identities carry `confirmed`; a 1.37.0 file is migrated once (see migrateTrust)
//   auth: 1    (1.37.2) the identities carry `use` ('operator' | 'audience' | 'confidence' | 'stream', or none): what
//              the display may show. Set once from how the displays were used (migrateAuth), then by the operator.
//   op: 1      (1.37.3) the operator's monitor has been looked for once (migrateOperator). Private windows fall back
//              only to a display whose use is 'operator', no longer to whatever display Windows calls primary.
//   assignments: { outputId: target },   target: 'auto' | 'window' | 'none' | { identity } | { group } | { display }
//   groups: [{ id, name, members: [identity key] }],   one output shown on several displays
//   autoPicks: { outputId: identity key },              the display Auto chose, kept across renumbering
//   legacy: { output | alt | foldback | foldback2: value }   the 1.36 Displays setting last taken over (see adoptScreens)
//   ...fields a later version added are kept as they are }
const fs = require('fs');
const path = require('path');
const registry = require('./display-registry');

const FORMAT = 'sanctuarycue-displays';
const ID_RE = /^[a-z0-9]{1,24}$/i;
const ROLE_OUT = { output: 'main', alt: 'alt', foldback: 'fb1', foldback2: 'fb2' };
const USES = ['operator', 'audience', 'confidence', 'stream'];
const LIMITS = { identities: 64, groups: 32, members: 16, assignments: 256, name: 40, label: 120 };

const empty = () => ({ format: FORMAT, v: 1, trust: 1, auth: 1, identities: [], assignments: {}, groups: [], autoPicks: {}, legacy: {} });
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
// text from the file, with control characters (line breaks, escape codes) made spaces, and cut to a length
const str = (v, max) => (typeof v === 'string' ? [...v].map(ch => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('').trim().slice(0, max) : '');
const int = (v, lo, hi) => (Number.isFinite(v) && Math.round(v) === v && v >= lo && v <= hi ? v : null);
const pair = (v, lo, hi) => (Array.isArray(v) && v.length === 2 && int(v[0], lo, hi) !== null && int(v[1], lo, hi) !== null ? [v[0], v[1]] : null);

// A target from the file or from the console, checked; anything else is null (and the output goes back to Auto).
function cleanTarget(t) {
  if (t === 'auto' || t === 'window' || t === 'none') return t;
  if (!isObj(t)) return null;
  if (typeof t.identity === 'string' && ID_RE.test(t.identity)) return { identity: t.identity };
  if (typeof t.group === 'string' && ID_RE.test(t.group)) return { group: t.group };
  if ((typeof t.display === 'string' || typeof t.display === 'number') && /^-?\d{1,20}$/.test(String(t.display))) return { display: String(t.display) };
  return null;
}
// The console sends targets as text: 'auto', 'window', 'none', 'id:<key>', 'group:<id>', or a display number.
function parseTarget(s) {
  s = String(s || '');
  if (s === 'auto' || s === 'window' || s === 'none') return s;
  let m;
  if ((m = /^id:([a-z0-9]{1,24})$/i.exec(s))) return { identity: m[1] };
  if ((m = /^group:([a-z0-9]{1,24})$/i.exec(s))) return { group: m[1] };
  if (/^-?\d{1,20}$/.test(s)) return { display: s };
  return null;
}
const targetText = t => (typeof t === 'string' ? t : t && t.identity ? 'id:' + t.identity : t && t.group ? 'group:' + t.group : t && t.display != null ? String(t.display) : 'auto');

// Checks everything read from the file. Returns { data, problems } where problems lists what was dropped (for the log).
function validate(raw) {
  const problems = [];
  if (!isObj(raw) || raw.format !== FORMAT) return { data: empty(), problems: ['not a SanctuaryCue displays file'] };
  const data = { ...raw, format: FORMAT, v: 1 };
  const ids = new Set();
  data.identities = (Array.isArray(raw.identities) ? raw.identities : []).slice(0, LIMITS.identities).filter(i => {
    if (!isObj(i) || typeof i.key !== 'string' || !ID_RE.test(i.key) || ids.has(i.key)) { problems.push('a display entry without a usable key'); return false; }
    ids.add(i.key); return true;
  }).map(i => ({ key: i.key, name: str(i.name, LIMITS.name) || 'Display', label: str(i.label, LIMITS.label),
    size: pair(i.size, 1, 32768), scale: Number.isFinite(i.scale) && i.scale >= 0.25 && i.scale <= 8 ? i.scale : 1,
    pos: pair(i.pos, -200000, 200000), lastSeen: Number.isFinite(i.lastSeen) ? i.lastSeen : 0,
    lastId: (typeof i.lastId === 'string' || typeof i.lastId === 'number') && /^-?\d{1,20}$/.test(String(i.lastId)) ? String(i.lastId) : '',
    confirmed: i.confirmed === true, ...(USES.includes(i.use) ? { use: i.use } : {}) }));
  const gids = new Set();
  data.groups = (Array.isArray(raw.groups) ? raw.groups : []).slice(0, LIMITS.groups).filter(g => {
    if (!isObj(g) || typeof g.id !== 'string' || !ID_RE.test(g.id) || gids.has(g.id)) { problems.push('a group without a usable id'); return false; }
    gids.add(g.id); return true;
  }).map(g => ({ id: g.id, name: str(g.name, LIMITS.name) || 'Group',
    members: [...new Set((Array.isArray(g.members) ? g.members : []).filter(k => typeof k === 'string' && ids.has(k)))].slice(0, LIMITS.members) }));
  data.assignments = {};
  for (const [k, t] of Object.entries(isObj(raw.assignments) ? raw.assignments : {}).slice(0, LIMITS.assignments)) {
    const c = ID_RE.test(k) ? cleanTarget(t) : null;
    if (c) data.assignments[k] = c; else problems.push(`the display chosen for output ${str(k, 24)}`);
  }
  data.autoPicks = {};
  for (const [k, v] of Object.entries(isObj(raw.autoPicks) ? raw.autoPicks : {})) if (ID_RE.test(k) && typeof v === 'string' && ids.has(v)) data.autoPicks[k] = v;
  data.legacy = {};
  for (const r of Object.keys(ROLE_OUT)) if (isObj(raw.legacy) && typeof raw.legacy[r] === 'string') data.legacy[r] = str(raw.legacy[r], 40);
  migrateTrust(data);
  // auth is kept only with the uses it stands for. authUses: how many identities had a use when 1.37.2 saved the file.
  // 1.37.1 keeps unknown top-level fields but drops unknown identity fields, so a file 1.37.1 saved after 1.37.2 has
  // auth: 1 and no uses at all: it is migrated again, instead of leaving every private output without its display.
  const uses = data.identities.filter(i => i.use).length;
  if (raw.auth !== 1 || (Number.isInteger(raw.authUses) && raw.authUses > 0 && uses === 0)) delete data.auth;
  delete data.authUses;
  // op is kept only while the uses it was looked for with are there
  if (raw.op !== 1 || data.auth !== 1) delete data.op;
  return { data, problems };
}
// 1.37.0 → 1.37.1: a display the operator already used (chosen for an output, a member of a group, or kept by Auto)
// counts as confirmed, so a church's confidence monitors keep working after the update. Displays that were only seen
// are not: a private output is never put on them until the operator chooses or confirms them. Runs once (trust: 1).
function migrateTrust(data) {
  if (data.trust === 1) return false;
  const used = new Set();
  for (const t of Object.values(data.assignments)) if (t && t.identity) used.add(t.identity);
  for (const g of data.groups) for (const k of g.members) used.add(k);
  for (const k of Object.values(data.autoPicks)) used.add(k);
  for (const i of data.identities) if (used.has(i.key)) i.confirmed = true;
  data.trust = 1;
  return true;
}

// Reads the file. A missing file is a fresh start; a damaged one is kept aside (displays.json.damaged) and reported,
// and SanctuaryCue starts as if new (every output on Auto): it never stops starting because of this file.
function load(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return { data: empty(), error: e.code === 'ENOENT' ? '' : `could not be read (${e.code || e.message})`, fresh: true }; }
  let raw;
  try { raw = JSON.parse(text); } catch {
    try { fs.renameSync(file, file + '.damaged'); } catch {}
    return { data: empty(), error: 'was damaged and was kept aside as displays.json.damaged; every output is on Auto until displays are chosen again', fresh: true };
  }
  const { data, problems } = validate(raw);
  if (problems.length && problems[0] === 'not a SanctuaryCue displays file') {
    try { fs.renameSync(file, file + '.damaged'); } catch {}
    return { data, error: 'was not a SanctuaryCue displays file and was kept aside as displays.json.damaged', fresh: true };
  }
  return { data, error: problems.length ? `had ${problems.length} entr${problems.length === 1 ? 'y' : 'ies'} that could not be used (${problems.slice(0, 3).join('; ')})` : '' };
}
// Writes the file in one step (a temporary file, then renamed over it), as settings.js writes remote.json.
function save(file, data) {
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const out = data && data.auth === 1 ? { ...data, authUses: data.identities.filter(i => i.use).length } : data;
  fs.writeFileSync(tmp, JSON.stringify(out, null, 1));
  fs.renameSync(tmp, file);
}

// Takes over the four screens' display choices from the library's Displays settings (db.settings.screens), the way
// 1.36 kept them. Run whenever the console sends its settings. A role is taken over only when its value differs from
// the one taken over last time: the first start of 1.37 (the migration), a library restored from a backup or opened
// in 1.36 and back, or a script that changed the setting. Choices made in the Display Manager record the value they
// write to the library, so they are not taken over again. An Electron display id becomes the identity of that display
// when it is connected; one that is not connected is kept as it is (it behaves as in 1.36 until it comes back).
// Running it twice with the same settings changes nothing. Returns the outputs whose choice changed.
function adoptScreens(data, screens, displays) {
  const changed = [];
  if (!isObj(screens)) return changed;
  const learned = registry.learn(data.identities, displays);
  for (const [role, out] of Object.entries(ROLE_OUT)) {
    const v = str(String((isObj(screens[role]) && screens[role].display) || 'auto'), 40);
    if (data.legacy[role] === v) continue;
    data.legacy[role] = v;
    let t = parseTarget(v) || 'auto';
    if (t.display != null) {
      const key = Object.keys(learned.match.byKey).find(k => learned.match.byKey[k] === t.display);
      if (key) { data.identities = learned.identities; t = { identity: key }; }
    }
    data.assignments[out] = t; delete data.autoPicks[out]; changed.push(out);
  }
  return changed;
}

// 1.37.1 → 1.37.2: what each display may show, from how it was used, so a church's displays keep working after the
// update. kindOf(output id) → 'audience' | 'confidence' | 'stream' | null (an output not known yet: left alone).
// - a display chosen for a private output, a member of a group chosen for one, or the display a private output on Auto
//   kept (all confirmed displays in 1.37.1) gets that output's kind: it keeps showing what it showed
// - a display only audience outputs used gets 'audience'
// - a display used by two kinds of private output, or by a private and an audience output, gets no use: the private
//   outputs on it wait (a window on the operator's monitor) until the operator sets its use in the Display Manager
// - displays only seen get no use. Runs once (auth: 1); identities that already have a use keep it.
function migrateAuth(data, kindOf) {
  if (data.auth === 1) return false;
  const kinds = {};   // identity key -> Set of kinds
  const add = (k, kind) => { if (k && kind) (kinds[k] ||= new Set()).add(kind); };
  const members = id => ((data.groups.find(g => g.id === id) || {}).members) || [];
  for (const [o, t] of Object.entries(data.assignments)) {
    const kind = kindOf(o); if (!kind || !t || typeof t !== 'object') continue;
    if (t.identity) add(t.identity, kind); else if (t.group) for (const k of members(t.group)) add(k, kind);
  }
  for (const [o, k] of Object.entries(data.autoPicks)) add(k, kindOf(o));
  for (const i of data.identities) {
    if (i.use || !kinds[i.key]) continue;
    const ks = [...kinds[i.key]];
    if (ks.length === 1 && (ks[0] === 'audience' || i.confirmed)) i.use = ks[0];
  }
  data.auth = 1;
  return true;
}
// 1.37.2 → 1.37.3, and on a new computer: which display is the operator's own. Until 1.37.3 a private window with no
// display of its own went to the display Windows calls primary, whichever that was at the moment. Now it goes only to a
// display set for the operator, so one is set once, here, if SanctuaryCue can be sure which it is:
// the primary display at this moment is also the display the console is on (consoleId), it is connected and sure (not
// an identical monitor that moved), no use is set for it, and no output, group or Auto choice uses it. It is then set
// for the operator and confirmed. Otherwise none is set (a projector that Windows made primary because the operator's
// monitor was unplugged is used by an output, so it is never taken), and private outputs with no display of their
// own are hidden until the operator sets one (Display Manager → May show → The operator). Runs once (op: 1).
// match: display-registry.js match(); returns { key, name } of the display set, { kept: true } when one already was
// set, or { none: reason }.
function migrateOperator(data, match, primaryId, consoleId) {
  if (data.op === 1) return null;
  data.op = 1;
  if (data.identities.some(i => i.use === 'operator')) return { kept: true };
  const key = Object.keys(match.byKey || {}).find(k => match.byKey[k] === String(primaryId));
  const i = key && data.identities.find(x => x.key === key);
  if (!i) return { none: 'the primary display is not known yet' };
  if (consoleId == null || String(consoleId) !== String(primaryId)) return { none: 'the console is not on the primary display' };
  if (match.status[key] !== 'connected' || !match.sure[key]) return { none: 'SanctuaryCue is not sure which display the primary display is' };
  if (i.use) return { none: `the primary display is set for ${i.use}` };
  const used = Object.values(data.assignments).some(t => t && typeof t === 'object' && (t.identity === key || (t.group && ((data.groups.find(g => g.id === t.group) || {}).members || []).includes(key))))
    || data.groups.some(g => g.members.includes(key)) || Object.values(data.autoPicks).includes(key);
  if (used) return { none: 'the primary display is used by an output' };
  i.use = 'operator'; i.confirmed = true; i.lastId = String(primaryId);
  return { key, name: i.name };
}
module.exports = { USES, migrateAuth, migrateOperator, FORMAT, ROLE_OUT, LIMITS, empty, validate, load, save, cleanTarget, parseTarget, targetText, adoptScreens, migrateTrust, ID_RE };
