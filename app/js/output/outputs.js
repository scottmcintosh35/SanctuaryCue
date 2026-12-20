"use strict";
/* --- Outputs (1.37): what each screen shows, as data in the library (db.outputs). --------------------------------
   An output is a logical screen: a name, a kind, what it shows (its layers, theme, aspect ratio, size) and where its
   content comes from. Which physical display shows it belongs to this computer, not to the library: the main process
   keeps that in displays.json (desktop/displays-store.js), so a backup restored on another computer keeps every output
   and only the displays are chosen again.

   The four screens SanctuaryCue always had are the four built-in outputs: 'main' (Output), 'alt' (Alternate output),
   'fb1' (Foldback) and 'fb2' (Foldback 2). Their settings stay where they always were (db.settings.screens), so a
   church that never opens the Display Manager sees no change and a library opened again in 1.36 still has its screens;
   db.outputs only gives them a name. Built-in outputs can be renamed and changed, never deleted.
   Every other output is the church's own: any number, limited by the computer (the Display Manager estimates the load),
   with a sanity limit of OUT_MAX so a damaged library can't ask for thousands of windows.

   Plain functions with no page access, so tests/unit/outputs.test.mjs runs them on their own. --- */
const OUT_BUILTIN = [
  {id: 'main', role: 'output', name: 'Output', kind: 'audience'}, {id: 'alt', role: 'alt', name: 'Alternate output', kind: 'audience'},
  {id: 'fb1', role: 'foldback', name: 'Foldback', kind: 'confidence'}, {id: 'fb2', role: 'foldback2', name: 'Foldback 2', kind: 'confidence'}];
const OUT_KINDS = {audience: 'Audience screen', confidence: 'Confidence monitor', stream: 'Livestream'};
const OUT_LAYERS = {slide: 'Words', bg: 'Backgrounds', logo: 'Logo & brand mark', alerts: 'Audience alerts', timer: 'Timer (when on output)'};
const OUT_CAMERAS = {none: 'No camera', main: 'Same camera as the Output', alt: 'Same camera as the Alternate output', stream: 'Same camera as the Stream'};
const OUT_FB_LAYOUTS = {'current-next': 'Current + next slide', current: 'Current slide only, large', mirror: 'What the audience sees + next', custom: 'My own layout'};
const OUT_MAX = 64, OUT_NAME_MAX = 40;
const OUT_ID_RE = /^[a-z0-9]{2,24}$/;
const OUT_LAYOUT_RE = /^[a-z][a-z0-9-]{1,30}$/;   // a screen layout's id (1.38, layouts/model.js)
const OUT_SIZE = {min: 160, max: 7680};
const outLayersAll = () => ({slide: true, bg: true, logo: true, alerts: true, timer: true});
const outFbDefaults = () => ({layout: 'current-next', scale: 100, clock: true, timer: true, labels: true, chords: true, keyInfo: true, plan: true, notes: false, stageMsg: true, boxes: []});

// The ten starting points in "Add output". Each is an ordinary output afterwards: everything can be changed.
const OUT_PRESETS = {
  sanctuary: {name: 'Main Sanctuary', kind: 'audience', camera: 'main', blurb: 'The room’s main screens: words, backgrounds, logo and alerts, like the Output.'},
  altAudience: {name: 'Alternate Audience', kind: 'audience', camera: 'alt', blurb: 'Side or balcony screens with their own theme or aspect ratio.'},
  choir: {name: 'Choir Monitor', kind: 'confidence', fb: {layout: 'current-next', scale: 130, chords: true, notes: false, stageMsg: false, timer: false, plan: false}, blurb: 'Big words and the next slide for the choir. No sermon notes and no stage messages.'},
  pastor: {name: 'Pastor Monitor', kind: 'confidence', fb: {layout: 'custom', preset: 'preacher', notes: true}, blurb: 'Sermon notes, clock, timer and stage messages for the preacher.'},
  confidence: {name: 'Confidence Monitor', kind: 'confidence', fb: {layout: 'current-next', notes: false}, blurb: 'Current and next slide, clock and timer for the platform. No sermon notes.'},
  livestream: {name: 'Livestream', kind: 'stream', camera: 'stream', blurb: 'The stream’s look (lower thirds over the key colour); Privacy Lock covers it.'},
  nursery: {name: 'Nursery', kind: 'audience', layers: {slide: false, timer: false}, camera: 'none', blurb: 'Audience alerts (child pick-ups) over the background, without the words.'},
  overflow: {name: 'Overflow Room', kind: 'audience', camera: 'main', blurb: 'A copy of the Output for an overflow room.'},
  fellowship: {name: 'Fellowship Hall', kind: 'audience', camera: 'none', blurb: 'The service’s words and alerts for a hall, without the stage timer.', layers: {timer: false}},
  lobby: {name: 'Lobby Announcements', kind: 'audience', source: 'own', camera: 'none', layers: {alerts: false, timer: false}, blurb: 'Its own item (announcements) on a loop, whatever the service is showing.'},
};

const outText = (v, max) => typeof v === 'string' ? [...v].map(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch).join('').trim().slice(0, max) : '';
// An aspect ratio: one of the usual ones, or W:H (for example 21:9 or 32:9) between 1:5 and 6:1.
function outAspectOk(a){
  if (typeof ASPECTS !== 'undefined' && ASPECTS[a]) return true;
  const m = /^(\d{1,5}):(\d{1,5})$/.exec(String(a || '')); if (!m || !+m[2]) return false;
  const r = +m[1] / +m[2]; return r >= 0.2 && r <= 6;
}
// A name no other output has (case ignored): "Nursery", then "Nursery 2", "Nursery 3"…
function outUniqueName(name, list, exceptId){
  const base = outText(name, OUT_NAME_MAX) || 'Output';
  const used = new Set((list || []).filter(o => o && o.id !== exceptId).map(o => String(o.name || '').toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) { const s = `${base.slice(0, OUT_NAME_MAX - String(n).length - 1)} ${n}`; if (!used.has(s.toLowerCase())) return s; }
}
function outNewId(list){
  const used = new Set((list || []).map(o => o && o.id));
  for (;;) { const id = 'o' + Math.random().toString(36).slice(2, 10); if (OUT_ID_RE.test(id) && !used.has(id)) return id; }
}
const outBool = (v, d) => typeof v === 'boolean' ? v : d;
// One of the church's own outputs, checked. Anything unusable is replaced by its default; an output without a usable
// id is dropped (null). Fields a later version adds are kept.
function outClean(o){
  if (!o || typeof o !== 'object' || Array.isArray(o) || !OUT_ID_RE.test(String(o.id)) || OUT_BUILTIN.some(b => b.id === o.id)) return null;
  const kind = OUT_KINDS[o.kind] ? o.kind : 'audience';
  const L = o.layers && typeof o.layers === 'object' ? o.layers : {}, layers = outLayersAll();
  for (const k of Object.keys(layers)) layers[k] = outBool(L[k], true);
  const F = o.fb && typeof o.fb === 'object' ? o.fb : {}, fb = outFbDefaults();
  for (const k of ['clock', 'timer', 'labels', 'chords', 'keyInfo', 'plan', 'notes', 'stageMsg']) fb[k] = outBool(F[k], fb[k]);
  // 1.37.2: the Choir Monitor preset shows neither sermon notes nor stage messages, as documented; 1.37.0 and 1.37.1
  // made it with stage messages on. Corrected once for a Choir Monitor saved before (pv marks it done).
  if (o.preset === 'choir' && o.pv !== 2) { fb.stageMsg = false; fb.notes = false; }
  fb.layout = OUT_FB_LAYOUTS[F.layout] ? F.layout : 'current-next';
  fb.scale = Number.isFinite(+F.scale) ? Math.max(50, Math.min(200, Math.round(+F.scale))) : 100;
  fb.boxes = (Array.isArray(F.boxes) ? F.boxes : []).slice(0, 20).filter(b => b && typeof b === 'object' && typeof b.k === 'string' && /^[a-z]{2,12}$/.test(b.k))
    .map(b => ({k: b.k, x: outPct(b.x), y: outPct(b.y), w: outPct(b.w, 5), h: outPct(b.h, 5), ...(Number.isFinite(+b.fs) ? {fs: Math.max(40, Math.min(200, Math.round(+b.fs)))} : {})}));
  const size = o.size && Number.isInteger(o.size.w) && Number.isInteger(o.size.h) && [o.size.w, o.size.h].every(v => v >= OUT_SIZE.min && v <= OUT_SIZE.max) ? {w: o.size.w, h: o.size.h} : null;
  const {builtin: _b, ...rest} = o;   // only the four built-in outputs are built in
  return {...rest, id: o.id, name: outText(o.name, OUT_NAME_MAX) || 'Output', preset: OUT_PRESETS[o.preset] ? o.preset : '', kind,
    enabled: outBool(o.enabled, true), source: o.source === 'own' ? 'own' : 'live', ownItem: typeof o.ownItem === 'string' ? o.ownItem.slice(0, 40) : '',
    ownSecs: Number.isFinite(+o.ownSecs) ? Math.max(3, Math.min(600, Math.round(+o.ownSecs))) : 10,
    aspect: outAspectOk(o.aspect) ? String(o.aspect) : '', size, themeId: typeof o.themeId === 'string' ? o.themeId.slice(0, 40) : '', layers,
    camera: OUT_CAMERAS[o.camera] ? o.camera : 'none', fb, onMissing: o.onMissing === 'hide' ? 'hide' : 'window', v: 1, pv: 2,
    layoutId: typeof o.layoutId === 'string' && OUT_LAYOUT_RE.test(o.layoutId) ? o.layoutId : ''};   // 1.38: its screen layout ('' = drawn as before)
}
function outPct(v, min = 0){ v = +v; return Number.isFinite(v) ? Math.max(min, Math.min(100, Math.round(v))) : min; }
// The whole list: the four built-in outputs first (always there, once each, with the name the church gave them), then
// the church's own, checked, each id and name once. Running it on its own result gives the same result.
function outNormalize(list){
  const src = Array.isArray(list) ? list : [];
  const out = OUT_BUILTIN.map(b => { const o = src.find(x => x && x.id === b.id);
    return {id: b.id, builtin: true, name: outText(o && o.name, OUT_NAME_MAX) || b.name}; });
  for (const raw of src) {
    if (out.length >= OUT_BUILTIN.length + OUT_MAX) break;
    const o = outClean(raw); if (!o || out.some(x => x.id === o.id)) continue;
    o.name = outUniqueName(o.name, out, o.id); out.push(o);
  }
  for (const b of out.slice(0, OUT_BUILTIN.length)) b.name = outUniqueName(b.name, out, b.id);
  return out;
}
// A new output from a preset. fbBoxes: the box layout a "My own layout" preset starts from.
function outFromPreset(key, list, fbBoxes){
  const p = OUT_PRESETS[key] || OUT_PRESETS.sanctuary;
  const o = outClean({id: outNewId(list), name: p.name, preset: OUT_PRESETS[key] ? key : 'sanctuary', kind: p.kind, source: p.source || 'live', camera: p.camera || 'none',
    layers: {...outLayersAll(), ...(p.layers || {})}, fb: {...outFbDefaults(), ...(p.fb || {}), boxes: p.fb && p.fb.layout === 'custom' ? fbBoxes || [] : []}});
  o.name = outUniqueName(o.name, list, o.id); return o;
}
// A copy of an output, with its own id and name ("Nursery copy"). A built-in output's copy is one of the church's own,
// made from its settings in db.settings.screens.
function outDuplicate(list, id, screens){
  const o = (list || []).find(x => x && x.id === id); if (!o) return null;
  const src = o.builtin ? outFromBuiltin(o, screens) : structuredClone(o);
  const c = outClean({...src, id: outNewId(list)});
  c.name = outUniqueName(`${o.name} copy`, list, c.id); return c;
}
// A built-in output's settings, as one of the church's own would hold them.
function outFromBuiltin(o, screens){
  const sc = screens || {}, b = OUT_BUILTIN.find(x => x.id === o.id);
  if (b.kind === 'confidence') { const f = sc[b.role] || {};
    return {name: o.name, kind: 'confidence', fb: {...outFbDefaults(), ...f, notes: f.notes !== false, stageMsg: f.stageMsg !== false, boxes: structuredClone(f.boxes || [])}}; }
  if (b.id === 'alt') { const a = sc.alt || {};
    return {name: o.name, kind: 'audience', aspect: a.aspect || '', themeId: a.themeId || '', camera: 'alt',
      layers: {slide: true, bg: a.showBg !== false, logo: a.showLogo !== false, alerts: a.showAlerts !== false, timer: a.showTimer !== false}}; }
  return {name: o.name, kind: 'audience', aspect: (sc.output || {}).aspect || '', camera: 'main', layers: outLayersAll()};
}
// Taking an output out of the list. Built-in outputs can't be taken out.
function outDelete(list, id){
  const o = (list || []).find(x => x && x.id === id);
  if (!o || o.builtin) return list;
  return list.filter(x => x !== o);
}
// Is this output's content private to the platform or to the livestream (never to be guessed onto a room display)?
const outSensitive = o => !!o && (o.kind === 'confidence' || o.kind === 'stream' || o.id === 'fb1' || o.id === 'fb2');
// 1.37.1: the live state every screen is sent (BroadcastChannel and postMessage), without the platform's private parts:
// sermon notes, stage messages, and the speaker notes of the live and next slide (PowerPoint).
/* 1.37.2: what every screen is sent is built from explicit public shapes, not by deleting known private fields.
   - A slide (the live one, the next one, the Alternate output's own item, an output's own item) is copied field by
     field from OUT_SLIDE_KEYS, the fields the screens draw. Anything else on a slide (PowerPoint speaker notes, and
     whatever a later version adds) is not sent unless it is added here.
   - Then the whole payload is scrubbed: any field named in OUT_PRIVATE_KEYS whose value is text or an object is
     removed, however deep (a camera layout, the production state, a plan entry). A switch (true/false) of that name,
     such as an output's "show sermon notes" setting, is kept: it is a setting, not content.
   The confidence monitors get their private part separately (outPrivatePayload, through the main process). */
const OUT_SLIDE_KEYS = ['label', 'text', 'text2', 'tr1', 'tr2', 'ref', 'foot', 'chords', 'blank', 'media', 'yt', 'ytTitle', 'cd', 'adv', 'id', 'vis'];   // 1.39: a visual slide's id and design
const OUT_PRIVATE_KEYS = new Set(['notes', 'slideNotes', 'nextNotes', 'speakerNotes', 'stageMsg', 'sermonNotes', 'privateNotes']);
function outPublicSlide(s){
  if (!s || typeof s !== 'object') return s == null ? null : s;
  const r = {}; for (const k of OUT_SLIDE_KEYS) if (s[k] !== undefined) r[k] = s[k];
  return r;
}
// 1.37.3: content nested deeper than OUT_MAX_DEPTH, and content that contains itself, is dropped (1.37.2 returned it
// unfiltered past its depth limit). The live state is about 8 levels deep; nothing a screen draws is deeper than 12.
// outScrub.dropped counts what was dropped (the tests read it).
const OUT_MAX_DEPTH = 16;
function outScrub(v, depth = 0, seen = new WeakSet()){
  if (!v || typeof v !== 'object') return v;
  if (depth > OUT_MAX_DEPTH || seen.has(v)) { outScrub.dropped++; return undefined; }
  seen.add(v);
  let r;
  if (Array.isArray(v)) r = v.map(x => outScrub(x, depth + 1, seen)).filter(x => x !== undefined);
  else {
    r = {};
    for (const [k, x] of Object.entries(v)) {
      if (OUT_PRIVATE_KEYS.has(k) && typeof x !== 'boolean') continue;
      const y = outScrub(x, depth + 1, seen); if (y !== undefined) r[k] = y;
    }
  }
  seen.delete(v);   // the same object twice side by side is fine; only an object inside itself is a cycle
  return r;
}
outScrub.dropped = 0;
const outNoNotes = outPublicSlide;   // (1.37.1 name)
function outPublicLive(p){
  const q = {...p, slide: outPublicSlide(p.slide), next: outPublicSlide(p.next)};
  if (p.altOwn && typeof p.altOwn === 'object') q.altOwn = {...p.altOwn, slide: outPublicSlide(p.altOwn.slide)};
  if (p.outs && typeof p.outs === 'object') q.outs = Object.fromEntries(Object.entries(p.outs).map(([id, o]) =>
    [id, o && typeof o === 'object' && o.own && typeof o.own === 'object' ? {...o, own: {...o.own, slide: outPublicSlide(o.own.slide)}} : o]));
  const r = outScrub(q);
  r.notes = null; r.stageMsg = '';
  return r;
}
// The private part, one entry per confidence output, following its own switches: the two Foldbacks show sermon notes
// and stage messages unless switched off in the Display Manager; the church's own confidence outputs show sermon notes
// only when "Sermon notes" is on, and stage messages unless switched off. Every confidence output gets the speaker notes
// of the live and next slide (it shows them for a slide without words, as before). pk: which slide they belong to.
function outPrivatePayload(p, screens, outputs){
  const base = {slideNotes: (p.slide && typeof p.slide.notes === 'string' && p.slide.notes) || '', nextNotes: (p.next && typeof p.next.notes === 'string' && p.next.notes) || '', pk: p.pk || ''};
  const sc = screens || {}, r = {};
  for (const [id, role] of [['fb1', 'foldback'], ['fb2', 'foldback2']]) { const f = sc[role] || {};
    r[id] = {...base, notes: f.notes === false ? null : p.notes || null, stageMsg: f.stageMsg === false ? '' : p.stageMsg || ''}; }
  for (const o of outputs || []) if (o && !o.builtin && o.enabled && o.kind === 'confidence')
    r[o.id] = {...base, notes: o.fb && o.fb.notes === true ? p.notes || null : null, stageMsg: o.fb && o.fb.stageMsg === false ? '' : p.stageMsg || ''};
  return r;
}
// What a screen with this output needs to draw it, sent with the live state (receivers.js screenState and
// runStageDisplay). theme: the output's theme, looked up by the caller. own: its own item's slide, for 'own' outputs.
function outRender(o, theme, own){
  const aspect = o.size ? `${o.size.w}:${o.size.h}` : o.aspect || '';
  return {name: o.name, kind: o.kind, aspect, size: o.size || null, theme: theme || null, layers: {...o.layers}, camera: o.camera,
    fb: o.kind === 'confidence' ? {...o.fb} : null, own: own || null};
}
