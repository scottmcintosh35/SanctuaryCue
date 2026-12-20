"use strict";
/* --- Screen layouts (1.38): what each element shows, from the live state. -----------------------------------------
   slBind(e, S, ctx) reads the state a screen already has (S: from screenState for audience and livestream outputs,
   or the confidence monitor's state with its private part) and returns {key, text | html | lt | notes | media…}.
   Nothing is copied into the layout: an element is a binding, the data stays in the live state.
   Privacy: the two private types answer only when ctx.allowPrivate (set only by runStageDisplay, in a window the main
   process sent the private part to) and ctx.kind === 'confidence'; anywhere else they are empty whatever S holds.
   Speaker notes on a slide without words are likewise shown only with ctx.allowPrivate. No page access: unit tested. --- */
const SL_WORD_TYPES = new Set(['lyrics', 'scripture', 'scriptureRef', 'scriptureVersion', 'chords', 'nextSlide']);
function slTokens(t, S, ctx){
  const church = (S.logo && S.logo.text) || (S.bug && S.bug.text) || '';
  return String(t || '').replace(/\{(item|next|info|church|plan|date)\}/g, (_, k) => k === 'item' ? S.itemTitle || '' : k === 'next' ? S.nextTitle || ''
    : k === 'info' ? S.songInfo || '' : k === 'church' ? church : k === 'plan' ? (ctx.plan ? ctx.plan(S.plan) : '') : (ctx.date ? ctx.date() : ''));
}
// the words of a slide, as the foldback shows them (two Bibles side by side as two paragraphs; a countdown with its time)
function slSlideWords(sl, ctx){
  if (!sl) return '';
  if (sl.cd) return [sl.text, ctx.cdText ? ctx.cdText(sl.cd) : ''].filter(Boolean).join('\n');
  if (sl.text2) return `${sl.tr1 || ''}: ${sl.text}\n\n${sl.tr2 || ''}: ${sl.text2}`;
  return sl.text || '';
}
const slVersion = sl => { if (!sl) return ''; if (sl.text2) return [sl.tr1, sl.tr2].filter(Boolean).join(' · ');
  const m = /\(([^()]{1,40})\)\s*$/.exec(sl.ref || ''); return m ? m[1] : ''; };
function slCountdown(b, S, ctx){
  const now = ctx.now ? ctx.now() : Date.now(), fmt = ctx.fmtTime || (ms => String(Math.round(ms / 1000)));
  if (b.mode === 'slide') return S.slide && S.slide.cd && ctx.cdText ? ctx.cdText(S.slide.cd) : '';
  if (b.mode === 'time') { const [h, m] = String(b.time || '10:30').split(':').map(Number), d = new Date(now); d.setHours(h, m, 0, 0);
    const left = +d - now; return left > 0 ? fmt(Math.ceil(left / 1000) * 1000) : b.endText || fmt(0); }
  // the live timer: on an audience output only while it's shown there (the operator's "Show on output" and the
  // output's Timer layer, both in showOnOutput); a confidence monitor's own Timer switch removes S.timer. A livestream
  // never shows it (its showOnOutput is always off) unless the element asks for it (1.38.2: "Show the timer on
  // livestream outputs too") and the livestream's state allows it (t.onStream: not while Output off or Privacy Lock).
  const t = S.timer; if (!t) return '';
  if (ctx.kind !== 'confidence' && !t.showOnOutput && !(ctx.kind === 'stream' && b.onStream === true && t.onStream === true)) return '';
  return fmt(t.running ? t.endAt - now : (+t.remaining || 0) * 1000);
}
function slClock(st, ctx){
  const d = new Date(ctx.now ? ctx.now() : Date.now());
  return d.toLocaleTimeString([], {hour: st.format === '24' ? '2-digit' : 'numeric', minute: '2-digit', ...(st.seconds ? {second: '2-digit'} : {}), hour12: st.format !== '24'});
}
// ctx: {kind, allowPrivate, now, fmtTime, cdText, chordHTML, plan, date}
function slBind(e, S, ctx = {}){
  S = S || {}; const b = e.bind || {}, st = e.style || {}, sl = S.slide || null, priv = !!ctx.allowPrivate && ctx.kind === 'confidence';
  // Words off / Clear text empty the word elements on audience and livestream outputs; a confidence monitor keeps
  // showing the words, as the standard Foldback does (1.38.1)
  const words = ctx.kind === 'confidence' || (!S.clearText && !(S.theme && S.theme.hideText));
  const T = text => ({key: 't' + text, text});
  if (SL_WORD_TYPES.has(e.type) && !words) return T('');
  switch (e.type) {
    case 'lyrics': { if (!sl || (b.only === 'songs' && sl.ref)) return T('');
      const w = slSlideWords(sl, ctx); return T(w || (priv && typeof sl.notes === 'string' ? sl.notes : '')); }
    case 'scripture': return T(sl && sl.ref ? slSlideWords(sl, ctx) : '');
    case 'scriptureRef': return T(sl && sl.ref ? sl.ref : '');
    case 'scriptureVersion': return T(sl && (sl.ref || sl.text2) ? slVersion(sl) : '');
    case 'text': return T(slTokens(b.text, S, ctx));
    case 'countdown': return T(slCountdown(b, S, ctx));
    case 'clock': return T(slClock(st, ctx));
    case 'announcement': return T(b.live !== false && S.message ? S.message : b.text || '');
    case 'ticker': { const live = b.live !== false && S.ticker && S.ticker.text; return T(live ? S.ticker.text : b.text || ''); }
    case 'nextSlide': { const n = S.next; if (!n) return T(''); const w = n.cd ? slSlideWords(n, ctx) : n.text || `[${n.label || ''}]`;
      return T(b.label !== false && n.label && n.text ? `${n.label}\n${w}` : w); }
    case 'chords': { if (!sl) return T(''); if (sl.chords && ctx.chordHTML) return {key: 'h' + sl.chords, html: ctx.chordHTML(sl.chords)}; return T(slSlideWords(sl, ctx)); }
    case 'lowerThird': { const lt = S.lt && (S.lt.l1 || S.lt.l2) ? S.lt : null; return lt ? {key: 'l' + lt.l1 + '|' + lt.l2, lt: {l1: lt.l1 || '', l2: lt.l2 || ''}} : {key: 'l', lt: null}; }
    case 'logo': { const B = S.brand !== undefined ? S.brand || {} : S;   // S.brand: the output's logo (null: its Logo layer is off)
      const L = B.logo && (B.logo.mediaId || B.logo.text) ? B.logo : B.bug && (B.bug.mediaId || B.bug.text) ? B.bug : {};
      return {key: 'g' + (L.mediaId || '') + '|' + (L.text || ''), mediaId: L.mediaId || '', text: L.text || ''}; }
    case 'image': case 'video': return {key: 'm' + (b.mediaId || ''), mediaId: b.mediaId || ''};
    case 'camera': { const cv = S.cams && S.cams[b.cam]; return {key: 'c', cam: cv && !cv.black && (cv.dev || cv.layout) ? cv : null}; }
    case 'qr': return {key: 'q' + (b.text || ''), qr: b.text || ''};
    case 'sermonNotes': { const n = priv && S.notes && typeof S.notes.text === 'string' ? S.notes : null;
      return n ? {key: 'n' + n.text.length + '|' + n.text.slice(0, 64) + '|' + n.size + '|' + n.page, notes: {text: n.text, size: +n.size || 100, page: +n.page || 0}} : {key: 'n', notes: null}; }
    case 'stageMessage': return T(priv && typeof S.stageMsg === 'string' ? S.stageMsg : '');
    default: return {key: ''};
  }
}
// The largest font size from max down to min at which fits(size) is true (min if none fits): a binary search, so
// a long slide takes a handful of measurements, not one per pixel.
function slFitSize(fits, max, min){
  max = Math.max(1, Math.round(max)); min = Math.max(1, Math.min(max, Math.round(min)));
  if (fits(max)) return max;
  let lo = min, hi = max - 1;
  if (!fits(lo)) return min;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (fits(mid)) lo = mid; else hi = mid - 1; }
  return lo;
}
