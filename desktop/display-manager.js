// The Display Manager's state in the main process (1.37): this computer's displays (display-registry.js), which
// output goes on which (displays.json, displays-store.js), and where each output is placed now (display-plan.js).
// windows.js asks it where a screen belongs; the console's Display Manager reads and changes it over IPC.
//
// The console tells it about outputs in two messages: 'screens-config' (the four screens' 1.36 settings, as before)
// and 'outputs-config' (the church's own outputs: id, name, on or off, kind). Assignments are made with
// 'display-assign'. Every channel is for the operator console only, and every argument is checked here as well as by
// its schema (ipc-schema.js).
const { app, screen } = require('electron');
const path = require('path');
const ipc = require('./ipc');
const { log } = require('./log');
const store = require('./displays-store');
const registry = require('./display-registry');
const plan = require('./display-plan');

const BUILTIN = [{ id: 'main', role: 'output', name: 'Output' }, { id: 'alt', role: 'alt', name: 'Alternate output' },
  { id: 'fb1', role: 'foldback', name: 'Foldback', sensitive: true }, { id: 'fb2', role: 'foldback2', name: 'Foldback 2', sensitive: true }];
const OUT_ID_RE = /^[a-z0-9]{2,24}$/;
const KINDS = ['audience', 'confidence', 'stream'];

let data = store.empty(), file = '', loadError = '';
// the four screens' settings as the console last sent them (1.36's db.settings.screens)
let screensCfg = { output: { display: 'auto' }, alt: { enabled: false, display: 'auto' }, foldback: { enabled: false, display: 'auto' }, foldback2: { enabled: false, display: 'auto' } };
let outputsCfg = [];   // the church's own outputs: [{ id, name, enabled, kind, sensitive, onMissing, size, video }]
let names = {};        // output id -> name, the built-in ones included (renamed in the Display Manager)
let openIds = () => [];  // which outputs have a window open (windows.js says)
const setOpenIds = fn => { openIds = fn; };
// every window that draws an output now, copies included (windows.js says): [{ id, copy, w, h, own, extra }]
let windowInfo = () => [];
const setWindowInfo = fn => { windowInfo = fn; };
// windows.js re-places the windows after a change made here (an assignment, a group changed or deleted, a display
// confirmed or forgotten), at once: a private output must not stay where it no longer belongs until the next check
let changedHook = () => {};
const onChanged = fn => { changedHook = fn; };
const changed = why => { try { changedHook(why); } catch (e) { log('warn', `displays: could not re-place the screens: ${e.message}`); } };

function init() {
  file = path.join(app.getPath('userData'), 'displays.json');
  const r = store.load(file); data = r.data; loadError = r.error;
  if (r.error) log('warn', `displays.json ${r.error}`);
  else log('info', `displays: ${data.identities.length} known display${data.identities.length === 1 ? '' : 's'}, ${Object.keys(data.assignments).length} output${Object.keys(data.assignments).length === 1 ? '' : 's'} assigned`);
}
let saveT = null;
const saveNow = () => { clearTimeout(saveT); saveT = null; try { store.save(file, data); } catch (e) { log('warn', `displays.json could not be saved: ${e.code || e.message}`); } };
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 300); };

const primaryId = () => screen.getPrimaryDisplay().id;
const displaysNow = () => { const p = primaryId(); return screen.getAllDisplays().map(d => ({ ...d, primary: d.id === p })); };
const sameIgnoringTime = (a, b) => JSON.stringify(a.map(({ lastSeen: _l, ...x }) => x)) === JSON.stringify(b.map(({ lastSeen: _l, ...x }) => x));

// Learns the displays connected now (new ones get a name), follows matched ones that moved or changed resolution,
// and turns a 1.36 display number into that display's identity once it is connected.
function refresh() {
  const ds = displaysNow();
  const l = registry.learn(data.identities, ds);
  let changed = !sameIgnoringTime(data.identities, l.identities);
  data.identities = l.identities;
  for (const [out, t] of Object.entries(data.assignments)) {
    if (!t || t.display == null) continue;
    const key = Object.keys(l.match.byKey).find(k => l.match.byKey[k] === String(t.display));
    if (key) { data.assignments[out] = { identity: key }; changed = true; }
  }
  if (changed) saveSoon();
  return { ds, match: l.match };
}

const builtinEnabled = b => b.id === 'main' || !!(screensCfg[b.role] && screensCfg[b.role].enabled);
// Where an output goes when nothing was chosen in the Display Manager: the 1.36 setting for the four screens; Auto for
// an audience output of the church's own; in a window for a confidence or livestream one (it is never guessed onto
// a display: the operator chooses it).
function defaultTarget(o) {
  const b = BUILTIN.find(x => x.id === o.id);
  if (b) return store.parseTarget(String((screensCfg[b.role] && screensCfg[b.role].display) || 'auto')) || 'auto';
  return o.sensitive ? 'window' : 'auto';
}
function outputsList() {
  return [...BUILTIN.map(b => ({ id: b.id, enabled: builtinEnabled(b), sensitive: !!b.sensitive, kind: b.sensitive ? 'confidence' : 'audience' })), ...outputsCfg.map(o => ({ ...o }))]
    .map(o => ({ ...o, target: data.assignments[o.id] || defaultTarget(o), autoPick: data.autoPicks[o.id] }));
}
// Where every output belongs now. Auto's choices are remembered by display identity (autoPicks), so the same physical
// display is kept when Windows renumbers them.
function resolveAll() {
  const { ds, match } = refresh();
  const groups = Object.fromEntries(data.groups.map(g => [g.id, g.members]));
  // 1.37.2: what each display may show; only once the displays file has been migrated (until the console has said
  // which outputs are private, the 1.37.1 rules apply, so nothing moves while the app starts)
  const ident = data.auth === 1 ? { ...match, use: Object.fromEntries(data.identities.map(i => [i.key, i.use || ''])) } : match;
  const res = plan.resolve(outputsList(), ds, primaryId(), ident, groups);
  for (const [id, r] of Object.entries(res)) {
    if (!r.auto || r.state !== 'display') continue;
    const key = Object.keys(match.byKey).find(k => match.byKey[k] === String(r.displays[0].id));
    if (key && data.autoPicks[id] !== key) { data.autoPicks[id] = key; saveSoon(); }
  }
  return { res, ds, match };
}
// Is this output's content private (sermon notes, stage messages, the livestream's look)? The two Foldbacks and the
// church's confidence and livestream outputs. Used for placement and for routing the private live state.
// The kind of an output ('audience' | 'confidence' | 'stream'), or null for one not known.
const kindOf = id => { const b = BUILTIN.find(x => x.id === id); if (b) return b.sensitive ? 'confidence' : 'audience'; const c = custom(id); return c ? c.kind : null; };
// The connected displays whose use is 'operator' (Electron ids): private windows may be there, as on the main monitor.
// 1.37.3: only a display SanctuaryCue is sure of (not an identical monitor that was renumbered or moved) and that is
// confirmed; Windows' primary display is not one by itself (display-plan.js safeIds).
function operatorIds() { const { match } = refresh(); return data.identities.filter(i => i.use === 'operator' && match.status[i.key] === 'connected' && registry.trustedKey(match, match.byKey[i.key]) === i.key).map(i => String(match.byKey[i.key])); }
// the display the console is on now (windows.js says), for migrateOperator
let consoleDisplay = () => null;
const setConsoleDisplay = fn => { consoleDisplay = fn; };
const sensitive = id => { const b = BUILTIN.find(x => x.id === id); return b ? !!b.sensitive : !!(custom(id) && custom(id).sensitive); };
const nameOf = id => names[id] || (BUILTIN.find(b => b.id === id) || {}).name || (outputsCfg.find(o => o.id === id) || {}).name || id;
const custom = id => outputsCfg.find(o => o.id === id) || null;

// ---- messages from the console ----
function setScreens(c) {
  screensCfg = c;
  const changed = store.adoptScreens(data, c, displaysNow());
  if (changed.length) { log('info', `displays: took over the Displays setting for ${changed.map(nameOf).join(', ')}`); saveSoon(); }
}
// The church's own outputs, checked: anything that is not a usable output is left out.
function setOutputs(list) {
  const seen = new Set(), out = [];
  for (const o of Array.isArray(list) ? list.slice(0, 80) : []) {
    if (!o || typeof o !== 'object' || !OUT_ID_RE.test(String(o.id)) || BUILTIN.some(b => b.id === o.id) || seen.has(o.id)) continue;
    seen.add(o.id);
    const kind = KINDS.includes(o.kind) ? o.kind : 'audience';
    const size = o.size && Number.isInteger(o.size.w) && Number.isInteger(o.size.h) && o.size.w >= 160 && o.size.h >= 160 && o.size.w <= 7680 && o.size.h <= 7680 ? { w: o.size.w, h: o.size.h } : null;
    out.push({ id: o.id, name: String(o.name || o.id).slice(0, 40), enabled: o.enabled !== false, kind, sensitive: kind !== 'audience',
      onMissing: o.onMissing === 'hide' ? 'hide' : 'window', size, video: o.video !== false, camera: o.camera === true,
      // what a confidence output may be sent of the private live state (its own switches; main checks them again)
      notes: kind === 'confidence' && o.notes === true, stageMsg: kind === 'confidence' && o.stageMsg !== false });
  }
  outputsCfg = out;
  names = {};
  if (Array.isArray(list)) for (const o of list) if (o && typeof o.id === 'string' && typeof o.name === 'string') names[o.id] = o.name.slice(0, 40);
  // assignments of outputs that are gone are forgotten (an output deleted in the library)
  const known = new Set([...BUILTIN.map(b => b.id), ...out.map(o => o.id)]);
  let gone = 0;
  for (const k of Object.keys(data.assignments)) if (!known.has(k)) { delete data.assignments[k]; delete data.autoPicks[k]; gone++; }
  if (gone) saveSoon();
  // 1.37.2, once: what each display may show, from how it was used (now that every output's kind is known)
  if (data.auth !== 1 && store.migrateAuth(data, kindOf)) {
    log('info', `displays: set what each display may show from how it was used (${data.identities.filter(i => i.use).map(i => `${i.name}: ${i.use}`).join(', ') || 'none in use'})`);
    saveNow(); changed('display uses were set');
  }
  // 1.37.3, once: which display is the operator's own (private windows fall back only to it)
  if (data.auth === 1 && data.op !== 1) {
    const { match } = refresh(); let cid = null; try { cid = consoleDisplay(); } catch {}
    const r = store.migrateOperator(data, match, String(primaryId()), cid);
    if (r) {
      if (r.key) log('info', `displays: ${r.name} is set for the operator (the console is on it): private outputs with no display of their own are shown there as a window`);
      else if (!r.kept) log('warn', `displays: no display was set for the operator (${r.none}): private outputs with no display of their own stay hidden until one is set (Display Manager → May show → The operator)`);
      saveNow(); changed('the operator\'s display was looked for');
    }
  }
  return out;
}

// What the Display Manager shows: displays (connected or remembered), groups, where each output is and why, warnings.
function state(openIds = []) {
  const { res, ds, match } = resolveAll();
  const byId = new Map(ds.map((d, i) => [String(d.id), { d, n: i + 1 }]));
  const nameByDisplay = id => { const k = Object.keys(match.byKey).find(x => match.byKey[x] === String(id)); const i = k && data.identities.find(x => x.key === k); return i ? i.name : `Display ${(byId.get(String(id)) || {}).n || '?'}`; };
  const displays = data.identities.map(i => {
    const st = match.status[i.key] || 'missing', on = st === 'connected' && byId.get(String(match.byKey[i.key]));
    // a connected display that is not trusted: which connected displays it could be (identical ones), for Confirm
    const twins = on && match.twin[i.key] ? ds.filter(d => String(d.label || '') === String(i.label || '') && Math.round(d.bounds.width * d.scaleFactor) === (i.size || [])[0] && Math.round(d.bounds.height * d.scaleFactor) === (i.size || [])[1])
      .map(d => ({ id: String(d.id), n: (byId.get(String(d.id)) || {}).n || 0 })) : [];
    return { key: i.key, name: i.name, label: i.label, size: i.size, scale: i.scale, pos: i.pos, lastSeen: i.lastSeen, status: st,
      id: on ? String(on.d.id) : '', n: on ? on.n : 0, primary: !!(on && on.d.primary),
      sure: !!(on && match.sure[i.key]), confirmed: !!i.confirmed, twin: !!match.twin[i.key], twins, use: i.use || '',
      candidates: (match.candidates[i.key] || []).map(id => ({ id, n: (byId.get(id) || {}).n || 0 })) };
  });
  const outputs = outputsList().map(o => {
    const r = res[o.id] || { state: 'none', displays: [] };
    return { id: o.id, name: nameOf(o.id), target: store.targetText(o.target), state: r.state, reason: r.reason || '', auto: !!r.auto,
      on: r.displays.map(d => nameByDisplay(d.id)), sensitive: !!o.sensitive, kind: o.kind || 'audience', open: openIds.includes(o.id) };
  });
  const warnings = [];
  if (loadError) warnings.push(`This computer's display settings ${loadError}.`);
  for (const d of displays) if (d.status === 'ambiguous') warnings.push(`${d.name}: SanctuaryCue cannot tell which of ${d.candidates.length} identical displays it is. Click Identify, then confirm which one it is.`);
  for (const o of outputs) {
    if (o.state === 'missing' && o.target !== 'auto') warnings.push(`${o.name}: its display is not connected${custom(o.id) && custom(o.id).onMissing === 'hide' ? ' (hidden until it comes back)' : ' (shown in a window until it comes back)'}.`);
    if (o.state === 'ambiguous') warnings.push(`${o.name} is not shown on any display until you confirm which display is its display.`);
    if (o.state === 'unauthorized') warnings.push(`${o.name} is private and is not shown full screen: ${o.reason}.`);
    if (o.state === 'unconfirmed') warnings.push(`${o.name} is private to the platform or the livestream and is not shown full screen on a display that is not confirmed (${o.reason}).`);
  }
  // 1.37.3: without a display for the operator, private outputs that have no display of their own are hidden
  if (data.auth === 1 && data.op === 1 && !operatorIds().length && outputsList().some(o => o.enabled && o.sensitive)) warnings.push('No connected, confirmed display is set for the operator (May show → The operator). Private outputs that have no display of their own are hidden instead of shown as a window.');
  for (const d of displays) if (d.status === 'connected' && !d.sure) warnings.push(`${d.name}: identical displays were renumbered or moved. SanctuaryCue follows it by position for audience screens, but private outputs wait until you confirm it (Identify, then “It is display …”).`);
  const onDisplay = {};
  for (const o of outputs) if (o.state === 'display' && !o.auto) for (const n of o.on) (onDisplay[n] ||= []).push(o.name);
  for (const [n, list] of Object.entries(onDisplay)) if (list.length > 1) warnings.push(`${list.join(' and ')} are both chosen for ${n}: only one can be seen.`);
  // the load: every window that draws, copies on a group's other displays and the Stream and Production windows included
  const wins = windowInfo().map(w => { const c = custom(w.id);
    return { ...w, video: w.extra ? w.video !== false : c ? c.video : w.id === 'main' || w.id === 'alt', camera: w.extra ? !!w.camera : c ? c.camera : w.id === 'main' || w.id === 'alt',
      name: w.extra ? w.name : nameOf(w.id) }; });
  const load = plan.estimateLoad(wins);
  for (const o of outputs) o.load = load.perOutput[o.id] || null;
  if (load.level !== 'ok') warnings.push(`The open screens may be ${load.level === 'over' ? 'more than' : 'close to what'} this computer can draw smoothly (${load.reasons.join(', ')}). Watch Diagnostics for dropped frames.`);
  return { displays, groups: data.groups.map(g => ({ ...g })), outputs, warnings, load, primary: String(primaryId()), auth: data.auth === 1, operator: operatorIds() };
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function register() {
  ipc.handle('display-state', 'main', () => state(openIds()));
  // the operator chooses where an output goes. legacy: what the console writes to the 1.36 setting for a built-in
  // screen at the same time, so that value is not taken over again (adoptScreens).
  ipc.handle('display-assign', 'main', (_e, id, text, legacy) => {
    const b = BUILTIN.find(x => x.id === id);
    if (!b && !custom(id)) return { ok: false, error: 'There is no such output.' };
    const t = store.parseTarget(text);
    if (!t || (t.identity && !data.identities.some(i => i.key === t.identity)) || (t.group && !data.groups.some(g => g.id === t.group)))
      return { ok: false, error: 'That display or group is not known on this computer.' };
    let target = t;
    const { match } = refresh();
    // a display number (the Displays dialog) becomes the identity of that display, chosen by the operator now
    if (t.display != null) { const k = Object.keys(match.byKey).find(x => match.byKey[x] === String(t.display)); if (k) target = { identity: k }; }
    // choosing a display for an output is the operator vouching for it, unless it is an identical monitor SanctuaryCue
    // is not sure of: then which physical display it is must be confirmed (Identify) first
    if (target.identity) vouch(target.identity, match);
    // 1.37.2: choosing a display (or a group) for an output also says what it may show: that output's kind
    const keys = target.identity ? [target.identity] : target.group ? ((data.groups.find(g => g.id === target.group) || {}).members || []) : [];
    for (const k of keys) setUse(k, kindOf(id), `${nameOf(id)} was chosen for it`);
    data.assignments[id] = target; delete data.autoPicks[id];
    if (b && typeof legacy === 'string') data.legacy[b.role] = str(legacy, 40);
    saveNow(); log('info', `displays: ${nameOf(id)} → ${describeTarget(target)}`);
    changed('an output was assigned');
    return { ok: true };
  });
  ipc.handle('display-rename', 'main', (_e, key, name) => {
    const i = data.identities.find(x => x.key === key), n = str(name, 40);
    if (!i || !n) return { ok: false };
    i.name = n; saveNow(); return { ok: true };
  });
  // a display that is not connected can be forgotten; outputs and groups that used it fall back (Auto / without it)
  ipc.handle('display-forget', 'main', (_e, key) => {
    const { match } = refresh();
    if (!data.identities.some(i => i.key === key) || match.status[key] === 'connected') return { ok: false, error: 'Only a display that is not connected can be forgotten.' };
    data.identities = data.identities.filter(i => i.key !== key);
    for (const g of data.groups) g.members = g.members.filter(k => k !== key);
    for (const [o, t] of Object.entries(data.assignments)) if (t && t.identity === key) data.assignments[o] = fallback(o);
    for (const [o, k] of Object.entries(data.autoPicks)) if (k === key) delete data.autoPicks[o];
    saveNow(); changed('a display was forgotten'); return { ok: true };
  });
  // 1.37.2: the operator says what a display may show ('' = not set)
  ipc.handle('display-use', 'main', (_e, key, use) => {
    const v = String(use || '');
    if (!data.identities.some(i => i.key === key) || (v && !store.USES.includes(v))) return { ok: false, error: 'That display or use is not known.' };
    // 1.37.3: setting a display for the operator is the operator vouching for which display it is (as choosing it for an
    // output is), unless it is an identical monitor SanctuaryCue is not sure of: that must be confirmed first (Identify)
    if (v === 'operator') { const { match } = refresh(); vouch(key, match); }
    setUse(key, v, 'the operator set it'); saveNow(); changed('a display use was changed'); return { ok: true };
  });
  // the operator says which connected display a saved one is (after Identify): see display-registry.js confirm
  ipc.handle('display-confirm', 'main', (_e, key, displayId) => {
    const next = registry.confirm(data.identities, displaysNow(), key, displayId);
    if (!next) return { ok: false };
    data.identities = next; saveNow(); log('info', `displays: the operator confirmed which display ${(next.find(i => i.key === key) || {}).name} is`);
    changed('a display was confirmed');
    return { ok: true };
  });
  ipc.handle('display-group', 'main', (_e, g) => {
    const id = g.id == null ? '' : str(g.id, 24), name = str(g.name, 40);
    const members = [...new Set((Array.isArray(g.members) ? g.members : []).filter(k => typeof k === 'string' && data.identities.some(i => i.key === k)))].slice(0, store.LIMITS.members);
    if (!name || (id && !store.ID_RE.test(id))) return { ok: false, error: 'A group needs a name.' };
    let grp = id && data.groups.find(x => x.id === id);
    if (!grp) {
      if (data.groups.length >= store.LIMITS.groups) return { ok: false, error: 'There are already as many groups as SanctuaryCue keeps.' };
      let n = 1; while (data.groups.some(x => x.id === 'g' + n)) n++;
      grp = { id: 'g' + n, name, members: [] }; data.groups.push(grp);
    }
    grp.name = name; grp.members = members;
    { const { match } = refresh(); for (const k of members) vouch(k, match); }
    saveNow(); changed('a group was changed');
    return { ok: true, id: grp.id };
  });
  ipc.handle('display-group-delete', 'main', (_e, id) => {
    if (!data.groups.some(g => g.id === id)) return { ok: false };
    data.groups = data.groups.filter(g => g.id !== id);
    for (const [o, t] of Object.entries(data.assignments)) if (t && t.group === id) data.assignments[o] = fallback(o);
    saveNow(); changed('a group was deleted'); return { ok: true };
  });
}
// Where an output goes when the display or group chosen for it is taken away during a service: Auto for an audience
// output (as 1.37.0), a window on the operator's monitor for a private one, so it is never moved onto another display.
const fallback = id => sensitive(id) ? 'window' : 'auto';
// The operator chose this display (for an output or a group): it counts as confirmed, if SanctuaryCue is sure which
// connected display it is. Its current Electron id is remembered for the identical-monitor check.
function vouch(key, match) {
  const i = data.identities.find(x => x.key === key);
  if (!i || match.status[key] !== 'connected' || !match.sure[key]) return false;
  i.confirmed = true; i.lastId = String(match.byKey[key]); return true;
}
// What a display may show (1.37.2). Logged when it changes, as it decides where private content may go.
function setUse(key, use, why) {
  const i = data.identities.find(x => x.key === key); if (!i || (i.use || '') === (use || '')) return;
  if (use) i.use = use; else delete i.use;
  log('info', `displays: ${i.name} may now show ${use ? { operator: 'the operator\'s screens', audience: 'audience screens only', confidence: 'confidence monitors', stream: 'the livestream' }[use] : '(not set) no private output'} (${why})`);
}
function describeTarget(t) {
  if (typeof t === 'string') return { auto: 'Auto', window: 'a window', none: 'not shown' }[t] || t;
  if (t.identity) return (data.identities.find(i => i.key === t.identity) || {}).name || 'a display';
  if (t.group) return 'the group ' + ((data.groups.find(g => g.id === t.group) || {}).name || '');
  return 'display ' + t.display;
}
// The name the operator gave each connected display (for Identify and the Displays dialog), by Electron id.
function displayNames() {
  const { match } = refresh(); const out = {};
  for (const [k, id] of Object.entries(match.byKey)) out[id] = (data.identities.find(i => i.key === k) || {}).name || '';
  return out;
}

module.exports = { setConsoleDisplay, kindOf, operatorIds, setUse, init, register, setOpenIds, setWindowInfo, onChanged, resolveAll, setScreens, setOutputs, state, displayNames, nameOf, custom, sensitive, fallback, BUILTIN, OUT_ID_RE,
  outputs: () => outputsCfg, flush: saveNow, _data: () => data };
