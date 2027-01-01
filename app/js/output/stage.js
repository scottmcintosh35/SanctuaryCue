"use strict";
/* ------------------------------------------------------------------ */
/* Shared stage renderer (Output, Stream overlay, operator previews)   */
/* ------------------------------------------------------------------ */
// A theme's text box: its colour (default black) at its strength (default 55%)
function boxBg(th){ const h = /^#[0-9a-f]{6}$/i.test(th.boxColor || '') ? th.boxColor : '#000000', o = Math.max(0, Math.min(100, +(th.boxOp ?? 55))) / 100;
  return `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${o})`; }
// The Scripture reference ("John 3:16 (KJV)"): above or below the words, its own colour, size and style, and an optional short accent line
function refStyle(r, th, twoCols){
  const above = th.refPos === 'above', col = th.refColor || '';
  if (col) r.style.color = col;
  if (+th.refSize) r.style.fontSize = +th.refSize + 'em';
  if (th.refStyle === 'caps') Object.assign(r.style, {textTransform: 'uppercase', letterSpacing: '.14em', fontWeight: 700});
  else if (th.refStyle === 'italic') r.style.fontStyle = 'italic';
  if (col || th.refStyle) r.style.opacity = 1;
  if (above) Object.assign(r.style, {marginTop: 0, marginBottom: '.7em'});
  if (th.refLine) { const c = col || th.color || '#ffffff', x = twoCols ? 'center' : ({left: 'left', right: 'right'}[th.align] || 'center');
    Object.assign(r.style, {backgroundImage: `linear-gradient(${c},${c})`, backgroundRepeat: 'no-repeat', backgroundSize: '2.4em 3px',
      backgroundPosition: `${x} ${above ? 'bottom' : 'top'}`, [above ? 'paddingBottom' : 'paddingTop']: '.65em'}); }
}
function createStage(hostEl, mediaURL, opts = {}){
  const ytMode = opts.yt || 'thumb';   // 'play' (with sound) · 'mute' · 'thumb' (picture only, for previews)
  hostEl.classList.add('host');
  hostEl.innerHTML = '<div class="stage"><div class="layer bg"></div><div class="layer txt"></div><div class="layer lt3"></div><div class="layer sg"><div class="sgslot"></div><div class="sgslot"></div></div><div class="layer msg"></div><div class="layer tick"></div><div class="layer tmr"></div><div class="layer bug"></div><div class="layer logo"></div><div class="layer blk"></div></div>';
  const stage = hostEl.firstElementChild, L = n => stage.querySelector(':scope > .layer.' + n);   // its own layers only (a layout can hold a small stage of its own)
  let W = 1920, aspect = '16:9';
  const fit = () => { const s = Math.min(hostEl.clientWidth/W, hostEl.clientHeight/1080) || 0.0001; stage.style.transform = `translate(-50%,-50%) scale(${s})`; };
  const setAspect = a => { aspect = a; W = Math.round(1080 * aspectRatio(a)); stage.style.width = W + 'px'; fit(); };
  const ro = new ResizeObserver(fit); ro.observe(hostEl); fit();
  const keys = {}; let timerState = null, vidState = {}, dead = false;
  const curVid = () => { const vs = L('bg').querySelectorAll('video'); return vs[vs.length - 1] || null; };
  const applySound = v => { if (!v) return; v.muted = ytMode !== 'play' || !!vidState.muted || v.dataset.mute === '1'; v.volume = Math.max(0, Math.min(1, vidState.vol ?? 1)); };   // 1.39: a slide's muted background video stays muted

  const TR_IN = {slide: 'translateX(7%)', rise: 'translateY(7%)', zoom: 'scale(1.12)', 'slide-left': 'translateX(100%)', 'slide-right': 'translateX(-100%)', 'slide-up': 'translateY(100%)', 'slide-down': 'translateY(-100%)'},
    TR_OUT = {slide: 'translateX(-7%)', rise: 'translateY(-7%)', zoom: 'scale(.9)', 'slide-left': 'translateX(-100%)', 'slide-right': 'translateX(100%)', 'slide-up': 'translateY(-100%)', 'slide-down': 'translateY(100%)'};
  const PUSH = new Set(['slide-left', 'slide-right', 'slide-up', 'slide-down']);   // 1.39: a visual slide pushes the one before it out, without fading
  const dropView = o => { if (o && o._pdv) { o._pdv.destroy(); o._pdv = null; } };
  function swap(layer, el, dur, mode){
    const olds = [...layer.children], fx = dur ? mode || '' : '';
    if (fx === 'mix' || fx === 'dip') {   // camera transitions: a mix (dissolve) lays the new picture over the old; a dip fades out to black, then in
      const half = fx === 'dip' ? dur / 2 : 0;
      if (el) { el.style.opacity = 0; el.style.transition = `opacity ${dur - half}ms ease ${half}ms`; layer.appendChild(el); }
      whenDrawn(() => whenDrawn(() => { if (el) el.style.opacity = 1;
        if (fx === 'dip' || !el) olds.forEach(o => { o.style.transition = `opacity ${half || dur}ms ease`; o.style.opacity = 0; }); }));
      setTimeout(() => olds.forEach(o => { o.querySelectorAll?.('video').forEach(v => v.pause()); dropView(o); o.remove(); }), dur + 60);
      return; }
    const trn = `opacity ${dur}ms, transform ${dur}ms ease, filter ${dur}ms, clip-path ${dur}ms ease-in-out`;
    if (el) { el.style.opacity = dur && fx !== 'wipe' && !PUSH.has(fx) ? 0 : 1; el.style.transition = trn;
      if (TR_IN[fx]) el.style.transform = TR_IN[fx]; if (fx === 'blur') el.style.filter = 'blur(28px)'; if (fx === 'wipe') el.style.clipPath = 'inset(0 100% 0 0)';
      layer.appendChild(el); }
    const finish = () => olds.forEach(o => { o.querySelectorAll?.('video').forEach(v => v.pause()); if (o.tagName==='VIDEO') o.pause(); dropView(o); o.remove(); });
    if (!dur) return finish();
    whenDrawn(() => whenDrawn(() => {   // the old slide goes even when nobody sees this window
      if (el) Object.assign(el.style, {opacity: 1, transform: '', filter: '', clipPath: fx === 'wipe' ? 'inset(0 0 0 0)' : ''});
      olds.forEach(o => { o.style.transition = trn; if ((fx !== 'wipe' && !PUSH.has(fx)) || !el) o.style.opacity = 0;
        if (TR_OUT[fx]) o.style.transform = TR_OUT[fx]; if (fx === 'blur') o.style.filter = 'blur(28px)'; });
      setTimeout(finish, dur + 60);
    }));
  }
  function textEl(slide, th){
    const d = document.createElement('div'); d.className = 'slidetext';
    const pad = +(th.pad ?? 120), pb = pad + (slide.foot ? 90 : 0);
    Object.assign(d.style, {fontFamily: th.font, color: th.color, textAlign: th.align, padding: `${pad}px ${pad}px ${pb}px`,
      justifyContent: {top:'flex-start', middle:'center', bottom:'flex-end'}[th.valign] || 'center',
      textTransform: th.upper ? 'uppercase' : 'none', fontWeight: th.bold ? 700 : 400,
      textShadow: th.shadow ? textShadowCss(th) : 'none'});
    if (th.outline) Object.assign(d.style, {webkitTextStroke: `${Math.max(1, +(th.olW ?? 5))}px ${th.olColor || '#000000'}`, paintOrder: 'stroke fill'});
    const b = document.createElement('div'); b.className = 'box2';
    if (slide.text2) { b.classList.add('par');
      for (const [t, v] of [[slide.text, slide.tr1], [slide.text2, slide.tr2]]) { const c = document.createElement('div'); c.className = 'pc';
        const h = document.createElement('div'); h.className = 'pv'; h.textContent = v || ''; c.append(h, document.createTextNode(t)); b.appendChild(c); } }
    else b.textContent = slide.text;
    if (+th.lh) b.style.lineHeight = th.lh;
    if (th.box) Object.assign(b.style, {background: boxBg(th), padding:'24px 40px', borderRadius:'10px'});
    if (slide.cd) { const n = document.createElement('div'); n.className = 'cdn'; n._cd = slide.cd; const st = cdState(slide.cd); n.textContent = st.text; n.classList.toggle('cdend', !!st.msg); b.appendChild(n); }
    if (slide.ref) { const r = document.createElement('div'); r.className = 'ref'; r.textContent = slide.ref; refStyle(r, th, !!slide.text2);
      if (th.refPos === 'above') b.prepend(r); else b.appendChild(r); }
    d.appendChild(b);
    if (slide.foot) { const f = document.createElement('div'); f.className = 'foot'; f.textContent = slide.foot;
      Object.assign(f.style, {color: th.color, fontFamily: th.font, textShadow: th.shadow ? '0 2px 6px rgba(0,0,0,.9)' : 'none'}); d.appendChild(f); }
    return {d, b, avail: 1080 - pad - pb, size: th.size === 'auto' ? 260 : +th.size || 96};
  }
  const S_vid_has = () => vidState && 'muted' in vidState;
  function autofit({b, avail, size}){
    let fs = size; b.style.fontSize = fs+'px';
    while ((b.offsetHeight > avail || b.scrollWidth > b.clientWidth + 2) && fs > 18) { fs -= fs > 120 ? 6 : 3; b.style.fontSize = fs+'px'; }
  }
  const sgAnim = {ref: 'fade', brand: 'fade'};
  // 1.44: elements that go out do so before the next designed slide comes. Everything else (graphics, messages, black,
  // privacy) is drawn at once meanwhile, and anything but that same next slide ends the wait.
  let visId = null, shown = null, leave = null;
  const topView = () => { const x = L('txt').lastElementChild; return (x && x._pdv) || null; };
  function leaving(S){
    const next = S.slide && S.slide.vis && S.slide.vis.canvas && !S.black && !S.clearText && !S.clearBg && !(S.logo && S.logo.show) ? S.slide.id || '' : null;
    if (leave) { if (next !== null && next === leave.id) { leave.S = S; return hold(S); } clearTimeout(leave.t); leave = null; const v = topView(); if (v) v.halt(); }
    else if (next !== null && shown && shown.slide && shown.slide.vis && (shown.slide.id || '') !== next) {
      const v = topView(), ms = v ? Math.min(PD_LIMITS.exitMs, v.play('out')) : 0;
      if (ms) { leave = {id: next, S, t: setTimeout(() => { const l = leave; leave = null; if (l && !dead) { shown = l.S; draw(l.S); } }, ms)}; return hold(S); } }
    shown = S; return S;
  }
  const hold = S => ({...S, slide: shown.slide, bg: shown.bg, theme: shown.theme, transition: shown.transition, trMode: shown.trMode, bgTr: shown.bgTr, aspect: shown.aspect});
  let camNow = null, renderGen = 0, lastLtAnim = 'slide';   // the camera background the latest render asked for
  async function bgEl(bg){
    if (!bg || bg.kind === 'none') return null;
    if (bg.kind === 'youtube') {
      if (ytMode === 'thumb') { const d = document.createElement('div'); d.className = 'bgfill ytthumb'; d.style.backgroundImage = `url("${ytThumb(bg.vid)}")`; d.innerHTML = '<span>▶ YouTube</span>'; return d; }
      const f = document.createElement('iframe'); f.allow = 'autoplay; encrypted-media'; f.src = ytEmbedURL(bg, ytMode === 'mute');
      ytInfo = {}; f.onload = () => { ytPost(f, {event: 'listening', id: 'sc', channel: 'widget'}); };
      return f; }
    if (bg.kind === 'color') { const d = document.createElement('div'); d.className='bgfill'; d.style.background = bg.color; return d; }
    if (bg.kind === 'pdbg') { const d = await pdBgEl(bg.bg, mediaURL, false); d.classList.add('bgfill'); return d; }   // 1.39: a visual slide's background
    if (bg.kind === 'camera' || bg.kind === 'layout') {   // a live camera or a layout of cameras; during a T-bar move, the next one is laid over it (bg.mix)
      const el = srcPicture(bg, {mediaURL, slideS: bg.slide}); await el.ready(); return el; }
    const url = await mediaURL(bg.mediaId); if (!url) return null;
    if (bg.kind === 'video') { const v = document.createElement('video'); Object.assign(v, {src:url, autoplay: !vidState.paused, loop: bg.loop !== false, playsInline:true});
      if (!S_vid_has()) vidState = {muted: !bg.audio}; applySound(v); if (!vidState.paused) v.play().catch(()=>{}); return v; }
    const d = document.createElement('div'); d.className='bgfill'; d.style.backgroundImage = `url("${url}")`; if (bg.fit === 'contain') d.style.backgroundSize = 'contain'; return d;
  }
  async function brandEl(cls, info, textHTML){
    const el = document.createElement('div'); el.className = cls;
    const u = info.mediaId ? await mediaURL(info.mediaId) : null;
    el.innerHTML = u ? `<img src="${u}">` : textHTML; return el;
  }
  function tickTimer(){
    const el = L('tmr');
    if (!timerState || !timerState.showOnOutput) { el.innerHTML=''; return; }
    if (!el.firstChild) el.innerHTML = '<div class="timerL"></div>';
    el.firstChild.textContent = fmtTime(timerRemaining(timerState));
  }
  function tickCd(){ L('txt').querySelectorAll('.cdn').forEach(n => { const st = cdState(n._cd); if (n.textContent !== st.text) n.textContent = st.text; n.classList.toggle('cdend', !!st.msg); }); }
  const iv = setInterval(() => { if (!hostEl.isConnected) return clearInterval(iv); tickTimer(); tickCd(); }, 250);
  // Progress reports from the YouTube player (time, playing / paused / ended).
  let ytInfo = {};
  if (opts.onYt) window.addEventListener('message', e => {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return;
    if (![...L('bg').querySelectorAll('iframe')].some(f => f.contentWindow === e.source)) return;
    let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    if (d && d.event === 'infoDelivery' && d.info) { Object.assign(ytInfo, d.info); opts.onYt(ytInfo); }
    else if (d && d.event === 'onStateChange') { ytInfo.playerState = d.info; opts.onYt(ytInfo); }
    else if (d && d.event === 'onError') opts.onYt({...ytInfo, error: d.info});
  });

  return {
    vid(cmd, val){ const v = curVid(); if (!v) return null;
      if (cmd === 'play') { if (v.ended) v.currentTime = 0; v.play().catch(()=>{}); }
      else if (cmd === 'pause') v.pause();
      else if (cmd === 'seek') v.currentTime = Math.max(0, Math.min(+val || 0, v.duration || +val || 0));
      else if (cmd === 'sound') { vidState = {...vidState, ...val}; applySound(v); }
      return v; },
    // 1.38.2: a stage that is thrown away (a preview replaced or closed) stops its timer and observer and lets go of
    // its videos at once, instead of when the page notices it is gone
    destroy(){ if (dead) return; dead = true; renderGen++; clearInterval(iv); if (leave) { clearTimeout(leave.t); leave = null; } ro.disconnect(); stage.querySelectorAll('.pdlayer').forEach(dropView);
      for (const v of stage.querySelectorAll('video')) if (v.getAttribute('src')) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} }
      hostEl.innerHTML = ''; hostEl.classList.remove('host'); },
    yt(func, args){ if (ytMode === 'thumb' || (ytMode === 'mute' && func === 'unMute')) return;
      L('bg').querySelectorAll('iframe').forEach(f => ytPost(f, {event: 'command', func, args: args || []})); },
    render(S){ return dead ? undefined : draw(leaving(S)); },
  };
  async function draw(S){
      if (dead) return;
      const gen = ++renderGen;   // a render that waited (e.g. for a camera's first frame) stops if a newer one has started, so it can't undo it
      const dur = S.transition ?? 400;
      if ((S.aspect || '16:9') !== aspect) { setAspect(S.aspect || '16:9'); keys.txt = null; }
      timerState = S.timer; tickTimer(); vidState = S.vid || {}; applySound(curVid());
      // a live camera: a new framing, freeze or T-bar position changes the picture already there instead of starting a new one
      // 1.39: a visual slide brings its own background (in place of the item's or the camera's); what was behind it comes
      // back when it goes. The same background on the next slide is left as it is: its video carries on.
      const vis = S.slide && S.slide.vis && S.slide.vis.canvas ? S.slide.vis : null;
      if (vis && !S.clearBg) S = {...S, bg: {kind: 'pdbg', bg: vis.background || {kind: 'color', color: '#000000'}}};
      const cam = !S.clearBg && S.bg && (S.bg.kind === 'camera' || S.bg.kind === 'layout');
      const bgKey = S.clearBg ? 'x' : cam ? JSON.stringify([srcKey(S.bg), !!S.bg.hold, S.bg.mix ? srcKey(S.bg.mix.src) : '']) : JSON.stringify(S.bg);
      const bdur = S.bgTr ? (S.bgTr.mode === 'cut' ? 0 : +S.bgTr.ms || 0) : dur, bmode = S.bgTr ? S.bgTr.mode : S.trMode;   // camera switches have their own transition
      camNow = cam ? S.bg : null;
      const camSet = c => { const b = camNow; if (b && c && c.apply) c.apply(b); };
      if (keys.bg !== bgKey) { keys.bg = bgKey;
        const put = el => { if (keys.bg === bgKey && !dead) { camSet(el); swap(L('bg'), el, bdur, bmode); } };
        // 1.46.3: a camera may take seconds to start and the picture before stays until then; the words, lower thirds and black in
        // the same change wait for it no longer than CAM_WORDS_MS
        if (cam) await Promise.race([bgEl(S.bg).then(put), new Promise(r => setTimeout(r, CAM_WORDS_MS))]);
        else put(S.clearBg ? null : await bgEl(S.bg));
        if (gen !== renderGen) return; }   // the latest framing, also if it changed while the camera started
      else if (cam) camSet(L('bg').lastElementChild);
      if (vis) {   // its elements, drawn over the background with the slide's transition
        const vk = S.clearText ? 'x' : JSON.stringify(['vis', S.slide.id || '', vis.canvas, vis.elements]);
        if (keys.txt !== vk) { keys.txt = vk; let el = null;
          if (!S.clearText) { el = document.createElement('div'); el.className = 'pdlayer';
            el._pdv = createDeckView(el, {mediaURL, noBackground: true}); el._pdv.render({...vis, background: null}, S.slide.id || '');
            if (S.slide.id !== visId) el._pdv.play('in', dur); }   // 1.44: its elements come in after the slide's transition; not again when the same slide is only published anew
          visId = S.clearText ? visId : S.slide.id;
          swap(L('txt'), el, dur, S.trMode); }
      }
      if (!vis) visId = null;
      const showTxt = !vis && !S.clearText && S.slide && (S.slide.text || S.slide.cd) && !(S.theme && S.theme.hideText);
      const txtKey = showTxt ? JSON.stringify([S.slide.text, S.slide.text2, S.slide.ref, S.slide.foot, S.slide.cd, S.theme]) : 'x';
      if (!vis && keys.txt !== txtKey) { keys.txt = txtKey;
        if (showTxt) { const t = textEl(S.slide, S.theme || {}); t.d.style.visibility='hidden'; L('txt').appendChild(t.d); autofit(t); t.d.remove(); t.d.style.visibility=''; swap(L('txt'), t.d, dur, S.trMode); }
        else swap(L('txt'), null, dur, S.trMode); }
      const tk = S.ticker && S.ticker.text ? S.ticker : null, tickKey = tk ? tk.text + '|' + tk.speed : '';
      stage.classList.toggle('hastick', !!tk);
      if (keys.tick !== tickKey) { keys.tick = tickKey; let el = null;
        if (tk) { el = document.createElement('div'); el.className = 'ticker'; const inner = document.createElement('div'); inner.className = 'tkin'; el.appendChild(inner);
          const unit = tk.text.replace(/\s*\n\s*/g, '   •   ') + '     •     ';
          inner.textContent = unit; L('tick').appendChild(el);
          const uw = inner.scrollWidth || 600, reps = Math.max(1, Math.ceil(W / uw) + 1); el.remove();
          inner.textContent = unit.repeat(reps * 2);
          const pxs = {slow: 80, medium: 130, fast: 190}[tk.speed] || 130;
          inner.style.animationDuration = (uw * reps / pxs) + 's'; }
        swap(L('tick'), el, dur ? 400 : 0); }
      const lt = S.lt && (S.lt.l1 || S.lt.l2) ? S.lt : null, ltKey = lt ? JSON.stringify([lt.l1, lt.l2, lt.n, lt.style]) : '';
      if (keys.lt !== ltKey) { keys.lt = ltKey; let el = null;
        if (lt) { const st = lt.style || {}; el = document.createElement('div'); el.className = 'ltbox lt-' + (st.pos || 'left') + ' look-' + (st.look || 'band');
          el.style.setProperty('--ltac', st.accent || '#d9a441'); el.style.setProperty('--ltbg', `rgba(12,16,24,${(st.dark ?? 85) / 100})`);
          if (st.font) el.style.fontFamily = st.font;
          const a = document.createElement('div'); a.className = 'l1'; a.textContent = lt.l1 || ''; const b = document.createElement('div'); b.className = 'l2'; b.textContent = lt.l2 || '';
          if (lt.l1) el.appendChild(a); if (lt.l2) el.appendChild(b); }
        const an = (lt && lt.style && lt.style.anim) || (S.lt && S.lt.style && S.lt.style.anim) || lastLtAnim;   // the way it comes in, and goes out
        const lms = S.ltMs ?? (dur ? 550 : 0);   // 1.41: the livestream's graphics have a time of their own
        lastLtAnim = an; swap(L('lt3'), el, an === 'cut' ? 0 : lms, an === 'fade' ? '' : an); }
      // 1.41: the livestream's own graphics: the Scripture reference and the church's branding
      const g = S.sgDraw || null, slots = L('sg').children;
      const rf = g && g.ref && g.ref.l1 ? g.ref : null, rfKey = rf ? JSON.stringify([rf.l1, rf.l2, rf.pos, rf.style]) : '';
      if ((keys.sgRef || '') !== rfKey) { keys.sgRef = rfKey; let el = null;
        if (rf) { const st = rf.style || {}; el = document.createElement('div'); el.className = 'sgref sg-' + (rf.pos || 'tl') + ' look-' + (st.look || 'band'); el.style.setProperty('--ltac', st.accent || '#d9a441'); el.style.setProperty('--ltbg', `rgba(12,16,24,${(st.dark ?? 85) / 100})`);
          if (st.font) el.style.fontFamily = st.font; const a = document.createElement('b'); a.textContent = rf.l1; el.appendChild(a); if (rf.l2) { const b = document.createElement('span'); b.textContent = rf.l2; el.appendChild(b); } sgAnim.ref = rf.anim; }
        swap(slots[0], el, sgAnim.ref === 'cut' ? 0 : g ? g.ms ?? 550 : 550, sgAnim.ref === 'fade' ? '' : sgAnim.ref); }
      const br = g && g.brand ? g.brand : null, brKey = br ? JSON.stringify(br) : '';
      if ((keys.sgBrand || '') !== brKey) { keys.sgBrand = brKey; let el = null;
        if (br) { const u = br.mediaId ? await mediaURL(br.mediaId) : null; if (gen !== renderGen && keys.sgBrand !== brKey) return;
          el = document.createElement('div'); el.className = 'sgbrand sg-' + (br.pos || 'tr'); const w = document.createElement('div'); w.className = 'sgb' + (br.loop ? ' lp-' + br.loop : ''); w.style.setProperty('--k', (br.size || 100) / 100); w.style.setProperty('--op', (br.op || 100) / 100);
          if (u) { const i = document.createElement('img'); i.src = u; i.alt = ''; w.appendChild(i); } if (br.text) { const t = document.createElement('span'); t.textContent = br.text; w.appendChild(t); } el.appendChild(w); sgAnim.brand = br.anim; }
        swap(slots[1], el, sgAnim.brand === 'cut' ? 0 : g ? g.ms ?? 550 : 550, sgAnim.brand === 'fade' ? '' : sgAnim.brand); }
      const msgKey = S.message || '';
      if (keys.msg !== msgKey) { keys.msg = msgKey; let el = null; if (msgKey) { el = document.createElement('div'); el.className='lower'; el.textContent = msgKey; } swap(L('msg'), el, dur ? 350 : 0); }
      const bug = S.bug || {}; const bugKey = bug.show ? (bug.mediaId||'') + '|' + (bug.text||'') : 'x';
      if (keys.bug !== bugKey) { keys.bug = bugKey; const el = bug.show ? await brandEl('bugL', bug, `<span>${esc(bug.text || '')}</span>`) : null; swap(L('bug'), el, dur); }
      const lg = S.logo || {}; const logoKey = lg.show ? (lg.mediaId||'') + '|' + (lg.text||'') : 'x';
      if (keys.logo !== logoKey) { keys.logo = logoKey; const el = lg.show ? await brandEl('logoL', lg, `<div class="nm">${esc(lg.text || 'Welcome')}</div>`) : null; swap(L('logo'), el, dur); }
      const blk = L('blk'); if (!blk.firstChild) blk.innerHTML = '<div class="blackL"></div>';
      blk.firstChild.style.transition = `opacity ${dur || 0}ms`;
      blk.firstChild.style.opacity = S.black ? 1 : 0;
  }
}

