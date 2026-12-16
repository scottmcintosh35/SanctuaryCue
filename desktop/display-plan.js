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

module.exports = { targetFor, planScreen, windowBounds, ROLES };
