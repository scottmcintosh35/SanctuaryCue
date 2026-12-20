"use strict";
/* --- Visual presentations (1.39): editing words on the slide. -----------------------------------------------------
   Double-click a text element: an editor opens in its place, at the zoom of the canvas, with a small toolbar (bold,
   italic, underline, colour, size, font, alignment, bullets, numbers, capitals). What is typed is read back into
   the deck's rich text (paragraphs of runs: pdDocFromDom) and never kept as HTML; pasted text comes in as plain text.
   The words are kept as you type (one undo step per pause) and when the editor closes. --- */
function pdRgbHex(c){ const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); if (m) return '#' + [m[1], m[2], m[3]].map(x => (+x).toString(16).padStart(2, '0')).join(''); return pdHex(c); }
// Read an edited block back: a paragraph per line (div, p, li or a line break), runs of text with their own style.
function pdDocFromDom(root, base = 72){
  const paras = []; let cur = null;
  const newPara = (align, list) => { cur = {runs: []}; if (align && ['left', 'center', 'right', 'justify'].includes(align)) cur.align = align; if (list) cur.list = list; paras.push(cur); return cur; };
  const styleOf = (el, st) => {
    const s = {...st}, t = el.tagName, cs = el.style || {};
    if (t === 'B' || t === 'STRONG') s.b = true; if (t === 'I' || t === 'EM') s.i = true; if (t === 'U') s.u = true;
    if (cs.fontWeight === 'bold' || +cs.fontWeight >= 600) s.b = true; else if (cs.fontWeight === 'normal' || (+cs.fontWeight && +cs.fontWeight < 600)) s.b = false;
    if (cs.fontStyle === 'italic') s.i = true; else if (cs.fontStyle === 'normal') s.i = false;
    if (/underline/.test(cs.textDecoration || cs.textDecorationLine || '')) s.u = true;
    if (cs.color) { const h = pdRgbHex(cs.color); if (h) s.color = h; }
    if (t === 'FONT' && el.getAttribute('color')) { const h = pdHex(el.getAttribute('color')); if (h) s.color = h; }
    if (t === 'FONT' && el.getAttribute('face')) s.font = el.getAttribute('face');
    if (cs.fontFamily) s.font = cs.fontFamily;
    if (cs.fontSize) { const v = parseFloat(cs.fontSize); if (/em$/.test(cs.fontSize)) s.size = Math.round(v * (s.size || base)); else if (/px$/.test(cs.fontSize)) s.size = Math.round(v); }
    if (cs.textTransform === 'uppercase') s.case = 'upper'; else if (cs.textTransform === 'lowercase') s.case = 'lower'; else if (cs.textTransform === 'none') s.case = '';
    return s;
  };
  const addText = (txt, st) => { if (!txt) return; if (!cur) newPara(); const r = {t: txt.replace(/\n/g, ' ')};
    for (const k of ['b', 'i', 'u', 'color', 'font', 'case']) if (st[k]) r[k] = st[k]; if (st.size && st.size !== base) r.size = st.size; cur.runs.push(r); };
  const inline = (node, st) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) addText(n.nodeValue, st);
      else if (n.nodeType === 1) {
        if (n.tagName === 'BR') { newPara(cur && cur.align, cur && cur.list); continue; }
        if (/^(DIV|P|LI)$/.test(n.tagName)) { block(n, st, n.tagName === 'LI' ? (cur && cur.list) || 'bullet' : ''); continue; }
        if (n.tagName === 'UL' || n.tagName === 'OL') { list(n, st); continue; }
        if (n.classList && n.classList.contains('pdref')) continue;   // a scripture reference is drawn, not typed
        inline(n, styleOf(n, st)); }
    }
  };
  const block = (el, st, lst) => { const p = newPara(el.style && el.style.textAlign, lst); inline(el, styleOf(el, st));
    // a trailing line break in a block is the browser's way of keeping an empty line open, not a new paragraph
    if (paras[paras.length - 1] !== p && !paras[paras.length - 1].runs.length && paras.length > 1) paras.pop(); cur = null; };
  const list = (el, st) => { const kind = el.tagName === 'OL' ? 'number' : 'bullet'; for (const li of el.children) if (li.tagName === 'LI') { const p = newPara(li.style && li.style.textAlign, kind); inline(li, styleOf(li, st)); void p; cur = null; } };
  const top = root.querySelector(':scope > .pdtxt') || root;
  for (const n of top.childNodes) {
    if (n.nodeType === 3) { if (!cur) newPara(); addText(n.nodeValue, {}); }
    else if (n.nodeType === 1) { if (n.tagName === 'UL' || n.tagName === 'OL') list(n, {}); else if (/^(DIV|P|LI)$/.test(n.tagName)) block(n, {}, n.tagName === 'LI' ? 'bullet' : '');
      else if (n.tagName === 'BR') newPara(); else if (!(n.classList && n.classList.contains('pdref'))) { if (!cur) newPara(); inline(n, styleOf(n, {})); } }
  }
  return pdCleanDoc({paras});
}
function pdRichStart(id){
  if (!PD) return; pdRichStop();
  const e = pdEl(id); if (!e || e.master || !PD_TYPES[e.type].text || e.type === 'countdown' || e.type === 'clock') return;
  if (e.locked) return toast('That element is locked: unlock it first (in its properties or the layers)');
  const st = $('#pdStage'), b = e.box || {};
  const wrap = document.createElement('div'); wrap.className = 'pdRichWrap';
  const box = document.createElement('div'); box.className = 'pdRich pdin'; box.setAttribute('role', 'textbox'); box.setAttribute('aria-multiline', 'true'); box.setAttribute('aria-label', 'Words');
  Object.assign(box.style, {left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', minHeight: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '', fontSize: (b.size || 72) + 'px'});
  const txt = pdTextNodes(e.doc, b); txt.contentEditable = 'true'; txt.spellcheck = true; box.appendChild(txt);
  wrap.appendChild(box);
  // the look of the box (font, colour, alignment…) as on the slide
  const fake = {inner: box}; (function(){ const s = fake.inner.style;
    Object.assign(s, {fontFamily: b.font || '"Segoe UI", Arial, sans-serif', color: pdHex(b.color, '#ffffff'), fontWeight: b.bold ? 700 : 400, fontStyle: b.italic ? 'italic' : 'normal', textAlign: b.align || 'center',
      textTransform: b.case === 'upper' || b.case === 'lower' ? b.case + 'case' : 'none', padding: (+b.padding || 0) + 'px', lineHeight: String(+b.line || 1.2), letterSpacing: +b.letter ? b.letter + 'px' : '',
      justifyContent: {top: 'flex-start', middle: 'center', bottom: 'flex-end'}[b.valign] || 'center', background: pdHex(b.fill) ? pdRgba(b.fill, b.fillOpacity) : 'rgba(0,0,0,.25)'}); })();
  const bar = document.createElement('div'); bar.className = 'pdRichBar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Text');
  bar.innerHTML = `<button data-c="bold" title="Bold (Ctrl+B)"><b>B</b></button><button data-c="italic" title="Italic (Ctrl+I)"><i>I</i></button><button data-c="underline" title="Underline (Ctrl+U)"><u>U</u></button>
    <input type="color" data-c="color" title="Colour of the selected words" value="${pdHex(b.color, '#ffffff')}">
    <select data-c="size" title="Size of the selected words"><option value="">Size</option>${[24, 32, 40, 48, 56, 64, 72, 84, 96, 120, 144, 180, 220].map(n => `<option value="${n}">${n}</option>`).join('')}</select>
    <select data-c="font" title="Font of the selected words"><option value="">Font</option>${pdFontOpts('').filter(f => f[0]).map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}</select>
    <button data-c="justifyLeft" title="Align left">⯇</button><button data-c="justifyCenter" title="Centre">≡</button><button data-c="justifyRight" title="Align right">⯈</button>
    <button data-c="insertUnorderedList" title="Bullets">•</button><button data-c="insertOrderedList" title="Numbers">1.</button>
    <button data-c="upper" title="CAPITALS for the selected words">Aa</button><button data-c="removeFormat" title="Plain: remove the selected words' own style">⌫</button><button data-c="done" class="acc" title="Done (Esc)">Done</button>`;
  wrap.appendChild(bar); st.appendChild(wrap);
  PD.rich = {id, wrap, box, txt, bar, t: null, start: JSON.stringify(e.doc)};
  const node = PD.view.node(id); if (node) node.style.visibility = 'hidden';
  document.execCommand('styleWithCSS', false, true);
  const save = final => { if (!PD || !PD.rich) return; clearTimeout(PD.rich.t); PD.rich.t = null; const doc = pdDocFromDom(txt, b.size || 72), j = JSON.stringify(doc);
    if (j === PD.rich.last) return; PD.rich.last = j;
    pdSetEl([id], x => { x.doc = doc; }, final ? 'type-end' : 'type');
    const n = PD.view.node(id); if (n && PD.rich) n.style.visibility = 'hidden'; };
  PD.rich.save = save; PD.rich.last = PD.rich.start;
  txt.addEventListener('input', () => { clearTimeout(PD.rich.t); PD.rich.t = setTimeout(() => save(false), 900); });
  txt.addEventListener('paste', ev => { ev.preventDefault(); const t = (ev.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t.slice(0, PD_LIMITS.text)); });
  txt.addEventListener('drop', ev => ev.preventDefault());
  txt.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); pdRichStop(); } });
  bar.addEventListener('mousedown', ev => { if (ev.target.tagName !== 'SELECT' && ev.target.tagName !== 'INPUT') ev.preventDefault(); });   // the selection in the words stays
  let sel = null; const keepSel = () => { const s = window.getSelection(); if (s.rangeCount && txt.contains(s.anchorNode)) sel = s.getRangeAt(0).cloneRange(); };
  txt.addEventListener('keyup', keepSel); txt.addEventListener('mouseup', keepSel);
  const back = () => { txt.focus(); if (sel) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(sel); } };
  const wrapSel = style => { back(); const s = window.getSelection(); if (!s.rangeCount || s.isCollapsed) return toast('Select some words first');
    const r = s.getRangeAt(0), span = document.createElement('span'); Object.assign(span.style, style); span.appendChild(r.extractContents()); r.insertNode(span);
    s.removeAllRanges(); const nr = document.createRange(); nr.selectNodeContents(span); s.addRange(nr); keepSel(); save(false); };
  bar.querySelectorAll('[data-c]').forEach(c => {
    const k = c.dataset.c;
    if (k === 'color') c.oninput = () => { back(); document.execCommand('foreColor', false, c.value); keepSel(); save(false); };
    else if (k === 'size') c.onchange = () => { if (c.value) wrapSel({fontSize: (+c.value / (b.size || 72)) + 'em'}); c.value = ''; };
    else if (k === 'font') c.onchange = () => { if (c.value) wrapSel({fontFamily: c.value}); c.value = ''; };
    else if (k === 'upper') c.onclick = () => wrapSel({textTransform: 'uppercase'});
    else if (k === 'done') c.onclick = () => pdRichStop();
    else c.onclick = () => { back(); document.execCommand(k, false, null); keepSel(); save(false); };
  });
  pdRichPlace(); pdDrawOverlay();
  txt.focus(); const r = document.createRange(); r.selectNodeContents(txt); r.collapse(false); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
}
// the editor follows the canvas's zoom and scroll
function pdRichPlace(){ if (!PD || !PD.rich || !PD.zoom) return; const z = PD.zoom, R = PD.rich;
  R.box.parentNode.style.transform = ''; R.wrap.style.setProperty('--s', z.scale);
  Object.assign(R.box.style, {transformOrigin: '0 0'});
  const e = pdEl(R.id); if (!e) return;
  R.box.style.left = (z.ox + e.x * z.scale) + 'px'; R.box.style.top = (z.oy + e.y * z.scale) + 'px';
  R.box.style.transform = `scale(${z.scale})${e.rot ? ` rotate(${e.rot}deg)` : ''}`;
  R.bar.style.left = Math.max(4, z.ox + e.x * z.scale) + 'px'; R.bar.style.top = Math.max(4, z.oy + e.y * z.scale - 42) + 'px'; }
// Close the editor, keeping the words. Returns whether one was open.
function pdRichStop(){
  if (!PD || !PD.rich) return false; const R = PD.rich;
  R.save(true); PD.rich = null; R.wrap.remove();
  const n = PD.view && PD.view.node(R.id); if (n) n.style.visibility = '';
  pdRenderCanvas(); pdPanels(); return true;
}
