"use strict";
/* --- the library's other sections (1.46): choosing several songs or presentations, folders and tags for every
   presentation, songs that come in twice, and checking the library. Searching works as in Media (model.js mlQuery). --- */
const SONG_SEL = new Set(), PRES_SEL = new Set();
const songTags = l => mediaTags(l), slSplit = s => mlTags(String(s || '').split(','));
function selBar(el, n, buttons, acts){ if (!el) return; if (!n) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="mlbar row" role="toolbar" aria-label="For what is chosen"><b>${n} chosen</b>${buttons.filter(Boolean).map(([k, t, tip]) => `<button class="sm" data-b="${k}" ${tip ? `title="${esc(tip)}"` : ''}>${t}</button>`).join('')}<span class="grow"></span><button class="sm" data-b="all">Choose all</button><button class="sm" data-b="none">None</button></div>`;
  el.querySelectorAll('[data-b]').forEach(b => b.onclick = () => acts[b.dataset.b]()); }
/* ---- songs ---- */
let songShown = [];   // the ids in the table now, all pages
function songPick(id, on, range){ const a = songShown.indexOf(songPick.last), b = songShown.indexOf(id); for (const x of range && a >= 0 && b >= 0 ? songShown.slice(Math.min(a, b), Math.max(a, b) + 1) : [id]) if (on) SONG_SEL.add(x); else SONG_SEL.delete(x); songPick.last = id; songPicks(); }
function songPicks(){ document.querySelectorAll('#libMain [data-sck]').forEach(c => { c.checked = SONG_SEL.has(c.dataset.sck); c.closest('tr').classList.toggle('picked', c.checked); }); songBar(); }
function songBar(){
  const ids = [...SONG_SEL], ss = ids.map(song).filter(Boolean), fav = ss.length && ss.every(s => s.fav), done = () => { save(); renderSongs(); };
  selBar($('#sBulk'), ss.length, [['add', '＋ Schedule', 'Add to schedule'], ['tags', '🏷 Tags…'], ['fav', fav ? '☆ Not favourites' : '★ Favourites'], ['theme', '🎨 Theme…'], ['exp', '⇪ Export…', 'As a file for another computer with SanctuaryCue'], ['del', '✕ Delete']], {
    add: () => { for (const s of ss) addToService({type: 'song', songId: s.id}); toast(`${mlPlural(ss.length, 'song')} added to the schedule`); }, tags: () => bulkTags(ss, 'song', done), fav: () => { for (const s of ss) if (fav) delete s.fav; else s.fav = true; done(); },
    theme: () => { const m = modal(`Theme for ${mlPlural(ss.length, 'song')}`, `<label for="btTh">Theme</label><select id="btTh" style="width:100%"><option value="">The usual one</option>${db.themes.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select>`, () => { const v = $('#btTh', m).value; for (const s of ss) s.themeId = v; done(); renderSlides(); }); },
    exp: () => songsExport(ss), del: () => songsDelete(ss), all: () => { for (const id of songShown) SONG_SEL.add(id); songPicks(); }, none: () => { SONG_SEL.clear(); songPicks(); } });
}
function bulkTags(list, word, done){
  const n = new Map(); for (const x of list) for (const t of x.tags || []) n.set(t, (n.get(t) || 0) + 1);
  const m = modal(`Tags for ${mlPlural(list.length, word)}`, `<label for="btAdd">Add these tags <span class="muted">(separate with commas)</span></label><input id="btAdd" style="width:100%" placeholder="e.g. Christmas, opening">
    ${n.size ? `<div style="margin-top:12px"><b style="font-size:12px">On them now</b> <span class="muted">(take the tick away to remove one from all of them)</span><div class="row" style="flex-wrap:wrap;gap:4px 14px;margin-top:4px">${[...n].map(([t, k]) => `<label class="chk"><input type="checkbox" data-bt="${esc(t)}" checked> ${esc(t)}${k < list.length ? ` <span class="muted">on ${k}</span>` : ''}</label>`).join('')}</div></div>` : ''}`,
    () => { const add = slSplit($('#btAdd', m).value), off = new Set([...m.querySelectorAll('[data-bt]')].filter(x => !x.checked).map(x => x.dataset.bt)); for (const x of list) { x.tags = (word === 'song' ? mlTags : pdTags)([...(x.tags || []).filter(t => !off.has(t)), ...add]); if (!x.tags.length && word === 'song') delete x.tags; } done(); });
}
function songsDelete(ss){
  const ids = new Set(ss.map(s => s.id)), used = db.services.filter(s => s.items.some(i => ids.has(i.songId))); if (!confirm(`Delete ${ss.length === 1 ? `“${ss[0].title}”` : `${ss.length} songs`}?${used.length ? `\n\n⚠ In ${mlPlural(used.length, 'schedule')}: ${used.slice(0, 5).map(s => `“${s.name}”`).join(', ')}${used.length > 5 ? '…' : ''}. They are taken out of there too.` : ''}\n\nCtrl+Z brings them back until you close SanctuaryCue.`)) return;
  db.songs = db.songs.filter(s => !ids.has(s.id)); for (const s of db.services) s.items = s.items.filter(i => !ids.has(i.songId)); SONG_SEL.clear(); if (ui.preview && ids.has(ui.preview.songId)) { ui.preview = null; ui.selItemId = null; } UNDO.t = 0; save(); renderSongs(); renderService(); renderSlides(); toast(`${mlPlural(ss.length, 'song')} deleted`);
}
const SONGS_FILE = 'sanctuarycue-songs';
const songsExport = ss => saveFileAs(`${ss.length === 1 ? mlLine(ss[0].title, 60) || 'Song' : ss.length + ' songs'}.json`.replace(/[\\/:*?"<>|]/g, '_'), new Blob([JSON.stringify({format: SONGS_FILE, version: 1, songs: ss}, null, 1)], {type: 'application/json'}));
const songClean = s => ({id: typeof s.id === 'string' && ML_ID.test(s.id) ? s.id : uid(), title: mlLine(s.title, 300) || 'Song', author: mlLine(s.author, 300), copyright: mlLine(s.copyright, 500), ccli: mlLine(s.ccli, 20), themeId: typeof s.themeId === 'string' && db.themes.some(t => t.id === s.themeId) ? s.themeId : '', lines: ['string', 'number'].includes(typeof s.lines) ? s.lines : '', text: typeof s.text === 'string' ? s.text.slice(0, 200000) : '',
  arrangements: (Array.isArray(s.arrangements) ? s.arrangements : []).filter(a => a && Array.isArray(a.order)).slice(0, 50).map(a => ({id: uid(), name: mlLine(a.name, 80), order: a.order.map(x => mlLine(x, 80)).slice(0, 200)})), ...Object.fromEntries(['number', 'key', 'tempo', 'timeSig', 'source'].filter(k => ['string', 'number'].includes(typeof s[k])).map(k => [k, typeof s[k] === 'number' ? s[k] : mlLine(s[k], 80)])), ...(mlTags(s.tags).length ? {tags: mlTags(s.tags)} : {}), ...(s.fav === true ? {fav: true} : {})});
// Songs that come in: those here already are not added again; for the same title with other words it asks once.
async function songsAdd(list){
  const p = songsPlan(list, db.songs), n = {added: 0, same: p.same.length, replaced: 0, kept: 0}, put = s => { if (song(s.id)) s.id = uid(); db.songs.push(s); n.added++; }; p.add.forEach(put);
  if (p.clash.length) { const how = await new Promise(res => { let v = 'skip'; const m = modal(p.clash.length === 1 ? 'This song is in the library already' : 'Some songs are in the library already', `<p style="margin-top:0">${p.clash.length === 1 ? 'This one has' : `${p.clash.length} have`} the title of a song here, but not the same words:</p><ul style="max-height:26vh;overflow:auto">${p.clash.slice(0, 40).map(c => `<li>${esc(c.new.title)}${c.new.author ? ` <span class="muted">${esc(c.new.author)}</span>` : ''}</li>`).join('')}${p.clash.length > 40 ? `<li>and ${p.clash.length - 40} more</li>` : ''}</ul>
      ${[['both', 'Keep both: the new ones are added with “(imported)” after the title'], ['new', 'Use the new words: schedules that have the song show them'], ['skip', 'Keep the ones here, and leave the new ones out']].map(([k, t], i) => `<label class="chk" style="margin:6px 0"><input type="radio" name="scH" value="${k}" ${i ? '' : 'checked'}> ${t}</label>`).join('')}`, () => { v = m.querySelector('[name=scH]:checked').value; }, 'Go on'); onModalClosed(m, () => res(v)); });
    for (const c of p.clash) { if (how === 'both') put({...c.new, id: uid(), title: `${c.new.title} (imported)`}); else if (how === 'new') { const id = c.here.id, keep = {themeId: c.here.themeId, tags: c.here.tags, fav: c.here.fav, number: c.here.number, bg: c.here.bg, fmt: c.here.fmt}; Object.assign(c.here, c.new, {id}); for (const [k, v] of Object.entries(keep)) if (v) c.here[k] = v; n.replaced++; } else n.kept++; } }
  return n;
}
/* ---- presentations ---- */
function presPick(id, on, range){ const l = [...document.querySelectorAll('#libMain [data-pck]')].map(x => x.dataset.pck), a = l.indexOf(presPick.last), b = l.indexOf(id); for (const x of range && a >= 0 && b >= 0 ? l.slice(Math.min(a, b), Math.max(a, b) + 1) : [id]) if (on) PRES_SEL.add(x); else PRES_SEL.delete(x); presPick.last = id; presPicks(); }
function presPicks(){ document.querySelectorAll('#libMain [data-pck]').forEach(c => { c.checked = PRES_SEL.has(c.dataset.pck); c.closest('.card2').classList.toggle('picked', c.checked); }); presBar(); }
const presFolders = () => mlFolderTree(db.presentations);
function presMove(ps, f){ f = mlFolder(f).slice(0, 60); for (const p of ps) if (f || p.kind === 'visual') p.folder = f; else delete p.folder; save(); renderPres(); }
function presBar(){
  const ps = [...PRES_SEL].map(pres).filter(Boolean), fav = ps.length && ps.every(p => p.fav);
  selBar($('#pBulk'), ps.length, [['add', '＋ Schedule', 'Add to schedule'], ['tags', '🏷 Tags…'], ['folder', '📁 Folder…'], ['fav', fav ? '☆ Not favourites' : '★ Favourites'], ['del', '✕ Remove']], {
    add: () => { for (const p of ps) addToService({type: 'presentation', presId: p.id}); toast(`${mlPlural(ps.length, 'presentation')} added to the schedule`); }, tags: () => bulkTags(ps, 'presentation', () => { save(); renderPres(); }),
    folder: async () => { const f = await mediaAsk('Folder', 'Folder (Sermons/2026 makes a folder in a folder; empty: no folder)', ps.every(p => p.folder === ps[0].folder) ? ps[0].folder || '' : '', presFolders().map(x => x.path)); if (f !== null) presMove(ps, f); }, fav: () => { for (const p of ps) p.fav = !fav; save(); renderPresGrid(); },
    del: () => presDelete(ps), all: () => { document.querySelectorAll('#libMain [data-pck]').forEach(c => PRES_SEL.add(c.dataset.pck)); presPicks(); }, none: () => { PRES_SEL.clear(); presPicks(); } });
}
async function presDelete(ps){
  const ids = new Set(ps.map(p => p.id)), used = db.services.filter(s => s.items.some(i => ids.has(i.presId)));
  if (!confirm(`Remove ${ps.length === 1 ? `“${ps[0].title}”` : `${ps.length} presentations`} from SanctuaryCue?${used.length ? `\n\n⚠ In ${mlPlural(used.length, 'schedule')}: ${used.slice(0, 5).map(s => `“${s.name}”`).join(', ')}${used.length > 5 ? '…' : ''}. ${ps.length === 1 ? 'It is' : 'They are'} taken out of there too.` : ''}`)) return;
  for (const p of ps) await deletePres(p, true); PRES_SEL.clear(); renderPres(); toast(`${mlPlural(ps.length, 'presentation')} removed`);
}
// ⋯ on a words-only or PowerPoint presentation (designed ones have their own: pdCardMenu)
function presMenu(id){
  const p = pres(id); if (!p) return; const m = modal(p.title, `<div class="ldBtnGrid" style="grid-template-columns:1fr"><button data-a="fav">${p.fav ? '☆ Not a favourite' : '★ Favourite'}</button><button data-a="ren">✎ Rename…</button><button data-a="tags">🏷 Tags…</button><button data-a="folder">📁 Folder…</button><button data-a="conv">✦ Make a designed copy</button><button data-a="del">✕ Remove…</button></div>
    ${p.folder || (p.tags || []).length || p.usedAt ? `<p class="muted">${[p.folder && '📁 ' + esc(p.folder), (p.tags || []).length && '🏷 ' + esc(p.tags.join(', ')), p.usedAt && 'last used ' + esc(new Date(p.usedAt).toLocaleDateString())].filter(Boolean).join(' · ')}</p>` : ''}`);
  m.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { m.classList.remove('open'); const a = b.dataset.a; if (a === 'conv') return pdConvertUI(id); if (a === 'del') return deletePres(p); if (a === 'tags') return bulkTags([p], 'presentation', () => { save(); renderPres(); });
    if (a === 'fav') { p.fav = !p.fav; save(); return renderPresGrid(); } if (a === 'ren') { const n = await ask('Presentation name', p.title); if (n) { p.title = n; save(); renderPresGrid(); renderService(); } return; }
    const f = await mediaAsk('Folder', 'Folder (empty: no folder)', p.folder || '', presFolders().map(x => x.path)); if (f !== null) presMove([p], f); });
}
// The cards' pictures: a slide of a designed one drawn small, a PowerPoint's first slide, only while they are in sight
let PRES_IO = null;
function presThumbs(M, draw){ if (PRES_IO) PRES_IO.disconnect(); const seen = new WeakSet();
  PRES_IO = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && !seen.has(e.target)) { seen.add(e.target); PRES_IO.unobserve(e.target); draw(e.target); } }, {root: M.id === 'libMain' ? M : null, rootMargin: '300px'}); M.querySelectorAll('[data-pdth],[data-pimg]').forEach(x => PRES_IO.observe(x)); }
/* ---- checking the library ---- */
function openLibraryCheck(){
  if (volNo('setup')) return; const r = libraryIntegrity(db, {}, 500), size = JSON.stringify(db).length;
  const m = modal('Check the library', `<p style="margin-top:0">${mlPlural(db.songs.length, 'song')}, ${mlPlural(db.services.length, 'schedule')}, ${mlPlural(db.presentations.length, 'presentation')}, ${mlPlural(db.media.length + db.audio.length, 'media file')}. The library itself takes ${mlSize(size)} of about 10 MB (files and slides are kept apart from it).</p>
    ${size > LIB_WARN_BYTES ? '<p class="warn">⚠ It is getting full. Old schedules, and songs you no longer sing, can be deleted.</p>' : ''}
    ${r.count ? `<p><b>${mlPlural(r.count, 'thing')} ${r.count === 1 ? 'doesn’t' : 'don’t'} add up:</b></p><ul style="max-height:34vh;overflow:auto">${r.list.map(t => `<li>${esc(t)}</li>`).join('')}${r.count > r.list.length ? `<li>and ${r.count - r.list.length} more</li>` : ''}</ul><button class="acc" id="lcFix">Put right what can be</button> <span class="muted">Links that lead nowhere are taken off. Your words, slides and schedule items stay. Ctrl+Z undoes it.</span>` : '<p>✓ Everything the library points to is there, and nothing is in it twice.</p>'}
    <p style="margin-bottom:0"><button class="sm" id="lcMedia">🧹 Check the media files…</button></p>`);
  $('#lcMedia', m).onclick = () => openMediaCheck(); if (!r.count) return;
  $('#lcFix', m).onclick = () => { const said = libraryRepair(db, uid); db = migrate(db); save(); renderAll(); broadcast(); const left = libraryIntegrity(db, {}, 500); host?.log?.('info', `library check: put right: ${said.join('; ') || 'nothing'}; ${left.count} left`);
    modal('Library checked', `${said.length ? `<p>Put right:</p><ul>${said.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Nothing could be put right by itself.</p>'}${left.count ? `<p>These need you (a song, file or presentation that is gone: take the item out of the schedule, or put the file back):</p><ul style="max-height:34vh;overflow:auto">${left.list.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>✓ Everything adds up now.</p>'}`); };
}
