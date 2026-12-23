"use strict";
/* --- Livestream graphics (1.41): what only the livestream shows, apart from the room. -------------------------------
   The settings (db.settings.sg), the speakers (db.sgSpeakers) and the output presets (db.sgPresets) are plain data,
   checked here. What is on now travels in the live state as L.sg, and sgApply() puts it over what screenState() made
   for a livestream picture (the Stream window, the OBS page, livestream outputs), never for a room screen.

   Which wins, from the top:
     1. Stream privacy (and Privacy Lock): decided before any of this; nothing here is drawn over it
     2. the livestream-only black
     3. a livestream screen: Standby, Technical difficulties, Before or After the service
     4. the picture, with the livestream's own graphics: its lower third (else the room's, if shared), the Scripture
        reference, the church's branding, and the room's alerts and ticker if they are shared
   Output off hides 4's graphics too, except a lower third shown for the livestream only.
   No page access here: tests/unit/stream-graphics.test.mjs runs it on its own. --- */
const SG_SCREENS = [['standby', 'Standby', 'We’ll be right back', 'Please stay with us'], ['technical', 'Technical difficulties', 'We are having technical difficulties', 'We are working on it. Please stay with us'],
  ['pre', 'Before the service', 'Our service begins soon', 'Welcome! We’re glad you’re here'], ['post', 'After the service', 'Thank you for joining us', 'See you next week']];
const SG_CORNERS = [['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']];
const SG_ANIMS = ['slide', 'rise', 'wipe', 'fade', 'zoom', 'cut'], SG_LOOKS = ['band', 'bar', 'tag', 'minimal', 'glass'];
const SG_LOOPS = [['', 'Still'], ['pulse', 'Slow pulse'], ['float', 'Gentle float'], ['shine', 'Shine now and then']];
const SG_MAX = {speakers: 200, presets: 50, l1: 120, l2: 160, text: 300};
const SG_CTRL = /[^\P{Cc}\t\n]/gu;   // control characters, except tab and new line
const sgStr = (v, n) => typeof v === 'string' ? v.replace(SG_CTRL, '').slice(0, n) : '';
const sgLine = (v, n) => sgStr(v, n * 2).replace(/\s+/g, ' ').trim().slice(0, n);
const sgNum = (v, lo, hi, d) => { v = v === '' || v == null ? NaN : +v; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
const sgOne = (v, list, d) => list.includes(v) ? v : d;
const sgHex = (v, d) => /^#[0-9a-f]{6}$/i.test(v || '') ? v : d;
const sgId = v => typeof v === 'string' && /^[\w:.-]{1,80}$/.test(v) ? v : '';
// how a lower third looks: the same fields as the room's (db.settings.ltStyle)
function sgCleanStyle(s){
  s = s && typeof s === 'object' ? s : {}; const r = {look: sgOne(s.look, SG_LOOKS, 'band'), anim: sgOne(s.anim, SG_ANIMS, 'slide'), accent: sgHex(s.accent, '#d9a441'), pos: sgOne(s.pos, ['left', 'center', 'right'], 'left'), dark: sgNum(s.dark, 0, 100, 85)};
  const f = sgLine(s.font, 120); if (f) r.font = f; return r;
}
// All the settings, with what is missing filled in. words: the live words on the livestream (the words-only picture).
function sgClean(x){
  x = x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const ref = x.ref && typeof x.ref === 'object' ? x.ref : {}, b = x.brand && typeof x.brand === 'object' ? x.brand : {}, scr = x.screens && typeof x.screens === 'object' ? x.screens : {};
  const r = {words: x.words !== false, roomLt: x.roomLt !== false, alerts: x.alerts !== false, ticker: x.ticker !== false, trMs: Math.round(sgNum(x.trMs, 0, 3000, 550)), lt: x.lt ? sgCleanStyle(x.lt) : null,
    ref: {on: ref.on === true, pos: sgOne(ref.pos, SG_CORNERS.map(c => c[0]), 'tl'), secs: Math.round(sgNum(ref.secs, 0, 600, 0)), anim: sgOne(ref.anim, SG_ANIMS, 'fade'), tr: ref.tr !== false},
    brand: {on: b.on === true, mediaId: sgId(b.mediaId), text: sgLine(b.text, 80), pos: sgOne(b.pos, SG_CORNERS.map(c => c[0]), 'tr'), size: Math.round(sgNum(b.size, 25, 300, 100)), op: Math.round(sgNum(b.op, 10, 100, 90)),
      anim: sgOne(b.anim, SG_ANIMS, 'fade'), loop: sgOne(b.loop, SG_LOOPS.map(l => l[0]), '')},
    obsFull: x.obsFull === true, obsTicker: x.obsTicker === true, blackMute: x.blackMute !== false, screens: {}};
  for (const [k, , t, s] of SG_SCREENS) { const v = scr[k] && typeof scr[k] === 'object' ? scr[k] : {};
    r.screens[k] = {text: v.text === undefined ? t : sgStr(v.text, SG_MAX.text), sub: v.sub === undefined ? s : sgStr(v.sub, SG_MAX.text), color: sgHex(v.color, '#10131a'), mediaId: sgId(v.mediaId), mute: v.mute === undefined ? k === 'standby' || k === 'technical' : v.mute === true,
      cd: v.cd === 'service' || v.cd === 'mins' ? v.cd : '', mins: sgNum(v.mins, 1, 600, 5), obs: sgLine(v.obs, 200)}; }
  return r;
}
function sgCleanSpeakers(l){ const seen = new Set();
  return (Array.isArray(l) ? l : []).slice(0, SG_MAX.speakers).map(s => s && typeof s === 'object' ? {id: sgId(s.id), name: sgLine(s.name, SG_MAX.l1), title: sgLine(s.title, SG_MAX.l2), ...(s.style ? {style: sgCleanStyle(s.style)} : {})} : null)
    .filter(s => s && s.id && (s.name || s.title) && !seen.has(s.id) && seen.add(s.id)); }
// An output preset: every setting that decides what the livestream looks like. Never a password, a key or an address.
const SG_PRESET_KEYS = {streamFull: v => v === true, streamKey: v => sgHex(v, '#00b140'), streamThemeId: v => sgId(v) || 'lower', sg: sgClean};
function sgCleanPresets(l){ const seen = new Set();
  return (Array.isArray(l) ? l : []).slice(0, SG_MAX.presets).map(p => { if (!p || typeof p !== 'object') return null; const d = p.data && typeof p.data === 'object' ? p.data : {};
    return {id: sgId(p.id), name: sgLine(p.name, 60) || 'Preset', data: Object.fromEntries(Object.entries(SG_PRESET_KEYS).map(([k, f]) => [k, f(d[k])])), obsPreset: sgId(p.obsPreset)}; })
    .filter(p => p && p.id && !seen.has(p.id) && seen.add(p.id)); }
// "John 3:16 (KJV)" → the reference and the translation
function sgRefParts(ref){ const m = /^(.*?)\s*\(([^()]{1,60})\)\s*$/.exec(String(ref || '')); return m ? {l1: m[1], l2: m[2]} : {l1: String(ref || '').trim(), l2: ''}; }
const sgIsStream = (variant, oc) => variant === 'stream' || variant === 'obs' || (variant === 'custom' && !!oc && oc.kind === 'stream');
// Does the livestream show something that covers its whole picture (so a screen layout on it steps aside)?
const sgCovers = L => !!(L && L.sg && !L.privacy && (L.sg.black || L.sg.screen));
const SG_NOTHING = {message: '', ticker: null, lt: null, sg: null, sgDraw: null, logo: {}, bug: {}, notes: null, stageMsg: '', timer: {showOnOutput: false}};
function sgApply(S, L, variant, oc){
  const g = L && L.sg; if (S.sg) S = {...S, sg: null};   // the room's state is a copy of the live state: the livestream's graphics never go with it (and only sgDraw, written below, is ever drawn)
  if (!g || L.privacy || !sgIsStream(variant, oc)) return S;
  const aspect = (oc && oc.aspect) || (S.aspect && variant !== 'obs' ? S.aspect : '16:9');
  if (g.black) return {...SG_NOTHING, aspect, transition: 0, bgTr: {mode: 'cut', ms: 0}, bg: {kind: 'color', color: '#000000'}, clearBg: false, slide: null, clearText: true, black: true, vid: {muted: true}};
  if (g.screen) return {...SG_NOTHING, aspect: '16:9', transition: +L.transition || 0, trMode: '', bg: g.screen.bg, clearBg: false, slide: g.screen.slide, theme: g.screen.theme, clearText: false, black: false, vid: {muted: true}};
  const cam = L.cams && L.cams.stream, dark = !!(cam && cam.black && variant !== 'obs');   // the Stream window's camera is faded to black
  const own = !dark && g.lt ? g.lt : null, off = !!L.outputOff;
  const r = {...S, ltMs: g.trMs, lt: own || (g.roomLt === false ? null : S.lt)};
  if (g.alerts === false) r.message = ''; if (g.ticker === false) r.ticker = null;
  // words off: only for the words over the key colour (or see-through); the full service is the room's picture, whole
  const full = variant === 'stream' ? !!(L.stream && L.stream.full && !(cam && (cam.dev || cam.layout || cam.black))) : variant === 'obs' ? !!L.obsFull && !L.camOn : false;
  if (g.words === false && !full) r.slide = null;
  r.sgDraw = off || dark ? null : {ref: L.black || L.clearText ? null : g.ref || null, brand: g.brand || null, ms: g.trMs};
  return r;
}
/* --- timed lower thirds, kept with the schedule (video/stream-studio.js shows them) --- */
function ltCuesClean(l){ const seen = new Set();
  return (Array.isArray(l) ? l : []).slice(0, 200).map(c => c && typeof c === 'object' ? {id: sgId(c.id), on: c.on === 'clock' ? 'clock' : 'item', itemId: sgId(c.itemId), after: Math.round(sgNum(c.after, 0, 36000, 0)), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(c.time || '') ? c.time : '', to: c.to === 'all' ? 'all' : 'stream', l1: sgLine(c.l1, SG_MAX.l1), l2: sgLine(c.l2, SG_MAX.l2), secs: Math.round(sgNum(c.secs, 0, 3600, 10))} : null)
    .filter(c => c && c.id && (c.l1 || c.l2) && !seen.has(c.id) && seen.add(c.id)); }
// the cues due now: pure, so it can be tested. done: a Set of keys already shown.
function ltCuesDue(cues, st, done){ const out = [], now = st.now, day = new Date(now), hm = String(day.getHours()).padStart(2, '0') + ':' + String(day.getMinutes()).padStart(2, '0');
  for (const c of cues) { const key = c.on === 'clock' ? `${c.id}@${day.toDateString()}` : `${c.id}@${st.itemSince}`; if (done.has(key)) continue;
    if (c.on === 'clock' ? c.time && c.time === hm : c.itemId && c.itemId === st.itemId && now - st.itemSince >= c.after * 1000 && now - st.itemSince < c.after * 1000 + 60000) out.push([c, key]); }
  return out; }
