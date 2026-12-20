"use strict";
/* --- Screen layouts (1.38): drawing a layout. ------------------------------------------------------------------------
   createLayoutView(host, opts) draws a published layout (output windows, the Display Manager's preview) or a draft
   (the designer's canvas) from a screen's state S. It reuses what the screens already have: createStage for the
   current-slide element, srcPicture for cameras, the window's media cache (mediaURL) for pictures and videos,
   chordHTML and QR.encode.
   - Nothing is redrawn that did not change: each element keeps a key for its look and one for its content.
   - One timer per view, and only while the layout has a clock or countdown; one ResizeObserver; both stop in destroy().
   - A video shown by two elements is decoded once: the second draws the first's frames into a canvas. When the element
     that decodes it goes (deleted, replaced, hidden from the output), the video moves to one of the others, still
     playing where it was, so no copy is left frozen (1.38.1).
   - Changing how a picture or video fits, or whether a video loops, changes it in place: the file is not loaded again.
   - Media arrives asynchronously: each request carries a token, so an answer for an earlier choice is dropped.
   - Cameras and videos are released when their element goes (camera pictures let go of their feed when they leave
     the page), and destroy() removes everything.
   - 1.38.2: a copy drawing a shared video keeps at most one frame callback and one timer waiting, cancels them when it
     stops, and only redraws a paused video when its frame changed; videos are unloaded (not just removed) when they
     go; a background is drawn only for the latest choice; a view whose page part was removed without destroy() (a
     preview replaced) destroys itself the next time anything of it runs.
   opts: {mediaURL, kind ('audience' | 'confidence' | 'stream'), allowPrivate (only runStageDisplay), preview (the
   designer: placeholders for what is empty, private or missing; no cameras opened), manual (the designer sets the
   zoom itself), onNotesPages(n)}. --- */
const SL_SAMPLE_TEXT = {lyrics: 'Amazing grace, how sweet the sound\nThat saved a wretch like me', scripture: 'For God so loved the world, that he gave his only begotten Son',
  scriptureRef: 'John 3:16 (KJV)', scriptureVersion: 'KJV', nextSlide: 'Next: I once was lost, but now am found', chords: 'A[G]mazing [C]grace, how [G]sweet the sound',
  sermonNotes: 'Sermon notes appear here on confidence monitors (private)', stageMessage: 'Stage messages appear here on confidence monitors (private)',
  lowerThird: 'Lower third', announcement: 'Audience alerts appear here', ticker: 'The scrolling ticker appears here', countdown: '5:00', logo: 'Logo'};
// the layout views alive in this window, and what they hold (1.38.2; the stress test records it)
const SL_VIEWS = new Set();
function slViewStats(){ const t = {views: 0, nodes: 0, videos: 0, mirrors: 0, callbacks: 0, timers: 0};
  for (const v of SL_VIEWS) { const s = v._stats(); t.views++; t.nodes += s.nodes; t.videos += s.decoding; t.mirrors += s.mirrors; t.callbacks += s.callbacks; t.timers += s.timers; }
  return t; }
function createLayoutView(hostEl, opts = {}){
  const mediaURL = opts.mediaURL || (() => Promise.resolve(null)), kind = opts.kind || 'audience';
  const root = document.createElement('div'); root.className = 'layhost'; hostEl.appendChild(root);
  const cv = document.createElement('div'); cv.className = 'laycv'; root.appendChild(cv);
  const bgEl = document.createElement('div'); bgEl.className = 'laybg'; cv.appendChild(bgEl);
  let L = null, S = {}, ctx = {}, bgKey = '', bgMediaKey = '', bgTok = 0, alive = true, timer = null, notesPagesSent = -1, tokens = 0, seen = false, cbs = 0, wds = 0;   // cbs, wds: frame callbacks and watchdog timers waiting
  const nodes = new Map();   // element id → {el, inner, lookKey, dataKey, presKey, tok, stage, video, mirror, cam}
  const videos = new Map();  // media id → {v: the <video> decoding it, owner: its node, mirrors: nodes drawing its frames}
  // the media file for an id, or null (missing, or the media store failed)
  const fetchURL = id => Promise.resolve().then(() => mediaURL(id)).catch(() => null);
  const fitAll = (box, fitMode) => { for (const m of box.querySelectorAll('img,video,canvas')) m.style.objectFit = fitMode; };
  // a video that goes lets go of its decoder and file now (a removed <video> otherwise holds them until it is collected)
  // (a camera's <video> plays a live feed, not a file: its picture lets go of the feed itself)
  const unload = v => { if (!v.getAttribute('src')) return; try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} };
  const unloadIn = box => { for (const v of box.querySelectorAll('video')) unload(v); };
  // the view was on the page and isn't any more, without destroy() (its host was emptied or replaced)
  const orphaned = () => { if (root.isConnected) { seen = true; return false; } return seen; };
  const fit = () => { if (!L || opts.manual) return; const s = Math.min(root.clientWidth / L.canvas.w, root.clientHeight / L.canvas.h) || 0.0001;
    cv.style.transform = `translate(${(root.clientWidth - L.canvas.w * s) / 2}px, ${(root.clientHeight - L.canvas.h * s) / 2}px) scale(${s})`; };
  const ro = new ResizeObserver(() => { if (orphaned()) return destroy(); fit(); for (const n of nodes.values()) n.fitKey = ''; refit(); }); ro.observe(root);
  const placeholder = t => opts.preview ? t : '';
  const bindCtx = () => ({kind, allowPrivate: !!opts.allowPrivate, fmtTime: typeof fmtTime === 'function' ? fmtTime : undefined, cdText: typeof cdText === 'function' ? cdText : undefined,
    chordHTML: typeof chordHTML === 'function' ? chordHTML : undefined, plan: opts.plan, date: () => new Date().toLocaleDateString([], {weekday: 'long', day: 'numeric', month: 'long'}), ...ctx});

  async function drawBackground(){
    const b = L.background, key = JSON.stringify(b); if (key === bgKey) return; bgKey = key;
    bgEl.style.background = b.kind === 'color' ? b.color : b.kind === 'none' && kind !== 'stream' ? '#000000' : 'transparent';
    const mk = b.kind === 'media' && b.mediaId ? b.mediaId + '|' + !!b.video : '';
    if (mk && mk === bgMediaKey) { fitAll(bgEl, b.fit || 'cover'); return; }   // only its fit changed (also while it loads: see below)
    // each new choice gets a token; only the answer for the latest one is drawn (A, then B, then A again while both
    // are loading draws A once)
    const tok = ++bgTok; bgMediaKey = mk; unloadIn(bgEl); bgEl.innerHTML = '';
    if (!mk) return;
    const url = await fetchURL(b.mediaId); if (!alive || tok !== bgTok) return;
    if (!url) { if (opts.preview) bgEl.innerHTML = '<div class="laymiss">Missing background picture or video</div>'; return; }
    bgEl.appendChild(mediaEl(url, b.video, (L && L.background && L.background.fit) || 'cover'));   // the fit chosen now, not when it was asked for
  }
  function mediaEl(url, video, fitMode){
    const el = document.createElement(video ? 'video' : 'img');
    Object.assign(el.style, {width: '100%', height: '100%', objectFit: fitMode || 'cover', display: 'block'});
    if (video) Object.assign(el, {muted: true, loop: true, autoplay: true, playsInline: true}); el.src = url;
    if (video) el.play?.().catch(() => {});
    return el;
  }
  // draw a shared video's frames into a canvas in n (the group's video may move to another element: always read grp.v)
  function mirrorInto(n, grp, fitMode){
    const c = document.createElement('canvas'); c.style.cssText = `width:100%;height:100%;object-fit:${fitMode || 'cover'};display:block`; n.inner.appendChild(c);
    const g = c.getContext('2d'); let on = true, pending = 0, seq = 0, cb = 0, cbV = null, last = '';
    // at most one frame callback waits at a time: an earlier one is cancelled before a new one is asked for
    const cancel = () => { if (pending) { clearTimeout(pending); pending = 0; wds--; } if (cb && cbV) { try { cbV.cancelVideoFrameCallback(cb); } catch {} cbs--; } cb = 0; cbV = null; };
    n.mirror = () => { on = false; cancel(); grp.mirrors.delete(n); }; n.group = grp; grp.mirrors.add(n);
    // the next frame: a video frame callback while it plays, with a timer as a watchdog (a video that was just moved
    // or isn't composited gives no frame callbacks); whichever comes first draws, the other is cancelled. A paused
    // or not yet playable video is looked at every 250 ms and drawn only when its frame changed.
    // (the one that fired is forgotten; the other is still waiting and is cancelled by the next cancel())
    const next = () => { cancel(); const my = ++seq, run = () => { if (my === seq) draw(); }, v = grp.v;
      const playing = v && !v.paused && v.isConnected && v.readyState >= 2;
      if (playing && v.requestVideoFrameCallback) { cbV = v; cb = v.requestVideoFrameCallback(() => { cb = 0; cbV = null; cbs--; run(); }); cbs++; }
      pending = setTimeout(() => { pending = 0; wds--; run(); }, 250); wds++; };
    const draw = () => { if (!on || !alive) return cancel(); if (orphaned()) return destroy(); const v = grp.v; if (!v) return cancel();
      if (v.videoWidth && v.readyState >= 2) { const f = v.currentTime + '|' + v.videoWidth + '|' + v.videoHeight;
        // a paused video's frame is drawn once (again only after a seek or a new size); a playing one every frame
        if (!v.paused || f !== last) { last = f; if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; } g.drawImage(v, 0, 0); } }
      next(); };
    draw();
  }
  // a picture or video element's media (a video already decoded by another element is drawn from it). tok: this
  // request's token; an answer that comes after the element changed again is dropped.
  async function mediaInto(n, tok, id, fitMode, wantVideo){
    const url = await fetchURL(id); if (!alive || n.tok !== tok) return;
    n.inner.innerHTML = '';
    if (!url) { n.inner.innerHTML = opts.preview ? `<div class="laymiss">Missing ${wantVideo ? 'video' : 'picture'}</div>` : ''; return; }
    if (!wantVideo) { n.inner.appendChild(mediaEl(url, false, fitMode)); return; }
    const grp = videos.get(id);
    if (grp && grp.v && grp.owner !== n) { mirrorInto(n, grp, fitMode); return; }   // already decoded by another element
    const v = mediaEl(url, true, fitMode); v.loop = (n.e.bind || {}).loop !== false; n.video = v; videos.set(id, {v, owner: n, mirrors: new Set()}); n.inner.appendChild(v);
  }
  // the element decoding a shared video goes: the video moves to one of the elements drawing it, which stops drawing
  function handOver(n){
    if (!alive) return false;   // the whole view is going
    for (const [id, grp] of videos) if (grp.owner === n) {
      const heir = grp.mirrors.values().next().value;
      if (!heir) { videos.delete(id); return false; }
      heir.mirror(); heir.mirror = null; heir.group = null; heir.inner.innerHTML = '';
      const v = grp.v, t = v.currentTime; heir.inner.appendChild(v); grp.owner = heir; heir.video = v; n.video = null;
      v.style.objectFit = (heir.e.style && heir.e.style.fit) || 'cover'; v.loop = (heir.e.bind || {}).loop !== false;
      if (Math.abs(v.currentTime - t) > 0.05) try { v.currentTime = t; } catch {}
      v.play?.().catch(() => {});
      return true;
    }
    return false;
  }
  function releaseNode(n){
    n.tok = ++tokens;   // drop any media still on its way to it
    if (n.mirror) n.mirror(); n.mirror = null; n.group = null;
    if (n.video && !handOver(n)) { unload(n.video); for (const [k, g] of videos) if (g.v === n.video) videos.delete(k); }
    if (n.stage && n.stage.destroy) n.stage.destroy();   // its timer, observer and videos (1.38.2)
    n.video = null; n.stage = null; n.cam = null; unloadIn(n.inner); n.inner.innerHTML = '';
  }
  // what changes a picture, video or logo in place (no new file): fit, and a video's looping
  function present(n, e){
    const pk = JSON.stringify([e.style && e.style.fit, e.bind && e.bind.loop]); if (n.presKey === pk) return; n.presKey = pk;
    fitAll(n.inner, (e.style && e.style.fit) || (e.type === 'logo' ? 'contain' : 'cover'));
    if (n.video) n.video.loop = (e.bind || {}).loop !== false;
  }
  function look(n, e){
    const th = (S && S.theme) || {}, tf = SL_TYPES[e.type].text ? [th.font || '', th.color || ''] : 0;   // text left on the theme follows it
    const key = JSON.stringify([e.x, e.y, e.w, e.h, e.rot, e.opacity, e.style, e.type, tf]); if (n.lookKey === key) return; n.lookKey = key; n.fitKey = '';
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
  function refit(){ for (const n of nodes.values()) if (!n.el.hidden && SL_TYPES[n.e.type].text && n.e.type !== 'ticker' && n.e.type !== 'sermonNotes') fitText(n); }
  function setText(n, text, ph){
    const shown = text || (ph ? placeholder(ph) : '');
    n.inner.classList.toggle('layph', !text && !!shown);
    if (!n.txt) { n.inner.innerHTML = ''; n.txt = document.createElement('div'); n.txt.className = 'laytxt'; n.inner.appendChild(n.txt); }
    n.txt.textContent = shown;
  }
  function content(n, e){
    const r = slBind(e, S, bindCtx()), ph = SL_SAMPLE_TEXT[e.type];
    const key = r.key + (opts.preview ? '|p' : '') + slDrawKey(e, n); const media = e.type === 'image' || e.type === 'video' || e.type === 'logo';
    if (n.dataKey === key && e.type !== 'camera' && e.type !== 'currentSlide') { if (media) present(n, e); return; }
    const changed = n.dataKey !== key; n.dataKey = key;
    switch (e.type) {
      case 'image': case 'video': if (changed) { releaseNode(n); n.txt = null; n.presKey = '';
        if (!r.mediaId) { n.inner.innerHTML = opts.preview ? `<div class="laymiss">Choose a ${e.type === 'video' ? 'video' : 'picture'}</div>` : ''; break; }
        mediaInto(n, n.tok, r.mediaId, e.style.fit, e.type === 'video').then(() => { n.presKey = ''; if (alive) present(n, n.e); }); } break;
      case 'logo': { releaseNode(n); n.txt = null; n.presKey = ''; const tok = n.tok;
        if (r.mediaId) fetchURL(r.mediaId).then(u => { if (!alive || n.tok !== tok) return; if (u) { n.inner.innerHTML = ''; n.inner.appendChild(mediaEl(u, false, n.e.style.fit || 'contain')); } else setText(n, r.text, 'Logo'); });
        else setText(n, r.text, 'Logo'); break; }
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
  // the parts of an element's own settings its drawing depends on (besides what it shows): a change redraws it.
  // Pictures, videos and logos are left out: their fit and looping change in place (present).
  function slDrawKey(e, n){ const st = e.style || {};
    switch (e.type) {
      case 'qr': return '|' + [st.color, st.bgColor].join('|');
      case 'ticker': return '|' + [st.speed, st.size, e.w].join('|');
      case 'lowerThird': return '|' + (st.accent || '');
      case 'sermonNotes': return '|' + [st.size, st.lineHeight, e.w, e.h, n.lookKey].join('|');
      default: return '';
    } }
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
      // hidden on a screen (published copies leave hidden elements out; this is for any that come anyway): it lets go of
      // its video (handed to another element showing it), camera and media, and is drawn again when shown
      if (n.el.hidden) { if (n.dataKey) { releaseNode(n); n.txt = null; n.dataKey = ''; n.presKey = ''; n.stageKey = ''; } return; }
      look(n, e); content(n, e);
    });
    refit();
  }
  const ticking = () => L && L.elements.some(e => e.type === 'clock' || e.type === 'countdown' || (e.type === 'text' && /\{(plan|date)\}/.test(e.bind.text || '')));
  // a view whose page part was thrown away without destroy() (a preview replaced) stops its own timer
  function tick(){ if (!alive || !L) return; if (orphaned()) return destroy(); for (const n of nodes.values()) if (!n.el.hidden && (n.e.type === 'clock' || n.e.type === 'countdown' || n.e.type === 'text')) { content(n, n.e); fitText(n); } }
  function destroy(){ if (!alive) return; alive = false; clearInterval(timer); timer = null; ro.disconnect();
    for (const n of nodes.values()) releaseNode(n); nodes.clear(); videos.clear(); unloadIn(bgEl); bgEl.innerHTML = ''; root.remove(); SL_VIEWS.delete(api); }
  const api = {
    el: root, canvas: cv,
    // layout: a published layout (slPublic) or a draft body ({canvas, background, elements}); state: the screen's state
    render(layout, state, extra){
      if (!alive) return; if (orphaned()) return destroy();
      S = state || {}; ctx = extra || {};
      const sizeChanged = !L || L.canvas.w !== layout.canvas.w || L.canvas.h !== layout.canvas.h;
      L = layout; cv.style.width = L.canvas.w + 'px'; cv.style.height = L.canvas.h + 'px'; if (sizeChanged) fit();
      drawBackground(); sync();
      const t = ticking(); if (t && !timer) timer = setInterval(tick, 500); else if (!t && timer) { clearInterval(timer); timer = null; }
    },
    setView(scale, ox, oy){ cv.style.transform = `translate(${ox}px, ${oy}px) scale(${scale})`; },
    node: id => nodes.get(id) && nodes.get(id).el,
    destroy,
    get alive(){ return alive; },
    // for the tests: what the view holds
    _stats: () => ({nodes: nodes.size, videos: videos.size, timer: !!timer, decoding: [...root.querySelectorAll('video')].length,
      mirrors: [...nodes.values()].filter(n => n.mirror).length, bg: bgEl.childElementCount, callbacks: cbs, timers: wds + (timer ? 1 : 0)}),
  };
  SL_VIEWS.add(api);
  return api;
}
