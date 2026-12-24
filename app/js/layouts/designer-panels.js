"use strict";
/* --- Screen layouts (1.38): the designer's panels. -------------------------------------------------------------------
   Left: Elements (the 21 types), Templates (the 16 built-in ones), Saved (the library's layouts: open, duplicate,
   rename, delete, import, export). Right: the properties of the selection (or of the layout), and the layers
   (front at the top: hide, lock, rename, reorder by dragging, group, duplicate, delete). --- */
function ldPanels(){ if (!ldOpen()) return; ldLeft(); ldProps(); ldLayers(); ldTop(); }
const SL_GROUP_COLOR = {Words: '#4f8fd9', Media: '#3fae7a', 'Live info': '#d9a441', Slides: '#9a6fd9', Design: '#7b8494', 'Stage (private)': '#d9534f'};
// a small picture of a layout: each element as a box in its group's colour
function slThumb(l){
  const b = slWorking(l), c = b.canvas, bg = b.background.kind === 'color' ? b.background.color : '#1b2230';
  return `<svg viewBox="0 0 ${c.w} ${c.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect width="${c.w}" height="${c.h}" fill="${slHex(bg) || '#1b2230'}"/>${b.elements.filter(e => !e.hidden).map(e =>
    `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" rx="${Math.min(e.w, e.h) * 0.04}" fill="${e.type === 'shape' ? slHex(e.style.fill) || '#555' : SL_GROUP_COLOR[SL_TYPES[e.type].g]}" fill-opacity="${e.type === 'shape' ? (e.style.fillOpacity ?? 1) * 0.9 : 0.55}" transform="rotate(${e.rot} ${e.x + e.w / 2} ${e.y + e.h / 2})"/>`).join('')}</svg>`;
}
const ldMatch = (...s) => !LD.q || s.join(' ').toLowerCase().includes(LD.q.toLowerCase());
function ldLeft(){
  const P = $('#ldPane'); if (!P) return;
  document.querySelectorAll('#laydes [data-ldtab]').forEach(b => { b.classList.toggle('on', b.dataset.ldtab === LD.tab); b.setAttribute('aria-selected', b.dataset.ldtab === LD.tab); });
  if (LD.tab === 'elements') {
    if (!LD.l) { P.innerHTML = '<p class="muted ldPad">Open a layout (Saved) or start one from a template to add elements.</p>'; return; }
    const groups = {}; for (const [k, t] of Object.entries(SL_TYPES)) if (ldMatch(t.n, t.d, t.g)) (groups[t.g] ||= []).push([k, t]);
    P.innerHTML = Object.entries(groups).map(([g, list]) => `<div class="side-h">${esc(g)}</div><div class="ldAddGrid">${list.map(([k, t]) => `<button data-add="${k}" title="${esc(t.d)}"><span class="ldDot" style="background:${SL_GROUP_COLOR[g]}"></span>${esc(t.n)}${t.priv ? ' 🔒' : ''}</button>`).join('')}</div>`).join('')
      || '<p class="muted ldPad">Nothing matches.</p>';
    P.querySelectorAll('[data-add]').forEach(b => b.onclick = () => ldAdd(b.dataset.add));
  } else if (LD.tab === 'templates') {
    const list = SL_TEMPLATES.filter(t => ldMatch(t.name, t.description, SL_CATEGORIES[t.category]));
    P.innerHTML = list.map(t => `<div class="ldCard"><div class="ldThumb">${slThumb(t)}</div><b>${esc(t.name)}</b><div class="muted">${esc(SL_CATEGORIES[t.category])} · ${t.canvas.w} × ${t.canvas.h}</div>
      <div class="muted ldDesc">${esc(t.description)}</div><button class="sm acc" data-tpl="${t.id}">Use this template</button></div>`).join('') || '<p class="muted ldPad">Nothing matches.</p>';
    P.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => ldNew(slTemplate(b.dataset.tpl)));
  } else {
    const list = slList().filter(l => ldMatch(l.name, l.description, SL_CATEGORIES[l.category]));
    P.innerHTML = `<div class="row ldPad" style="gap:4px;flex-wrap:wrap"><button class="sm acc" id="ldNewB">＋ Blank</button><button class="sm" id="ldImpB" title="Add layouts from a .sclayout file">📂 Import…</button><button class="sm" id="ldExpAll" title="Save all your layouts to one file (a backup of your layouts)">⇩ Export all</button></div>
      ${slList().length ? '' : '<div class="ldPad ldEmptyList"><b>No layouts yet.</b><p class="muted">Start from a template, a blank canvas, or import a layout file. Your layouts are saved in the library and in every backup.</p></div>'}
      ${list.map(l => { const used = slUsedBy(l.id); return `<div class="ldCard ${l.id === LD.id ? 'on' : ''}"><div class="ldThumb" data-open="${l.id}" aria-label="Open ${esc(l.name)}">${slThumb(l)}</div><b>${esc(l.name)}</b>
        <div class="muted">${esc(SL_CATEGORIES[l.category])} · ${l.canvas.w} × ${l.canvas.h}${l.draft ? ' · <span class="ldBadge">draft</span>' : ''}${l.rev ? ` · v${l.rev}` : ' · not applied'}</div>
        ${used.length ? `<div class="muted">On: ${esc(used.join(', '))}</div>` : ''}${slMissingMedia(l, db.media).length ? '<div class="warn">⚠ uses missing media</div>' : ''}
        <div class="row" style="gap:4px;flex-wrap:wrap"><button class="sm" data-open="${l.id}">Open</button><button class="sm" data-dup="${l.id}">Duplicate</button><button class="sm" data-ren="${l.id}">Rename</button><button class="sm" data-del="${l.id}">Delete</button></div></div>`; }).join('')}`;
    $('#ldNewB', P).onclick = () => ldNew(); $('#ldImpB', P).onclick = () => slImport(ls => { ldLoad(ls[0].id); }); $('#ldExpAll', P).onclick = () => slExport();
    P.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { ldLoad(b.dataset.open); LD.tab = 'elements'; ldLeft(); });
    P.querySelectorAll('[data-dup]').forEach(b => b.onclick = () => { const l = slAdd(slGet(b.dataset.dup)); if (l) { ldLoad(l.id); toast(`“${l.name}” made`); } });
    P.querySelectorAll('[data-ren]').forEach(b => b.onclick = async () => { const l = slGet(b.dataset.ren), n = await ask('Rename the layout', l.name); if (n) { slRename(slList(), l, n); save(); ldPanels(); } });
    P.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const l = slGet(b.dataset.del), used = slUsedBy(l.id);
      if (!confirm(`Delete the layout “${l.name}”?${used.length ? `\n\n${used.join(', ')} use${used.length === 1 ? 's' : ''} it and will go back to drawing ${used.length === 1 ? 'itself' : 'themselves'} as before.` : ''}`)) return;
      slRemove(l.id); if (LD.id === l.id) ldLoad(''); else ldPanels(); toast(`“${l.name}” deleted`); });
  }
}
/* --- properties --- */
const ldGet = (o, path) => path.split('.').reduce((v, k) => v == null ? v : v[k], o);
const ldPut = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); let t = o; for (const k of ks) t = t[k] ||= {}; if (v === '' || v === undefined) delete t[last]; else t[last] = v; };
function ldField(f, v){
  const id = 'ldp-' + f.p.replace(/\./g, '-'), lab = `<label for="${id}">${esc(f.n)}</label>`, a = `id="${id}" data-p="${f.p}" data-k="${f.k}"${f.p.startsWith('bind.') ? ` data-bind="${f.p.slice(5)}"` : ''}`;
  if (f.k === 'check') return `<label class="chk"><input type="checkbox" ${a} ${v ? 'checked' : ''}> ${esc(f.n)}</label>`;
  if (f.k === 'sel') return `${lab}<select ${a}>${f.o.map(([x, n]) => `<option value="${esc(x)}" ${String(v ?? f.d ?? '') === String(x) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  if (f.k === 'area') return `${lab}<textarea ${a} rows="3" maxlength="${SL_LIMITS.text}">${esc(v ?? '')}</textarea>`;
  if (f.k === 'color') return `${lab}<span class="row" style="gap:4px"><input type="color" ${a} value="${slHex(v) || f.d || '#ffffff'}">${f.theme ? `<label class="chk muted" title="Use the output's theme"><input type="checkbox" data-theme="${f.p}" ${v ? '' : 'checked'}> theme</label>` : ''}</span>`;
  if (f.k === 'range') return `${lab}<input type="range" ${a} min="${f.min}" max="${f.max}" step="${f.step}" value="${v ?? f.d}">`;
  if (f.k === 'num') return `${lab}<input type="number" ${a} value="${v ?? ''}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} step="${f.step || 1}">`;
  return `${lab}<input ${a} value="${esc(v ?? '')}" ${f.list ? `list="${f.list}"` : ''} maxlength="${f.max || 200}">`;
}
const ldMediaOpts = type => [['', 'Choose…'], ...db.media.filter(m => m.type === type).map(m => [m.id, m.name || m.id])];
function ldStyleFields(t){
  const F = {font: {n: 'Font (empty: the theme’s)', k: 'text', list: 'dsFonts', max: 120}, size: {n: 'Largest text size', k: 'num', min: 8, max: 600}, minSize: {n: 'Smallest text size', k: 'num', min: 8, max: 600},
    color: {n: 'Colour', k: 'color', theme: true}, align: {n: 'Align', k: 'sel', o: [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], d: 'center'},
    valign: {n: 'Vertical', k: 'sel', o: [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], d: 'middle'}, bold: {n: 'Bold', k: 'check'}, italic: {n: 'Italic', k: 'check'}, upper: {n: 'Capitals', k: 'check'},
    shadow: {n: 'Shadow', k: 'check'}, outline: {n: 'Outline (px)', k: 'num', min: 0, max: 20}, lineHeight: {n: 'Line spacing (0: normal)', k: 'num', min: 0, max: 3, step: 0.05},
    fill: {n: 'Fill', k: 'color', theme: t !== 'shape', d: '#2a4d7a'}, fillOpacity: {n: 'Fill strength', k: 'range', min: 0, max: 1, step: 0.05, d: 1}, radius: {n: 'Corner rounding', k: 'num', min: 0, max: 2000},
    padding: {n: 'Padding', k: 'num', min: 0, max: 400}, border: {n: 'Border (px)', k: 'num', min: 0, max: 60}, borderColor: {n: 'Border colour', k: 'color', d: '#ffffff'},
    shape: {n: 'Shape', k: 'sel', o: [['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['line', 'Line']]}, stroke: {n: 'Line colour', k: 'color', d: '#ffffff'},
    fit: {n: 'Fit', k: 'sel', o: [['cover', 'Fill the box (crop)'], ['contain', 'Whole picture'], ['fill', 'Stretch']]}, speed: {n: 'Speed', k: 'sel', o: [['slow', 'Slow'], ['medium', 'Medium'], ['fast', 'Fast']], d: 'medium'},
    format: {n: 'Clock', k: 'sel', o: [['12', '12-hour'], ['24', '24-hour']]}, seconds: {n: 'Seconds', k: 'check'}, accent: {n: 'Accent', k: 'color', d: '#d9a441'}, bgColor: {n: 'Background', k: 'color', d: '#ffffff'}};
  return SL_STYLE_FOR(t).map(k => ({...F[k], p: 'style.' + k}));
}
function ldBindFields(t){
  const B = {lyrics: [{p: 'bind.only', n: 'Shows', k: 'sel', o: [['all', 'Every slide’s words'], ['songs', 'Songs and other words, not Scripture']]}],
    text: [{p: 'bind.text', n: 'Text ({item} {next} {info} {church} {plan} {date})', k: 'area'}],
    image: [{p: 'bind.mediaId', n: 'Picture', k: 'sel', o: ldMediaOpts('image')}], video: [{p: 'bind.mediaId', n: 'Video', k: 'sel', o: ldMediaOpts('video')}, {p: 'bind.loop', n: 'Loop', k: 'check'}],
    camera: [{p: 'bind.cam', n: 'Camera', k: 'sel', o: [['main', 'The Output’s camera'], ['alt', 'The Alternate output’s camera'], ['stream', 'The Stream’s camera']]}],
    countdown: [{p: 'bind.mode', n: 'Counts', k: 'sel', o: [['timer', 'The timer'], ['time', 'To a time of day'], ['slide', 'The live countdown slide']]}, {p: 'bind.time', n: 'Time (HH:MM)', k: 'text', max: 5}, {p: 'bind.endText', n: 'At zero, show', k: 'text', max: 120},
      {p: 'bind.onStream', n: 'Show the timer on livestream outputs too', k: 'check'}],
    announcement: [{p: 'bind.live', n: 'Show the live audience alert', k: 'check'}, {p: 'bind.text', n: 'Otherwise show', k: 'area'}],
    ticker: [{p: 'bind.live', n: 'Show the live ticker', k: 'check'}, {p: 'bind.text', n: 'Otherwise show', k: 'area'}],
    qr: [{p: 'bind.text', n: 'Link or text', k: 'text', max: 600}], nextSlide: [{p: 'bind.label', n: 'With its section name', k: 'check'}]};
  return B[t] || [];
}
function ldProps(){
  const P = $('#ldProps'); if (!P) return;
  if (!LD.l) { P.innerHTML = '<p class="muted ldPad">No layout open.</p>'; return; }
  const sel = ldSelEls();
  if (sel.length > 1) {
    P.innerHTML = `<div class="side-h" style="margin-top:0">${sel.length} selected</div>
      <div class="ldBtnGrid">${[['left', '⇤ Left'], ['hcenter', '↔ Centre'], ['right', '⇥ Right'], ['top', '⤒ Top'], ['vmiddle', '↕ Middle'], ['bottom', '⤓ Bottom']].map(([k, n]) => `<button class="sm" data-al="${k}">${n}</button>`).join('')}</div>
      <div class="ldBtnGrid"><button class="sm" data-dist="x" title="Equal gaps across (3 or more)">Space across</button><button class="sm" data-dist="y" title="Equal gaps down (3 or more)">Space down</button></div>
      <div class="ldBtnGrid"><button class="sm" id="ldGrp">Group (Ctrl+G)</button><button class="sm" id="ldUngrp">Ungroup</button><button class="sm" id="ldDupM">Duplicate</button><button class="sm" id="ldDelM">Delete</button></div>`;
    P.querySelectorAll('[data-al]').forEach(b => b.onclick = () => ldAlign(b.dataset.al)); P.querySelectorAll('[data-dist]').forEach(b => b.onclick = () => ldDistribute(b.dataset.dist));
    $('#ldGrp', P).onclick = ldGroup; $('#ldUngrp', P).onclick = ldUngroup; $('#ldDupM', P).onclick = ldDuplicate; $('#ldDelM', P).onclick = ldDelete; return;
  }
  if (sel.length === 1) {
    const e = sel[0], T = SL_TYPES[e.type], priv = slPrivateType(e.type);
    const geo = [{p: 'x', n: 'X', k: 'num'}, {p: 'y', n: 'Y', k: 'num'}, {p: 'w', n: 'Width', k: 'num', min: 4}, {p: 'h', n: 'Height', k: 'num', min: 4}, {p: 'rot', n: 'Rotation °', k: 'num', min: -360, max: 360}];
    P.innerHTML = `<div class="side-h" style="margin-top:0">${esc(T.n)}${priv ? ' <span class="ldBadge priv" title="Shown only on confidence monitors whose display may show private content">private</span>' : ''}</div>
      <div class="muted" style="font-size:12px;margin-bottom:6px">${esc(T.d)}</div>
      ${ldField({p: 'name', n: 'Name', k: 'text', max: 40}, e.name)}
      <div class="ldGeo">${geo.map(f => `<div>${ldField(f, Math.round(e[f.p] * 10) / 10)}</div>`).join('')}<div><label class="chk" title="Change width and height together"><input type="checkbox" id="ldRatio" ${LD.keepRatio ? 'checked' : ''}> keep ratio</label></div></div>
      ${ldField({p: 'opacity', n: 'Opacity', k: 'range', min: 0, max: 1, step: 0.05, d: 1}, e.opacity)}
      <div class="row" style="gap:8px;flex-wrap:wrap">${ldField({p: 'hidden', n: 'Hidden', k: 'check'}, e.hidden)}${ldField({p: 'locked', n: 'Locked', k: 'check'}, e.locked)}</div>
      <label>Shows on</label><div class="row" style="gap:8px;flex-wrap:wrap">${SL_KINDS.map(k => `<label class="chk"><input type="checkbox" data-out="${k}" ${e.outputs.includes(k) ? 'checked' : ''} ${priv ? 'disabled' : ''}> ${esc({audience: 'Audience', confidence: 'Confidence', stream: 'Livestream'}[k])}</label>`).join('')}</div>
      ${ldBindFields(e.type).length ? `<div class="side-h">Content</div>${ldBindFields(e.type).map(f => ldField(f, ldGet(e, f.p))).join('')}` : ''}
      ${e.type === 'image' || e.type === 'video' ? (e.bind.mediaId && !db.media.some(m => m.id === e.bind.mediaId) ? '<div class="warn">⚠ This picture or video is not in Media: the screens show nothing here.</div>' : '') : ''}
      ${e.type === 'qr' && e.bind.text && !QR.encode(e.bind.text) ? '<div class="warn">⚠ Too long for a QR code.</div>' : ''}
      <div class="side-h">Look</div>${ldStyleFields(e.type).map(f => ldField(f, ldGet(e, f.p))).join('')}
      <div class="ldBtnGrid" style="margin-top:8px"><button class="sm" id="ldDup1">Duplicate</button><button class="sm" id="ldDel1">Delete</button></div>`;
    const set = (path, v, live) => ldChange(d => { const t = d.elements.find(x => x.id === e.id); if (!t) return;
      if (LD.keepRatio && (path === 'w' || path === 'h')) { const r = t.w / t.h; if (path === 'w') t.h = Math.round(v / r); else t.w = Math.round(v * r); }
      ldPut(t, path, v); }, live ? `${e.id}:${path}` : '', true);
    P.querySelectorAll('[data-p]').forEach(x => { const k = x.dataset.k, path = x.dataset.p;
      const val = () => k === 'check' ? x.checked : k === 'num' || k === 'range' ? (x.value === '' ? undefined : +x.value) : x.value;
      if (k === 'text' || k === 'area' || k === 'range' || k === 'color') x.oninput = () => set(path, val(), true);
      x.onchange = () => { set(path, val(), false); if (path === 'bind.mediaId' || path === 'locked' || path === 'style.shape' || path === 'bind.mode') ldProps(); }; });
    P.querySelectorAll('[data-theme]').forEach(c => c.onchange = () => { const path = c.dataset.theme, inp = P.querySelector(`[data-p="${path}"]`); set(path, c.checked ? '' : inp.value, false); });
    P.querySelectorAll('[data-out]').forEach(c => c.onchange = () => ldChange(d => { const t = d.elements.find(x => x.id === e.id);
      const s = new Set(t.outputs); if (c.checked) s.add(c.dataset.out); else s.delete(c.dataset.out); t.outputs = SL_KINDS.filter(k => s.has(k)); if (!t.outputs.length) { t.outputs = [c.dataset.out]; c.checked = true; } }, '', true));
    $('#ldRatio', P).onchange = ev => { LD.keepRatio = ev.target.checked; };
    $('#ldDup1', P).onclick = ldDuplicate; $('#ldDel1', P).onclick = ldDelete; return;
  }
  // nothing selected: the layout itself
  const l = LD.l, b = ldBody(), preset = `${b.canvas.w}x${b.canvas.h}`, outs = db.outputs || [];
  P.innerHTML = `<div class="side-h" style="margin-top:0">Layout</div>
    ${ldField({p: 'description', n: 'Description', k: 'area'}, l.description)}
    ${ldField({p: 'category', n: 'Category', k: 'sel', o: Object.entries(SL_CATEGORIES)}, l.category)}
    <label for="ldCanvas">Canvas</label><select id="ldCanvas">${LD_CANVAS_PRESETS.map(([v, n]) => `<option value="${v}" ${v === preset ? 'selected' : ''}>${esc(n)}</option>`).join('')}${LD_CANVAS_PRESETS.some(p => p[0] === preset) ? '' : `<option selected value="${preset}">Custom (${b.canvas.w} × ${b.canvas.h})</option>`}</select>
    <div class="ldGeo"><div><label for="ldCw">Width</label><input type="number" id="ldCw" value="${b.canvas.w}" min="${SL_LIMITS.canvasMin}" max="${SL_LIMITS.canvasMax}"></div><div><label for="ldCh">Height</label><input type="number" id="ldCh" value="${b.canvas.h}" min="${SL_LIMITS.canvasMin}" max="${SL_LIMITS.canvasMax}"></div></div>
    <label class="chk"><input type="checkbox" id="ldScaleEls" checked> Scale the elements with the canvas</label>
    <label for="ldBgK">Background</label><select id="ldBgK">${[['live', 'What the output shows (theme, item, camera)'], ['color', 'A colour'], ['media', 'A picture or video'], ['none', 'Black (livestream: the key colour)']].map(([v, n]) => `<option value="${v}" ${b.background.kind === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    ${b.background.kind === 'color' ? `<input type="color" id="ldBgC" value="${b.background.color}">` : ''}
    ${b.background.kind === 'media' ? `<select id="ldBgM">${[['', 'Choose…'], ...db.media.filter(m => m.type === 'image' || m.type === 'video').map(m => [m.id, (m.type === 'video' ? '🎞 ' : '') + (m.name || m.id)])].map(([v, n]) => `<option value="${esc(v)}" ${b.background.mediaId === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
    <div class="ldGeo"><div><label for="ldSx">Safe area ↔ %</label><input type="number" id="ldSx" value="${b.safeArea.x}" min="0" max="20"></div><div><label for="ldSy">Safe area ↕ %</label><input type="number" id="ldSy" value="${b.safeArea.y}" min="0" max="20"></div>
      <div><label for="ldGs">Grid (px)</label><input type="number" id="ldGs" value="${LD.grid}" min="2" max="400"></div></div>
    <div class="side-h">Used on (changes the screens now)</div>
    ${outs.map(o => { const k = slOutputKind(o), on = slOutputLayoutId(o, db.settings.screens) === l.id; return `<label class="chk" style="display:flex"><input type="checkbox" data-use="${esc(o.id)}" ${on ? 'checked' : ''} ${!l.rev && !on ? 'disabled title="Apply to Live first"' : ''}> ${esc(o.name)} <span class="muted">&nbsp;${esc(OUT_KINDS[k] || k)}${!o.builtin && !o.enabled ? ', switched off' : ''}</span></label>`; }).join('')}
    ${!l.rev ? '<p class="muted" style="font-size:12px">Apply to Live once before choosing outputs: until then the outputs keep drawing themselves.</p>' : ''}
    <div class="side-h">Versions</div>
    ${(l.history || []).length ? [...l.history].reverse().map(h => `<div class="row" style="gap:6px"><span class="grow muted">Version ${h.rev || 'first'} · ${new Date(h.at).toLocaleString()}</span><button class="sm" data-ver="${h.rev}">Restore as draft</button></div>`).join('') : '<p class="muted" style="font-size:12px">Earlier versions appear here after Apply to Live.</p>'}`;
  const meta = (f, v) => { l[f] = f === 'category' ? (SL_CATEGORIES[v] ? v : 'custom') : slStr(v, SL_LIMITS.desc); l.modified = new Date().toISOString(); save(); };
  P.querySelectorAll('[data-p]').forEach(x => x.onchange = () => { meta(x.dataset.p, x.value); ldLeft(); });
  const resize = (w, h) => { const sc = $('#ldScaleEls', P).checked; ldChange(d => { const kx = w / d.canvas.w, ky = h / d.canvas.h, k = Math.min(kx, ky);
    if (sc) for (const e of d.elements) { const cx = (e.x + e.w / 2) * kx, cy = (e.y + e.h / 2) * ky; e.w = Math.round(e.w * k); e.h = Math.round(e.h * k); e.x = Math.round(cx - e.w / 2); e.y = Math.round(cy - e.h / 2);
      if (e.style.size) e.style.size = Math.max(8, Math.round(e.style.size * k)); if (e.style.minSize) e.style.minSize = Math.max(8, Math.round(e.style.minSize * k)); }
    d.canvas = {w, h}; }); ldFit(); };
  $('#ldCanvas', P).onchange = e => { const [w, h] = e.target.value.split('x').map(Number); resize(w, h); };
  $('#ldCw', P).onchange = e => resize(Math.round(+e.target.value) || b.canvas.w, b.canvas.h); $('#ldCh', P).onchange = e => resize(b.canvas.w, Math.round(+e.target.value) || b.canvas.h);
  $('#ldBgK', P).onchange = e => ldChange(d => { d.background.kind = e.target.value; });
  if ($('#ldBgC', P)) $('#ldBgC', P).onchange = e => ldChange(d => { d.background.color = e.target.value; });
  if ($('#ldBgM', P)) $('#ldBgM', P).onchange = e => ldChange(d => { d.background.mediaId = e.target.value; d.background.video = (db.media.find(m => m.id === e.target.value) || {}).type === 'video'; });
  $('#ldSx', P).onchange = e => ldChange(d => { d.safeArea.x = +e.target.value; }); $('#ldSy', P).onchange = e => ldChange(d => { d.safeArea.y = +e.target.value; });
  $('#ldGs', P).onchange = e => { LD.grid = Math.max(2, Math.min(400, Math.round(+e.target.value) || 40)); ldDrawOverlay(); };
  P.querySelectorAll('[data-use]').forEach(c => c.onchange = () => { const o = outs.find(x => x.id === c.dataset.use);
    if (c.checked && slOutputKind(o) !== 'confidence' && slWorking(l).elements.some(e => slPrivateType(e.type))) toast('Sermon notes and stage messages in this layout stay off this output: they show only on confidence monitors');
    slAssign(o.id, c.checked ? l.id : ''); toast(c.checked ? `${o.name} now shows “${l.name}” (version ${l.rev})` : `${o.name} draws itself as before`); ldPanels(); });
  P.querySelectorAll('[data-ver]').forEach(bt => bt.onclick = () => { if (l.draft && !confirm('Replace your current draft with this earlier version?')) return;
    slRestoreVersion(l, +bt.dataset.ver); save(); LD.hist.push(slWorking(l)); LD.sel = []; ldRender(); ldPanels(); toast('Earlier version restored as a draft: Apply to Live to show it'); });
}
/* --- layers --- */
function ldLayers(){
  const P = $('#ldLayers'); if (!P) return;
  if (!LD.l) { P.innerHTML = ''; return; }
  const els = [...ldBody().elements].reverse();
  P.innerHTML = (els.length ? els.map(e => `<div class="ldLayer ${LD.sel.includes(e.id) ? 'on' : ''} ${e.hidden ? 'hid' : ''}" role="option" aria-selected="${LD.sel.includes(e.id)}" tabindex="0" draggable="true" data-lid="${e.id}">
      <button class="ldIco" data-vis="${e.id}" title="${e.hidden ? 'Show' : 'Hide'}" aria-label="${e.hidden ? 'Show' : 'Hide'} ${esc(e.name)}">${e.hidden ? '◌' : '●'}</button>
      <button class="ldIco" data-lock="${e.id}" title="${e.locked ? 'Unlock' : 'Lock'}" aria-label="${e.locked ? 'Unlock' : 'Lock'} ${esc(e.name)}">${e.locked ? '🔒' : '🔓'}</button>
      <span class="grow ldLname" data-ren="${e.id}" title="Double-click to rename">${e.group ? '⧉ ' : ''}${esc(e.name)}</span><span class="ldDot" style="background:${SL_GROUP_COLOR[SL_TYPES[e.type].g]}" title="${esc(SL_TYPES[e.type].n)}"></span></div>`).join('')
    : '<p class="muted ldPad">No elements yet: add one from Elements on the left.</p>')
    + `<div class="ldBtnGrid ldLayerBtns"><button class="sm" data-ord="front" title="Bring to the front">⤒ Front</button><button class="sm" data-ord="forward" title="Bring forward">↑</button><button class="sm" data-ord="backward" title="Send backward">↓</button><button class="sm" data-ord="back" title="Send to the back">⤓ Back</button>
      <button class="sm" id="ldLgrp" title="Group (Ctrl+G)">Group</button><button class="sm" id="ldLungrp" title="Ungroup (Ctrl+Shift+G)">Ungroup</button><button class="sm" id="ldLdup" title="Duplicate (Ctrl+D)">Duplicate</button><button class="sm" id="ldLdel" title="Delete">Delete</button></div>`;
  const pick = (id, add) => { LD.sel = add ? (LD.sel.includes(id) ? LD.sel.filter(x => x !== id) : [...LD.sel, id]) : [id]; ldDrawOverlay(); ldProps(); ldLayers(); };
  P.querySelectorAll('[data-lid]').forEach(r => { r.onclick = ev => { if (ev.target.closest('.ldIco')) return; pick(r.dataset.lid, ev.shiftKey || ev.ctrlKey); };
    r.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); pick(r.dataset.lid, ev.shiftKey || ev.ctrlKey); } };
    r.ondragstart = ev => { ev.dataTransfer.setData('text/x-sc-layer', r.dataset.lid); ev.dataTransfer.effectAllowed = 'move'; };
    r.ondragover = ev => { if ([...ev.dataTransfer.types].includes('text/x-sc-layer')) { ev.preventDefault(); r.classList.add('drop'); } };
    r.ondragleave = () => r.classList.remove('drop');
    r.ondrop = ev => { ev.preventDefault(); r.classList.remove('drop'); const from = ev.dataTransfer.getData('text/x-sc-layer'), to = r.dataset.lid; if (!from || from === to) return;
      ldChange(d => { const fi = d.elements.findIndex(e => e.id === from), ti = d.elements.findIndex(e => e.id === to); d.elements = slMoveTo(d.elements, fi, ti); }); }; });
  P.querySelectorAll('[data-vis]').forEach(b => b.onclick = () => ldSetEl(b.dataset.vis, e => { e.hidden = !e.hidden; }));
  P.querySelectorAll('[data-lock]').forEach(b => b.onclick = () => ldSetEl(b.dataset.lock, e => { e.locked = !e.locked; }));
  P.querySelectorAll('[data-ren]').forEach(s => s.ondblclick = async () => { const e = ldEl(s.dataset.ren), n = await ask('Rename the layer', e.name); if (n) ldSetEl(e.id, t => { t.name = n; }); });
  P.querySelectorAll('[data-ord]').forEach(b => b.onclick = () => ldOrder(b.dataset.ord));
  $('#ldLgrp', P).onclick = ldGroup; $('#ldLungrp', P).onclick = ldUngroup; $('#ldLdup', P).onclick = ldDuplicate; $('#ldLdel', P).onclick = ldDelete;
}
