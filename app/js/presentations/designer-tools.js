"use strict";
/* --- Visual presentations (1.44): the designer's tools. ------------------------------------------------------------
   Animations (how elements come in and go out, their order, playing them on the canvas), cropping and adjusting
   pictures, the table and chart editor, shapes and saved elements ("My elements", db.pdParts), changing several
   elements at once, copying a look, fitting a box to its words, and finding words that don't fit. Everything goes
   through pdSetEl / pdChangePage (designer.js), so it is checked, undone and saved like any other change. --- */
/* --- animations --- */
const pdAnimText = a => !a ? '' : ['in', 'out'].filter(w => a[w]).map(w => (w === 'in' ? '→ ' : '← ') + PD_ANIMS.find(x => x[0] === a[w].kind)[1] + (a[w].kind === 'slide' ? ` ${w === 'in' ? 'from' : 'to'} the ${PD_ANIM_DIRS.find(d => d[0] === a[w].dir)[1]}` : '')).join(' · ');
function pdAnimForm(els){
  const a = els[0].anim || {}, same = k => els.every(e => JSON.stringify((e.anim || {})[k] || null) === JSON.stringify(a[k] || null)), mixed = !same('in') || !same('out');
  const part = (w, title) => { const x = a[w] || {}, k = x.kind || '';
    return `${pdRow(title, `<select data-an="${w}.kind">${PD_ANIMS.map(([v, n]) => `<option value="${v}" ${v === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}
      ${k === 'slide' ? pdRow(w === 'in' ? 'From the' : 'To the', `<select data-an="${w}.dir">${PD_ANIM_DIRS.map(([v, n]) => `<option value="${v}" ${v === x.dir ? 'selected' : ''}>${n}</option>`).join('')}</select>`) : ''}
      ${k ? `<div class="pdTwo">${pdRow('Length (ms)', `<input type="number" data-an="${w}.ms" min="50" max="${PD_LIMITS.animMs}" step="50" value="${x.ms}">`)}${pdRow('Delay (ms)', `<input type="number" data-an="${w}.delay" min="0" max="${PD_LIMITS.animDelay}" step="100" value="${x.delay}">`)}</div>` : ''}`; };
  return `<div class="pdGrp" id="pdAnim"><b>Animation</b>${mixed ? '<p class="muted">They differ: a change here applies to all of them.</p>' : ''}${part('in', 'Comes in')}${part('out', 'Goes out')}
    ${els.some(e => e.anim) ? `<div class="pdTwo">${pdRow('Order', `<input type="number" data-an="order" min="1" max="${PD_LIMITS.animOrder}" value="${a.order || 1}">`, 'Elements with the same number move together; each number starts when the one before has ended')}<button class="sm" data-act="play" title="Play this slide's animations on the canvas">▶ Play</button></div>` : ''}</div>`;
}
function pdSetAnim(ids, path, v){
  const max = Math.max(0, ...(pdResolved()?.elements || []).filter(e => e.anim && !ids.includes(e.id)).map(e => e.anim.order));
  pdSetEl(ids, e => { const a = structuredClone(e.anim || {}); if (!a.order) a.order = Math.min(PD_LIMITS.animOrder, max + 1);
    if (path === 'order') a.order = v; else { const [w, f] = path.split('.'); if (f === 'kind' && !v) delete a[w]; else a[w] = {ms: 600, delay: 0, ...(a[w] || {}), [f]: v}; }
    e.anim = a; }, 'anim-' + path);
}
function pdPlayAnim(){ if (!PD || !PD.view) return 0; const v = PD.view, ms = v.play('in'); clearTimeout(PD.animT); if (v.plan('out').items.length) PD.animT = setTimeout(() => { if (!v.alive) return; const out = v.play('out'); PD.animT = setTimeout(() => v.alive && v.halt(), out + 500); }, ms + 700);
  if (!ms && !v.plan('out').items.length) toast('Nothing on this slide moves yet: select an element and choose how it comes in'); return ms; }
// the order of a slide's movements: the ones that move, in turn, with buttons to change it (when nothing is selected)
const pdAnimList = () => (pdResolved()?.elements || []).filter(e => e.anim && !e.master).sort((a, b) => a.anim.order - b.anim.order);
function pdAnimOrderForm(){
  const l = pdAnimList(); if (!l.length) return '';
  return `<div class="pdGrp" id="pdAnimL"><b>Animation order</b>${l.map((e, i) => { const w = i > 0 && l[i - 1].anim.order === e.anim.order; return `<div class="pdAnR${w ? ' with' : ''}"><span class="pdAnN">${w ? '+' : e.anim.order}</span><button class="grow pdAnE" data-as="${e.id}" title="${esc(pdAnimText(e.anim))}">${esc(pdElName(e))}<small>${esc(pdAnimText(e.anim))}</small></button>
      <button class="ldIco" data-aw="${i}" ${i ? '' : 'disabled'} title="${w ? 'After the one above' : 'Together with the one above'}" aria-label="${w ? 'Start after the one above' : 'Start together with the one above'}">${w ? '⇟' : '⇈'}</button><button class="ldIco" data-au="${i}" ${i ? '' : 'disabled'} title="Earlier" aria-label="Earlier">▲</button><button class="ldIco" data-ad="${i}" ${i < l.length - 1 ? '' : 'disabled'} title="Later" aria-label="Later">▼</button></div>`; }).join('')}
    <button class="sm" data-act="play">▶ Play</button></div>`;
}
// the list in a new order: with[i] says it moves together with the one before it
function pdAnimReorder(list, withPrev){ let n = 0; const at = new Map(); list.forEach((e, i) => { if (!i || !withPrev[i]) n++; at.set(e.id, n); }); pdSetEl(list.map(e => e.id), e => { e.anim = {...e.anim, order: at.get(e.id)}; }, 'anim-order'); }
function pdAnimMove(i, to){ const l = pdAnimList(), w = l.map((e, k) => k > 0 && l[k - 1].anim.order === e.anim.order); if (to < 0 || to >= l.length) return; const [x] = l.splice(i, 1); l.splice(to, 0, x); w[i] = w[to] = false; pdAnimReorder(l, w); }
function pdAnimWith(i){ const l = pdAnimList(), w = l.map((e, k) => k > 0 && l[k - 1].anim.order === e.anim.order); w[i] = !w[i]; pdAnimReorder(l, w); }
const pdElName = e => e.name && e.name !== PD_TYPES[e.type].n ? e.name : (e.doc ? pdDocText(e.doc).trim().split('\n')[0].slice(0, 28) : '') || (e.type === 'shape' ? PD_SHAPE_NAMES[e.shape] : e.type === 'chart' ? e.title : '') || PD_TYPES[e.type].n;

/* --- pictures --- */
function pdPictureForm(e){
  const a = e.adj || {}, r = (k, n) => { const [lo, hi, d] = PD_ADJ[k]; return pdRow(n, `<input type="range" data-k="adj.${k}" min="${lo}" max="${hi}" step="${k === 'blur' ? 1 : 0.05}" value="${a[k] ?? d}">`); };
  return `<div class="pdBtns"><button class="sm" data-act="crop" ${e.mediaId ? '' : 'disabled'}>✂ Crop…</button><button class="sm${a.flipH ? ' on' : ''}" data-tog="adj.flipH" title="Mirror left to right">⇋ Flip</button><button class="sm${a.flipV ? ' on' : ''}" data-tog="adj.flipV" title="Upside down">⥮ Flip</button></div>
    <details class="pdAdj" ${e.adj ? 'open' : ''}><summary>Adjust the ${e.type === 'video' ? 'video' : 'picture'}</summary>${r('brightness', 'Brightness')}${r('contrast', 'Contrast')}${r('saturation', 'Colour')}${r('gray', 'Black and white')}${r('sepia', 'Warm tone')}${r('blur', 'Blur')}
      ${e.adj ? '<button class="sm" data-act="noadj">↺ As it was</button>' : ''}</details>`;
}
// Crop: the whole picture with a frame to drag; or type how much goes from each side.
async function pdCropUI(id){
  const e = pdEl(id); if (!e || !e.mediaId) return; const url = await opMediaURL(e.mediaId); if (!url) return toast('That picture is not in Media');
  const C = {l: 0, t: 0, r: 0, b: 0, ...(e.crop || {})}, vid = e.type === 'video';
  const m = modal('Crop', `<div class="pdCropW"><div class="pdCrop" id="pdCrop">${vid ? '<video muted preload="auto"></video>' : '<img alt="">'}<div class="pdCropR" tabindex="0" role="group" aria-label="The part that stays. Arrow keys move it.">${LD_HANDLES.map(k => `<span class="ldH h-${k}" data-h="${k}"></span>`).join('')}</div></div></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><label>Shape <select id="pdCrS"><option value="">Free</option><option value="box">As its box on the slide</option><option value="1">Square</option><option value="${4 / 3}">4 : 3</option><option value="${16 / 9}">16 : 9</option></select></label>
      ${[['l', 'Left'], ['r', 'Right'], ['t', 'Top'], ['b', 'Bottom']].map(([k, n]) => `<label>${n} % <input type="number" id="pdCr_${k}" min="0" max="95" step="0.5" style="width:64px"></label>`).join('')}<button class="sm" id="pdCr0">Whole picture</button></div>
    <label class="chk"><input type="checkbox" id="pdCrB" checked> Make the box on the slide the same shape as what stays</label>`, () => {
    const box = $('#pdCrB', m).checked, w = nat.w * (100 - C.l - C.r), h = nat.h * (100 - C.t - C.b);
    pdSetEl([id], x => { x.crop = {...C}; if (box && w > 0 && h > 0) x.h = Math.max(4, Math.round(x.w * h / w)); }, 'crop-' + Date.now()); }, 'Crop');
  const pic = $('#pdCrop', m).firstElementChild, R = $('.pdCropR', m), nat = {w: 16, h: 9};
  const draw = () => { Object.assign(R.style, {left: C.l + '%', top: C.t + '%', right: C.r + '%', bottom: C.b + '%'}); for (const k of 'lrtb') { const i = $('#pdCr_' + k, m); if (document.activeElement !== i) i.value = Math.round(C[k] * 10) / 10; } };
  const ready = () => { nat.w = pic.naturalWidth || pic.videoWidth || 16; nat.h = pic.naturalHeight || pic.videoHeight || 9; $('#pdCrop', m).style.aspectRatio = nat.w + '/' + nat.h; $('#pdCrop', m).style.maxWidth = `calc(52vh * ${nat.w / nat.h})`; draw(); };
  if (vid) { pic.onloadedmetadata = () => { pic.currentTime = Math.min(0.5, (pic.duration || 1) / 2); ready(); }; } else pic.onload = ready; pic.src = url;
  const ratio = () => { const v = $('#pdCrS', m).value; return v === 'box' ? e.w / e.h : +v || 0; };   // width : height of what stays, in picture pixels
  const set = (l, t, w, h) => { w = Math.max(5, Math.min(100, w)); h = Math.max(5, Math.min(100, h)); l = Math.max(0, Math.min(100 - w, l)); t = Math.max(0, Math.min(100 - h, t)); Object.assign(C, {l, t, r: 100 - l - w, b: 100 - t - h}); draw(); };
  $('#pdCrS', m).onchange = () => { const q = ratio(); if (!q) return; const k = q * nat.h / nat.w; let w = 100 - C.l - C.r, h = w / k; const ch = 100 - C.t - C.b; if (h > ch) { h = ch; w = h * k; } set(C.l + (100 - C.l - C.r - w) / 2, C.t + (ch - h) / 2, w, h); };
  $('#pdCr0', m).onclick = () => { $('#pdCrS', m).value = ''; set(0, 0, 100, 100); };
  for (const k of 'lrtb') $('#pdCr_' + k, m).oninput = ev => { const o = {l: 'r', r: 'l', t: 'b', b: 't'}[k]; C[k] = Math.max(0, Math.min(95 - C[o], +ev.target.value || 0)); draw(); };
  R.onkeydown = ev => { const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[ev.key]; if (!d) return; ev.preventDefault(); set(C.l + d[0], C.t + d[1], 100 - C.l - C.r, 100 - C.t - C.b); };
  let drag = null;
  R.onpointerdown = ev => { const B = $('#pdCrop', m).getBoundingClientRect(); drag = {h: ev.target.dataset.h || '', x: ev.clientX, y: ev.clientY, B, r: {x: C.l, y: C.t, w: 100 - C.l - C.r, h: 100 - C.t - C.b}}; R.setPointerCapture(ev.pointerId); ev.preventDefault(); R.focus({preventScroll: true}); };
  R.onpointermove = ev => { if (!drag) return; const dx = (ev.clientX - drag.x) / drag.B.width * 100, dy = (ev.clientY - drag.y) / drag.B.height * 100, r = drag.r; if (!drag.h) return set(r.x + dx, r.y + dy, r.w, r.h);
    const n = slResize(r, drag.h, dx, dy, {keepRatio: !!ratio(), min: 5}); if (ratio() && (n.x < -0.01 || n.y < -0.01 || n.x + n.w > 100.01 || n.y + n.h > 100.01)) return;
    const l = Math.max(0, n.x), t = Math.max(0, n.y); set(l, t, Math.min(100, n.x + n.w) - l, Math.min(100, n.y + n.h) - t); };
  R.onpointerup = R.onpointercancel = () => { drag = null; };
  new MutationObserver((_, o) => { if (!$('#modal').classList.contains('open')) { o.disconnect(); if (vid) { pic.removeAttribute('src'); pic.load(); } } }).observe($('#modal'), {attributes: true, attributeFilter: ['class']});
}

/* --- tables and charts: a sheet to type in --- */
function pdSheetUI(title, start, o, done){
  let cells = start.map(r => [...r]); const min = o.min || [1, 1], max = o.max;
  const m = modal(title, `${o.note ? `<p class="muted" style="margin-top:0">${esc(o.note)}</p>` : ''}<div class="pdSheet" id="pdSheet"></div>
    <div class="row" style="gap:6px;margin-top:8px"><button class="sm" id="pdShR">＋ Row</button><button class="sm" id="pdShC">＋ Column</button><span class="muted">You can paste cells from Excel or Google Sheets. Enter goes down.</span></div>`, () => done(cells), 'Done');
  $('.card', m).classList.add('wide');
  const box = $('#pdSheet', m), n = () => cells[0].length, at = (r, c) => box.querySelector(`[data-c="${r}.${c}"]`);
  const draw = (fr, fc) => {
    box.innerHTML = `<table><tr><th></th>${cells[0].map((_, c) => `<th>${c >= min[1] || n() > min[1] ? `<button class="ldIco" data-dc="${c}" title="Remove this column" aria-label="Remove column ${c + 1}" ${n() <= min[1] || (o.fixed && c === 0) ? 'disabled' : ''}>✕</button>` : ''}</th>`).join('')}</tr>${cells.map((row, r) => `<tr><th><button class="ldIco" data-dr="${r}" title="Remove this row" aria-label="Remove row ${r + 1}" ${cells.length <= min[0] || (o.fixed && r === 0) ? 'disabled' : ''}>✕</button></th>${row.map((v, c) => `<td><input data-c="${r}.${c}" maxlength="${PD_LIMITS.cell}" class="${(o.head && r === 0) || (o.fixed && c === 0) ? 'hd' : ''}" ${o.fixed && r === 0 && c === 0 ? 'disabled' : ''} placeholder="${esc(o.ph ? o.ph(r, c) : '')}" aria-label="Row ${r + 1}, column ${c + 1}" value="${esc(v)}"></td>`).join('')}</tr>`).join('')}</table>`;
    box.querySelectorAll('[data-c]').forEach(i => { const [r, c] = i.dataset.c.split('.').map(Number); i.oninput = () => { cells[r][c] = i.value; };
      i.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === 'ArrowDown') { ev.preventDefault(); if (r === cells.length - 1 && ev.key === 'Enter') addRow(c); else at(r + 1, c)?.focus(); } else if (ev.key === 'ArrowUp') { ev.preventDefault(); at(r - 1, c)?.focus(); } };
      i.onpaste = ev => { const t = (ev.clipboardData || {getData: () => ''}).getData('text/plain'); if (!/[\t\n]/.test(t.trim())) return; ev.preventDefault(); const rows = t.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map(x => x.split('\t'));
        const needR = Math.min(max[0], r + rows.length), needC = Math.min(max[1], c + Math.max(...rows.map(x => x.length))); while (cells.length < needR) cells.push(cells[0].map(() => '')); while (n() < needC) cells.forEach(x => x.push(''));
        const lost = r + rows.length > max[0] || c + Math.max(...rows.map(x => x.length)) > max[1]; rows.forEach((x, i2) => x.forEach((v, j) => { if (cells[r + i2] && c + j < n()) cells[r + i2][c + j] = v.trim(); })); draw(r, c); if (lost) toast(`Only ${max[0]} rows and ${max[1]} columns fit: the rest was left out`); }; });
    box.querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { cells.splice(+b.dataset.dr, 1); draw(); }); box.querySelectorAll('[data-dc]').forEach(b => b.onclick = () => { cells.forEach(x => x.splice(+b.dataset.dc, 1)); draw(); });
    $('#pdShR', m).disabled = cells.length >= max[0]; $('#pdShC', m).disabled = n() >= max[1]; if (fr !== undefined) at(fr, fc)?.focus(); };
  const addRow = c => { if (cells.length >= max[0]) return; cells.push(cells[0].map(() => '')); draw(cells.length - 1, c || 0); };
  $('#pdShR', m).onclick = () => addRow(0); $('#pdShC', m).onclick = () => { cells.forEach(x => x.push('')); draw(0, n() - 1); }; draw(o.fixed ? 1 : 0, 0); return m;
}
const pdTableUI = id => { const e = pdEl(id); if (e) pdSheetUI('Table', e.cells, {head: e.head, max: [PD_LIMITS.rows, PD_LIMITS.cols]}, cells => pdSetEl([id], x => { x.cells = cells; }, 'table-' + Date.now())); };
// a number as people type it: "$1,250.50", "45 %", "(300)"; '' or anything else: nothing
function pdParseNum(s){ s = String(s ?? '').trim(); if (!s) return null; const neg = /^\(.*\)$/.test(s) || /^[-−]/.test(s), t = s.replace(/[^\d.]/g, ''); if (!t || !Number.isFinite(+t)) return null; return neg ? -t : +t; }
function pdChartUI(id){
  const e = pdEl(id); if (!e) return; const D = e.data, one = e.kind === 'pie';
  pdSheetUI('The chart’s numbers', [['', ...D.series.map(s => s.name)], ...D.labels.map((l, i) => [l, ...D.series.map(s => s.values[i] === null ? '' : String(s.values[i]))])],
    {fixed: true, head: true, min: [2, 2], max: [PD_LIMITS.labels + 1, one ? 2 : PD_LIMITS.series + 1], note: one ? 'One row for each part of the whole.' : 'One row for each name along the axis, one column for each set of numbers. Name the columns when there is more than one.', ph: (r, c) => !r ? (c ? 'Name ' + c : '') : c ? '0' : 'Name'},
    cells => { let bad = 0; const rows = cells.slice(1).filter(r => r.some(v => String(v).trim())), series = cells[0].slice(1).map((name, j) => ({name, color: (D.series[j] || {}).color || '', values: rows.map(r => { const v = pdParseNum(r[j + 1]); if (v === null && String(r[j + 1]).trim()) bad++; return v; })}));
      pdSetEl([id], x => { x.data = {labels: rows.map(r => r[0]), series}; }, 'chart-' + Date.now()); if (bad) toast(`${bad} cell${bad === 1 ? ' is' : 's are'} not a number and ${bad === 1 ? 'was' : 'were'} left out`); });
}
function pdTableForm(e){
  return `<button class="sm" data-act="cells">✎ Edit the table…</button><div class="pdTwo">${pdChk('head', e.head, 'Heading row')}${pdChk('headCol', e.headCol, 'Bold first column')}</div>
    ${e.head ? `<div class="pdTwo">${pdRow('Heading words', `<span class="row" style="gap:4px">${pdChk('has.headColor', !!e.headColor, '')}${pdColor('headColor', e.headColor, '#ffd166')}</span>`)}${pdRow('Behind them', `<span class="row" style="gap:4px">${pdChk('has.headFill', !!e.headFill, '')}${pdColor('headFill', e.headFill, '#1b2a4a')}</span>`)}</div>` : ''}
    <div class="pdTwo">${pdRow('Every other row', `<span class="row" style="gap:4px">${pdChk('has.stripe', !!e.stripe, '')}${pdColor('stripe', e.stripe, '#1b2430')}</span>`)}${pdRow('Lines', `<span class="row" style="gap:4px">${pdNum('lineWidth', e.lineWidth, 0, 20)}${pdColor('lineColor', e.lineColor, '#8a93a3')}</span>`)}</div>
    ${pdRow('Space in the cells', pdNum('cellPad', e.cellPad, 0, 100))}
    ${e.colW.length > 1 ? `<div class="pdRow"><span>Column widths (compared with each other)</span><span class="row" style="gap:3px;flex-wrap:wrap">${e.colW.map((v, i) => `<input type="number" data-cw="${i}" min="0.2" max="10" step="0.1" value="${v}" style="width:52px" aria-label="Width of column ${i + 1}">`).join('')}</span></div>` : ''}`;
}
function pdChartForm(e){
  const goal = e.kind === 'goal', D = e.data;
  return `${pdRow('Kind', pdSel('kind', e.kind, PD_CHARTS))}${pdRow('Title', `<input data-k="title" maxlength="120" value="${esc(e.title)}">`)}
    ${goal ? `<div class="pdTwo">${pdRow('So far', `<input type="number" data-goalv value="${D.series[0].values[0] ?? 0}">`)}${pdRow('Goal', pdNum('goal', e.goal, 0, 1e12))}</div>${pdRow('A line below', `<input data-goall maxlength="60" value="${esc(D.labels[0] || '')}" placeholder="e.g. As of Sunday">`)}` : '<button class="sm" data-act="cells">✎ Edit the numbers…</button>'}
    <div class="pdTwo">${pdRow('Before numbers', `<input data-k="pre" maxlength="8" value="${esc(e.pre)}" placeholder="$">`)}${pdRow('After numbers', `<input data-k="suf" maxlength="12" value="${esc(e.suf)}" placeholder="%">`)}</div>
    ${goal ? '' : pdChk('values', e.values, D.series.length > 1 && e.kind !== 'pie' ? 'Write the numbers (one set only)' : 'Write the numbers')}
    ${e.kind === 'pie' ? '' : `<div class="pdRow"><span>Colour${D.series.length > 1 ? 's' : ''}</span><span class="row" style="gap:4px;flex-wrap:wrap">${D.series.map((s, i) => `<input type="color" data-ser="${i}" value="${s.color || PD_SERIES[i]}" title="${esc(s.name || 'Series ' + (i + 1))}" aria-label="Colour of ${esc(s.name || 'series ' + (i + 1))}">`).join('')}${D.series.some(s => s.color) ? '<button class="sm" data-act="serdef" title="The colours chosen to be told apart by everyone">↺</button>' : ''}</span></div>`}`;
}

/* --- several at once --- */
// what a field is when all of them agree on it; undefined when they don't
function pdCommon(list, keys){ const o = {}; for (const k of keys) { const v = list[0] && list[0][k]; if (list.every(x => x[k] === v)) o[k] = v; } return o; }
const pdHasBox = e => PD_BOXED.has(e.type) && e.type !== 'logo', pdHasFill = e => e.type === 'shape' || e.type === 'decor';
function pdMultiForm(sel){
  const tx = sel.filter(pdHasBox), sh = sel.filter(pdHasFill), md = sel.filter(e => e.type === 'image' || e.type === 'video'), S = pdCommon(sh, ['fill', 'fillOpacity', 'stroke', 'strokeWidth']), M = pdCommon(md, ['radius', 'border', 'borderColor', 'fit']), G = pdCommon(sel, ['w', 'h', 'opacity']), to = PD.alignTo || 'sel';
  const b = (a, n, t) => `<button class="sm" data-align="${a}" title="${t || n}">${n}</button>`;
  return `<div class="pdGrp"><b>${sel.length} elements</b>${pdRow('Line them up with', `<select id="pdAlTo"><option value="sel">each other</option><option value="slide" ${to === 'slide' ? 'selected' : ''}>the slide</option></select>`)}
      <div class="ldBtnGrid">${b('left', '⇤ Left')}${b('hcenter', '↔ Centre')}${b('right', '⇥ Right')}${b('top', '⤒ Top')}${b('vmiddle', '↕ Middle')}${b('bottom', '⤓ Bottom')}${b('h', '⇹ Spread across', 'Equal gaps from left to right')}${b('v', '⇳ Spread down', 'Equal gaps from top to bottom')}</div>
      <div class="ldBtnGrid"><button class="sm" data-same="w" title="As wide as the first one selected">↔ Same width</button><button class="sm" data-same="h" title="As tall as the first one selected">↕ Same height</button></div>
      <div class="ldGeo">${pdRow('W', pdNum('w', G.w, 4, 20000))}${pdRow('H', pdNum('h', G.h, 4, 20000))}${pdRow('Opacity', pdNum('opacity', G.opacity, 0, 1, 0.05))}</div>
      <div class="ldBtnGrid"><button class="sm" data-act="group">Group (Ctrl+G)</button><button class="sm" data-act="ungroup">Ungroup</button><button class="sm" data-act="dup">Duplicate</button><button class="sm" data-act="del">Delete</button><button class="sm" data-act="keep" title="Use them again in any presentation">☆ Keep in My elements…</button></div></div>
    ${tx.length ? pdBoxForm(pdCommon(tx.map(e => e.box), Object.keys(PD_BOX)), tx.length === sel.length ? '' : ` (${tx.length} of them)`) : ''}
    ${sh.length ? `<div class="pdGrp"><b>Shapes${sh.length === sel.length ? '' : ` (${sh.length} of them)`}</b><div class="pdTwo">${pdRow('Fill', `<span class="row" style="gap:4px">${pdChk('hasFill', S.fill !== undefined ? !!S.fill : sh.some(e => e.fill), '')}${pdColor('fill', S.fill, '#d9a441')}</span>`)}${pdRow('Fill opacity', pdNum('fillOpacity', S.fillOpacity, 0, 1, 0.05))}</div><div class="pdTwo">${pdRow('Outline', pdColor('stroke', S.stroke))}${pdRow('Thickness', pdNum('strokeWidth', S.strokeWidth, 0, 60))}</div></div>` : ''}
    ${md.length ? `<div class="pdGrp"><b>Pictures and videos${md.length === sel.length ? '' : ` (${md.length} of them)`}</b><div class="pdTwo">${pdRow('Corners', pdNum('radius', M.radius, 0, 2000))}${pdRow('Border', pdNum('border', M.border, 0, 60))}</div>${pdRow('Border colour', pdColor('borderColor', M.borderColor))}</div>` : ''}
    ${pdAnimForm(sel)}`;
}
// which of the selected elements a field is for
const pdFor = (k, els) => k.startsWith('box.') ? els.filter(pdHasBox) : ['hasFill', 'fill', 'fillOpacity', 'stroke', 'strokeWidth'].includes(k) ? els.filter(pdHasFill) : ['radius', 'border', 'borderColor'].includes(k) && els.length > 1 ? els.filter(e => e.type === 'image' || e.type === 'video') : els;
function pdSameSize(k){ const els = pdSelEls().filter(pdMovable), first = pdEl(PD.sel[0]); if (els.length < 2 || !first) return; pdSetEl(els.map(e => e.id), e => { e[k] = first[k]; }, 'same-' + k); }
// a look, copied from one element to others: text settings to text, fills to shapes, borders and adjustments to pictures
const PD_LOOK = {box: Object.keys(PD_BOX), shape: ['fill', 'fillOpacity', 'stroke', 'strokeWidth', 'radius'], media: ['radius', 'border', 'borderColor', 'adj', 'fit'], table: ['headFill', 'headColor', 'stripe', 'lineColor', 'lineWidth', 'cellPad']};
const pdPick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, structuredClone(o[k])]));
function pdCopyLook(){ const e = pdSelEls()[0]; if (!e) return false;
  PD.look = {opacity: e.opacity, ...(pdHasBox(e) ? {box: pdPick(e.box, PD_LOOK.box)} : {}), ...(pdHasFill(e) ? {shape: pdPick(e, PD_LOOK.shape)} : {}), ...(e.type === 'image' || e.type === 'video' ? {media: {adj: null, ...pdPick(e, PD_LOOK.media)}} : {}), ...(e.type === 'table' ? {table: pdPick(e, PD_LOOK.table)} : {})};
  toast('Look copied: select other elements and press Ctrl+Shift+V'); return true; }
function pdPasteLook(){ const L = PD.look, els = pdSelEls().filter(e => !e.master && !e.locked); if (!L || !els.length) return false;
  pdSetEl(els.map(e => e.id), e => { e.opacity = L.opacity; if (L.box && pdHasBox(e)) Object.assign(e.box, structuredClone(L.box)); if (L.shape && pdHasFill(e)) Object.assign(e, structuredClone(L.shape)); if (L.media && (e.type === 'image' || e.type === 'video')) Object.assign(e, structuredClone(L.media)); if (L.table && e.type === 'table') Object.assign(e, structuredClone(L.table)); }, 'look'); return true; }
function pdTextKey(fn){ const els = pdSelEls().filter(e => pdHasBox(e) && !e.master && !e.locked); if (!els.length) return false; const first = els[0].box; pdSetEl(els.map(e => e.id), e => fn(e.box, first), 'textkey'); return true; }
// Tab: the next element, in the order they were put on the slide
function pdNextEl(dir){ const l = (pdResolved()?.elements || []).filter(e => !e.master && !e.hidden); if (!l.length) return; const i = l.findIndex(e => e.id === PD.sel[0]); PD.sel = [l[i < 0 ? (dir > 0 ? 0 : l.length - 1) : (i + dir + l.length) % l.length].id]; pdPanels(); pdDrawOverlay(); }

/* --- words that don't fit --- */
// the box as tall as its words need at their full size
function pdFitBox(id){ const h = PD.view.textHeight(id); if (h > 0) pdSetEl([id], e => { e.h = Math.max(4, Math.ceil(h + (e.box?.size || 72) * 0.06)); }, 'fitbox'); }
function pdOverMarks(){ if (!PD || !PD.view) return; const o = PD.view.overflow(), k = o.join(); if (k === (PD.over || []).join()) return; PD.over = o; pdDrawOverlay(); pdLayers(); const w = $('#pdOverW'); if (w) w.hidden = !(PD.sel.length === 1 && o.includes(PD.sel[0])); }
// every slide whose words don't fit their box, measured out of sight: [slide number]
async function pdOverflowSlides(deck){
  const box = document.createElement('div'), out = []; box.style.cssText = `position:fixed;left:-${deck.canvas.w + 100}px;top:0;width:${deck.canvas.w}px;height:${deck.canvas.h}px;pointer-events:none;visibility:hidden;contain:strict`; document.body.appendChild(box);
  const v = createDeckView(box, {mediaURL: () => null, still: true, noBackground: true});
  try { let t = performance.now(); for (const [i, s] of deck.slides.entries()) { if (s.hidden) continue; const r = pdResolve(deck, s); v.render({...r, elements: r.elements.filter(e => PD_TYPES[e.type].text || e.type === 'table')}, s.id); v.refit(); if (v.overflow().length) out.push(i + 1); if (performance.now() - t > 40) { await new Promise(r2 => setTimeout(r2)); t = performance.now(); } } }
  finally { v.destroy(); box.remove(); }
  return out;
}

/* --- shapes, decorations and My elements --- */
function pdShapesUI(){
  const ids = pdAllIds(PD.deck), parts = db.pdParts || [], col = (PD.deck.defaults.colors || [])[2] || '#d9a441', th = o => pdShapeSvg({w: 60, h: 46, fill: col, stroke: '#ffffff', strokeWidth: o.shape === 'line' || o.shape === 'arrow' ? 4 : 0, fillOpacity: 1, ...o}); void ids;
  const m = modal('Shapes and My elements', `<h4 style="margin:0 0 6px">Shapes</h4><div class="pdShG">${PD_SHAPES.map(s => `<button data-sh="${s}" title="${PD_SHAPE_NAMES[s]}" aria-label="${PD_SHAPE_NAMES[s]}">${th({type: 'shape', shape: s})}</button>`).join('')}</div>
    <h4 style="margin:12px 0 6px">Decorations</h4><div class="pdShG">${PD_DECOR.map(d => `<button data-de="${d}" title="${d[0].toUpperCase() + d.slice(1)}" aria-label="${d}">${th({type: 'decor', preset: d})}</button>`).join('')}</div>
    <h4 style="margin:12px 0 6px">My elements</h4>${parts.length ? `<div class="pdParts">${parts.map(p => `<div class="pdPart"><button data-pt="${p.id}" title="Put it on the slide"><span class="pdPartTh" data-pth="${p.id}"></span><b>${esc(p.name)}</b></button><button class="ldIco" data-ptd="${p.id}" title="Remove it from My elements" aria-label="Remove ${esc(p.name)}">✕</button></div>`).join('')}</div>` : '<p class="muted">Nothing kept yet. Select one or more elements on a slide and choose “☆ Keep in My elements”: a styled shape, a name plate, a whole group. They are then here in every presentation.</p>'}`);
  $('.card', m).classList.add('wide'); const views = [], shut = () => { for (const v of views.splice(0)) v.destroy(); };
  m.querySelectorAll('[data-pth]').forEach(el => { const p = parts.find(x => x.id === el.dataset.pth), v = createDeckView(el, {mediaURL: opMediaURL, logoId: pdLogoId(), still: true}); v.render({canvas: {w: p.w, h: p.h}, background: {kind: 'none'}, elements: p.els}, p.id); views.push(v); });
  new MutationObserver((_, o) => { if (!m.classList.contains('open') || !m.contains(views[0] ? views[0].el : m.firstChild)) { o.disconnect(); shut(); } }).observe(m, {attributes: true, attributeFilter: ['class'], childList: true});
  const close = () => m.classList.remove('open');
  m.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { close(); pdAddElement('shape', b.dataset.sh); }); m.querySelectorAll('[data-de]').forEach(b => b.onclick = () => { close(); pdAddElement('decor', b.dataset.de); });
  m.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { close(); pdAddPart(b.dataset.pt); });
  m.querySelectorAll('[data-ptd]').forEach(b => b.onclick = () => { const p = parts.find(x => x.id === b.dataset.ptd); if (!confirm(`Remove “${p.name}” from My elements? Slides that already have it keep it.`)) return; db.pdParts = parts.filter(x => x !== p); save(); shut(); pdShapesUI(); });
}
function pdAddPart(id){
  const p = (db.pdParts || []).find(x => x.id === id); if (!p || !pdPage()) return; if (pdPage().elements.length + p.els.length > PD_LIMITS.elements) return toast(`A slide can have up to ${PD_LIMITS.elements} elements`);
  const add = pdPartEls(p, PD.deck.canvas, pdAllIds(PD.deck)); pdChangePage(s => { s.elements.push(...add); }, 'part-' + Date.now()); PD.sel = add.map(e => e.id); pdPanels(); pdDrawOverlay();
}
async function pdKeepPart(){
  const els = pdSelEls().filter(e => !e.master); if (!els.length) return; if ((db.pdParts || []).length >= PD_LIMITS.parts) return toast(`My elements can have up to ${PD_LIMITS.parts}: remove one first`); if (els.length > PD_LIMITS.partEls) return toast(`Up to ${PD_LIMITS.partEls} elements can be kept together`);
  const n = await ask('Name', els.length === 1 ? pdElName(els[0]) : 'My group'); if (!n) return; const p = pdPartFrom(els, n, new Set((db.pdParts || []).map(x => x.id))); if (!p) return;
  db.pdParts = [...(db.pdParts || []), p]; save(); toast(`“${p.name}” is in My elements (◇ Shapes)`);
}
