"use strict";
/* ------------------------------------------------------------------ */
/* EasyWorship: schedules (.ewsx), presentations and the song library   */
/* ------------------------------------------------------------------ */
const EW_MIME = {jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime',
  webm: 'video/webm', mkv: 'video/x-matroska', wmv: 'video/x-ms-wmv', avi: 'video/x-msvideo', mpg: 'video/mpeg', mpeg: 'video/mpeg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac', wma: 'audio/x-ms-wma'};
async function ewStoreFiles(files){
  const ids = {};
  for (const [ref, x] of Object.entries(files || {})) {
    const ex = db.media.find(m => m.ewFile === ref) || db.audio.find(a => a.ewFile === ref);
    if (ex && await idb.get(ex.id)) { ids[ref] = ex.id; continue; }
    const ext = (x.name.match(/\.(\w+)$/) || [])[1]?.toLowerCase() || '', blob = new Blob([x.bytes], {type: EW_MIME[ext] || ''}), id = uid();
    await idb.put(id, blob);
    if (x.kind === 'audio') db.audio.push({id, name: x.name.replace(/\.[^.]+$/, ''), file: x.name, dur: await probeAudio(blob), how: 'from EasyWorship', added: Date.now(), ewFile: ref});
    else db.media.push({id, name: x.name.replace(/\.[^.]+$/, ''), type: x.kind, ewFile: ref, added: Date.now()});
    ids[ref] = id;
  }
  return ids;
}
const ewNorm = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function ewSong(x){
  const ex = db.songs.find(o => (x.ccli && o.ccli === x.ccli) || (ewNorm(o.title) === ewNorm(x.title) && ewNorm(o.author) === ewNorm(x.author)));
  if (ex) return [ex, false];
  const s = {id: uid(), title: x.title, author: x.author || '', ccli: x.ccli || '', copyright: x.copyright || '', themeId: '', arrangements: [], lines: '', text: x.text || '', source: 'easyworship', importedAt: Date.now()};
  db.songs.push(s); return [s, true];
}
function ewPres(x, ids){
  const text = (x.slides || []).map(t => t.trim()).filter(Boolean).join('\n\n');
  const ex = db.presentations.find(o => !o.pptx && ewNorm(o.title) === ewNorm(x.title) && ewNorm(o.text) === ewNorm(text));
  if (ex) return [ex, false];
  const p = {id: uid(), title: x.title, themeId: '', text, source: 'easyworship', importedAt: Date.now()};
  if (x.auto > 0) p.timing = {auto: x.auto, loop: !!x.loop};
  if (x.transitionMs > 0) p.transition = {mode: 'fade', ms: Math.min(3000, Math.max(200, x.transitionMs))};
  const bgId = x.bg && ids[x.bg], bm = bgId && mediaItem(bgId); if (bm) p.bg = {kind: bm.type, mediaId: bm.id};
  db.presentations.push(p); return [p, true];
}
async function importEasyWorship(f){
  if (!host || !host.ewRead) throw new Error('EasyWorship files can only be opened in the SanctuaryCue desktop app');
  toast(`Reading ${f.name}…`);
  const r = await host.ewRead(f.bytes || new Uint8Array(await f.arrayBuffer()), f.name, f.path || host.filePath?.(f) || '');
  if (r.error) throw new Error(r.error);
  const ids = await ewStoreFiles(r.files), items = [], n = {songs: 0, pres: 0, reused: 0}, notes = [];
  for (const x of r.items) {
    if (x.kind === 'song') { const [s, isNew] = ewSong(x); isNew ? n.songs++ : n.reused++;
      const it = {type: 'song', songId: s.id};
      if (x.order && x.order.length && isNew) { const a = {id: uid(), name: 'EasyWorship order', order: x.order}; s.arrangements.push(a); it.arrangementId = a.id; }
      items.push(it); }
    else if (x.kind === 'pres') { const [p, isNew] = ewPres(x, ids); isNew ? n.pres++ : n.reused++; items.push({type: 'presentation', presId: p.id}); }
    else if (x.kind === 'scripture') items.push({type: 'scripture', ref: x.ref, title: x.title || x.ref, translation: x.translation, verses: x.verses});
    else if (x.kind === 'media') { const id = ids[x.file], m = id && (mediaItem(id) || audioItem(id));
      if (!m) { notes.push(`${x.title}: the file couldn’t be read`); continue; }
      if (x.title && m.name === (r.files[x.file]?.name || '').replace(/\.[^.]+$/, '')) m.name = x.title;
      items.push(audioItem(id) ? {type: 'audio', audioId: id} : {type: 'media', mediaId: id});
      if (/\.(wmv|avi|mpe?g)$/i.test(x.file)) notes.push(`${x.title}: this video format may not play; convert it to MP4 if it stays black`); }
    else { notes.push(`${x.title}: ${x.why}`); items.push({type: 'header', title: `⚠ ${x.title} (not imported)`}); }
  }
  const sched = /\.ewsx$/i.test(f.name);
  const target = sched ? addSchedule(r.name || 'EasyWorship schedule', items.map(it => ({id: uid(), ...it}))) : null;
  save(); renderAll(); broadcast();
  modal(sched ? 'EasyWorship schedule opened' : 'EasyWorship file imported', `${target ? `<p><b>${esc(target.name)}</b> — ${items.length} item${items.length === 1 ? '' : 's'}, now the current schedule.</p>` : ''}
    <p class="muted">${n.songs} new song${n.songs === 1 ? '' : 's'}, ${n.pres} new presentation${n.pres === 1 ? '' : 's'}${n.reused ? `, ${n.reused} already in your library (kept as they are)` : ''}${Object.keys(r.files || {}).length ? `, ${Object.keys(r.files).length} media file(s)` : ''}.</p>
    ${notes.length ? `<p>Please check:</p><ul>${notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`);
}
async function importEwLibrary(pick){
  if (!host || !host.ewLibrary) return toast('Needs the SanctuaryCue desktop app');
  toast('Looking for EasyWorship…');
  const r = await host.ewLibrary(pick);
  if (r.canceled) return;
  if (r.error) return modal('EasyWorship library', `<p>${esc(r.error)}</p><p class="muted">Choose EasyWorship’s <b>Songs.db</b>. It is in <code>Documents\\Softouch\\Easyworship\\Default\\v6.1\\Databases\\Data</code> in the Public folder (C:\\Users\\Public), or in a copy of that folder from another computer.</p><button id="ewPick">Choose Songs.db…</button>`)
    .querySelector('#ewPick').onclick = () => { $('#modal').classList.remove('open'); importEwLibrary(true); };
  const newSongs = r.songs.filter(x => !db.songs.some(o => (x.ccli && o.ccli === x.ccli) || (ewNorm(o.title) === ewNorm(x.title) && ewNorm(o.author) === ewNorm(x.author))));
  const newPres = r.presentations.filter(x => !db.presentations.some(o => !o.pptx && ewNorm(o.title) === ewNorm(x.title)));
  const m = modal('Import from EasyWorship', `<p>Found <b>${r.songs.length}</b> song${r.songs.length === 1 ? '' : 's'} and <b>${r.presentations.length}</b> presentation${r.presentations.length === 1 ? '' : 's'} in<br><code>${esc(r.dir)}</code></p>
    <p>${newSongs.length} song${newSongs.length === 1 ? '' : 's'} and ${newPres.length} presentation${newPres.length === 1 ? '' : 's'} are new to SanctuaryCue; the rest are already here and won’t be changed.</p>
    <p class="muted">EasyWorship isn’t changed. <a href="#" id="ewOther">Use a different folder…</a></p>`, () => {
      (async () => { const ids = await ewStoreFiles(r.files); let s = 0, p = 0;
        for (const x of newSongs) { ewSong(x); s++; } for (const x of newPres) { ewPres(x, ids); p++; }
        save(); renderAll(); toast(`Imported ${s} song${s === 1 ? '' : 's'} and ${p} presentation${p === 1 ? '' : 's'} from EasyWorship`); })(); }, 'Import');
  m.querySelector('#ewOther').onclick = e => { e.preventDefault(); m.classList.remove('open'); importEwLibrary(true); };
}


