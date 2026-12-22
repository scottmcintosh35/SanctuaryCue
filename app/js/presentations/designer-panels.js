"use strict";
/* --- Visual presentations (1.39): the designer's panels. -----------------------------------------------------
   Left: the slides (thumbnails drawn only while in sight, so 500 slides stay quick; click, Shift/Ctrl+click, drag to
   reorder, sections) or, in masters mode, the masters. Right: the properties of the selection (or of the slide when
   nothing is selected) and the layers. --- */
const PD_THUMBS = new Map();   // page id → {view, key, el}
let PD_IO = null;
function pdThumbsDrop(){ for (const t of PD_THUMBS.values()) t.view && t.view.destroy(); PD_THUMBS.clear(); if (PD_IO) { PD_IO.disconnect(); PD_IO = null; } }
const pdThumbVis = p => (PD.mode === 'masters' ? {canvas: PD.deck.canvas, background: p.background || pdCleanBg({kind: 'color', color: '#000000'}), elements: p.elements.filter(e => !e.hidden)} : pdResolve(PD.deck, p));
function pdThumb(id){
  const t = PD_THUMBS.get(id); if (!t || !t.view) return;
  // drawn again when the slide, the masters, the size or the animations setting changed (1.44: not only the slide)
  const p = pdPageList().find(x => x.id === id), D = PD.deck; if (!p || (t.key === p && t.masters === D.masters && t.canvas === D.canvas)) return; t.key = p; t.masters = D.masters; t.canvas = D.canvas;
  t.view.render(pdThumbVis(p), id);
}
function pdScrollThumb(id){ const n = $(`#pdSlides [data-sl="${CSS.escape(id)}"]`); if (n) n.scrollIntoView({block: 'nearest'}); }
function pdSlidesPanel(){
  const box = $('#pdSlides'), head = $('#pdLeftH'); if (!box || !PD) return;
  const masters = PD.mode === 'masters', list = pdPageList(), sel = new Set(PD.slideSel || []);
  head.innerHTML = masters
    ? `<div class="row pdLeftBtns"><b class="grow">Masters</b><button class="sm" id="pdAddM" title="A new master (a copy of this one)">＋</button><button class="sm" id="pdDelM" title="Delete this master">✕</button></div>`
    : `<div class="row pdLeftBtns"><button class="sm acc" id="pdAddS" title="New slide after this one (Ctrl+M)">＋ Slide</button><select id="pdAddSM" title="New slide on this master" aria-label="Master for the new slide">${PD.deck.masters.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
        <span class="grow"></span><button class="sm" id="pdDupS" title="Duplicate (Ctrl+D)">⧉</button><button class="sm" id="pdHidS" title="Hide or show on the screens">👁</button><button class="sm" id="pdDelS" title="Delete (Delete)">✕</button></div>
      <div class="muted pdCount">${list.length} slide${list.length === 1 ? '' : 's'}${sel.size > 1 ? ` · ${sel.size} selected` : ''}</div>`;
  // the list itself is drawn again only when its slides or order change (thumbnails update one by one)
  const sig = JSON.stringify([PD.mode, PD.deck.canvas, list.map(s => [s.id, s.hidden, s.section, s.title, s.name])]);
  if (box.dataset.sig !== sig) { box.dataset.sig = sig; pdThumbsDrop();
    let lastSec = null;
    box.innerHTML = list.map((s, i) => { const sec = !masters && s.section && s.section !== lastSec ? `<div class="pdSec" data-sec="${i}">${esc(s.section)}</div>` : ''; if (!masters) lastSec = s.section || lastSec;
      return `${sec}<div class="pdSl${s.hidden ? ' hid' : ''}" data-sl="${s.id}" draggable="true" role="option" tabindex="-1"><span class="pdSlN">${i + 1}</span><div class="pdSlTh" style="aspect-ratio:${PD.deck.canvas.w}/${PD.deck.canvas.h}"></div>
        <span class="pdSlT" title="${esc(masters ? s.name : s.title || '')}">${esc(masters ? s.name : s.title || '')}${s.hidden ? ' · hidden' : ''}</span></div>`; }).join('');
    PD_IO = new IntersectionObserver(ents => { for (const en of ents) { const id = en.target.dataset.sl, t = PD_THUMBS.get(id);
      if (en.isIntersecting && !t) { const v = createDeckView($('.pdSlTh', en.target), {mediaURL: opMediaURL, logoId: pdLogoId(), still: true}); PD_THUMBS.set(id, {view: v, key: null}); pdThumb(id); }
      else if (!en.isIntersecting && t) { t.view.destroy(); PD_THUMBS.delete(id); } } }, {root: box, rootMargin: '300px 0px'});
    box.querySelectorAll('[data-sl]').forEach(n => PD_IO.observe(n));
  }
  box.querySelectorAll('[data-sl]').forEach(n => { n.classList.toggle('on', n.dataset.sl === PD.cur); n.classList.toggle('sel', sel.has(n.dataset.sl)); n.setAttribute('aria-selected', sel.has(n.dataset.sl)); });
  for (const id of PD_THUMBS.keys()) pdThumb(id);
  const on = (k, f) => { const x = $('#' + k); if (x) x.onclick = f; };
  on('pdAddM', pdAddMaster); on('pdDelM', pdDeleteMaster); on('pdDupS', () => pdDupSlidesUI()); on('pdDelS', () => pdDeleteSlidesUI());
  on('pdAddS', () => pdAddSlide($('#pdAddSM').value));
  if ($('#pdAddSM')) $('#pdAddSM').value = pdPage()?.masterId || PD.deck.masters[0]?.id;
  on('pdHidS', () => { const set = new Set(PD.slideSel), all = PD.deck.slides.filter(s => set.has(s.id)).every(s => s.hidden);
    pdChangeDeck(d => { d.slides = d.slides.map(s => set.has(s.id) ? {...s, hidden: !all} : s); }, 'hide'); });
}
function pdWireSlides(){
  const box = $('#pdSlides'); let dragIds = null;
  box.onclick = ev => { const n = ev.target.closest('[data-sl]'); if (!n) return; const id = n.dataset.sl, list = pdPageList().map(s => s.id);
    if (ev.shiftKey && PD.slideSel.length) { const a = list.indexOf(PD.cur), b = list.indexOf(id); PD.slideSel = list.slice(Math.min(a, b), Math.max(a, b) + 1); }
    else if (ev.ctrlKey || ev.metaKey) PD.slideSel = PD.slideSel.includes(id) ? PD.slideSel.filter(x => x !== id) : [...PD.slideSel, id];
    else PD.slideSel = [id];
    if (!PD.slideSel.length) PD.slideSel = [id];
    pdGoSlide(id); box.focus({preventScroll: true}); };
  box.ondragstart = ev => { const n = ev.target.closest('[data-sl]'); if (!n) return; dragIds = PD.slideSel.includes(n.dataset.sl) ? [...PD.slideSel] : [n.dataset.sl]; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', 'slides'); };
  box.ondragover = ev => { if (!dragIds) return; ev.preventDefault(); box.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); ev.target.closest('[data-sl]')?.classList.add('drop'); };
  box.ondragleave = () => box.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
  box.ondrop = ev => { ev.preventDefault(); box.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); if (!dragIds) return;
    const n = ev.target.closest('[data-sl]'), list = pdPageList(), set = new Set(dragIds), rest = list.filter(s => !set.has(s.id));
    let to = n ? rest.findIndex(s => s.id === n.dataset.sl) : rest.length; if (to < 0) to = rest.length;
    if (PD.mode === 'slides') pdMoveSlidesTo(dragIds, to); else pdChangeDeck(d => { const mv = d.masters.filter(m => set.has(m.id)); d.masters = [...d.masters.filter(m => !set.has(m.id))]; d.masters.splice(to, 0, ...mv); }, 'move-masters');
    dragIds = null; };
  box.ondragend = () => { dragIds = null; };
}
/* --- the right side --- */
function pdPanels(){ if (!pdOpen()) return; pdProps(); pdLayers(); }
// one form row: label and control; data-k says which field it sets
const pdRow = (label, ctl, title = '') => `<label class="pdRow"${title ? ` title="${esc(title)}"` : ''}><span>${esc(label)}</span>${ctl}</label>`;
const pdNum = (k, v, min, max, step = 1) => `<input type="number" data-k="${k}" value="${esc(String(v ?? ''))}" min="${min}" max="${max}" step="${step}">`;
const pdColor = (k, v, d = '#ffffff') => `<input type="color" data-k="${k}" value="${esc(pdHex(v, d))}">`;
const pdSel = (k, v, opts) => `<select data-k="${k}">${opts.map(([o, n]) => `<option value="${esc(o)}" ${String(v ?? '') === String(o) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
const pdChk = (k, v, n) => `<label class="chk"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}> ${esc(n)}</label>`;
const PD_FONTS = [['', 'Theme font'], ['"Segoe UI", Arial, sans-serif', 'Segoe UI'], ['Arial, sans-serif', 'Arial'], ['Georgia, "Times New Roman", serif', 'Georgia'], ['"Times New Roman", serif', 'Times New Roman'],
  ['Verdana, sans-serif', 'Verdana'], ['Tahoma, sans-serif', 'Tahoma'], ['"Trebuchet MS", sans-serif', 'Trebuchet MS'], ['Calibri, sans-serif', 'Calibri'], ['Cambria, serif', 'Cambria'],
  ['"Palatino Linotype", Palatino, serif', 'Palatino'], ['Garamond, serif', 'Garamond'], ['Impact, sans-serif', 'Impact'], ['"Segoe Script", cursive', 'Segoe Script'], ['Consolas, monospace', 'Consolas']];
function pdFontOpts(v){ const l = [...PD_FONTS]; for (const f of [PD.deck.defaults.fonts.head, PD.deck.defaults.fonts.body, v]) if (f && !l.some(x => x[0] === f)) l.push([f, f.split(',')[0].replace(/"/g, '')]);
  if (typeof db !== 'undefined' && Array.isArray(db.fonts)) for (const f of db.fonts) { const n = typeof f === 'string' ? f : f && f.family; if (n && !l.some(x => x[0] === `"${n}"`)) l.push([`"${n}"`, n]); }
  return l; }
function pdBoxForm(b, more = ''){
  return `<div class="pdGrp"><b>Text${more}</b>
    ${pdRow('Font', pdSel('box.font', b.font || '', pdFontOpts(b.font)))}
    <div class="pdTwo">${pdRow('Size', pdNum('box.size', b.size, 8, 600))}${pdRow('Colour', pdColor('box.color', b.color))}</div>
    <div class="pdBtns"><button class="sm${b.bold ? ' on' : ''}" data-tog="box.bold" title="Bold"><b>B</b></button><button class="sm${b.italic ? ' on' : ''}" data-tog="box.italic" title="Italic"><i>I</i></button>
      ${['left', 'center', 'right', 'justify'].map(a => `<button class="sm${b.align === a ? ' on' : ''}" data-set="box.align" data-v="${a}" title="Align ${a}">${{left: '⯇', center: '≡', right: '⯈', justify: '☰'}[a]}</button>`).join('')}
      ${['top', 'middle', 'bottom'].map(a => `<button class="sm${b.valign === a ? ' on' : ''}" data-set="box.valign" data-v="${a}" title="${a}">${{top: '⤒', middle: '⇕', bottom: '⤓'}[a]}</button>`).join('')}</div>
    <div class="pdTwo">${pdRow('Letters', pdSel('box.case', b.case, [['none', 'As typed'], ['upper', 'CAPITALS'], ['lower', 'lower case']]))}${pdRow('Fit', pdSel('box.fit', b.fit, [['shrink', 'Shrink to fit'], ['grow', 'Fill the box'], ['none', 'Fixed size']]))}</div>
    <div class="pdTwo">${pdRow('Line spacing', pdNum('box.line', b.line, 0.5, 4, 0.05))}${pdRow('Letter spacing', pdNum('box.letter', b.letter, -20, 100))}</div>
    <div class="pdTwo">${pdRow('Padding', pdNum('box.padding', b.padding, 0, 400))}${pdRow('Smallest', pdNum('box.minSize', b.minSize, 8, 600), 'Shrinking stops at this size')}</div>${b.fit === 'grow' ? pdRow('Largest', pdNum('box.maxSize', b.maxSize, 8, 600), 'Growing stops at this size') : ''}
    <div class="pdTwo">${pdChk('box.shadow', b.shadow, 'Shadow')}${pdRow('Outline', pdNum('box.outline', b.outline, 0, 20))}</div>
    ${+b.outline ? pdRow('Outline colour', pdColor('box.outlineColor', b.outlineColor, '#000000')) : ''}
    <div class="pdTwo">${pdRow('Box', `<span class="row" style="gap:4px">${pdChk('box.hasFill', !!b.fill, '')}${pdColor('box.fill', b.fill, '#000000')}</span>`)}${pdRow('Box opacity', pdNum('box.fillOpacity', b.fillOpacity, 0, 1, 0.05))}</div>
    ${b.fill ? pdRow('Corners', pdNum('box.radius', b.radius, 0, 2000)) : ''}</div>`;
}
function pdBgForm(b, isMaster){
  const k = b ? b.kind : '';
  return `<div class="pdGrp"><b>Background</b>
    ${pdRow('Kind', pdSel('bg.kind', isMaster ? k || 'color' : b ? k : 'master', [...(isMaster ? [] : [['master', 'From the master']]), ['color', 'Colour'], ['linear', 'Gradient'], ['radial', 'Radial gradient'], ['image', 'Picture'], ['video', 'Video'], ['none', 'None (transparent)']]))}
    ${b && ['color', 'linear', 'radial', 'image', 'video'].includes(k) ? pdRow(k === 'color' ? 'Colour' : k === 'image' || k === 'video' ? 'Behind it' : 'From', pdColor('bg.color', b.color, '#000000')) : ''}
    ${b && (k === 'linear' || k === 'radial') ? pdRow('To', pdColor('bg.color2', b.color2, '#1b2a4a')) + (k === 'linear' ? pdRow('Angle', pdNum('bg.angle', b.angle, 0, 360)) : '') : ''}
    ${b && (k === 'image' || k === 'video') ? `<div class="row" style="gap:4px;margin:4px 0"><button class="sm grow" data-act="bgmedia">${b.mediaId ? '⇄ Change ' + k : 'Choose a ' + (k === 'image' ? 'picture' : 'video') + '…'}</button></div>
      ${b.mediaId && !db.media.some(m => m.id === b.mediaId) ? '<div class="warn">⚠ Not in Media: nothing shows.</div>' : ''}
      ${pdRow('Fit', pdSel('bg.fit', b.fit, [['cover', 'Fill (crop)'], ['contain', 'Fit (whole picture)'], ['fill', 'Stretch']]))}
      <div class="pdTwo">${pdRow('Focus across', pdNum('bg.focusX', b.focusX, 0, 100))}${pdRow('Focus down', pdNum('bg.focusY', b.focusY, 0, 100))}</div>
      <div class="pdTwo">${pdRow('Darken', pdNum('bg.dim', b.dim, 0, 0.9, 0.05))}${pdRow('Blur', pdNum('bg.blur', b.blur, 0, 40))}</div>
      <div class="pdTwo">${pdRow('Brightness', pdNum('bg.brightness', b.brightness, 0.2, 2, 0.05))}${pdRow('Opacity', pdNum('bg.opacity', b.opacity, 0, 1, 0.05))}</div>
      ${k === 'video' ? `<div class="pdTwo">${pdChk('bg.loop', b.loop, 'Loop')}${pdChk('bg.muted', b.muted, 'Muted')}</div>` : ''}` : ''}</div>`;
}
function pdProps(){
  const P = $('#pdProps'); if (!P || !PD) return; const page = pdPage(), sel = pdSelEls(), masters = PD.mode === 'masters'; if (!page) { P.innerHTML = ''; return; }
  if (!sel.length) {   // the slide (or master) itself
    const tr = page.transition, adv = page.advance;
    P.innerHTML = masters ? `<div class="pdGrp"><b>Master</b>${pdRow('Name', `<input data-k="page.name" maxlength="${PD_LIMITS.name}" value="${esc(page.name)}">`)}
        <p class="muted">Elements here are on every slide that uses this master. Placeholders (title, body…) take each slide's own words.</p>
        ${pdRow('Add a placeholder', pdSel('addph', '', [['', 'Choose…'], ...PD_PH.filter(r => !page.elements.some(e => e.ph === r)).map(r => [r, {title: 'Title', body: 'Body text', scripture: 'Scripture', logo: 'Logo', decor: 'Decoration'}[r]])]))}</div>${pdBgForm(page.background, true)}`
      : `<div class="pdGrp"><b>Slide ${PD.deck.slides.indexOf(page) + 1}</b>
        ${pdRow('Name (for you)', `<input data-k="page.title" maxlength="${PD_LIMITS.title}" value="${esc(page.title)}" placeholder="Slide ${PD.deck.slides.indexOf(page) + 1}">`)}
        ${pdRow('Section', `<input data-k="page.section" maxlength="${PD_LIMITS.section}" value="${esc(page.section)}" placeholder="e.g. Welcome, Sermon" list="pdSecs"><datalist id="pdSecs">${[...new Set(PD.deck.slides.map(s => s.section).filter(Boolean))].map(s => `<option value="${esc(s)}">`).join('')}</datalist>`)}
        ${pdRow('Master', pdSel('page.masterId', page.masterId, PD.deck.masters.map(m => [m.id, m.name])))}
        ${pdChk('page.hidden', page.hidden, 'Hidden (skipped on the screens)')}</div>
      ${pdBgForm(page.background, false)}
      <div class="pdGrp"><b>Transition and timing</b>
        ${pdRow('Transition', pdSel('tr.mode', tr ? tr.mode : '', PD_TRANSITIONS))}
        ${tr && tr.mode !== 'cut' ? pdRow('Length (ms)', pdNum('tr.ms', tr.ms, 0, PD_LIMITS.ms, 50)) : ''}
        ${pdRow('Advance after (seconds)', `<input type="number" data-k="adv" min="0" max="${PD_LIMITS.auto}" value="${adv ? adv.auto : ''}" placeholder="Presentation: ${+PD.deck.defaults.auto || 'by hand'}">`, 'Empty: the presentation\'s timing. 0: by hand.')}</div>${pdAnimOrderForm()}`;
  } else if (sel.length > 1) {
    P.innerHTML = pdMultiForm(sel);
  } else {
    const e = sel[0], T = PD_TYPES[e.type], ro = e.master;
    let f = '';
    if (e.type === 'scripture') f += pdRow('Reference', `<input data-k="ref" maxlength="120" value="${esc(e.ref || '')}" placeholder="John 3:16">`) + pdRow('Translation', `<input data-k="tr" maxlength="20" value="${esc(e.tr || '')}" placeholder="KJV">`)
      + `<button class="sm" data-act="verse" title="Fill the words from a Bible in the library">✝ Fill from the Bible…</button>`;
    if (T.text && e.type !== 'countdown' && e.type !== 'clock') f += `<button class="sm" data-act="edit" title="Edit the words on the slide (or double-click)">✎ Edit the words</button>`;
    if (e.type === 'image' || e.type === 'video') f += `<div class="row" style="gap:4px;margin:4px 0"><button class="sm grow" data-act="media">${e.mediaId ? '⇄ Change' : 'Choose…'}</button></div>
      ${e.mediaId && !db.media.some(m => m.id === e.mediaId) ? '<div class="warn">⚠ Not in Media: nothing shows here.</div>' : ''}
      ${pdRow('Fit', pdSel('fit', e.fit, [['cover', 'Fill (crop)'], ['contain', 'Fit (whole)'], ['fill', 'Stretch']]))}
      <div class="pdTwo">${pdRow('Corners', pdNum('radius', e.radius, 0, 2000))}${pdRow('Border', pdNum('border', e.border, 0, 60))}</div>${+e.border ? pdRow('Border colour', pdColor('borderColor', e.borderColor)) : ''}
      <div class="pdTwo">${pdRow('Focus across', pdNum('focusX', e.focusX, 0, 100))}${pdRow('Focus down', pdNum('focusY', e.focusY, 0, 100))}</div>
      ${e.type === 'video' ? pdChk('loop', e.loop !== false, 'Loop') : ''}${pdPictureForm(e)}`;
    if (e.type === 'table') f += pdTableForm(e);
    if (e.type === 'chart') f += pdChartForm(e);
    if (e.type === 'shape') f += pdRow('Shape', pdSel('shape', e.shape, PD_SHAPES.map(s => [s, PD_SHAPE_NAMES[s]])))
      + (e.shape === 'line' || e.shape === 'arrow' ? '' : `<div class="pdTwo">${pdRow('Fill', `<span class="row" style="gap:4px">${pdChk('hasFill', !!e.fill, '')}${pdColor('fill', e.fill, '#d9a441')}</span>`)}${pdRow('Fill opacity', pdNum('fillOpacity', e.fillOpacity, 0, 1, 0.05))}</div>`)
      + `<div class="pdTwo">${pdRow(e.shape === 'line' || e.shape === 'arrow' ? 'Colour' : 'Outline', pdColor('stroke', e.stroke))}${pdRow('Thickness', pdNum('strokeWidth', e.strokeWidth, 0, 60))}</div>`
      + (e.shape === 'rect' ? pdRow('Corners', pdNum('radius', e.radius, 0, 2000)) : '') + (e.shape === 'arrow' ? `<div class="pdTwo">${pdChk('arrowStart', e.arrowStart, 'Head at the start')}${pdChk('arrowEnd', e.arrowEnd !== false, 'Head at the end')}</div>` : '');
    if (e.type === 'decor') f += pdRow('Design', pdSel('preset', e.preset, PD_DECOR.map(d => [d, d[0].toUpperCase() + d.slice(1)]))) + `<div class="pdTwo">${pdRow('Colour', pdColor('fill', e.fill, '#d9a441'))}${pdRow('Opacity', pdNum('fillOpacity', e.fillOpacity, 0, 1, 0.05))}</div>`;
    if (e.type === 'qr') f += pdRow('Link or text', `<input data-k="text" maxlength="600" value="${esc(e.text || '')}">`) + `<div class="pdTwo">${pdRow('Colour', pdColor('color', e.color, '#000000'))}${pdRow('Behind', pdColor('bgColor', e.bgColor))}</div>`
      + `<div class="pdTwo">${pdRow('Margin', pdNum('padding', e.padding, 0, 200))}${pdRow('Corners', pdNum('radius', e.radius, 0, 2000))}</div>`;
    if (e.type === 'logo') f += `<p class="muted">Shows the church logo from the brand kit${pdLogoId() ? '' : ' (none chosen yet: Studio → Brand kit)'}.</p>` + pdRow('Fit', pdSel('fit', e.fit, [['contain', 'Fit'], ['cover', 'Fill']]));
    if (e.type === 'countdown') f += pdRow('Count down', pdSel('mode', e.mode, [['mins', 'Minutes from when the slide shows'], ['time', 'To a time of day']])) + (e.mode === 'time' ? pdRow('Time', `<input type="time" data-k="time" value="${esc(e.time || '10:30')}">`) : pdRow('Minutes', pdNum('mins', e.mins, 0, 600, 0.5)))
      + pdRow('When it ends', `<input data-k="endText" maxlength="120" value="${esc(e.endText || '')}" placeholder="0:00">`);
    if (e.type === 'clock') f += `<div class="pdTwo">${pdRow('Clock', pdSel('format', e.format, [['12', '12-hour'], ['24', '24-hour']]))}${pdChk('seconds', e.seconds, 'Seconds')}</div>`;
    P.innerHTML = `<div class="pdGrp"><b>${esc(T.n)}${e.ph ? ` <span class="ldBadge" title="Its place and look come from the master; its words are this slide's">${esc(e.ph)} placeholder</span>` : ''}${ro ? ' <span class="ldBadge">from the master</span>' : ''}</b>
        ${ro ? '<p class="muted">On every slide with this master: change it in Masters.</p>' : ''}
        ${!ro ? `<div class="ldGeo">${['x', 'y', 'rot'].map(k => pdRow(k === 'rot' ? '↻°' : k.toUpperCase(), pdNum(k, Math.round(e[k] || 0), -20000, 20000))).join('')}${['w', 'h'].map(k => pdRow(k.toUpperCase(), pdNum(k, Math.round(e[k]), 4, 20000))).join('')}${pdRow('Opacity', pdNum('opacity', e.opacity ?? 1, 0, 1, 0.05))}</div>
        <div class="pdTwo">${pdChk('locked', e.locked, 'Locked')}${pdChk('hidden', e.hidden, 'Hidden')}</div>${pdChk('aspect', e.aspect, 'Keep proportions when resizing')}
          <div class="pdBtns" title="Put it at an edge or in the middle of the slide">${[['left', '⇤'], ['hcenter', '↔'], ['right', '⇥'], ['top', '⤒'], ['vmiddle', '↕'], ['bottom', '⤓']].map(([a, i]) => `<button class="sm" data-align="${a}" aria-label="To the slide's ${{hcenter: 'centre', vmiddle: 'middle'}[a] || a}">${i}</button>`).join('')}</div>` : ''}</div>
      ${!ro ? `<div class="pdGrp">${f}</div>${PD_BOXED.has(e.type) && e.type !== 'logo' ? pdBoxForm(e.box || {}) : ''}
      ${T.text && e.type !== 'countdown' && e.type !== 'clock' ? `<div class="pdGrp"><div class="warn" id="pdOverW" ${(PD.over || []).includes(e.id) ? '' : 'hidden'}>⚠ These words don't fit, even at their smallest size.</div><button class="sm" data-act="fitbox" title="As tall as the words need at their full size">⇕ Fit the box to the words</button></div>` : ''}${pdAnimForm([e])}
      <div class="ldBtnGrid"><button class="sm" data-z="front">⇈ To front</button><button class="sm" data-z="back">⇊ To back</button><button class="sm" data-act="dup">Duplicate</button><button class="sm" data-act="del">${e.ph && !masters ? 'Remove' : 'Delete'}</button><button class="sm" data-act="keep" title="Use it again in any presentation">☆ Keep in My elements…</button>
        ${e.ph && !masters ? '<button class="sm" data-act="reset" title="Its place and look as on the master again">↺ Reset to master</button>' : ''}</div>` : ''}`;
  }
  pdWireProps(P, sel);
}
function pdWireProps(P, sel){
  const all = sel.map(e => e.id), val = x => x.type === 'checkbox' ? x.checked : x.type === 'number' || x.type === 'range' ? (x.value === '' ? '' : +x.value) : x.value;
  const setPath = (o, path, v) => { const ks = path.split('.'); let t = o; for (const k of ks.slice(0, -1)) t = t[k] = t[k] && typeof t[k] === 'object' ? t[k] : {}; t[ks[ks.length - 1]] = v; };
  P.querySelectorAll('[data-k]').forEach(x => {
    const k = x.dataset.k, ids = pdFor(k, sel).map(e => e.id), live = x.type === 'color' || x.type === 'number' || x.tagName === 'INPUT' && x.type !== 'checkbox';
    const apply = () => { const v = val(x);
      if (k.startsWith('page.')) { const f = k.slice(5); return pdChangePage(p => { p[f] = f === 'hidden' ? !!v : v; }, 'page-' + f, {keepPanels: x.type !== 'checkbox' && f !== 'masterId'}); }
      if (k === 'addph') { if (!v) return; const m = pdPage(), C = PD.deck.canvas, f = PD.deck.defaults.fonts, id = slNewId('e', pdAllIds(PD.deck));
        const T = {title: 'rich', body: 'rich', scripture: 'scripture', logo: 'logo', decor: 'decor'}[v];
        return pdChangePage(p => { p.elements.push({id, type: T, ph: v, name: v[0].toUpperCase() + v.slice(1), x: Math.round(C.w * 0.1), y: Math.round(C.h * 0.1), w: Math.round(C.w * 0.8), h: Math.round(C.h * (v === 'title' ? 0.18 : 0.5)),
          doc: pdDocFromText(v === 'title' ? 'Title' : v === 'body' ? 'Text' : ''), box: {font: v === 'title' ? f.head : f.body, size: v === 'title' ? Math.round(C.h / 11) : Math.round(C.h / 20)}}); }, 'addph'), void m; }
      if (k.startsWith('bg.')) { const f = k.slice(3), masters = PD.mode === 'masters';
        return pdChangePage(p => { if (f === 'kind') { if (v === 'master') { p.background = null; return; } p.background = {...(p.background || pdResolved().background || {}), kind: v}; return; }
          p.background = {...(p.background || pdResolved().background), [f]: v}; }, 'bg-' + f, {keepPanels: f !== 'kind' && live}), void masters; }
      if (k.startsWith('tr.')) return pdChangePage(p => { const f = k.slice(3); if (f === 'mode') p.transition = v ? {mode: v, ms: (p.transition && p.transition.ms) || PD.deck.defaults.transition.ms || 600} : null; else if (p.transition) p.transition.ms = v; }, 'tr', {keepPanels: k !== 'tr.mode'});
      if (k === 'adv') return pdChangePage(p => { p.advance = v === '' ? null : {auto: +v}; }, 'adv', {keepPanels: true});
      if (k === 'box.hasFill') return pdSetEl(ids, e => { e.box.fill = v ? e.box.fill || '#000000' : ''; }, 'fill');
      if (k.startsWith('has.')) { const f = k.slice(4); return pdSetEl(ids, e => { e[f] = v ? e[f] || P.querySelector(`[data-k="${f}"]`).value : ''; }, 'fill'); }
      if (k === 'hasFill') return pdSetEl(ids, e => { e.fill = v ? e.fill || '#d9a441' : ''; }, 'fill');
      pdSetEl(ids, e => { setPath(e, k, v === '' ? undefined : v); }, 'prop-' + k, {keepPanels: live});   // while typing or dragging, the field stays as it is (1.44)
      if (x.tagName === 'SELECT' || x.type === 'checkbox') pdPanels();
    };
    if (live) x.oninput = apply; else x.onchange = apply;
    if (live && x.tagName === 'INPUT') x.onchange = () => pdPanels();
  });
  const get = (e, k) => k.split('.').reduce((o, f) => o && o[f], e);   // several: all of them become what the first one was not
  P.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { const k = b.dataset.tog, l = pdFor(k, sel), v = l.length && !get(l[0], k); pdSetEl(l.map(e => e.id), e => { setPath(e, k, v); }, 'tog'); });
  P.querySelectorAll('[data-an]').forEach(x => x.onchange = () => { if (x.type === 'number' && x.value === '') return pdPanels(); pdSetAnim(all, x.dataset.an, x.type === 'number' ? +x.value : x.value); });
  P.querySelectorAll('[data-as]').forEach(b => b.onclick = () => { PD.sel = [b.dataset.as]; pdPanels(); pdDrawOverlay(); }); P.querySelectorAll('[data-aw]').forEach(b => b.onclick = () => pdAnimWith(+b.dataset.aw));
  P.querySelectorAll('[data-au]').forEach(b => b.onclick = () => pdAnimMove(+b.dataset.au, +b.dataset.au - 1)); P.querySelectorAll('[data-ad]').forEach(b => b.onclick = () => pdAnimMove(+b.dataset.ad, +b.dataset.ad + 1));
  P.querySelectorAll('[data-same]').forEach(b => b.onclick = () => pdSameSize(b.dataset.same)); { const t = P.querySelector('#pdAlTo'); if (t) t.onchange = () => { PD.alignTo = t.value; }; }
  P.querySelectorAll('[data-cw]').forEach(x => x.onchange = () => pdSetEl(all, e => { e.colW[+x.dataset.cw] = +x.value || 1; }, 'colw')); P.querySelectorAll('[data-ser]').forEach(x => x.oninput = () => pdSetEl(all, e => { e.data.series[+x.dataset.ser].color = x.value; }, 'ser' + x.dataset.ser));
  { const g = P.querySelector('[data-goalv]'), l = P.querySelector('[data-goall]'); if (g) g.onchange = () => pdSetEl(all, e => { e.data.series[0].values[0] = +g.value || 0; }, 'goalv'); if (l) l.onchange = () => pdSetEl(all, e => { e.data.labels[0] = l.value; }, 'goall'); }
  P.querySelectorAll('[data-set]').forEach(b => b.onclick = () => pdSetEl(pdFor(b.dataset.set, sel).map(e => e.id), e => { setPath(e, b.dataset.set, b.dataset.v); }, 'set'));
  P.querySelectorAll('[data-align]').forEach(b => b.onclick = () => pdAlign(b.dataset.align));
  P.querySelectorAll('[data-z]').forEach(b => b.onclick = () => pdZ(b.dataset.z));
  P.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => { const a = b.dataset.act, ids = all;
    if (a === 'del') return pdDeleteSel(); if (a === 'dup') return pdDuplicateSel(); if (a === 'group') return pdGroup(true); if (a === 'ungroup') return pdGroup(false);
    if (a === 'edit') return pdRichStart(ids[0]); if (a === 'media') return pdPickMedia(sel[0].type, ids[0]);
    if (a === 'play') return pdPlayAnim(); if (a === 'keep') return pdKeepPart(); if (a === 'crop') return pdCropUI(ids[0]); if (a === 'fitbox') return pdFitBox(ids[0]); if (a === 'cells') return pdEditSel(ids[0]);
    if (a === 'noadj') return pdSetEl(ids, e => { e.adj = null; }, 'noadj'); if (a === 'serdef') return pdSetEl(ids, e => { e.data.series.forEach(s => { s.color = ''; }); }, 'serdef');
    if (a === 'reset') return pdChangePage(p => { const e = p.elements.find(x => x.id === ids[0]); if (e) e.ov = {}; }, 'reset');
    if (a === 'bgmedia') { const kind = (pdPage().background || {}).kind === 'video' ? 'video' : 'image', m = await pdMediaPicker(kind); if (m) pdChangePage(p => { p.background = {...(p.background || pdResolved().background), mediaId: m.id}; }, 'bgmedia'); return; }
    if (a === 'verse') return pdFillVerse(ids[0]);
  });
}
// Scripture: the words of a reference, from the translation chosen in the Scripture panel (the same lookup).
async function pdFillVerse(id){
  const e = pdEl(id); if (!e) return;
  const raw = await ask('Reference (e.g. John 3:16-17)', e.ref || ''); if (!raw) return;
  const full = resolveRef(raw); if (!full) return toast('That isn\'t a reference SanctuaryCue knows (try “John 3:16”)');
  const tr = (ui.bible && ui.bible.tr) || 'kjv';
  let r; try { r = await fetchPassage(tr, full); } catch (err) { return toast(`Couldn't look up ${full}: ${err && err.message || err}`); }
  pdSetEl([id], x => { x.doc = pdDocFromText(r.verses.map(v => v.text).join(' ')); x.ref = r.reference || full; x.tr = trAbbr(tr); }, 'verse');
}
function pdLayers(){
  const L = $('#pdLayers'); if (!L || !PD) return; const els = (pdResolved()?.elements || []).slice().reverse();
  L.innerHTML = els.map(e => `<div class="ldLayer${PD.sel.includes(e.id) ? ' on' : ''}${e.hidden ? ' hid' : ''}" data-lid="${e.id}" role="option" aria-selected="${PD.sel.includes(e.id)}" tabindex="0">
      <span class="grow ldLname">${e.master ? '▣ ' : ''}${e.group ? '⧉ ' : ''}${(PD.over || []).includes(e.id) ? '<span title="These words don\'t fit">⚠ </span>' : ''}${esc(pdElName(e))}${e.anim ? ` <span class="muted" title="${esc(pdAnimText(e.anim))}">✧${e.anim.order}</span>` : ''}${e.ph ? ' <span class="muted">(' + esc(e.ph) + ')</span>' : ''}</span>
      ${e.master ? '' : `<button class="ldIco" data-lh="${e.id}" title="${e.hidden ? 'Show' : 'Hide'}">${e.hidden ? '◌' : '👁'}</button><button class="ldIco" data-ll="${e.id}" title="${e.locked ? 'Unlock' : 'Lock'}">${e.locked ? '🔒' : '🔓'}</button>`}</div>`).join('') || '<p class="muted">Nothing on this slide yet: add text, pictures or shapes from the toolbar.</p>';
  L.querySelectorAll('[data-lid]').forEach(n => n.onclick = ev => { if (ev.target.closest('button')) return; const id = n.dataset.lid; if (pdEl(id)?.master) return;
    PD.sel = ev.shiftKey || ev.ctrlKey ? (PD.sel.includes(id) ? PD.sel.filter(x => x !== id) : [...PD.sel, id]) : [id]; pdPanels(); pdDrawOverlay(); });
  L.querySelectorAll('[data-lh]').forEach(b => b.onclick = () => pdSetEl([b.dataset.lh], e => { e.hidden = !e.hidden; }, 'hide'));
  L.querySelectorAll('[data-ll]').forEach(b => b.onclick = () => pdSetEl([b.dataset.ll], e => { e.locked = !e.locked; }, 'lock'));
}
