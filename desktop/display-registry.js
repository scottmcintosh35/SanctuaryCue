// The physical displays SanctuaryCue has seen on this computer, and which connected display is which (1.37).
// No Electron here, so it is unit tested (tests/unit/display-registry.test.mjs).
//
// Windows renumbers displays (Electron's display id) after sleep, a dock reconnecting or a driver update, so an id is
// never used to recognise a display. A saved identity is matched to a connected display by what the display reports:
//   1. its name (Electron's `label`, from the monitor's EDID), its resolution in pixels and its position;
//   2. name and resolution, when only one connected display could be it;
//   3. name and position (the same monitor at another resolution);
//   4. name alone, when it is the only one of its kind;
//   (a display that reports no name is matched by resolution and position the same way.)
// Matching is one to one. Identical monitors (same name and resolution: the development PC has three DELL P2719H) are
// told apart by position only. When two or more saved displays could each be two or more connected displays, none of
// them is matched: they are "ambiguous", and the operator confirms which is which (Identify). Windows gives no serial
// number or connector, so nothing better is possible, and guessing could put a confidence monitor's notes or the
// livestream on the room's projector.
//
// identity: { key, name, label, size: [w, h] (pixels), scale, pos: [x, y], lastSeen, lastId, confirmed }
//   lastId (1.37.1): the Electron id the display had when SanctuaryCue was last sure of it
//   confirmed (1.37.1): the operator vouched for this display (chose it for an output, confirmed it after Identify,
//              put it in a group, or the 1.37.0 file already used it). Confidence, pastor and livestream outputs go
//              automatically only to confirmed displays.
//
// Trust (1.37.1): a connected identity is "sure" when nothing about it could be another display: no other saved or
// connected display has the same name and resolution, or (for identical monitors) both its Electron id and its
// position are the ones it had when SanctuaryCue was last sure of it. Identical monitors that were renumbered, swapped
// positions or were rearranged are matched (audience outputs follow them by position, as 1.37.0 did) but are not sure:
// private outputs wait for the operator to confirm them.
// display (normalised from Electron): { id, label, w, h, scale, x, y, primary }

const KEY_RE = /^[a-z0-9]{1,24}$/i;
const norm = d => {
  const b = d.bounds || {}, s = +d.scaleFactor || 1;
  return { id: String(d.id), label: String(d.label || ''), w: Math.round((+b.width || 0) * s), h: Math.round((+b.height || 0) * s),
    scale: s, x: +b.x || 0, y: +b.y || 0, primary: !!d.primary };
};
const sameLabel = (i, d) => String(i.label || '') === d.label;
const sameSize = (i, d) => Array.isArray(i.size) && i.size[0] === d.w && i.size[1] === d.h;
const samePos = (i, d) => Array.isArray(i.pos) && i.pos[0] === d.x && i.pos[1] === d.y;

// The rules, in order: each takes (identity, display) and says whether the display could be that identity.
const TIERS = [
  (i, d) => sameLabel(i, d) && sameSize(i, d) && samePos(i, d),
  (i, d) => sameLabel(i, d) && sameSize(i, d),
  (i, d) => !!d.label && sameLabel(i, d) && samePos(i, d),
  (i, d) => !!d.label && sameLabel(i, d),
];

// identities: saved; displays: connected (Electron's, or already normalised). Returns
//   byKey:  { key: displayId }             matched and connected
//   status: { key: 'connected' | 'missing' | 'ambiguous' }
//   candidates: { key: [displayId] }       for an ambiguous identity: the displays it could be
//   unknown: [displayId]                   connected displays no identity matched (and no ambiguous one could be)
function match(identities, displays) {
  const ds = (displays || []).map(d => ('w' in d ? d : norm(d)));
  const ids = (identities || []).filter(i => i && KEY_RE.test(String(i.key)));
  const byKey = {}, status = {}, candidates = {};
  const freeI = new Set(ids.map(i => i.key)), freeD = new Set(ds.map(d => d.id));
  const contested = new Set();   // identities found ambiguous at some rule: never matched by a later, looser rule
  for (const rule of TIERS) {
    // what each remaining identity could be under this rule
    // (a display an ambiguous identity could be is not given to another identity by a looser rule)
    const held = new Set([...contested].flatMap(k => candidates[k] || []));
    const opts = new Map();
    for (const i of ids) if (freeI.has(i.key) && !contested.has(i.key)) {
      const c = ds.filter(d => freeD.has(d.id) && !held.has(d.id) && rule(i, d)).map(d => d.id);
      if (c.length) opts.set(i.key, c);
    }
    // how many identities want each display
    const want = new Map();
    for (const c of opts.values()) for (const id of c) want.set(id, (want.get(id) || 0) + 1);
    for (const [key, c] of opts) {
      if (c.length === 1 && want.get(c[0]) === 1) { byKey[key] = c[0]; status[key] = 'connected'; freeI.delete(key); freeD.delete(c[0]); }
      else { contested.add(key); candidates[key] = c; }
    }
  }
  for (const i of ids) {
    if (status[i.key]) continue;
    if (contested.has(i.key)) {
      // still ambiguous only if one of its candidates is still free; otherwise each was taken by a sure match
      const c = (candidates[i.key] || []).filter(id => freeD.has(id));
      if (c.length) { status[i.key] = 'ambiguous'; candidates[i.key] = c; continue; }
      delete candidates[i.key];
    }
    status[i.key] = 'missing';
  }
  const held = new Set(Object.values(candidates).flat());
  const unknown = ds.filter(d => freeD.has(d.id) && !held.has(d.id)).map(d => d.id);
  // trust: is each matched identity certainly that display? (see the top of this file)
  const sure = {}, twin = {}, confirmed = {};
  for (const i of ids) {
    if (i.confirmed === true) confirmed[i.key] = true;
    if (status[i.key] !== 'connected') continue;
    const d = ds.find(x => x.id === byKey[i.key]);
    const t = ids.some(o => o.key !== i.key && String(o.label || '') === String(i.label || '') && Array.isArray(o.size) && Array.isArray(i.size) && o.size[0] === i.size[0] && o.size[1] === i.size[1])
      || ds.some(o => o.id !== d.id && o.label === d.label && o.w === d.w && o.h === d.h);
    twin[i.key] = t;
    sure[i.key] = !t || (String(i.lastId || '') === d.id && samePos(i, d));
  }
  return { byKey, status, candidates, unknown, sure, twin, confirmed };
}
// Is this connected display one a private output may be put on without asking? Its identity is matched, sure and
// confirmed. Returns the identity key, or ''.
function trustedKey(m, displayId) {
  const k = Object.keys(m.byKey || {}).find(x => m.byKey[x] === String(displayId));
  return k && m.sure && m.sure[k] && m.confirmed && m.confirmed[k] ? k : '';
}

// A short key no other identity has.
function newKey(identities) {
  const used = new Set((identities || []).map(i => i.key));
  for (let n = 1; ; n++) if (!used.has('d' + n)) return 'd' + n;
}
// A name for a display seen for the first time: its own name when it has one, numbered when there are several.
function defaultName(d, identities) {
  const base = d.label ? d.label : `Display ${d.w}×${d.h}`;
  const names = new Set((identities || []).map(i => String(i.name || '').toLowerCase()));
  if (!names.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!names.has(`${base} (${n})`.toLowerCase())) return `${base} (${n})`;
}

// After matching: remember every connected display. A matched identity takes the display's current details (so a
// monitor moved or set to another resolution is followed); a new display gets an identity of its own. Nothing is
// learned for displays an ambiguous identity could be: that waits for the operator. Returns the new list (the input
// is not changed) and the result of matching it again.
function learn(identities, displays, now = Date.now()) {
  const ds = (displays || []).map(d => ('w' in d ? d : norm(d)));
  const m = match(identities, ds);
  const out = (identities || []).filter(i => i && KEY_RE.test(String(i.key))).map(i => ({ ...i }));
  for (const i of out) {
    const id = m.byKey[i.key]; if (!id) continue;
    const d = ds.find(x => x.id === id);
    // an identical monitor that is not sure keeps the id and position it was last sure of: only the operator's
    // confirmation makes it sure again (otherwise the next look would trust a guess)
    if (m.sure[i.key]) Object.assign(i, { label: d.label, size: [d.w, d.h], scale: d.scale, pos: [d.x, d.y], lastSeen: now, lastId: d.id });
    else i.lastSeen = now;
  }
  for (const id of m.unknown) {
    const d = ds.find(x => x.id === id);
    out.push({ key: newKey(out), name: defaultName(d, out), label: d.label, size: [d.w, d.h], scale: d.scale, pos: [d.x, d.y], lastSeen: now, lastId: d.id, confirmed: false });
  }
  return { identities: out, match: match(out, ds) };
}

// The operator says which connected display a saved one is (after Identify). The identity takes that display's
// details; another identity that matched that display exactly is moved out of the way (its position cleared), so the
// next match is sure. Returns the new list, or null when the key or display is not known.
function confirm(identities, displays, key, displayId) {
  const ds = (displays || []).map(d => ('w' in d ? d : norm(d)));
  const d = ds.find(x => x.id === String(displayId));
  const out = (identities || []).map(i => ({ ...i }));
  const i = out.find(x => x.key === key);
  if (!d || !i) return null;
  const before = match(out, ds);
  for (const o of out) if (o !== i && before.byKey[o.key] === d.id) { o.pos = null; o.lastId = ''; }
  // another identity that was last sure of this display's id gives it up (the operator says it is this one)
  for (const o of out) if (o !== i && String(o.lastId || '') === d.id) o.lastId = '';
  Object.assign(i, { label: d.label, size: [d.w, d.h], scale: d.scale, pos: [d.x, d.y], lastSeen: Date.now(), lastId: d.id, confirmed: true });
  return out;
}

module.exports = { match, learn, confirm, trustedKey, norm, newKey, defaultName, KEY_RE };
