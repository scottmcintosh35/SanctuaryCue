"use strict";
/* --- media: moving, deleting, the recycle bin, looking at a file, and checking and cleaning up (1.46) ---
   Deleting puts the library's entry in db.mediaBin; the file stays in storage, so anything that still uses it goes on
   working and restoring (or Ctrl+Z) brings everything back. A file goes for good only from the bin: when somebody says
   so, or when its days are over and nothing uses it (uses.js). If what uses it can't be found out, nothing goes. --- */
const mlPlural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const mediaBinned = id => db.mediaBin.find(b => b.id === id);
// A text to type, with what there is already to choose from. null: cancelled
function mediaAsk(title, label, value, options){
  return new Promise(res => { let v = null;
    const m = modal(title, `<label for="maIn">${esc(label)}</label><input id="maIn" list="maL" style="width:100%" value="${esc(value)}"><datalist id="maL">${options.map(o => `<option value="${esc(o)}">`).join('')}</datalist>${options.length ? `<p class="muted" style="margin:8px 0 0;font-size:12px">${options.slice(0, 40).map(o => `<a href="#" data-o="${esc(o)}" class="tagchip" style="text-decoration:none;color:inherit;display:inline-block;margin:2px">${esc(o)}</a>`).join('')}</p>` : ''}`, () => { v = $('#maIn').value.trim(); }, 'OK');
    const i = $('#maIn', m); i.focus(); i.select(); i.onkeydown = e => { if (e.key === 'Enter') m.querySelector('[data-s]').click(); }; m.querySelectorAll('[data-o]').forEach(a => a.onclick = e => { e.preventDefault(); i.value = a.dataset.o; i.focus(); });
    onModalClosed(m, () => res(v)); });
}
// fn once, when this dialog is closed or another one takes its place
function onModalClosed(m, fn){ const card = m.querySelector('.card'), o = new MutationObserver(() => { if (m.classList.contains('open') && card.isConnected) return; o.disconnect(); fn(); }); o.observe(m, {attributes: true, attributeFilter: ['class'], childList: true}); }
function mediaMove(ids, folder){ const f = mlFolder(folder); let n = 0; for (const id of ids) { const m = mediaAny(id); if (m) { m.folder = f; mlCleanEntry(m); n++; } } if (f && !db.mediaFolders.includes(f)) db.mediaFolders.push(f); save(); renderMedia(); toast(f ? `${n} moved to “${f}”` : `${n} moved out of ${n === 1 ? 'its folder' : 'their folders'}`); }
// A folder renamed or taken away (to its parent, or to none), with those in it
function mediaFolderMove(from, to){
  const go = f => f === from ? to : f && f.startsWith(from + '/') ? mlFolder(to ? to + f.slice(from.length) : f.slice(from.length + 1)) : f;
  for (const m of mediaEntries()) if (m.folder) { m.folder = go(m.folder); mlCleanEntry(m); } db.mediaFolders = mlCleanFolders(db.mediaFolders.map(go)); save(); renderMedia();
}
function mediaBulkTags(ids){
  const ms = ids.map(mediaAny).filter(Boolean), n = new Map(); for (const m of ms) for (const t of m.tags || []) n.set(t, (n.get(t) || 0) + 1);
  const m = modal(`Tags for ${mlPlural(ms.length, 'file')}`, `<label for="btAdd">Add these tags <span class="muted">(separate with commas)</span></label><input id="btAdd" style="width:100%" placeholder="e.g. Christmas, worship">
    ${n.size ? `<div style="margin-top:12px"><b style="font-size:12px">On them now</b> <span class="muted">(take the tick away to remove one from all of them)</span><div class="row" style="flex-wrap:wrap;gap:4px 14px;margin-top:4px">${[...n].map(([t, k]) => `<label class="chk"><input type="checkbox" data-bt="${esc(t)}" checked> ${esc(t)}${k < ms.length ? ` <span class="muted">on ${k}</span>` : ''}</label>`).join('')}</div></div>` : ''}`,
    () => { const add = cleanTags($('#btAdd').value), off = new Set([...m.querySelectorAll('[data-bt]')].filter(x => !x.checked).map(x => x.dataset.bt)); for (const x of ms) { x.tags = [...(x.tags || []).filter(t => !off.has(t)), ...add]; mlCleanEntry(x); } save(); renderMedia(); toast(`Tags changed on ${mlPlural(ms.length, 'file')}`); });
}
/* ---- deleting, and the bin ---- */
async function mediaDelete(ids, asked = false){
  const ms = ids.map(id => ({id, kind: mediaItem(id) ? 'media' : 'audio', item: mediaAny(id)})).filter(x => x.item); if (!ms.length) return false;
  if (!asked) { let q; if (ms.length === 1) q = await confirmMediaDelete(ms[0].id, `Delete “${ms[0].item.name}”?${binSays()}`); else {
      let U = null; try { U = await mediaUseIndex(); } catch (e) { host?.log?.('error', 'media use could not be checked: ' + (e && e.message || e)); } const used = U ? ms.filter(x => U.has(x.id)) : [];
      q = confirm(`Delete ${ms.length} files?${binSays()}${!U ? '\n\n⚠ What uses them could not be checked just now.' : used.length ? `\n\n⚠ ${used.length} of them ${used.length === 1 ? 'is' : 'are'} used in SanctuaryCue:\n${used.slice(0, 8).map(x => `• “${x.item.name}”: ${U.get(x.id)[0]}`).join('\n')}${used.length > 8 ? `\n• and ${used.length - 8} more` : ''}\n\nThere they will be missing until you restore them.` : ''}`); }
    if (!q) return false; }
  if (AP.id && ids.includes(AP.id)) { stopAudio(); AP.el.removeAttribute('src'); AP.el.load(); AP.id = null; renderAudioBar(); }
  const gone = new Set(ms.map(x => x.id)), at = Date.now(); db.mediaBin = [...ms.map(x => ({id: x.id, kind: x.kind, item: x.item, at})), ...db.mediaBin.filter(b => !gone.has(b.id))];
  db.media = db.media.filter(m => !gone.has(m.id)); db.audio = db.audio.filter(m => !gone.has(m.id)); for (const id of gone) MEDIA_SEL.delete(id);
  UNDO.t = 0; save(); if (ui.tab === 'media') renderMedia(); renderService(); renderSlides(); toast(`${ms.length === 1 ? `“${ms[0].item.name}” is` : `${ms.length} files are`} in the recycle bin (Ctrl+Z brings ${ms.length === 1 ? 'it' : 'them'} back)`); return true;
}
const binSays = () => `\n\nIt goes to the recycle bin${db.settings.binDays ? ` and stays there ${db.settings.binDays} days` : ''}: Media → 🗑 Recycle bin brings it back.`;
function mediaRestore(ids){ const s = new Set(ids.filter(id => !MEDIA_GOING.has(id))), back = db.mediaBin.filter(b => s.has(b.id)); for (const b of back) { const l = b.kind === 'audio' ? db.audio : db.media; if (!l.some(m => m.id === b.id)) l.push(b.item); } db.mediaBin = db.mediaBin.filter(b => !s.has(b.id)); save(); if (ui.tab === 'media') renderMedia(); renderService(); renderSlides(); return back.length; }
// For good. The files first: an entry whose file is still there can be tried again.
// 1.46.1: one that was restored meanwhile stays, one being deleted can't be restored half-way, and `still` (the sweep)
// stops it as soon as the library or a presentation changed: what uses the files must be looked up again then.
const MEDIA_GOING = new Set(), mediaStamp = () => { const u = UNDO.cur, n = pdChanged.n; return () => UNDO.cur === u && pdChanged.n === n; };
async function mediaPurge(ids, still = () => true){
  const out = []; for (const id of ids) try { if (!mediaBinned(id) || mediaAny(id)) continue; if (!still()) break; MEDIA_GOING.add(id); try { await idb.del(id); } finally { MEDIA_GOING.delete(id); } out.push(id); if (opMediaCache[id]) { URL.revokeObjectURL(opMediaCache[id]); delete opMediaCache[id]; } sendForget(id); } catch (e) { host?.log?.('warn', 'a file in the recycle bin could not be deleted: ' + (e && e.message || e)); }
  mediaForget(out); miForget(out); const s = new Set(out); db.mediaBin = db.mediaBin.filter(b => !s.has(b.id)); host?.log?.('info', `recycle bin: ${mlPlural(out.length, 'file')} deleted for good`); return out.length;
}
// At the start and twice a day: those whose days are over, unless something uses them.
async function mediaBinSweep(){
  if (DB_DAMAGED || REHEARSAL || !db.mediaBin.length || !db.settings.binDays) return 0; const days = db.settings.binDays; if (!mlBinDue(db.mediaBin, days, () => false).length) return 0;
  await pdLoadAll(); await PD_TIDY; saveFlush(); const still = mediaStamp(); let U; try { U = await mediaUseIndex(); } catch { return 0; } const due = mlBinDue(db.mediaBin, days, id => U.has(id)); if (!due.length) return 0;
  const n = await mediaPurge(due.map(b => b.id), still); if (n) saveNoUndo(); if (ui.tab === 'media') renderMedia(); return n;
}
if (typeof VIEW !== 'undefined' && VIEW === 'control' && !REHEARSAL) { setTimeout(() => mediaBinSweep().catch(() => {}), 20000); setInterval(() => mediaBinSweep().catch(() => {}), 12 * 3600e3); }
function renderMediaBin(P){
  const q = mlQuery(ui.mediaQ), days = db.settings.binDays, list = db.mediaBin.filter(b => mlMatch(q, b.item, mediaInfo(b.id))), turn = MEDIA_VIEW.n; $('#libCount').textContent = `${list.length} in the recycle bin`;
  P.innerHTML = list.length ? `<div class="row" style="margin-bottom:8px"><button class="sm" id="mbAll">↩ Restore all</button><button class="sm" id="mbEmpty">✕ Empty the recycle bin…</button><span class="muted grow">Deleted files stay here${days ? ` for ${days} days` : ' until you delete them'}. What uses them goes on working once they are restored.</span></div>
    <table class="lt"><thead><tr><th style="width:100px"></th><th>Name</th><th style="width:122px">Deleted</th><th style="width:22%">Used by</th><th style="width:176px"></th></tr></thead><tbody>${list.slice(0, 500).map(b => { const left = mlBinLeft(b, days), t = miThumb(b.id);
      return `<tr data-bid="${b.id}"><td><div class="mbth" ${t ? `style="background-image:url('${t}')"` : ''}>${b.kind === 'audio' ? '♪' : ''}</div></td><td>${esc(b.item.name)} <span class="muted">${esc(mediaFacts(b.item))}</span></td><td class="muted">${esc(new Date(b.at).toLocaleDateString())}<br>${left === Infinity ? 'stays' : left ? `${mlPlural(left, 'day')} left` : 'stays while used'}</td><td class="muted" data-use="${b.id}">…</td>
        <td style="text-align:right"><button class="sm" data-back="${b.id}">↩ Restore</button> <button class="sm" data-gone="${b.id}" title="Delete “${esc(b.item.name)}” for good">✕ Delete</button></td></tr>`; }).join('')}</tbody></table>` : `<div class="empty">${db.mediaBin.length ? 'Nothing found.' : 'The recycle bin is empty.'}</div>`;
  if (!list.length) return;
  $('#mbAll').onclick = () => toast(`${mlPlural(mediaRestore(list.map(b => b.id)), 'file')} back in Media`); $('#mbEmpty').onclick = () => mediaPurgeAsk(list);
  P.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { const x = mediaBinned(b.dataset.back); mediaRestore([b.dataset.back]); toast(`“${x.item.name}” is back in Media`); }); P.querySelectorAll('[data-gone]').forEach(b => b.onclick = () => mediaPurgeAsk([mediaBinned(b.dataset.gone)]));
  mediaUseIndex().then(U => { if (turn !== MEDIA_VIEW.n) return; P.querySelectorAll('[data-use]').forEach(e => { const u = U.get(e.dataset.use) || []; e.textContent = u.length ? u[0] + (u.length > 1 ? ` and ${u.length - 1} more` : '') : 'nothing'; e.title = u.join('\n'); }); }).catch(() => P.querySelectorAll('[data-use]').forEach(e => { e.textContent = 'could not be checked'; }));
}
async function mediaPurgeAsk(list){
  let U; try { U = await mediaUseIndex(); } catch { return toast('What uses it could not be checked just now, so nothing was deleted'); } const used = list.filter(b => U.has(b.id)), one = list.length === 1;
  let go = list; if (used.length && !one && used.length < list.length) { if (!confirm(`Delete ${mlPlural(list.length - used.length, 'file')} for good? This can’t be undone.\n\n${mlPlural(used.length, 'file')} that SanctuaryCue still uses will stay in the recycle bin.`)) return; go = list.filter(b => !U.has(b.id)); }
  else if (!confirm(`Delete ${one ? `“${list[0].item.name}”` : `${list.length} files`} for good? This can’t be undone.${used.length ? `\n\n⚠ STILL USED in:\n${usesText([...new Set(used.flatMap(b => U.get(b.id)))])}\n\nThere it will be missing for good, and schedule items that show it are removed.` : ''}`)) return;
  const n = await mediaPurge(go.map(b => b.id)); save(); renderMedia(); renderService(); renderSlides(); toast(`${mlPlural(n, 'file')} deleted for good`);
}
/* ---- looking at a file, without showing it to anybody ---- */
async function mediaPreview(id){
  const m = mediaAny(id), b0 = !m && mediaBinned(id), it = m || (b0 && b0.item); if (!it) return; const audio = !it.type, blob = await idb.get(id), u = blob ? URL.createObjectURL(blob) : '', order = [...MEDIA_VIEW.list, ...(MEDIA_VIEW.auds || [])].map(x => x.id), at = order.indexOf(id);
  const box = modal(it.name, `<div class="mpv">${!u ? '<div class="empty">The file is missing</div>' : audio ? `<audio controls src="${u}" style="width:100%"></audio>` : it.type === 'video' ? `<video controls muted src="${u}"></video>` : `<img src="${u}" alt="${esc(it.name)}">`}</div>
    ${it.type === 'video' ? '<p class="muted" style="margin:6px 0 0">Only you see this. It starts without sound: 🔊 on the video turns it on, on this computer’s speakers.</p>' : ''}
    <div class="grid2" style="margin-top:10px"><div><table class="mpt" id="mpFacts"></table></div><div><b style="font-size:12px">Used by</b><div class="muted" id="mpUses">Looking…</div></div></div>
    <div class="row" style="margin-top:12px"><button class="sm" id="mpPrev" ${at > 0 ? '' : 'disabled'}>◀ Previous</button><button class="sm" id="mpNext" ${at >= 0 && at < order.length - 1 ? '' : 'disabled'}>Next ▶</button><span class="grow"></span>${m ? '<button class="sm" id="mpAdd">＋ Schedule</button><button class="sm" id="mpEdit">✎ Details…</button><button class="sm" id="mpExp">⇪ Save a copy…</button>' : ''}</div>`);
  box.querySelector('.card').classList.add('wide'); onModalClosed(box, () => { if (u) URL.revokeObjectURL(u); });
  const x = await miWant(id, audio ? 'audio' : it.type), F = $('#mpFacts', box); if (!F) return; const mime = (x.mime || '').split(';')[0], day = t => t ? new Date(t).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : '';
  F.innerHTML = [['Kind', (audio ? 'Audio' : it.type === 'video' ? 'Video' : 'Picture') + (mime ? ` (${mime})` : '')], ['Size', x.w ? `${x.w} × ${x.h} pixels` : ''], ['Length', x.dur || it.dur ? fmtDur(x.dur || it.dur) : ''], ['File', [it.file, mlSize(x.size)].filter(Boolean).join(' · ')], ['Problem', x.bad || (x.missing ? 'the file is missing' : '')], ['Folder', it.folder], ['Category', it.cat], ['Tags', (it.tags || []).join(', ')], ['Added', day(it.added)], ['Last used', day(it.used)], ['Licence', it.licence]].filter(r => r[1]).map(r => `<tr><th>${r[0]}</th><td>${esc(r[1])}</td></tr>`).join('');
  mediaUses(id).then(l => { const e = $('#mpUses', box); if (e) e.innerHTML = l.length ? `<ul style="margin:4px 0;padding-left:18px">${l.slice(0, 12).map(t => `<li>${esc(t)}</li>`).join('')}${l.length > 12 ? `<li>and ${l.length - 12} more</li>` : ''}</ul>` : 'Nothing in SanctuaryCue uses it.'; }).catch(() => { const e = $('#mpUses', box); if (e) e.textContent = 'Could not be checked just now.'; });
  const go = (id2, fn) => { const b = $('#' + id2, box); if (b) b.onclick = fn; }, close = () => box.classList.remove('open');
  go('mpPrev', () => mediaPreview(order[at - 1])); go('mpNext', () => mediaPreview(order[at + 1])); go('mpAdd', () => addToService(audio ? {type: 'audio', audioId: id} : {type: 'media', mediaId: id})); go('mpEdit', () => { close(); editMediaInfo(id); });
  go('mpExp', async () => { if (!blob) return toast('The file is missing'); await saveFileAs(mlFileName(it.name, blob.type), blob); });
}
async function saveFileAs(name, blob, kind){
  if (host && host.saveFile) { const p = await host.saveFile(name, new Uint8Array(await blob.arrayBuffer()), kind); if (p) toast('Saved: ' + p); return p; }
  const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000); return name;
}
/* ---- check and clean up ---- */
// {missing, bad, dups: [[entry…]], unused, orphans: [{id, size, mime}], total} ; null when stopped
async function mediaCheck(step = () => true){
  await pdLoadAll(); await PD_TIDY; if (await miAll((a, b) => step('Looking at each file', a, b)) === false) return null; const U = await mediaUseIndex(), all = mediaEntries(), info = m => mediaInfo(m.id);
  const files = all.map(m => ({id: m.id, size: info(m).size || 0, added: m.added, fav: m.fav})); if (await miHashes(files, (a, b) => step('Comparing files of the same size', a, b)) === false) return null;
  const groups = mlDupGroups(files.map(f => ({...f, hash: mediaInfo(f.id).hash})), id => (U.get(id) || []).length).map(g => g.map(f => mediaAny(f.id))), known = new Set([...all.map(m => m.id), ...db.mediaBin.map(b => b.id), ...mediaTrashList(), ...U.keys()]), orphans = [];
  for (const id of await idb.tx('readonly', s => s.getAllKeys())) if (!known.has(id)) { const b = await idb.get(id); if (b && b.size) orphans.push({id: String(id), size: b.size, mime: b.type || ''}); }
  return {missing: all.filter(m => info(m).missing), bad: all.filter(m => info(m).bad), dups: groups, unused: all.filter(m => !U.has(m.id) && !info(m).missing), orphans, uses: U, count: all.length, total: all.reduce((n, m) => n + (info(m).size || 0), 0)};
}
async function openMediaCheck(){
  if (volNo('setup')) return; let stop = false; const box = modal('Check and clean up Media', '<p id="mkStep" role="status">Looking at each file…</p><progress id="mkBar" style="width:100%" aria-label="Progress"></progress>'); onModalClosed(box, () => { stop = true; });
  let r; try { r = await mediaCheck((t, a, b) => { const s = $('#mkStep', box), p = $('#mkBar', box); if (s) s.textContent = `${t}: ${a} of ${b}…`; if (p) { p.max = b; p.value = a; } return !stop; }); } catch (e) { box.classList.remove('open'); return toast('Media could not be checked: ' + (e && e.message || e)); }
  if (r && !stop) mediaCheckShow(r);
}
function mediaCheckShow(r){
  const sz = l => mlSize(l.reduce((n, m) => n + (mediaInfo(m.id).size || m.size || 0), 0)) || '0 KB', extra = r.dups.flatMap(g => g.slice(1)), row = (m, more, box = '') => `<div class="mkr row"><label class="chk grow">${box}<span class="mkn">${m.type === 'video' ? '🎞 ' : m.type ? '🖼 ' : '♪ '}${esc(m.name)}</span></label><span class="muted">${more}</span></div>`;
  const sec = (id, title, n, body, foot = '') => `<details class="mks" ${n && id !== 'unused' ? 'open' : ''}><summary>${!n ? '✓' : id === 'unused' ? '○' : '⚠'} ${title}: <b>${n || 'none'}</b></summary>${n ? `<div class="mkl">${body}</div>${foot}` : ''}</details>`, some = (l, f) => l.slice(0, 300).map(f).join('') + (l.length > 300 ? `<p class="muted">and ${l.length - 300} more</p>` : '');
  const m = modal('Check and clean up Media', `<p style="margin-top:0">${mlPlural(r.count, 'file')}, ${mlSize(r.total) || '0 KB'}. Nothing is deleted here: what you clear away goes to the recycle bin first.</p>
    ${sec('missing', 'Missing files', r.missing.length, some(r.missing, x => `<div class="mkr row"><span class="grow mkn">${esc(x.name)}</span><span class="muted">${esc((r.uses.get(x.id) || ['not used'])[0])}</span><button class="sm" data-krep="${x.id}">Replace file…</button><button class="sm" data-kdel="${x.id}">Remove</button></div>`))}
    ${sec('bad', 'Files this computer can’t show or play', r.bad.length, some(r.bad, x => `<div class="mkr row"><span class="grow mkn">${esc(x.name)}</span><span class="muted">${esc(mediaInfo(x.id).bad)}</span><button class="sm" data-krep="${x.id}">Replace file…</button></div>`))}
    ${sec('dups', `Duplicates (exactly the same contents)`, extra.length, r.dups.slice(0, 200).map(g => `<div class="mkg"><div class="mkr row"><span class="grow mkn">✓ Keep: ${esc(g[0].name)}</span><span class="muted">${mlSize(mediaInfo(g[0].id).size)}</span></div>${g.slice(1).map(x => row(x, r.uses.has(x.id) ? 'used: the kept one takes its place' : 'not used')).join('')}</div>`).join(''), `<button class="sm acc" id="mkDup">Keep one of each (frees ${sz(extra)})</button> <span class="muted">Schedules, songs and themes then use the kept one. Copies in designed presentations stay.</span>`)}
    ${sec('unused', 'Not used by anything', r.unused.length, some(r.unused, x => row(x, mlSize(mediaInfo(x.id).size), `<input type="checkbox" data-ku="${x.id}" aria-label="Choose “${esc(x.name)}”"> `)), `<label class="chk"><input type="checkbox" id="mkAll"> All of them</label> <button class="sm" id="mkBin" disabled>Move to the recycle bin</button> <span class="muted">You may still want them: this only means nothing in SanctuaryCue shows them now.</span>`)}
    ${sec('orphans', 'Left over in storage (not in the library)', r.orphans.length, `<p class="muted" style="margin:4px 0">${mlPlural(r.orphans.length, 'file')} (${sz(r.orphans)}) that an interrupted import or an older version left behind.</p>`, '<button class="sm" id="mkOrph">Put them in the recycle bin to look at</button>')}
    <p class="muted" style="margin-bottom:0">Used means: schedules and their templates, songs, themes, designed presentations with their drafts and earlier versions, layouts, the church’s branding, livestream screens, playlists and the volunteers’ buttons.</p>`);
  m.querySelector('.card').classList.add('wide'); const again = () => openMediaCheck(), on = (id, fn) => { const b = $('#' + id, m); if (b) b.onclick = fn; }, picks = () => [...m.querySelectorAll('[data-ku]:checked')].map(x => x.dataset.ku);
  m.querySelectorAll('[data-krep]').forEach(b => b.onclick = async () => { if (await replaceMediaFile(mediaItem(b.dataset.krep) ? 'media' : 'audio', b.dataset.krep)) again(); }); m.querySelectorAll('[data-kdel]').forEach(b => b.onclick = async () => { if (await mediaDelete([b.dataset.kdel])) again(); });
  m.querySelectorAll('[data-ku]').forEach(x => x.onchange = () => { const b = $('#mkBin', m), n = picks().length; b.disabled = !n; b.textContent = n ? `Move ${n} to the recycle bin` : 'Move to the recycle bin'; });
  if ($('#mkAll', m)) $('#mkAll', m).onchange = e => { m.querySelectorAll('[data-ku]').forEach(x => { x.checked = e.target.checked; }); m.querySelector('[data-ku]').onchange(); };
  on('mkBin', async () => { const ids = picks(); let U; try { U = await mediaUseIndex(); } catch { return toast('What is used could not be checked just now'); } await mediaDelete(ids.filter(id => !U.has(id)), true); again(); });   // (something may have started to use one meanwhile)
  on('mkDup', async () => { const n = await mediaMerge(r.dups.map(g => g.map(x => x.id))); toast(n.left ? `${mlPlural(n.gone, 'copy', 'copies')} in the recycle bin; ${n.left} stay, because designed presentations use them` : `${mlPlural(n.gone, 'copy', 'copies')} in the recycle bin`); again(); });
  on('mkOrph', () => { const at = Date.now(); db.mediaBin.push(...r.orphans.filter(o => ML_ID.test(o.id)).map((o, i) => { const audio = o.mime.startsWith('audio/'); return {id: o.id, kind: audio ? 'audio' : 'media', at, item: {id: o.id, name: `Left over ${i + 1}`, ...(audio ? {file: ''} : {type: o.mime.startsWith('video/') ? 'video' : 'image'})}}; })); save(); m.classList.remove('open'); ui.mediaF = 'bin'; ui.tab = 'media'; renderLeft(); });
}
// Groups of ids with the same contents: the first stays. → {gone, left}
async function mediaMerge(groups){
  const map = new Map(); for (const g of groups) { const a = mediaAny(g[0]); if (!a) continue; for (const id of g.slice(1)) { const b = mediaAny(id); if (!b || !await sameBlob(await idb.get(g[0]), await idb.get(id))) continue; map.set(id, g[0]); a.tags = [...(a.tags || []), ...(b.tags || [])]; a.fav = !!(a.fav || b.fav); a.folder ||= b.folder || ''; mlCleanEntry(a); } }
  if (!map.size) return {gone: 0, left: 0}; mediaInstead(map); const U = await mediaUseIndex(), gone = [...map.keys()].filter(id => !U.has(id)); await mediaDelete(gone, true); if (!gone.length) save(); return {gone: gone.length, left: map.size - gone.length};
}
