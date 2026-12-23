"use strict";
/* ------------------------------------------------------------------ */
/* CONTROL view — UI                                                   */
/* ------------------------------------------------------------------ */
function toast(t){ if (REHEARSAL && /^⚠|missing|could not|couldn.t|isn.t connected|not available/i.test(t)) rhLog('bad', t.replace(/^⚠\s*/, '')); const el = $('#toast'), m = $('#modal'); t = String(t); el.setAttribute('role', /^⚠|^🔐/.test(t) ? 'alert' : 'status'); el.textContent = t; el.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), Math.min(9000, Math.max(2400, 1200 + t.length * 55)));
  if (m && m.classList.contains('open') && m._saving) a11yError(m, t); }
/* right-hand boxes: drag to reorder, × to hide, "Arrange boxes" to bring them back */
const PANELS = [['live', 'Live output'], ['audio', 'Audio'], ['next', 'Next up'], ['alert', 'Audience alert'], ['lt', 'Lower third'], ['ticker', 'Scrolling ticker'], ['stage', 'Stage message'], ['notes', 'Sermon notes'], ['timer', 'Timer'], ['strm', 'Livestream'], ['cam', 'Live cameras']];
const panelEl = id => document.querySelector(`#right .box[data-panel="${id}"]`);
function panelCfg(){ const c = db.settings.panels ||= {}; c.order = (c.order || []).filter(id => PANELS.some(p => p[0] === id)); for (const [id] of PANELS) if (!c.order.includes(id)) c.order.push(id); c.hidden ||= []; return c; }
function applyPanels(){ const c = panelCfg(), R = $('#right'), btn = $('#panelsBtn');
  for (const id of c.order) { const el = panelEl(id); if (el) R.insertBefore(el, btn); el?.classList.toggle('phidden', c.hidden.includes(id)); }
  btn.textContent = c.hidden.length ? `⚙ Arrange boxes (${c.hidden.length} hidden)` : '⚙ Arrange boxes'; }
function initPanels(){
  let dragId = null;
  for (const [id, name] of PANELS) { const box = panelEl(id); if (!box) continue; const h = box.querySelector('h3');
    const first = h.firstElementChild; if (first && first.tagName === 'SPAN' && h.childNodes[0] === first) first.classList.add('ptitle');
    else { const s = document.createElement('span'); s.className = 'ptitle'; while (h.firstChild) s.appendChild(h.firstChild); h.appendChild(s); }
    const g = document.createElement('span'); g.className = 'pgrip'; g.textContent = '⠿'; g.title = 'Drag to move this box'; g.draggable = true; h.prepend(g);
    const x = document.createElement('button'); x.className = 'phide'; x.textContent = '×'; x.title = `Hide ${name} (bring it back with "Arrange boxes" at the bottom)`; h.appendChild(x);
    x.onclick = () => { const c = panelCfg(); if (!c.hidden.includes(id)) c.hidden.push(id); applyPanels(); save(); toast(`${name} hidden: "Arrange boxes" at the bottom brings it back`); };
    g.ondragstart = e => { dragId = id; e.dataTransfer.setData('text/x-sc-panel', id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setDragImage(box, 20, 14); setTimeout(() => box.classList.add('pdragging'), 0); };
    g.ondragend = () => { box.classList.remove('pdragging'); if (!dragId) return; dragId = null;
      panelCfg().order = [...document.querySelectorAll('#right .box[data-panel]')].map(b => b.dataset.panel); save(); }; }
  const R = $('#right');
  R.addEventListener('dragover', e => { if (!dragId) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const me = panelEl(dragId), vis = [...R.querySelectorAll('.box[data-panel]:not(.phidden)')].filter(b => b !== me);
    const after = vis.find(b => { const r = b.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    const ref = after || $('#panelsBtn'); if (me.nextElementSibling !== ref) R.insertBefore(me, ref); });
  R.addEventListener('drop', e => { if (dragId) { e.preventDefault(); e.stopPropagation(); } });
  $('#panelsBtn').onclick = openPanels;
  applyPanels();
}
function openPanels(){
  const c = panelCfg(), m = modal('Arrange boxes', `<p class="muted" style="margin-top:0">Tick the boxes you want on the right-hand side. To move a box, drag it by the <b>⠿</b> in its top-left corner. To hide one quickly, click the <b>×</b> in its top-right corner.</p>
    <div class="pnlist">${c.order.map(id => `<label><input type="checkbox" data-pn="${id}" ${c.hidden.includes(id) ? '' : 'checked'}>${esc(PANELS.find(p => p[0] === id)[1])}</label>`).join('')}</div>
    <button id="pnReset" style="margin-top:12px">Reset: show all, in the original order</button>`);
  m.querySelectorAll('[data-pn]').forEach(cb => cb.onchange = () => { const c = panelCfg(); c.hidden = c.hidden.filter(x => x !== cb.dataset.pn); if (!cb.checked) c.hidden.push(cb.dataset.pn); applyPanels(); save(); });
  $('#pnReset', m).onclick = () => { db.settings.panels = {}; applyPanels(); save(); m.classList.remove('open'); toast('Boxes reset'); };
}
// A dialog asked for from another SanctuaryCue window (the Production window's ⚙ Cameras…, ＋ Scene, ▦ Layouts…) opens
// here in the main window: bring this window to the front for it, and give the other window its place back afterwards.
let modalRaised = false, modalWatch = null;
function modal(title, bodyHTML, onSave, saveLabel = 'Save'){
  const m = $('#modal');
  if (!modalWatch) { modalWatch = new MutationObserver(() => { if (!m.classList.contains('open')) a11yDialogClosed(); if (modalRaised && !m.classList.contains('open')) { modalRaised = false; host?.raiseBack?.(); } });
    modalWatch.observe(m, {attributes: true, attributeFilter: ['class']}); }
  if (!modalRaised && host?.raiseMain && !document.hasFocus()) { modalRaised = true; host.raiseMain(); }
  const again = m.classList.contains('open'), topic = helpForTitle(title);
  m.innerHTML = `<div class="card"><h2><span id="mTitle">${esc(title)}</span>${topic ? '<button class="sm mHelp" title="What is this? (Shift+F1)" aria-label="Help for this window">?</button>' : ''}</h2><div class="mb">${bodyHTML}</div><div class="foot"><button data-x>${onSave ? 'Cancel' : 'Close'}</button>${onSave ? `<button class="acc" data-s>${esc(saveLabel)}</button>` : ''}</div></div>`;
  m.classList.add('open'); a11yDialog(m, again); if (topic) m.querySelector('.mHelp').onclick = () => helpSide(topic);
  const close = () => m.classList.remove('open');
  m.querySelector('[data-x]').onclick = close;
  m.onclick = e => { if (e.target === m) close(); };
  if (onSave) m.querySelector('[data-s]').onclick = () => { a11yError(m, ''); m._saving = true; let r; try { r = onSave(m); } finally { m._saving = false; } if (r !== false) close(); };   // _saving: what is said while saving fails is shown in the window too
  return m;
}
function ask(title, value = '', type = 'text'){
  return new Promise(res => { let done = false;
    const m = modal(title, `<input id="askIn" type="${type}" style="width:100%" value="${esc(value)}">`, m => { done = true; res($('#askIn', m).value.trim()); }, 'OK');
    const inp = $('#askIn', m); inp.focus(); inp.select?.();
    inp.onkeydown = e => { if (e.key === 'Enter') m.querySelector('[data-s]').click(); };
    const obs = new MutationObserver(() => { if (!m.classList.contains('open')) { obs.disconnect(); if (!done) res(null); } });
    obs.observe(m, {attributes:true, attributeFilter:['class']}); });
}
const winByName = {};
function openWin(view, name, feats){ const w = window.open('?view=' + view, name, feats); if (w) { outWins.add(w); winByName[name] = w; } else toast('Window blocked — allow pop-ups'); return w; }

