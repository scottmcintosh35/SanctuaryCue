"use strict";
/* --- the volunteer workspace (1.45): what is stored, checked, and worked out without a page (tested on its own) -----------
   settings.vol = {view: 'simple' | 'classic', perms: {audio: true, …}, quick: [{id, a, name, …}], call: 'Who to call'}
   settings.volOn / volStart / volPin are from before 1.45 and stay as they were.
   Loaded before core/data.js: reading the library needs it. --- */
// What a volunteer may do. [key, name, what it means, allowed unless switched off]
// The first group is what volunteer mode has always allowed; the last three are new and start switched off.
const VOL_PERMS = [
  ['screens', 'Open and close the screens', '▶ Screens, and Output on or off', true],
  ['schedule', 'Choose another schedule', 'The list of schedules at the top', true],
  ['audio', 'Audio', 'Play, stop and the volume', true],
  ['alert', 'Audience alerts', 'Messages on the audience’s screens', true],
  ['lt', 'Lower thirds', 'Names on the screens', true],
  ['ticker', 'Scrolling ticker', '', true],
  ['stage', 'Stage messages', 'To the band and the speaker', true],
  ['notes', 'Sermon notes on the foldback', '', true],
  ['timer', 'Timer', '', true],
  ['strm', 'Livestream controls', 'Livestream black, its screens and names', true],
  ['cam', 'Live cameras', '', true],
  ['check', '☀ Sunday check', '', true],
  ['setup', 'Set-up buttons in the boxes', 'Mixer, graphics, OBS scenes, camera set-up, Production', false],
  ['order', 'Change the order of the schedule', 'Move items up and down', false],
  ['words', 'Correct a spelling mistake', 'Only the words of the slide that is chosen', false]];
const VOL_PERM_KEYS = VOL_PERMS.map(p => p[0]);
/* The large buttons at the bottom. [kind, name on the button, group, fields]. A button that was put there may be used even
   if its box is switched off: choosing the button is the permission. */
const VOL_QUICK = {
  audio: {n: 'Play audio', f: ['audioId']}, audioStop: {n: 'Stop the audio'}, audioFade: {n: 'Fade out the audio', f: ['secs']},
  msg: {n: 'Alert', f: ['text', 'secs']}, lt: {n: 'Lower third', f: ['l1', 'l2', 'secs']}, ltHide: {n: 'Hide the lower third'},
  ticker: {n: 'Ticker'}, stage: {n: 'Stage message', f: ['text']}, timer: {n: 'Timer', f: ['mins']}, notes: {n: 'Sermon notes'},
  clearBg: {n: 'Clear the background'}, bug: {n: 'Brand mark'}, output: {n: 'Output on / off'},
  sblack: {n: 'Livestream black'}, sscr: {n: 'Livestream screen', f: ['scr']}, slt: {n: 'Livestream name', f: ['l1', 'l2', 'secs']}, scene: {n: 'Camera scene', f: ['scene']}, obs: {n: 'OBS scene', f: ['obs']}};
const VOL_MAX = {quick: 8, call: 400, name: 24};
const volObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const volStr = (v, max) => typeof v === 'string' ? v.replace(/[^\P{Cc}\n]/gu, '').slice(0, max) : '';
const volNum = (v, max) => { const n = Math.round(+v * 2) / 2; return isFinite(n) && n > 0 ? Math.min(max, n) : 0; };
function volCleanQuick(l){
  const seen = new Set(), out = [];
  for (const x of Array.isArray(l) ? l : []) { if (out.length >= VOL_MAX.quick) break; if (!volObj(x) || !Object.hasOwn(VOL_QUICK, x.a)) continue;
    let id = typeof x.id === 'string' && /^[\w-]{1,64}$/.test(x.id) ? x.id : 'q' + out.length; while (seen.has(id)) id += 'x'; seen.add(id);
    const o = {id, a: x.a, name: volStr(x.name, VOL_MAX.name).replace(/\n/g, ' ').trim()};
    for (const f of VOL_QUICK[x.a].f || []) o[f] = f === 'secs' ? volNum(x[f], 600) : f === 'mins' ? volNum(x[f], 600) || 5 : volStr(x[f], f === 'text' ? 200 : 160);
    out.push(o); }
  return out;
}
/* null: never set up. o.old: the library was using volunteer mode before 1.45, so it keeps the look and the rights it had. */
function volClean(v, o = {}){
  if (!volObj(v)) return o.old ? {view: 'classic', perms: {setup: true}, quick: [], call: ''} : null;
  const p = volObj(v.perms) ? v.perms : {}, perms = {}; for (const k of VOL_PERM_KEYS) if (typeof p[k] === 'boolean') perms[k] = p[k];
  return {view: v.view === 'classic' ? 'classic' : 'simple', perms, quick: volCleanQuick(v.quick), call: volStr(v.call, VOL_MAX.call).trim()};
}
const volAllowed = (vol, key) => { const own = vol && vol.perms && vol.perms[key]; if (typeof own === 'boolean') return own; const d = VOL_PERMS.find(p => p[0] === key); return !!(d && d[3]); };
// what the button says when it was given no name
function volQuickName(q, look = {}){
  if (q.name) return q.name; const d = VOL_QUICK[q.a], t = q.a === 'audio' ? look.audio && look.audio(q.audioId) : q.a === 'msg' || q.a === 'stage' ? q.text : q.a === 'lt' || q.a === 'slt' ? q.l1 || q.l2 : q.a === 'scene' ? look.scene && look.scene(q.scene) : q.a === 'obs' ? q.obs : q.a === 'sscr' ? look.scr && look.scr(q.scr) : q.a === 'timer' ? `${q.mins} min` : '';
  return (q.a === 'timer' ? `Timer ${t}` : String(t || '').split('\n')[0].slice(0, 40)) || d.n;
}
// is anything missing for the button to do something?
const volQuickReady = q => !(q.a === 'audio' && !q.audioId || (q.a === 'msg' || q.a === 'stage') && !q.text.trim() || (q.a === 'lt' || q.a === 'slt') && !q.l1.trim() && !q.l2.trim() || q.a === 'scene' && !q.scene || q.a === 'obs' && !q.obs || q.a === 'sscr' && !q.scr);

/* ---- correcting the words of a slide ----
   Only what was changed is replaced, in the text as it is stored, so chords ([G]), labels and the rest of the song stay.
   raw: a stored line; was: what the slide showed; now: what it should say. null: this can't be done here. */
function volFixLine(raw, was, now){
  const at = [], show = []; // the shown characters of raw, and where each one is
  for (let i = 0; i < raw.length;) { const m = /^\[[^\]\n]{1,24}\]/.exec(raw.slice(i)); if (m && stripChords(m[0]) === '') { i += m[0].length; continue; } if (raw[i] === ' ' && (!show.length || show[show.length - 1] === ' ')) { i++; continue; } show.push(raw[i]); at.push(i); i++; }
  while (show[show.length - 1] === ' ') { show.pop(); at.pop(); } if (show.join('') !== was) return null; if (was === now) return raw;
  let a = 0, b = 0; while (a < was.length && a < now.length && was[a] === now[a]) a++; while (b < was.length - a && b < now.length - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  const from = a < at.length ? at[a] : at.length ? at[at.length - 1] + 1 : raw.length, end = was.length - b, to = end > a ? at[end - 1] + 1 : from, mid = raw.slice(from, to);
  // a chord inside the changed letters keeps its place at the front of them
  const chords = (mid.match(/\[[^\]\n]{1,24}\]/g) || []).filter(c => stripChords(c) === '').join('');
  return raw.slice(0, from) + chords + now.slice(a, now.length - b) + raw.slice(to);
}
// every place in the text where these lines stand: a chorus that comes back is corrected everywhere. {text, n: lines changed, miss}
function volFixText(text, was, now){
  const lines = String(text || '').split('\n'), map = new Map(); was.forEach((w, i) => { if (now[i] != null && now[i] !== w) map.set(w, now[i]); }); let n = 0; const found = new Set();
  const out = lines.map(l => { const s = stripChords(l); if (!s || !map.has(s)) return l; const r = volFixLine(l, s, map.get(s)); if (r == null) return l; found.add(s); n++; return r; });
  return {text: out.join('\n'), n, miss: [...map.keys()].filter(k => !found.has(k))};
}

/* ---- practising: which exercises were done (kept on this computer only) ---- */
const TRAIN_KEY = 'sanctuary-training';
const trainClean = x => { const o = {}; if (volObj(x)) for (const [k, v] of Object.entries(x).slice(0, 60)) if (/^[a-z]{1,20}$/.test(k) && typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)) o[k] = v; return o; };
