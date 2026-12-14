"use strict";
/* --- library: Scriptures --- */
const BOOKS = ['Genesis','Exodus','Leviticus','Numbers','Deuteronomy','Joshua','Judges','Ruth','1 Samuel','2 Samuel','1 Kings','2 Kings','1 Chronicles','2 Chronicles',
  'Ezra','Nehemiah','Esther','Job','Psalms','Proverbs','Ecclesiastes','Song of Solomon','Isaiah','Jeremiah','Lamentations','Ezekiel','Daniel','Hosea','Joel','Amos',
  'Obadiah','Jonah','Micah','Nahum','Habakkuk','Zephaniah','Haggai','Zechariah','Malachi','Matthew','Mark','Luke','John','Acts','Romans','1 Corinthians',
  '2 Corinthians','Galatians','Ephesians','Philippians','Colossians','1 Thessalonians','2 Thessalonians','1 Timothy','2 Timothy','Titus','Philemon','Hebrews',
  'James','1 Peter','2 Peter','1 John','2 John','3 John','Jude','Revelation'];
const BOOK_ALIASES = {ps:'Psalms', psa:'Psalms', psalm:'Psalms', pss:'Psalms', song:'Song of Solomon', 'song of songs':'Song of Solomon', sos:'Song of Solomon', canticles:'Song of Solomon',
  rev:'Revelation', revelations:'Revelation', phil:'Philippians', php:'Philippians', phm:'Philemon', philem:'Philemon', jn:'John', jhn:'John', mt:'Matthew', mk:'Mark',
  lk:'Luke', jas:'James', jdg:'Judges', judg:'Judges', ex:'Exodus', dt:'Deuteronomy', deut:'Deuteronomy', ezk:'Ezekiel', eze:'Ezekiel', sam:'Samuel', kgs:'Kings',
  chr:'Chronicles', cor:'Corinthians', thess:'Thessalonians', tim:'Timothy', pet:'Peter', pt:'Peter'};
const TRANSLATIONS = [['kjv','KJV','King James Version · built in, works offline'],['web','WEB','World English Bible'],['asv','ASV','American Standard (1901)'],['bbe','BBE','Bible in Basic English'],['ylt','YLT',"Young's Literal"],['darby','DARBY','Darby']];
function normBook(s){
  s = String(s).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(iii|ii|i) /, m => ({'i ':'1 ', 'ii ':'2 ', 'iii ':'3 '})[m]);
  return s.replace(/^([123])\s*/, '$1 ');
}
/* Books matching what's typed so far: "gen" → Genesis, "1 jn" → 1 John, "genisis" → Genesis. */
function matchBooks(raw){
  const p = normBook(raw); if (!p) return [];
  const flat = x => x.toLowerCase().replace(/\s/g, '');
  let hits = BOOKS.filter(b => b.toLowerCase().startsWith(p) || flat(b).startsWith(flat(p)));
  const num = p.match(/^([123]) (.*)$/);
  const al = num ? (BOOK_ALIASES[num[2]] && `${num[1]} ${BOOK_ALIASES[num[2]]}`) : BOOK_ALIASES[p];
  if (al && BOOKS.includes(al) && !hits.includes(al)) hits.unshift(al);
  if (!hits.length && flat(p).replace(/^\d/, '').length >= 3) { const head = flat(p).slice(0, num ? 4 : 3); hits = BOOKS.filter(b => flat(b).startsWith(head)); }
  return hits.slice(0, 12);
}
function splitRef(v){
  const m = String(v).match(/^\s*((?:[1-3]|i{1,3})?\s*[a-z][a-z .]*?)\s*(\d[\d:,\-–\s]*)?\s*$/i);
  return m ? {book: m[1].trim(), rest: (m[2] || '').trim()} : null;
}
function resolveRef(v){ const r = splitRef(v); if (!r || !r.rest) return null; const b = matchBooks(r.book)[0]; return b ? `${b} ${r.rest.replace(/–/g, '-').replace(/\s+/g, '')}` : null; }

let acIdx = 0, lookupT = null, lookupSeq = 0;
const bibleCache = new Map();
// the King James Version comes with SanctuaryCue, so Scripture works without internet
let KJV_BUILTIN = null;
const kjvOffline = tr => tr === 'kjv' && !!(host && host.builtinBible);
async function builtinKJV(){ if (!KJV_BUILTIN) { const t = await host.builtinBible('kjv'); if (!t) throw new Error('the built-in KJV is missing'); KJV_BUILTIN = JSON.parse(t); } return KJV_BUILTIN; }
async function loadBible(id){ if (!bibleCache.has(id)) { const d = await idb.get(id, 'bibles'); if (!d) throw new Error('this Bible is missing; import it again'); bibleCache.set(id, d); } return bibleCache.get(id); }
const trAbbr = tr => tr.startsWith('local:') ? (db.bibles.find(x => 'local:' + x.id === tr)?.abbr || '?') : tr.toUpperCase();
/* "John 3:16-18", "John 3:16,18", "Psalms 23", "John 3:16-4:2", "John 3-4" from a Bible on this computer. */
function localPassage(bible, full){
  const bk = BOOKS.find(b => full.startsWith(b + ' ')); if (!bk) throw new Error('unknown book');
  const B = bible.books[BOOKS.indexOf(bk)]; if (!B || !B.length) throw new Error(`${bk} isn't in this Bible`);
  const rest = full.slice(bk.length + 1), out = [];
  const add = (c, v) => { const t = B[c - 1] && B[c - 1][v - 1]; if (t) out.push({ref: `${bk} ${c}:${v}`, text: t}); };
  const all = c => (B[c - 1] || []).forEach((_, i) => add(c, i + 1));
  let m;
  if ((m = rest.match(/^(\d+):(\d+)-(\d+):(\d+)$/))) { for (let c = +m[1]; c <= +m[3]; c++) { const n = (B[c - 1] || []).length; for (let v = c === +m[1] ? +m[2] : 1; v <= (c === +m[3] ? +m[4] : n); v++) add(c, v); } }
  else if ((m = rest.match(/^(\d+)-(\d+)$/))) { for (let c = +m[1]; c <= +m[2]; c++) all(c); }
  else if ((m = rest.match(/^(\d+)(?::([\d,-]+))?$/))) {
    const c = +m[1]; if (!B[c - 1]) throw new Error(`${bk} has ${B.length === 1 ? 'only 1 chapter' : B.length + ' chapters'}`);
    if (!m[2]) all(c);
    else for (const part of m[2].split(',')) { const r = part.match(/^(\d+)(?:-(\d+))?$/); if (!r) continue; const z = r[2] ? Math.min(+r[2], B[c - 1].length) : +r[1]; for (let v = +r[1]; v <= z; v++) add(c, v); }
  }
  if (!out.length) throw new Error('no such verse');
  return out;
}
function renderBible(){
  const b = ui.bible;
  $('#libSide').innerHTML = `<div class="side-h" style="margin-top:2px;display:flex;justify-content:space-between;align-items:center">On this computer <button class="sm" id="bImp" title="Import Bibles from XML files, or a .zip of them">＋ Import</button></div>
    <div class="side-l">${db.bibles.map(x => `<div data-tr="local:${x.id}" class="${b.tr === 'local:' + x.id ? 'sel' : ''}" title="${esc(x.name + (x.copyright ? '\n' + x.copyright : ''))}" style="display:flex;gap:4px;align-items:center">
      <span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.abbr)} <span class="muted">${esc(x.name)}</span></span><button class="sm" data-bdel="${x.id}" title="Remove this Bible">✕</button></div>`).join('')
      || '<p class="muted" style="margin:4px 0">Import Bible XML files (Zefania or OpenSong), or a .zip of them. They work offline.</p>'}</div>
    <input type="file" id="bFile" accept=".xml,.zip" multiple hidden>
    <div class="side-h">Public domain (KJV works offline; the rest need internet)</div><div class="side-l">${TRANSLATIONS.map(([k, ab, n]) => `<div data-tr="${k}" class="${b.tr === k ? 'sel' : ''}" title="${esc(n)}">${ab} <span class="muted">${esc(n)}</span></div>`).join('')}</div>
    <div class="side-h">Side by side</div>
    <select id="bTr2" style="width:100%" title="Show a second version next to the first on the screen"><option value="">One version only</option>${db.bibles.map(x => `<option value="local:${x.id}">+ ${esc(x.abbr)} ${esc(x.name)}</option>`).join('')}${TRANSLATIONS.map(([k, ab, n]) => `<option value="${k}">+ ${ab} ${esc(n)}</option>`).join('')}</select>
    <button class="sm" id="bPaste" style="margin-top:8px">Paste a passage…</button>
    <div class="side-h">Look on the screen</div>
    <button class="sm" id="bLook" style="width:100%;text-align:left" title="Choose a ready-made look for Bible passages">📖 ${esc(theme(scriptureThemeId()).name)} <span class="muted">· change…</span></button>
    <p class="muted">Click a verse to preview it, shift-click for a range, double-click to go live.</p>`;
  $('#bImp').onclick = () => $('#bFile').click();
  $('#bFile').onchange = async e => { await importFiles(e.target.files); e.target.value = ''; if (ui.tab === 'bible') renderBible(); };
  $('#libSide').querySelectorAll('[data-bdel]').forEach(x => x.onclick = async ev => { ev.stopPropagation(); const bb = db.bibles.find(y => y.id === x.dataset.bdel);
    if (!bb || !confirm(`Remove ${bb.abbr} (${bb.name}) from this computer? You can import it again later.`)) return;
    await idb.del(bb.id, 'bibles'); bibleCache.delete(bb.id); db.bibles = db.bibles.filter(y => y !== bb);
    if (b.tr === 'local:' + bb.id) { b.tr = 'kjv'; db.settings.bibleTr = 'kjv'; } save(); renderBible(); });
  $('#libMain').innerHTML = `<div class="row" style="position:sticky;top:-8px;background:var(--panel);padding:4px 0 8px;z-index:3">
      <div style="position:relative;flex:0 0 340px"><input id="bRef" style="width:100%" autocomplete="off" spellcheck="false" placeholder="Type a book… e.g. gen 1, jn 3:16-18, ps 23" value="${esc(b.ref)}"><div class="ac" id="bAc" hidden></div></div>
      <span id="bHint" class="muted grow"></span><button class="acc" id="bAdd">＋ Add to schedule</button></div><div id="bTable"></div>`;
  $('#libSide').querySelectorAll('[data-tr]').forEach(d => d.onclick = () => { b.tr = d.dataset.tr; b.lastKey = ''; db.settings.bibleTr = b.tr; save(); renderBible(); const full = resolveRef(b.ref); if (full) bibleLookup(full); });
  $('#bTr2').value = b.tr2 || ''; $('#bTr2').onchange = async e => { b.tr2 = e.target.value; db.settings.bibleTr2 = b.tr2; save(); if (b.full && b.verses.length) { await addSecondVersion(b.full); renderVerseTable(); setBiblePreview(); } };
  $('#bPaste').onclick = pastePassage; $('#bLook').onclick = openScriptureThemes;
  $('#bAdd').onclick = () => { if (!b.verses.length) return toast('Look up a passage first'); setBiblePreview(); addToService(newItemFrom({t:'preview'})); };
  wireRefInput(); renderVerseTable();
}
function wireRefInput(){
  const inp = $('#bRef'), ac = $('#bAc'), b = ui.bible;
  const choose = book => { inp.value = book + ' '; ac.hidden = true; inp.focus(); update(); };
  const update = () => {
    b.ref = inp.value; const r = splitRef(inp.value);
    const books = r && !r.rest ? matchBooks(r.book) : [];
    const exact = books.length === 1 && books[0].toLowerCase() === normBook(r.book);
    if (books.length && !exact && document.activeElement === inp) {
      acIdx = Math.min(acIdx, books.length - 1);
      ac.innerHTML = books.map((bk, i) => `<div data-b="${esc(bk)}" class="${i === acIdx ? 'on' : ''}">${esc(bk)}</div>`).join(''); ac.hidden = false;
      ac.querySelectorAll('[data-b]').forEach(d => d.onmousedown = e => { e.preventDefault(); choose(d.dataset.b); });
    } else ac.hidden = true;
    const full = resolveRef(inp.value);
    $('#bHint').textContent = full ? `→ ${full} (${trAbbr(b.tr)})` : (books.length && !exact ? `Tab or Enter picks ${books[acIdx]}` : (r && r.book && !books.length ? 'No book matches that' : ''));
    clearTimeout(lookupT); if (full) lookupT = setTimeout(() => bibleLookup(full), b.tr.startsWith('local:') || kjvOffline(b.tr) ? 120 : 450);
  };
  inp.oninput = () => { acIdx = 0; update(); };
  inp.onkeydown = e => {
    const items = [...ac.querySelectorAll('[data-b]')];
    if (!ac.hidden && items.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); acIdx = (acIdx + 1) % items.length; update(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); acIdx = (acIdx - 1 + items.length) % items.length; update(); return; }
      if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); choose(items[acIdx].dataset.b); return; }
      if (e.key === 'Escape') { ac.hidden = true; return; }
    }
    if (e.key === 'Enter') { const full = resolveRef(inp.value); if (full) { clearTimeout(lookupT); bibleLookup(full); } }
  };
  inp.onfocus = update;
  inp.onblur = () => setTimeout(() => { ac.hidden = true; }, 150);
}
async function bibleLookup(full){
  const b = ui.bible, key = full + '|' + b.tr;
  if (key === b.lastKey && b.verses.length) return;
  b.lastKey = key; const seq = ++lookupSeq;
  if ($('#bHint')) $('#bHint').textContent = `Looking up ${full}…`;
  try {
    if (b.tr.startsWith('local:') || kjvOffline(b.tr)) {
      const verses = localPassage(kjvOffline(b.tr) ? await builtinKJV() : await loadBible(b.tr.slice(6)), full); if (seq !== lookupSeq) return;
      b.verses = verses; b.reference = full;
    } else {
      const r = await fetch(`https://bible-api.com/${encodeURIComponent(full)}?translation=${b.tr}`); const d = await r.json();
      if (seq !== lookupSeq) return;
      if (!d.verses || !d.verses.length) throw new Error(d.error || 'not found');
      b.verses = d.verses.map(v => ({ref:`${v.book_name} ${v.chapter}:${v.verse}`, text: v.text.replace(/\s+/g, ' ').trim()}));
      b.reference = d.reference;
    }
    b.trLabel = trAbbr(b.tr); b.sel = new Set(); b.anchor = null; b.full = full;
    await addSecondVersion(full); if (seq !== lookupSeq) return;
    if ($('#bHint')) $('#bHint').textContent = `${b.reference} (${b.trLabel}) · ${b.verses.length} verse${b.verses.length === 1 ? '' : 's'}`;
    renderVerseTable(); setBiblePreview();
  } catch (err) { if (seq === lookupSeq) { b.lastKey = ''; if ($('#bHint')) $('#bHint').textContent = `Couldn't look up ${full}: ${err.message}`; } }
}
async function fetchPassage(tr, full){
  if (tr.startsWith('local:') || kjvOffline(tr)) return {verses: localPassage(kjvOffline(tr) ? await builtinKJV() : await loadBible(tr.slice(6)), full), reference: full};
  const r = await fetch(`https://bible-api.com/${encodeURIComponent(full)}?translation=${tr}`); const d = await r.json();
  if (!d.verses || !d.verses.length) throw new Error(d.error || 'not found');
  return {verses: d.verses.map(v => ({ref: `${v.book_name} ${v.chapter}:${v.verse}`, text: v.text.replace(/\s+/g, ' ').trim()})), reference: d.reference};
}
const cv = ref => (String(ref).match(/(\d+):(\d+)\s*$/) || []).slice(1).join(':');
async function addSecondVersion(full){
  const b = ui.bible; if (!b.tr2 || b.tr2 === b.tr || !b.verses.length) { b.verses.forEach(v => delete v.text2); b.tr2Label = ''; return; }
  try { const r2 = await fetchPassage(b.tr2, full), map = new Map(r2.verses.map(v => [cv(v.ref), v.text]));
    b.verses.forEach(v => { const t = map.get(cv(v.ref)); if (t) v.text2 = t; else delete v.text2; }); b.tr2Label = trAbbr(b.tr2); }
  catch (err) { b.verses.forEach(v => delete v.text2); b.tr2Label = ''; toast(`Couldn't get ${trAbbr(b.tr2)} for ${full}: ${err.message}`); }
}
function renderVerseTable(){
  const b = ui.bible, T = $('#bTable'); if (!T) return;
  $('#libCount').textContent = b.verses.length ? `${b.verses.length} verses` : '';
  if (!b.verses.length) { T.innerHTML = '<div class="empty">Start typing a book: “gen” brings up Genesis. Add a chapter (and verses) and the passage appears here.</div>'; return; }
  const tr = (b.trLabel || b.tr).toUpperCase();
  const t2 = b.tr2Label && b.verses.some(v => v.text2);
  T.innerHTML = `<table class="lt"><thead><tr><th style="width:70px">Version</th><th style="width:170px">Reference</th><th>Scripture${t2 ? ' · ' + esc(tr) : ''}</th>${t2 ? `<th>${esc(b.tr2Label.toUpperCase())}</th>` : ''}</tr></thead><tbody>${b.verses.map((v, i) =>
    `<tr data-i="${i}" class="${b.sel.has(i) ? 'sel' : ''}"><td class="muted">${esc(tr)}${t2 ? ' + ' + esc(b.tr2Label.toUpperCase()) : ''}</td><td>${esc(v.ref)}</td><td style="white-space:normal">${esc(v.text)}</td>${t2 ? `<td style="white-space:normal">${esc(v.text2 || '')}</td>` : ''}</tr>`).join('')}</tbody></table>`;
  T.querySelectorAll('tr[data-i]').forEach(row => {
    row.onclick = e => { const i = +row.dataset.i;
      if (e.shiftKey && b.anchor != null) { b.sel = new Set(); for (let k = Math.min(b.anchor, i); k <= Math.max(b.anchor, i); k++) b.sel.add(k); }
      else if (e.ctrlKey) { b.sel.has(i) ? b.sel.delete(i) : b.sel.add(i); b.anchor = i; }
      else { b.sel = new Set([i]); b.anchor = i; }
      T.querySelectorAll('tr[data-i]').forEach(r => r.classList.toggle('sel', b.sel.has(+r.dataset.i))); setBiblePreview(); };
    row.ondblclick = () => { const i = +row.dataset.i; b.sel = new Set(); renderVerseTable(); setBiblePreview(); goLive(ui.preview.id, i); };
  });
}
function setBiblePreview(){
  const b = ui.bible; if (!b.verses.length) return;
  const idx = b.sel.size ? [...b.sel].sort((x, y) => x - y) : b.verses.map((_, i) => i);
  const verses = idx.map(i => b.verses[i]);
  const first = verses[0].ref, last = verses[verses.length - 1].ref;
  const title = !b.sel.size ? b.reference : first + (verses.length > 1 ? (first.split(':')[0] === last.split(':')[0] ? '-' + last.split(':')[1] : ' – ' + last) : '');
  const two = b.tr2Label && verses.some(v => v.text2);
  ui.preview = {id:'preview-bible', type:'scripture', ref: title, title, translation: b.trLabel || b.tr, ...(two ? {translation2: b.tr2Label} : {}), verses};
  ui.selItemId = ui.preview.id; renderSlides(); renderCue();
}
function pastePassage(){
  modal('Paste a licensed translation', `<p class="muted" style="margin-top:0">For translations your church is licensed to project (NKJV, NIV, NLT, ESV…). One verse per line; a leading verse number is optional.</p>
    <label>Reference</label><input id="pRef" style="width:100%" placeholder="John 3 (NKJV)">
    <label>Text</label><textarea id="pTxt" rows="10" placeholder="16 For God so loved the world…&#10;17 For God did not send His Son…"></textarea>`,
  m => { const ref = $('#pRef', m).value.trim() || 'Scripture'; const mm = ref.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    const base = mm ? mm[1] : ref, tr = mm ? mm[2] : 'paste';
    const verses = $('#pTxt', m).value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const n = l.match(/^(\d+)\s+(.*)$/); return {ref: n ? `${base}:${n[1]}` : base, text: n ? n[2] : l}; });
    if (!verses.length) { toast('Paste some text first'); return false; }
    Object.assign(ui.bible, {verses, reference: base, trLabel: tr, sel: new Set(), anchor: null, lastKey: ''}); renderBible(); setBiblePreview(); }, 'Use');
}

