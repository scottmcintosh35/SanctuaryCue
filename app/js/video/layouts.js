"use strict";
/* --- Layouts: cameras and the slide in boxes on one screen (picture-in-picture, side by side, camera over the slides,
   the slide beside the camera). Loaded in every window, before the stage, which draws them as a background.
   A layout as the screens get it:
     {kind: 'layout', id, back: SRC, boxes: [{src: SRC, x, y, w, h, r, bw, bc, shadow, crop: {l, r, t, b}}]}
   where SRC is a camera {kind: 'camera', deviceId, w, h, fps, name, frame}, 'slide' (the slide with its words and
   background, drawn small), {color} or null (black). x, y, w, h are parts of the screen (0–1); r and bw are pixels on a
   1920-wide screen. When a layout shows the slide, the screen's own words are hidden (they are in the slide's box). --- */
const layUsesSlide = sp => !!sp && sp.kind === 'layout' && (sp.back === 'slide' || sp.boxes.some(b => b.src === 'slide'));
// what must stay the same for a layout to be changed in place (box positions, styles and framing can change live)
function srcKey(sp){
  if (!sp) return 'x';
  if (sp === 'slide') return 'slide';
  if (sp.color) return 'c' + sp.color;
  if (sp.kind === 'camera') return 'cam' + camKey(sp);
  if (sp.kind === 'media') return 'm' + sp.mediaId;
  if (sp.kind === 'layout') return JSON.stringify(['L', srcKey(sp.back), sp.boxes.map(b => srcKey(b.src))]);
  return 'x';
}
// a picture for one source: a camera or a layout, with an optional T-bar mix over it; .apply(spec) updates it in place
function srcPicture(sp, ctx = {}){
  const el = sp.kind === 'layout' ? layoutPicture(sp, ctx) : camPicture(sp, {frame: sp.frame, hold: !!sp.hold, label: ctx.label !== false});
  const own = sp.kind === 'layout' ? el.applyOwn : b => el.setFrame(b.frame);
  if (sp.mix && sp.mix.src) { const top = srcPicture(sp.mix.src, {...ctx, label: false}); top.classList.add('cammix'); top.style.opacity = sp.mix.a || 0; el.appendChild(top); el.mixEl = top; }
  const ready = el.ready;
  el.ready = () => Promise.all([ready(), el.mixEl ? el.mixEl.ready() : null]);
  el.srcKey = srcKey(sp);
  el.apply = b => { if (srcKey(b) !== el.srcKey) return;   // only updates meant for this picture (a newer one may still be starting)
    own(b); el.setFreeze(!!b.freeze);
    if (el.mixEl && b.mix && b.mix.src) { el.mixEl.style.opacity = b.mix.a || 0; el.mixEl.apply(b.mix.src); } };
  el.setFreeze(!!sp.freeze);
  return el;
}
function layoutPicture(sp, {mediaURL, slideS, label} = {}){
  const box = document.createElement('div'); box.className = 'bgfill laypic';
  const cams = [], slides = [];
  const part = src => {
    if (src === 'slide') { const h = document.createElement('div'); h.className = 'layslide';
      if (mediaURL) { const st = createStage(h, mediaURL, {yt: 'mute'}); slides.push(st); if (slideS) st.render(slideS); }
      else h.innerHTML = '<div class="laynote">📄 Slide</div>';
      return h; }
    if (src && src.kind === 'camera') { const p = camPicture(src, {frame: src.frame, label: label !== false}); cams.push(p); return p; }
    if (src && src.kind === 'media') {   // a logo, picture or looping video from Media
      const d = document.createElement('div'); d.className = 'bgfill laymedia';
      const el = document.createElement(src.video ? 'video' : 'img'); if (src.video) Object.assign(el, {muted: true, loop: true, autoplay: true, playsInline: true});
      d.appendChild(el);
      if (mediaURL) mediaURL(src.mediaId).then(u => { if (u) { el.src = u; if (src.video) el.play().catch(() => {}); } });
      else d.innerHTML = '<div class="laynote">🖼</div>';
      return d; }
    const d = document.createElement('div'); d.className = 'bgfill'; d.style.background = src && src.color || '#000'; return d;
  };
  const back = part(sp.back); back.classList.add('layback'); box.appendChild(back);
  const els = sp.boxes.map(b => { const w = document.createElement('div'), c = document.createElement('div'); w.className = 'laybox'; c.className = 'laycrop';
    const p = part(b.src); p.boxCam = b.src && b.src.kind === 'camera'; c.appendChild(p); w.appendChild(c); box.appendChild(w); return {w, c, p}; });
  box.applyOwn = s => {
    if (s.back && s.back.kind === 'camera') back.setFrame && back.setFrame(s.back.frame);
    s.boxes.forEach((b, i) => { const e = els[i]; if (!e) return; layBoxStyle(e.w, e.c, b); if (e.p.boxCam) e.p.setFrame(b.src.frame); });
    if (s.slide) slides.forEach(st => st.render(s.slide));
  };
  box.applyOwn(sp);
  box.setFreeze = on => cams.forEach(p => p.setFreeze(on));
  box.ready = (ms) => Promise.all(cams.map(p => p.ready(ms)));
  box.video = cams[0] ? cams[0].video : null;
  return box;
}
function layBoxStyle(w, c, b){
  const cr = b.crop || {}, l = +cr.l || 0, r = +cr.r || 0, t = +cr.t || 0, bo = +cr.b || 0, cw = Math.max(.05, 1 - l - r), ch = Math.max(.05, 1 - t - bo);
  Object.assign(w.style, {left: b.x * 100 + '%', top: b.y * 100 + '%', width: b.w * 100 + '%', height: b.h * 100 + '%', borderRadius: (+b.r || 0) + 'px',
    border: b.bw ? `${b.bw}px solid ${b.bc || '#ffffff'}` : 'none', boxShadow: b.shadow ? '0 18px 60px rgba(0,0,0,.55)' : 'none'});
  Object.assign(c.style, {left: -l / cw * 100 + '%', top: -t / ch * 100 + '%', width: 100 / cw + '%', height: 100 / ch + '%'});
}
