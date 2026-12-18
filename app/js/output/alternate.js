"use strict";
/* --- Alternate output with its own content: e.g. announcements in the lobby while the Output shows the sermon --- */
let altT = null;
function altShow(itemId, index = 0){
  if (!db.settings.screens.alt.enabled) return toast('Switch on the Alternate output in 🖥 Displays first');
  const it = findItem(itemId); if (!it) return; const n = slidesFor(it).length; if (!n) return toast('That item has no slides');
  index = ((index % n) + n) % n; const sl = slidesFor(it)[index];
  live.altOwn = {itemId, index, n: Date.now(), ...(sl.cd ? {cdEnd: sl.cd.mode === 'time' ? cdTarget(sl.cd) : Date.now() + sl.cd.mins * 60000} : {})};
  broadcast(); renderSlides();
  if (!screenOpen('alt') && anyScreenOpen()) toast('The Alternate output isn’t open: ▶ Screens or 🖥 Displays opens it');
  clearTimeout(altT); const plan = autoPlan(it, index);   // its own slide timer; on the Alternate output an item always starts again after the last slide
  if (plan) altT = setTimeout(() => { const a = live.altOwn; if (a && a.itemId === itemId && a.index === index) altShow(itemId, index + 1); }, plan.secs * 1000);
}
function altStep(d){ const a = live.altOwn; if (a) altShow(a.itemId, a.index + d); }
function altMirror(){ clearTimeout(altT); if (!live.altOwn) return; live.altOwn = null; broadcast(); renderSlides(); }
function altPayload(a = live.altOwn){
  const it = a && findItem(a.itemId); if (!it) return null;
  const slides = slidesFor(it), sl = slides[Math.min(a.index, slides.length - 1)]; if (!sl) return null;
  let bg = {kind: 'none'};
  if (sl.yt) bg = {kind: 'youtube', ...sl.yt, n: a.n};
  else if (sl.media) bg = {kind: sl.media.type, mediaId: sl.media.id, ...(sl.media.fit ? {fit: sl.media.fit} : {}), ...(sl.media.deck ? {deck: true} : {}), loop: true};
  else if (it.bgMediaId && mediaItem(it.bgMediaId)) { const m = mediaItem(it.bgMediaId); bg = {kind: m.type, mediaId: m.id, loop: true}; }
  else if (themeBg(it)) bg = {...themeBg(it)};
  return {slide: sl.media || sl.yt ? null : sl.cd ? {...sl, cd: {...sl.cd, endAt: a.cdEnd}} : sl, theme: itemTheme(it), bg, aspect: docOf(it)?.aspect || '', title: itemTitle(it), index: a.index, count: slides.length};
}
function renderAltBar(){
  const b = $('#altBar'); if (!b) return; const a = live.altOwn, it = a && findItem(a.itemId);
  if (!it || !db.settings.screens.alt.enabled) { b.hidden = true; if (a && !it) live.altOwn = null; return; }
  const n = slidesFor(it).length; b.hidden = false;
  b.innerHTML = `<span class="t" title="The Alternate output is showing its own item instead of a copy of the Output"><b>Alternate:</b> ${esc(itemTitle(it))}${n > 1 ? ` · ${a.index + 1} / ${n}` : ''}</span>
    ${n > 1 ? '<button class="sm" id="altP" title="Previous slide on the Alternate output">◀</button><button class="sm" id="altN" title="Next slide on the Alternate output">▶</button>' : ''}<button class="sm" id="altM" title="Show a copy of the Output on the Alternate output again">Copy the Output</button>`;
  if ($('#altP')) $('#altP').onclick = () => altStep(-1); if ($('#altN')) $('#altN').onclick = () => altStep(1); $('#altM').onclick = altMirror;
}


/* --- 1.37: the church's own outputs that show their own item (Lobby Announcements): one item from the schedule on a
   loop, each slide for its own slide timer or the output's "seconds a slide", whatever the service is showing. --- */
const OUT_OWN = {};   // output id -> {itemId, index, n, at}
function outOwnPayload(o){
  if (!o || o.source !== 'own' || !o.ownItem) return null;
  const it = findItem(o.ownItem); if (!it || !slidesFor(it).length) return null;
  let s = OUT_OWN[o.id]; if (!s || s.itemId !== o.ownItem) s = OUT_OWN[o.id] = {itemId: o.ownItem, index: 0, n: Date.now(), at: Date.now()};
  s.index %= slidesFor(it).length;
  return altPayload(s);
}
function outOwnTick(){
  let changed = false; const now = Date.now();
  for (const o of db.outputs || []) {
    const s = OUT_OWN[o.id]; if (!s || o.builtin || !o.enabled || o.source !== 'own' || s.itemId !== o.ownItem) continue;
    const it = findItem(s.itemId); if (!it) continue; const n = slidesFor(it).length; if (n < 2) continue;
    const plan = autoPlan(it, s.index), secs = plan && plan.secs ? plan.secs : o.ownSecs || 10;
    if (now - s.at >= secs * 1000) { s.index = (s.index + 1) % n; s.at = now; s.n = now; changed = true; }
  }
  if (changed) broadcast();
}
if (VIEW === 'control') setInterval(outOwnTick, 1000);
