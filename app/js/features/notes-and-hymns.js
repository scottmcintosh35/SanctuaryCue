"use strict";
/* ------------------------------------------------------------------ */
/* Sermon notes: shown only on the foldback, a page at a time          */
/* ------------------------------------------------------------------ */
function tickerShow(){ const st = db.settings, text = String(st.tickerText || '').trim();
  if (!text) { toast('Type the announcements for the ticker first'); return $('#tkIn')?.focus(); }
  live.ticker = {text, speed: st.tickerSpeed || 'medium', auto: st.tickerAuto !== false, itemId: live.itemId}; broadcast(); }
function tickerHide(){ if (!live.ticker) return; live.ticker = null; broadcast(); }
/* Hymn numbers: type the number anywhere in the main window, Enter shows that hymn's verses in the middle */
const HYMN = {buf: '', t: null};
function hymnMatch(){ const q = HYMN.buf.toLowerCase(); return db.songs.find(x => String(x.number || '').toLowerCase() === q); }
function hymnDraw(){ let el = $('#hymnPick');
  if (!HYMN.buf) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'hymnPick'; document.body.appendChild(el); }
  const sg = hymnMatch(); el.innerHTML = `<span class="hn">#${esc(HYMN.buf)}</span> ${sg ? `<b>${esc(sg.title)}</b> <span class="muted">Enter shows it · Shift+Enter adds it to the schedule · Esc cancels</span>` : '<span class="muted">no song with this number yet</span>'}`;
  clearTimeout(HYMN.t); HYMN.t = setTimeout(() => { HYMN.buf = ''; hymnDraw(); }, 6000); }
function hymnKey(e){
  if (e.ctrlKey || e.altKey || e.metaKey || $('#modal.open')) return false;
  if (/^[0-9]$/.test(e.key) || (HYMN.buf && /^[a-z]$/i.test(e.key) && !/[a-z]/i.test(HYMN.buf))) { e.preventDefault(); HYMN.buf = (HYMN.buf + e.key).slice(0, 6); hymnDraw(); return true; }
  if (!HYMN.buf) return false;
  if (e.key === 'Backspace') { e.preventDefault(); HYMN.buf = HYMN.buf.slice(0, -1); hymnDraw(); return true; }
  if (e.key === 'Escape') { e.preventDefault(); HYMN.buf = ''; hymnDraw(); return true; }
  if (e.key === 'Enter') { e.preventDefault(); const sg = hymnMatch(); HYMN.buf = ''; hymnDraw();
    if (!sg) { toast('No song has that number. Give songs their hymn number in the editor (Song details).'); return true; }
    if (e.shiftKey) { addToService({type: 'song', songId: sg.id}); return true; }
    previewSong(sg.id); toast(`#${sg.number} ${sg.title}: click a verse in the middle to show it`); return true; }
  return false;
}
function notesDoc(){ const n = svc()?.notes; return n && n.text && n.text.trim() ? n : null; }
function notesShow(on){
  if (on && !notesDoc()) { toast('Write or paste the sermon notes first'); return editNotes(); }
  live.notesOn = !!on; if (on) live.notesPage = 0;
  if (on && !screenOpen('foldback') && !screenOpen('foldback2')) toast(db.settings.screens.foldback.enabled || db.settings.screens.foldback2.enabled ? 'Notes are on: open the screens to see the foldback' : 'Notes are on: switch on the Foldback screen in 🖥 Displays to see them');
  broadcast();
}
function notesPage(d){
  if (!live.notesOn) return notesShow(true);
  const max = Math.max(0, (live.notesPages || 1) - 1);
  live.notesPage = d === 0 ? 0 : Math.max(0, Math.min(max, live.notesPage + d)); broadcast();
}
function renderNotesBox(){
  const b = $('#snShow'); if (!b) return; const n = notesDoc();
  b.classList.toggle('on', live.notesOn); b.textContent = live.notesOn ? 'Hide from foldback' : 'Show on foldback';
  $('#snInfo').textContent = !n ? 'none yet' : live.notesOn ? `page ${live.notesPage + 1}${live.notesPages ? ' of ' + live.notesPages : ''}` : `${n.text.trim().split(/\s+/).length} words`;
  $('#snUp').disabled = $('#snDown').disabled = $('#snTop').disabled = !live.notesOn;
}
function editNotes(){
  if (volNo('setup')) return;
  const s = svc(), n = s.notes || {text: '', size: 100};
  const m = modal(`Sermon notes · ${s.name}`, `<p class="muted" style="margin-top:0">Only the foldback screen shows these, next to the current slide; the audience never sees them. Start a line with <b>#</b> to make it a heading. The notes belong to this schedule and go with it when you use <b>💾 Save</b>.</p>
    <textarea id="snText" spellcheck="true" style="width:100%;height:46vh;font:15px/1.5 'Segoe UI',Arial,sans-serif" placeholder="# 1. Introduction&#10;Story about…&#10;&#10;# 2. Main point&#10;Read John 3:16">${esc(n.text)}</textarea>
    <div class="row" style="margin-top:8px;align-items:center"><label style="margin:0">Text size on the foldback</label>
      <select id="snSize">${[[70, 'Small'], [100, 'Medium'], [130, 'Large'], [170, 'Extra large']].map(([v, l]) => `<option value="${v}" ${+n.size === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div class="grow"></div><button id="snFileBtn">Open a Word or text file…</button><input type="file" id="snFile" accept=".docx,.txt,.md" hidden></div>`,
    m => { s.notes = {text: $('#snText', m).value.replace(/\s+$/, ''), size: +$('#snSize', m).value}; if (!s.notes.text) { delete s.notes; live.notesOn = false; }
      live.notesPage = 0; save(); broadcast(); toast(s.notes ? 'Sermon notes saved' : 'Sermon notes removed'); }, 'Save');
  $('.card', m).style.width = 'min(900px, 94vw)';
  $('#snFileBtn', m).onclick = () => $('#snFile', m).click();
  $('#snFile', m).onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const t = await notesFromFile(f); const ta = $('#snText', m); ta.value = ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n\n' + t : t; toast(`Added the text from ${f.name}`); }
    catch (err) { toast(`Could not read ${f.name}: ${err.message}`); } };
  setTimeout(() => $('#snText', m).focus(), 50);
}
async function notesFromFile(f){
  if (!/\.docx$/i.test(f.name)) return (await f.text()).replace(/\r/g, '').replace(/^\uFEFF/, '');
  const ents = await unzipEntries(f), en = ents.find(e => e.name === 'word/document.xml');
  if (!en) throw new Error('not a Word document');
  const xml = new TextDecoder().decode(await inflateEntry(en));
  const unx = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(+c)).replace(/&amp;/g, '&');
  const body = xml.split(/<w:body>/)[1] || xml;
  return body.split('</w:p>').map(p => {
    const txt = unx([...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br[^>]*\/>/g)].map(m => m[1] ?? (m[0].startsWith('<w:tab') ? '\t' : '\n')).join(''));
    const style = (p.match(/<w:pStyle w:val="([^"]+)"/) || [])[1] || '';
    if (/^(Heading|Title|Subtitle)/i.test(style) && txt.trim()) return '# ' + txt.trim();
    return (/<w:numPr>/.test(p) && txt.trim() ? '• ' : '') + txt;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

