"use strict";
/* --- library: songs --- */
function previewSong(id){ ui.preview = {id:'preview-'+id, type:'song', songId: id}; ui.selItemId = ui.preview.id;
  const M = $('#libMain'), row = ui.tab === 'songs' && ui.songView !== 'songselect' && M.querySelector(`tr[data-song="${CSS.escape(id)}"]`);
  if (row) { M.querySelectorAll('tr.sel[data-song]').forEach(r => r.classList.remove('sel')); row.classList.add('sel'); } else renderSongTable();
  renderSlides(); renderCue(); }
function renderSongs(){
  const tags = songTags(db.songs), sv = (k, n, c) => `<div data-sv="${esc(k)}" class="${ui.songView === k ? 'sel' : ''}">${n}${c ? ` <span class="muted">${c}</span>` : ''}</div>`; if (String(ui.songView).startsWith('t:') && !tags.some(t => t[0] === ui.songView.slice(2))) ui.songView = 'all';
  $('#libSide').innerHTML = `<input id="songQ" type="search" style="width:100%" title="Every word is looked for, in any order.&#10;“two words” together · -word leaves out&#10;tag:christmas  is:favourite  is:recent  is:unused" placeholder="🔍 Search number, title, author, lyrics" value="${esc(ui.songQ)}">
    <div class="side-h">Songs</div><div class="side-l">${sv('all', '♫ All songs', db.songs.length)}${sv('fav', '★ Favourites', db.songs.filter(s => s.fav).length)}${sv('recent', '🕘 Used in the last 90 days')}${sv('unused', '◌ Never used')}</div>
    ${tags.length ? `<div class="side-h">Tags</div><div class="side-l">${tags.map(([t, n]) => sv('t:' + t, '🏷 ' + esc(t), n)).join('')}</div>` : ''}
    <div class="side-h">Online</div><div class="side-l"><div data-sv="songselect" class="${ui.songView === 'songselect' ? 'sel' : ''}">☁ SongSelect <span class="muted">by CCLI</span></div></div>
    <div class="row" style="margin-top:10px"><button class="sm acc" id="songNew">＋ New song</button><button class="sm" id="songImp">Import</button></div>
    ${host && host.ewLibrary ? `<button class="sm" id="songEw" style="margin-top:6px;width:100%" title="Copy the songs and presentations from EasyWorship 6, 7 or 8">⇪ Import from EasyWorship…</button>` : ''}
    <button class="sm" id="libCheck" style="margin-top:6px;width:100%" title="Links that lead nowhere, things that are in it twice, and how full it is">✓ Check the library…</button>
    <p class="muted">Click to preview · double-click or ＋ to add · drag onto the schedule · the boxes choose several.</p>`;
  $('#libSide').querySelectorAll('[data-sv]').forEach(d => d.onclick = () => { ui.songView = d.dataset.sv; renderSongs(); });
  $('#songQ').oninput = e => { ui.songQ = e.target.value; if (ui.songView === 'songselect') { ui.songView = 'all'; renderSongs(); $('#songQ').focus(); } else { clearTimeout(renderSongs._t); if (db.songs.length > 800) renderSongs._t = setTimeout(renderSongTable, 150); else renderSongTable(); } };
  $('#songNew').onclick = () => editSong(null);
  $('#songImp').onclick = () => $('#importFile').click();
  if ($('#songEw')) $('#songEw').onclick = () => importEwLibrary(false);
  $('#libCheck').onclick = () => openLibraryCheck();
  renderSongTable();
}
/* Big libraries: searchable lyrics are worked out once per song (until it changes), and only SONG_PAGE rows are drawn at a time. */
const SONG_PAGE = 200, LYR = new WeakMap(), USED_CELL = new Map();
function songLyrics(s){ let c = LYR.get(s); if (!c || c.text !== s.text) { c = {text: s.text, low: stripChords(s.text).toLowerCase()}; LYR.set(s, c); } return c.low; }
function usedCell(id){ const u = songUse(id); if (!u.count) return '<td class="muted" title="Not used yet">—</td>';
  const k = isoDay(new Date()) + '|' + u.last + '|' + u.count; let c = USED_CELL.get(k);
  if (!c) { if (USED_CELL.size > 5000) USED_CELL.clear();
    c = `<td class="muted" title="Used ${u.count} time${u.count === 1 ? '' : 's'}, last on ${fmtDay(u.last, true)}">${esc(agoText(u.last))}${u.count > 1 ? ` <span style="opacity:.7">(${u.count}×)</span>` : ''}</td>`; USED_CELL.set(k, c); }
  return c; }
function songRow([s, sn]){ return `<tr draggable="true" data-newtype="song" data-newid="${s.id}" data-song="${s.id}" class="${ui.preview && ui.preview.songId === s.id ? 'sel' : ''} ${SONG_SEL.has(s.id) ? 'picked' : ''}">
      <td class="muted" style="white-space:nowrap"><input type="checkbox" data-sck="${s.id}" ${SONG_SEL.has(s.id) ? 'checked' : ''} title="Choose" aria-label="Choose “${esc(s.title)}”"> ${esc(s.number || '')}</td><td>${s.fav ? '★ ' : ''}${esc(s.title)}${(s.tags || []).map(t => ` <span class="tagchip">${esc(t)}</span>`).join('')}</td><td class="muted">${esc(sn || s.author)}</td><td class="muted">${esc(s.ccli)}</td>${usedCell(s.id)}
      <td style="text-align:right"><button class="sm" data-add="${s.id}" title="Add to schedule">＋</button> <button class="sm" data-edit="${s.id}">Edit</button></td></tr>`; }
function songMoreRow(left){ return left > 0 ? `<tr class="songMore"><td colspan="6" style="text-align:center"><button class="sm" data-more="1">Show ${Math.min(left, SONG_PAGE)} more (${left} not shown)</button></td></tr>` : ''; }
function renderSongTable(){
  if (ui.tab !== 'songs') return;
  if (ui.songView === 'songselect') return renderSongSelect();
  const q = ui.songQ.trim().toLowerCase().replace(/^#/, ''), num = /^\d+[a-z]?$/.test(q), Q = mlQuery(q), view = ui.songView, day = isoDay(new Date(Date.now() - 90 * 864e5)), day30 = isoDay(new Date(Date.now() - 30 * 864e5));
  const inView = s => view === 'fav' ? s.fav : view === 'recent' ? songUse(s.id).last >= day : view === 'unused' ? !songUse(s.id).count : String(view).startsWith('t:') ? (s.tags || []).includes(view.slice(2)) : true;
  const asked = s => (!Q.tag.length || Q.tag.every(t => (s.tags || []).some(x => x.toLowerCase().includes(t)))) && Q.is.every(k => k === 'fav' ? s.fav : k === 'recent' ? songUse(s.id).last >= day30 : k === 'unused' ? !songUse(s.id).count : true);
  const list = db.songs.map(s => { if (!inView(s)) return null; const sn = String(s.number || '').toLowerCase();
    if (num && sn === q) return [s, '', 0]; if (num && sn.startsWith(q)) return [s, '', 1];
    if (!q || s.title.toLowerCase().includes(q) || (s.author || '').toLowerCase().includes(q)) return [s, '', 2];
    if (Q.plain && songLyrics(s).includes(q)) { const l = stripChords(s.text).split('\n').find(l => l.toLowerCase().includes(q)); if (l) return [s, l.trim(), 3]; }
    if (!asked(s) || !mlWords(Q, [s.title, s.author, s.number, s.ccli, ...(s.tags || []), songLyrics(s)])) return null;   // 1.46: every word somewhere
    const w = Q.words[0], l = w && stripChords(s.text).split('\n').find(l => Q.words.every(x => l.toLowerCase().includes(x))); return [s, l ? l.trim() : '', mlWords(Q, [s.title, s.author]) ? 2 : l ? 3 : 4]; }).filter(Boolean)
    .sort((a, b) => a[2] - b[2] || (num ? (parseInt(a[0].number) || 1e9) - (parseInt(b[0].number) || 1e9) : 0)
      || (ui.songSort === 'recent' ? songUse(b[0].id).last.localeCompare(songUse(a[0].id).last) : ui.songSort === 'oldest' ? (songUse(a[0].id).last || '0').localeCompare(songUse(b[0].id).last || '0') : 0)
      || a[0].title.localeCompare(b[0].title));
  songShown = list.map(x => x[0].id); { const can = new Set(songShown); for (const id of [...SONG_SEL]) if (!can.has(id)) SONG_SEL.delete(id); }
  $('#libCount').textContent = `${list.length} of ${db.songs.length} songs`;
  const M = $('#libMain'); if (!M.querySelector('[data-song]')) ui.songShowKey = null;   // opened again: from the first page, not every row ever scrolled to
  M.innerHTML = `<div id="sBulk"></div><table class="lt"><thead><tr><th style="width:74px">#</th><th style="width:32%;cursor:pointer" data-sort="title" title="Sort by title">Title${!ui.songSort || ui.songSort === 'title' ? ' ▾' : ''}</th><th style="width:26%">${q ? 'Match' : 'Author'}</th><th style="width:11%">CCLI #</th>
      <th style="width:15%;cursor:pointer" data-sort="used" title="Click to sort: most recently used first, then least recently used first">Last used${ui.songSort === 'recent' ? ' ▾' : ui.songSort === 'oldest' ? ' ▴' : ''}</th><th style="width:16%"></th></tr></thead><tbody>
    ${(() => { // keep the selected song in view when it's further down the list
      const key = q + '|' + (ui.songSort || ''), sel = ui.preview && ui.preview.songId; if (ui.songShowKey !== key) { ui.songShowKey = key; ui.songShow = SONG_PAGE; }
      const at = sel ? list.findIndex(x => x[0].id === sel) : -1; if (at >= ui.songShow) ui.songShow = Math.ceil((at + 1) / SONG_PAGE) * SONG_PAGE;
      return list.slice(0, ui.songShow).map(songRow).join('') + songMoreRow(list.length - ui.songShow); })()}</tbody></table>
    ${list.length ? '' : '<div class="empty">No songs found.</div>'}`;
  const more = () => { const tb = M.querySelector('tbody'), r = M.querySelector('.songMore'); if (!tb || !r) return;
    const from = ui.songShow; ui.songShow += SONG_PAGE; r.remove();
    tb.insertAdjacentHTML('beforeend', list.slice(from, ui.songShow).map(songRow).join('') + songMoreRow(list.length - ui.songShow)); watchMore(); };
  // the next rows appear by themselves as you scroll near the end
  const watchMore = () => { const r = M.querySelector('.songMore'); if (!r || !window.IntersectionObserver) return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); more(); } }, {root: M.closest('#libMain') || null, rootMargin: '400px'}); io.observe(r); };
  watchMore(); songBar();
  M.onclick = e => { const ck = e.target.closest('[data-sck]'); if (ck) return songPick(ck.dataset.sck, ck.checked, e.shiftKey); if (e.target.closest('#sBulk')) return;
    const b = e.target.closest('button'), tr = e.target.closest('[data-song]'), th = e.target.closest('[data-sort]');
    if (b && b.dataset.more) return more();
    if (b && b.dataset.add) return addToService({type:'song', songId: b.dataset.add});
    if (b && b.dataset.edit) return editSong(b.dataset.edit);
    if (th) { ui.songSort = th.dataset.sort === 'title' ? 'title' : ui.songSort === 'recent' ? 'oldest' : 'recent'; return renderSongTable(); }
    if (tr && !b) previewSong(tr.dataset.song); };
  M.ondblclick = e => { const tr = e.target.closest('[data-song]'); if (tr && !e.target.closest('button,input')) addToService({type:'song', songId: tr.dataset.song}); };
}
/* ===================== 🎨 Studio: design church graphics, saved as pictures in Media =====================
   A design is a list of elements (text, shapes, pictures, QR codes) on a background, drawn on a canvas.
   Saving draws it at full size and keeps the picture in Media, so it works as a background, cue, playlist picture or theme. */

