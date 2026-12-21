"use strict";
/* --- library: media --- */
function renderMedia(){
  $('#libSide').innerHTML = `<button class="acc" id="mAdd" style="width:100%">＋ Add ${ui.mediaF === 'youtube' ? 'a YouTube link' : ui.mediaF === 'audio' ? 'audio' : ui.mediaF === 'all' ? 'images / videos / audio' : ui.mediaF === 'video' ? 'videos' : 'images'}</button><input type="file" id="mFile" accept="${ui.mediaF === 'audio' ? '' : 'image/*,video/*,'}audio/*,.wma,.aif,.aiff,.aifc,.ac3,.eac3,.amr,.ape,.wv,.mp2,.caf,.mka,.dts,.opus,.flac" multiple hidden>
    <input id="mQ" style="width:100%;margin-top:8px" placeholder="🔍 Search media" value="${esc(ui.mediaQ)}">
    <div class="side-h">Show</div><div class="side-l">${[['all','All media'],['video','Videos'],['image','Images'],['audio','♪ Audio'],['youtube','▶ YouTube']].map(([k, n]) => `<div data-mf="${k}" class="${ui.mediaF === k ? 'sel' : ''}">${n}${k === 'audio' && db.audio.length ? ` <span class="muted">${db.audio.length}</span>` : ''}${k === 'youtube' && db.youtube.length ? ` <span class="muted">${db.youtube.length}</span>` : ''}</div>`).join('')}</div>
    ${ui.mediaF !== 'audio' && ui.mediaF !== 'youtube' && mediaTags().length ? `<div class="side-h">Tags</div><div class="side-l">${mediaTags().map(([t, n]) => `<div data-mt="${esc(t)}" class="${ui.mediaTag === t ? 'sel' : ''}">🏷 ${esc(t)} <span class="muted">${n}</span></div>`).join('')}</div>` : ''}
    <div id="audSet"></div>
    ${host && host.stockList && ui.mediaF !== 'audio' && ui.mediaF !== 'youtube' ? '<button class="sm" id="stockBtn" style="width:100%;margin-top:8px" title="The backgrounds and video loops that come with SanctuaryCue">✦ Add the free backgrounds</button>' : ''}
    ${ui.mediaF !== 'audio' && ui.mediaF !== 'youtube' ? '<button class="sm" id="dsBtn" style="width:100%;margin-top:8px" title="Design welcome slides, announcements, sermon series graphics and QR codes">🎨 Studio: design a graphic…</button><button class="sm" id="plNew" style="width:100%;margin-top:8px" title="A slideshow of pictures and videos that plays by itself, e.g. before the service or on the lobby screen">▶ New playlist…</button>' : ''}
    <p class="muted" ${ui.mediaF === 'audio' || ui.mediaF === 'youtube' ? 'hidden' : ''}>Click a thumbnail to make it the live background. Drag onto the schedule (or ＋) to make it a cue. <b>L</b> sets the logo / brand mark. Themes can use media as their background too.</p>`;
  $('#mAdd').onclick = async () => { if (ui.mediaF !== 'youtube') return $('#mFile').click(); const u = await ask('Paste a YouTube link'); if (u) addYoutube(u); };
  if (ui.mediaF === 'youtube') { $('#audSet').innerHTML = `${host && host.ytBrowse ? '<button id="ytBrowse" style="width:100%;margin-top:6px">Browse YouTube…</button>' : ''}
      <p class="muted">Paste a link (Ctrl+V works anywhere on this tab), or browse YouTube and choose <b>Add this video</b> at the top of that window. Videos play from YouTube, so you need an internet connection during the service.</p>`;
    if ($('#ytBrowse')) $('#ytBrowse').onclick = () => host.ytBrowse(); }
  $('#mFile').onchange = e => importFiles(e.target.files);
  if ($('#plNew')) $('#plNew').onclick = () => editPlaylist(null);
  if ($('#dsBtn')) $('#dsBtn').onclick = () => openStudio();
  $('#mQ').oninput = e => { ui.mediaQ = e.target.value; renderMediaGrid(); };
  if ($('#stockBtn')) $('#stockBtn').onclick = () => importStock(true);
  $('#libSide').querySelectorAll('[data-mf]').forEach(d => d.onclick = () => { ui.mediaF = d.dataset.mf; ui.mediaTag = ''; renderMedia(); });
  $('#libSide').querySelectorAll('[data-mt]').forEach(d => d.onclick = () => { ui.mediaTag = ui.mediaTag === d.dataset.mt ? '' : d.dataset.mt; if (ui.mediaTag && ui.mediaF !== 'video' && ui.mediaF !== 'image') ui.mediaF = 'all'; renderMedia(); });
  if (ui.mediaF === 'audio') audioSettingsHTML().then(h => { const S = $('#audSet'); if (!S || ui.tab !== 'media' || ui.mediaF !== 'audio') return; S.innerHTML = h;
    $('#audSink').onchange = async e => { db.settings.audioSink = e.target.value; save(); await applySink(); toast('Audio plays through ' + e.target.selectedOptions[0].textContent); };
    if ($('#ffPick')) $('#ffPick').onclick = async () => { const p = await host.ffmpegChoose(); toast(p ? 'FFmpeg ready: other audio formats will be converted on import' : 'FFmpeg not set'); renderMedia(); }; });
  renderMediaGrid();
}
function renderMediaGrid(){
  if (ui.tab !== 'media') return;
  const q = ui.mediaQ.trim().toLowerCase();
  const P = $('#libMain');
  const auds = db.audio.filter(a => (ui.mediaF === 'all' || ui.mediaF === 'audio') && (!q || a.name.toLowerCase().includes(q) || (a.file || '').toLowerCase().includes(q)));
  if (ui.mediaF === 'audio') {
    $('#libCount').textContent = `${auds.length} audio file${auds.length === 1 ? '' : 's'}`;
    P.innerHTML = auds.length ? audioListHTML(auds) : '<div class="empty">No audio yet. Click <b>＋ Add audio</b>, or drop MP3, WAV, M4A, FLAC… files onto the window.</div>';
    wireAudioList(P); renderRightState(); return;
  }
  const yts = db.youtube.filter(y => (ui.mediaF === 'all' || ui.mediaF === 'youtube') && (!q || y.title.toLowerCase().includes(q) || (y.author || '').toLowerCase().includes(q)));
  if (ui.mediaF === 'youtube') {
    $('#libCount').textContent = `${yts.length} video${yts.length === 1 ? '' : 's'}`;
    P.innerHTML = yts.length ? ytGridHTML(yts) : '<div class="empty">No YouTube videos yet. Click <b>＋ Add a YouTube link</b> and paste the address of a video.</div>';
    wireYtGrid(P); return;
  }
  const list = db.media.filter(m => (ui.mediaF === 'all' || m.type === ui.mediaF) && (!ui.mediaTag || (m.tags || []).includes(ui.mediaTag))
    && (!q || m.name.toLowerCase().includes(q) || (m.tags || []).some(t => t.toLowerCase().includes(q))));
  $('#libCount').textContent = `${list.length} item${list.length === 1 ? '' : 's'}${auds.length ? ` · ${auds.length} audio` : ''}`;
  P.innerHTML = `<div class="media">${list.map(m => `<div class="m" data-id="${m.id}" draggable="true" data-newtype="media" data-newid="${m.id}">${m.type === 'video' ? `<video muted loop preload="metadata" data-src="${m.id}"></video>` : `<div class="vis" data-src="${m.id}"></div>`}
      <div class="cap"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(m.name)}">${m.type === 'video' ? '🎞 ' : ''}${esc(m.name)}</span>
      <button class="sm" data-add="${m.id}" title="Add to schedule">＋</button><button class="sm" data-medit="${m.id}" title="Name, tags, replace the file">✎</button><button class="sm" data-logo="${m.id}" title="Use as logo and brand mark">L</button><button class="sm" data-del="${m.id}">✕</button></div>
      ${(m.tags || []).length ? `<div class="tg">${m.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div>`).join('')}</div>
    ${ui.mediaTag ? `<p class="muted" style="margin:8px 4px">Showing pictures and videos tagged <b>${esc(ui.mediaTag)}</b>. <a href="#" id="mtClear" style="color:var(--acc)">Show all</a></p>` : ''}
    ${list.length || auds.length ? '' : '<div class="empty">No media yet. Add files, or drop them onto the window.</div>'}
    ${auds.length ? `<div class="side-h" style="margin:14px 4px 4px">♪ Audio</div>${audioListHTML(auds)}` : ''}
    ${yts.length ? `<div class="side-h" style="margin:14px 4px 4px">▶ YouTube</div>${ytGridHTML(yts)}` : ''}`;
  wireAudioList(P); wireYtGrid(P);
  P.querySelectorAll('[data-medit]').forEach(b => b.onclick = e => { e.stopPropagation(); editMediaInfo(b.dataset.medit); });
  if ($('#mtClear')) $('#mtClear').onclick = e => { e.preventDefault(); ui.mediaTag = ''; renderMedia(); };
  P.querySelectorAll('[data-src]').forEach(async el => { const u = await opMediaURL(el.dataset.src);
    if (!u) { const card = el.closest('.m'); if (card && !card.querySelector('.miss')) { const d = document.createElement('div'); d.className = 'miss';
      d.innerHTML = '<span>The file is missing</span><button class="sm">Replace file…</button>'; d.querySelector('button').onclick = e => { e.stopPropagation(); replaceMediaFile('media', card.dataset.id); }; card.prepend(d); } return; } if (el.tagName === 'VIDEO') { el.src = u; el.onmouseenter = () => el.play(); el.onmouseleave = () => el.pause(); } else el.style.backgroundImage = `url("${u}")`; });
  P.querySelectorAll('.m').forEach(el => { const v = el.querySelector('[data-src]'); v.title = 'Click: show it on the screen by itself (click again, or go to any slide, to take it off). To put it behind a song, drag it onto the song.'; v.onclick = () => showMediaNow(el.dataset.id); });
  P.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addToService({type:'media', mediaId: b.dataset.add}));
  P.querySelectorAll('[data-logo]').forEach(b => b.onclick = () => { db.settings.logoMediaId = b.dataset.logo; save(); toast('Logo set: F4 shows the logo screen, F6 the corner brand mark'); broadcast(); });
  P.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const id = b.dataset.del, users = pdMediaUsers(id); if (!confirm('Remove this media file from SanctuaryCue?' + (users.length ? `\n\nIt is used in ${users.length === 1 ? 'a designed presentation' : users.length + ' designed presentations'}: ${users.slice(0, 5).map(p => p.title).join(', ')}${users.length > 5 ? '…' : ''}. There it will show as missing.` : ''))) return;
    await idb.del(id); db.media = db.media.filter(m => m.id !== id); db.services.forEach(s => { s.items = s.items.filter(i => i.mediaId !== id); s.items.forEach(i => { if (i.bgMediaId === id) delete i.bgMediaId; }); });
    if (db.settings.logoMediaId === id) db.settings.logoMediaId = '';
    db.themes.forEach(t => { if (t.bg && t.bg.mediaId === id) t.bg = {kind:'none'}; });
    save(); renderMedia(); renderService(); });
  renderRightState();
}

