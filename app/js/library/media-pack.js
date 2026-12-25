"use strict";
/* --- media to take along (.sancuemedia), and the packs that come with SanctuaryCue (1.46) ---
   A media file is an ordinary ZIP: the pictures, videos and audio under their own names, and media.json with their
   folders, tags, collections and licences. Saved as .zip it opens anywhere; either kind comes back in here. What is in
   a file somebody sends is checked before anything is stored: its list (model.js), each file whole (its checksum), and
   of a kind that belongs in Media. --- */
const MP_MAX = 1500 * 1048576;   // it is put together in memory
async function mediaExportUI(ids, name, cols = []){
  await miLoad(); const ms = ids.map(mediaAny).filter(Boolean); if (!ms.length) return toast('There is nothing in it to export'); for (const m of ms) if (!mediaInfo(m.id).size) await miWant(m.id, m.type || 'audio');
  const size = ms.reduce((n, m) => n + (mediaInfo(m.id).size || 0), 0), bare = ms.filter(m => !m.licence && !m.stockFile).length;
  const m = modal(`Export ${mlPlural(ms.length, 'file')}`, `<label for="mxN">Name</label><input id="mxN" style="width:100%" value="${esc(name || (ms.length === 1 ? ms[0].name.replace(/\.[^.]+$/, '') : 'Church media'))}">
    <div style="margin-top:10px"><label class="chk"><input type="radio" name="mxK" value="media" checked> A SanctuaryCue media file <span class="muted">(for another computer with SanctuaryCue: keeps folders, tags and collections)</span></label>
    <label class="chk" style="margin-top:6px"><input type="radio" name="mxK" value="zip"> A ZIP file <span class="muted">(the same, and Windows opens it like a folder)</span></label></div>
    <p class="muted" style="margin-bottom:0">About ${mlSize(size) || '0 KB'}.${bare ? ` ${bare === ms.length ? 'None of them says' : `${bare} of them don’t say`} where it is from: before you give media to another church, make sure its licence allows that (✎ → “Where it is from”).` : ''}</p>`,
    () => { if (size > MP_MAX) { toast(`That is ${mlSize(size)}: one file can hold ${mlSize(MP_MAX)}. Export fewer at a time.`); return false; } const kind = m.querySelector('[name=mxK]:checked').value, n = mlLine($('#mxN', m).value, 80) || 'Church media';
      (async () => { toast('Putting the file together…'); const r = await mediaFileBuild(ms.map(x => x.id), n, cols); await saveFileAs(`${n}.${kind === 'zip' ? 'zip' : 'sancuemedia'}`, new Blob([r.zip]), kind); if (r.missing.length) toast(`${mlPlural(r.missing.length, 'file')} could not be included: missing`); })().catch(e => toast('Not exported: ' + (e && e.message || e))); }, 'Export…');
}
async function mediaFileBuild(ids, name, cols = []){
  const files = [], taken = new Set(), missing = [], man = {format: ML_FILE, version: ML_FILE_VERSION, name, saved: new Date().toISOString(), media: [], audio: [], blobs: {}, cols: []}, set = new Set();
  for (const id of ids) { const m = mediaAny(id), b = m && await idb.get(id); if (!b) { missing.push(m ? m.name : id); continue; } const kind = m.type ? 'media' : 'audio', path = 'files/' + mlFileName(m.name, b.type, taken);
    man[kind].push(mlFileEntry({...m, licence: m.licence || (m.stockFile ? 'Comes with SanctuaryCue, free to use' : undefined)}, kind)); man.blobs[id] = {path, type: b.type || ''}; files.push({name: path, data: new Uint8Array(await b.arrayBuffer())}); set.add(id); }
  for (const c of cols.length ? cols : db.mediaCols) { const l = c.ids.filter(x => set.has(x)); if (l.length) man.cols.push({id: c.id, name: c.name, ids: l}); }
  return {zip: zipStore([{name: 'media.json', data: new TextEncoder().encode(JSON.stringify(man, null, 1))}, ...files]), missing, man};
}
// Reads and checks a file; nothing is stored. → {name, items: [{entry, kind, blob, here: id | '', bin}], cols}
async function mediaFileRead(f){
  const ents = await unzipEntries(asBlob(f)), head = ents.find(e => e.name === 'media.json'); if (!head) throw new Error('not a SanctuaryCue media file');
  let m; try { m = cleanJSON(JSON.parse(new TextDecoder().decode(await inflateEntry(head, 16 * 1048576)))); } catch { throw new Error('its list of media can’t be read'); }
  const bad = mlFileProblems(m); if (bad.length) throw new Error(bad.join('; ')); if ((m.media || []).length + (m.audio || []).length > 5000) throw new Error('it has more than 5000 files');
  const at = new Map(ents.map(e => [e.name, e])), items = [], notes = [], seen = new Set();
  for (const kind of ['media', 'audio']) for (const x of m[kind] || []) { const e = mlFileEntry(x, kind); if (!e || seen.has(e.id)) { notes.push('an entry in its list could not be used'); continue; } seen.add(e.id);
    const b = Object.hasOwn(m.blobs || {}, e.id) ? m.blobs[e.id] : null, en = b && typeof b.path === 'string' && at.get(b.path); if (!en) { notes.push(`“${e.name}” is not in the file`); continue; }
    const bytes = await inflateEntry(en); if (crc32(bytes) !== en.crc) throw new Error(`it is damaged (“${e.name}” is not whole); nothing was imported`);
    const want = kind === 'audio' ? /^(audio|video)\/[\w.+-]+$/ : e.type === 'video' ? /^video\/[\w.+-]+$/ : /^image\/[\w.+-]+$/, type = typeof b.type === 'string' && want.test(b.type) ? b.type : kind === 'audio' ? 'audio/mpeg' : e.type === 'video' ? 'video/mp4' : 'image/png', blob = new Blob([bytes], {type}), twin = await mediaTwin(blob, kind);
    items.push({entry: e, kind, blob, here: twin ? twin.id : '', bin: !!(twin && twin.bin)}); }
  return {name: mlLine(m.name, 80) || 'Media', items, cols: mlCleanCols(m.cols), notes};
}
// how: 'merge' (what is here already is used, with the folders and tags of the file added), 'skip' (left as it is) or 'both' (added again)
async function mediaFileAdd(r, how = 'merge', col = ''){
  const map = new Map(), put = [], add = [], n = {added: 0, same: 0, back: 0}, now = Date.now();
  for (const x of r.items) { if (x.here && how !== 'both') { map.set(x.entry.id, x.here); n.same++; if (x.bin) n.back += mediaRestoreQuiet(x.here); const o = mediaAny(x.here);
      if (o && how === 'merge') { o.tags = [...(o.tags || []), ...(x.entry.tags || [])]; o.folder ||= x.entry.folder; o.cat ||= x.entry.cat; o.licence ||= x.entry.licence; mlCleanEntry(o); } continue; }
    const id = x.here || mediaAny(x.entry.id) || mediaBinned(x.entry.id) || await idb.get(x.entry.id) ? uid() + uid().slice(0, 4) : x.entry.id; map.set(x.entry.id, id); put.push({id, blob: x.blob}); add.push([x.kind, {...x.entry, id, added: now}]); n.added++; }
  await idb.putAll(put); for (const [k, e] of add) (k === 'audio' ? db.audio : db.media).push(e);
  for (const c of r.cols) { const ids = c.ids.map(x => map.get(x)).filter(Boolean); if (!ids.length) continue; const o = db.mediaCols.find(y => y.name.toLowerCase() === c.name.toLowerCase()); if (o) o.ids = [...new Set([...o.ids, ...ids])]; else db.mediaCols.push({id: uid(), name: c.name, ids}); }
  if (col) { const o = db.mediaCols.find(y => y.name.toLowerCase() === col.toLowerCase()), ids = [...map.values()]; if (o) o.ids = [...new Set([...o.ids, ...ids])]; else db.mediaCols.push({id: uid(), name: col, ids}); }
  db.mediaFolders = mlCleanFolders([...db.mediaFolders, ...r.items.map(x => x.entry.folder || '')]); save(); return n;
}
function mediaRestoreQuiet(id){ const b = mediaBinned(id); if (!b || MEDIA_GOING.has(id)) return 0; (b.kind === 'audio' ? db.audio : db.media).push(b.item); db.mediaBin = db.mediaBin.filter(x => x !== b); return 1; }
// Asks only when some of it is here already. → words for what was done
async function mediaFileImport(f){
  toast(`Opening ${f.name || 'the media file'}…`); const r = await mediaFileRead(f), same = r.items.filter(x => x.here).length; if (!r.items.length) throw new Error('nothing in it could be used' + (r.notes.length ? `: ${r.notes[0]}` : ''));
  let how = 'merge'; if (same) how = await new Promise(res => { let v = ''; const m = modal(`Import “${r.name}”`, `<p style="margin-top:0">It has ${mlPlural(r.items.length, 'file')}. <b>${same}</b> of them ${same === 1 ? 'is' : 'are'} in Media already (exactly the same contents, whatever the name). For ${same === 1 ? 'that one' : 'those'}:</p>
      ${[['merge', 'Use the ones that are here, and add the file’s folders and tags to them'], ['skip', 'Use the ones that are here, and leave them as they are'], ['both', 'Add them again as copies']].map(([k, t], i) => `<label class="chk" style="margin:6px 0"><input type="radio" name="mfH" value="${k}" ${i ? '' : 'checked'}> ${t}</label>`).join('')}`, () => { v = m.querySelector('[name=mfH]:checked').value; }, 'Import'); onModalClosed(m, () => res(v)); });
  if (!how) return {said: '', notes: []}; const n = await mediaFileAdd(r, how); return {said: [n.added && `${mlPlural(n.added, 'media file')}`, n.same && `${n.same} already here`].filter(Boolean).join(', '), notes: r.notes};
}
/* ---- media packs ---- drawn by SanctuaryCue itself when they are added (so they take no room before), 1920 × 1080,
   original, free to use and to give away. One picture: [name, painter, …its colours]. The bundled backgrounds are a pack too. */
const MP_LICENCE = 'Drawn by SanctuaryCue: original, free to use and share';
const MEDIA_PACKS = [
  {id: 'christmas', n: 'Christmas', tags: ['Christmas'], d: 'Falling snow, warm lights and the star', p: [['Christmas snow', 'snow', '#0b1d3a', '#2a5b8f'], ['Christmas lights', 'bokeh', '#2b0a12', '#7d1f2b', '#f3c46a', '#e2574c', '#5fae6b'], ['Star over Bethlehem', 'star', '#070d24', '#21386b', '#fff2c4'], ['Evergreen and gold', 'bokeh', '#08211a', '#1d5a43', '#e8c777', '#fff3cf']]},
  {id: 'easter', n: 'Easter', tags: ['Easter'], d: 'Sunrise, the cross on the hill, spring colours', p: [['Easter sunrise', 'sunrise', '#3a1c4a', '#e0745a', '#ffd98a'], ['Three crosses', 'crosses', '#2a1838', '#c7604a', '#ffd08a'], ['Resurrection light', 'rays', '#13324f', '#f6e3ab'], ['Spring morning', 'bokeh', '#3d6b4a', '#a8cf8e', '#fff5d6', '#f7c6d4']]},
  {id: 'communion', n: 'Communion', tags: ['Communion'], d: 'Quiet, deep reds and candlelight', p: [['Communion red', 'silk', '#22060c', '#6d1626'], ['Candlelight', 'glow', '#140a06', '#e09a3c'], ['Vine and gold', 'silk', '#17120a', '#6b5326']]},
  {id: 'harvest', n: 'Harvest and Thanksgiving', tags: ['Harvest'], d: 'Fields and autumn light', p: [['Harvest fields', 'hills', '#f0b45a', '#b5672a', '#5b3216'], ['Autumn glow', 'bokeh', '#3a1c0a', '#9c4a16', '#f5b84b', '#e2703a'], ['Golden evening', 'sunrise', '#4a2412', '#d9822f', '#ffe1a0']]},
  {id: 'advent', n: 'Advent and Lent', tags: ['Advent', 'Lent'], d: 'Purples, calm enough for long texts', p: [['Advent violet', 'silk', '#160c2a', '#4a2f7a'], ['Waiting light', 'glow', '#120a22', '#a98be0'], ['Lent stillness', 'hills', '#6a5a80', '#43365c', '#1f1730']]},
  {id: 'plain', n: 'Calm backgrounds for words', tags: ['Worship'], d: 'Nothing that distracts from the lyrics', p: [['Calm blue', 'silk', '#071a2c', '#1c4e78'], ['Calm teal', 'silk', '#04201f', '#1a6260'], ['Calm slate', 'silk', '#14181d', '#3b4654'], ['Calm hills', 'hills', '#7fa3bd', '#3f6480', '#1a3346'], ['Light from above', 'rays', '#101a2c', '#9fc0e8']]}];
const mpRand = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function mediaPackDraw([name, how, a, b, ...more], w = 1920, h = 1080){
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), R = mpRand([...name].reduce((n, x) => n * 31 + x.charCodeAt(0) >>> 0, 7)), U = w / 1920;
  const fill = (stops, x0 = 0, y0 = 0, x1 = 0, y1 = h) => { const l = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => l.addColorStop(i / (stops.length - 1), s)); g.fillStyle = l; g.fillRect(0, 0, w, h); }, alpha = (hex, o) => hex + Math.round(o * 255).toString(16).padStart(2, '0');
  const orb = (x, y, r, col, o, soft = 0) => { const l = g.createRadialGradient(x, y, r * soft, x, y, r); l.addColorStop(0, alpha(col, o)); l.addColorStop(1, alpha(col, 0)); g.fillStyle = l; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const ridge = (y, amp, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); const p = R() * 6, q = R() * 6; for (let x = 0; x <= w; x += 12 * U) g.lineTo(x, y + Math.sin(x / (310 * U) + p) * amp + Math.sin(x / (127 * U) + q) * amp * .35); g.lineTo(w, h); g.fill(); };
  if (how === 'snow') { fill([a, b, '#dfeaf5']); for (let i = 0; i < 420; i++) { const r = (1.5 + R() * R() * 11) * U; orb(R() * w, R() * h, r * 1.6, '#ffffff', .25 + R() * .6, .3); } ridge(h * .9, 26 * U, '#f4f8fc'); }
  else if (how === 'bokeh') { fill([a, b], 0, 0, w, h); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 70; i++) { const r = (24 + R() * 110) * U, x = R() * w, y = R() * h, k = more[Math.floor(R() * more.length)]; g.fillStyle = alpha(k, .05 + R() * .16); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.lineWidth = 2 * U; g.strokeStyle = alpha(k, .12); g.stroke(); } g.globalCompositeOperation = 'source-over'; }
  else if (how === 'star') { fill([a, b]); for (let i = 0; i < 320; i++) orb(R() * w, R() * h * .8, (1.5 + R() * 3) * U, '#ffffff', .3 + R() * .6); const x = w * .68, y = h * .26, k = more[0]; orb(x, y, 420 * U, k, .35); g.fillStyle = k; for (const [rx, ry] of [[260, 5], [5, 330], [70, 3], [3, 90]]) { g.beginPath(); g.ellipse(x, y, rx * U, ry * U, 0, 0, 7); g.fill(); } orb(x, y, 60 * U, '#ffffff', 1); ridge(h * .84, 34 * U, '#0a1230'); ridge(h * .92, 24 * U, '#060a1c'); }
  else if (how === 'sunrise' || how === 'crosses') { fill([a, b, more[0]]); orb(w / 2, h * .74, 760 * U, more[0], .85); orb(w / 2, h * .74, 170 * U, '#fffbe8', .95, .5); ridge(h * .8, 24 * U, alpha(a, .55)); g.fillStyle = '#150a18'; g.beginPath(); g.moveTo(0, h); g.quadraticCurveTo(w / 2, h * (how === 'crosses' ? .6 : .82), w, h); g.fill(); if (how === 'crosses') for (const [dx, s] of [[-330, .72], [0, 1], [330, .72]]) { const x = w / 2 + dx * U, y = h * .84 + Math.abs(dx) * .1 * U; g.fillRect(x - 9 * s * U, y - 330 * s * U, 18 * s * U, 340 * s * U); g.fillRect(x - 92 * s * U, y - 250 * s * U, 184 * s * U, 18 * s * U); } }
  else if (how === 'rays') { fill([a, a]); orb(w / 2, -h * .1, w * .8, b, .7); g.save(); g.translate(w / 2, -h * .12); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 26; i++) { const t = (i / 25 - .5) * 2.3 + (R() - .5) * .08, s = .015 + R() * .05, L = h * 1.7, l = g.createRadialGradient(0, 0, 0, 0, 0, L); l.addColorStop(0, alpha(b, .3)); l.addColorStop(1, alpha(b, 0)); g.fillStyle = l; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(t - s) * L, Math.cos(t - s) * L); g.lineTo(Math.sin(t + s) * L, Math.cos(t + s) * L); g.fill(); } g.restore(); }
  else if (how === 'silk') { fill([a, b, a], 0, 0, w, h); for (let i = 0; i < 9; i++) { const y = h * (.05 + i * .12), p = R() * 6, m = (60 + R() * 90) * U, l = g.createLinearGradient(0, y - m, 0, y + m * 2.4); l.addColorStop(0, alpha(b, 0)); l.addColorStop(.5, alpha(b, .3)); l.addColorStop(1, alpha(a, 0)); g.fillStyle = l; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 16 * U) g.lineTo(x, y + Math.sin(x / (420 * U) + p) * m); for (let x = w; x >= 0; x -= 16 * U) g.lineTo(x, y + m * 1.5 + Math.sin(x / (510 * U) + p + 1) * m); g.fill(); } }
  else if (how === 'glow') { fill([a, a]); for (const [x, y, r, o] of [[.5, 1.02, .75, .55], [.5, .95, .4, .5], [.2, 1.05, .35, .3], [.8, 1.05, .35, .3]]) orb(w * x, h * y, w * r, b, o); }
  else { fill([a, a]); orb(w * .7, h * .2, w * .5, '#ffffff', .35); const n = [b, ...more]; n.forEach((k, i) => ridge(h * (.5 + i * .2), (46 - i * 8) * U, k)); }
  // a fine grain, so the soft colours don't show as bands on a projector
  { const n = document.createElement('canvas'); n.width = n.height = 128; const q = n.getContext('2d'), d = q.createImageData(128, 128); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = R() * 255; d.data[i + 3] = 9; } q.putImageData(d, 0, 0); g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, w, h); }
  return c;
}
const packKey = (p, x) => `pack:${p.id}:${x[0]}`, packHas = (p, x) => db.media.some(m => m.stockFile === packKey(p, x));
async function mediaPackAdd(p){
  const put = [], add = []; let back = 0; for (const x of p.p) { const b = db.mediaBin.find(y => y.item.stockFile === packKey(p, x)); if (b) back += mediaRestoreQuiet(b.id); if (packHas(p, x)) continue; const c = mediaPackDraw(x), blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); c.width = c.height = 0; const id = uid(); put.push({id, blob}); add.push({id, name: x[0], type: 'image', stockFile: packKey(p, x), tags: [...p.tags], folder: 'Media packs/' + p.n, cat: 'Background', licence: MP_LICENCE, added: Date.now()}); }
  if (!add.length && !back) return 0; await idb.putAll(put); db.media.push(...add.map(mlCleanEntry)); save(); return add.length + back;
}
function openMediaPacks(){
  if (volNo('setup')) return; const m = modal('Media packs', `<p style="margin-top:0">Backgrounds that come with SanctuaryCue. They work without the internet, and you may use them and give them to others without asking. Each goes in its own folder in Media.</p>
    ${host && host.stockList ? '<div class="mppk row"><div class="grow"><b>Backgrounds and video loops</b><div class="muted">12 pictures and 6 moving backgrounds: light, clouds, waves</div></div><button class="sm acc" id="mpStock">Add</button></div>' : ''}
    ${MEDIA_PACKS.map(p => { const all = p.p.every(x => packHas(p, x)); return `<div class="mppk row"><div class="mpth">${p.p.slice(0, 5).map((x, i) => `<canvas data-pk="${p.id}:${i}" width="112" height="63" role="img" aria-label="${esc(x[0])}" title="${esc(x[0])}"></canvas>`).join('')}</div><div class="grow"><b>${esc(p.n)}</b><div class="muted">${p.p.length} pictures: ${esc(p.d)}</div></div><button class="sm ${all ? '' : 'acc'}" data-pack="${p.id}" ${all ? 'disabled' : ''}>${all ? '✓ In Media' : 'Add'}</button></div>`; }).join('')}
    <p class="muted" style="margin-bottom:0">You have your own? Choose media (or a collection), ⇪ Export…, and open that file on another computer with ＋ Add.</p>`);
  m.querySelector('.card').classList.add('wide'); m.querySelectorAll('[data-pk]').forEach(c => { const [id, i] = c.dataset.pk.split(':'), d = mediaPackDraw(MEDIA_PACKS.find(p => p.id === id).p[+i], 224, 126); c.getContext('2d').drawImage(d, 0, 0, 112, 63); });
  if ($('#mpStock', m)) $('#mpStock', m).onclick = () => importStock(true);
  m.querySelectorAll('[data-pack]').forEach(b => b.onclick = async () => { const p = MEDIA_PACKS.find(x => x.id === b.dataset.pack); b.disabled = true; b.textContent = 'Drawing…'; try { const n = await mediaPackAdd(p); b.textContent = '✓ In Media'; b.classList.remove('acc'); toast(`${mlPlural(n, 'picture')} added in “Media packs/${p.n}”`); renderMedia(); } catch (e) { b.disabled = false; b.textContent = 'Add'; toast('Not added: ' + (e && e.message || e)); } });
}
