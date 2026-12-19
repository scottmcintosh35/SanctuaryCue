"use strict";
/* --- Screen layouts (1.38): drawing a layout. ------------------------------------------------------------------------
   createLayoutView(host, opts) draws a published layout (output windows, the Display Manager's preview) or a draft
   (the designer's canvas) from a screen's state S. It reuses what the screens already have: createStage for the
   current-slide element, srcPicture for cameras, the window's media cache (mediaURL) for pictures and videos,
   chordHTML and QR.encode.
   - Nothing is redrawn that did not change: each element keeps a key for its look and one for its content.
   - One timer per view, and only while the layout has a clock or countdown; one ResizeObserver; both stop in destroy().
   - A video shown by two elements is decoded once: the second draws the first's frames into a canvas.
   - Cameras and videos are released when their element goes (camera pictures let go of their feed when they leave
     the page), and destroy() removes everything.
   opts: {mediaURL, kind ('audience' | 'confidence' | 'stream'), allowPrivate (only runStageDisplay), preview (the
   designer: placeholders for what is empty, private or missing; no cameras opened), manual (the designer sets the
   zoom itself), onNotesPages(n)}. --- */
const SL_SAMPLE_TEXT = {lyrics: 'Amazing grace, how sweet the sound\nThat saved a wretch like me', scripture: 'For God so loved the world, that he gave his only begotten Son',
  scriptureRef: 'John 3:16 (KJV)', scriptureVersion: 'KJV', nextSlide: 'Next: I once was lost, but now am found', chords: 'A[G]mazing [C]grace, how [G]sweet the sound',
  sermonNotes: 'Sermon notes appear here on confidence monitors (private)', stageMessage: 'Stage messages appear here on confidence monitors (private)',
  lowerThird: 'Lower third', announcement: 'Audience alerts appear here', ticker: 'The scrolling ticker appears here', countdown: '5:00', logo: 'Logo'};
function createLayoutView(hostEl, opts = {}){
  const mediaURL = opts.mediaURL || (() => Promise.resolve(null)), kind = opts.kind || 'audience';
  const root = document.createElement('div'); root.className = 'layhost'; hostEl.appendChild(root);
  const cv = document.createElement('div'); cv.className = 'laycv'; root.appendChild(cv);
  const bgEl = document.createElement('div'); bgEl.className = 'laybg'; cv.appendChild(bgEl);
  let L = null, S = {}, ctx = {}, bgKey = '', alive = true, timer = null, notesPagesSent = -1;
  const nodes = new Map();   // element id → {el, inner, lookKey, dataKey, stage, video, mirror, cam}
  const videos = new Map();  // media id → the <video> that decodes it (the first element showing it)
  const fit = () => { if (!L || opts.manual) return; const s = Math.min(root.clientWidth / L.canvas.w, root.clientHeight / L.canvas.h) || 0.0001;
    cv.style.transform = `translate(${(root.clientWidth - L.canvas.w * s) / 2}px, ${(root.clientHeight - L.canvas.h * s) / 2}px) scale(${s})`; };
  const ro = new ResizeObserver(() => { fit(); for (const n of nodes.values()) n.fitKey = ''; refit(); }); ro.observe(root);
  const placeholder = t => opts.preview ? t : '';
  const bindCtx = () => ({kind, allowPrivate: !!opts.allowPrivate, fmtTime: typeof fmtTime === 'function' ? fmtTime : undefined, cdText: typeof cdText === 'function' ? cdText : undefined,
    chordHTML: typeof chordHTML === 'function' ? chordHTML : undefined, plan: opts.plan, date: () => new Date().toLocaleDateString([], {weekday: 'long', day: 'numeric', month: 'long'}), ...ctx});

  async function drawBackground(){
    const b = L.background, key = JSON.stringify(b); if (key === bgKey) return; bgKey = key;
    bgEl.innerHTML = ''; bgEl.style.background = b.kind === 'color' ? b.color : b.kind === 'none' && kind !== 'stream' ? '#000000' : 'transparent';
    if (b.kind !== 'media' || !b.mediaId) return;
    const url = await mediaURL(b.mediaId); if (!alive || bgKey !== key) return;
    if (!url) { if (opts.preview) bgEl.innerHTML = '<div class="laymiss">Missing background picture or video</div>'; return; }
    bgEl.appendChild(mediaEl(url, b.video, b.fit));
  }
  function mediaEl(url, video, fitMode){
    const el = document.createElement(video ? 'video' : 'img');
    Object.assign(el.style, {width: '100%', height: '100%', objectFit: fitMode || 'cover', display: 'block'});
    if (video) Object.assign(el, {muted: true, loop: true, autoplay: true, playsInline: true}); el.src = url;
    if (video) el.play?.().catch(() => {});
    return el;
  }
  // a picture or video element's media (a video already decoded by another element is drawn from it)
  async function mediaInto(n, id, fitMode, wantVideo){
    const url = await mediaURL(id); if (!alive || n.dataKey !== 'm' + id) return;
    n.inner.innerHTML = '';
    if (!url) { n.inner.innerHTML = opts.preview ? `<div class="laymiss">Missing ${wantVideo ? 'video' : 'picture'}</div>` : ''; return; }
    if (!wantVideo) { n.inner.appendChild(mediaEl(url, false, fitMode)); return; }
    const first = videos.get(id);
    if (first && first.isConnected && first !== n.video) {   // already decoded by another element: draw its frames
      const c = document.createElement('canvas'); c.style.cssText = `width:100%;height:100%;object-fit:${fitMode || 'cover'};display:block`; n.inner.appendChild(c);
      const g = c.getContext('2d'); let on = true; n.mirror = () => { on = false; };
      const draw = () => { if (!on || !alive || !first.isConnected) return; if (first.videoWidth) { if (c.width !== first.videoWidth) { c.width = first.videoWidth; c.height = first.videoHeight; } g.drawImage(first, 0, 0); }
        if (first.requestVideoFrameCallback) first.requestVideoFrameCallback(draw); else setTimeout(draw, 40); };
      draw(); return; }
    const v = mediaEl(url, true, fitMode); v.loop = n.e.bind.loop !== false; n.video = v; videos.set(id, v); n.inner.appendChild(v);
  }
  function releaseNode(n){
    if (n.mirror) n.mirror(); n.mirror = null;
    if (n.video) { n.video.pause(); n.video.removeAttribute('src'); n.video.load?.(); for (const [k, v] of videos) if (v === n.video) videos.delete(k); n.video = null; }
    n.stage = null; n.cam = null; n.inner.innerHTML = '';
  }
  function look(n, e){
    const key = JSON.stringify([e.x, e.y, e.w, e.h, e.rot, e.opacity, e.style, e.type]); if (n.lookKey === key) return; n.lookKey = key; n.fitKey = '';
    const st = e.style || {}, el = n.el;
    Object.assign(el.style, {left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '', opacity: e.opacity});
    const box = n.inner.style;
    box.borderRadius = e.type === 'shape' && st.shape === 'ellipse' ? '50%' : (st.radius || 0) + 'px';
    box.border = st.border ? `${st.border}px solid ${st.borderColor || st.stroke || '#ffffff'}` : '';
    if (e.type === 'shape') { const f = st.fill || '#ffffff';
      box.background = hexA(f, st.fillOpacity ?? 1); if (st.shape === 'line') { box.borderRadius = '0'; box.border = ''; box.background = hexA(st.stroke || f, st.fillOpacity ?? 1); }
      return; }
    box.background = st.fill ? hexA(st.fill, st.fillOpacity ?? 1) : '';
    if (SL_TYPES[e.type].text) {
      const th = (S && S.theme) || {};
      Object.assign(box, {fontFamily: st.font || th.font || '"Segoe UI", Arial, sans-serif', color: st.color || th.color || '#ffffff', textAlign: st.align || 'center',
        justifyContent: {top: 'flex-start', middle: 'center', bottom: 'flex-end'}[st.valign || 'middle'], fontWeight: st.bold ? 700 : 400, fontStyle: st.italic ? 'italic' : 'normal',
        textTransform: st.upper ? 'uppercase' : 'none', padding: (st.padding || 0) + 'px', lineHeight: st.lineHeight || '',
        textShadow: st.shadow ? '0 3px 12px rgba(0,0,0,.85), 0 1px 3px rgba(0,0,0,.9)' : 'none'});
      if (st.outline) Object.assign(box, {webkitTextStroke: `${st.outline}px #000000`, paintOrder: 'stroke fill'}); else box.webkitTextStroke = '';
    }
  }
  // text that fits: the largest size between the element's minimum and maximum (below the minimum it is clipped)
  function fitText(n){
    const e = n.e, st = e.style || {}, t = n.inner, key = n.dataKey + '|' + n.lookKey;
    if (n.fitKey === key || !t.isConnected) return; n.fitKey = key;
    const inner = t.firstElementChild || t, max = st.size || 96, min = Math.min(max, st.minSize || 24);
    const fits = s => { t.style.fontSize = s + 'px'; return inner.scrollHeight <= t.clientHeight + 1 && inner.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1; };
    t.style.fontSize = slFitSize(fits, max, min) + 'px';
  }
  function refit(){ for (const n of nodes.values()) if (SL_TYPES[n.e.type].text && n.e.type !== 'ticker' && n.e.type !== 'sermonNotes') fitText(n); }
  function setText(n, text, ph){
    const shown = text || (ph ? placeholder(ph) : '');
    n.inner.classList.toggle('layph', !text && !!shown);
    if (!n.txt) { n.inner.innerHTML = ''; n.txt = document.createElement('div'); n.txt.className = 'laytxt'; n.inner.appendChild(n.txt); }
    n.txt.textContent = shown;
  }
  function content(n, e){
    const r = slBind(e, S, bindCtx()), ph = SL_SAMPLE_TEXT[e.type];
    const key = r.key + (opts.preview ? '|p' : ''); if (n.dataKey === key && e.type !== 'camera' && e.type !== 'currentSlide') return; const changed = n.dataKey !== key; n.dataKey = key;
    switch (e.type) {
      case 'image': case 'video': if (changed) { releaseNode(n); n.txt = null; if (!r.mediaId) { n.inner.innerHTML = opts.preview ? `<div class="laymiss">Choose a ${e.type === 'video' ? 'video' : 'picture'}</div>` : ''; break; } mediaInto(n, r.mediaId, e.style.fit, e.type === 'video'); } break;
      case 'logo': n.txt = null; n.inner.innerHTML = '';
        if (r.mediaId) mediaURL(r.mediaId).then(u => { if (!alive || n.dataKey !== key) return; if (u) { n.inner.innerHTML = ''; n.inner.appendChild(mediaEl(u, false, e.style.fit || 'contain')); } else setText(n, r.text, 'Logo'); });
        else setText(n, r.text, 'Logo'); break;
      case 'shape': break;
      case 'qr': { n.txt = null; const m = r.qr && typeof QR !== 'undefined' ? QR.encode(r.qr) : null, st = e.style;
        if (!m) { n.inner.innerHTML = opts.preview ? '<div class="laymiss">Type a link for the QR code</div>' : ''; break; }
        const N = m.length + 4; let p = ''; m.forEach((row, y) => row.forEach((v, x) => { if (v) p += `M${x + 2} ${y + 2}h1v1h-1z`; }));
        n.inner.innerHTML = `<svg viewBox="0 0 ${N} ${N}" width="100%" height="100%" shape-rendering="crispEdges"><rect width="${N}" height="${N}" fill="${slHex(st.bgColor) || '#ffffff'}"/><path d="${p}" fill="${slHex(st.color) || '#000000'}"/></svg>`; break; }
      case 'camera': {
        if (opts.preview) { if (changed || !n.ph) { releaseNode(n); n.txt = null; n.ph = true; n.inner.innerHTML = `<div class="layph laycam">📷 ${esc({main: 'The Output’s camera', alt: 'The Alternate output’s camera', stream: 'The Stream’s camera'}[e.bind.cam] || 'Camera')}</div>`; } break; }
        const cv = r.cam; if (!cv) { if (n.cam) releaseNode(n); break; }
        const spec = cv.layout ? {kind: 'layout', ...cv.layout} : {kind: 'camera', ...cv.dev, frame: cv.frame};
        const k = typeof srcKey === 'function' ? srcKey(spec) : JSON.stringify(spec);
        if (n.cam && n.camKey === k) { n.cam.apply && n.cam.apply(spec); break; }
        releaseNode(n); n.txt = null; n.camKey = k;
        const slideS = {aspect: '16:9', slide: S.clearText ? null : S.slide, theme: S.theme, bg: S.bg && S.bg.kind !== 'camera' && S.bg.kind !== 'layout' ? S.bg : null, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}, vid: {muted: true}};
        const pic = srcPicture(spec, {mediaURL, slideS, label: false}); pic.style.cssText += ';position:absolute;inset:0;width:100%;height:100%';
        n.cam = pic; n.inner.appendChild(pic); break; }
      case 'currentSlide': {
        if (!n.stage) { releaseNode(n); n.txt = null; n.stage = createStage(n.inner, mediaURL, {yt: opts.preview ? 'thumb' : 'mute'}); }
        const sk = JSON.stringify([S.slide, S.bg, S.theme, S.clearText, S.clearBg, S.black, S.aspect]); if (n.stageKey === sk) break; n.stageKey = sk;
        n.stage.render({...S, aspect: S.aspect || '16:9', transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}, lt: null, message: '', ticker: null, vid: {muted: true}}); break; }
      case 'lowerThird': { n.txt = null; const lt = r.lt || (opts.preview ? {l1: 'Pastor Sam Lee', l2: 'Welcome'} : null); n.inner.innerHTML = '';
        n.inner.classList.toggle('layph', !r.lt && !!lt);
        if (lt) { const d = document.createElement('div'); d.className = 'laylt'; d.style.setProperty('--ac', e.style.accent || '#d9a441');
          const a = document.createElement('div'); a.className = 'l1'; a.textContent = lt.l1; const b = document.createElement('div'); b.className = 'l2'; b.textContent = lt.l2;
          d.append(a, b); n.inner.appendChild(d); } break; }
      case 'ticker': { n.txt = null; const t = r.text || placeholder(ph); n.inner.innerHTML = ''; if (!t) break;
        const band = document.createElement('div'); band.className = 'laytick'; const inner = document.createElement('div'); inner.className = 'laytkin';
        const unit = t.replace(/\s*\n\s*/g, '   •   ') + '     •     '; inner.textContent = unit.repeat(Math.max(2, Math.ceil(e.w / Math.max(200, unit.length * 18)) * 2));
        inner.style.fontSize = (e.style.size || 48) + 'px'; inner.style.animationDuration = Math.max(6, inner.textContent.length * 18 / 2 / ({slow: 80, medium: 130, fast: 190}[e.style.speed] || 130)) + 's';
        band.appendChild(inner); n.inner.appendChild(band); break; }
      case 'chords': if (r.html) { n.txt = null; n.inner.innerHTML = `<div class="laytxt laychd">${r.html}</div>`; } else setText(n, r.text, ph); break;
      case 'sermonNotes': { n.txt = null; const no = r.notes; n.inner.innerHTML = '';
        if (!no) { if (opts.preview) setText(n, '', ph); break; }
        const box = document.createElement('div'); box.className = 'laytxt laynotes'; box.style.fontSize = Math.round((e.style.size || 48) * no.size / 100) + 'px';
        box.innerHTML = no.text.split('\n').map(l => /^#+\s/.test(l) ? `<h4>${esc(l.replace(/^#+\s*/, ''))}</h4>` : esc(l) + '\n').join('');
        n.inner.appendChild(box);
        const pages = () => { const ph2 = Math.max(1, box.clientHeight * 0.88), np = Math.max(1, Math.ceil((box.scrollHeight - box.clientHeight) / ph2) + 1), pg = Math.min(no.page, np - 1);
          box.scrollTop = pg * ph2; if (opts.onNotesPages && np !== notesPagesSent) { notesPagesSent = np; opts.onNotesPages(np); } };
        requestAnimationFrame(pages); break; }
      default: setText(n, r.text, ph);
    }
  }
  function sync(){
    const els = L.elements, want = new Set(els.map(e => e.id));
    for (const [id, n] of nodes) if (!want.has(id)) { releaseNode(n); n.el.remove(); nodes.delete(id); }
    els.forEach((e, i) => {
      let n = nodes.get(e.id);
      if (!n || n.e.type !== e.type) { if (n) { releaseNode(n); n.el.remove(); }
        const el = document.createElement('div'); el.className = 'layel lay-' + e.type; el.dataset.id = e.id;
        const inner = document.createElement('div'); inner.className = 'layin'; el.appendChild(inner);
        n = {el, inner}; nodes.set(e.id, n); }
      n.e = e; n.el.style.zIndex = i + 1; n.el.hidden = !!e.hidden && !opts.preview; n.el.classList.toggle('layhid', !!e.hidden);
      if (cv.children[i + 1] !== n.el) cv.insertBefore(n.el, cv.children[i + 1] || null);
      look(n, e); content(n, e);
    });
    refit();
  }
  const ticking = () => L && L.elements.some(e => e.type === 'clock' || e.type === 'countdown' || (e.type === 'text' && /\{(plan|date)\}/.test(e.bind.text || '')));
  // a view whose page part was thrown away without destroy() (a preview replaced) stops its own timer
  function tick(){ if (!alive || !L) return; if (!root.isConnected) { clearInterval(timer); timer = null; ro.disconnect(); return; } for (const n of nodes.values()) if (n.e.type === 'clock' || n.e.type === 'countdown' || n.e.type === 'text') { content(n, n.e); fitText(n); } }
  return {
    el: root, canvas: cv,
    // layout: a published layout (slPublic) or a draft body ({canvas, background, elements}); state: the screen's state
    render(layout, state, extra){
      if (!alive) return;
      S = state || {}; ctx = extra || {};
      const sizeChanged = !L || L.canvas.w !== layout.canvas.w || L.canvas.h !== layout.canvas.h;
      L = layout; cv.style.width = L.canvas.w + 'px'; cv.style.height = L.canvas.h + 'px'; if (sizeChanged) fit();
      drawBackground(); sync();
      const t = ticking(); if (t && !timer) timer = setInterval(tick, 500); else if (!t && timer) { clearInterval(timer); timer = null; }
    },
    setView(scale, ox, oy){ cv.style.transform = `translate(${ox}px, ${oy}px) scale(${scale})`; },
    node: id => nodes.get(id) && nodes.get(id).el,
    destroy(){ alive = false; clearInterval(timer); timer = null; ro.disconnect(); for (const n of nodes.values()) releaseNode(n); nodes.clear(); videos.clear(); root.remove(); },
    get alive(){ return alive; },
    _stats: () => ({nodes: nodes.size, videos: videos.size, timer: !!timer, decoding: [...root.querySelectorAll('video')].length}),
  };
}
