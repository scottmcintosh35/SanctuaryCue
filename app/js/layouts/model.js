"use strict";
/* --- Screen layouts (1.38): the data model. -------------------------------------------------------------------------
   A screen layout is a design for one output: elements (words, pictures, cameras, clock…) placed on a canvas of a
   fixed pixel size, each bound to part of the live state. The church's own layouts are in the library
   (db.screenLayouts); the 16 built-in templates are in templates.js. db.layouts is something else (camera layouts).
   Everything here is plain data with no page access, so tests/unit/layouts-*.test.mjs run it on its own.
   See docs/LAYOUT_DESIGNER_IMPLEMENTATION.md for the full model, the limits and the privacy rules. --- */
const SL_SCHEMA = 1, SL_FILE_FORMAT = 'sanctuarycue-layouts', SL_FILE_VERSION = 1;
const SL_LIMITS = {elements: 150, layouts: 100, groups: 40, text: 2000, name: 60, desc: 300, canvasMin: 160, canvasMax: 7680, history: 5,
  fileBytes: 2 * 1048576, perType: {currentSlide: 2, video: 4, camera: 4}};
const SL_KINDS = ['audience', 'confidence', 'stream'];
const SL_CATEGORIES = {worship: 'Worship', scripture: 'Scripture', stream: 'Livestream', stage: 'Stage & monitors', rooms: 'Rooms & lobby', camera: 'Cameras', shapes: 'Screen shapes', custom: 'My layouts'};
// The 21 element types: name, group in the designer, default size (on a 1920×1080 canvas), what it is.
const SL_TYPES = {
  lyrics: {n: 'Lyrics', g: 'Words', w: 1600, h: 600, text: true, d: 'The live words (songs, or every slide)'},
  scripture: {n: 'Scripture text', g: 'Words', w: 1600, h: 600, text: true, d: 'The words of a Bible passage'},
  scriptureRef: {n: 'Scripture reference', g: 'Words', w: 900, h: 90, text: true, d: 'John 3:16 (KJV)'},
  scriptureVersion: {n: 'Scripture translation', g: 'Words', w: 400, h: 70, text: true, d: 'The translation’s name'},
  text: {n: 'Custom text', g: 'Words', w: 800, h: 160, text: true, d: 'Your own words, with {item}, {next}, {info}, {church}, {plan}'},
  image: {n: 'Image', g: 'Media', w: 640, h: 360, d: 'A picture from Media'},
  video: {n: 'Video', g: 'Media', w: 640, h: 360, d: 'A video from Media, muted, looping'},
  camera: {n: 'Live camera', g: 'Media', w: 960, h: 540, d: 'A live camera'},
  logo: {n: 'Logo', g: 'Media', w: 360, h: 200, text: true, d: 'Your church’s logo (Settings) or name'},
  countdown: {n: 'Countdown', g: 'Live info', w: 520, h: 180, text: true, d: 'The timer, a time of day, or the countdown slide'},
  clock: {n: 'Clock', g: 'Live info', w: 420, h: 140, text: true, d: 'The time now'},
  lowerThird: {n: 'Lower third', g: 'Live info', w: 1400, h: 200, text: true, d: 'The live lower third'},
  shape: {n: 'Shape', g: 'Design', w: 400, h: 300, d: 'Rectangle, ellipse or line'},
  announcement: {n: 'Announcement', g: 'Live info', w: 1600, h: 140, text: true, d: 'The audience alert, or your own text'},
  ticker: {n: 'Ticker', g: 'Live info', w: 1920, h: 90, text: true, d: 'The scrolling ticker, or your own text'},
  currentSlide: {n: 'Current slide', g: 'Slides', w: 960, h: 540, d: 'The slide as the audience sees it'},
  nextSlide: {n: 'Next slide', g: 'Slides', w: 900, h: 240, text: true, d: 'The next slide’s words'},
  sermonNotes: {n: 'Sermon notes', g: 'Stage (private)', w: 1100, h: 800, text: true, priv: true, d: 'Private: confidence monitors only'},
  stageMessage: {n: 'Stage messages', g: 'Stage (private)', w: 1400, h: 160, text: true, priv: true, d: 'Private: confidence monitors only'},
  chords: {n: 'Chords', g: 'Stage (private)', w: 1600, h: 600, text: true, d: 'The live words with chords above them'},
  qr: {n: 'QR code', g: 'Design', w: 300, h: 300, d: 'A QR code for a link or text'},
};
const slPrivateType = t => !!(SL_TYPES[t] && SL_TYPES[t].priv);
// Style fields: [check, default]. Which apply to which type is in SL_STYLE_FOR.
const slHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '';
const slNum = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
const slInt = (v, lo, hi, d) => Math.round(slNum(v, lo, hi, d));
const slOne = (v, list, d) => list.includes(v) ? v : d;
const slStr = (v, max) => typeof v === 'string' ? [...v].map(ch => { const c = ch.codePointAt(0); return c >= 32 && c !== 127 || c === 10 ? ch : ' '; }).join('').slice(0, max) : '';
const slLine = (v, max) => slStr(v, max).replace(/\n/g, ' ').trim();
const SL_STYLE = {
  font: v => slLine(v, 120), size: v => slInt(v, 8, 600, 96), minSize: v => slInt(v, 8, 600, 24), color: slHex,
  align: v => slOne(v, ['left', 'center', 'right'], 'center'), valign: v => slOne(v, ['top', 'middle', 'bottom'], 'middle'),
  bold: v => v === true, italic: v => v === true, upper: v => v === true, shadow: v => v === true,
  outline: v => slInt(v, 0, 20, 0), lineHeight: v => slNum(v, 0, 3, 0), fill: slHex, fillOpacity: v => slNum(v, 0, 1, 1),
  radius: v => slInt(v, 0, 2000, 0), padding: v => slInt(v, 0, 400, 0), border: v => slInt(v, 0, 60, 0), borderColor: slHex,
  shape: v => slOne(v, ['rect', 'ellipse', 'line'], 'rect'), stroke: slHex, fit: v => slOne(v, ['cover', 'contain', 'fill'], 'cover'),
  speed: v => slOne(v, ['slow', 'medium', 'fast'], 'medium'), format: v => slOne(v, ['12', '24'], '12'), seconds: v => v === true,
  accent: slHex, bgColor: slHex,
};
const SL_TEXT_STYLE = ['font', 'size', 'minSize', 'color', 'align', 'valign', 'bold', 'italic', 'upper', 'shadow', 'outline', 'lineHeight', 'fill', 'fillOpacity', 'radius', 'padding', 'border', 'borderColor'];
const SL_STYLE_FOR = t => t === 'shape' ? ['shape', 'fill', 'fillOpacity', 'stroke', 'border', 'radius']
  : t === 'image' || t === 'video' || t === 'camera' || t === 'currentSlide' ? ['fit', 'radius', 'border', 'borderColor']
  : t === 'qr' ? ['color', 'bgColor', 'padding', 'radius']
  : t === 'logo' ? [...SL_TEXT_STYLE, 'fit']
  : t === 'ticker' ? [...SL_TEXT_STYLE, 'speed'] : t === 'clock' ? [...SL_TEXT_STYLE, 'format', 'seconds'] : t === 'lowerThird' ? [...SL_TEXT_STYLE, 'accent'] : SL_TEXT_STYLE;
// What each type is bound to: [field, check]. Only references (a media id, a camera, a mode), never live content.
const SL_BIND_FOR = {
  lyrics: {only: v => slOne(v, ['all', 'songs'], 'all')}, text: {text: v => slStr(v, SL_LIMITS.text)},
  image: {mediaId: v => slLine(v, 80)}, video: {mediaId: v => slLine(v, 80), loop: v => v !== false},
  camera: {cam: v => slOne(v, ['main', 'alt', 'stream'], 'main')},
  countdown: {mode: v => slOne(v, ['timer', 'time', 'slide'], 'timer'), time: v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '10:30', endText: v => slLine(v, 120),
    onStream: v => v === true},   // 1.38.2: the live timer on a livestream output too (off unless chosen)
  announcement: {text: v => slStr(v, SL_LIMITS.text), live: v => v !== false}, ticker: {text: v => slStr(v, SL_LIMITS.text), live: v => v !== false},
  qr: {text: v => slLine(v, 600)}, nextSlide: {label: v => v !== false},
};
const SL_ID = /^[a-z][a-z0-9-]{1,30}$/;
const slNewId = (p, used) => { for (;;) { const id = p + Math.random().toString(36).slice(2, 10).padEnd(8, '0'); if (!used || !used.has(id)) return id; } };

// One element, checked. Unknown fields are dropped; a private type only ever applies to confidence outputs.
function slCleanEl(e, i = 0, canvas = {w: 1920, h: 1080}){
  if (!e || typeof e !== 'object' || Array.isArray(e) || typeof e.type !== 'string' || !Object.hasOwn(SL_TYPES, e.type)) return null;   // own types only (not 'constructor')
  const T = SL_TYPES[e.type], S = e.style && typeof e.style === 'object' && !Array.isArray(e.style) ? e.style : {}, B = e.bind && typeof e.bind === 'object' && !Array.isArray(e.bind) ? e.bind : {};
  const style = {}; for (const k of SL_STYLE_FOR(e.type)) if (S[k] !== undefined) { const v = SL_STYLE[k](S[k]); if (v !== '') style[k] = v; }
  if (style.minSize && style.size && style.minSize > style.size) style.minSize = style.size;
  const bind = {}; for (const [k, f] of Object.entries(SL_BIND_FOR[e.type] || {})) bind[k] = f(B[k]);
  const outs = slPrivateType(e.type) ? ['confidence'] : Array.isArray(e.outputs) ? SL_KINDS.filter(k => e.outputs.includes(k)) : [...SL_KINDS];
  const W = canvas.w, H = canvas.h;
  return {id: typeof e.id === 'string' && SL_ID.test(e.id) ? e.id : '', type: e.type, name: slLine(e.name, 40) || T.n,
    x: slInt(e.x, -W, 2 * W, 0), y: slInt(e.y, -H, 2 * H, 0), w: slInt(e.w, 4, 2 * W, Math.min(T.w, W)), h: slInt(e.h, 4, 2 * H, Math.min(T.h, H)),
    rot: slNum(e.rot, -360, 360, 0), z: i, opacity: slNum(e.opacity, 0, 1, 1), hidden: e.hidden === true, locked: e.locked === true,
    group: typeof e.group === 'string' && SL_ID.test(e.group) ? e.group : '', style, bind, outputs: outs.length ? outs : [...SL_KINDS]};
}
// The parts of a layout that are drafted and published (everything about how it looks).
function slCleanBody(b){
  b = b && typeof b === 'object' ? b : {};
  const c = b.canvas || {}, canvas = {w: slInt(c.w, SL_LIMITS.canvasMin, SL_LIMITS.canvasMax, 1920), h: slInt(c.h, SL_LIMITS.canvasMin, SL_LIMITS.canvasMax, 1080)};
  const r = canvas.w / canvas.h; if (r < 0.2) canvas.w = Math.ceil(canvas.h * 0.2); if (r > 6) canvas.h = Math.ceil(canvas.w / 6);
  const bg = b.background || {};
  const background = {kind: slOne(bg.kind, ['live', 'color', 'media', 'none'], 'live'), color: slHex(bg.color) || '#000000', mediaId: slLine(bg.mediaId, 80), video: bg.video === true, fit: slOne(bg.fit, ['cover', 'contain'], 'cover')};
  const sa = b.safeArea || {}, safeArea = {x: slNum(sa.x, 0, 20, 5), y: slNum(sa.y, 0, 20, 5)};
  const seen = new Set(), count = {}, groups = new Set(), elements = [];
  for (const raw of Array.isArray(b.elements) ? b.elements : []) {
    if (elements.length >= SL_LIMITS.elements) break;
    const e = slCleanEl(raw, elements.length, canvas); if (!e) continue;
    const lim = SL_LIMITS.perType[e.type]; if (lim && (count[e.type] || 0) >= lim) continue; count[e.type] = (count[e.type] || 0) + 1;
    if (!e.id || seen.has(e.id)) e.id = slNewId('e', seen); seen.add(e.id);
    if (e.group) { if (!groups.has(e.group) && groups.size >= SL_LIMITS.groups) e.group = ''; else groups.add(e.group); }
    elements.push(e);
  }
  // a group of one is no group
  for (const g of groups) if (elements.filter(e => e.group === g).length < 2) elements.forEach(e => { if (e.group === g) e.group = ''; });
  return {canvas, background, safeArea, elements};
}
const slIso = v => typeof v === 'string' && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date(0).toISOString();
// A whole layout, checked (null if it can't be used). Fields a later version adds are not kept: a layout is whitelisted.
function slClean(l){
  if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
  l = slMigrate(l); if (!l) return null;
  const body = slCleanBody(l);
  const r = {id: typeof l.id === 'string' && SL_ID.test(l.id) ? l.id : slNewId('l'), schema: SL_SCHEMA, name: slLine(l.name, SL_LIMITS.name) || 'Layout',
    description: slStr(l.description, SL_LIMITS.desc), category: SL_CATEGORIES[l.category] ? l.category : 'custom', ...body,
    created: slIso(l.created), modified: slIso(l.modified), rev: slInt(l.rev, 0, 1e9, 0),
    draft: l.draft && typeof l.draft === 'object' && !Array.isArray(l.draft) ? {...slCleanBody(l.draft), modified: slIso(l.draft.modified)} : null,
    history: (Array.isArray(l.history) ? l.history : []).filter(h => h && typeof h === 'object').slice(-SL_LIMITS.history).map(h => ({rev: slInt(h.rev, 0, 1e9, 0), at: slIso(h.at), ...slCleanBody(h)}))};
  if (l.builtin === true) r.builtin = true;
  return r;
}
// 1.37's Foldback boxes (schema 0: parts in % of the screen) as schema-1 elements.
const SL_FB_MAP = {current: ['lyrics', {}], next: ['nextSlide', {}], clock: ['clock', {}], timer: ['countdown', {mode: 'timer'}], message: ['stageMessage', {}],
  notes: ['sermonNotes', {}], mirror: ['currentSlide', {}], info: ['text', {text: '{info}'}], plan: ['text', {text: '{plan}'}]};
function slMigrate(l){
  const schema = l.schema === undefined ? (Array.isArray(l.boxes) && !Array.isArray(l.elements) ? 0 : SL_SCHEMA) : +l.schema;
  if (!Number.isInteger(schema) || schema > SL_SCHEMA || schema < 0) return null;   // made by a newer version: not guessed at
  if (schema === SL_SCHEMA) return l;
  const W = 1920, H = 1080, els = (Array.isArray(l.boxes) ? l.boxes : []).filter(b => b && SL_FB_MAP[b.k]).map(b => { const [type, bind] = SL_FB_MAP[b.k];
    return {type, x: Math.round(+b.x / 100 * W), y: Math.round(+b.y / 100 * H), w: Math.round(+b.w / 100 * W), h: Math.round(+b.h / 100 * H), bind,
      style: {size: Math.round(96 * (+b.fs || 100) / 100), minSize: 20, color: '#ffffff', align: 'left'}, outputs: ['confidence']}; });
  return {...l, schema: SL_SCHEMA, category: l.category || 'stage', canvas: {w: W, h: H}, background: {kind: 'color', color: '#000000'}, elements: els};
}
// The whole list in the library: each layout checked, ids and names once, at most SL_LIMITS.layouts.
function slNormalize(list){
  const out = [], ids = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    if (out.length >= SL_LIMITS.layouts) break;
    const l = slClean(raw); if (!l || l.builtin) continue;
    if (ids.has(l.id)) l.id = slNewId('l', ids); ids.add(l.id);
    l.name = slUniqueName(l.name, out, l.id); out.push(l);
  }
  return out;
}
function slUniqueName(name, list, exceptId){
  const base = slLine(name, SL_LIMITS.name) || 'Layout', used = new Set((list || []).filter(l => l && l.id !== exceptId).map(l => String(l.name).toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) { const s = `${base.slice(0, SL_LIMITS.name - String(n).length - 1)} ${n}`; if (!used.has(s.toLowerCase())) return s; }
}
// The look being edited: the draft if there is one, else the published one.
const slWorking = l => l.draft || {canvas: l.canvas, background: l.background, safeArea: l.safeArea, elements: l.elements};
const slNow = () => new Date().toISOString();
function slCreate(list, from, name){
  const src = from ? slWorking(from) : {canvas: {w: 1920, h: 1080}, background: {kind: 'live'}, elements: []};
  const l = slClean({...structuredClone(src), id: slNewId('l', new Set((list || []).map(x => x.id))), name: name || (from ? from.name : 'New layout'),
    description: from ? from.description : '', category: from ? from.category : 'custom', created: slNow(), modified: slNow()});
  l.name = slUniqueName(l.name, list);
  l.draft = {...structuredClone(slWorking(l)), modified: l.modified};   // a new layout starts as a draft: Apply to Live shows it
  return l;
}
const slDuplicate = (list, l) => { const c = slCreate(list, l, `${l.name} copy`); c.category = l.category; return c; };
const slRename = (list, l, name) => { l.name = slUniqueName(name, list, l.id); l.modified = slNow(); return l.name; };
const slDelete = (list, id) => (list || []).filter(l => l.id !== id);
// Edits go into the draft (made on the first edit). Apply to Live publishes it; the previous version is kept.
function slEnsureDraft(l){ if (!l.draft) l.draft = {...structuredClone(slWorking(l)), modified: slNow()}; return l.draft; }
function slPublish(l){
  if (!l.draft) return false;
  const d = slCleanBody(l.draft);
  // the version the screens showed until now is kept (a layout never applied has none to keep)
  if (l.rev >= 1) l.history = [...(l.history || []), {rev: l.rev, at: l.modified, canvas: l.canvas, background: l.background, safeArea: l.safeArea, elements: l.elements}].slice(-SL_LIMITS.history);
  Object.assign(l, d); l.rev = (l.rev || 0) + 1; l.modified = slNow(); l.draft = null; return true;
}
const slDiscard = l => { l.draft = null; };
function slRestoreVersion(l, rev){ const h = (l.history || []).find(x => x.rev === rev); if (!h) return false;
  l.draft = {...structuredClone({canvas: h.canvas, background: h.background, safeArea: h.safeArea, elements: h.elements}), modified: slNow()}; return true; }

/* --- what the screens are sent (privacy: docs/LAYOUT_DESIGNER_IMPLEMENTATION.md §5) ---
   Only the published version, cleaned again, with the elements meant for that kind of output; the two private types
   (sermon notes, stage messages) only for a confidence output. No draft, no history, no names or descriptions. */
function slPublic(l, kind){
  if (!l) return null;
  const k = SL_KINDS.includes(kind) ? kind : 'audience', b = slCleanBody(l);
  return {id: l.id, rev: l.rev || 0, canvas: b.canvas, background: b.background,
    elements: b.elements.filter(e => !e.hidden && e.outputs.includes(k) && (k === 'confidence' || !slPrivateType(e.type))).map(({name: _n, locked: _l, hidden: _h, group: _g, ...e}) => e)};
}
// Which layout each output uses, and the public copies (one per layout and kind). outputs: db.outputs; screens:
// db.settings.screens; find(id): a layout by id; pub: slPublic (or a cached one). An output switched off or without a
// layout gets none.
const SL_BUILTIN_OUT = {main: ['output', 'audience'], alt: ['alt', 'audience'], fb1: ['foldback', 'confidence'], fb2: ['foldback2', 'confidence']};
function slOutputLayoutId(o, screens){
  if (!o) return '';
  if (o.builtin) { const b = SL_BUILTIN_OUT[o.id], sc = b && screens && screens[b[0]]; return sc && typeof sc.layoutId === 'string' ? sc.layoutId : ''; }
  return typeof o.layoutId === 'string' ? o.layoutId : '';
}
function slPayload(outputs, screens, find, pub = slPublic){
  const byOut = {}, defs = {};
  for (const o of outputs || []) {
    if (!o || (!o.builtin && o.enabled === false)) continue;
    const id = slOutputLayoutId(o, screens), l = id && find(id); if (!l || !l.rev) continue;   // never applied: the output draws itself
    const kind = o.builtin ? SL_BUILTIN_OUT[o.id][1] : o.kind, key = `${l.id}.${kind}`;
    defs[key] ||= pub(l, kind); byOut[o.id] = key;
  }
  return {byOut, defs};
}

/* --- files (.sclayout) --- */
// No display, computer or output assignment is ever written: only the layouts (cleaned, published and draft) and
// the names of the pictures and videos they use, so another computer can find them.
function slExportFile(layouts, media, appVersion){
  const ls = (layouts || []).map(l => { const c = slClean(l); if (!c) return null; delete c.builtin; c.history = []; return c; }).filter(Boolean);
  const ids = new Set(); for (const l of ls) for (const b of [l, l.draft].filter(Boolean)) { if (b.background.mediaId) ids.add(b.background.mediaId); for (const e of b.elements) if (e.bind.mediaId) ids.add(e.bind.mediaId); }
  return {format: SL_FILE_FORMAT, version: SL_FILE_VERSION, app: String(appVersion || ''), exported: slNow(), layouts: ls,
    media: (media || []).filter(m => m && ids.has(m.id)).map(m => ({id: m.id, name: slLine(m.name, 200), type: m.type === 'video' ? 'video' : 'image'}))};
}
// Reads a file's text. Returns {layouts, problems, missing}: problems non-empty means nothing is imported.
// existing: the library's layouts (ids and names are kept unique); media: the library's media (to find pictures by name).
function slImportFile(text, existing, media){
  const fail = p => ({layouts: [], problems: [p], missing: []});
  if (typeof text !== 'string') return fail('it is not a layout file');
  if (text.length > SL_LIMITS.fileBytes) return fail(`it is too big (over ${SL_LIMITS.fileBytes / 1048576} MB)`);
  let d; try { d = cleanJSON(JSON.parse(text)); } catch (e) { return fail(/nested/.test(String(e && e.message)) ? 'it is nested too deeply' : 'it is not a layout file (not readable JSON)'); }
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.format !== SL_FILE_FORMAT) return fail('it is not a SanctuaryCue layout file');
  if (!Number.isInteger(d.version) || d.version < 1) return fail('it has no file version');
  if (d.version > SL_FILE_VERSION) return fail('it was made by a newer version of SanctuaryCue');
  if (!Array.isArray(d.layouts) || !d.layouts.length) return fail('it has no layouts in it');
  if (d.layouts.length > SL_LIMITS.layouts) return fail(`it has too many layouts (${d.layouts.length})`);
  // every layout in it must at least look like one (an object with its elements, or an old Foldback's boxes): else the file is damaged
  if (!d.layouts.every(r => r && typeof r === 'object' && !Array.isArray(r) && (Array.isArray(r.elements) || Array.isArray(r.boxes)))) return fail('some of its layouts are damaged');
  const have = [...(existing || [])], room = SL_LIMITS.layouts - have.length;
  if (room <= 0) return fail(`the library already has ${SL_LIMITS.layouts} layouts`);
  const byId = new Map((media || []).map(m => [m.id, m])), byName = new Map((media || []).map(m => [String(m.name || '').toLowerCase(), m]));
  const fileMedia = new Map((Array.isArray(d.media) ? d.media : []).filter(m => m && typeof m.id === 'string').map(m => [m.id, m]));
  const missing = new Set(), map = id => { if (!id || byId.has(id)) return id; const f = fileMedia.get(id), m = f && byName.get(String(f.name || '').toLowerCase());
    if (m) return m.id; missing.add(f && f.name ? slLine(f.name, 200) : id); return id; };
  const ids = new Set(have.map(l => l.id)), out = [];
  for (const raw of d.layouts.slice(0, room)) {
    const l = slClean(raw); if (!l) continue;
    if (ids.has(l.id)) l.id = slNewId('l', ids); ids.add(l.id);
    l.name = slUniqueName(l.name, [...have, ...out]); l.history = []; l.rev = 0;
    for (const b of [l, l.draft].filter(Boolean)) { b.background.mediaId = map(b.background.mediaId); for (const e of b.elements) if (e.bind.mediaId) e.bind.mediaId = map(e.bind.mediaId); }
    out.push(l);
  }
  if (!out.length) return fail('none of its layouts could be read');
  return {layouts: out, problems: [], missing: [...missing]};
}
// The media a layout uses that the library doesn't have (designer warnings, the Sunday check).
function slMissingMedia(l, media){
  const ids = new Set((media || []).map(m => m.id)), out = [];
  for (const b of [l, l.draft].filter(Boolean)) { if (b.background && b.background.kind === 'media' && b.background.mediaId && !ids.has(b.background.mediaId)) out.push(b.background.mediaId);
    for (const e of b.elements || []) if ((e.type === 'image' || e.type === 'video') && e.bind.mediaId && !ids.has(e.bind.mediaId)) out.push(e.bind.mediaId); }
  return [...new Set(out)];
}
// Does a published layout need a video decoder or a camera (for the main process's load estimate and process choice)?
const slUses = (l, type) => !!l && (Array.isArray(l.elements) ? l.elements : []).some(e => e && e.type === type && !e.hidden) || (type === 'video' && !!l && l.background && l.background.kind === 'media');
