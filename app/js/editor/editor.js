"use strict";
/* ------------------------------------------------------------------ */
/* Editor: songs, presentations and text slides (full screen)          */
/* ------------------------------------------------------------------ */
function editSong(id){ openEditor('song', id || null); }
function editPres(id){ openEditor('pres', id || null); }
function editText(existing){ openEditor('text', existing || null); }
const ED_FONTS = ['Georgia, "Times New Roman", serif', '"Segoe UI", Arial, sans-serif', '"Trebuchet MS", sans-serif', 'Verdana, sans-serif',
  '"Palatino Linotype", Palatino, serif', 'Impact, "Arial Black", sans-serif', '"Courier New", monospace'];
const ED_LABELS = ['Intro', 'Verse 1', 'Verse 2', 'Verse 3', 'Verse 4', 'Pre-Chorus', 'Chorus', 'Bridge', 'Tag', 'Ending'];
const isLabelLine = l => /^\[(.+)\]$/.test(l.trim()) || SECTION_RE.test(l.trim());
function parseArrangements(text, old){
  return String(text || '').split('\n').map(l => l.match(/^(.+?):\s*(.+)$/)).filter(Boolean).map(([, name, order]) => ({
    id: (old || []).find(a => a.name === name.trim())?.id || uid(), name: name.trim(), order: order.split(',').map(x => x.trim()).filter(Boolean)}));
}

function openEditor(kind, ref, opts = {}){ if (volNo('setup')) return;
  const src = kind === 'song' ? (ref ? song(ref) : null) : kind === 'pres' ? (ref ? pres(ref) : null) : ref;
  if (ref && !src) return;
  const blank = kind === 'song' ? {title:'', author:'', copyright:'', ccli:'', themeId:'', lines:'', arrangements:[], text:'[Verse 1]\n\n\n[Chorus]\n'}
    : kind === 'pres' ? {title:'New presentation', themeId:'', text:'Title slide\n\nSecond slide'} : {title:'Announcement', themeId:'', text:''};
  const E = {kind, src, d: structuredClone(src || blank), sel: 0, left: opts.tab || 'words', right: opts.right || 'slide',
    zoom: +db.settings.edZoom || 85, undo: [], redo: [], spell: db.settings.spell !== false, dirty: false};
  if (kind === 'song') E.d.arrText = (E.d.arrangements || []).map(a => `${a.name}: ${a.order.join(', ')}`).join('\n');
  const noun = {song:'song', pres:'presentation', text:'item'}[kind];
  const el = $('#editor'); el.className = 'open';
  el.innerHTML = `
  <div class="edbar">
    <input id="edTitle" class="edtitle" placeholder="${kind === 'song' ? 'Song title' : 'Title'}">
    <span class="edsep"></span>
    <button id="edUndo" title="Undo (Ctrl+Z)">↶ Undo</button><button id="edRedo" title="Redo (Ctrl+Y)">↷ Redo</button>
    <button id="edSpell" title="Underline spelling mistakes. Right-click a word for suggestions.">✓ Spelling</button>
    <button id="edPrint" title="Print the words (Ctrl+P)">🖨 Print</button>
    <span class="edsep"></span>
    <div class="ddwrap"><button id="edReflow" title="Split or join slides">☰ Reflow ▾</button><div class="dd" id="edRfMenu">
      <div data-rf="break">Break to a new slide here <span class="kbd">Ctrl+Enter</span></div>
      <div data-rf="merge">Merge with the previous slide <span class="kbd">Ctrl+M</span></div><hr>
      <div data-rf="1">1 line per slide</div><div data-rf="2">2 lines per slide</div><div data-rf="4">4 lines per slide</div>
      <div data-rf="0">1 stanza per slide</div>${kind === 'song' ? '<div data-rf="">Default from Settings</div>' : ''}</div></div>
    <div class="grow"></div><span class="muted">${{song:'Song', pres:'Presentation', text:'Text slides'}[kind]}${src ? '' : ' · new'}</span>
  </div>
  <div class="edbody">
    <div class="edleft"><div class="edtabs"><button data-lt="words">Words</button><button data-lt="slides">Slides</button></div><div id="edLeft"></div></div>
    <div class="edcenter"><div class="edstagebox" id="edBox"><div id="edStage"></div></div>
      <div class="ednav"><button class="sm" id="edPrev" title="Previous slide">◀</button><span id="edPos"></span><button class="sm" id="edNext" title="Next slide">▶</button></div></div>
    <div class="edright"><div class="edtabs"><button data-rt="slide">Slide</button><button data-rt="text">Text</button><button data-rt="anim">Transition</button><button data-rt="pres">Layout</button><button data-rt="info">Info</button></div><div id="edRight"></div></div>
  </div>
  <div class="edfoot"><span class="muted">Zoom</span><input type="range" id="edZoom" min="30" max="100" value="${E.zoom}"><span id="edZoomV" class="muted"></span>
    ${kind !== 'text' && src ? `<label class="chk" title="Schedule items using this ${noun} drop their own theme and lines-per-slide and follow these settings"><input type="checkbox" id="edApplySch"> Apply changes to items in schedules</label>` : ''}
    <div class="grow"></div><span class="muted" id="edStatus"></span>
    <button id="edApply" title="Save without closing (Ctrl+S)">Apply</button><button class="acc" id="edOk">OK</button><button id="edCancel">Cancel</button></div>`;
  const stage = createStage($('#edStage'), opMediaURL);
  const box = $('#edBox');
  const edAspect = () => E.d.aspect || db.settings.screens.output.aspect;
  const setBoxAspect = () => box.style.setProperty('--ar', ASPECTS[edAspect()] || 16/9);
  setBoxAspect();

  // --- model helpers ---
  const slides = () => docSlides(kind, E.d);
  const effTheme = () => ({...theme(E.d.themeId), ...(E.d.fmt || {})});
  const effBg = () => { if (E.d.bg && E.d.bg.kind) return E.d.bg; const b = theme(E.d.themeId).bg; return b && b.kind ? b : {kind:'none'}; };
  const snap = () => JSON.stringify(E.d);
  const status = t => { $('#edStatus').textContent = t; };
  function updUndo(){ $('#edUndo').disabled = E.undo.length < 2; $('#edRedo').disabled = !E.redo.length; }
  function pushUndo(){ const s = snap(); if (s !== E.undo[E.undo.length - 1]) { E.undo.push(s); if (E.undo.length > 300) E.undo.shift(); E.redo = []; } updUndo(); }
  function touched(now){ E.dirty = true; status('Not saved yet'); clearTimeout(E.ut); if (now) pushUndo(); else E.ut = setTimeout(pushUndo, 450); }
  function restore(s){ const ta = $('#edWords'), pos = ta ? ta.selectionStart : 0; E.d = JSON.parse(s); E.dirty = true; status('Not saved yet'); drawAll();
    const t2 = $('#edWords'); if (t2) { const p = Math.min(pos, t2.value.length); t2.focus(); t2.setSelectionRange(p, p); syncCursor(); } }
  function undo(){ clearTimeout(E.ut); pushUndo(); if (E.undo.length < 2) return; E.redo.push(E.undo.pop()); restore(E.undo[E.undo.length - 1]); updUndo(); }
  function redo(){ if (!E.redo.length) return; const s = E.redo.pop(); E.undo.push(s); restore(s); updUndo(); }

  // --- preview ---
  function refreshPreview(dur = 0, idx, mode){
    if (!box.isConnected) return;                       // editor already closed (e.g. a pending transition preview)
    const sl = slides(); E.sel = Math.max(0, Math.min(E.sel, sl.length - 1));
    const s = sl[idx ?? E.sel];
    const th = E.d.hideText ? {...effTheme(), hideText: true} : effTheme();
    stage.render({slide: s || null, theme: th, bg: effBg(), transition: dur, trMode: mode && mode !== 'fade' && mode !== 'cut' ? mode : '', timer: {showOnOutput: false}, logo: {}, bug: {}, aspect: edAspect()});
    $('#edPos').textContent = sl.length ? `Slide ${E.sel + 1} of ${sl.length}${s && s.label ? ' · ' + s.label : ''}` : 'No slides yet: type some words on the left';
  }
  function cursorSlide(){ const ta = $('#edWords'); if (!ta) return E.sel;
    return Math.max(0, parseSong(ta.value.slice(0, ta.selectionStart) + '​', linesFor(kind, E.d)).length - 1); }
  function syncCursor(){ const n = cursorSlide(); if (n !== E.sel) { E.sel = n; refreshPreview(); } }

  // --- left: Words / Slides ---
  function drawChips(){
    const c = $('#edChips'); if (!c) return; const lines = E.d.text.split('\n'); let pos = 0; const out = [];
    lines.forEach(l => { if (isLabelLine(l)) out.push([l.trim().replace(/^\[|\]$/g, '').replace(/:$/, ''), pos + l.length]); pos += l.length + 1; });
    c.innerHTML = out.map(([n, p]) => `<span style="background:${groupColor(n)}" data-p="${p}" title="Jump to ${esc(n)}">${esc(n)}</span>`).join('') || '<span class="muted" style="color:var(--dim)">Sections appear here once you add [Verse 1], [Chorus]…</span>';
    c.querySelectorAll('[data-p]').forEach(sp => sp.onclick = () => { const ta = $('#edWords'), p = Math.min(+sp.dataset.p + 1, ta.value.length);
      ta.focus(); ta.setSelectionRange(p, p); ta.scrollTop = Math.max(0, (ta.value.slice(0, p).split('\n').length - 2) * 21); syncCursor(); });
  }
  function drawLeft(){
    el.querySelectorAll('[data-lt]').forEach(b => b.classList.toggle('sel', b.dataset.lt === E.left));
    const L = $('#edLeft');
    if (E.left === 'words') {
      L.innerHTML = `<div class="edchips" id="edChips"></div><textarea id="edWords" spellcheck="${E.spell}" placeholder="${kind === 'song' ? '[Verse 1]\nType the words…\n\n[Chorus]\n…' : 'Type the words. A blank line starts a new slide.'}"></textarea>
        <div class="muted edhint">Blank line = new slide · <b>[Chorus]</b> names a section · <b>---</b> on its own line forces a break</div>`;
      const ta = $('#edWords'); ta.value = E.d.text;
      ta.oninput = () => { E.d.text = ta.value; touched(); drawChips(); E.sel = cursorSlide(); refreshPreview(); };
      ta.onclick = ta.onkeyup = syncCursor;
      drawChips();
    } else drawSlideList();
  }
  function drawSlideList(){
    const L = $('#edLeft'), lps = linesFor(kind, E.d);
    const blocks = parseSong(E.d.text, 0).map(b => ({label: b.label, text: b.text}));
    let acc = 0; const starts = blocks.map(b => { const s = acc; acc += Math.max(1, parseSong(b.text, lps).length); return s; });
    const th = {...effTheme(), bg: effBg()};
    const cur = starts.reduce((k, s, i) => (E.sel >= s ? i : k), 0);
    L.innerHTML = `<div class="edslides">${blocks.map((b, i) => `<div class="edsl ${i === cur ? 'sel' : ''}" data-i="${i}">
        <div class="th" style="${miniCss(th)}">${esc(b.text)}</div>
        <div class="edslbar" style="background:${groupColor(b.label)}"><span class="muted" style="color:#fffc;min-width:16px">${i + 1}</span>
          <input value="${esc(b.label)}" placeholder="Label" list="edLabels" data-lab="${i}" title="Section label">
          <button class="sm" data-a="up" data-i="${i}" title="Move up">↑</button><button class="sm" data-a="dn" data-i="${i}" title="Move down">↓</button>
          <button class="sm" data-a="dup" data-i="${i}" title="Duplicate">⧉</button><button class="sm" data-a="del" data-i="${i}" title="Delete">✕</button></div></div>`).join('')
      || '<div class="empty">No slides yet.</div>'}</div>
      <div style="padding:0 8px 10px"><button id="edAddSl">＋ Add slide</button> <span class="muted">Double-click a slide to edit its words.</span></div>
      <datalist id="edLabels">${ED_LABELS.map(x => `<option value="${x}">`).join('')}</datalist>`;
    const rebuild = () => { E.d.text = blocks.filter(r => r.text.trim()).map(r => (r.label ? `[${r.label}]\n` : '') + r.text.trim()).join('\n\n'); touched(true); drawSlideList(); refreshPreview(); };
    L.querySelectorAll('.edsl').forEach(c => {
      c.querySelector('.th').onclick = () => { E.sel = starts[+c.dataset.i]; refreshPreview(); L.querySelectorAll('.edsl').forEach(x => x.classList.toggle('sel', x === c)); };
      c.querySelector('.th').ondblclick = () => { const i = +c.dataset.i; E.left = 'words'; drawLeft();
        const ta = $('#edWords'), first = blocks[i].text.split('\n')[0]; let p = -1, from = 0;
        for (let k = 0; k <= i; k++) { const f = blocks[k].text.split('\n')[0]; p = ta.value.indexOf(f, from); if (p < 0) break; from = p + f.length; }
        if (p >= 0) { ta.focus(); ta.setSelectionRange(p, p + first.length); ta.scrollTop = Math.max(0, (ta.value.slice(0, p).split('\n').length - 3) * 21); } syncCursor(); };
    });
    L.querySelectorAll('[data-lab]').forEach(inp => inp.onchange = () => { blocks[+inp.dataset.lab].label = inp.value.trim(); rebuild(); });
    L.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const i = +b.dataset.i, a = b.dataset.a;
      if (a === 'up' && i > 0) [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]];
      if (a === 'dn' && i < blocks.length - 1) [blocks[i + 1], blocks[i]] = [blocks[i], blocks[i + 1]];
      if (a === 'dup') blocks.splice(i + 1, 0, {...blocks[i]});
      if (a === 'del') blocks.splice(i, 1);
      rebuild(); });
    $('#edAddSl').onclick = () => { blocks.push({label: '', text: 'New slide'}); rebuild(); E.sel = slides().length - 1; refreshPreview(); drawSlideList(); };
  }

  // --- right: Slide / Text / Transition / Presentation / Info ---
  const bgType = bg => !bg || !bg.kind ? 'theme' : bg.kind === 'none' ? 'none' : bg.kind === 'color' ? (bg.grad || /gradient/i.test(bg.color) ? 'gradient' : 'color') : 'media';
  const gradCss = g => `linear-gradient(${g.angle}deg, ${g.a}, ${g.b})`;
  function themeChooser(){
    const sample = slides()[E.sel] || {text: 'Amazing grace!\nHow sweet the sound'};
    const m = modal('Choose a theme', `<p class="muted" style="margin-top:0">Click a theme to use it for this ${noun}. Your own text and background changes stay on top of it (use <b>Revert to the theme</b> to drop them).</p>
      <div class="cards thgrid">${db.themes.map(t => `<div class="card2 ${t.id === (E.d.themeId || db.settings.defaultThemeId) ? 'sel' : ''}" data-pick="${t.id}"><div class="th"><div></div></div>
        <div class="nm">${esc(t.name)}${t.id === db.settings.defaultThemeId ? ' <span class="muted">· default</span>' : ''}</div></div>`).join('')}</div>`);
    m.querySelectorAll('[data-pick]').forEach(c => { const t = theme(c.dataset.pick);
      createStage(c.querySelector('.th>div'), opMediaURL).render({slide: {text: sample.text}, theme: t, bg: t.bg && t.bg.kind !== 'none' ? t.bg : {kind: 'none'}, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}});
      c.onclick = () => { E.d.themeId = c.dataset.pick === db.settings.defaultThemeId && !E.d.themeId ? '' : c.dataset.pick; touched(true); m.classList.remove('open'); drawRight(); refreshPreview(); if (E.left === 'slides') drawSlideList(); }; });
  }
  function drawRight(){
    el.querySelectorAll('[data-rt]').forEach(b => b.classList.toggle('sel', b.dataset.rt === E.right));
    const R = $('#edRight'), d = E.d, t = effTheme();
    const after = () => { refreshPreview(); if (E.left === 'slides') drawSlideList(); };
    if (E.right === 'slide') {
      const bt = bgType(d.bg), g = (d.bg && d.bg.grad) || {a: '#1d3a8a', b: '#0b1a4a', angle: 135};
      R.innerHTML = `
        <div class="edsec">Theme</div>
        <div class="edthm"><div class="th" id="edThPrev"></div><div><b>${esc(theme(d.themeId).name)}</b><div class="muted">${d.themeId ? 'chosen for this ' + noun : 'the default theme'}</div>
          <button id="edThChange" style="margin-top:6px">Change theme…</button></div></div>
        <div class="edsec">Show on the slides</div>
        <label class="chk"><input type="checkbox" id="edShowWords" ${d.hideText ? '' : 'checked'}> ${kind === 'song' ? 'Lyrics' : 'Words'}</label>
        ${kind === 'song' ? `<label>Song credit (title, author, copyright, CCLI #)</label>
          <select id="edCredit"><option value="">As in Settings (${db.settings.showCcli ? 'first slide' : 'off'})</option><option value="first">On the first slide</option><option value="all">On every slide</option><option value="none">Off</option></select>
          <label>Blank slide after the last slide</label>
          <select id="edBlank"><option value="">As in Settings (${db.settings.blankEnd ? 'yes' : 'no'})</option><option value="yes">Yes</option><option value="no">No</option></select>` : ''}
        <div class="edsec">Background</div>
        <select id="edBgType"><option value="theme">From the theme</option><option value="none">None (keep what's on screen)</option><option value="color">Colour fill</option><option value="gradient">Gradient fill</option><option value="media">Media fill (image or video)</option></select>
        <div id="edBgOpts"></div>
        <button id="edRevert" style="width:100%;margin-top:18px" title="Drop this ${noun}'s own text and background settings">Revert to the theme</button>`;
      createStage($('#edThPrev'), opMediaURL).render({slide: {text: 'Aa'}, theme: {...theme(d.themeId), size: 300}, bg: theme(d.themeId).bg || {kind: 'none'}, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}});
      $('#edThChange').onclick = themeChooser; $('#edThPrev').onclick = themeChooser;
      $('#edShowWords').onchange = e => { if (e.target.checked) delete d.hideText; else d.hideText = true; touched(true); after(); };
      if ($('#edBlank')) { $('#edBlank').value = d.blankEnd || ''; $('#edBlank').onchange = e => { if (e.target.value) d.blankEnd = e.target.value; else delete d.blankEnd; touched(true); }; }
      if ($('#edCredit')) { $('#edCredit').value = d.credit || ''; $('#edCredit').onchange = e => { if (e.target.value) d.credit = e.target.value; else delete d.credit; touched(true); refreshPreview(); }; }
      $('#edBgType').value = bt;
      const O = $('#edBgOpts');
      if (bt === 'color') {
        O.innerHTML = `<label>Colour</label><input type="color" id="edBgC" value="${/^#[0-9a-f]{6}$/i.test(d.bg.color) ? d.bg.color : '#1e3a5f'}">`;
        $('#edBgC').oninput = e => { d.bg = {kind: 'color', color: e.target.value}; touched(); after(); };
      } else if (bt === 'gradient') {
        O.innerHTML = `<div class="row" style="margin-top:8px"><input type="color" id="edGa" value="${g.a}" title="From"><span class="muted">→</span><input type="color" id="edGb" value="${g.b}" title="To">
          <span class="muted grow" style="text-align:right">Angle <span id="edGangV">${g.angle}°</span></span></div><input type="range" id="edGang" min="0" max="360" step="15" value="${g.angle}" style="width:100%">
          <label>Presets</label><div class="gchips">${GRADIENTS.map(([n, c]) => `<span title="${esc(n)}" data-gp="${esc(c)}" style="background:${esc(c)}"></span>`).join('')}</div>`;
        const setG = () => { const gg = {a: $('#edGa').value, b: $('#edGb').value, angle: +$('#edGang').value}; $('#edGangV').textContent = gg.angle + '°'; d.bg = {kind: 'color', color: gradCss(gg), grad: gg}; touched(); after(); };
        $('#edGa').oninput = setG; $('#edGb').oninput = setG; $('#edGang').oninput = setG;
        O.querySelectorAll('[data-gp]').forEach(c => c.onclick = () => { d.bg = {kind: 'color', color: c.dataset.gp}; touched(true); after(); });
        if (!d.bg || !d.bg.color) setG();
      } else if (bt === 'media') {
        O.innerHTML = db.media.length ? `<div class="medpick">${db.media.map(m => `<div data-mid="${m.id}" class="${d.bg && d.bg.mediaId === m.id ? 'sel' : ''}" title="${esc(m.name)}"><div class="vis"></div><span>${m.type === 'video' ? '▶ ' : ''}${esc(m.name)}</span></div>`).join('')}</div>`
          : '<p class="muted">No images or videos yet. Add some in the <b>Media</b> tab of the library, then pick one here.</p>';
        O.querySelectorAll('[data-mid]').forEach(async c => { const mm = mediaItem(c.dataset.mid), u = await opMediaURL(mm.id);
          if (u) c.querySelector('.vis').innerHTML = mm.type === 'video' ? `<video src="${u}#t=1" muted preload="metadata"></video>` : `<img src="${u}">`;
          c.onclick = () => { d.bg = {kind: mm.type, mediaId: mm.id}; touched(true); drawRight(); after(); }; });
      }
      $('#edBgType').onchange = e => { const v = e.target.value;
        if (v === 'theme') delete d.bg; else if (v === 'none') d.bg = {kind: 'none'};
        else if (v === 'color') d.bg = {kind: 'color', color: '#1e3a5f'};
        else if (v === 'gradient') d.bg = {kind: 'color', color: gradCss(g), grad: g};
        else d.bg = db.media[0] ? {kind: db.media[0].type, mediaId: db.media[0].id} : {kind: 'none'};
        touched(true); drawRight(); after(); };
      $('#edRevert').onclick = () => { delete d.fmt; delete d.bg; delete d.hideText; touched(true); drawRight(); after(); };
    } else if (E.right === 'text') {
      const own = Object.keys(d.fmt || {}).length > 0, auto = t.size === 'auto';
      const segBtns = (k, vals) => `<div class="seg full">${vals.map(([v, n]) => `<button data-seg="${k}" data-v="${v}" class="${t[k] === v ? 'pick' : ''}">${n}</button>`).join('')}</div>`;
      R.innerHTML = `
        <div class="edsec">Text <span class="muted" id="edFmtNote">${own ? `changed for this ${noun}` : 'from the theme'}</span></div>
        <label>Font</label><button class="fontbtn" id="edFont"></button>
        <label>Size</label><div class="row"><div class="seg"><button id="edSzAuto" class="${auto ? 'pick' : ''}" title="Make the words as big as the slide allows">Auto</button><button id="edSzFix" class="${auto ? '' : 'pick'}">Fixed</button></div>
          <input type="number" id="edSize" min="20" max="300" value="${auto ? '' : t.size}" placeholder="fills slide" style="width:80px" ${auto ? 'disabled' : ''}><span class="muted">${auto ? 'fills the slide' : 'px, largest'}</span></div>
        <div class="grid2"><div><label>Colour</label><input type="color" data-f="color" value="${esc(t.color)}"></div>
          <div><label>Line spacing</label><select data-f="lh">${[['', 'Normal'], ['1', 'Tight'], ['1.4', 'Relaxed'], ['1.7', 'Wide']].map(([v, n]) => `<option value="${v}" ${String(t.lh || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
        <label>Horizontal</label>${segBtns('align', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']])}
        <label>Vertical</label>${segBtns('valign', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']])}
        <label>Style</label><div class="row">${[['bold', 'Bold'], ['upper', 'CAPS'], ['shadow', 'Shadow'], ['outline', 'Outline'], ['box', 'Text box']].map(([k, n]) => `<label class="chk"><input type="checkbox" data-f="${k}" ${t[k] ? 'checked' : ''}>${n}</label>`).join('')}</div>
        ${t.shadow ? `<div class="fxbox"><div class="fxh">Shadow</div>
          <div class="grid2"><div><label>Colour</label><input type="color" data-f="shColor" value="${esc(t.shColor || '#000000')}"></div>
            <div><label>Strength <span id="edV_shOp">${t.shOp ?? 85}%</span></label><input type="range" data-f="shOp" min="10" max="100" step="5" value="${t.shOp ?? 85}"></div></div>
          <div class="grid2"><div><label>Softness <span id="edV_shBlur">${t.shBlur ?? 18}px</span></label><input type="range" data-f="shBlur" min="0" max="60" value="${t.shBlur ?? 18}"></div>
            <div><label>Distance <span id="edV_shDist">${t.shDist ?? 4}px</span></label><input type="range" data-f="shDist" min="0" max="40" value="${t.shDist ?? 4}"></div></div></div>` : ''}
        ${t.outline ? `<div class="fxbox"><div class="fxh">Outline</div>
          <div class="grid2"><div><label>Colour</label><input type="color" data-f="olColor" value="${esc(t.olColor || '#000000')}"></div>
            <div><label>Thickness <span id="edV_olW">${t.olW ?? 5}px</span></label><input type="range" data-f="olW" min="1" max="30" value="${t.olW ?? 5}"></div></div></div>` : ''}
        <label>Margin <span id="edPadV">${t.pad}px</span></label><input type="range" data-f="pad" min="20" max="320" step="10" value="${t.pad}" style="width:100%">
        <button id="edRevertT" style="width:100%;margin-top:18px">Revert text to the theme</button>`;
      const setF = (k, v) => { (d.fmt ||= {})[k] = v; $('#edFmtNote').textContent = `changed for this ${noun}`; touched(); refreshPreview(); };
      fontPicker($('#edFont'), t.font, css => { setF('font', css); touched(true); });
      $('#edSzAuto').onclick = () => { setF('size', 'auto'); touched(true); drawRight(); };
      $('#edSzFix').onclick = () => { setF('size', +theme(d.themeId).size > 0 ? +theme(d.themeId).size : 96); touched(true); drawRight(); };
      $('#edSize').oninput = e => { if (+e.target.value >= 10) setF('size', +e.target.value); };
      R.querySelectorAll('[data-f]').forEach(inp => inp.oninput = inp.onchange = () => { const k = inp.dataset.f;
        setF(k, inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value);
        if (k === 'pad') $('#edPadV').textContent = inp.value + 'px';
        const vl = $('#edV_' + k); if (vl) vl.textContent = inp.value + (k === 'shOp' ? '%' : 'px');
        if (k === 'shadow' || k === 'outline') drawRight(); });
      R.querySelectorAll('[data-seg]').forEach(b => b.onclick = () => { setF(b.dataset.seg, b.dataset.v); touched(true); drawRight(); });
      $('#edRevertT').onclick = () => { delete d.fmt; touched(true); drawRight(); after(); };
    } else if (E.right === 'anim') {
      const tr = d.transition || {}, tm = d.timing || {};
      R.innerHTML = `
        <div class="edsec">Transition</div>
        <div class="trgrid">${TRANSITIONS.map(([v, n]) => `<button data-tr="${v}" class="${(tr.mode || '') === v ? 'pick' : ''}">${n}</button>`).join('')}</div>
        <div id="edTrMsRow"><label>Duration <span id="edTrMsV">${((tr.ms || db.settings.fadeMs || 400) / 1000).toFixed(2)} s</span></label>
          <input type="range" id="edTrMs" min="100" max="3000" step="50" value="${tr.ms || db.settings.fadeMs || 400}" style="width:100%"></div>
        <button id="edTrPrev" style="margin-top:8px">Preview ▶</button>
        <div class="edsec">Slide timing</div>
        <label>Advance</label><select id="edAdv"><option value="manual">On click (manual)</option><option value="auto">Automatically</option></select>
        <div id="edAutoRow"><label>Seconds on each slide</label><input type="number" id="edAutoS" min="1" max="3600" step="1" value="${+tm.auto || 8}"></div>
        <p class="muted">Automatic slides keep running while this ${noun} is live: handy for welcome loops and announcements. Clearing the text or going to black pauses them; clicking another slide stops them. Turn on <b>Loop</b> in the Presentation tab to keep going round.</p>`;
      const showRows = () => { $('#edTrMsRow').style.display = (d.transition && d.transition.mode === 'cut') ? 'none' : ''; $('#edAutoRow').style.display = $('#edAdv').value === 'auto' ? '' : 'none'; };
      $('#edAdv').value = +tm.auto > 0 ? 'auto' : 'manual'; showRows();
      R.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { const mode = b.dataset.tr;
        if (mode) d.transition = {mode, ms: +$('#edTrMs').value}; else delete d.transition;
        R.querySelectorAll('[data-tr]').forEach(x => x.classList.toggle('pick', x === b)); touched(true); showRows(); if (mode && mode !== 'cut') $('#edTrPrev').click(); });
      $('#edTrMs').oninput = () => { $('#edTrMsV').textContent = (+$('#edTrMs').value / 1000).toFixed(2) + ' s'; if (d.transition) d.transition.ms = +$('#edTrMs').value; touched(); };
      const setTm = () => { d.timing = {...(d.timing || {}), auto: $('#edAdv').value === 'auto' ? Math.max(1, +$('#edAutoS').value || 8) : 0}; if (!d.timing.auto && !d.timing.per && !d.timing.loop) delete d.timing; touched(true); showRows(); };
      $('#edAdv').onchange = setTm; $('#edAutoS').onchange = setTm;
      $('#edTrPrev').onclick = () => { const n = slides().length; if (!n) return;
        const mode = d.transition ? d.transition.mode : (+db.settings.transition ? 'fade' : 'cut');
        const ms = mode === 'cut' ? 0 : d.transition ? +d.transition.ms || 400 : +db.settings.fadeMs || 400;
        const other = n > 1 ? (E.sel + 1) % n : E.sel;
        refreshPreview(ms, other, mode); setTimeout(() => refreshPreview(ms, undefined, mode), ms + 900); };
    } else if (E.right === 'pres') {
      R.innerHTML = `
        <div class="edsec">Presentation</div>
        <label>Aspect ratio</label><select id="edAsp"><option value="">Auto (match the Output screen: ${esc(db.settings.screens.output.aspect)})</option>${Object.keys(ASPECTS).map(a => `<option value="${a}">${a}</option>`).join('')}</select>
        <p class="muted">A different ratio from the screen adds bars at the sides or top. Leave on Auto unless this ${noun}'s backgrounds were made for another shape.</p>
        <label>Lines per slide (reflow)</label>${kind === 'song' ? `<select id="edLines">${lineOptions(d.lines)}</select>` : `<select id="edLines">${LINE_OPTS.slice(1).map(([v, n]) => `<option value="${v}" ${String(d.lines || 0) === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`}
        <label class="chk" style="margin-top:12px"><input type="checkbox" id="edLoop" ${d.loop || (d.timing && d.timing.loop) ? 'checked' : ''}> Loop: when advancing automatically, go back to the first slide after the last</label>
        <div class="edsec">Theme</div>
        <div class="row"><span class="grow">${esc(theme(d.themeId).name)}</span><button id="edThChange2">Change theme…</button></div>
        <button id="edRevertAll" style="width:100%;margin-top:18px">Revert to the global theme</button>`;
      $('#edAsp').value = d.aspect || '';
      $('#edAsp').onchange = e => { if (e.target.value) d.aspect = e.target.value; else delete d.aspect; touched(true); setBoxAspect(); refreshPreview(); };
      $('#edLines').onchange = e => { d.lines = kind === 'song' ? e.target.value : +e.target.value; touched(true); after(); };
      $('#edLoop').onchange = e => { if (e.target.checked) d.loop = true; else delete d.loop; if (d.timing) delete d.timing.loop; touched(true); };
      $('#edThChange2').onclick = themeChooser;
      $('#edRevertAll').onclick = () => { delete d.fmt; delete d.bg; delete d.hideText; d.themeId = ''; touched(true); drawRight(); after(); };
    } else {
      if (kind === 'song') {
        R.innerHTML = `
          <div class="edsec">Song details</div>
          <label>Author(s)</label><input type="text" data-i="author" value="${esc(d.author)}">
          <label>Copyright</label><input type="text" data-i="copyright" value="${esc(d.copyright)}">
          <div class="grid2" style="gap:6px"><div><label>Hymn / song number</label><input type="text" data-i="number" value="${esc(d.number || '')}" placeholder="e.g. 245" maxlength="8"></div>
            <div><label>CCLI song #</label><input type="text" data-i="ccli" value="${esc(d.ccli)}"></div></div>
          <div class="grid3" style="gap:6px"><div><label>Key</label><input type="text" data-i="key" value="${esc(d.key || '')}" placeholder="e.g. G" maxlength="4"></div>
            <div><label>Tempo (BPM)</label><input type="number" data-i="tempo" value="${esc(d.tempo || '')}" min="20" max="300" placeholder="e.g. 72"></div>
            <div><label>Time</label><input type="text" data-i="timeSig" value="${esc(d.timeSig || '')}" placeholder="e.g. 3/4" maxlength="5"></div></div>
          <p class="muted" style="margin:4px 0 0"><b>Chords:</b> type them in square brackets just before the syllable, e.g. <code>Amazing [G]grace how [C]sweet</code>. Only the foldback shows them; the audience sees just the words.</p>
          <div class="edsec">Arrangements</div>
          <p class="muted" style="margin:0 0 4px">One per line, as “Name: section, section, …”. Sections in this song: <b id="edGroups"></b></p>
          <textarea id="edArr" rows="5" placeholder="Sunday: Verse 1, Chorus, Verse 2, Chorus, Bridge, Chorus">${esc(d.arrText || '')}</textarea>
          ${src ? (u => `<div class="edsec">Used</div><p class="muted" style="margin:0">${u.count ? `${u.count} time${u.count === 1 ? '' : 's'}, last ${esc(agoText(u.last))} (${esc(fmtDay(u.last, true))}).` : 'Not used in a service yet.'}</p>
            ${u.count ? `<p class="muted" style="margin:4px 0 0;font-size:12px;max-height:84px;overflow:auto">${u.dates.slice().reverse().map(x => esc(dayOf(x).toLocaleDateString([], {month: 'short', day: 'numeric', year: 'numeric'}))).join(' · ')}</p>` : ''}`)(songUse(src.id)) : ''}
          ${src ? '<button id="edDel" style="width:100%;margin-top:18px;color:var(--live)">Delete this song</button>' : ''}`;
        $('#edGroups').textContent = songGroups({text: d.text}).join(', ') || '(none labelled yet)';
        R.querySelectorAll('[data-i]').forEach(inp => inp.oninput = () => { d[inp.dataset.i] = inp.value; touched(); if (creditMode(d) !== 'none') refreshPreview(); });
        $('#edArr').oninput = e => { d.arrText = e.target.value; touched(); };
      } else if (kind === 'pres') {
        R.innerHTML = `<div class="edsec">Presentation</div><p class="muted">A reusable deck that lives in the Presentations library. Add it to any schedule.</p>
          ${src ? '<button id="edDel" style="width:100%;margin-top:18px;color:var(--live)">Delete this presentation</button>' : ''}`;
      } else {
        R.innerHTML = `<div class="edsec">Text slides</div><p class="muted">These slides belong to this schedule only. For a deck you reuse every week, make a Presentation instead.</p>`;
      }
      if ($('#edDel')) $('#edDel').onclick = () => {
        if (!confirm(`Delete “${src.title}” from the library? It is also removed from every schedule.`)) return;
        if (kind === 'song') { db.songs = db.songs.filter(x => x !== src); db.services.forEach(sv => sv.items = sv.items.filter(i => i.songId !== src.id)); if (ui.preview?.songId === src.id) { ui.preview = null; ui.selItemId = null; } }
        else { db.presentations = db.presentations.filter(x => x !== src); db.services.forEach(sv => sv.items = sv.items.filter(i => i.presId !== src.id)); if (ui.preview?.presId === src.id) { ui.preview = null; ui.selItemId = null; } }
        save(); close(); renderAll(); refreshLive(); };
    }
  }

  // --- reflow ---
  function wordsTA(){ if (E.left !== 'words') { E.left = 'words'; drawLeft(); } return $('#edWords'); }
  function breakHere(){
    const ta = wordsTA(), v = ta.value, pos = ta.selectionStart, ls = v.lastIndexOf('\n', pos - 1) + 1;
    if (ls === 0) return toast('This is already the start of the first slide');
    const prev = v.slice(0, ls - 1).split('\n').pop().trim();
    if (!prev || /^-{3,}$/.test(prev) || isLabelLine(prev)) return toast('A new slide already starts here');
    ta.value = v.slice(0, ls) + '---\n' + v.slice(ls); ta.setSelectionRange(pos + 4, pos + 4);
    E.d.text = ta.value; touched(true); drawChips(); syncCursor(); refreshPreview(); ta.focus();
  }
  function mergeUp(){
    const ta = wordsTA(), lines = ta.value.split('\n'), pos = ta.selectionStart;
    let k = ta.value.slice(0, pos).split('\n').length - 1;
    while (k >= 0 && !(lines[k].trim() === '' || /^-{3,}$/.test(lines[k].trim()))) k--;
    let a = k, b = k;
    if (k >= 0 && lines[k].trim() === '') { while (a > 0 && lines[a - 1].trim() === '') a--; while (b + 1 < lines.length && lines[b + 1].trim() === '') b++; if (b + 1 < lines.length && isLabelLine(lines[b + 1])) b++; }
    if (k < 0 || lines.slice(0, a).every(l => !l.trim() || isLabelLine(l))) return toast(linesFor(kind, E.d) > 0 ? 'Set “1 stanza per slide” to join slides that were split by line count' : 'This is the first slide');
    const removed = lines.slice(a, b + 1).join('\n').length + 1; lines.splice(a, b - a + 1);
    ta.value = lines.join('\n'); const p = Math.max(0, pos - removed); ta.setSelectionRange(p, p);
    E.d.text = ta.value; touched(true); drawChips(); syncCursor(); refreshPreview(); ta.focus();
  }
  $('#edReflow').onclick = e => { e.stopPropagation(); const mnu = $('#edRfMenu');
    const cur = String(E.d.lines ?? ''); mnu.querySelectorAll('[data-rf]').forEach(x => x.classList.toggle('cur', !['break', 'merge'].includes(x.dataset.rf) && x.dataset.rf === (kind === 'song' ? cur : String(+cur || 0))));
    mnu.classList.toggle('open'); };
  el.addEventListener('click', () => $('#edRfMenu')?.classList.remove('open'));
  el.querySelectorAll('[data-rf]').forEach(x => x.onclick = () => { const v = x.dataset.rf; $('#edRfMenu').classList.remove('open');
    if (v === 'break') return breakHere(); if (v === 'merge') return mergeUp();
    E.d.lines = v === '' ? '' : +v; touched(true); if (E.left === 'words') E.sel = cursorSlide(); refreshPreview(); if (E.left === 'slides') drawSlideList(); if (E.right === 'pres') drawRight();
    toast(v === '' ? 'Using the default from Settings' : +v ? `${v} line${v === '1' ? '' : 's'} per slide` : '1 stanza per slide'); });

  // --- print ---
  function printWords(){
    const d = E.d, groups = [];
    for (const b of parseSong(d.text, 0)) { const g = groups[groups.length - 1]; if (g && g.label === b.label) g.text += '\n\n' + b.text; else groups.push({label: b.label, text: b.text}); }
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.title || 'Untitled')}</title><style>
      body{font:13pt Georgia,serif;margin:16mm 18mm;color:#000} h1{font:700 20pt "Segoe UI",Arial,sans-serif;margin:0} .by{color:#444;margin:3pt 0 14pt;font:11pt "Segoe UI",Arial,sans-serif}
      h3{font:700 9.5pt "Segoe UI",Arial,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#555;margin:12pt 0 3pt} p{margin:0;white-space:pre-wrap;line-height:1.38;break-inside:avoid}
      .ft{margin-top:22pt;font:9pt "Segoe UI",Arial,sans-serif;color:#555;border-top:1px solid #aaa;padding-top:6pt;white-space:pre-wrap}</style></head><body>
      <h1>${esc(d.title || 'Untitled')}</h1><div class="by">${esc(d.author || '')}</div>
      ${groups.map(g => `${g.label ? `<h3>${esc(g.label)}</h3>` : ''}<p>${esc(g.text)}</p>`).join('')}
      ${kind === 'song' ? `<div class="ft">${esc(songCredit(d))}</div>` : ''}</body></html>`;
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f); f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 2000); } };
    f.srcdoc = html;
  }

  // --- save / close ---
  function commit(){
    const d = E.d; d.title = $('#edTitle').value.trim();
    if (kind === 'song' && !d.title) { toast('Give the song a title first'); $('#edTitle').focus(); return false; }
    if (!d.title) d.title = kind === 'pres' ? 'Untitled' : 'Text';
    const clean = structuredClone(d);
    if (kind === 'song') { clean.arrangements = parseArrangements(d.arrText, E.src?.arrangements); delete clean.arrText; }
    if (!E.src) {
      if (kind === 'song') { clean.id = uid(); db.songs.push(clean); }
      else if (kind === 'pres') { clean.id = uid(); db.presentations.push(clean); }
      else { clean.id = uid(); clean.type = 'text'; svc().items.push(clean); }
      E.src = clean;
    } else { for (const k of Object.keys(E.src)) if (!(k in clean)) delete E.src[k]; Object.assign(E.src, clean); }
    if ($('#edApplySch')?.checked && E.src.id) { let n = 0;
      for (const sv of db.services) for (const it of sv.items) if ((kind === 'song' ? it.songId : it.presId) === E.src.id && (it.themeId || (it.lines ?? '') !== '')) { delete it.themeId; delete it.lines; n++; }
      if (n) toast(`${n} schedule item${n === 1 ? '' : 's'} now follow${n === 1 ? 's' : ''} these settings`); }
    E.dirty = false; status('Saved ' + new Date().toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}));
    save(); renderAll(); refreshLive();
    return true;
  }
  function close(){ closeFontPop(); document.removeEventListener('keydown', onKey, true); clearTimeout(E.ut); el.className = ''; el.innerHTML = ''; }
  function cancel(){ if (E.dirty && !confirm('Close the editor without saving your changes?')) return; close(); }
  function onKey(e){
    const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (document.querySelector('.fontpop')) { if (k === 'escape') { e.preventDefault(); e.stopPropagation(); closeFontPop(); } return; }
    if ($('#modal').classList.contains('open')) return;
    if (c && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (c && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (c && k === 'p') { e.preventDefault(); printWords(); }
    else if (c && k === 's') { e.preventDefault(); commit(); }
    else if (c && k === 'enter') { e.preventDefault(); breakHere(); }
    else if (c && k === 'm') { e.preventDefault(); mergeUp(); }
    else if (k === 'escape') { e.preventDefault(); if ($('#edRfMenu').classList.contains('open')) $('#edRfMenu').classList.remove('open'); else cancel(); }
    else if ((k === 'pagedown' || k === 'pageup') && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); $(k === 'pagedown' ? '#edNext' : '#edPrev').click(); }
  }
  document.addEventListener('keydown', onKey, true);

  // --- wiring ---
  function drawAll(){ $('#edTitle').value = E.d.title || ''; drawLeft(); drawRight(); refreshPreview(); updUndo(); }
  $('#edTitle').oninput = e => { E.d.title = e.target.value; touched(); if (kind === 'song' && creditMode(E.d) !== 'none') refreshPreview(); };
  $('#edTitle').spellcheck = E.spell;
  el.querySelectorAll('[data-lt]').forEach(b => b.onclick = () => { E.left = b.dataset.lt; drawLeft(); });
  el.querySelectorAll('[data-rt]').forEach(b => b.onclick = () => { E.right = b.dataset.rt; drawRight(); });
  $('#edUndo').onclick = undo; $('#edRedo').onclick = redo; $('#edPrint').onclick = printWords;
  const spellBtn = () => $('#edSpell').classList.toggle('pick', E.spell);
  $('#edSpell').onclick = () => { E.spell = !E.spell; db.settings.spell = E.spell; save(); spellBtn();
    const ta = $('#edWords'); if (ta) { ta.spellcheck = E.spell; const v = ta.value; ta.value = ''; ta.value = v; }
    $('#edTitle').spellcheck = E.spell; toast(E.spell ? 'Spelling check on: right-click an underlined word for suggestions' : 'Spelling check off'); };
  spellBtn();
  $('#edPrev').onclick = () => { E.sel = Math.max(0, E.sel - 1); refreshPreview(); if (E.left === 'slides') drawSlideList(); };
  $('#edNext').onclick = () => { E.sel = Math.min(slides().length - 1, E.sel + 1); refreshPreview(); if (E.left === 'slides') drawSlideList(); };
  const zoomTo = v => { E.zoom = +v; box.style.setProperty('--z', v); $('#edZoomV').textContent = v + '%'; };
  $('#edZoom').oninput = e => zoomTo(e.target.value);
  $('#edZoom').onchange = e => { db.settings.edZoom = +e.target.value; save(); };
  zoomTo(E.zoom);
  $('#edApply').onclick = () => commit();
  $('#edOk').onclick = () => { if (commit()) close(); };
  $('#edCancel').onclick = cancel;
  E.undo.push(snap());
  drawAll();
  if (!src) $('#edTitle').focus(); else if (E.left === 'words') { const ta = $('#edWords'); ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0; }
  status(src ? '' : 'New ' + noun);
  return {E, commit, close};
}

