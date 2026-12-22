// The commands the remote server accepts, with the parameters each may carry. Anything else is refused before it
// reaches the app: unknown commands, values of the wrong kind or too long; unknown parameters are dropped.
// No Electron here, so it can be tested on its own.

// Value kinds. Each returns the clean value, or undefined when the value is not acceptable.
const int = (lo, hi) => v => { const n = typeof v === 'number' ? v : /^-?\d{1,9}$/.test(String(v).trim()) ? +v : NaN; return Number.isInteger(n) && n >= lo && n <= hi ? n : undefined; };
const num = (lo, hi) => v => { const n = typeof v === 'number' ? v : /^-?\d{1,6}(\.\d{1,3})?$/.test(String(v).trim()) ? +v : NaN; return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined; };
// text: longer than the limit is cut (as the app always did); far longer is refused
const text = max => v => (typeof v === 'string' || typeof v === 'number') && String(v).length <= max * 10 ? String(v).slice(0, max) : undefined;
const bool = v => v === true || v === '1' || v === 'true' || v === 'on' ? true : v === false || v === '0' || v === 'false' || v === 'off' ? false : undefined;
const id = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : undefined;
const ref = text(60);   // a camera, preset or scene: its number in the list or its name

const SECS = int(0, 86400);
// perm: the control-link permission the command needs (see Remote settings); phone: the phone remote page uses it
const COMMANDS = {
  next: { phone: true }, prev: { phone: true }, take: {}, clear: { phone: true },
  clearText: { phone: true }, clearBg: { phone: true }, logo: { phone: true }, bug: { phone: true }, black: { phone: true },
  output: { phone: true }, timer: { phone: true }, notes: { phone: true }, ticker: { phone: true }, notesUp: { phone: true }, notesDown: { phone: true },
  hideMsg: { phone: true },
  msg: { phone: true, params: { text: text(200), secs: SECS } },
  goto: { phone: true, params: { itemId: id, index: int(0, 100000) } },
  item: { params: { n: int(1, 10000), slide: int(1, 100000) } },
  nextItem: {}, prevItem: {},
  audioPlay: { params: { name: text(120) } }, audioStop: {}, audioFade: { params: { secs: num(0, 30) } },
  altItem: { params: { n: int(1, 10000), slide: int(1, 100000) } }, altNext: {}, altPrev: {}, altMirror: {},
  lt: { params: { n: int(1, 1000), l1: text(120), text: text(120), l2: text(160), secs: SECS } }, ltHide: {},
  camPreview: { perm: 'production', params: { cam: ref } }, camCut: { perm: 'production', params: { cam: ref } }, camAuto: { perm: 'production', params: { cam: ref } },
  camBlack: { perm: 'production', params: { on: bool } }, camFreeze: { perm: 'production', params: { on: bool } }, camPrevious: { perm: 'production' },
  camPreset: { perm: 'production', params: { cam: ref, preset: ref } },
  camScene: { perm: 'production', params: { n: ref, scene: ref, go: bool } },
  // the livestream's own graphics, black and screens, and OBS (1.41)
  slt: { perm: 'production', params: { n: int(1, 1000), l1: text(120), text: text(120), l2: text(160), secs: SECS } }, sltHide: { perm: 'production' },
  streamBlack: { perm: 'production', params: { on: bool } }, streamScreen: { perm: 'production', params: { name: text(20), on: bool } }, streamBrand: { perm: 'production', params: { on: bool } }, streamRef: { perm: 'production', params: { on: bool } },
  obsScene: { perm: 'production', params: { name: text(200) } }, obsPreview: { perm: 'production', params: { name: text(200) } }, obsTake: { perm: 'production' },
  privacy: { perm: 'privacy', params: { on: bool } },
  recStart: { perm: 'record' }, recStop: { perm: 'record' },
};
const API_NAMES = Object.keys(COMMANDS);
const PERM_NAMES = { production: 'cameras and production', privacy: 'stream privacy', record: 'recording' };

// Check one command. scope: 'phone' | 'api'. params: a plain object of strings (from the address) or JSON values.
// opts.perms: the control-link permissions; opts.privacyLocked: the operator has locked stream privacy on.
// Returns {ok: true, cmd} with only the known, checked parameters, or {ok: false, status, error}.
function checkCommand(scope, name, params, opts = {}) {
  if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(COMMANDS, name)) return { ok: false, status: 404, error: 'unknown command' };
  const def = COMMANDS[name];
  if (scope === 'phone' && !def.phone) return { ok: false, status: 403, error: 'the phone remote cannot do that' };
  if (scope === 'api' && def.perm && !(opts.perms && opts.perms[def.perm])) return { ok: false, status: 403, error: `control links may not change ${PERM_NAMES[def.perm]}: allow it in SanctuaryCue (Phone remote)` };
  const out = { cmd: name };
  for (const [k, check] of Object.entries(def.params || {})) {
    const v = params && Object.prototype.hasOwnProperty.call(params, k) ? params[k] : undefined;
    if (v === undefined || v === null || v === '') continue;
    const c = check(v);
    if (c === undefined) return { ok: false, status: 400, error: `${k} is not valid` };
    out[k] = c;
  }
  // a locked privacy can only be turned off at the SanctuaryCue computer
  if (name === 'privacy' && opts.privacyLocked && out.on !== true) return { ok: false, status: 423, error: 'stream privacy is locked on in SanctuaryCue' };
  return { ok: true, cmd: out };
}
// A JSON body: a plain object, not too big, nothing nested deeper than one level.
function parseJsonObject(text, max = 4096) {
  if (typeof text !== 'string' || text.length > max) return null;
  let o; try { o = JSON.parse(text); } catch { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  for (const v of Object.values(o)) if (v !== null && typeof v === 'object') return null;
  return o;
}
module.exports = { COMMANDS, API_NAMES, checkCommand, parseJsonObject };
