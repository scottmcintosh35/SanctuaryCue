"use strict";
/* ------------------------------------------------------------------ */
/* OUTPUT / STREAM / STAGE DISPLAY windows (receivers)                 */
/* ------------------------------------------------------------------ */
function receiverMedia(){
  const cache = {}, waiting = {};
  function onMedia(id, blob){ if (!cache[id] && blob) cache[id] = URL.createObjectURL(blob); (waiting[id]||[]).forEach(r => r(cache[id] || null)); delete waiting[id]; }
  function forget(id){ if (cache[id]) { URL.revokeObjectURL(cache[id]); delete cache[id]; } }
  function mediaURL(id){
    if (!id) return Promise.resolve(null);
    if (cache[id]) return Promise.resolve(cache[id]);
    return new Promise(res => { (waiting[id] ||= []).push(res); rsend({type:'need', id}); setTimeout(() => { if (waiting[id]) { waiting[id].forEach(r=>r(null)); delete waiting[id]; } }, 8000); });
  }
  return {mediaURL, onMedia, forget};
}
function rsend(msg){ try { bc && bc.postMessage(msg); } catch {} try { window.opener && window.opener.postMessage(msg, '*'); } catch {} }
function listen(fn){
  if (VIEW === 'obs') {   // OBS Browser Source: the live slides arrive from SanctuaryCue's own small web server
    const q = new URLSearchParams(location.search), key = q.get('key');   // the OBS key (1.35); older addresses carry the PIN
    const es = new EventSource('/obs/events?' + (key ? 'key=' + encodeURIComponent(key) : 'pin=' + encodeURIComponent(q.get('pin') || '')));
    es.onmessage = e => { try { fn({type: 'live', live: JSON.parse(e.data)}); } catch {} };
    return;
  }
  bc && (bc.onmessage = e => fn(e.data));
  window.addEventListener('message', e => { if (okOrigin(e.origin) && e.data && e.data.type) fn(e.data); });
}

// What one screen shows, from the live state: the Output ('main'), Alternate ('alt'), Stream window ('stream') or OBS page ('obs').
// The Production window's monitors use it too, so they show exactly what the screens show.
function screenState(L, variant){
  const obs = variant === 'obs', stream = variant === 'stream' || obs, alt = variant === 'alt';
  // stream privacy: the livestream shows the privacy screen (the OBS page shows nothing); the room's screens carry on
  if (L.privacy && stream) return obs ? {transition: L.transition, bg: {kind: 'color', color: 'transparent'}, slide: null, timer: {showOnOutput: false}, logo: {}, bug: {}}
    : {aspect: '16:9', transition: L.transition, bg: L.privacy.bg, clearBg: false, slide: {text: L.privacy.text}, theme: L.privacy.theme, timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}};
  let S = L; const a = (S.screens && S.screens.alt) || {};
  const aspect = alt ? a.aspect : S.aspect;
  const key = obs ? 'transparent' : S.stream.key;
  if (S.outputOff) S = stream
    ? {transition: S.transition, bg: {kind:'color', color: key}, timer: {showOnOutput: false}, logo: {}, bug: {}}
    : {transition: S.transition, aspect, black: true, clearText: true, clearBg: true, timer: {showOnOutput: false}, logo: {}, bug: {}};
  else if (stream) S = {...S, aspect: '16:9', bg:{kind:'color', color: key}, clearBg:false, black:false, logo:{show:false},
    slide: S.black || !S.slide ? null : {...S.slide, foot: ''}, theme: S.stream.theme, timer: {...S.timer, showOnOutput:false}};
  else if (alt && S.altOwn) { const o = S.altOwn;
    S = {...S, aspect: o.aspect || aspect, slide: o.slide, theme: o.theme, bg: o.bg, clearText: false, clearBg: a.showBg === false, black: false, logo: {}, bug: {}, vid: {muted: true},
      message: a.showAlerts === false ? '' : S.message, ticker: a.showAlerts === false ? null : S.ticker, lt: a.showAlerts === false ? null : S.lt, timer: a.showTimer === false ? {...S.timer, showOnOutput: false} : S.timer}; }
  else if (alt) { const atb = S.altTheme && S.altTheme.bg && S.altTheme.bg.kind && S.altTheme.bg.kind !== 'none' && !(S.slide && S.slide.media) ? S.altTheme.bg : null;
    S = {...S, aspect, theme: S.altTheme || S.theme, bg: atb || S.bg, clearBg: S.clearBg || a.showBg === false,
      message: a.showAlerts === false ? '' : S.message, ticker: a.showAlerts === false ? null : S.ticker, lt: a.showAlerts === false ? null : S.lt, logo: a.showLogo === false ? {} : S.logo, bug: a.showLogo === false ? {} : S.bug,
      timer: a.showTimer === false ? {...S.timer, showOnOutput: false} : S.timer}; }
  // A live camera chosen for this screen goes behind the words. Black and Output off still win; the OBS page can't open cameras.
  // From the Production window: its transition (tr), a T-bar mix to the next camera, freeze, hold the last picture, and fade to black.
  const cv = obs ? null : L.cams && L.cams[alt ? 'alt' : stream ? 'stream' : 'main'];
  if (cv && !L.outputOff) {
    if (cv.black) S = stream ? {...S, bg: {kind: 'color', color: '#000000'}, clearBg: false, slide: null, lt: null, message: '', ticker: null, bgTr: cv.tr || null}
      : {...S, black: true};
    else if ((cv.dev || cv.layout) && !S.black) {
      const one = x => x.layout ? {kind: 'layout', ...x.layout} : {kind: 'camera', ...x.dev, frame: x.frame};
      const bg = {...one(cv), freeze: !!cv.freeze, hold: !!cv.hold, mix: cv.mix && (cv.mix.dev || cv.mix.layout) ? {src: one(cv.mix), a: cv.mix.a} : undefined};
      // a layout that shows the slide draws it (words and all) in its box, so the screen's own words step aside
      if (layUsesSlide(bg) || (bg.mix && layUsesSlide(bg.mix.src))) {
        const base = stream ? {...L, aspect: '16:9'} : S;
        bg.slide = {aspect: '16:9', slide: L.black ? null : base.slide, theme: base.theme, bg: base.bg, clearBg: base.clearBg, clearText: base.clearText, transition: base.transition, trMode: base.trMode,
          timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}};
        if (bg.mix) bg.mix.src = {...bg.mix.src, slide: bg.slide};
        S = {...S, clearText: true};
      }
      S = {...S, bg, clearBg: false, bgTr: cv.tr || null};
    }
  }
  return S;
}
function runOutput(variant){
  const obs = variant === 'obs', stream = variant === 'stream' || obs, alt = variant === 'alt';
  document.title = stream ? 'SanctuaryCue — Stream Overlay' : alt ? 'SanctuaryCue — Alternate Output' : 'SanctuaryCue — Output';
  document.body.className = obs ? 'out obs' : 'out';
  const hostEl = document.createElement('div'); document.body.appendChild(hostEl);
  const hint = document.createElement('div'); hint.className='outhint';
  hint.textContent = stream ? 'Stream overlay — capture this window in OBS / vMix and chroma-key the green' : 'Double-click (or press F) for full screen';
  document.body.appendChild(hint); setTimeout(() => hint.style.opacity = 0, 5000);
  const m = obs ? {mediaURL: () => Promise.resolve(null), onMedia(){}, forget(){}} : receiverMedia();
  let ytLast = 0, ytLastState;   // only the main Output plays YouTube sound and reports progress
  const onYt = variant === 'main' ? info => { const now = Date.now();
    if (info.playerState === ytLastState && !info.error && now - ytLast < 900) return; ytLast = now; ytLastState = info.playerState;
    rsend({type: 'ytInfo', info: {state: info.playerState ?? null, t: info.currentTime ?? null, d: info.duration ?? null, muted: info.muted ?? null, error: info.error ?? null}}); } : null;
  const st = createStage(hostEl, m.mediaURL, {yt: variant === 'main' ? 'play' : 'mute', onYt}); let ownNow = false;
  listen(d => {
    if (d.type === 'media') return m.onMedia(d.id, d.blob);
    if (d.type === 'forget') return m.forget(d.id);
    if (d.type === 'yt') return st.yt(d.func, d.args);
    if (d.type === 'vid') return alt && ownNow ? undefined : st.vid(d.cmd, d.val);   // the Output's video controls don't touch the Alternate output's own video
    if (d.type !== 'live') return;
    ownNow = !!(alt && d.live.altOwn);
    const S = screenState(d.live, variant);
    if (variant === 'stream') soundEngine(d.live.mix || null);   // the stream's sound mix plays and records here
    SND.recSize = d.live.recSize || '1080';   // the Output can be recorded too (picture only)   // the stream's sound mix plays and records here
    st.render(S);
  });
  const fs = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(()=>{});
  document.addEventListener('dblclick', fs);
  document.addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') fs(); else rsend({type:'key', key:e.key}); });
  rsend({type:'hello'});
}

function runStageDisplay(){
  const FB = new URLSearchParams(location.search).get('fb') === '2' ? 'foldback2' : 'foldback';
  document.title = FB === 'foldback2' ? 'SanctuaryCue — Foldback 2' : 'SanctuaryCue — Foldback';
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
  const drawNotes = () => { const n = S && S.notes, box = $('.sdnin'); document.body.classList.toggle('notes', !!n); if (!n) return;
    const key = n.text + '|' + n.size; if (key !== notesKey) { notesKey = key; document.body.style.setProperty('--ns', (+n.size || 100) / 100);
      box.innerHTML = n.text.split('\n').map(l => /^#+\s/.test(l) ? `<h4>${esc(l.replace(/^#+\s*/, ''))}</h4>` : esc(l) + '\n').join(''); }
    const ph = Math.max(1, box.clientHeight * 0.88), pages = Math.max(1, Math.ceil((box.scrollHeight - box.clientHeight) / ph) + 1), pg = Math.min(n.page || 0, pages - 1);
    box.scrollTop = pg * ph; $('.sdnpg').textContent = pages > 1 ? `${pg + 1} / ${pages}${pg < pages - 1 ? '  ▼ more' : ''}` : '';
    if (pages !== pagesSent && FB === 'foldback') { pagesSent = pages; rsend({type: 'notesPages', n: pages}); } };
  window.addEventListener('resize', () => { notesKey = ''; drawNotes(); });
  const tick = () => { $('.clk').textContent = clockStr();
    if (S && S.timer) { const r = timerRemaining(S.timer); $('.tm').textContent = fmtTime(r); $('.tm').classList.toggle('neg', r < 0); $('.tl').textContent = S.timer.label || ''; }
    if (S && S.slide && S.slide.cd) $('.cur').textContent = sdText(S.slide);
    const pe = $('.sdplan'), ps = S && curF && curF.plan !== false ? planState(S.plan) : null;
    pe.hidden = !ps; if (ps) { pe.className = 'sdplan' + (ps.left < 0 ? ' over' : ps.drift > 120 ? ' late' : '');
      pe.innerHTML = `<b>${leftText(ps.left)}</b>${ps.drift != null ? `<span>${driftText(ps.drift)}</span>` : ''}`; } };
  const sdText = sl => sl.cd ? [sl.text, cdText(sl.cd)].filter(Boolean).join('\n') : sl.text2 ? `${sl.tr1}: ${sl.text}\n\n${sl.tr2}: ${sl.text2}` : sl.text || sl.notes || '[' + (sl.yt ? 'YouTube: ' + (sl.ytTitle || '') : sl.label || 'Media') + ']';
  setInterval(tick, 250); tick();
  listen(d => { if (d.type === 'media') return md.onMedia(d.id, d.blob); if (d.type === 'forget') return md.forget(d.id); if (d.type === 'yt') return mir && mir.yt(d.func, d.args); if (d.type === 'vid') return mir && mir.vid(d.cmd, d.val); if (d.type !== 'live') return; S = d.live;
    const f = {layout:'current-next', clock:true, timer:true, labels:true, chords:true, keyInfo:true, scale:100, ...((S.screens && S.screens[FB]) || {})};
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
    const m = $('.sdmsg'); m.style.display = S.stageMsg ? '' : 'none'; m.textContent = S.stageMsg || ''; drawNotes(); tick(); });
  document.addEventListener('dblclick', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(()=>{}));
  rsend({type:'hello'});
}

