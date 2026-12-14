"use strict";
/* --- SongSelect (CCLI): the real site in its own window; lyric downloads land in the library --- */
function renderSongSelect(){
  const recent = db.songs.filter(s => s.source === 'songselect').sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0)).slice(0, 12);
  $('#libCount').textContent = `${recent.length ? db.songs.filter(s => s.source === 'songselect').length + ' from SongSelect' : ''}`;
  $('#libMain').innerHTML = `<div class="ssbox">
    <h2>SongSelect <span class="muted">by CCLI</span></h2>
    ${host && host.songselectBrowser ? `<p>Search SongSelect and download lyrics straight into your SanctuaryCue library.</p>
    <ol><li>Click <b>Open SongSelect in my web browser</b> and sign in with your CCLI account there.</li>
      <li>Find a song and choose <b>Download → Lyrics</b>. When the file lands in your Downloads folder it is added to your Songs library within a second or two.</li></ol>
    <div class="row"><button class="acc" id="ssBrowser">☁ Open SongSelect in my web browser</button></div>
    <p id="ssWatch" class="ssw">${ssWatchText()}</p>
    <p class="muted">Needs a SongSelect subscription with lyrics downloads. You sign in on CCLI's own site; SanctuaryCue never sees your password. Only SongSelect lyrics files (.txt / .usr) are picked up; chord sheets and other downloads are left alone. Missed one? Use <b>Import</b> on the file.</p>
    <details class="muted"><summary>Already signed in inside SanctuaryCue?</summary><p>If you signed in to SongSelect inside SanctuaryCue before CCLI added its robot check, you can still use the built-in window: lyrics you download there go straight into your library.</p>
      <div class="row"><button id="ssOpen">Open SongSelect inside SanctuaryCue</button><button id="ssOut" title="Forget the SongSelect sign-in inside SanctuaryCue">Sign out</button></div></details>`
    : '<p>SongSelect sign-in works in the SanctuaryCue desktop app. Here you can still import downloaded SongSelect .txt / .usr files with Import.</p>'}
    ${recent.length ? `<div class="side-h" style="margin-top:16px">Recently imported</div><table class="lt"><tbody>${recent.map(s => `<tr data-song="${s.id}" draggable="true" data-newtype="song" data-newid="${s.id}"><td>${esc(s.title)}</td><td class="muted">${esc(s.author)}</td><td class="muted" style="width:90px">${esc(s.ccli)}</td>
      <td style="width:110px;text-align:right"><button class="sm" data-add="${s.id}">＋</button> <button class="sm" data-edit="${s.id}">Edit</button></td></tr>`).join('')}</tbody></table>` : ''}</div>`;
  if ($('#ssOpen')) $('#ssOpen').onclick = () => host.songselectOpen();
  if ($('#ssBrowser')) $('#ssBrowser').onclick = async () => { const w = await host.songselectBrowser(); ssWatchSet(w);
    if (w && w.error) toast('Could not watch your Downloads folder: ' + w.error + '. Use Import on the downloaded file.'); else toast('SongSelect opened in your web browser. Lyrics you download there will come in here.'); };
  if ($('#ssOut')) $('#ssOut').onclick = async () => { if (!confirm('Sign out of SongSelect on this computer? Songs you already imported stay in your library.')) return; await host.songselectSignOut(); toast('Signed out of SongSelect'); };
  const M = $('#libMain');
  M.querySelectorAll('[data-song]').forEach(tr => { tr.onclick = e => { if (e.target.tagName !== 'BUTTON') previewSong(tr.dataset.song); }; });
  M.querySelectorAll('[data-add]').forEach(b => b.onclick = () => addToService({type:'song', songId: b.dataset.add}));
  M.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editSong(b.dataset.edit));
}
let SS_WATCH = null;
function ssWatchText(){ return SS_WATCH && !SS_WATCH.error ? `● Watching <code>${esc(SS_WATCH.folder)}</code> for SongSelect lyrics until ${new Date(SS_WATCH.until).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}.` : ''; }
function ssWatchSet(w){ SS_WATCH = w; const e = $('#ssWatch'); if (e) e.innerHTML = ssWatchText(); }
function songselectImport(f){
  if (!f || f.error || !f.text) return toast(`SongSelect download failed${f && f.error ? ': ' + f.error : ''}`);
  const s = parseSongFile(f.text, f.name);
  if (!s.text.trim()) return toast(`“${f.name}” has no lyrics to import`);
  Object.assign(s, {source: 'songselect', importedAt: Date.now()});
  const old = s.ccli && db.songs.find(x => x.ccli === s.ccli);
  if (old) { Object.assign(old, {title: s.title, author: s.author, copyright: s.copyright, text: s.text, source: 'songselect', importedAt: s.importedAt}); }
  else db.songs.push(s);
  save(); if (ui.tab === 'songs') renderSongs(); refreshLive();
  toast(old ? `Updated “${s.title}” from SongSelect` : `Added “${s.title}” to your library from SongSelect`);
}
