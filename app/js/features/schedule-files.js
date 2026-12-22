"use strict";
/* ------------------------------------------------------------------ */
/* Schedule files (.sancue): one schedule plus everything it uses       */
/* ------------------------------------------------------------------ */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b){ let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files){                       // plain "stored" zip: media is already compressed
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), len = f.data.length, h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, crc, true); h.setUint32(18, len, true); h.setUint32(22, len, true); h.setUint16(26, nm.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, crc, true); c.setUint32(20, len, true); c.setUint32(24, len, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data); cen.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + len;
  }
  const csize = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  const all = [...parts, ...cen, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
function scheduleBundle(s){
  const songs = new Map(), press = new Map(), themes = new Map(), media = new Set(), audio = new Set(), yts = new Map();
  const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk);
    for (const [k, v] of Object.entries(o)) {
      if ((k === 'mediaId' || k === 'bgMediaId') && typeof v === 'string' && v) media.add(v);
      else if (k === 'audioId' && typeof v === 'string' && v) audio.add(v);
      else if (k === 'themeId' && typeof v === 'string' && v && !themes.has(v)) { const t = db.themes.find(x => x.id === v); if (t) { themes.set(v, t); walk(t); } }
      else if (v && typeof v === 'object') walk(v); } };
  for (const it of s.items) {
    walk(it);
    if (it.type === 'song' && song(it.songId) && !songs.has(it.songId)) { songs.set(it.songId, song(it.songId)); walk(song(it.songId)); }
    if (it.type === 'presentation' && pres(it.presId) && !press.has(it.presId)) { const p = pres(it.presId); press.set(it.presId, p); walk(p);
      if (p.kind === 'visual' && PD_PUB.get(p.id)) for (const id of pdFileMedia(PD_PUB.get(p.id))) media.add(id); }   // 1.39: a designed presentation's pictures and videos
    if (it.ytId) { const y = db.youtube.find(x => x.id === it.ytId); if (y) yts.set(y.id, y); }
    if (it.type === 'playlist') for (const m of playlistMedia(it)) media.add(m.id);
  }
  return {songs: [...songs.values()], presentations: [...press.values()], themes: [...themes.values()], youtube: [...yts.values()], media, audio};
}
async function buildScheduleFile(s){
  const b = scheduleBundle(s), files = [], blobs = {}, missing = [];
  for (const [kind, ids] of [['media', b.media], ['audio', b.audio]]) for (const id of ids) {
    const blob = await idb.get(id);
    if (!blob) { const m = kind === 'media' ? mediaItem(id) : audioItem(id); if (m) missing.push(m.name); continue; }
    files.push({name: `${kind}/${id}`, data: new Uint8Array(await blob.arrayBuffer())}); blobs[id] = blob.type || '';
  }
  for (const p of b.presentations) if (p.kind === 'visual' && !PD_PUB.get(p.id)) missing.push(`the designed presentation “${p.title}”`);
  const manifest = {format: 'sanctuarycue-schedule', version: 1, saved: new Date().toISOString(),
    schedule: {name: s.name, items: s.items, ...(s.start ? {start: s.start} : {}), ...(s.plan ? {plan: s.plan} : {}), ...(s.notes ? {notes: s.notes} : {}), ...(s.ltCues && s.ltCues.length ? {ltCues: s.ltCues} : {})}, songs: b.songs, presentations: b.presentations,
    decks: Object.fromEntries(b.presentations.filter(p => p.kind === 'visual' && PD_PUB.get(p.id)).map(p => [p.id, PD_PUB.get(p.id)])),   // 1.39: published versions only
    themes: b.themes, youtube: b.youtube,
    media: db.media.filter(m => b.media.has(m.id)), audio: db.audio.filter(a => b.audio.has(a.id)), blobs};
  files.unshift({name: 'schedule.json', data: new TextEncoder().encode(JSON.stringify(manifest))});
  return {zip: zipStore(files), missing, name: s.name.replace(/[\\/:*?"<>|]/g, '_') + '.sancue'};
}
async function saveScheduleFile(){
  const s = svc(); toast(`Packing “${s.name}”…`);
  const {zip, missing, name} = await buildScheduleFile(s), mb = (zip.length / 1048576).toFixed(zip.length > 1048576 ? 0 : 1);
  if (host && host.saveFile) { const where = await host.saveFile(name, zip, 'schedule'); if (!where) return;
    toast(`Saved ${where.replace(/^.*[\\/]/, '')} (${mb} MB)`); }
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([zip], {type: 'application/octet-stream'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  if (missing.length) modal('Saved, but some media was missing', `<p>These files weren’t found on this computer, so they aren’t in the schedule file:</p><ul>${missing.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
}
const asBlob = f => f instanceof Blob ? f : new Blob([f.bytes]);
function addSchedule(name, items, notes){
  let target = db.services.find(x => x.name === name);
  if (target && confirm(`There is already a schedule called “${name}”.\n\nOK = replace it with the one from the file\nCancel = keep both`)) { target.items = items; if (notes) target.notes = notes; }
  else { target = {id: uid(), name: target ? `${name} (opened ${new Date().toLocaleDateString()})` : name, items, ...(notes ? {notes} : {})}; db.services.push(target); }
  db.currentServiceId = target.id; ui.selItemId = null; ui.preview = null;
  return target;
}
async function openScheduleFile(f){
  const ents = await unzipEntries(asBlob(f)), man0 = ents.find(e => e.name === 'schedule.json');
  if (!man0) throw new Error('not a SanctuaryCue schedule file');
  let m; try { m = cleanJSON(JSON.parse(new TextDecoder().decode(await inflateEntry(man0, IMPORT_MAX.json)))); } catch (e) { throw new Error(/more than/.test(e.message) ? e.message : 'not a SanctuaryCue schedule file'); }
  const probs = scheduleFileProblems(m);
  if (probs.length) throw new Error(probs.length === 1 ? probs[0] : probs.join('; '));
  toast(`Opening “${m.schedule.name}”…`);
  // Everything is read and checked before anything is written (1.39.2). The media: files.js planImportMedia.
  await pdLoadAll(); await PD_TIDY;
  const notes = [], plan = await planImportMedia(ents, /^(?:media|audio)\/([\w-]+)$/, m.blobs), list = [...(m.media || []), ...(m.audio || [])];
  notes.push(...planNotes(plan, list));
  const media = planMediaItems(m.media, plan, db.media), audio = planMediaItems(m.audio, plan, db.audio), ids = plan.put.map(x => x.id);
  if (plan.map.size) for (const k of ['songs', 'presentations', 'themes', 'decks', 'schedule']) mediaRemap(m[k], plan.map);
  // the designed presentations: new ones, and newer versions of those here (a local draft stays a draft)
  const decks = m.decks && typeof m.decks === 'object' && !Array.isArray(m.decks) ? m.decks : {}, jobs = new Map();
  for (const x0 of m.presentations || []) { if (!x0 || x0.kind !== 'visual') continue;
    const x = pdCleanEntry(x0), ex = pres(x.id), why = pdRecordProblem(Object.hasOwn(decks, x.id) ? decks[x.id] : null), deck = why ? null : pdClean(decks[x.id]);
    if (!deck) { notes.push(`The designed presentation “${x.title}” is ${why} in the file${ex ? ': the one here is used' : ', so it could not be opened'}`); continue; }
    if (!ex) jobs.set(x.id, {id: x.id, deck, entry: {...x, rev: 0}, minRev: deck.rev || 0});
    else if (ex.kind === 'visual' && (deck.rev || 0) > (ex.rev || 0)) jobs.set(x.id, {id: x.id, deck, minRev: deck.rev || 0, keepDraft: true});
    else if (ex.kind === 'visual' && PD_PUB.get(ex.id) && !pdSameDeck(deck, PD_PUB.get(ex.id))) notes.push(`“${ex.title}” is not the same in the file: yours (version ${ex.rev}) was kept`); }
  mediaTrash(ids);   // (stopped half way: the next start removes what nothing uses)
  try { await idb.putAll(plan.put); if (jobs.size) await pdPublishAll([...jobs.values()]); }
  catch (e) { await idb.delAll(ids).catch(() => {}); throw e; }
  // written: now the library, at one go
  db.media.push(...media); db.audio.push(...audio); mlClean(db);   // (one that was in the recycle bin leaves it)
  for (const x of m.youtube || []) if (!db.youtube.some(y => y.id === x.id)) db.youtube.push(x);
  for (const x of m.themes || []) if (!db.themes.some(t => t.id === x.id)) db.themes.push(x);
  const norm = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim(), n = {added: 0, updated: 0, same: 0}, songMap = {}, presMap = {};
  for (const x of m.songs || []) {
    const ex = song(x.id) || db.songs.find(o => (x.ccli && o.ccli === x.ccli && norm(o.text) === norm(x.text)) || (norm(o.title) === norm(x.title) && norm(o.text) === norm(x.text)));
    if (!ex) { db.songs.push({arrangements: [], lines: '', ...x}); n.added++; songMap[x.id] = x.id; continue; }
    songMap[x.id] = ex.id;
    if (ex.id === x.id && JSON.stringify(ex) !== JSON.stringify(x)) { Object.assign(ex, x); n.updated++; } else n.same++;
  }
  for (const x0 of m.presentations || []) {
    if (x0 && x0.kind === 'visual') {   // 1.39: a designed presentation comes with its deck (published above)
      const id = pdCleanEntry(x0).id, j = jobs.get(id), ex = pres(id);
      if (j && !ex) { db.presentations.push({...j.entry, ...pdEntryFields(PD_PUB.get(id))}); n.added++; } else if (j) n.updated++; else if (ex) n.same++; else continue;
      presMap[x0.id] = id; continue;
    }
    const x = x0;
    const ex = pres(x.id) || (!x.pptx && x.kind !== 'visual' && db.presentations.find(o => !o.pptx && o.kind !== 'visual' && norm(o.title) === norm(x.title) && norm(o.text) === norm(x.text)));
    if (!ex) { db.presentations.push(x); n.added++; presMap[x.id] = x.id; continue; }
    presMap[x.id] = ex.id;
    if (ex.id === x.id && JSON.stringify(ex) !== JSON.stringify(x)) { Object.assign(ex, x); n.updated++; } else n.same++;
  }
  const itemMap = new Map(), newId = old => { const id = uid(); itemMap.set(old, id); return id; };
  const items = m.schedule.items.map(it => ({...structuredClone(it), id: newId(it.id),
    ...(it.songId ? {songId: songMap[it.songId] || it.songId} : {}), ...(it.presId ? {presId: presMap[it.presId] || it.presId} : {})}));
  const target = addSchedule(m.schedule.name || 'Schedule', items, m.schedule.notes);
  for (const k of ['plan', 'start']) if (m.schedule[k] !== undefined) target[k] = m.schedule[k]; planCleanService(target);   // 1.43: the plan and start time
  { const cues = ltCuesClean(m.schedule.ltCues).map(c => ({...c, id: uid(), itemId: itemMap.get(c.itemId) || ''})).filter(c => c.on === 'clock' || c.itemId); if (cues.length) target.ltCues = cues; else delete target.ltCues; }   // 1.41: timed lower thirds
  save(); renderAll(); broadcast();
  modal('Schedule opened', `<p><b>${esc(target.name)}</b> — ${items.length} item${items.length === 1 ? '' : 's'}, now the current schedule.</p>
    <p class="muted">Library: ${n.added} added${n.updated ? `, ${n.updated} updated to the version in the file` : ''}${n.same ? `, ${n.same} already here` : ''}.</p>${notes.length ? `<ul>${notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`);
}
function openFilesFromWindows(){
  if (!host || !host.takeOpenFiles) return;
  host.takeOpenFiles().then(list => { if (!list || !list.length) return;
    const bad = list.filter(x => x.error); bad.forEach(x => toast(`Could not open ${x.name}: ${x.error}`));
    const ok = list.filter(x => !x.error); if (ok.length) importFiles(ok); });
}

