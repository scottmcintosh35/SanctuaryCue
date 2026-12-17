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
//   sensitive: a confidence or livestream output (notes, stage messages, the stream's look): never placed on a
//              display SanctuaryCue is not sure of
//   autoPick: the display identity Auto chose last time, so Auto keeps the same physical display when Windows
//             renumbers them (1.36 took "the next free display" again, which could be another one)
// ident: the registry's match ({ byKey, status }); groups: { id: [identity keys] }.
// Returns { [output id]: { state, displays, keys, reason } }:
//   state 'display'   on displays[0] (and the rest, for a group, as copies)
//         'window'    in a window on the operator's monitor
//         'none'      not shown (switched off)
//         'missing'   its display (or every display of its group) is not connected
//         'ambiguous' SanctuaryCue cannot tell which connected display is its display: the operator confirms
// Explicit choices are placed first, then Auto outputs keep the display they had, then the rest of Auto takes the next
// free display that is not the operator's, in order. With no saved choices this is exactly what 1.36 did.
function resolve(outputs, displays, primaryId, ident = {}, groups = {}) {
  const byKey = ident.byKey || {}, status = ident.status || {};
  const dById = new Map((displays || []).map(d => [String(d.id), d]));
  const res = {}, taken = new Set();
  const isPrimary = id => String(id) === String(primaryId);
  const keyState = k => status[k] || 'missing';
  const used = (outputs || []).filter(o => o && o.enabled !== false);
  for (const o of outputs || []) if (o && o.enabled === false) res[o.id] = { state: 'none', displays: [], reason: 'switched off' };
  // 1. explicit choices
  for (const o of used) {
    const t = o.target || 'auto';
    if (t === 'window') res[o.id] = { state: 'window', displays: [], reason: 'chosen: in a window' };
    else if (t === 'none') res[o.id] = { state: 'none', displays: [], reason: 'chosen: not shown' };
    else if (t.display != null) {
      const d = dById.get(String(t.display));
      res[o.id] = d ? { state: 'display', displays: [d] } : { state: 'missing', displays: [], reason: 'its display is not connected' };
      if (d) taken.add(String(d.id));
    } else if (t.identity) {
      const k = t.identity, s = keyState(k), d = s === 'connected' && dById.get(String(byKey[k]));
      res[o.id] = d ? { state: 'display', displays: [d], keys: [k] }
        : { state: s === 'ambiguous' ? 'ambiguous' : 'missing', displays: [], keys: [k], reason: s === 'ambiguous' ? 'which display is its display is not certain' : 'its display is not connected' };
      if (d) taken.add(String(d.id));
    } else if (t.group) {
      const keys = (groups[t.group] || []).slice();
      const on = keys.filter(k => keyState(k) === 'connected').map(k => dById.get(String(byKey[k]))).filter(Boolean);
      const amb = keys.some(k => keyState(k) === 'ambiguous');
      if (on.length) res[o.id] = { state: 'display', displays: on, keys, ...(amb ? { reason: 'a display of its group is not certain, and is left out' } : {}) };
      else res[o.id] = { state: amb ? 'ambiguous' : 'missing', displays: [], keys, reason: !keys.length ? 'its group has no displays' : amb ? 'which displays are its group is not certain' : 'no display of its group is connected' };
      for (const d of on) taken.add(String(d.id));
    }
  }
  const autos = used.filter(o => !res[o.id]);
  // 2. Auto outputs keep the display they had, while it is connected and free
  for (const o of autos) {
    const k = o.autoPick; if (!k) continue;
    const s = keyState(k), d = s === 'connected' && dById.get(String(byKey[k]));
    if (d && !isPrimary(d.id) && !taken.has(String(d.id))) { res[o.id] = { state: 'display', displays: [d], keys: [k], auto: true }; taken.add(String(d.id)); }
    else if (s === 'ambiguous' && o.sensitive) res[o.id] = { state: 'ambiguous', displays: [], keys: [k], reason: 'which display is its display is not certain' };
  }
  // 3. the rest of Auto: the next free display that isn't the operator's
  const free = (displays || []).filter(d => !isPrimary(d.id) && !taken.has(String(d.id)));
  for (const o of autos) {
    if (res[o.id]) continue;
    const d = free.shift();
    res[o.id] = d ? { state: 'display', displays: [d], auto: true } : { state: 'window', displays: [], reason: 'no free display', auto: true };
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

// A rough estimate of what the open outputs ask of the computer, for a warning before it is overloaded. Each output:
// { w, h, video (motion backgrounds or cameras may play), own (its own process) }. Measured by the stress test (1.37):
// a screen in its own process uses about 60–120 MB, and playing video costs in proportion to the pixels drawn. The
// levels are deliberately cautious: the warning says "check it", it never stops anything.
const HD = 1920 * 1080;
function estimateLoad(list) {
  const outs = (list || []).filter(Boolean);
  const px = outs.reduce((s, o) => s + Math.max(0, (+o.w || 1920) * (+o.h || 1080)), 0);
  const vpx = outs.filter(o => o.video).reduce((s, o) => s + Math.max(0, (+o.w || 1920) * (+o.h || 1080)), 0);
  const procs = outs.filter(o => o.own).length;
  const memMB = procs * 120 + (outs.length - procs) * 40;
  const hd = Math.round(px / HD * 10) / 10, videoHd = Math.round(vpx / HD * 10) / 10;
  const reasons = [];
  if (videoHd > 8) reasons.push(`video on about ${videoHd} full-HD screens`);
  else if (videoHd > 4) reasons.push(`video on about ${videoHd} full-HD screens`);
  if (outs.length > 16) reasons.push(`${outs.length} screens open`);
  else if (outs.length > 8) reasons.push(`${outs.length} screens open`);
  const level = videoHd > 8 || outs.length > 16 ? 'over' : videoHd > 4 || outs.length > 8 ? 'high' : 'ok';
  return { level, screens: outs.length, hd, videoHd, processes: procs, memMB, reasons };
}

module.exports = { targetFor, planScreen, windowBounds, ROLES, resolve, planTo, estimateLoad };
