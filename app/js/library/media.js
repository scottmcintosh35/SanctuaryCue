"use strict";
/* --- library: media (1.46: folders, collections, categories, favourites, sorting, choosing several, the recycle bin) ---
   The cards show small pictures (info.js) that are made once and only looked at while a card is in sight; the files
   themselves are opened for a preview, or while the pointer is on a video. What is shown: ui.mediaF, ui.mediaFolder,
   ui.mediaCol, ui.mediaTag, ui.mediaCat, ui.mediaQ and ui.mediaSort. The rules are in model.js. --- */
const MEDIA_PAGE = 120, MEDIA_SEL = new Set();   // chosen cards and rows
const MEDIA_VIEW = {io: null, list: [], show: MEDIA_PAGE, key: '', last: '', uses: null, n: 0};
const mediaKinds = () => ui.mediaF === 'video' || ui.mediaF === 'image' ? 'media' : ui.mediaF === 'audio' ? 'audio' : ui.mediaF === 'youtube' ? 'youtube' : 'all';
const mediaAny = id => mediaItem(id) || audioItem(id);
const mediaEntries = () => [...db.media, ...db.audio];
const mediaFilterOff = () => { ui.mediaTag = ''; ui.mediaFolder = ''; ui.mediaCol = ''; ui.mediaCat = ''; };
const ML_TIP = 'Every word is looked for, in any order.\n“two words” together · -word leaves out\ntag:christmas  folder:easter  cat:loop  type:video\nis:favourite  is:new  is:recent  is:unused  is:missing\nsize>20mb  longer>3:00  shorter>1:00';
function renderMedia(){
  const f = ui.mediaF, all = mediaEntries(), folders = mlFolderTree(all, db.mediaFolders), tags = mediaTags(all), cats = [...new Set(all.map(m => m.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  if (ui.mediaFolder && !folders.some(x => x.path === ui.mediaFolder)) ui.mediaFolder = ''; if (ui.mediaCol && !db.mediaCols.some(c => c.id === ui.mediaCol)) ui.mediaCol = ''; if (ui.mediaTag && !tags.some(t => t[0] === ui.mediaTag)) ui.mediaTag = ''; if (ui.mediaCat && !cats.includes(ui.mediaCat)) ui.mediaCat = '';
  const yt = f === 'youtube', bin = f === 'bin', num = n => n ? ` <span class="muted">${n}</span>` : '';
  const kinds = [['all', 'All media', 0], ['video', '🎞 Videos', 0], ['image', '🖼 Images', 0], ['audio', '♪ Audio', db.audio.length], ['youtube', '▶ YouTube', db.youtube.length], ['fav', '★ Favourites', all.filter(m => m.fav).length], ['recent', '🕘 Recently used', 0], ['bin', '🗑 Recycle bin', db.mediaBin.length]];
  $('#libSide').innerHTML = `${bin ? '' : `<button class="acc" id="mAdd" style="width:100%">＋ Add ${yt ? 'a YouTube link' : f === 'audio' ? 'audio' : f === 'video' ? 'videos' : f === 'image' ? 'images' : 'images / videos / audio'}</button>`}<input type="file" id="mFile" accept="${f === 'audio' ? '' : 'image/*,video/*,.sancuemedia,'}audio/*,.wma,.aif,.aiff,.aifc,.ac3,.eac3,.amr,.ape,.wv,.mp2,.caf,.mka,.dts,.opus,.flac" multiple hidden>
    <input id="mQ" type="search" style="width:100%;margin-top:8px" placeholder="🔍 Search media" title="${esc(ML_TIP)}" value="${esc(ui.mediaQ)}">
    ${yt || bin ? '' : `<select id="mSort" style="width:100%;margin-top:6px" title="Order" aria-label="Order">${ML_SORTS.map(([k, n]) => `<option value="${k}" ${k === (ui.mediaSort || '') ? 'selected' : ''}>Order: ${n}</option>`).join('')}</select>`}
    <div class="side-h">Show</div><div class="side-l">${kinds.map(([k, n, c]) => `<div data-mf="${k}" class="${f === k ? 'sel' : ''}">${n}${num(c)}</div>`).join('')}</div>
    ${yt || bin ? '' : `<div class="side-h row"><span class="grow">Folders</span><button class="sm" id="mfNew" title="New folder">＋</button></div>
      <div class="side-l">${folders.map(x => `<div data-mfo="${esc(x.path)}" class="${ui.mediaFolder === x.path ? 'sel' : ''}" style="padding-left:${8 + x.depth * 12}px" title="${esc(x.path)}: drop media here to move it">📁 ${esc(x.name)}${num(x.count)}</div>`).join('') || '<p class="muted" style="margin:2px 0">None yet</p>'}</div>
      ${ui.mediaFolder ? '<div class="row"><button class="sm" id="mfRen">✎ Rename folder</button><button class="sm" id="mfDel" title="What is in it stays in Media">✕ Remove folder</button></div>' : ''}
      <div class="side-h row"><span class="grow">Collections</span><button class="sm" id="mcNew" title="New collection: media from anywhere that belongs together, such as a service or a season">＋</button></div>
      <div class="side-l">${db.mediaCols.map(c => `<div data-mco="${c.id}" class="${ui.mediaCol === c.id ? 'sel' : ''}">🗂 ${esc(c.name)}${num(c.ids.filter(mediaAny).length)}</div>`).join('') || '<p class="muted" style="margin:2px 0">None yet</p>'}</div>
      ${ui.mediaCol ? '<div class="row" style="flex-wrap:wrap"><button class="sm" id="mcRen">✎ Rename</button><button class="sm" id="mcExp" title="Save the collection as one file for another computer">⇪ Export…</button><button class="sm" id="mcDel" title="What is in it stays in Media">✕ Remove</button></div>' : ''}
      ${cats.length ? `<div class="side-h">Category</div><select id="mCat" style="width:100%"><option value="">All categories</option>${cats.map(c => `<option ${c === ui.mediaCat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
      ${tags.length ? `<div class="side-h">Tags</div><div class="side-l">${tags.map(([t, n]) => `<div data-mt="${esc(t)}" class="${ui.mediaTag === t ? 'sel' : ''}">🏷 ${esc(t)} <span class="muted">${n}</span></div>`).join('')}</div>` : ''}`}
    <div id="audSet"></div>
    ${yt || bin || f === 'audio' ? '' : `<button class="sm" id="stockBtn" style="width:100%;margin-top:8px" title="Backgrounds, video loops and seasonal pictures that come with SanctuaryCue, free to use">✦ Media packs…</button><button class="sm" id="dsBtn" style="width:100%;margin-top:8px" title="Design welcome slides, announcements, sermon series graphics and QR codes">🎨 Studio: design a graphic…</button><button class="sm" id="plNew" style="width:100%;margin-top:8px" title="A slideshow of pictures and videos that plays by itself, e.g. before the service or on the lobby screen">▶ New playlist…</button>`}
    ${yt ? '' : '<button class="sm" id="mClean" style="width:100%;margin-top:8px" title="Missing files, files that can’t be shown, duplicates, and what nothing uses">🧹 Check and clean up…</button>'}
    ${bin ? `<div class="side-h">Keep deleted media for</div><select id="mbDays" style="width:100%">${ML_BIN_DAYS.map(d => `<option value="${d}" ${d === db.settings.binDays ? 'selected' : ''}>${d ? d + ' days' : 'Until I delete it'}</option>`).join('')}</select><p class="muted">After that it is deleted for good, unless something still uses it.</p>` : ''}
    <p class="muted" ${f === 'audio' || yt || bin ? 'hidden' : ''}>Click a picture to show it on the screens. Drag it onto the schedule (or ＋) to make it a cue, onto a song to put it behind the words, or onto a folder. <b>L</b> sets the logo / brand mark.</p>`;
  const S = $('#libSide'), on = (id, fn) => { const b = $('#' + id); if (b) b.onclick = fn; };
  on('mAdd', async () => { if (!yt) return $('#mFile').click(); const u = await ask('Paste a YouTube link'); if (u) addYoutube(u); });
  if (yt) { $('#audSet').innerHTML = `${host && host.ytBrowse ? '<button id="ytBrowse" style="width:100%;margin-top:6px">Browse YouTube…</button>' : ''}
      <p class="muted">Paste a link (Ctrl+V works anywhere on this tab), or browse YouTube and choose <b>Add this video</b> at the top of that window. Videos play from YouTube, so you need an internet connection during the service.</p>`;
    on('ytBrowse', () => host.ytBrowse()); }
  $('#mFile').onchange = e => { const l = [...e.target.files]; e.target.value = ''; importFiles(l); };
  on('plNew', () => editPlaylist(null)); on('dsBtn', () => openStudio()); on('stockBtn', () => openMediaPacks()); on('mClean', () => openMediaCheck());
  $('#mQ').oninput = e => { ui.mediaQ = e.target.value; clearTimeout(renderMedia._t); if (db.media.length > 400) renderMedia._t = setTimeout(renderMediaGrid, 150); else renderMediaGrid(); };
  if ($('#mSort')) $('#mSort').onchange = e => { ui.mediaSort = e.target.value; renderMediaGrid(); };
  if ($('#mCat')) $('#mCat').onchange = e => { ui.mediaCat = e.target.value; renderMediaGrid(); };
  if ($('#mbDays')) $('#mbDays').onchange = e => { db.settings.binDays = +e.target.value; save(); renderMediaGrid(); };
  S.querySelectorAll('[data-mf]').forEach(d => d.onclick = () => { ui.mediaF = d.dataset.mf; mediaFilterOff(); renderMedia(); });
  S.querySelectorAll('[data-mt]').forEach(d => d.onclick = () => { ui.mediaTag = ui.mediaTag === d.dataset.mt ? '' : d.dataset.mt; renderMedia(); });
  S.querySelectorAll('[data-mco]').forEach(d => d.onclick = () => { ui.mediaCol = ui.mediaCol === d.dataset.mco ? '' : d.dataset.mco; renderMedia(); });
  S.querySelectorAll('[data-mfo]').forEach(d => { const ours = () => ui.drag && (ui.drag.t === 'media' || ui.drag.t === 'audio');
    d.onclick = () => { ui.mediaFolder = ui.mediaFolder === d.dataset.mfo ? '' : d.dataset.mfo; renderMedia(); };
    d.ondragover = e => { if (ours()) { e.preventDefault(); d.classList.add('bgover'); } }; d.ondragleave = () => d.classList.remove('bgover');
    d.ondrop = e => { if (!ours()) return; e.preventDefault(); e.stopPropagation(); mediaMove(MEDIA_SEL.has(ui.drag.id) ? [...MEDIA_SEL] : [ui.drag.id], d.dataset.mfo); }; });
  on('mfNew', async () => { const n = mlFolder(await ask('New folder (Christmas/2026 makes a folder in a folder)', ui.mediaFolder ? ui.mediaFolder + '/' : '') || ''); if (!n) return; if (!db.mediaFolders.includes(n)) db.mediaFolders.push(n); ui.mediaFolder = n; save(); renderMedia(); });
  on('mfRen', async () => { const o = ui.mediaFolder, n = mlFolder(await ask('Folder name', o) || ''); if (!n || n === o) return; mediaFolderMove(o, n); ui.mediaFolder = n; });
  on('mfDel', () => { const o = ui.mediaFolder, up = o.split('/').slice(0, -1).join('/'); ui.mediaFolder = up; mediaFolderMove(o, up); toast(`Folder removed: what was in it is ${up ? `in “${up}”` : 'still in Media'}`); });
  on('mcNew', async () => { const n = mlLine(await ask('New collection (e.g. Easter morning)') || '', ML_MAX.name); if (!n) return; const c = {id: uid(), name: n, ids: [...MEDIA_SEL]}; db.mediaCols.push(c); ui.mediaCol = c.id; save(); renderMedia(); if (!c.ids.length) toast('Choose media with the boxes on the cards, then “Collection…”'); });
  on('mcRen', async () => { const c = db.mediaCols.find(x => x.id === ui.mediaCol), n = c && mlLine(await ask('Collection name', c.name) || '', ML_MAX.name); if (n) { c.name = n; save(); renderMedia(); } });
  on('mcExp', () => { const c = db.mediaCols.find(x => x.id === ui.mediaCol); if (c) mediaExportUI(c.ids.filter(mediaAny), c.name, [c]); });
  on('mcDel', () => { const c = db.mediaCols.find(x => x.id === ui.mediaCol); if (!c || !confirm(`Remove the collection “${c.name}”? What is in it stays in Media.`)) return; db.mediaCols = db.mediaCols.filter(x => x !== c); ui.mediaCol = ''; save(); renderMedia(); });
  if (f === 'audio') audioSettingsHTML().then(h => { const A = $('#audSet'); if (!A || ui.tab !== 'media' || ui.mediaF !== 'audio') return; A.innerHTML = h;
    $('#audSink').onchange = async e => { db.settings.audioSink = e.target.value; save(); await applySink(); toast('Audio plays through ' + e.target.selectedOptions[0].textContent); };
    if ($('#ffPick')) $('#ffPick').onclick = async () => { const p = await host.ffmpegChoose(); toast(p ? 'FFmpeg ready: other audio formats will be converted on import' : 'FFmpeg not set'); renderMedia(); }; });
  renderMediaGrid();
}
// What the search and the choices at the side leave, in the order asked for: pictures and videos, and audio.
function mediaFound(){
  const f = ui.mediaF, q = mlQuery(ui.mediaQ), col = ui.mediaCol && db.mediaCols.find(c => c.id === ui.mediaCol), inCol = col && new Set(col.ids), U = MEDIA_VIEW.uses, since = Date.now() - 30 * 864e5;
  const ok = m => (f !== 'fav' || m.fav) && (f !== 'recent' || m.used > since) && (!ui.mediaTag || (m.tags || []).includes(ui.mediaTag)) && (!ui.mediaFolder || mlInFolder(m, ui.mediaFolder)) && (!inCol || inCol.has(m.id)) && (!ui.mediaCat || m.cat === ui.mediaCat)
    && mlMatch(q, m, {...mediaInfo(m.id), unused: !!U && !U.has(m.id)});
  const by = f === 'recent' && !ui.mediaSort ? 'used' : ui.mediaSort || '', sort = l => by || !col ? mlSort(l, by, mediaInfo) : l.sort((a, b) => col.ids.indexOf(a.id) - col.ids.indexOf(b.id));
  return {q, media: f === 'audio' || f === 'youtube' ? [] : sort(db.media.filter(m => (f !== 'video' && f !== 'image' || m.type === f) && ok(m))), audio: f === 'video' || f === 'image' || f === 'youtube' ? [] : sort(db.audio.filter(ok))};
}
const mediaFacts = m => { const x = mediaInfo(m.id); return [x.w && `${x.w} × ${x.h}`, (x.dur || m.dur) && fmtDur(x.dur || m.dur), mlSize(x.size)].filter(Boolean).join(' · '); };
function mediaCard(m){
  const x = mediaInfo(m.id), t = miThumb(m.id), n = esc(m.name);
  return `<div class="m ${MEDIA_SEL.has(m.id) ? 'picked' : ''}" data-id="${m.id}" draggable="true" data-newtype="media" data-newid="${m.id}"><div class="vis" data-src="${m.id}" ${t ? `style="background-image:url('${t}')"` : ''}></div>
      <input type="checkbox" class="mck" data-mck="${m.id}" ${MEDIA_SEL.has(m.id) ? 'checked' : ''} title="Choose" aria-label="Choose “${n}”"><span class="mdur" ${x.dur ? '' : 'hidden'}>${fmtDur(x.dur)}</span>
      <div class="cap"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${n}">${m.fav ? '★ ' : ''}${m.type === 'video' ? '🎞 ' : ''}${n}</span>
      <button class="sm" data-add="${m.id}" title="Add to schedule">＋</button><button class="sm" data-mview="${m.id}" title="Look at it here, with its details">🔍</button><button class="sm" data-medit="${m.id}" title="Name, folder, tags, replace the file">✎</button><button class="sm" data-logo="${m.id}" title="Use as logo and brand mark">L</button><button class="sm" data-del="${m.id}" title="Delete “${n}”">✕</button></div>
      ${(m.tags || []).length ? `<div class="tg">${m.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div>`;
}
const mediaMoreHTML = left => left > 0 ? `<div class="mmore" style="text-align:center;margin:10px"><button class="sm" data-mmore>Show ${Math.min(left, MEDIA_PAGE)} more (${left} not shown)</button></div>` : '';
function renderMediaGrid(){
  if (ui.tab !== 'media') return;
  const P = $('#libMain'), V = MEDIA_VIEW, turn = ++V.n; if (V.io) { V.io.disconnect(); V.io = null; } miUrlsDrop(); P.onclick = P.ondblclick = null;
  if (ui.mediaF === 'bin') { MEDIA_SEL.clear(); return renderMediaBin(P); }
  const words = mlQuery(ui.mediaQ);
  if (ui.mediaF === 'youtube') {
    MEDIA_SEL.clear(); const yts = db.youtube.filter(y => mlWords(words, [y.title, y.author])); $('#libCount').textContent = `${yts.length} video${yts.length === 1 ? '' : 's'}`;
    P.innerHTML = yts.length ? ytGridHTML(yts) : '<div class="empty">No YouTube videos yet. Click <b>＋ Add a YouTube link</b> and paste the address of a video.</div>';
    wireYtGrid(P); return; }
  // what is needed to answer (what nothing uses, sizes) is looked up first; the rest shows meanwhile
  const needs = words.is.includes('unused') ? 'uses' : words.size || words.dur || words.is.length || ['size', 'dur'].includes(ui.mediaSort) ? 'facts' : '';
  if (needs === 'uses' && !V.uses) mediaUseIndex().then(u => { V.uses = u; if (turn === V.n) renderMediaGrid(); }).catch(() => toast('What is used could not be checked just now')); else if (needs !== 'uses') V.uses = null;
  if (!MI.loaded) miLoad().then(() => { MI.loaded = true; if (turn === V.n) renderMediaGrid(); });
  else if (needs && mediaEntries().some(m => !mediaInfo(m.id).size && !mediaInfo(m.id).missing)) miAll(() => turn === V.n).then(done => { if (done && turn === V.n) renderMediaGrid(); });
  const {media: list, audio: auds} = mediaFound(), plain = words.plain && !ui.mediaTag && !ui.mediaFolder && !ui.mediaCol && !ui.mediaCat && ui.mediaF === 'all', yts = plain ? db.youtube.filter(y => mlWords(words, [y.title, y.author])) : [];
  { const seen = new Set([...list, ...auds].map(m => m.id)); for (const id of [...MEDIA_SEL]) if (!seen.has(id)) MEDIA_SEL.delete(id); }   // only what can be seen can be chosen
  const key = [ui.mediaF, ui.mediaQ, ui.mediaFolder, ui.mediaCol, ui.mediaTag, ui.mediaCat, ui.mediaSort].join('|'); if (V.key !== key) { V.key = key; V.show = MEDIA_PAGE; P.scrollTop = 0; } V.list = list; V.auds = auds;
  $('#libCount').textContent = ui.mediaF === 'audio' ? `${auds.length} audio file${auds.length === 1 ? '' : 's'}` : `${list.length} item${list.length === 1 ? '' : 's'}${auds.length ? ` · ${auds.length} audio` : ''}`;
  const some = db.media.length + db.audio.length, none = ui.mediaF === 'audio' && !db.audio.length ? 'No audio yet. Click <b>＋ Add audio</b>, or drop MP3, WAV, M4A, FLAC… files onto the window.' : !some ? 'No media yet. Add files, or drop them onto the window.' : ui.mediaF === 'recent' ? 'Nothing has been used in the last 30 days.' : ui.mediaF === 'fav' ? 'No favourites yet: ✎ on a card, or choose several and click ★.' : 'Nothing found.';
  P.innerHTML = `<div id="mBulk"></div>${list.length ? `<div class="media">${list.slice(0, V.show).map(mediaCard).join('')}</div>${mediaMoreHTML(list.length - V.show)}` : ''}
    ${ui.mediaTag ? `<p class="muted" style="margin:8px 4px">Showing media tagged <b>${esc(ui.mediaTag)}</b>. <a href="#" id="mtClear" style="color:var(--acc)">Show all</a></p>` : ''}
    ${list.length || auds.length || yts.length ? '' : `<div class="empty">${none}</div>`}
    ${auds.length ? `${ui.mediaF === 'audio' ? '' : '<div class="side-h" style="margin:14px 4px 4px">♪ Audio</div>'}${audioListHTML(auds)}` : ''}
    ${yts.length ? `<div class="side-h" style="margin:14px 4px 4px">▶ YouTube</div>${ytGridHTML(yts)}` : ''}`;
  V.io = new IntersectionObserver(es => { for (const e of es) { if (!e.isIntersecting) continue; V.io.unobserve(e.target); if (e.target.matches('.mmore')) mediaMore(P); else mediaFill(e.target); } }, {root: P, rootMargin: '300px'});
  wireAudioList(P); wireYtGrid(P); mediaWire(P); mediaBulkBar();
  if ($('#mtClear')) $('#mtClear').onclick = e => { e.preventDefault(); ui.mediaTag = ''; renderMedia(); };
  renderRightState();
}
function mediaMore(P){ const V = MEDIA_VIEW, b = P.querySelector('.mmore'), g = P.querySelector('.media'); if (!b || !g) return; const from = V.show; V.show += MEDIA_PAGE;
  g.insertAdjacentHTML('beforeend', V.list.slice(from, V.show).map(mediaCard).join('')); b.outerHTML = mediaMoreHTML(V.list.length - V.show); mediaWire(P); renderRightState(); }
// A card came into sight: its small picture, length and size, or that its file is missing or can't be shown.
async function mediaFill(card){
  const id = card.dataset.id, m = mediaItem(id); if (!m) return; const r = await miWant(id, m.type); if (!card.isConnected) return;
  if (r.missing) { if (card.querySelector('.miss')) return; const d = document.createElement('div'); d.className = 'miss';
    d.innerHTML = '<span>The file is missing</span><button class="sm">Replace file…</button>'; d.querySelector('button').onclick = e => { e.stopPropagation(); replaceMediaFile('media', id); }; card.prepend(d); return; }
  const v = card.querySelector('.vis'), t = miThumb(id); if (t) v.style.backgroundImage = `url("${t}")`; else if (r.bad) { v.classList.add('nopic'); v.textContent = '⚠ ' + (m.type === 'video' ? 'Can’t be played' : 'Can’t be shown'); v.title = `“${m.name}”: ${r.bad}.`; }
  const d = card.querySelector('.mdur'); if (d && r.dur) { d.textContent = fmtDur(r.dur); d.hidden = false; }
}
function mediaWire(P){
  const V = MEDIA_VIEW, on = (sel, fn) => P.querySelectorAll(sel).forEach(b => { if (!b.onclick) b.onclick = e => { e.stopPropagation(); fn(b, e); }; });
  P.querySelectorAll('.media .m').forEach(el => { if (el._w) return; el._w = 1; V.io.observe(el); const id = el.dataset.id, m = mediaItem(id), v = el.querySelector('.vis');
    v.setAttribute('aria-label', `Show “${m ? m.name : ''}” on the screens`); v.title = 'Click: show it on the screen by itself (click again, or go to any slide, to take it off). To put it behind a song, drag it onto the song. Ctrl+click chooses it.';
    v.onclick = e => { if (e.ctrlKey || e.shiftKey || MEDIA_SEL.size) return mediaPick(id, e.shiftKey); showMediaNow(id); };
    if (m && m.type === 'video') { let u = '';   // the video itself, only while the pointer is on it
      el.onmouseenter = async () => { clearTimeout(el._t); el._t = setTimeout(async () => { const b = await idb.get(id); if (!b || !el.matches(':hover') || v.firstChild) return; u = URL.createObjectURL(b); const x = document.createElement('video'); x.muted = x.loop = true; x.src = u; v.append(x); x.play().catch(() => {}); }, 250); };
      el.onmouseleave = () => { clearTimeout(el._t); const x = v.querySelector('video'); if (x) { x.removeAttribute('src'); x.load(); x.remove(); } if (u) { URL.revokeObjectURL(u); u = ''; } }; } });
  const more = P.querySelector('.mmore'); if (more) V.io.observe(more); on('[data-mmore]', () => mediaMore(P));
  P.querySelectorAll('[data-mck]').forEach(b => { if (!b.onclick) b.onclick = e => { e.stopPropagation(); mediaPick(b.dataset.mck, e.shiftKey, b.checked); }; });
  on('[data-medit]', b => editMediaInfo(b.dataset.medit)); on('[data-mview]', b => mediaPreview(b.dataset.mview)); on('[data-add]', b => addToService({type: 'media', mediaId: b.dataset.add}));
  on('[data-logo]', b => { db.settings.logoMediaId = b.dataset.logo; save(); toast('Logo set: F4 shows the logo screen, F6 the corner brand mark'); broadcast(); });
  on('[data-del]', b => mediaDelete([b.dataset.del]));
}
/* ---- choosing several ---- */
function mediaPick(id, range, on = !MEDIA_SEL.has(id)){
  const ids = [...MEDIA_VIEW.list, ...(MEDIA_VIEW.auds || [])].map(m => m.id), a = ids.indexOf(MEDIA_VIEW.last), b = ids.indexOf(id);
  for (const x of range && a >= 0 && b >= 0 ? ids.slice(Math.min(a, b), Math.max(a, b) + 1) : [id]) if (on) MEDIA_SEL.add(x); else MEDIA_SEL.delete(x);
  MEDIA_VIEW.last = id; mediaShowPicks();
}
function mediaShowPicks(){ const P = $('#libMain'); P.querySelectorAll('[data-mck]').forEach(c => { const y = MEDIA_SEL.has(c.dataset.mck); c.checked = y; c.closest('.m,tr').classList.toggle('picked', y); }); mediaBulkBar(); }
function mediaBulkBar(){
  const B = $('#mBulk'); if (!B) return; const n = MEDIA_SEL.size; if (!n) { B.innerHTML = ''; return; } const ids = [...MEDIA_SEL], ms = ids.map(mediaAny).filter(Boolean), fav = ms.every(m => m.fav);
  B.innerHTML = `<div class="mlbar row" role="toolbar" aria-label="For what is chosen"><b>${n} chosen</b><button class="sm" data-b="add" title="Add to schedule">＋ Schedule</button><button class="sm" data-b="tags">🏷 Tags…</button><button class="sm" data-b="folder">📁 Folder…</button><button class="sm" data-b="cat">Category…</button><button class="sm" data-b="col">🗂 Collection…</button><button class="sm" data-b="fav">${fav ? '☆ Not favourites' : '★ Favourites'}</button>
    ${ui.mediaCol ? '<button class="sm" data-b="out">Take out of the collection</button>' : ''}<button class="sm" data-b="exp">⇪ Export…</button><button class="sm" data-b="del">✕ Delete</button><span class="grow"></span><button class="sm" data-b="all">Choose all</button><button class="sm" data-b="none">None</button></div>`;
  const done = () => { save(); renderMedia(); }, acts = {
    add: () => { for (const id of ids) addToService(mediaItem(id) ? {type: 'media', mediaId: id} : {type: 'audio', audioId: id}); toast(`${n} added to the schedule`); }, tags: () => mediaBulkTags(ids),
    folder: async () => { const f = await mediaAsk('Move to a folder', 'Folder (Christmas/2026 makes a folder in a folder; empty: no folder)', ms.every(m => m.folder === ms[0].folder) ? ms[0].folder || '' : '', mlFolderTree(mediaEntries(), db.mediaFolders).map(x => x.path)); if (f !== null) mediaMove(ids, f); },
    cat: async () => { const c = await mediaAsk('Category', 'What are they? (empty: no category)', ms.every(m => m.cat === ms[0].cat) ? ms[0].cat || '' : '', mediaCats()); if (c === null) return; for (const m of ms) { m.cat = c; mlCleanEntry(m); } done(); },
    col: async () => { const c = mlLine(await mediaAsk('Add to a collection', 'Collection (a new name makes a new one)', '', db.mediaCols.map(x => x.name)) || '', ML_MAX.name); if (!c) return; let x = db.mediaCols.find(y => y.name.toLowerCase() === c.toLowerCase()); if (!x) db.mediaCols.push(x = {id: uid(), name: c, ids: []}); x.ids = [...new Set([...x.ids, ...ids])]; done(); toast(`${n} in “${x.name}”`); },
    out: () => { const c = db.mediaCols.find(x => x.id === ui.mediaCol); if (c) { c.ids = c.ids.filter(x => !MEDIA_SEL.has(x)); done(); } }, fav: () => { for (const m of ms) { m.fav = !fav; mlCleanEntry(m); } done(); },
    exp: () => mediaExportUI(ids, ''), del: () => mediaDelete(ids), all: () => { for (const m of [...MEDIA_VIEW.list, ...MEDIA_VIEW.auds]) MEDIA_SEL.add(m.id); mediaShowPicks(); }, none: () => { MEDIA_SEL.clear(); mediaShowPicks(); } };
  B.querySelectorAll('[data-b]').forEach(b => b.onclick = () => acts[b.dataset.b]());
}
