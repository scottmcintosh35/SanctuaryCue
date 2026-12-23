"use strict";
// Addresses of files (blob:), kept by id with the one used last at the end, at most about `most` of them (1.46). Letting
// one go that an element still shows could stop a video, so those are kept, and so are the newest ones, which may be on
// their way to an element.
function urlTouch(cache, id){ const u = cache[id]; if (u) { delete cache[id]; cache[id] = u; } return u; }
function urlTrim(cache, most, alsoUsed = []){
  const ids = Object.keys(cache); if (ids.length <= most) return 0; const used = new Set(alsoUsed); let n = 0;
  for (const e of document.querySelectorAll('[src^="blob:"],[style*="blob:"]')) { const s = e.getAttribute('src'); if (s) used.add(s.split('#')[0]); for (const m of (e.getAttribute('style') || '').matchAll(/blob:[^"')\s]+/g)) used.add(m[0]); }
  for (const id of ids.slice(0, -30)) { if (ids.length - n <= most * .75) break; const u = cache[id]; if (used.has(u)) continue; URL.revokeObjectURL(u); delete cache[id]; n++; }
  return n;
}
const VIEW = REHEARSAL ? 'control' : location.protocol.startsWith('http') && location.pathname === '/obs' ? 'obs' : new URLSearchParams(location.search).get('view') || 'control';
// sliders: keep the coloured fill in step with the dot, also when code sets the value
{ const vd = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const rf = el => { if (!el || el.type !== 'range') return; const mn = el.min === '' ? 0 : +el.min, mx = el.max === '' ? 100 : +el.max;
    el.style.setProperty('--f', mx > mn ? Math.max(0, Math.min(1, (el.valueAsNumber - mn) / (mx - mn))) : 0); };
  Object.defineProperty(HTMLInputElement.prototype, 'value', {...vd, set(v){ vd.set.call(this, v); rf(this); }});
  document.addEventListener('input', e => rf(e.target), true);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('input[type=range]')) rf(n); n.querySelectorAll('input[type=range]').forEach(rf); } })
    .observe(document.documentElement, {childList: true, subtree: true}); }
const bc = ('BroadcastChannel' in window) ? new BroadcastChannel('sanctuary-live') : null;
const host = REHEARSAL ? rhHost() : window.sanctuaryHost || null;   // desktop bridge (phone remote); absent in a plain browser
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (s, r = document) => r.querySelector(s);
// Runs fn once the window has been drawn; or after a moment when it isn't drawn at all (minimized, the screen asleep):
// requestAnimationFrame alone would wait for ever then, and keep everything fn uses in memory. Returns how to call it off.
const whenDrawn = (fn, ms = 400) => { let r = 0, t = 0; const off = () => { cancelAnimationFrame(r); clearTimeout(t); }, go = () => { off(); fn(); }; r = requestAnimationFrame(go); t = setTimeout(go, ms); return off; };
const okOrigin = o => o === location.origin || o === 'null';

const GROUP_COLORS = {verse:'#2f6db5',chorus:'#b53a3a',refrain:'#b53a3a','pre-chorus':'#b5762f',prechorus:'#b5762f',bridge:'#7a3ab5',tag:'#2f9a8f',intro:'#555',outro:'#555',ending:'#555',interlude:'#555',instrumental:'#555',vamp:'#2f9a8f',scripture:'#3d7a46',media:'#6b5b2f',text:'#4b5563'};
function groupColor(label){ const k=(label||'').toLowerCase().replace(/\s*\d+$/,'').trim(); return GROUP_COLORS[k] || '#4b5563'; }
/* Chords: written in square brackets just before the syllable, e.g. "Amazing [G]grace how [C]sweet". The audience never sees them. */
const CHORD_RE = /\[([A-G][#b♯♭]?(?:maj|min|m|dim|aug|sus|add|M)?[0-9]{0,2}(?:(?:sus|add|maj|b|#)[0-9]{1,2})*(?:\/[A-G][#b♯♭]?)?)\]/g;
const isChordTok = t => new RegExp('^' + CHORD_RE.source + '$').test(t);
const hasChords = t => new RegExp(CHORD_RE.source).test(t || '');
const stripChords = t => String(t || '').replace(CHORD_RE, '').split('\n').map(l => l.replace(/ {2,}/g, ' ').trim()).filter(l => l).join('\n');
const NOTES_S = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'], NOTES_F = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const noteIdx = n => { const b = n.replace('♯', '#').replace('♭', 'b'); let i = NOTES_S.indexOf(b); if (i < 0) i = NOTES_F.indexOf(b); return i; };
const FLAT_KEYS = ['F','Bb','Eb','Ab','Db','Gb','Dm','Gm','Cm','Fm','Bbm','Ebm'];
function transposeNote(n, semis, flat){ const i = noteIdx(n); if (i < 0) return n; return (flat ? NOTES_F : NOTES_S)[((i + semis) % 12 + 12) % 12]; }
function transposeKey(key, semis){ if (!key || !semis) return key || ''; const m = String(key).match(/^([A-G][#b♯♭]?)(.*)$/); if (!m) return key;
  const flat0 = transposeNote(m[1], semis, false), flat1 = transposeNote(m[1], semis, true);
  return FLAT_KEYS.includes(flat1 + (m[2] === 'm' ? 'm' : '')) ? flat1 + m[2] : flat0 + m[2]; }
function transposeChords(text, semis, key){
  if (!semis) return text; const flat = FLAT_KEYS.includes(transposeKey(key || 'C', semis));
  return String(text).replace(CHORD_RE, (_, c) => '[' + c.replace(/^([A-G][#b♯♭]?)/, n => transposeNote(n, semis, flat)).replace(/\/([A-G][#b♯♭]?)/, (_, n) => '/' + transposeNote(n, semis, flat)) + ']');
}
// chords above the words, for the foldback
function chordHTML(text){
  return String(text || '').split('\n').map(line => {
    if (!hasChords(line)) return `<div class="cl0">${esc(line) || '&nbsp;'}</div>`;
    const parts = line.split(/(\[[^\]\n]{1,14}\])/);
    let html = '', pend = '';
    for (const part of parts) { if (!part) continue;
      if (isChordTok(part)) { if (pend) html += `<span class="cs"><b>${esc(pend)}</b><i>&nbsp;</i></span>`; pend = part.slice(1, -1); }
      else { html += `<span class="cs"><b>${pend ? esc(pend) : '&nbsp;'}</b><i>${esc(part).replace(/ $/, '&nbsp;')}</i></span>`; pend = ''; } }
    if (pend) html += `<span class="cs"><b>${esc(pend)}</b><i>&nbsp;</i></span>`;
    return `<div class="cl1">${html}</div>`;
  }).join('');
}
const SECTION_RE = /^(verse|chorus|pre-?chorus|bridge|tag|intro|outro|ending|refrain|interlude|instrumental|vamp|misc|turnaround)(\s*\d+)?\s*:?$/i;

const ASPECTS = {'16:9': 16/9, '16:10': 1.6, '4:3': 4/3};
// width / height of an aspect ratio: one of ASPECTS, or W:H (an output's own ratio or custom size, 1.37), else 16:9
function aspectRatio(a){ if (ASPECTS[a]) return ASPECTS[a]; const m = /^(\d{1,5}):(\d{1,5})$/.exec(String(a || '')); const r = m && +m[2] ? +m[1] / +m[2] : 0; return r >= 0.2 && r <= 6 ? r : 16/9; }
function fmtTime(ms){ const neg=ms<0; let s=Math.round(Math.abs(ms)/1000); const h=Math.floor(s/3600); s%=3600; const m=Math.floor(s/60); s%=60;
  return (neg?'-':'')+(h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s).padStart(2,'0'); }
function timerRemaining(t){ return t.running ? t.endAt - Date.now() : t.remaining*1000; }
/* Pre-service countdown. mode 'time' counts to a time of day; mode 'mins' counts from when it goes live (endAt). */
function cdTarget(cd){
  if (!cd || cd.mode !== 'time') return null;
  const [h, m] = String(cd.time || '').split(':').map(Number); if (isNaN(h)) return null;
  const d = new Date(); d.setHours(h, m || 0, 0, 0); return +d;
}
function cdState(cd){
  const end = cd.endAt ?? cdTarget(cd);
  if (end == null) return {text: fmtTime((+cd.mins || 0) * 60000), done: false};
  const r = end - Date.now();
  if (r > 0) return {text: fmtTime(Math.ceil(r / 1000) * 1000), done: false};
  return cd.atZero === 'end' && cd.endText ? {text: cd.endText, done: true, msg: true} : {text: '0:00', done: true};
}
const cdText = cd => cdState(cd).text;
/* YouTube's own embedded player (youtube-nocookie.com), controlled with its postMessage API. */
const ytEmbedURL = (y, mute) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(y.vid)}?` + new URLSearchParams({autoplay: 1, controls: 0, rel: 0, playsinline: 1,
  iv_load_policy: 3, disablekb: 1, fs: 0, enablejsapi: 1, ...(+y.start ? {start: Math.floor(y.start)} : {}), ...(+y.end ? {end: Math.floor(y.end)} : {}), ...(mute ? {mute: 1} : {})});
const ytThumb = (vid, q = 'hqdefault') => `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/${q}.jpg`;
function ytPost(f, msg){ try { f.contentWindow && f.contentWindow.postMessage(JSON.stringify(msg), '*'); } catch {} }
// text shadow and outline: defaults give the original look (soft black shadow, 5px black outline)
function hexA(hex, a){ const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const n = m ? parseInt(m[1], 16) : 0; return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${Math.max(0, Math.min(1, a))})`; }
function textShadowCss(th){ const c = th.shColor || '#000000', op = (+(th.shOp ?? 85)) / 100, blur = +(th.shBlur ?? 18), dist = +(th.shDist ?? 4);
  return `0 ${dist}px ${blur}px ${hexA(c, op)}, 0 ${dist / 2}px ${Math.max(2, blur / 4.5)}px ${hexA(c, op + .05)}`; }
function clockStr(){ return new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'}); }

