// Which display each screen belongs on, from the Displays settings and the displays connected now (no Electron, so
// it is unit tested in tests/unit/display-plan.test.mjs).
//
// cfg: { output: {display}, alt: {enabled, display}, foldback: {...}, foldback2: {...} }, display: 'auto' | 'window' | an id
// displays: [{id, bounds: {x, y, width, height}}], primaryId: the operator's monitor.
// Auto gives each enabled screen the next external display not chosen by another screen, in the order Output,
// Alternate, Foldback, Foldback 2. A screen with no display (none free, or its chosen display is unplugged) is shown as
// a window instead: never full screen over the operator's console.
const ROLES = ['output', 'alt', 'foldback', 'foldback2'];

function targetFor(role, cfg, displays, primaryId) {
  const c = (cfg && cfg[role]) || { display: 'auto' };
  const d = String(c.display || 'auto');
  if (d === 'window') return null;
  if (d !== 'auto') return displays.find(x => String(x.id) === d) || null;
  const used = r => r === 'output' || (cfg && cfg[r] && cfg[r].enabled);
  const taken = new Set(ROLES.filter(r => used(r) && cfg && cfg[r]).map(r => String(cfg[r].display || 'auto')).filter(v => v !== 'auto' && v !== 'window'));
  const free = displays.filter(x => String(x.id) !== String(primaryId) && !taken.has(String(x.id)));
  const autoRoles = ROLES.filter(r => used(r) && String(((cfg && cfg[r]) || {}).display || 'auto') === 'auto');
  return free[autoRoles.indexOf(role)] || null;
}

// What to do with an open screen window now. `now`: {bounds, fullScreen}. Returns
//   {action: 'keep'}                                  already where it belongs
//   {action: 'fullscreen', display}                   move to that display, full screen
//   {action: 'window', reason}                        its display is gone: leave full screen, as a window
const same = (a, b) => a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
const inside = (b, d) => b && d && b.x >= d.x && b.y >= d.y && b.x < d.x + d.width && b.y < d.y + d.height;
function planScreen(role, now, cfg, displays, primaryId) {
  const t = targetFor(role, cfg, displays, primaryId);
  if (t) return now.fullScreen && same(now.bounds, t.bounds) ? { action: 'keep' } : { action: 'fullscreen', display: t };
  if (!now.fullScreen) return { action: 'keep' };
  // full screen with nowhere to be: if it now sits on the operator's monitor (Windows moved it there), make it a window
  const primary = displays.find(x => String(x.id) === String(primaryId));
  const onPrimary = primary && inside({ x: now.bounds.x + 1, y: now.bounds.y + 1 }, primary.bounds);
  const onSome = displays.some(x => inside({ x: now.bounds.x + 1, y: now.bounds.y + 1 }, x.bounds));
  if (onPrimary || !onSome) return { action: 'window', reason: 'its display is not connected' };
  return { action: 'keep' };
}
// A window of the usual size, in the middle of the operator's monitor.
function windowBounds(displays, primaryId) {
  const p = (displays.find(x => String(x.id) === String(primaryId)) || displays[0] || { bounds: { x: 0, y: 0, width: 1920, height: 1080 } }).bounds;
  const w = Math.min(960, p.width), h = Math.min(540, p.height);
  return { x: Math.round(p.x + (p.width - w) / 2), y: Math.round(p.y + (p.height - h) / 2), width: w, height: h };
}

// ---- 1.37: outputs as data (the Display Manager) ----
// outputs, in order (the four screens first, then the church's own): [{ id, enabled, target, sensitive, autoPick }]
//   target: 'auto' | 'window' | 'none' | { identity: key } | { group: id } | { display: id } (an Electron id, as 1.36 saved it)
//   sensitive: a confidence, pastor or livestream output (sermon notes, stage messages, the stream's look)
//   autoPick: the display identity Auto chose last time, so Auto keeps the same physical display when Windows
//             renumbers them (1.36 took "the next free display" again, which could be another one)
// ident: the registry's match ({ byKey, status, sure, confirmed }); groups: { id: [identity keys] }.
// Returns { [output id]: { state, displays, keys, reason } }:
//   state 'display'     on displays[0] (and the rest, for a group, as copies)
//         'window'      in a window on the operator's monitor
//         'none'        not shown (switched off)
//         'missing'     its display (or every display of its group) is not connected
//         'ambiguous'   SanctuaryCue cannot tell which connected display is its display: the operator confirms
//         'unconfirmed' (1.37.1, sensitive outputs only) its display is connected but not certain or not confirmed
// Explicit choices are placed first, then Auto outputs keep the display they had, then the rest of Auto takes the next
// free display that is not the operator's, in order. With no saved choices this is exactly what 1.36 did for the
// audience screens.
//
// Fail-closed rules for sensitive outputs (1.37.1). A sensitive output is put on a display only when that display is
// trusted: matched to a saved identity, sure (not an identical monitor that was renumbered, moved or swapped since
// SanctuaryCue was last sure of it) and confirmed by the operator. Otherwise it is 'unconfirmed' (or 'ambiguous' /
// 'missing'), and windows.js hides it or shows it in a window on the operator's monitor, never full screen on a display.
// - chosen display (identity): connected, sure and confirmed, else 'unconfirmed'
// - chosen by a 1.36 display number: only if that display's identity is trusted
// - group: only its trusted members; none trusted → 'unconfirmed' (or 'missing')
// - Auto: the display it had (autoPick) if trusted, else the next free trusted display; never a display that is only
//   seen, never a display an ambiguous identity could be. With no trusted display free it is 'unconfirmed' (when an
//   untrusted one was free) or 'window'.
function resolve(outputs, displays, primaryId, ident = {}, groups = {}) {
  const byKey = ident.byKey || {}, status = ident.status || {}, sure = ident.sure || null, confirmed = ident.confirmed || null;
  const dById = new Map((displays || []).map(d => [String(d.id), d]));
  const res = {}, taken = new Set();
  const isPrimary = id => String(id) === String(primaryId);
  const keyState = k => status[k] || 'missing';
  // without trust information (callers from 1.37.0 and older tests) every matched identity is trusted, as before
  const trustedK = k => keyState(k) === 'connected' && (!sure || !!sure[k]) && (!confirmed || !!confirmed[k]);
  const keyOf = id => Object.keys(byKey).find(k => byKey[k] === String(id)) || '';
  const trustedD = d => { const k = keyOf(d.id); return !!k && trustedK(k); };
  const used = (outputs || []).filter(o => o && o.enabled !== false);
  for (const o of outputs || []) if (o && o.enabled === false) res[o.id] = { state: 'none', displays: [], reason: 'switched off' };
  const UNSURE = 'its display is connected but not confirmed: confirm it in the Display Manager';
  // 1. explicit choices
  for (const o of used) {
    const t = o.target || 'auto', sens = !!o.sensitive;
    if (t === 'window') res[o.id] = { state: 'window', displays: [], reason: 'chosen: in a window' };
    else if (t === 'none') res[o.id] = { state: 'none', displays: [], reason: 'chosen: not shown' };
    else if (t.display != null) {
      const d = dById.get(String(t.display));
      if (d && sens && !trustedD(d)) res[o.id] = { state: 'unconfirmed', displays: [], reason: UNSURE };
      else res[o.id] = d ? { state: 'display', displays: [d] } : { state: 'missing', displays: [], reason: 'its display is not connected' };
      if (d) taken.add(String(d.id));
    } else if (t.identity) {
      const k = t.identity, s = keyState(k), d = s === 'connected' && dById.get(String(byKey[k]));
      if (d && sens && !trustedK(k)) res[o.id] = { state: 'unconfirmed', displays: [], keys: [k], reason: UNSURE };
      else res[o.id] = d ? { state: 'display', displays: [d], keys: [k] }
        : { state: s === 'ambiguous' ? 'ambiguous' : 'missing', displays: [], keys: [k], reason: s === 'ambiguous' ? 'which display is its display is not certain' : 'its display is not connected' };
      if (d) taken.add(String(d.id));
    } else if (t.group) {
      const known = Object.prototype.hasOwnProperty.call(groups, t.group);
      const keys = (known ? groups[t.group] : []).slice();
      const conn = keys.filter(k => keyState(k) === 'connected');
      const okKeys = sens ? conn.filter(trustedK) : conn;
      const on = okKeys.map(k => dById.get(String(byKey[k]))).filter(Boolean);
      const amb = keys.some(k => keyState(k) === 'ambiguous'), unsure = conn.length > okKeys.length;
      if (on.length) res[o.id] = { state: 'display', displays: on, keys, ...(amb || unsure ? { reason: 'a display of its group is not certain, and is left out' } : {}) };
      else res[o.id] = { state: unsure ? 'unconfirmed' : amb ? 'ambiguous' : 'missing', displays: [], keys,
        reason: !known ? 'its group no longer exists' : !keys.length ? 'its group has no displays' : unsure ? 'the displays of its group are not confirmed' : amb ? 'which displays are its group is not certain' : 'no display of its group is connected' };
      for (const k of conn) { const d = dById.get(String(byKey[k])); if (d) taken.add(String(d.id)); }
    }
  }
  const autos = used.filter(o => !res[o.id]);
  // 2. Auto outputs keep the display they had, while it is connected and free (and trusted, for a sensitive one)
  for (const o of autos) {
    const k = o.autoPick; if (!k) continue;
    const s = keyState(k), d = s === 'connected' && dById.get(String(byKey[k]));
    if (d && !isPrimary(d.id) && !taken.has(String(d.id)) && (!o.sensitive || trustedK(k))) { res[o.id] = { state: 'display', displays: [d], keys: [k], auto: true }; taken.add(String(d.id)); }
    else if (s === 'ambiguous' && o.sensitive) res[o.id] = { state: 'ambiguous', displays: [], keys: [k], reason: 'which display is its display is not certain' };
  }
  // 3. the rest of Auto: the next free display that isn't the operator's (a trusted one, for a sensitive output)
  const free = (displays || []).filter(d => !isPrimary(d.id) && !taken.has(String(d.id)));
  for (const o of autos) {
    if (res[o.id]) continue;
    const i = o.sensitive ? free.findIndex(trustedD) : 0;
    const d = i >= 0 ? free.splice(i, 1)[0] : null;
    if (d) res[o.id] = { state: 'display', displays: [d], auto: true };
    else if (o.sensitive && free.length) res[o.id] = { state: 'unconfirmed', displays: [], reason: 'no confirmed display is free: choose or confirm its display in the Display Manager', auto: true };
    else res[o.id] = { state: 'window', displays: [], reason: 'no free display', auto: true };
  }
  return res;
}

// The same rule as planScreen, for a target already resolved: the display it belongs on, or null.
function planTo(now, target, displays, primaryId) {
  if (target) return now.fullScreen && same(now.bounds, target.bounds) ? { action: 'keep' } : { action: 'fullscreen', display: target };
  if (!now.fullScreen) return { action: 'keep' };
  const primary = displays.find(x => String(x.id) === String(primaryId));
  const onPrimary = primary && inside({ x: now.bounds.x + 1, y: now.bounds.y + 1 }, primary.bounds);
  const onSome = displays.some(x => inside({ x: now.bounds.x + 1, y: now.bounds.y + 1 }, x.bounds));
  if (onPrimary || !onSome) return { action: 'window', reason: 'its display is not connected' };
  return { action: 'keep' };
}

// 1.37.1: where a sensitive output's window goes when it has no trusted display: a window on the operator's monitor,
// never full screen, never left on another display. `now`: {bounds, fullScreen}. {action: 'keep'} when it already is
// such a window, else {action: 'window', reason}.
const centre = b => b && { x: b.x + Math.floor(b.width / 2), y: b.y + Math.floor(b.height / 2) };
function planAway(now, displays, primaryId) {
  const primary = (displays || []).find(x => String(x.id) === String(primaryId));
  if (!now.fullScreen && primary && inside(centre(now.bounds), primary.bounds)) return { action: 'keep' };
  return { action: 'window', reason: now.fullScreen ? 'it may not stay full screen on a display that is not its own' : 'it is moved to the operator\'s monitor' };
}
// Is a window of a sensitive output showing where it must not, right now? A visible window that is full screen
// anywhere but on one of the displays it is trusted on (r: its resolve() result) or the operator's monitor, or that
// sits on no display at all.
// The centre of the window is used, not exact bounds, so a pixel's difference at a mixed scale never makes it flicker.
// Full screen on the operator's own monitor (primaryId) is allowed: the operator can see it there and nobody else can.
function exposed(now, r, displays, primaryId) {
  if (!now || now.visible === false) return false;
  const c = centre(now.bounds);
  const allowed = r && r.state === 'display' ? (r.displays || []).slice() : [];
  const primary = primaryId != null && (displays || []).find(x => String(x.id) === String(primaryId));
  if (primary) allowed.push(primary);
  if (now.fullScreen) return !allowed.some(d => inside(c, d.bounds));
  // a window (not full screen) is the operator's to move; only one Windows left outside every display is hidden
  return !!displays && displays.length > 0 && !displays.some(d => inside(c, d.bounds));
}

// An estimate of what the open windows ask of the computer, for a warning before it is overloaded (1.37.1: every
// physical window, group copies and the Stream and Production windows included). Each window:
//   { id, w, h (pixels drawn), video (motion backgrounds may play), camera (a camera layer may play), own (its own
//     renderer process), copy (a copy on a group's further display), extra (the Stream or Production window), name }
// Costs, from the stress test on the development PC (1.37): a window in its own process about 120 MB, one in the
// console's process about 40 MB; drawing moving pictures costs in proportion to the pixels (a full-HD screen = 1), a
// camera layer about as much as a video plus its decoding, a still screen about a quarter. Network cameras are decoded
// once (FFmpeg) whatever the number of windows, so they are not multiplied. The levels are deliberately cautious: the
// warning says "check it", it never stops anything.
const HD = 1920 * 1080;
const MB = { own: 120, shared: 40, camera: 30 };
function estimateLoad(list) {
  const outs = (list || []).filter(Boolean);
  const px = o => Math.max(0, (+o.w || 1920) * (+o.h || 1080));
  const r1 = v => Math.round(v * 10) / 10;
  let hd = 0, videoHd = 0, drawHd = 0, memMB = 0, procs = 0, cams = 0;
  const perOutput = {};
  for (const o of outs) {
    const p = px(o) / HD, moving = !!(o.video || o.camera);
    const draw = (o.camera ? 1.3 : o.video ? 1 : 0.25) * p;
    const mem = (o.own ? MB.own : MB.shared) + (o.camera ? MB.camera : 0);
    hd += p; if (moving) videoHd += p; drawHd += draw; memMB += mem; if (o.own) procs++; if (o.camera) cams++;
    if (o.id && !o.extra) { const e = perOutput[o.id] ||= { windows: 0, copies: 0, hd: 0, drawHd: 0, memMB: 0, processes: 0, video: false, camera: false, sizes: [] };
      e.windows++; if (o.copy) e.copies++; e.hd = r1(e.hd + p); e.drawHd = r1(e.drawHd + draw); e.memMB += mem; if (o.own) e.processes++;
      e.video ||= !!o.video; e.camera ||= !!o.camera; e.sizes.push(`${+o.w || 1920}×${+o.h || 1080}`); }
  }
  hd = r1(hd); videoHd = r1(videoHd); drawHd = r1(drawHd);
  const screens = outs.length, reasons = [];
  if (drawHd > 4) reasons.push(`moving pictures on about ${drawHd} full-HD screens' worth of pixels`);
  if (screens > 8) reasons.push(`${screens} windows drawing`);
  if (procs > 12) reasons.push(`${procs} renderer processes`);
  if (memMB > 3000) reasons.push(`about ${memMB} MB for the screens`);
  const level = drawHd > 8 || screens > 16 || procs > 20 || memMB > 5000 ? 'over' : drawHd > 4 || screens > 8 || procs > 12 || memMB > 3000 ? 'high' : 'ok';
  return { level, screens, windows: screens, hd, videoHd, drawHd, processes: procs, cameras: cams, memMB, reasons, perOutput };
}

module.exports = { targetFor, planScreen, windowBounds, ROLES, resolve, planTo, planAway, exposed, estimateLoad };
