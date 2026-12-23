"use strict";
/* --- Visual presentations (1.39): drawing a slide. ---------------------------------------------------------------
   createDeckView(host, opts) draws a resolved slide ({canvas, background, elements}, from pdResolve / a live slide's
   vis) scaled into host, the way createLayoutView draws a layout. The screens use it for a slide's elements (the
   stage draws the slide's background in its own background layer: see stage.js, so a background video carries on
   from slide to slide); the designer and the slide thumbnails use it whole. Everything is drawn with DOM nodes and
   text nodes: nothing a deck holds is ever parsed as HTML. opts: mediaURL(id) → url, preview (placeholders for
   what is missing, hidden elements shown faded), noBackground, logoId, still (a thumbnail: videos show one frame). Loaded in every window. --- */
const PD_VIEWS = new Set();   // views not yet destroyed
const pdHex = (v, d = '') => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
const pdN = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
const pdRgba = (h, a) => { h = pdHex(h, '#000000'); return `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${pdN(a, 0, 1, 1)})`; };
// a colour, gradient or nothing, as CSS (pictures and videos are elements: pdBgEl)
function pdBgCss(b){
  if (!b || b.kind === 'none') return 'transparent';
  if (b.kind === 'linear') return `linear-gradient(${pdN(b.angle, 0, 360, 180)}deg, ${pdHex(b.color, '#000000')}, ${pdHex(b.color2, '#1b2a4a')})`;
  if (b.kind === 'radial') return `radial-gradient(circle at ${pdN(b.focusX, 0, 100, 50)}% ${pdN(b.focusY, 0, 100, 50)}%, ${pdHex(b.color2, '#1b2a4a')}, ${pdHex(b.color, '#000000')})`;
  if (b.kind === 'image' || b.kind === 'video') return pdHex(b.color, '#000000');
  return pdHex(b.color, '#000000');
}
// A background as an element: its colour or gradient, its picture or video (fit, focus, blur, brightness, opacity)
// and its dimming. Resolves once the picture's address is known (not when it has loaded).
async function pdBgEl(b, mediaURL, preview, still){
  const d = document.createElement('div'); d.className = 'pdbg'; d.style.background = pdBgCss(b);
  if (!b || (b.kind !== 'image' && b.kind !== 'video')) return d;
  const url = b.mediaId ? await Promise.resolve().then(() => mediaURL(b.mediaId)).catch(() => null) : null;
  if (!url) { if (preview) { const m = document.createElement('div'); m.className = 'laymiss'; m.textContent = 'Missing background picture or video'; d.appendChild(m); } return d; }
  const v = b.kind === 'video', el = document.createElement(v ? 'video' : 'img');
  const fit = b.fit === 'crop' ? 'cover' : ['cover', 'contain', 'fill'].includes(b.fit) ? b.fit : 'cover';
  Object.assign(el.style, {position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: fit, objectPosition: `${pdN(b.focusX, 0, 100, 50)}% ${pdN(b.focusY, 0, 100, 50)}%`,
    opacity: pdN(b.opacity, 0, 1, 1), filter: [b.blur ? `blur(${pdN(b.blur, 0, 40, 0)}px)` : '', +b.brightness && +b.brightness !== 1 ? `brightness(${pdN(b.brightness, 0.2, 2, 1)})` : ''].join(' ').trim()});
  if (b.blur) el.style.transform = 'scale(1.06)';   // a blurred picture's edges stay out of sight
  if (v) { Object.assign(el, {muted: true, loop: b.loop !== false, autoplay: !still, playsInline: true}); if (b.muted !== false) el.dataset.mute = '1'; }
  if (v && still) { el.preload = 'metadata'; el.onloadedmetadata = () => { el.currentTime = Math.min(0.5, (el.duration || 1) / 2); }; }
  el.src = url; if (v && !still) el.play?.().catch(() => {});
  d.appendChild(el);
  if (+b.dim > 0) { const k = document.createElement('div'); k.className = 'pddim'; k.style.background = `rgba(0,0,0,${pdN(b.dim, 0, 0.9, 0)})`; d.appendChild(k); }
  return d;
}
// Rich text as nodes. Run sizes are kept relative to the box's size (em), so shrinking the box shrinks them all.
function pdTextNodes(doc, box){
  const root = document.createElement('div'); root.className = 'pdtxt';
  const base = pdN(box.size, 8, 600, 72); let list = null, listKind = '';
  for (const p of (doc && Array.isArray(doc.paras) ? doc.paras : [])) {
    let host = root;
    if (p.list === 'bullet' || p.list === 'number') {
      if (!list || listKind !== p.list) { list = document.createElement(p.list === 'number' ? 'ol' : 'ul'); listKind = p.list; root.appendChild(list); }
      host = document.createElement('li'); list.appendChild(host);
    } else { list = null; listKind = ''; host = document.createElement('div'); root.appendChild(host); }
    host.className = 'pdp'; if (p.align) host.style.textAlign = p.align;
    const runs = Array.isArray(p.runs) ? p.runs : [];
    if (!runs.length) host.appendChild(document.createElement('br'));
    for (const r of runs) {
      const s = document.createElement('span'); s.textContent = String(r.t || '');
      if (r.b) s.style.fontWeight = '700'; if (r.i) s.style.fontStyle = 'italic'; if (r.u) s.style.textDecoration = 'underline';
      if (pdHex(r.color)) s.style.color = r.color; if (+r.size) s.style.fontSize = (pdN(r.size, 8, 600, base) / base) + 'em';
      if (r.font) s.style.fontFamily = String(r.font); if (r.case === 'upper' || r.case === 'lower') s.style.textTransform = r.case + 'case';
      host.appendChild(s);
    }
  }
  return root;
}
// Shapes and decorations: SVG drawn from checked numbers and colours only.
const PD_DECOR_PATHS = {
  star: 'M50 4 L61 38 L97 38 L68 59 L79 94 L50 73 L21 94 L32 59 L3 38 L39 38 Z',
  burst: 'M50 0 L58 30 L85 15 L70 42 L100 50 L70 58 L85 85 L58 70 L50 100 L42 70 L15 85 L30 58 L0 50 L30 42 L15 15 L42 30 Z',
  chevron: 'M0 20 L50 60 L100 20 L100 42 L50 82 L0 42 Z',
  wave: 'M0 60 C 15 35, 35 35, 50 60 S 85 85, 100 60 L100 100 L0 100 Z',
  corner: 'M0 0 L100 0 L100 12 L12 12 L12 100 L0 100 Z',
  frame: 'M0 0 H100 V100 H0 Z M8 8 V92 H92 V8 Z',
  divider: 'M0 48 H40 L50 38 L60 48 H100 V52 H60 L50 62 L40 52 H0 Z',
  badge: 'M50 0 L62 12 L79 9 L84 26 L100 33 L93 50 L100 67 L84 74 L79 91 L62 88 L50 100 L38 88 L21 91 L16 74 L0 67 L7 50 L0 33 L16 26 L21 9 L38 12 Z',
  ribbon: 'M0 30 H100 L88 50 L100 70 H0 L12 50 Z',
  circles: 'M20 50 A12 12 0 1 0 20.01 50 Z M50 50 A12 12 0 1 0 50.01 50 Z M80 50 A12 12 0 1 0 80.01 50 Z',
};
const PD_DECOR_EVEN = new Set(['frame']);
function pdShapeSvg(e){
  const w = pdN(e.w, 1, 20000, 100), h = pdN(e.h, 1, 20000, 100), sw = pdN(e.strokeWidth, 0, 60, 0), st = pdHex(e.stroke), op = pdN(e.fillOpacity, 0, 1, 1);
  const fill = pdHex(e.fill), F = fill ? `fill="${fill}" fill-opacity="${op}"` : 'fill="none"', S = st && sw ? `stroke="${st}" stroke-width="${sw}"` : '';
  const svg = inner => `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" overflow="visible">${inner}</svg>`;
  if (e.type === 'decor') {
    const p = PD_DECOR_PATHS[e.preset] || PD_DECOR_PATHS.star, sx = w / 100, sy = h / 100;
    return svg(`<path d="${p}" transform="scale(${sx} ${sy})" ${PD_DECOR_EVEN.has(e.preset) ? 'fill-rule="evenodd"' : ''} fill="${pdHex(e.fill, '#d9a441')}" fill-opacity="${op}" ${st && sw ? `stroke="${st}" stroke-width="${sw / Math.max(sx, sy)}"` : ''}/>`);
  }
  if (e.shape === 'ellipse') return svg(`<ellipse cx="${w / 2}" cy="${h / 2}" rx="${Math.max(0, w / 2 - sw / 2)}" ry="${Math.max(0, h / 2 - sw / 2)}" ${F} ${S}/>`);
  if (PD_SHAPE_PATHS[e.shape]) return svg(`<path d="${PD_SHAPE_PATHS[e.shape]}" transform="translate(${sw / 2} ${sw / 2}) scale(${Math.max(1, w - sw) / 100} ${Math.max(1, h - sw) / 100})" fill-rule="evenodd" stroke-linejoin="round" vector-effect="non-scaling-stroke" ${F} ${S}/>`);   // 1.44
  if (e.shape === 'line' || e.shape === 'arrow') {
    const c = st || fill || '#ffffff', t = Math.max(1, sw || Math.min(h, 8)), y = h / 2, head = Math.min(w / 3, t * 3.2);
    const a0 = e.shape === 'arrow' && e.arrowStart, a1 = e.shape === 'arrow' && e.arrowEnd !== false;
    const x0 = a0 ? head * 0.9 : 0, x1 = a1 ? w - head * 0.9 : w;
    let out = `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${c}" stroke-opacity="${op}" stroke-width="${t}"/>`;
    if (a1) out += `<path d="M${w} ${y} L${w - head} ${y - head * 0.6} L${w - head} ${y + head * 0.6} Z" fill="${c}" fill-opacity="${op}"/>`;
    if (a0) out += `<path d="M0 ${y} L${head} ${y - head * 0.6} L${head} ${y + head * 0.6} Z" fill="${c}" fill-opacity="${op}"/>`;
    return svg(out);
  }
  const r = pdN(e.radius, 0, Math.min(w, h) / 2, 0);
  return svg(`<rect x="${sw / 2}" y="${sw / 2}" width="${Math.max(0, w - sw)}" height="${Math.max(0, h - sw)}" rx="${r}" ${F} ${S}/>`);
}
// A countdown's and a clock's words now.
function pdLiveText(e, shownAt, now = Date.now()){
  if (e.type === 'clock') { const d = new Date(now);
    return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', ...(e.seconds ? {second: '2-digit'} : {}), hour12: e.format !== '24'}); }
  let end;
  if (e.mode === 'time') { const [hh, mm] = String(e.time || '10:30').split(':').map(Number), t = new Date(now); t.setHours(hh || 0, mm || 0, 0, 0); end = t.getTime(); }
  else end = (shownAt || now) + pdN(e.mins, 0, 600, 5) * 60000;
  const left = Math.ceil((end - now) / 1000);
  if (left <= 0) return e.endText || '0:00';
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
function createDeckView(hostEl, opts = {}){
  const mediaURL = opts.mediaURL || (() => null);
  const root = document.createElement('div'); root.className = 'pdhost'; hostEl.appendChild(root);
  const cv = document.createElement('div'); cv.className = 'pdcv'; root.appendChild(cv);
  const bgBox = document.createElement('div'); bgBox.className = 'pdbgbox'; cv.appendChild(bgBox);
  const nodes = new Map();   // element id → {el, inner, key, tok, fitKey}
  let offFit = null, V = null, alive = true, bgKey = '', bgTok = 0, timer = null, tokens = 0, shownAt = Date.now(), seen = false, slideKey = '';
  const fetchURL = id => Promise.resolve().then(() => mediaURL(id)).catch(() => null);
  const unload = box => { for (const v of box.querySelectorAll('video')) if (v.getAttribute('src')) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} } };
  const orphaned = () => { if (root.isConnected) { seen = true; return false; } return seen; };
  const fit = () => { if (!V || opts.manual) return; const s = Math.min(root.clientWidth / V.canvas.w, root.clientHeight / V.canvas.h) || 0.0001;
    cv.style.transform = `translate(${(root.clientWidth - V.canvas.w * s) / 2}px, ${(root.clientHeight - V.canvas.h * s) / 2}px) scale(${s})`; };
  const ro = new ResizeObserver(() => { if (orphaned()) return destroy(); fit(); for (const n of nodes.values()) n.fitKey = ''; refit(); }); ro.observe(root);
  // 1.44: words are measured again when a font has arrived, so thumbnails and screens agree on their size
  const fonts = typeof document !== 'undefined' && document.fonts, onFont = () => { if (!alive) return; if (orphaned()) return destroy(); for (const n of nodes.values()) { n.fitKey = ''; if (n.e.type === 'chart') content(n, n.e); } refit(); }; if (fonts && fonts.addEventListener) fonts.addEventListener('loadingdone', onFont);
  async function drawBg(){
    const b = opts.noBackground ? null : V.background, key = JSON.stringify(b || null); if (key === bgKey) return; bgKey = key;
    const tok = ++bgTok; const el = b ? await pdBgEl(b, mediaURL, opts.preview, opts.still) : null;
    if (!alive || tok !== bgTok) { if (el) unload(el); return; }
    unload(bgBox); bgBox.innerHTML = ''; if (el) bgBox.appendChild(el);
  }
  function miss(n, t){ if (!opts.preview) return; const m = document.createElement('div'); m.className = 'laymiss'; m.textContent = t; n.inner.appendChild(m); }
  function media(n, e, video){
    const tok = n.tok, id = e.mediaId;
    if (!id) return miss(n, video ? 'Choose a video' : 'Choose a picture');
    fetchURL(id).then(url => { if (!alive || n.tok !== tok) return; if (!url) return miss(n, 'Missing picture or video');
      const el = document.createElement(video ? 'video' : 'img');
      Object.assign(el.style, {width: '100%', height: '100%', display: 'block', objectFit: ['cover', 'contain', 'fill'].includes(e.fit) ? e.fit : (e.type === 'logo' ? 'contain' : 'cover'),
        objectPosition: `${pdN(e.focusX, 0, 100, 50)}% ${pdN(e.focusY, 0, 100, 50)}%`});
      pdPictureStyle(el, e);
      if (video) { Object.assign(el, {muted: true, loop: e.loop !== false, autoplay: !opts.still, playsInline: true}); el.dataset.mute = '1'; }
      if (video && opts.still) { el.preload = 'metadata'; el.onloadedmetadata = () => { el.currentTime = Math.min(0.5, (el.duration || 1) / 2); }; }   // a thumbnail shows one frame
      el.src = url; if (video && !opts.still) el.play?.().catch(() => {});
      n.inner.appendChild(el); });
  }
  function boxStyle(n, b){
    const s = n.inner.style;
    Object.assign(s, {fontFamily: b.font || '"Segoe UI", Arial, sans-serif', color: pdHex(b.color, '#ffffff'), fontWeight: b.bold ? 700 : 400, fontStyle: b.italic ? 'italic' : 'normal',
      textTransform: b.case === 'upper' || b.case === 'lower' ? b.case + 'case' : 'none', textAlign: b.align || 'center', padding: pdN(b.padding, 0, 400, 0) + 'px',
      letterSpacing: +b.letter ? pdN(b.letter, -20, 100, 0) + 'px' : '', lineHeight: String(pdN(b.line, 0.5, 4, 1.2)),
      justifyContent: {top: 'flex-start', middle: 'center', bottom: 'flex-end'}[b.valign] || 'center',
      background: pdHex(b.fill) ? pdRgba(b.fill, b.fillOpacity) : '', borderRadius: pdN(b.radius, 0, 2000, 0) + 'px',
      textShadow: b.shadow ? '0 3px 12px rgba(0,0,0,.85), 0 1px 3px rgba(0,0,0,.9)' : 'none'});
    if (+b.outline) Object.assign(s, {webkitTextStroke: `${pdN(b.outline, 0, 20, 0)}px ${pdHex(b.outlineColor, '#000000')}`, paintOrder: 'stroke fill'}); else s.webkitTextStroke = '';
  }
  function content(n, e){
    const tok = n.tok = ++tokens; unload(n.inner); n.inner.innerHTML = ''; n.fitKey = ''; n.text = null; void tok;
    const st = n.inner.style; st.background = ''; st.borderRadius = ''; st.border = ''; st.padding = ''; st.overflow = '';
    if (PD_BOXED_VIEW.has(e.type) && e.type !== 'logo') boxStyle(n, e.type === 'chart' ? {...e.box, padding: 0} : e.box || {});
    switch (e.type) {
      case 'rich': case 'scriptureRef': {
        const t = pdTextNodes(e.doc, e.box || {}); n.text = t;
        if (!pdDocText(e.doc).trim() && opts.preview) { t.classList.add('layph'); t.textContent = e.type === 'rich' ? 'Text' : 'Reference'; }
        n.inner.appendChild(t); break; }
      case 'scripture': { const t = pdTextNodes(e.doc, e.box || {}); n.text = t;
        if (e.ref) { const r = document.createElement('div'); r.className = 'pdref'; r.textContent = e.ref + (e.tr ? ` (${e.tr})` : ''); t.appendChild(r); }
        if (!pdDocText(e.doc).trim() && !e.ref && opts.preview) { t.classList.add('layph'); t.textContent = 'Scripture'; }
        n.inner.appendChild(t); break; }
      case 'countdown': case 'clock': { const t = document.createElement('div'); t.className = 'pdtxt'; t.textContent = pdLiveText(e, shownAt); n.text = t; n.inner.appendChild(t); break; }
      case 'image': case 'video': {
        Object.assign(st, {borderRadius: pdN(e.radius, 0, 2000, 0) + 'px', overflow: 'hidden', border: +e.border ? `${pdN(e.border, 0, 60, 0)}px solid ${pdHex(e.borderColor, '#ffffff')}` : ''});
        media(n, e, e.type === 'video'); break; }
      case 'logo': { const id = e.mediaId || opts.logoId || '';
        if (id) media(n, {...e, mediaId: id}, false); else miss(n, 'Church logo (set in the brand kit)'); break; }
      case 'shape': case 'decor': n.inner.innerHTML = pdShapeSvg(e); break;   // built from checked numbers and colours only
      case 'table': { const t = pdTableNodes(e); n.text = t; n.inner.appendChild(t); break; }
      case 'chart': n.inner.appendChild(pdChartNode(e)); break;
      case 'qr': { const m = e.text && typeof QR !== 'undefined' ? QR.encode(e.text) : null;
        Object.assign(st, {background: pdHex(e.bgColor, '#ffffff'), padding: pdN(e.padding, 0, 200, 16) + 'px', borderRadius: pdN(e.radius, 0, 2000, 0) + 'px'});
        if (!m) { miss(n, 'Type a link for the QR code'); break; }
        const N = m.length; let p = ''; m.forEach((row, y) => row.forEach((v, x) => { if (v) p += `M${x} ${y}h1v1h-1z`; }));
        n.inner.innerHTML = `<svg viewBox="0 0 ${N} ${N}" width="100%" height="100%" shape-rendering="crispEdges"><path d="${p}" fill="${pdHex(e.color, '#000000')}"/></svg>`; break; }
    }
  }
  // the text's size: the box's size, made smaller (down to its minimum) until it fits, when the box shrinks text
  function fitText(n){
    const e = n.e, b = e.box || {}, t = n.inner, key = n.key; if (!n.text || n.fitKey === key || !t.isConnected || !t.clientHeight) return; n.fitKey = key;
    const size = pdN(b.size, 8, 600, 72), max = b.fit === 'grow' ? Math.max(size, pdN(b.maxSize, 8, 600, 600)) : size, inner = n.text;   // 1.44: 'grow' fills the box, up to its largest size
    const fits = s => { t.style.fontSize = s + 'px'; return inner.scrollHeight <= t.clientHeight - 2 * pdN(b.padding, 0, 400, 0) + 1 && inner.scrollWidth <= t.clientWidth + 1; };
    n.over = false; if (b.fit === 'none') { n.over = !fits(max); return; }
    const min = Math.min(max, pdN(b.minSize, 8, 600, 24)), s = slFitSize(fits, max, min); n.over = !fits(s); n.size = s;   // over: its words don't fit even at the smallest size
  }
  function refit(){ for (const n of nodes.values()) fitText(n); if (opts.onFit) opts.onFit(); }
  // 1.44: elements coming in or going out (draw.js). Each is held at its first place until its turn; nothing is left behind after.
  const moves = new Set();
  function halt(){ for (const a of moves) a.cancel(); moves.clear(); }
  function play(way = 'in', wait = 0){
    halt(); const plan = pdAnimPlan(V ? V.elements : [], way);
    for (const x of plan.items) { const n = nodes.get(x.id); if (!n) continue;
      const a = n.inner.animate(pdAnimFrames(n.e, x, way, V.canvas), {duration: x.ms, delay: wait + x.delay, easing: way === 'in' ? 'cubic-bezier(.2,.7,.2,1)' : 'cubic-bezier(.6,0,.9,.4)', fill: way === 'in' ? 'backwards' : 'both'});
      moves.add(a); if (way === 'in') a.onfinish = () => { a.cancel(); moves.delete(a); }; }
    return plan.items.length ? wait + plan.total : 0;
  }
  function sync(){
    const els = V.elements.filter(e => e && PD_TYPES[e.type] && (opts.preview || !e.hidden)), want = new Set(els.map(e => e.id));
    for (const [id, n] of nodes) if (!want.has(id)) { n.tok = ++tokens; unload(n.el); n.el.remove(); nodes.delete(id); }
    els.forEach((e, i) => {
      let n = nodes.get(e.id);
      if (!n) { const el = document.createElement('div'); el.className = 'pdel pd-' + e.type; el.dataset.id = e.id;
        const inner = document.createElement('div'); inner.className = 'pdin'; el.appendChild(inner); n = {el, inner}; nodes.set(e.id, n); }
      n.e = e; n.el.style.zIndex = i + 1; n.el.classList.toggle('layhid', !!e.hidden);
      if (cv.children[i + 1] !== n.el) cv.insertBefore(n.el, cv.children[i + 1] || null);
      Object.assign(n.el.style, {left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${pdN(e.rot, -360, 360, 0)}deg)` : '', opacity: pdN(e.opacity, 0, 1, 1)});
      const key = JSON.stringify([e, opts.logoId || '']);   // the whole element: its geometry is set above, the rest redraws it
      if (n.key !== key) { n.key = key; content(n, e); }
    });
    if (offFit) offFit(); offFit = whenDrawn(refit);
  }
  const ticking = () => V && V.elements.some(e => e.type === 'clock' || e.type === 'countdown');
  function tick(){ if (!alive || !V) return; if (orphaned()) return destroy();
    for (const n of nodes.values()) if ((n.e.type === 'clock' || n.e.type === 'countdown') && n.text) { const t = pdLiveText(n.e, shownAt); if (n.text.textContent !== t) n.text.textContent = t; } }
  function destroy(){ if (!alive) return; alive = false; if (offFit) offFit(); halt(); if (fonts && fonts.removeEventListener) fonts.removeEventListener('loadingdone', onFont); clearInterval(timer); timer = null; ro.disconnect();
    for (const n of nodes.values()) n.tok = ++tokens; unload(root); nodes.clear(); root.remove(); PD_VIEWS.delete(api); }
  const api = {
    el: root, canvas: cv,
    // vis: {canvas, background, elements}; key: the slide's id (a countdown starts again on a new slide)
    render(vis, key = ''){
      if (!alive || !vis || !vis.canvas) return; if (orphaned()) return destroy();
      if (key !== slideKey) { slideKey = key; shownAt = Date.now(); }
      const sized = !V || V.canvas.w !== vis.canvas.w || V.canvas.h !== vis.canvas.h;
      V = vis; cv.style.width = V.canvas.w + 'px'; cv.style.height = V.canvas.h + 'px'; if (sized) fit();
      drawBg(); sync();
      const t = ticking(); if (t && !timer) timer = setInterval(tick, 500); else if (!t && timer) { clearInterval(timer); timer = null; }
    },
    setView(scale, ox, oy){ cv.style.transform = `translate(${ox}px, ${oy}px) scale(${scale})`; },
    node: id => nodes.get(id) && nodes.get(id).el,
    play, halt, plan: way => pdAnimPlan(V ? V.elements : [], way),
    overflow: () => [...nodes.values()].filter(n => n.over).map(n => n.e.id), sizeOf: id => (nodes.get(id) || {}).size || 0, textHeight: id => { const n = nodes.get(id); if (!n || !n.text || !PD_TYPES[n.e.type].text) return 0; const s = n.inner.style.fontSize; n.inner.style.fontSize = pdN(n.e.box.size, 8, 600, 72) + 'px'; const h = n.text.offsetHeight + 2 * pdN(n.e.box.padding, 0, 400, 0); n.inner.style.fontSize = s; return h; },
    refit: () => { for (const n of nodes.values()) n.fitKey = ''; refit(); },
    destroy,
    get alive(){ return alive; },
    stray: () => alive && orphaned(),
    _stats: () => ({nodes: nodes.size, timer: !!timer, videos: root.querySelectorAll('video').length, bg: bgBox.childElementCount, moving: moves.size}),
  };
  for (const v of PD_VIEWS) if (v.stray()) v.destroy();   // taken off the page without a word: the observer above only tells while the window is drawn
  PD_VIEWS.add(api);
  return api;
}
const PD_BOXED_VIEW = new Set(['rich', 'scripture', 'scriptureRef', 'countdown', 'clock', 'logo', 'table', 'chart']);
