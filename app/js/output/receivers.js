"use strict";
/* ------------------------------------------------------------------ */
/* OUTPUT / STREAM / STAGE DISPLAY windows (receivers)                 */
/* ------------------------------------------------------------------ */
function receiverMedia(){
  const cache = {}, waiting = {};
  function onMedia(id, blob){ if (!cache[id] && blob) { cache[id] = URL.createObjectURL(blob); urlTrim(cache, 120); } (waiting[id]||[]).forEach(r => r(cache[id] || null)); delete waiting[id]; }
  function forget(id){ if (cache[id]) { URL.revokeObjectURL(cache[id]); delete cache[id]; } }
  function mediaURL(id){
    if (!id) return Promise.resolve(null);
    if (cache[id]) return Promise.resolve(urlTouch(cache, id));
    return new Promise(res => { (waiting[id] ||= []).push(res); rsend({type:'need', id}); setTimeout(() => { if (waiting[id]) { waiting[id].forEach(r=>r(null)); delete waiting[id]; } }, 8000); });
  }
  return {mediaURL, onMedia, forget};
}
// The private part of the live state (1.37.1), kept from the moment the page starts: it may arrive before the first
// live state tells a window which kind of screen it is. Only confidence monitors' windows are ever sent it.
const PRIV = {now: null, subs: []};
if (typeof VIEW !== 'undefined' && VIEW !== 'control' && VIEW !== 'obs' && typeof host !== 'undefined' && host && host.onPrivate) host.onPrivate(p => { PRIV.now = p && typeof p === 'object' ? p : {}; PRIV.subs.forEach(f => f(PRIV.now)); });
function rsend(msg){ try { bc && bc.postMessage(msg); } catch {} try { window.opener && window.opener.postMessage(msg, '*'); } catch {} }
/* The OBS page's connection (1.46.1). The browser's own EventSource gives up for good when the server answers with an
   error (SanctuaryCue starting again, the overlay switched off for a moment, too many overlays), and never notices a
   connection that has gone quiet. So: one that has closed, or that nothing came over for OBS_QUIET ms (the server sends
   a ping every 5 s), is opened again, after 1, 2, 4 … at most 10 s. The picture stays as it is meanwhile; the first
   thing a new connection brings is the state as it is now. Each ping is answered, with the last state drawn, so
   SanctuaryCue knows whether this page is alive (not with a timer: OBS slows those of a hidden source). */
const OBS_QUIET = 16000;
function obsListen(auth, fn){
  let es = null, id = '', last = 0, seen = 0, wait = 1000, again = 0, pings = false;
  const open = () => { clearTimeout(again); again = 0; if (es) es.close(); seen = Date.now(); pings = false;
    const e = es = new EventSource('/obs/events?' + auth);
    e.addEventListener('hello', m => { if (es !== e) return; id = m.data; seen = Date.now(); wait = 1000; });
    e.addEventListener('ping', () => { if (es !== e) return; seen = Date.now(); pings = true; if (id) fetch(`/obs/alive?${auth}&c=${encodeURIComponent(id)}&n=${last}`, {cache: 'no-store'}).catch(() => {}); });
    e.onmessage = m => { if (es !== e) return; seen = Date.now(); let L = null; try { L = JSON.parse(m.data); } catch { return; } fn({type: 'live', live: L}); last = +m.lastEventId || last; };
    e.onerror = () => { if (es === e && e.readyState === 2) later(); }; };
  const later = () => { if (again) return; again = setTimeout(open, wait); wait = Math.min(10000, wait * 2); };
  setInterval(() => { if (!again && pings && Date.now() - seen > OBS_QUIET) { es.close(); later(); } }, 2000);
  window.addEventListener('online', () => { if (es.readyState !== 1) { wait = 1000; open(); } });
  open();
}
function listen(fn){
  if (VIEW === 'obs') {   // OBS Browser Source: the live slides arrive from SanctuaryCue's own small web server
    const q = new URLSearchParams(location.search), key = q.get('key');   // the OBS key (1.35); older addresses carry the PIN
    const q2 = key ? 'key=' + encodeURIComponent(key) : 'pin=' + encodeURIComponent(q.get('pin') || '');
    obsListen(q2, fn); return;
  }
  bc && (bc.onmessage = e => fn(e.data));
  window.addEventListener('message', e => { if (okOrigin(e.origin) && e.data && e.data.type) fn(e.data); });
}

// What one screen shows, from the live state: the Output ('main'), Alternate ('alt'), Stream window ('stream') or OBS page ('obs').
// The Production window's monitors use it too, so they show exactly what the screens show.
// 1.37: 'custom' is one of the church's own outputs, drawn from its settings `oc` (outRender in outputs.js, sent in
// L.outs): an audience output is drawn the way the Alternate output is (with its own theme, aspect ratio, layers and
// camera), a livestream output the way the Stream window is (so Privacy Lock covers it). The four screens are unchanged.
// 1.37.1, the documented precedence for the church's own outputs (USER-GUIDE.md "Output settings: which wins"):
//   size:   a custom size (W×H) > the output's aspect ratio > its own item's aspect (an "own" output) > the live item's
//           aspect > the Output's aspect; a livestream output with none of these is 16:9 (its privacy screen too)
//   theme:  the output's theme > its own item's theme (an "own" output) > the live item's theme; a livestream output
//           without a theme of its own uses the Stream theme
//   layers: Words off removes the words everywhere on it, also inside a camera layout's slide box; Backgrounds off
//           removes backgrounds and the output theme's background; the camera layer has its own setting ("No camera"
//           turns it off) and is not turned off by Backgrounds off; Black and Output off always win
//   video:  the Output's video controls (play, pause, seek) reach an output only while it shows the same video as the
//           Output; an output showing its own item or its own theme's video keeps playing on its own
// Full service (db.settings.streamFull): the Stream window shows the room's whole picture (backgrounds, pictures, videos,
// designed slides, logo, timer) in the room's look and shape, instead of the words over the key colour. Privacy covers
// it as before; Output off is black, not the key colour. A camera, camera layout or fade to black chosen for the
// Stream window still wins and is drawn as before. The OBS page and livestream outputs don't have it.
function streamFull(L){ const c = L.cams && L.cams.stream; return !!(L.stream && L.stream.full) && !(c && (c.dev || c.layout || c.black)); }
// 1.41: screenBase() makes the picture; for a livestream picture sgApply() (stream-graphics.js) then adds the livestream's own
// graphics, or covers it with the livestream-only black or a livestream screen. Privacy is decided first and is never covered.
function screenState(L, variant, oc){ return sgApply(screenBase(L, variant, oc), L, variant, oc); }
function screenBase(L, variant, oc){
  const custom = variant === 'custom';
  if (custom && !oc) return {transition: 0, black: true, clearText: true, clearBg: true, timer: {showOnOutput: false}, logo: {}, bug: {}};
  const obs = variant === 'obs', stream = variant === 'stream' || obs || (custom && oc.kind === 'stream'), alt = variant === 'alt' || (custom && !stream);
  // stream privacy: the livestream shows the privacy screen (the see-through OBS page shows nothing, the full-service one the
  // privacy screen too, or it would uncover what lies under it in OBS); the room's screens carry on
  if (L.privacy && stream) return obs && !L.obsFull ? {transition: L.transition, bg: {kind: 'color', color: 'transparent'}, slide: null, timer: {showOnOutput: false}, logo: {}, bug: {}}
    : {aspect: (custom && oc.aspect) || '16:9', transition: L.transition, bg: L.privacy.bg, clearBg: false, slide: {text: L.privacy.text}, theme: L.privacy.theme, timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}};
  if (variant === 'stream' && L.stream.full && L.outputOff) return {transition: L.transition, aspect: L.aspect, black: true, clearText: true, clearBg: true, timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}};
  if (variant === 'stream' && streamFull(L)) return {...L, notes: null, stageMsg: '', vid: {...L.vid, muted: true}};
  // 1.41: the OBS Browser Source can show the full service too (L.obsFull). A camera on the livestream can't be opened
  // inside OBS: then the page is see-through with the words, over the camera OBS itself has.
  if (obs && L.obsFull && !L.camOn) return L.outputOff ? {transition: L.transition, aspect: L.aspect, black: true, clearText: true, clearBg: true, timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}}
    : {...L, notes: null, stageMsg: '', vid: {...L.vid, muted: true}};
  let S = L; const ly = custom ? oc.layers || {} : null;
  const a = custom ? {showBg: ly.bg !== false, showAlerts: ly.alerts !== false, showLogo: ly.logo !== false, showTimer: ly.timer !== false} : (S.screens && S.screens.alt) || {};
  const own = custom ? oc.own : S.altOwn, altTheme = custom ? oc.theme : S.altTheme;
  const aspect = custom ? oc.aspect || (stream ? '16:9' : S.aspect) : alt ? a.aspect : S.aspect;
  const key = obs ? 'transparent' : S.stream.key;
  if (S.outputOff) S = stream
    ? {transition: S.transition, bg: {kind:'color', color: key}, timer: {showOnOutput: false}, logo: {}, bug: {}}
    : {transition: S.transition, aspect, black: true, clearText: true, clearBg: true, timer: {showOnOutput: false}, logo: {}, bug: {}};
  else if (stream) S = {...S, aspect: custom ? aspect : '16:9', bg:{kind:'color', color: key}, clearBg:false, black:false, logo:{show:false},
    slide: S.black || !S.slide ? null : {...S.slide, foot: '', vis: undefined}, theme: (custom && oc.theme) || S.stream.theme, timer: {...S.timer, showOnOutput:false, onStream: true}};   // onStream: only a layout's timer that asks for it (1.38.2); a visual slide's words only (1.39)
  else if (alt && own) { const o = own;
    S = {...S, aspect: custom ? oc.aspect || o.aspect || aspect : o.aspect || aspect, slide: o.slide, theme: (custom && oc.theme) || o.theme, bg: o.bg, clearText: false, clearBg: a.showBg === false, black: false, logo: {}, bug: {}, vid: {muted: true},
      message: a.showAlerts === false ? '' : S.message, ticker: a.showAlerts === false ? null : S.ticker, lt: a.showAlerts === false ? null : S.lt, timer: a.showTimer === false ? {...S.timer, showOnOutput: false} : S.timer}; }
  else if (alt) { const atb = altTheme && altTheme.bg && altTheme.bg.kind && altTheme.bg.kind !== 'none' && !(S.slide && S.slide.media) ? altTheme.bg : null;
    S = {...S, aspect, theme: altTheme || S.theme, bg: atb || S.bg, clearBg: S.clearBg || a.showBg === false,
      message: a.showAlerts === false ? '' : S.message, ticker: a.showAlerts === false ? null : S.ticker, lt: a.showAlerts === false ? null : S.lt, logo: a.showLogo === false ? {} : S.logo, bug: a.showLogo === false ? {} : S.bug,
      timer: a.showTimer === false ? {...S.timer, showOnOutput: false} : S.timer}; }
  // A live camera chosen for this screen goes behind the words. Black and Output off still win; the OBS page can't open cameras.
  // From the Production window: its transition (tr), a T-bar mix to the next camera, freeze, hold the last picture, and fade to black.
  // an output without words (a nursery screen: alerts over the background) keeps everything else
  if (custom && ly.slide === false && !L.outputOff) S = {...S, clearText: true};
  // the platform's private parts never reach an audience or livestream output's picture, not even as unused data
  if (custom) S = {...S, notes: null, stageMsg: ''};
  const camKey = custom ? oc.camera : alt ? 'alt' : stream ? 'stream' : 'main';
  const cv = obs || camKey === 'none' ? null : L.cams && L.cams[camKey];
  if (cv && !L.outputOff) {
    if (cv.black) S = stream ? {...S, bg: {kind: 'color', color: '#000000'}, clearBg: false, slide: null, lt: null, message: '', ticker: null, bgTr: cv.tr || null}
      : {...S, black: true};
    // 1.46.3: the livestream's camera stopped and nothing took its place. Words over the standby screen's background, not
    // over the key colour: a picture with a camera in it is captured as it is, so the green would go out to everyone
    else if (cv.plain) S = stream ? {...S, bg: cv.plain, clearBg: false, bgTr: cv.tr || null} : S;
    else if ((cv.dev || cv.layout) && !S.black) {
      const one = x => x.layout ? {kind: 'layout', ...x.layout} : {kind: 'camera', ...x.dev, frame: x.frame};
      const bg = {...one(cv), freeze: !!cv.freeze, hold: !!cv.hold, mix: cv.mix && (cv.mix.dev || cv.mix.layout) ? {src: one(cv.mix), a: cv.mix.a} : undefined};
      // a layout that shows the slide draws it (words and all) in its box, so the screen's own words step aside
      if (layUsesSlide(bg) || (bg.mix && layUsesSlide(bg.mix.src))) {
        const base = stream ? {...L, aspect: '16:9'} : S;
        bg.slide = {aspect: '16:9', slide: L.black || (custom && ly.slide === false) ? null : base.slide, theme: base.theme, bg: base.bg, clearBg: base.clearBg, clearText: base.clearText, transition: base.transition, trMode: base.trMode,
          timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}};
        if (bg.mix) bg.mix.src = {...bg.mix.src, slide: bg.slide};
        S = {...S, clearText: true};
      }
      S = {...S, bg, clearBg: false, bgTr: cv.tr || null};
    }
  }
  return S;
}
// A window the main process opened for one output (1.37): index.html?view=out&id=… One of the church's own outputs, or
// a copy of a built-in one on another display of its group (&copy=1: never plays sound, never reports to the console).
// Does a screen show the same video as the live state (so the Output's video controls apply to it)?
const sameVideo = (a, b) => !!a && !!b && a.kind === 'video' && b.kind === 'video' && a.mediaId === b.mediaId;
function runOutputById(id){
  const copy = new URLSearchParams(location.search).get('copy') === '1';
  if (id === 'main' || id === 'alt') return runOutput(id === 'main' ? 'main' : 'alt', '', copy);
  if (id === 'fb1' || id === 'fb2') return runStageDisplay('', id === 'fb2' ? 'foldback2' : 'foldback', copy);
  // the church's own: which renderer depends on its kind, known when the first live state arrives
  let started = false;
  const first = d => { if (started || !d || d.type !== 'live') return; started = true; bc && bc.removeEventListener('message', firstMsg);
    const oc = d.live.outs && d.live.outs[id];
    if (oc && oc.kind === 'confidence') runStageDisplay(id, '', copy, d); else runOutput('custom', id, copy, d); };
  const firstMsg = e => first(e.data);
  document.body.className = 'out'; document.title = 'SanctuaryCue — Output';
  bc && bc.addEventListener('message', firstMsg); rsend({type: 'hello'});
}
// The OBS page's pictures and videos (1.41): from SanctuaryCue's own small web server, which gives only what the livestream shows now.
const obsMediaURL = id => { const k = new URLSearchParams(location.search).get('key'); return Promise.resolve(id && k ? `/obs/media/${encodeURIComponent(id)}?key=${encodeURIComponent(k)}` : null); };
function runOutput(variant, outId = '', copy = false, firstLive = null){
  const custom = variant === 'custom';
  const obs = variant === 'obs', stream = variant === 'stream' || obs, alt = variant === 'alt';
  document.title = custom ? 'SanctuaryCue — Output' : stream ? 'SanctuaryCue — Stream Overlay' : alt ? 'SanctuaryCue — Alternate Output' : 'SanctuaryCue — Output';
  document.body.className = obs ? 'out obs' : 'out';
  const hostEl = document.createElement('div'); document.body.appendChild(hostEl);
  const hint = document.createElement('div'); hint.className='outhint';
  const hintText = full => { const t = !stream || custom ? 'Double-click (or press F) for full screen' : full ? 'Full service — capture this window in OBS / vMix as it is (no green to key out)' : 'Stream overlay — capture this window in OBS / vMix and chroma-key the green'; if (hint.textContent !== t) hint.textContent = t; };
  hintText(false);
  document.body.appendChild(hint); setTimeout(() => hint.style.opacity = 0, 5000);
  const m = obs ? {mediaURL: obsMediaURL, onMedia(){}, forget(){}} : receiverMedia();
  let ytLast = 0, ytLastState;   // only the main Output plays YouTube sound and reports progress
  const onYt = variant === 'main' && !copy ? info => { const now = Date.now();
    if (info.playerState === ytLastState && !info.error && now - ytLast < 900) return; ytLast = now; ytLastState = info.playerState;
    rsend({type: 'ytInfo', info: {state: info.playerState ?? null, t: info.currentTime ?? null, d: info.duration ?? null, muted: info.muted ?? null, error: info.error ?? null}}); } : null;
  const st = createStage(hostEl, m.mediaURL, {yt: variant === 'main' && !copy ? 'play' : 'mute', onYt}); let ownNow = false, kindNow = '', followsLive = true;
  // 1.38: a screen layout chosen for this output (L.lays, published versions only). The Stream window and the OBS
  // page have none. Privacy Lock removes it (its cameras and videos are let go); Black and Output off hide it, also on
  // an output showing its own item (1.38.1: the global Black covers every audience layout, as documented).
  let lv = null, obsVid = {paused: false, n: null};
  const layId = variant === 'main' ? 'main' : alt ? 'alt' : custom ? outId : '';
  const onMsg = d => {
    if (d.type === 'media') return m.onMedia(d.id, d.blob);
    if (d.type === 'forget') return m.forget(d.id);
    if (d.type === 'mixTest') return variant === 'stream' && sndTest(d.secs);
    if (d.type === 'yt') return st.yt(d.func, d.args);
    // the Output's video controls reach this screen only while it shows the same video as the Output (1.37.1): not an
    // Alternate or own output's own item, nor an output theme's own background video
    if (d.type === 'vid') return followsLive ? st.vid(d.cmd, d.val) : undefined;
    if (d.type !== 'live') return;
    if (obs) { const v = d.live.vid || {}, sk = v.seek || null;   // 1.41: pause, play and jumps reach the full-service page in the live state itself
      setTimeout(() => { if (v.paused !== obsVid.paused) st.vid(v.paused ? 'pause' : 'play'); if (sk && sk.n !== obsVid.n) st.vid('seek', sk.t); obsVid = {paused: !!v.paused, n: sk && sk.n}; }, 0); }
    const oc = custom ? (d.live.outs && d.live.outs[outId]) || null : null;
    if (custom) {   // the church's own output: its name in the title; changed into a confidence monitor, it starts again as one
      if (oc && oc.kind === 'confidence') return location.reload();
      if (oc && kindNow !== oc.kind + oc.name) { kindNow = oc.kind + oc.name; document.title = 'SanctuaryCue — ' + oc.name; }
    }
    ownNow = !!(custom ? oc && oc.own : alt && d.live.altOwn);
    const S = screenState(d.live, variant, oc);
    if (!obs) camWarm(d.live.privacy && (stream || (oc && oc.kind === 'stream')) ? [] : (d.live.warm || {})[custom ? oc && oc.camera : variant]);   // 1.46.3: the next camera, already running
    followsLive = !ownNow && sameVideo(S.bg, d.live.bg);
    if (variant === 'stream') hintText(!!d.live.stream.full);
    if (variant === 'stream') soundEngine(d.live.mix || null);   // the stream's sound mix plays and records here
    SND.recSize = d.live.recSize || '1080';   // the Output can be recorded too (picture only)   // the stream's sound mix plays and records here
    const lay = layId ? slLayoutFor(d.live, layId) : null, isStream = stream || !!(custom && oc && oc.kind === 'stream');
    if (lay && isStream && (d.live.privacy || sgCovers(d.live))) { if (lv) { lv.destroy(); lv = null; } return st.render(S); }   // Privacy Lock wins over every element; so do the livestream's black and its screens (1.41)
    if (!lay) { if (lv) { lv.destroy(); lv = null; } return st.render(S); }
    const covered = slCovered(S, d.live, isStream);
    st.render(covered ? (isStream ? S : {...S, black: true}) : slUnderLayout(S, lay, isStream));
    lv ||= createLayoutView(document.body, {mediaURL: m.mediaURL, kind: isStream ? 'stream' : 'audience', plan: slPlanText});
    lv.el.hidden = covered; if (!covered) lv.render(lay, slLayoutState(S, d.live, variant, oc));
  };
  listen(onMsg);
  if (firstLive) onMsg(firstLive);
  const fs = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(()=>{});
  document.addEventListener('dblclick', fs);
  document.addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') fs(); else rsend({type:'key', key:e.key}); });
  rsend({type:'hello'});
}

// A confidence screen: Foldback, Foldback 2, or (1.37) one of the church's own confidence outputs (outId), whose
// settings come in the live state (L.outs[outId].fb). Sermon notes and stage messages each have a switch (notes,
// stageMsg): a choir monitor can leave the preacher's notes off. The two Foldbacks keep showing both, as before.
function runStageDisplay(outId = '', role = '', copy = false, firstLive = null){
  const FB = outId ? 'out' : role || (new URLSearchParams(location.search).get('fb') === '2' ? 'foldback2' : 'foldback');
  document.title = outId ? 'SanctuaryCue — Output' : FB === 'foldback2' ? 'SanctuaryCue — Foldback 2' : 'SanctuaryCue — Foldback';
  document.body.className = 'sd';
  const STD = `<div class="sdgrid">
    <div class="sdtop"><span class="clk"></span><span class="sdoff" hidden>OUTPUT OFF</span><span class="sdkey"></span><span class="sdplan"></span><span class="tl" style="font-size:2.6vh;color:#888"></span><span class="tm"></span></div>
    <div class="sdmid"><div class="sdmir"></div><div class="sdcur"><span class="sdlab cl">Current</span><div class="cur"></div></div><div class="sdnotes"><div class="sdnin"></div><div class="sdnpg"></div></div></div>
    <div><div class="sdmsg" style="display:none"></div><div class="sdnext" style="margin-top:1.5vh"><span class="sdlab nl">Next</span><div class="nxt"></div></div></div></div>`;
  // your own layout: boxes placed in % of the screen, each holding one part; parts not placed are kept out of sight
  const PART = {current: '<div class="sdcur"><span class="sdlab cl">Current</span><div class="cur"></div></div>', next: '<div class="sdnext"><span class="sdlab nl">Next</span><div class="nxt"></div></div>',
    clock: '<span class="clk"></span>', timer: '<span class="tl"></span><span class="tm"></span>', message: '<div class="sdmsg" style="display:none"></div>',
    notes: '<div class="sdnotes"><div class="sdnin"></div><div class="sdnpg"></div></div>', mirror: '<div class="sdmir"></div>', info: '<span class="sdkey"></span>', plan: '<span class="sdplan"></span>'};
  const build = f => { const boxes = f.layout === 'custom' ? (f.boxes || []).filter(b => PART[b.k]) : null;
    if (!boxes) return document.body.innerHTML = STD;
    const used = new Set(boxes.map(b => b.k));
    document.body.innerHTML = boxes.map(b => `<div class="cbox cb-${b.k}" style="left:${+b.x}%;top:${+b.y}%;width:${+b.w}%;height:${+b.h}%;--bs:${(+b.fs || 100) / 100}">${PART[b.k]}</div>`).join('')
      + `<div class="cboff"><span class="sdoff" hidden>OUTPUT OFF</span></div><div hidden>${Object.keys(PART).filter(k => !used.has(k)).map(k => PART[k]).join('')}</div>`; };
  build({}); let layoutSig = 'std';
  let S = null, mir = null, notesKey = '', pagesSent = -1, curF = null; const md = receiverMedia();
  // sermon notes: shown a page at a time; the page count goes back to the control window
  const drawNotes = () => { const n = S && curF && curF.notes !== false && S.notes, box = $('.sdnin'); document.body.classList.toggle('notes', !!n); if (!n) return;
    const key = n.text + '|' + n.size; if (key !== notesKey) { notesKey = key; document.body.style.setProperty('--ns', (+n.size || 100) / 100);
      box.innerHTML = n.text.split('\n').map(l => /^#+\s/.test(l) ? `<h4>${esc(l.replace(/^#+\s*/, ''))}</h4>` : esc(l) + '\n').join(''); }
    const ph = Math.max(1, box.clientHeight * 0.88), pages = Math.max(1, Math.ceil((box.scrollHeight - box.clientHeight) / ph) + 1), pg = Math.min(n.page || 0, pages - 1);
    box.scrollTop = pg * ph; $('.sdnpg').textContent = pages > 1 ? `${pg + 1} / ${pages}${pg < pages - 1 ? '  ▼ more' : ''}` : '';
    if (pages !== pagesSent && FB === 'foldback' && !copy && !lv) { pagesSent = pages; rsend({type: 'notesPages', n: pages}); } };
  window.addEventListener('resize', () => { notesKey = ''; drawNotes(); });
  const tick = () => { $('.clk').textContent = clockStr();
    if (S && S.timer) { const r = timerRemaining(S.timer); $('.tm').textContent = fmtTime(r); $('.tm').classList.toggle('neg', r < 0); $('.tl').textContent = S.timer.label || ''; }
    if (S && S.slide && S.slide.cd) $('.cur').textContent = sdText(S.slide);
    const pe = $('.sdplan'), ps = S && curF && curF.plan !== false ? planState(S.plan) : null;
    pe.hidden = !ps; if (ps) { pe.className = 'sdplan' + (ps.left < 0 ? ' over' : ps.drift > 120 ? ' late' : '');
      pe.innerHTML = `<b>${leftText(ps.left)}</b>${ps.drift != null ? `<span>${driftText(ps.drift)}</span>` : ''}`; } };
  const sdText = sl => sl.cd ? [sl.text, cdText(sl.cd)].filter(Boolean).join('\n') : sl.text2 ? `${sl.tr1}: ${sl.text}\n\n${sl.tr2}: ${sl.text2}` : sl.text || sl.notes || '[' + (sl.yt ? 'YouTube: ' + (sl.ytTitle || '') : sl.label || 'Media') + ']';
  setInterval(tick, 250); tick();
  let named = '';
  // 1.37.1: the live state arrives without sermon notes, stage messages or speaker notes; the main process sends this
  // confidence monitor its own private part separately (only what its switches allow). The speaker notes are used
  // only for the slide they belong to (pk), as the two arrive by different ways.
  let priv = {notes: null, stageMsg: '', slideNotes: '', nextNotes: '', pk: ''}, lastLive = null;
  // 1.38: a screen layout for this confidence monitor. Only here may its private elements (sermon notes, stage
  // messages) draw, from `priv`: the part the main process sent this window because it may be seen where it is.
  let lv = null; const layId = outId || (FB === 'foldback2' ? 'fb2' : 'fb1');
  const withPrivate = L => { const same = priv.pk && priv.pk === L.pk;
    return {...L, notes: priv.notes || null, stageMsg: priv.stageMsg || '',
      slide: L.slide && same && priv.slideNotes ? {...L.slide, notes: priv.slideNotes} : L.slide, next: L.next && same && priv.nextNotes ? {...L.next, notes: priv.nextNotes} : L.next}; };
  if (PRIV.now) priv = PRIV.now;
  PRIV.subs.push(p => { priv = p; if (lastLive) onMsg(lastLive); });
  const onMsg = d => { if (d.type === 'media') return md.onMedia(d.id, d.blob); if (d.type === 'forget') return md.forget(d.id); if (d.type === 'yt') return mir && mir.yt(d.func, d.args); if (d.type === 'vid') return mir && mir.vid(d.cmd, d.val); if (d.type !== 'live') return; lastLive = d; S = withPrivate(d.live);
    const oc = outId ? (S.outs && S.outs[outId]) || null : null;
    if (outId) {   // the church's own: hidden while switched off; changed into another kind, it starts again as that
      if (oc && oc.kind !== 'confidence') return location.reload();
      document.body.style.visibility = oc ? '' : 'hidden'; if (!oc) return;
      if (named !== oc.name) { named = oc.name; document.title = 'SanctuaryCue — ' + oc.name; }
    }
    const f = {layout:'current-next', clock:true, timer:true, labels:true, chords:true, keyInfo:true, scale:100, ...((outId ? oc.fb : S.screens && S.screens[FB]) || {})};
    curF = f; const sig = f.layout === 'custom' ? JSON.stringify(f.boxes || []) : 'std';
    if (sig !== layoutSig) { layoutSig = sig; build(f); mir = null; notesKey = ''; document.body.classList.toggle('custom', sig !== 'std'); }
    $('.sdkey').textContent = f.keyInfo && S.songInfo ? S.songInfo : '';
    const B = document.body; B.dataset.layout = f.layout; B.classList.toggle('noclock', !f.clock); B.classList.toggle('notimer', !f.timer);
    B.style.setProperty('--fs', (+f.scale || 100) / 100); $('.sdoff').hidden = !S.outputOff;
    $('.cl').textContent = f.labels && S.slide ? [S.itemTitle, S.slide.label].filter(Boolean).join(' · ') || 'Current' : 'Current';
    $('.nl').textContent = f.labels && S.next ? ['Next', S.nextTitle !== S.itemTitle ? S.nextTitle : '', S.next.label].filter(Boolean).join(' · ') : 'Next';
    if (f.layout === 'mirror' || (f.layout === 'custom' && (f.boxes || []).some(b => b.k === 'mirror'))) { mir ||= createStage($('.sdmir'), md.mediaURL, {yt: 'mute'});
      mir.render(S.outputOff ? {aspect: S.aspect, black: true, clearText: true, clearBg: true, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}}
        : {...S, timer: {...S.timer, showOnOutput: false}}); }
    if (f.chords && S.slide && S.slide.chords) { $('.cur').innerHTML = chordHTML(S.slide.chords); $('.cur').classList.add('chd'); }
    else { $('.cur').classList.remove('chd'); $('.cur').textContent = S.slide ? sdText(S.slide) : '—'; }
    if (f.chords && S.next && S.next.chords) { $('.nxt').innerHTML = chordHTML(S.next.chords); $('.nxt').classList.add('chd'); }
    else { $('.nxt').classList.remove('chd'); $('.nxt').textContent = S.next ? (S.next.cd ? sdText(S.next) : S.next.text || '[' + (S.next.label||'') + ']') : '— end —'; }
    const sm = f.stageMsg !== false ? S.stageMsg : '';
    const m = $('.sdmsg'); m.style.display = sm ? '' : 'none'; m.textContent = sm || ''; drawNotes(); tick();
    const lay = slLayoutFor(S, layId);
    if (lv && (!lay || !lv.el.isConnected)) { lv.destroy(); lv = null; }
    document.body.classList.toggle('haslay', !!lay);
    if (lay) { lv ||= createLayoutView(document.body, {mediaURL: md.mediaURL, kind: 'confidence', allowPrivate: true, plan: slPlanText,
      onNotesPages: FB === 'foldback' && !copy ? n => rsend({type: 'notesPages', n}) : null});
      lv.render(lay, {...S, notes: f.notes !== false ? S.notes : null, stageMsg: sm || '', timer: f.timer ? S.timer : null, brand: {logo: S.logo, bug: S.bug}}); } };
  listen(onMsg);
  if (firstLive) onMsg(firstLive);
  document.addEventListener('dblclick', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(()=>{}));
  rsend({type:'hello'});
}
// 1.38: the published layout an output uses, from the live state (null: the output draws itself as before).
function slLayoutFor(L, id){ const r = L && L.lays; const k = r && r.byOut && r.byOut[id]; const l = k && r.defs && r.defs[k];
  return l && l.canvas && Array.isArray(l.elements) ? l : null; }
// 1.38.1: is an output's layout covered? Output off covers every output's; on an audience output, Black (the global
// one, also over an output showing its own item, and a camera's black) covers it. A livestream output keeps its
// layout on Black (its words go, as the Stream window's do); Privacy Lock replaces it before this is asked.
function slCovered(S, live, stream){ return !!(live.outputOff || (!stream && (S.black || live.black))); }
// 1.38.1: the state a layout's elements read: the screen's, plus the church's logo for logo elements unless the
// output's Logo layer is off (an output showing its own item, or a livestream output, has no logo in its own
// rendering but its layout's logo element still shows it).
function slLayoutState(S, live, variant, oc){
  const a = variant === 'custom' ? {showLogo: !(oc && oc.layers && oc.layers.logo === false)} : variant === 'alt' ? (live.screens && live.screens.alt) || {} : {};
  return {...S, brand: a.showLogo === false ? null : {logo: live.logo, bug: live.bug}};
}
// What the screen's own stage draws under a layout: the live background (theme, item, camera layer) when the layout's
// background is 'live', else nothing (the layout draws its own); never the words, alerts, logo or timer, which are the
// layout's elements now. A livestream output keeps its key colour.
function slUnderLayout(S, lay, stream){
  const base = {...S, slide: null, clearText: true, lt: null, message: '', ticker: null, logo: {}, bug: {}, timer: {...(S.timer || {}), showOnOutput: false}};
  return stream || lay.background.kind === 'live' ? base : {...base, clearBg: true, bgTr: null};
}
const slPlanText = p => { try { const ps = planState(p); return ps ? leftText(ps.left) + (ps.drift != null ? ' · ' + driftText(ps.drift) : '') : ''; } catch { return ''; } };
