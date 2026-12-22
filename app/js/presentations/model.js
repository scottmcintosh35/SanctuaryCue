"use strict";
/* --- Visual presentations (1.39): the deck model. ------------------------------------------------------------------
   A visual presentation ("deck") is plain data: a canvas size, masters, slides, and elements placed on them. Text is
   structured (paragraphs of runs), never HTML. pdClean() checks a whole deck the way slClean() checks a layout: every
   field is whitelisted and limited, unknown fields are dropped, and a deck made by a newer version is refused.
   The deck lives in IndexedDB (store.js); the library keeps a small entry (db.presentations, kind 'visual').
   Uses the value checks of layouts/model.js (slStr, slLine, slHex, slNum, slInt, slOne, SL_ID, slNewId, slIso).
   No page access: tests/unit/presentations-*.test.mjs run it on its own. --- */
const PD_SCHEMA = 1, PD_FORMAT = 'sanctuarycue-presentation';
const PD_LIMITS = {slides: 500, elements: 120, masters: 10, text: 5000, paras: 200, runs: 400, title: 80, section: 40, notes: 20000,
  name: 60, canvasMin: 160, canvasMax: 7680, versions: 10, json: 16 * 1048576, tags: 12, tag: 30, colors: 8, ms: 5000, auto: 3600};
const PD_TYPES = {
  rich: {n: 'Text', g: 'Text', w: 1200, h: 220, text: true},
  scripture: {n: 'Scripture text', g: 'Text', w: 1500, h: 520, text: true},
  scriptureRef: {n: 'Scripture reference', g: 'Text', w: 900, h: 100, text: true},
  image: {n: 'Picture', g: 'Media', w: 640, h: 360},
  video: {n: 'Video', g: 'Media', w: 640, h: 360},
  shape: {n: 'Shape', g: 'Shapes', w: 400, h: 300},
  decor: {n: 'Decoration', g: 'Shapes', w: 300, h: 300},
  qr: {n: 'QR code', g: 'Media', w: 300, h: 300},
  logo: {n: 'Church logo', g: 'Media', w: 360, h: 200},
  countdown: {n: 'Countdown', g: 'Live', w: 520, h: 180, text: true},
  clock: {n: 'Clock', g: 'Live', w: 420, h: 140, text: true},
};
const PD_SHAPES = ['rect', 'ellipse', 'line', 'arrow'];
const PD_DECOR = ['star', 'burst', 'chevron', 'wave', 'corner', 'frame', 'divider', 'badge', 'ribbon', 'circles'];
const PD_TRANSITIONS = [['', 'Presentation default'], ['cut', 'Cut'], ['fade', 'Fade'], ['dissolve', 'Dissolve'], ['slide-left', 'Slide left'],
  ['slide-right', 'Slide right'], ['slide-up', 'Slide up'], ['slide-down', 'Slide down']];
const PD_TR_MODES = PD_TRANSITIONS.map(t => t[0]).filter(Boolean);
const PD_ENDS = ['stop', 'loop', 'first'];
const PD_PH = ['title', 'body', 'scripture', 'logo', 'decor'];
const PD_DECK_ID = /^[A-Za-z0-9_-]{1,40}$/;
const pdTrue = v => v === true;
// text: control characters other than new lines become spaces (slStr), then limited
const pdText = (v, max) => slStr(v, max);

/* Rich text: {paras: [{align, list, runs: [{t, b, i, u, color, size, font, case}]}]}. A run's style fields are only
   kept when set: what isn't set comes from the element's box (font, size, colour…), so a master's default font
   reaches every run that doesn't choose its own. */
const PD_RUN = {b: pdTrue, i: pdTrue, u: pdTrue, color: slHex, size: v => slInt(v, 8, 600, 0), font: v => slLine(v, 120), case: v => slOne(v, ['upper', 'lower'], '')};
const PD_PARA = {align: v => slOne(v, ['left', 'center', 'right', 'justify'], ''), list: v => slOne(v, ['bullet', 'number'], '')};
function pdCleanDoc(doc, maxText = PD_LIMITS.text){
  const paras = [], src = doc && typeof doc === 'object' && Array.isArray(doc.paras) ? doc.paras : [];
  let left = maxText, runs = 0;
  for (const p of src) {
    if (paras.length >= PD_LIMITS.paras || left <= 0) break;
    if (!p || typeof p !== 'object') continue;
    const q = {runs: []};
    for (const [k, f] of Object.entries(PD_PARA)) { const v = f(p[k]); if (v) q[k] = v; }
    for (const r of Array.isArray(p.runs) ? p.runs : []) {
      if (runs >= PD_LIMITS.runs || left <= 0 || !r || typeof r !== 'object') break;
      const t = pdText(r.t, left).replace(/\n/g, ' '); if (!t) continue;
      const o = {t}; for (const [k, f] of Object.entries(PD_RUN)) { const v = f(r[k]); if (v) o[k] = v; }
      left -= t.length; runs++;
      // runs with the same style next to each other are one run
      const last = q.runs[q.runs.length - 1]; if (last && pdSameStyle(last, o)) last.t += o.t; else q.runs.push(o);
    }
    paras.push(q);
  }
  return {paras: paras.length ? paras : [{runs: []}]};
}
const pdSameStyle = (a, b) => Object.keys(PD_RUN).every(k => (a[k] || '') === (b[k] || ''));
// plain text in and out (one paragraph per line)
const pdDocFromText = (t, run = {}) => pdCleanDoc({paras: String(t || '').replace(/\r/g, '').split('\n').map(l => ({runs: l ? [{...run, t: l}] : []}))});
const pdDocText = doc => (doc && Array.isArray(doc.paras) ? doc.paras : []).map(p => (p.runs || []).map(r => r.t).join('')).join('\n');

// The box around text (rich, scripture, scriptureRef, countdown, clock, logo's name): defaults for its runs and how it sits.
const PD_BOX = {
  font: v => slLine(v, 120), size: v => slInt(v, 8, 600, 72), color: v => slHex(v) || '#ffffff', bold: pdTrue, italic: pdTrue, case: v => slOne(v, ['none', 'upper', 'lower'], 'none'),
  align: v => slOne(v, ['left', 'center', 'right', 'justify'], 'center'), valign: v => slOne(v, ['top', 'middle', 'bottom'], 'middle'),
  padding: v => slInt(v, 0, 400, 0), letter: v => slNum(v, -20, 100, 0), line: v => slNum(v, 0, 4, 1.2),
  shadow: pdTrue, outline: v => slInt(v, 0, 20, 0), outlineColor: v => slHex(v) || '#000000',
  fill: slHex, fillOpacity: v => slNum(v, 0, 1, 1), radius: v => slInt(v, 0, 2000, 0),
  fit: v => slOne(v, ['shrink', 'none'], 'shrink'), minSize: v => slInt(v, 8, 600, 24), maxSize: v => slInt(v, 8, 600, 600),
};
const PD_MEDIA = {mediaId: v => slLine(v, 80), fit: v => slOne(v, ['cover', 'contain', 'fill'], 'cover'), radius: v => slInt(v, 0, 2000, 0),
  border: v => slInt(v, 0, 60, 0), borderColor: v => slHex(v) || '#ffffff', focusX: v => slNum(v, 0, 100, 50), focusY: v => slNum(v, 0, 100, 50)};
// Each type's own fields: [name, check]. Shared box fields for the text types are in PD_BOX (element.box).
const PD_FIELDS = {
  rich: {doc: v => pdCleanDoc(v)},
  scripture: {doc: v => pdCleanDoc(v), ref: v => slLine(v, 120), tr: v => slLine(v, 20)},
  scriptureRef: {doc: v => pdCleanDoc(v, 200), ref: v => slLine(v, 120)},
  image: PD_MEDIA,
  video: {...PD_MEDIA, loop: v => v !== false},
  shape: {shape: v => slOne(v, PD_SHAPES, 'rect'), fill: v => slHex(v), fillOpacity: v => slNum(v, 0, 1, 1), stroke: v => slHex(v), strokeWidth: v => slInt(v, 0, 60, 0),
    radius: v => slInt(v, 0, 2000, 0), arrowStart: pdTrue, arrowEnd: v => v !== false},
  decor: {preset: v => slOne(v, PD_DECOR, 'star'), fill: v => slHex(v) || '#d9a441', fillOpacity: v => slNum(v, 0, 1, 1), stroke: v => slHex(v), strokeWidth: v => slInt(v, 0, 60, 0)},
  qr: {text: v => slLine(v, 600), color: v => slHex(v) || '#000000', bgColor: v => slHex(v) || '#ffffff', padding: v => slInt(v, 0, 200, 16), radius: v => slInt(v, 0, 2000, 0)},
  logo: {fit: v => slOne(v, ['contain', 'cover'], 'contain')},
  countdown: {mode: v => slOne(v, ['mins', 'time'], 'mins'), mins: v => slNum(v, 0, 600, 5), time: v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '10:30', endText: v => slLine(v, 120)},
  clock: {format: v => slOne(v, ['12', '24'], '12'), seconds: pdTrue},
};
const PD_BOXED = new Set(['rich', 'scripture', 'scriptureRef', 'countdown', 'clock', 'logo']);
// what a slide's placeholder element brings itself (its content); the rest comes from the master's placeholder
const PD_CONTENT = {rich: ['doc'], scripture: ['doc', 'ref', 'tr'], scriptureRef: ['doc', 'ref'], image: ['mediaId'], video: ['mediaId'], qr: ['text'], logo: [], decor: []};
const PD_GEOM = ['x', 'y', 'w', 'h', 'rot', 'opacity', 'hidden'];

function pdCleanBox(b, partial){
  b = b && typeof b === 'object' && !Array.isArray(b) ? b : {};
  const o = {}; for (const [k, f] of Object.entries(PD_BOX)) if (!partial || b[k] !== undefined) o[k] = f(b[k]);
  if (!partial && o.minSize > o.maxSize) o.minSize = o.maxSize;
  return o;
}
// One element. ph: a placeholder role. On a slide, a placeholder element keeps only its content and what was changed
// on the slide (ov: geometry and box fields); see pdResolve. Returns null for anything unusable.
function pdCleanEl(e, z = 0, canvas = {w: 1920, h: 1080}, onSlidePh = false){
  if (!e || typeof e !== 'object' || Array.isArray(e) || typeof e.type !== 'string' || !Object.hasOwn(PD_TYPES, e.type)) return null;
  const T = PD_TYPES[e.type], W = canvas.w, H = canvas.h, ph = PD_PH.includes(e.ph) ? e.ph : '';
  const r = {id: typeof e.id === 'string' && SL_ID.test(e.id) ? e.id : '', type: e.type, name: slLine(e.name, 40) || T.n};
  if (ph) r.ph = ph;
  if (onSlidePh && ph) {   // the slide's part of a placeholder
    for (const k of PD_CONTENT[e.type] || []) r[k] = PD_FIELDS[e.type][k](e[k]);
    const ov = e.ov && typeof e.ov === 'object' && !Array.isArray(e.ov) ? e.ov : {}, o = {};
    if (ov.x !== undefined) o.x = slInt(ov.x, -W, 2 * W, 0); if (ov.y !== undefined) o.y = slInt(ov.y, -H, 2 * H, 0);
    if (ov.w !== undefined) o.w = slInt(ov.w, 4, 2 * W, T.w); if (ov.h !== undefined) o.h = slInt(ov.h, 4, 2 * H, T.h);
    if (ov.rot !== undefined) o.rot = slNum(ov.rot, -360, 360, 0); if (ov.opacity !== undefined) o.opacity = slNum(ov.opacity, 0, 1, 1);
    if (ov.hidden !== undefined) o.hidden = ov.hidden === true;
    if (PD_BOXED.has(e.type) && ov.box) { const b = pdCleanBox(ov.box, true); if (Object.keys(b).length) o.box = b; }
    r.ov = o; r.z = z; return r;
  }
  Object.assign(r, {x: slInt(e.x, -W, 2 * W, 0), y: slInt(e.y, -H, 2 * H, 0), w: slInt(e.w, 4, 2 * W, Math.min(T.w, W)), h: slInt(e.h, 4, 2 * H, Math.min(T.h, H)),
    rot: slNum(e.rot, -360, 360, 0), z, opacity: slNum(e.opacity, 0, 1, 1), hidden: e.hidden === true, locked: e.locked === true, aspect: e.aspect === true,
    group: typeof e.group === 'string' && SL_ID.test(e.group) ? e.group : ''});
  for (const [k, f] of Object.entries(PD_FIELDS[e.type])) r[k] = f(e[k]);
  if (PD_BOXED.has(e.type)) r.box = pdCleanBox(e.box);
  return r;
}
// A background: colour, gradients, transparent, picture or video, with fit and adjustments.
function pdCleanBg(b){
  if (b === null || b === undefined) return null;   // null: the master's (a slide) or black (a master)
  b = typeof b === 'object' && !Array.isArray(b) ? b : {};
  return {kind: slOne(b.kind, ['none', 'color', 'linear', 'radial', 'image', 'video'], 'color'), color: slHex(b.color) || '#000000', color2: slHex(b.color2) || '#1b2a4a',
    angle: slInt(b.angle, 0, 360, 180), mediaId: slLine(b.mediaId, 80), fit: slOne(b.fit, ['cover', 'contain', 'fill', 'crop'], 'cover'),
    focusX: slNum(b.focusX, 0, 100, 50), focusY: slNum(b.focusY, 0, 100, 50), dim: slNum(b.dim, 0, 0.9, 0), blur: slInt(b.blur, 0, 40, 0),
    brightness: slNum(b.brightness, 0.2, 2, 1), opacity: slNum(b.opacity, 0, 1, 1), loop: b.loop !== false, muted: b.muted !== false};
}
const pdCleanTr = t => t && typeof t === 'object' && PD_TR_MODES.includes(t.mode) ? {mode: t.mode, ms: slInt(t.ms, 0, PD_LIMITS.ms, 600)} : null;
function pdCleanEls(list, canvas, slidePh){
  const out = [], seen = new Set(), groups = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    if (out.length >= PD_LIMITS.elements) break;
    const e = pdCleanEl(raw, out.length, canvas, slidePh); if (!e) continue;
    if (!e.id || seen.has(e.id)) e.id = slNewId('e', seen); seen.add(e.id);
    if (e.group) groups.add(e.group);
    out.push(e);
  }
  for (const g of groups) if (out.filter(e => e.group === g).length < 2) out.forEach(e => { if (e.group === g) e.group = ''; });
  return out;
}
function pdCleanMaster(m, canvas, seen){
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const id = typeof m.id === 'string' && SL_ID.test(m.id) && !seen.has(m.id) ? m.id : slNewId('m', seen); seen.add(id);
  const els = pdCleanEls(m.elements, canvas, false);
  // one placeholder of each role in a master
  const roles = new Set(); for (const e of els) if (e.ph) { if (roles.has(e.ph)) delete e.ph; else roles.add(e.ph); }
  return {id, name: slLine(m.name, PD_LIMITS.name) || 'Master', background: pdCleanBg(m.background) || pdCleanBg({kind: 'color', color: '#000000'}), elements: els};
}
function pdCleanSlide(s, canvas, seen, masterIds){
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const id = typeof s.id === 'string' && SL_ID.test(s.id) && !seen.has(s.id) ? s.id : slNewId('s', seen); seen.add(id);
  const adv = s.advance && typeof s.advance === 'object' ? {auto: slNum(s.advance.auto, 0, PD_LIMITS.auto, 0)} : null;
  // a slide's elements: placeholders (the slide's part only) and its own elements
  const els = []; const used = new Set();
  for (const raw of Array.isArray(s.elements) ? s.elements : []) {
    if (els.length >= PD_LIMITS.elements) break;
    const e = pdCleanEl(raw, els.length, canvas, !!(raw && PD_PH.includes(raw.ph))); if (!e) continue;
    if (!e.id || used.has(e.id)) e.id = slNewId('e', used); used.add(e.id); els.push(e);
  }
  const groups = new Set(els.filter(e => e.group).map(e => e.group));
  for (const g of groups) if (els.filter(e => e.group === g).length < 2) els.forEach(e => { if (e.group === g) e.group = ''; });
  return {id, title: slLine(s.title, PD_LIMITS.title), masterId: masterIds.has(s.masterId) ? s.masterId : '', hidden: s.hidden === true,
    section: slLine(s.section, PD_LIMITS.section), background: pdCleanBg(s.background), elements: els, notes: pdText(s.notes, PD_LIMITS.notes),
    transition: pdCleanTr(s.transition), advance: adv};
}
function pdCleanDefaults(d){
  d = d && typeof d === 'object' ? d : {};
  const f = d.fonts && typeof d.fonts === 'object' ? d.fonts : {};
  return {transition: pdCleanTr(d.transition) || {mode: 'fade', ms: 600}, auto: slNum(d.auto, 0, PD_LIMITS.auto, 0), end: slOne(d.end, PD_ENDS, 'stop'),
    fonts: {head: slLine(f.head, 120) || 'Georgia, "Times New Roman", serif', body: slLine(f.body, 120) || '"Segoe UI", Arial, sans-serif'},
    colors: (Array.isArray(d.colors) ? d.colors : []).map(slHex).filter(Boolean).slice(0, PD_LIMITS.colors)};
}
function pdCleanCanvas(c){
  c = c && typeof c === 'object' ? c : {};
  const canvas = {w: slInt(c.w, PD_LIMITS.canvasMin, PD_LIMITS.canvasMax, 1920), h: slInt(c.h, PD_LIMITS.canvasMin, PD_LIMITS.canvasMax, 1080)};
  const r = canvas.w / canvas.h; if (r < 0.2) canvas.w = Math.ceil(canvas.h * 0.2); if (r > 6) canvas.h = Math.ceil(canvas.w / 6);
  return canvas;
}
// A whole deck, checked; null if it can't be used (not a deck, or made by a newer version).
function pdClean(d){
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  d = pdMigrate(d); if (!d) return null;
  const canvas = pdCleanCanvas(d.canvas), mseen = new Set();
  const masters = (Array.isArray(d.masters) ? d.masters : []).slice(0, PD_LIMITS.masters).map(m => pdCleanMaster(m, canvas, mseen)).filter(Boolean);
  const mids = new Set(masters.map(m => m.id)), sseen = new Set();
  const slides = (Array.isArray(d.slides) ? d.slides : []).slice(0, PD_LIMITS.slides).map(s => pdCleanSlide(s, canvas, sseen, mids)).filter(Boolean);
  return {format: PD_FORMAT, schema: PD_SCHEMA, id: typeof d.id === 'string' && PD_DECK_ID.test(d.id) ? d.id : '', title: slLine(d.title, PD_LIMITS.name) || 'Presentation',
    canvas, defaults: pdCleanDefaults(d.defaults), masters, slides: slides.length ? slides : [pdNewSlide(masters[0] ? masters[0].id : '', sseen)],
    rev: slInt(d.rev, 0, 1e9, 0), modified: slIso(d.modified)};
}
// Older schemas become this one here (none yet); a newer schema is not guessed at.
function pdMigrate(d){
  if (d.format !== undefined && d.format !== PD_FORMAT) return null;
  const schema = d.schema === undefined ? PD_SCHEMA : +d.schema;
  if (!Number.isInteger(schema) || schema < 1 || schema > PD_SCHEMA) return null;
  return d;
}
function pdNewSlide(masterId = '', seen){ return {id: slNewId('s', seen), title: '', masterId, hidden: false, section: '', background: null, elements: [], notes: '', transition: null, advance: null}; }
// A new deck: a master from the brand (colours, fonts) with title and body placeholders, and one slide.
function pdNewDeck(id, title, o = {}){
  const canvas = pdCleanCanvas(o.canvas), W = canvas.w, H = canvas.h, colors = o.colors && o.colors.length ? o.colors : ['#16413f', '#f3e9d2', '#d9b45a'];
  const head = o.head || 'Georgia, "Times New Roman", serif', body = o.body || '"Segoe UI", Arial, sans-serif';
  const m = {id: 'mbasic01', name: 'Title and body', background: {kind: 'linear', color: colors[0], color2: '#0b1416', angle: 160},
    elements: [
      {id: 'ephtitle', type: 'rich', ph: 'title', name: 'Title', x: Math.round(W * 0.08), y: Math.round(H * 0.1), w: Math.round(W * 0.84), h: Math.round(H * 0.2),
        doc: pdDocFromText('Title'), box: {font: head, size: Math.round(H / 11), color: colors[1] || '#ffffff', bold: true, align: 'left', valign: 'bottom'}},
      {id: 'ephbody0', type: 'rich', ph: 'body', name: 'Body', x: Math.round(W * 0.08), y: Math.round(H * 0.34), w: Math.round(W * 0.84), h: Math.round(H * 0.56),
        doc: pdDocFromText('Text'), box: {font: body, size: Math.round(H / 20), color: '#ffffff', align: 'left', valign: 'top', line: 1.3}},
      ...(o.logo ? [{id: 'ephlogo0', type: 'logo', ph: 'logo', name: 'Logo', x: W - Math.round(W * 0.14), y: Math.round(H * 0.87), w: Math.round(W * 0.11), h: Math.round(H * 0.09)}] : [])]};
  return pdClean({id, title, canvas, defaults: {fonts: {head, body}, colors, transition: {mode: 'fade', ms: 600}},
    masters: [m], slides: [{id: 'sfirst01', masterId: m.id, elements: [{type: 'rich', ph: 'title', doc: pdDocFromText(title)}, {type: 'rich', ph: 'body', doc: pdDocFromText('')}]}]});
}

/* What is drawn: a slide with its master merged in. The master's own elements (not placeholders) come first, under
   the slide's; a placeholder takes the master's element of the same role with the slide's changes (ov) and content.
   A slide placeholder whose master has no such role is drawn from its own content at a default place. */
function pdResolve(deck, slide){
  const m = deck.masters.find(x => x.id === slide.masterId) || null, out = [];
  const mph = new Map(); if (m) for (const e of m.elements) if (e.ph) mph.set(e.ph, e);
  if (m) for (const e of m.elements) if (!e.ph && !e.hidden) out.push({...e, id: 'm-' + e.id, master: true, locked: true});
  const T = deck.canvas;
  for (const e of slide.elements) {
    if (e.ph && e.ov) {
      const base = mph.get(e.ph) || pdCleanEl({type: e.type, x: Math.round(T.w * 0.1), y: Math.round(T.h * 0.1), w: Math.round(T.w * 0.8), h: Math.round(T.h * 0.3)}, 0, T);
      if (!base || base.type !== e.type) continue;
      const r = {...base, id: e.id, ph: e.ph, name: e.name || base.name, z: e.z};
      for (const k of PD_GEOM) if (e.ov[k] !== undefined) r[k] = e.ov[k];
      if (base.box) r.box = {...base.box, ...(e.ov.box || {})};
      for (const k of PD_CONTENT[e.type] || []) if (e[k] !== undefined) r[k] = e[k];
      if (!r.hidden) out.push(r);
    } else if (!e.hidden) out.push(e);
  }
  const bg = slide.background || (m ? m.background : null) || pdCleanBg({kind: 'color', color: '#000000'});
  return {canvas: T, background: bg, elements: out};
}
// The words of a slide (search, the phone remote, words-only screens, OBS): its text elements, top to bottom.
function pdSlideText(resolved){
  return resolved.elements.filter(e => e.doc && (e.type === 'rich' || e.type === 'scripture' || e.type === 'scriptureRef'))
    .sort((a, b) => a.y - b.y || a.x - b.x).map(e => pdDocText(e.doc).trim()).filter(Boolean).join('\n');
}
// The slides the screens use: visible ones, each with its id, words, notes, timing, transition and what to draw.
function pdLiveSlides(deck){
  const out = [];
  deck.slides.forEach((s, i) => { if (s.hidden) return;
    const vis = pdResolve(deck, s), text = pdSlideText(vis), adv = s.advance ? s.advance.auto : deck.defaults.auto;
    out.push({id: s.id, label: s.title || 'Slide ' + (i + 1), text, notes: s.notes, adv: +adv || 0, tr: s.transition || deck.defaults.transition, vis,
      scripture: vis.elements.some(e => e.type === 'scripture')}); });
  return out;
}
// Media and fonts a deck needs (Pre-service Check, export, media usage).
function pdMediaIds(deck){
  const ids = new Set(), bg = b => { if (b && (b.kind === 'image' || b.kind === 'video') && b.mediaId) ids.add(b.mediaId); };
  for (const m of deck.masters) { bg(m.background); m.elements.forEach(e => e.mediaId && ids.add(e.mediaId)); }
  for (const s of deck.slides) { bg(s.background); s.elements.forEach(e => e.mediaId && ids.add(e.mediaId)); }
  return [...ids];
}
function pdFonts(deck){
  const f = new Set([deck.defaults.fonts.head, deck.defaults.fonts.body]);
  const el = e => { if (e.box && e.box.font) f.add(e.box.font); if (e.ov && e.ov.box && e.ov.box.font) f.add(e.ov.box.font);
    if (e.doc) for (const p of e.doc.paras) for (const r of p.runs) if (r.font) f.add(r.font); };
  deck.masters.forEach(m => m.elements.forEach(el)); deck.slides.forEach(s => s.elements.forEach(el));
  return [...f].filter(Boolean);
}

/* Editing helpers (pure: each returns a new deck or changes the one given, as noted). */
const pdSlideIndex = (deck, id) => deck.slides.findIndex(s => s.id === id);
// duplicate slides (ids given), each straight after itself; returns the new ids
function pdDuplicateSlides(deck, ids){
  const seen = new Set(deck.slides.map(s => s.id)), made = [];
  for (const id of ids) { const i = pdSlideIndex(deck, id); if (i < 0 || deck.slides.length >= PD_LIMITS.slides) continue;
    const c = structuredClone(deck.slides[i]); c.id = slNewId('s', seen); seen.add(c.id); deck.slides.splice(i + 1, 0, c); made.push(c.id); }
  return made;
}
// move slides (ids, in their present order) so they start at `to` (an index in the list without them)
function pdMoveSlides(deck, ids, to){
  const set = new Set(ids), moving = deck.slides.filter(s => set.has(s.id)), rest = deck.slides.filter(s => !set.has(s.id));
  to = Math.max(0, Math.min(rest.length, to)); deck.slides = [...rest.slice(0, to), ...moving, ...rest.slice(to)];
}
// delete slides; a deck keeps at least one slide. Returns how many went.
function pdDeleteSlides(deck, ids){
  const set = new Set(ids), keep = deck.slides.filter(s => !set.has(s.id)), n = deck.slides.length - keep.length;
  if (!keep.length) keep.push(pdNewSlide(deck.masters[0] ? deck.masters[0].id : '', new Set()));
  deck.slides = keep; return n;
}

/* Old presentations, kept as they are; "Convert to visual" makes a new deck from one. */
// a text presentation: one text element a slide in the theme's font and colours, on the theme's background
function pdFromTextPres(p, slides, th, id){
  const W = 1920, H = 1080, bg = th && th.bg && th.bg.kind === 'color' ? {kind: 'color', color: th.bg.color}
    : th && th.bg && (th.bg.kind === 'image' || th.bg.kind === 'video') && th.bg.mediaId ? {kind: th.bg.kind, mediaId: th.bg.mediaId, fit: 'cover'} : {kind: 'color', color: '#000000'};
  const box = {font: th && th.font || '"Segoe UI", Arial, sans-serif', size: th && th.size ? Math.min(600, +th.size) : 80, color: th && th.color || '#ffffff', bold: !!(th && th.bold),
    case: th && th.upper ? 'upper' : 'none', align: th && th.align === 'left' ? 'left' : th && th.align === 'right' ? 'right' : 'center', valign: 'middle', shadow: !(th && th.shadow === false), padding: 40};
  return pdClean({id, title: (p.title || 'Presentation') + ' (visual)', canvas: {w: W, h: H}, masters: [{id: 'mconvert', name: 'Converted', background: bg, elements: []}],
    slides: slides.map(s => ({title: s.label && s.label !== 'Slide' ? s.label : '', masterId: 'mconvert',
      elements: [{type: 'rich', name: 'Text', x: 120, y: 90, w: W - 240, h: H - 180, doc: pdDocFromText(s.text), box}]}))});
}
// a PowerPoint presentation: each slide's picture (as PowerPoint exported it, so not editable text), notes and timing
function pdFromPptPres(p, id){
  const W = 1920, H = Math.round(1920 / aspectOf(p.aspect)), pp = p.pptx || {slides: []};
  return pdClean({id, title: (p.title || 'Presentation') + ' (visual)', canvas: {w: W, h: H},
    defaults: {end: pp.loop ? 'loop' : 'stop', transition: {mode: 'fade', ms: 500}},
    masters: [{id: 'mconvert', name: 'Converted', background: {kind: 'color', color: '#000000'}, elements: []}],
    slides: pp.slides.map(x => ({masterId: 'mconvert', notes: x.notes || '', advance: (pp.mode ?? 'ppt') === 'ppt' && +x.adv ? {auto: +x.adv} : null,
      elements: [{type: 'image', name: 'Slide picture', x: 0, y: 0, w: W, h: H, mediaId: x.mediaId, fit: 'contain', locked: true}]}))});
}
const aspectOf = a => ({'16:9': 16 / 9, '16:10': 1.6, '4:3': 4 / 3})[a] || 16 / 9;
/* --- checking stored decks (1.39.2) --- */
// pdClean() makes the best of a deck; this says whether a stored or backed-up record is whole: '' (yes), 'missing' or
// 'damaged' (not a deck, or slides or masters in it that can't be read). Records are written cleaned, so nothing is lost.
function pdRecordProblem(d){
  if (d === undefined || d === null) return 'missing';
  const c = pdClean(d); if (!c || !Array.isArray(d.slides) || !d.slides.length) return 'damaged';
  return c.slides.length === d.slides.length && c.masters.length === (Array.isArray(d.masters) ? d.masters.length : 0) ? '' : 'damaged';
}
// The same deck, whatever its version number and dates?
function pdSameDeck(a, b){ const k = d => { const c = pdClean(d); if (!c) return ''; c.id = ''; c.rev = 0; c.modified = ''; return JSON.stringify(c); }; const x = k(a); return !!x && x === k(b); }
// A backup's decks against its library's entries. Every designed presentation needs a whole published deck; a draft
// that is there must be whole too. Returns {good: [{id, title, pub, draft}], problems: [{id, title, why, draft?}]}.
function pdCheckDecks(entries, decks){
  const good = [], problems = [], has = decks && typeof decks === 'object' && !Array.isArray(decks) ? decks : {};
  for (const p of Array.isArray(entries) ? entries : []) {
    if (!p || p.kind !== 'visual') continue;
    const x = Object.hasOwn(has, p.id) && has[p.id] && typeof has[p.id] === 'object' ? has[p.id] : {}, why = pdRecordProblem(x.pub);
    if (why) { problems.push({id: p.id, title: p.title, why}); continue; }
    const g = {id: p.id, title: p.title, pub: {...pdClean(x.pub), id: p.id}, draft: null};
    if (x.draft) { if (typeof x.draft === 'object' && !pdRecordProblem(x.draft.deck)) g.draft = {deck: {...pdClean(x.draft.deck), id: p.id}, saved: +x.draft.saved || 0}; else problems.push({id: p.id, title: p.title, why: 'damaged', draft: true}); }
    good.push(g);
  }
  return {good, problems};
}
// Those problems in words, for a message: “Welcome” (its unpublished changes), “Notices” (missing)…
const pdProblemText = (l, max = 5) => l.slice(0, max).map(x => `“${x.title || 'Presentation'}” (${x.draft ? 'its unpublished changes ' : ''}${{missing: 'missing', damaged: 'damaged', unread: 'could not be read'}[x.why] || x.why})`).join(', ') + (l.length > max ? ` and ${l.length - max} more` : '');
// Every media id anywhere in a value: pictures, videos, audio, playlists' lists (1.39.2: what uses a file; import remapping).
const PD_MEDIA_KEYS = new Set(['mediaId', 'bgMediaId', 'audioId', 'logoMediaId']);
function mediaIdsIn(o, out = new Set()){
  if (Array.isArray(o)) { for (const x of o) mediaIdsIn(x, out); return out; }
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (PD_MEDIA_KEYS.has(k)) { if (typeof v === 'string' && v) out.add(v); }
    else if (k === 'mediaIds' && Array.isArray(v)) { for (const x of v) if (typeof x === 'string') out.add(x); }
    else if (v && typeof v === 'object') mediaIdsIn(v, out); }
  return out;
}
// The same value with those ids changed (in place) as `map` (a Map: old id → new id) says.
function mediaRemap(o, map){
  if (Array.isArray(o)) o.forEach(x => mediaRemap(x, map));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
    if (PD_MEDIA_KEYS.has(k)) { if (map.has(v)) o[k] = map.get(v); }
    else if (k === 'mediaIds' && Array.isArray(v)) o[k] = v.map(x => (map.has(x) ? map.get(x) : x));
    else if (v && typeof v === 'object') mediaRemap(v, map); }
  return o;
}
// Which published versions to remove so that `keep` remain (the newest).
const pdPrune = (revs, keep) => [...new Set(revs)].sort((a, b) => b - a).slice(keep);
// A library entry for a visual presentation, checked (migrate): unusable fields reset, nothing guessed.
function pdCleanEntry(p){
  const c = p.canvas && typeof p.canvas === 'object' ? pdCleanCanvas(p.canvas) : {w: 1920, h: 1080};
  return {...p, kind: 'visual', title: slLine(p.title, PD_LIMITS.name) || 'Presentation', rev: slInt(p.rev, 0, 1e9, 0), slides: slInt(p.slides, 0, PD_LIMITS.slides, 0), canvas: c,
    tags: pdTags(p.tags), folder: slLine(p.folder, 60), fav: p.fav === true, template: p.template === true, usedAt: slInt(p.usedAt, 0, 1e15, 0), text: '', themeId: typeof p.themeId === 'string' ? p.themeId : ''};
}
// Library fields any presentation may have (1.39): tags, folder, favourite, last used.
const pdTags = t => [...new Set((Array.isArray(t) ? t : []).map(x => slLine(x, PD_LIMITS.tag)).filter(Boolean))].slice(0, PD_LIMITS.tags);
// A visual slide's transition as the stage takes it (stage.js swap): its length, and its kind.
const pdTrMs = t => (!t || t.mode === 'cut' ? 0 : slInt(t.ms, 0, PD_LIMITS.ms, 600));
const pdTrMode = t => (!t || t.mode === 'fade' || t.mode === 'cut' ? '' : t.mode === 'dissolve' ? 'mix' : PD_TR_MODES.includes(t.mode) ? t.mode : '');
// A new slide on a master: an empty placeholder for each of the master's text and picture placeholders (shown as hints
// in the designer, nothing on the screens until filled).
function pdSlideFromMaster(deck, masterId, seen = new Set()){
  const m = deck.masters.find(x => x.id === masterId) || deck.masters[0] || null, s = pdNewSlide(m ? m.id : '', seen);
  const ids = new Set([...seen, s.id]);
  if (m) for (const e of m.elements) if (e.ph && PD_CONTENT[e.type]) {
    const x = {id: slNewId('e', ids), type: e.type, ph: e.ph, name: e.name, ov: {}, z: 0};
    for (const k of PD_CONTENT[e.type]) x[k] = k === 'doc' ? {paras: [{runs: []}]} : '';
    ids.add(x.id); s.elements.push(x); }
  s.elements.forEach((e, i) => { e.z = i; });
  return s;
}
// Every id in a deck (slides, masters, their elements), so that new ones never repeat one.
function pdAllIds(deck){ const s = new Set();
  for (const l of [deck.slides, deck.masters]) for (const x of l) { s.add(x.id); for (const e of x.elements) s.add(e.id); }
  return s; }
