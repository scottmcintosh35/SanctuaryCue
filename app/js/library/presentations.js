"use strict";
/* --- library: presentations (reusable slide decks) --- */
function miniCss(th){
  const bg = th.bg && th.bg.kind === 'color' ? th.bg.color : '#000';
  return `background:${esc(bg)};color:${th.color};font-family:${esc(th.font)};font-weight:${th.bold?700:400};text-transform:${th.upper?'uppercase':'none'};display:flex;align-items:center;justify-content:center;text-align:center;padding:8px;font-size:11px;white-space:pre-wrap;overflow:hidden;line-height:1.25;text-shadow:0 1px 3px #000`;
}
function renderPres(){
  $('#libSide').innerHTML = `<button class="acc" id="pVis" style="width:100%" title="Design slides with pictures, shapes, Scripture and your brand: the Presentation Designer">＋ New designed presentation</button>
    <button id="pNew" style="width:100%;margin-top:6px" title="Slides from typed words, in a theme">＋ New words-only presentation</button>
    <input id="pQ" style="width:100%;margin-top:8px" placeholder="🔍 Search presentations" value="${esc(ui.presQ)}">
    <select id="pF" style="width:100%;margin-top:6px" title="Show only some presentations">${pdFilterOptions()}</select>
    <select id="pSort" style="width:100%;margin-top:6px" title="Order" aria-label="Order">${[['', 'As added'], ['new', 'Newest first'], ['name', 'Name'], ['used', 'Last used'], ['folder', 'Folder']].map(([k, n]) => `<option value="${k}" ${k === (ui.presSort || '') ? 'selected' : ''}>Order: ${n}</option>`).join('')}</select>
    <button id="pImp" style="width:100%;margin-top:6px">⇪ Import PowerPoint…</button><input type="file" id="pFile" accept=".pptx,.ppt,.pptm,.ppsx,.pps,.odp,.ewp,.ewpx,.sancuepres" multiple hidden>
    ${host && host.ewLibrary ? `<button id="pEw" style="width:100%;margin-top:6px" title="Copy the presentations and songs from EasyWorship 6, 7 or 8">⇪ Import from EasyWorship…</button>` : ''}
    <p class="muted">Reusable slide decks: welcome loops, announcements, sermon points, speaker names. Click to preview, double-click or ＋ to add, drag onto the schedule.</p>
    <p class="muted"><b>PowerPoint:</b> drag .pptx files onto this window (or use Import). Each slide comes in looking exactly as designed${host && host.pptExport ? '' : ' (needs the desktop app)'}; speaker notes show on the foldback screen.</p>`;
  $('#pNew').onclick = () => editPres(null);
  $('#pVis').onclick = () => pdNewVisualUI();
  $('#pImp').onclick = () => $('#pFile').click();
  if ($('#pEw')) $('#pEw').onclick = () => importEwLibrary(false);
  $('#pFile').onchange = async e => { await importFiles(e.target.files); e.target.value = ''; };
  $('#pQ').oninput = e => { ui.presQ = e.target.value; renderPresGrid(); };
  $('#pF').value = ui.presF || ''; if ($('#pF').value !== (ui.presF || '')) { ui.presF = ''; $('#pF').value = ''; }
  $('#pSort').onchange = e => { ui.presSort = e.target.value; renderPresGrid(); };
  $('#pF').onchange = e => { ui.presF = e.target.value; renderPresGrid(); };
  renderPresGrid();
}
const presCheck = p => `<input type="checkbox" class="mck" data-pck="${p.id}" ${PRES_SEL.has(p.id) ? 'checked' : ''} title="Choose" aria-label="Choose “${esc(p.title)}”">`;
function renderPresGrid(){
  if (ui.tab !== 'pres') { pdWireCards(document.createElement('div')); return; }   // 1.39: the cards' small slides go with the grid
  const Q = mlQuery(ui.presQ), words = p => [p.title, p.folder, ...(p.tags || []), p.text, ...(p.pptx ? p.pptx.slides.map(x => x.text) : []), ...(p.kind === 'visual' && Q.words.length ? pdSlidesFor(p).map(s => s.text) : [])];
  const list = mlSort(pdFilter(db.presentations).filter(p => mlMatch({...Q, words: [], not: [], type: [], size: null, dur: null}, {...p, name: p.title, used: p.usedAt, added: p.created}, {unused: !p.usedAt}) && mlWords(Q, words(p))).map(p => ({p, name: p.title, folder: p.folder, used: p.usedAt, added: p.created})), ui.presSort || '').map(x => x.p);
  { const can = new Set(list.map(p => p.id)); for (const id of [...PRES_SEL]) if (!can.has(id)) PRES_SEL.delete(id); }
  $('#libCount').textContent = `${list.length} presentation${list.length === 1 ? '' : 's'}`;
  const M = $('#libMain');
  M.innerHTML = `<div id="pBulk"></div><div class="cards">${list.map(p => { if (p.kind === 'visual') return pdCardHTML(p); const first = p.pptx ? null : parseSong(p.text, 0)[0];
    return `<div class="card2 ${ui.preview && ui.preview.presId === p.id ? 'sel' : ''} ${PRES_SEL.has(p.id) ? 'picked' : ''}" draggable="true" data-newtype="pres" data-newid="${p.id}" data-p="${p.id}">${presCheck(p)}
      ${p.pptx ? `<div class="th pimg" data-pimg="${p.pptx.slides[0]?.mediaId || ''}"></div>` : `<div class="th" style="${miniCss(theme(p.themeId))}">${esc(first ? first.text : '')}</div>`}
      <div class="nm row"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(p.title)}${p.pptx ? ' · ' + p.pptx.slides.length + ' slides from PowerPoint' : ''}">${p.fav ? '★ ' : ''}${p.pptx ? '▤ ' : ''}${esc(p.title)}</span><button class="sm" data-padd="${p.id}" title="Add to schedule">＋</button>${p.pptx
        ? `<button class="sm" data-pren="${p.id}" title="Rename">✎</button><button class="sm" data-pdel="${p.id}" title="Remove">✕</button>` : `<button class="sm" data-pedit="${p.id}">Edit</button>`}<button class="sm" data-pconv="${p.id}" title="Make a designed copy to edit in the Presentation Designer (this one stays as it is)" aria-label="Make a designed copy">✦</button><button class="sm" data-pmore="${p.id}" title="More: favourite, tags, folder, remove">⋯</button></div></div>`; }).join('')}</div>
    ${list.length ? '' : `<div class="empty">${db.presentations.length ? 'Nothing found.' : 'No presentations yet.'}</div>`}`;
  M.querySelectorAll('[data-p]').forEach(c => {
    c.onclick = e => { if (/^(BUTTON|INPUT)$/.test(e.target.tagName)) return; ui.preview = {id:'preview-pres-' + c.dataset.p, type:'presentation', presId: c.dataset.p}; ui.selItemId = ui.preview.id; renderPresGrid(); renderSlides(); renderCue(); };
    c.ondblclick = e => { if (!/^(BUTTON|INPUT)$/.test(e.target.tagName)) addToService({type:'presentation', presId: c.dataset.p}); }; });
  M.querySelectorAll('[data-padd]').forEach(b => b.onclick = () => addToService({type:'presentation', presId: b.dataset.padd}));
  M.querySelectorAll('[data-pedit]').forEach(b => b.onclick = () => editPres(b.dataset.pedit));
  M.querySelectorAll('[data-pren]').forEach(b => b.onclick = async () => { const p = pres(b.dataset.pren); const n = await ask('Presentation name', p.title); if (n) { p.title = n; save(); renderPresGrid(); renderService(); } });
  M.querySelectorAll('[data-pdel]').forEach(b => b.onclick = () => deletePres(pres(b.dataset.pdel)));
  M.querySelectorAll('[data-pmore]').forEach(b => b.onclick = () => presMenu(b.dataset.pmore)); M.querySelectorAll('[data-pck]').forEach(b => b.onclick = e => { e.stopPropagation(); presPick(b.dataset.pck, b.checked, e.shiftKey); });
  pdWireCards(M); presBar();
}
