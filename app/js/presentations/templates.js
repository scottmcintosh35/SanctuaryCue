"use strict";
/* --- Visual presentations (1.39): templates. -----------------------------------------------------------------------
   Twenty starting points, designed for SanctuaryCue, each drawn in the brand kit's colours and fonts (Studio →
   Brand kit): a master (background, decorations, title and body placeholders) and a few slides with words to
   replace. A template is plain deck data, checked by pdClean like anything else. --- */
// c: brand colours [main, light, accent]; f: fonts {head, body}; W, H: the canvas
const pdT = (id, name, desc, build) => ({id, name, desc, build});
function pdTplParts(c, f, W, H){
  const X = v => Math.round(W * v), Y = v => Math.round(H * v);
  const title = (o = {}) => ({id: 'ephtitle', type: 'rich', ph: 'title', name: 'Title', x: X(0.08), y: Y(0.12), w: X(0.84), h: Y(0.2), doc: pdDocFromText('Title'),
    ...o, box: {font: f.head, size: Math.round(H / 11), color: c[1], bold: true, align: 'left', valign: 'bottom', ...(o.box || {})}});
  const body = (o = {}) => ({id: 'ephbody0', type: 'rich', ph: 'body', name: 'Body', x: X(0.08), y: Y(0.36), w: X(0.84), h: Y(0.52), doc: pdDocFromText('Text'),
    ...o, box: {font: f.body, size: Math.round(H / 20), color: '#ffffff', align: 'left', valign: 'top', line: 1.3, ...(o.box || {})}});
  const rect = (id, x, y, w, h, fill, more = {}) => ({id, type: 'shape', shape: 'rect', x, y, w, h, fill, ...more});
  const deco = (id, preset, x, y, w, h, fill, more = {}) => ({id, type: 'decor', preset, x, y, w, h, fill, ...more});
  return {X, Y, title, body, rect, deco};
}
const PD_TEMPLATES = [
  pdT('welcome', 'Welcome', 'A warm welcome with a band of colour', (c, f, W, H, P) => ({bg: {kind: 'linear', color: c[0], color2: '#0b1416', angle: 160},
    els: [P.rect('eband001', 0, P.Y(0.78), W, P.Y(0.06), c[2], {fillOpacity: 0.9}), P.title({y: P.Y(0.3), h: P.Y(0.22), box: {align: 'center', valign: 'middle', size: Math.round(H / 8)}}), P.body({y: P.Y(0.54), h: P.Y(0.18), box: {align: 'center', color: c[1]}})],
    slides: [['Welcome', 'We are glad you are here'], ['Welcome home', 'Grab a coffee and find a seat']]})),
  pdT('announce', 'Announcements', 'A clean card for news and dates', (c, f, W, H, P) => ({bg: {kind: 'color', color: '#14181f'},
    els: [P.rect('ecard001', P.X(0.05), P.Y(0.08), P.X(0.9), P.Y(0.84), c[0], {radius: 28}), P.rect('eacc0001', P.X(0.05), P.Y(0.08), P.X(0.018), P.Y(0.84), c[2]), P.title({x: P.X(0.1), w: P.X(0.8)}), P.body({x: P.X(0.1), w: P.X(0.8)})],
    slides: [['Men\'s breakfast', 'Saturday at 8 am in the hall\nAll welcome'], ['Volunteers needed', 'Sign up at the welcome desk']]})),
  pdT('series', 'Sermon series', 'A bold title for a series', (c, f, W, H, P) => ({bg: {kind: 'radial', color: '#05070a', color2: c[0], focusX: 30, focusY: 40},
    els: [P.deco('ecorner1', 'corner', P.X(0.04), P.Y(0.06), P.Y(0.16), P.Y(0.16), c[2]), P.deco('ecorner2', 'corner', P.X(0.96) - P.Y(0.16), P.Y(0.78), P.Y(0.16), P.Y(0.16), c[2], {rot: 180}),
      P.title({y: P.Y(0.28), h: P.Y(0.28), box: {align: 'center', valign: 'middle', size: Math.round(H / 6.5), case: 'upper', letter: 6}}), P.body({y: P.Y(0.58), h: P.Y(0.14), box: {align: 'center', color: c[1], case: 'upper', letter: 4}})],
    slides: [['Series title', 'Week 1'], ['Series title', 'Week 2']]})),
  pdT('points', 'Sermon points', 'Numbered points beside a strong edge', (c, f, W, H, P) => ({bg: {kind: 'color', color: '#101317'},
    els: [P.rect('eside001', 0, 0, P.X(0.03), H, c[2]), P.title({x: P.X(0.08), y: P.Y(0.08), h: P.Y(0.16), box: {size: Math.round(H / 13), color: c[2]}}), P.body({x: P.X(0.08), y: P.Y(0.28), h: P.Y(0.62), box: {size: Math.round(H / 16)}})],
    slides: [['1. Point one', 'Explain the first point here'], ['2. Point two', 'Explain the second point here'], ['3. Point three', 'Explain the third point here']]})),
  pdT('scripture', 'Scripture reading', 'A verse with its reference', (c, f, W, H, P) => ({bg: {kind: 'linear', color: '#1b1610', color2: c[0], angle: 200},
    els: [P.deco('edivid01', 'divider', P.X(0.35), P.Y(0.18), P.X(0.3), P.Y(0.05), c[2]),
      {id: 'ephscrip', type: 'scripture', ph: 'scripture', name: 'Scripture', x: P.X(0.1), y: P.Y(0.26), w: P.X(0.8), h: P.Y(0.56), doc: pdDocFromText(''), ref: '', tr: '', box: {font: f.head, size: Math.round(H / 15), color: c[1], align: 'center', italic: true, line: 1.35}}],
    slides: [['', '']], scripture: [['For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.', 'John 3:16', 'KJV']]})),
  pdT('lyrics', 'Worship words', 'Large, centred words on a soft gradient', (c, f, W, H, P) => ({bg: {kind: 'linear', color: c[0], color2: '#000000', angle: 180},
    els: [P.body({x: P.X(0.06), y: P.Y(0.12), w: P.X(0.88), h: P.Y(0.76), box: {size: Math.round(H / 12), align: 'center', valign: 'middle', shadow: true}})],
    slides: [['', 'First line of the song\nSecond line of the song'], ['', 'Chorus line one\nChorus line two']]})),
  pdT('prayer', 'Prayer', 'Quiet and simple, for prayer times', (c, f, W, H, P) => ({bg: {kind: 'radial', color: '#020304', color2: '#1d2433', focusX: 50, focusY: 35},
    els: [P.deco('ecirc001', 'circles', P.X(0.44), P.Y(0.12), P.X(0.12), P.Y(0.06), c[2], {fillOpacity: 0.7}), P.title({y: P.Y(0.24), box: {align: 'center', color: '#ffffff', bold: false}}), P.body({y: P.Y(0.48), h: P.Y(0.38), box: {align: 'center', color: '#cfd6e6'}})],
    slides: [['Let us pray', 'Take a moment to be still'], ['Prayer requests', 'Our prayer team is at the front after the service']]})),
  pdT('offering', 'Offering', 'Giving, with a QR code', (c, f, W, H, P) => ({bg: {kind: 'linear', color: c[0], color2: '#0d0f12', angle: 120},
    els: [P.title({w: P.X(0.55)}), P.body({w: P.X(0.5)}), {id: 'eqrgive1', type: 'qr', x: P.X(0.66), y: P.Y(0.3), w: P.Y(0.46), h: P.Y(0.46), text: 'https://', radius: 16}],
    slides: [['Giving', 'Scan the code to give online,\nor use the boxes at the doors']]})),
  pdT('communion', 'Communion', 'A calm slide for the Lord\'s Supper', (c, f, W, H, P) => ({bg: {kind: 'color', color: '#1a1012'},
    els: [P.rect('eframe01', P.X(0.06), P.Y(0.08), P.X(0.88), P.Y(0.84), '', {stroke: c[2], strokeWidth: 4, radius: 12}), P.title({y: P.Y(0.22), box: {align: 'center', color: c[1]}}), P.body({y: P.Y(0.46), h: P.Y(0.36), box: {align: 'center'}})],
    slides: [['Communion', 'Do this in remembrance of me']]})),
  pdT('baptism', 'Baptism', 'Water-blue celebration', (c, f, W, H, P) => ({bg: {kind: 'linear', color: '#0b3d5c', color2: '#06131f', angle: 180},
    els: [P.deco('ewave001', 'wave', 0, P.Y(0.72), W, P.Y(0.28), '#1f6f99', {fillOpacity: 0.65}), P.title({y: P.Y(0.2), box: {align: 'center'}}), P.body({y: P.Y(0.44), h: P.Y(0.24), box: {align: 'center', color: '#d8eef8'}})],
    slides: [['Baptism Sunday', 'Celebrating new life']]})),
  pdT('events', 'Upcoming events', 'A list of dates and times', (c, f, W, H, P) => ({bg: {kind: 'color', color: '#0f1216'},
    els: [P.rect('etop0001', 0, 0, W, P.Y(0.2), c[0]), P.title({y: P.Y(0.03), h: P.Y(0.14), box: {valign: 'middle', size: Math.round(H / 13)}}), P.body({y: P.Y(0.27), h: P.Y(0.66), box: {size: Math.round(H / 18)}})],
    slides: [['This week', 'Wednesday · Bible study, 7 pm\nFriday · Youth night, 6.30 pm\nSunday · Family service, 10 am']]})),
  pdT('kids', 'Kids', 'Bright and playful', (c, f, W, H, P) => ({bg: {kind: 'linear', color: '#ffb547', color2: '#ff6f61', angle: 135},
    els: [P.deco('estar001', 'star', P.X(0.82), P.Y(0.08), P.Y(0.2), P.Y(0.2), '#ffffff', {fillOpacity: 0.85}), P.deco('estar002', 'star', P.X(0.06), P.Y(0.7), P.Y(0.14), P.Y(0.14), '#ffffff', {fillOpacity: 0.6, rot: 20}),
      P.title({box: {color: '#ffffff', size: Math.round(H / 9)}}), P.body({box: {color: '#2b1b12', bold: true}})],
    slides: [['Kids church', 'Ages 4 to 11 · after the first song']]})),
  pdT('youth', 'Youth', 'High-contrast and energetic', (c, f, W, H, P) => ({bg: {kind: 'color', color: '#0a0a0a'},
    els: [P.deco('eburst01', 'burst', P.X(0.62), P.Y(-0.1), P.X(0.5), P.X(0.5), c[2], {fillOpacity: 0.35}), P.title({box: {size: Math.round(H / 7), case: 'upper'}}), P.body({box: {color: c[2], bold: true}})],
    slides: [['Youth night', 'Fridays · 6.30 pm']]})),
  pdT('christmas', 'Christmas', 'Deep green and gold', (c, f, W, H, P) => ({bg: {kind: 'radial', color: '#06140c', color2: '#14472b', focusX: 50, focusY: 30},
    els: [P.deco('estar101', 'star', P.X(0.47), P.Y(0.06), P.X(0.06), P.X(0.06), '#e8c25a'), P.title({y: P.Y(0.26), box: {align: 'center', color: '#f4e3b0', size: Math.round(H / 8)}}), P.body({y: P.Y(0.52), h: P.Y(0.3), box: {align: 'center', color: '#ffffff'}})],
    slides: [['Merry Christmas', 'Christ is born!'], ['Carols by candlelight', 'Christmas Eve · 6 pm']]})),
  pdT('easter', 'Easter', 'Sunrise colours', (c, f, W, H, P) => ({bg: {kind: 'linear', color: '#f6c177', color2: '#3d1f4f', angle: 0},
    els: [P.title({y: P.Y(0.24), box: {align: 'center', color: '#ffffff', size: Math.round(H / 8)}}), P.body({y: P.Y(0.5), h: P.Y(0.3), box: {align: 'center', color: '#fff4e0'}})],
    slides: [['He is risen', 'He is risen indeed!']]})),
  pdT('countdown', 'Countdown', 'Before the service starts', (c, f, W, H, P) => ({bg: {kind: 'linear', color: c[0], color2: '#000000', angle: 200},
    els: [P.title({y: P.Y(0.18), box: {align: 'center', size: Math.round(H / 14), case: 'upper', letter: 6}}),
      {id: 'ecount01', type: 'countdown', x: P.X(0.25), y: P.Y(0.38), w: P.X(0.5), h: P.Y(0.3), mode: 'mins', mins: 5, endText: 'Welcome!', box: {font: f.head, size: Math.round(H / 4.5), color: '#ffffff', bold: true}}],
    slides: [['The service starts in', '']]})),
  pdT('connect', 'Connect', 'Next steps, with a QR code', (c, f, W, H, P) => ({bg: {kind: 'color', color: c[0]},
    els: [P.rect('epanel01', P.X(0.6), 0, P.X(0.4), H, '#ffffff', {fillOpacity: 0.08}), P.title({w: P.X(0.48)}), P.body({w: P.X(0.48)}), {id: 'eqrconn1', type: 'qr', x: P.X(0.68), y: P.Y(0.28), w: P.Y(0.44), h: P.Y(0.44), text: 'https://', radius: 16}],
    slides: [['New here?', 'Scan to tell us about you,\nor visit the welcome desk']]})),
  pdT('missions', 'Missions', 'A picture with words over it', (c, f, W, H, P) => ({bg: {kind: 'color', color: '#1b232b'},
    els: [P.rect('eshade01', 0, P.Y(0.58), W, P.Y(0.42), '#000000', {fillOpacity: 0.55}), P.title({y: P.Y(0.6), h: P.Y(0.16)}), P.body({y: P.Y(0.76), h: P.Y(0.18)})],
    slides: [['Missions update', 'Choose a background picture in the slide\'s properties']]})),
  pdT('memorial', 'In memory', 'Dignified, for remembrance', (c, f, W, H, P) => ({bg: {kind: 'linear', color: '#121212', color2: '#2b2b2b', angle: 180},
    els: [P.deco('eribbon1', 'ribbon', P.X(0.3), P.Y(0.14), P.X(0.4), P.Y(0.1), '#8c8c8c', {fillOpacity: 0.6}), P.title({y: P.Y(0.3), box: {align: 'center', color: '#f1f1f1', bold: false, font: f.head}}), P.body({y: P.Y(0.54), h: P.Y(0.3), box: {align: 'center', color: '#bdbdbd'}})],
    slides: [['In loving memory', 'Name · years']]})),
  pdT('minimal', 'Minimal', 'Plain black with clean type', (c, f, W, H, P) => ({bg: {kind: 'color', color: '#000000'},
    els: [P.title(), P.body()], slides: [['Title', 'Text']]})),
];
// A deck from a template, in the brand's colours and fonts.
function pdFromTemplate(tid, o = {}){
  const t = PD_TEMPLATES.find(x => x.id === tid) || PD_TEMPLATES[PD_TEMPLATES.length - 1];
  const canvas = pdCleanCanvas(o.canvas), W = canvas.w, H = canvas.h;
  const c = [o.colors && o.colors[0] || '#16413f', o.colors && o.colors[1] || '#f3e9d2', o.colors && o.colors[2] || '#d9b45a'];
  const f = {head: o.head || 'Georgia, "Times New Roman", serif', body: o.body || '"Segoe UI", Arial, sans-serif'};
  const P = pdTplParts(c, f, W, H), spec = t.build(c, f, W, H, P);
  const master = {id: 'mtpl0001', name: t.name, background: spec.bg, elements: spec.els};
  const seen = new Set(['mtpl0001', ...spec.els.map(e => e.id)]);
  const slides = spec.slides.map(([ti, bo], i) => { const s = pdSlideFromMaster({masters: [master]}, master.id, seen); seen.add(s.id);
    for (const e of s.elements) { if (e.ph === 'title') e.doc = pdDocFromText(ti); if (e.ph === 'body') e.doc = pdDocFromText(bo);
      if (e.ph === 'scripture' && spec.scripture && spec.scripture[i]) { const [tx, ref, tr] = spec.scripture[i]; e.doc = pdDocFromText(tx); e.ref = ref; e.tr = tr; } }
    s.title = ti || ''; return s; });
  return pdClean({format: PD_FORMAT, schema: PD_SCHEMA, id: 'deck', title: o.title || t.name, canvas, defaults: {transition: {mode: 'fade', ms: 600}, fonts: f, colors: c}, masters: [master], slides});
}
// New designed presentation: choose a template and a size.
const PD_TPL_VIEWS = [];
const pdTplViewsDrop = () => { for (const v of PD_TPL_VIEWS.splice(0)) v.destroy(); };
function pdNewVisualUI(){
  pdTplViewsDrop();
  const B = typeof brand === 'function' ? brand() : {colors: []}, colors = B.colors || [], head = B.head || '', body = B.body || '';
  const m = modal('New designed presentation', `<div class="row" style="gap:8px;margin-bottom:8px"><input id="pdNT" class="grow" placeholder="Name" maxlength="${PD_LIMITS.name}" value="New presentation">
      <select id="pdNS">${LD_CANVAS_PRESETS.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select></div>
    <p class="muted">In your brand kit's colours and fonts (Studio → Brand kit). Everything can be changed after.</p>
    ${pdOwnTemplates().length ? `<h4 style="margin:6px 0">Your church's templates <span class="muted" style="font-weight:400">(each keeps its own size)</span></h4><div class="pdTpls">${pdOwnTemplates().map(p => `<button class="pdTpl" data-own="${p.id}" title="A copy of ${esc(p.title)}"><span class="pdTplTh" data-ot="${p.id}"></span><b>${esc(p.title)}</b><span class="muted">${p.slides} slide${p.slides === 1 ? '' : 's'}</span></button>`).join('')}</div><h4 style="margin:10px 0 6px">Built in</h4>` : ''}
    <div class="pdTpls" id="pdTpls">${PD_TEMPLATES.map(t => `<button class="pdTpl" data-t="${t.id}" title="${esc(t.desc)}"><span class="pdTplTh" data-tt="${t.id}"></span><b>${esc(t.name)}</b><span class="muted">${esc(t.desc)}</span></button>`).join('')}</div>`);
  const opts = () => { const [w, h] = $('#pdNS', m).value.split('x').map(Number); return {canvas: {w, h}, colors, head, body}; };
  const thumbs = () => { pdTplViewsDrop(); m.querySelectorAll('[data-tt]').forEach(el => { el.innerHTML = ''; const d = pdFromTemplate(el.dataset.tt, opts()); if (!d) return; el.style.aspectRatio = d.canvas.w + '/' + d.canvas.h;
    const v = createDeckView(el, {mediaURL: opMediaURL}); v.render(pdResolve(d, d.slides[0]), 't'); PD_TPL_VIEWS.push(v); });
    m.querySelectorAll('[data-ot]').forEach(el => { if (el.firstChild) return; const d = PD_PUB.get(el.dataset.ot); if (!d || !d.slides.length) return; el.style.aspectRatio = d.canvas.w + '/' + d.canvas.h;
      const v = createDeckView(el, {mediaURL: opMediaURL, logoId: pdLogoId()}); v.render(pdResolve(d, d.slides[0]), 't'); PD_TPL_VIEWS.push(v); }); };
  m.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', pdTplViewsDrop));
  $('#pdNS', m).onchange = thumbs; thumbs();
  m.querySelectorAll('[data-own]').forEach(b => b.onclick = async () => {
    const src = PD_PUB.get(b.dataset.own); if (!src) return toast('That template could not be read');
    const d = {...structuredClone(src), title: slLine($('#pdNT', m).value, PD_LIMITS.name) || 'New presentation'}; $('#modal').classList.remove('open'); pdTplViewsDrop();
    try { const p = await pdCreate(d); if (typeof renderPresGrid === 'function') renderPresGrid(); openPresDesigner(p.id); } catch (e) { toast('Not made: ' + (e && e.message || e)); } });
  m.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => {
    const d = pdFromTemplate(b.dataset.t, {...opts(), title: slLine($('#pdNT', m).value, PD_LIMITS.name) || 'New presentation'}); $('#modal').classList.remove('open'); pdTplViewsDrop();
    try { const p = await pdCreate(d); if (typeof renderPresGrid === 'function') renderPresGrid(); openPresDesigner(p.id); } catch (e) { toast('Not made: ' + (e && e.message || e)); } });
}
// the church's own templates: designed presentations marked "Use as a template" (1.39)
const pdOwnTemplates = () => db.presentations.filter(p => p.kind === 'visual' && p.template && PD_PUB.has(p.id));
