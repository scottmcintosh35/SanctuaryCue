"use strict";
/* ------------------------------------------------------------------ */
/* AUDIO — library, import (with conversion) and the player            */
/* ------------------------------------------------------------------ */
const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|wav|wave|flac|ogg|oga|opus|weba|aif|aiff|aifc|wma|alac|ac3|eac3|amr|awb|ape|wv|mp2|mpa|caf|mka|dts|3ga|ra)$/i;
const audioItem = id => db.audio.find(a => a.id === id);
const fmtDur = s => !isFinite(s) || s == null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function probeAudio(blob){
  const u = URL.createObjectURL(blob), a = new Audio();
  return new Promise(res => {
    const done = v => { clearTimeout(t); a.removeAttribute('src'); a.load(); URL.revokeObjectURL(u); res(v); };
    const t = setTimeout(() => done(null), 15000);
    a.onloadedmetadata = () => done(isFinite(a.duration) && a.duration > 0 ? a.duration : 0);
    a.onerror = () => done(null);
    a.preload = 'metadata'; a.src = u;
  });
}
/* AIFF / AIFC (uncompressed) → WAV, so it plays without any converter. */
function aiffToWav(buf){
  const v = new DataView(buf), id = o => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buf.byteLength < 12 || id(0) !== 'FORM' || !/^AIF[FC]$/.test(id(8))) return null;
  let ch = 0, bits = 0, rate = 0, comp = 'NONE', data = null;
  for (let o = 12; o + 8 <= buf.byteLength;) {
    const cid = id(o), len = v.getUint32(o + 4), b = o + 8;
    if (cid === 'COMM') { ch = v.getUint16(b); bits = v.getUint16(b + 6);
      const exp = (v.getUint16(b + 8) & 0x7fff) - 16383, hi = v.getUint32(b + 10); rate = Math.round(hi * Math.pow(2, exp - 31));
      if (id(8) === 'AIFC' && len >= 22) comp = id(b + 18); }
    else if (cid === 'SSND') { const off = v.getUint32(b); data = new Uint8Array(buf, b + 8 + off, Math.min(len - 8 - off, buf.byteLength - b - 8 - off)); }
    o = b + len + (len & 1);
  }
  if (!data || !ch || !rate || ![8, 16, 24, 32].includes(bits) || !['NONE', 'sowt', 'twos'].includes(comp)) return null;
  const bps = bits / 8, n = data.length - data.length % (bps * ch), out = new Uint8Array(44 + n), w = new DataView(out.buffer);
  const str = (o, s) => [...s].forEach((c, i) => out[o + i] = c.charCodeAt(0));
  str(0, 'RIFF'); w.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, ch, true);
  w.setUint32(24, rate, true); w.setUint32(28, rate * ch * bps, true); w.setUint16(32, ch * bps, true); w.setUint16(34, bits, true); str(36, 'data'); w.setUint32(40, n, true);
  const little = comp === 'sowt';
  for (let i = 0; i < n; i += bps) for (let k = 0; k < bps; k++) out[44 + i + k] = bps === 1 ? (data[i] + 128) & 255 : data[i + (little ? k : bps - 1 - k)];
  return new Blob([out], {type: 'audio/wav'});
}
async function importAudio(f, replaceId){   // → the entry; {same: entry} when it was in the library already (1.46)
  let blob = f, dur = await probeAudio(f), how = '';
  if (dur == null && /\.(aif|aiff|aifc)$/i.test(f.name)) { const w = aiffToWav(await f.arrayBuffer()); if (w) { blob = w; dur = await probeAudio(w); how = 'converted from AIFF'; } }
  if (dur == null) {
    if (!host || !host.audioConvert) throw new Error('this format needs the desktop app with FFmpeg to convert it');
    toast(`Converting ${f.name}…`);
    const r = await host.audioConvert(new Uint8Array(await f.arrayBuffer()), f.name);
    if (r.error === 'noffmpeg') throw new Error('this format needs FFmpeg to convert it (Media → Audio → Converter)');
    if (r.error) throw new Error('could not convert: ' + r.error);
    blob = new Blob([r.bytes], {type: 'audio/mp4'}); dur = await probeAudio(blob); how = 'converted to AAC';
    if (dur == null) throw new Error('converted, but the result still would not play');
  }
  if (replaceId) { const a = audioItem(replaceId); await idb.put(replaceId, blob); Object.assign(a, {file: f.name, dur, how}); return a; }
  { const t = await mediaTwin(blob, 'audio'); if (t) { if (t.bin) mediaRestoreQuiet(t.id); return {same: audioItem(t.id), back: !!t.bin}; } }
  const id = uid(); await idb.put(id, blob);
  const a = {id, name: f.name.replace(/\.[^.]+$/, ''), file: f.name, dur, how, added: Date.now()}; db.audio.push(a); return a;
}

const AP = {el: null, id: null, fadeT: null};
function audioEl(){
  if (AP.el) return AP.el;
  const a = AP.el = new Audio(); a.preload = 'auto'; if (REHEARSAL) a.muted = !RHT.sound;
  a.ontimeupdate = updAudioBar; a.onplay = a.onpause = a.onended = a.onloadedmetadata = () => { renderAudioBar(); if (ui.tab === 'media') markPlaying(); };
  a.onerror = () => { if (AP.id) toast('This audio file could not be played'); };
  return a;
}
async function applySink(){ if (REHEARSAL) return;   // the usual speakers, never the output chosen for the services
  const a = audioEl(), id = db.settings.audioSink || '';
  if (a.setSinkId && a.sinkId !== id) try { await a.setSinkId(id); } catch { if (id) { toast('That audio output is not available: using the default'); db.settings.audioSink = ''; save(); } } }
async function playAudio(id, {restart = false, loop} = {}){
  const it = audioItem(id); if (!it) return toast('That audio file is missing'); mediaUsed(id); if (REHEARSAL) rhLog('do', `Audio: “${it.name}”${RHT.sound ? '' : ' (without sound)'}`);
  const a = audioEl(); clearInterval(AP.fadeT); AP.fadeT = null;
  if (AP.id !== id) { const u = await opMediaURL(id); if (!u) return toast('That audio file is missing'); a.src = u; AP.id = id; restart = false; }
  else if (restart || a.ended) a.currentTime = 0;
  if (loop != null) a.loop = loop;
  a.volume = db.settings.audioVol ?? 1; await applySink();
  try { await a.play(); } catch (e) { toast('Could not play: ' + e.message); }
  renderAudioBar();
}
function pauseAudio(){ if (AP.el) AP.el.pause(); }
function stopAudio(){ if (!AP.el) return; clearInterval(AP.fadeT); AP.fadeT = null; AP.el.pause(); AP.el.currentTime = 0; AP.el.volume = db.settings.audioVol ?? 1; renderAudioBar(); }
function fadeOutAudio(sec = 3){
  const a = AP.el; if (!a || a.paused) return; clearInterval(AP.fadeT);
  const v0 = a.volume, t0 = performance.now();
  AP.fadeT = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / (sec * 1000)); a.volume = v0 * (1 - k);
    if (k >= 1) { clearInterval(AP.fadeT); AP.fadeT = null; a.pause(); a.currentTime = 0; a.volume = db.settings.audioVol ?? 1; renderAudioBar(); } }, 40);
}
function renderAudioBar(){
  const B = $('#audBox'); if (!B) return; const a = AP.el, it = AP.id && audioItem(AP.id);
  $('#audName').textContent = it ? it.name : 'nothing loaded';
  $('#audPlay').textContent = a && !a.paused ? '❚❚ Pause' : '▶ Play';
  $('#audPlay').disabled = $('#audStop').disabled = $('#audFade').disabled = !it;
  $('#audLoop').checked = !!(a && a.loop);
  B.classList.toggle('playing', !!(a && !a.paused));
  updAudioBar();
}
function updAudioBar(){
  const a = AP.el; if (!$('#audSeek')) return;
  const d = a && isFinite(a.duration) ? a.duration : 0, t = a ? a.currentTime : 0;
  if (!AP.seeking) $('#audSeek').value = d ? Math.round(t / d * 1000) : 0;
  $('#audTime').textContent = d ? `${fmtDur(t)} / ${fmtDur(d)}  −${fmtDur(d - t)}` : '';
}
function wireAudioBar(){
  $('#audPlay').onclick = () => { const a = AP.el; if (a && !a.paused) pauseAudio(); else if (AP.id) playAudio(AP.id); };
  $('#audStop').onclick = stopAudio; $('#audFade').onclick = () => fadeOutAudio(3);
  $('#audLoop').onchange = e => { audioEl().loop = e.target.checked; };
  const sk = $('#audSeek');
  sk.onpointerdown = () => AP.seeking = true; sk.onpointerup = () => AP.seeking = false;
  sk.oninput = () => { const a = AP.el; if (a && isFinite(a.duration)) { a.currentTime = sk.value / 1000 * a.duration; updAudioBar(); } };
  const vol = $('#audVol'); vol.value = Math.round((db.settings.audioVol ?? 1) * 100);
  vol.oninput = () => { db.settings.audioVol = vol.value / 100; if (AP.el && !AP.fadeT) AP.el.volume = db.settings.audioVol; };
  vol.onchange = () => save();
  renderAudioBar();
}
function markPlaying(){ document.querySelectorAll('#libMain [data-aid]').forEach(r => r.classList.toggle('playing', r.dataset.aid === AP.id && AP.el && !AP.el.paused)); }
function audioListHTML(list){
  return `<table class="lt audlist"><thead><tr><th style="width:28px"></th><th style="width:44px"></th><th>Title</th><th style="width:70px">Length</th><th class="muted">File</th><th style="width:150px"></th></tr></thead><tbody>
    ${list.map(a => `<tr class="${MEDIA_SEL.has(a.id) ? 'picked' : ''}" data-aid="${a.id}" draggable="true" data-newtype="audio" data-newid="${a.id}"><td><input type="checkbox" data-mck="${a.id}" ${MEDIA_SEL.has(a.id) ? 'checked' : ''} title="Choose" aria-label="Choose “${esc(a.name)}”"></td><td><button class="sm" data-play="${a.id}" title="Play">▶</button></td>
      <td>${a.fav ? '★ ' : ''}${esc(a.name)}${(a.tags || []).map(t => ` <span class="tagchip">${esc(t)}</span>`).join('')}</td><td class="muted">${fmtDur(a.dur)}</td><td class="muted" title="${esc(a.how || '')}">${esc(a.file || '')}${a.how ? ' · ' + esc(a.how) : ''}</td>
      <td style="text-align:right"><button class="sm" data-aadd="${a.id}" title="Add to schedule">＋</button> <button class="sm" data-mview="${a.id}" title="Listen to it here, with its details">🔍</button> <button class="sm" data-medit="${a.id}" title="Name, folder, tags">✎</button> <button class="sm" data-arep="${a.id}" title="Replace the file (keeps it in every schedule)">⇄</button> <button class="sm" data-adel="${a.id}" title="Delete “${esc(a.name)}”">✕</button></td></tr>`).join('')}</tbody></table>`;
}
function wireAudioList(P){
  P.querySelectorAll('[data-play]').forEach(b => b.onclick = () => { const id = b.dataset.play; if (AP.id === id && AP.el && !AP.el.paused) pauseAudio(); else playAudio(id, {restart: AP.id !== id}); });
  P.querySelectorAll('[data-aid]').forEach(r => r.ondblclick = e => { if (!/^(BUTTON|INPUT)$/.test(e.target.tagName)) playAudio(r.dataset.aid, {restart: true}); });
  P.querySelectorAll('[data-aadd]').forEach(b => b.onclick = () => addToService({type: 'audio', audioId: b.dataset.aadd}));
  P.querySelectorAll('[data-arep]').forEach(b => b.onclick = () => replaceMediaFile('audio', b.dataset.arep));
  P.querySelectorAll('[data-adel]').forEach(b => b.onclick = () => mediaDelete([b.dataset.adel]));
  markPlaying();
}
async function audioSettingsHTML(){
  let outs = [];
  try { outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications'); } catch {}
  const ff = host && host.ffmpegInfo ? await host.ffmpegInfo() : null;
  return `<div class="side-h">Play through</div><select id="audSink" style="width:100%"><option value="">System default output</option>
      ${outs.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === db.settings.audioSink ? 'selected' : ''}>${esc(d.label || 'Output ' + (i + 1))}</option>`).join('')}</select>
    <div class="side-h">Converter</div>
    <p class="muted" style="margin:0 0 6px">MP3, AAC / M4A, WAV, FLAC, OGG, Opus and WebM play as they are; AIFF is converted automatically.
      ${ff ? `WMA, ALAC, AC3 and other formats are converted to AAC with <b>FFmpeg</b> (found).` : `To import WMA, ALAC, AC3 and other formats, install <b>FFmpeg</b> and point SanctuaryCue at <b>ffmpeg.exe</b>.`}</p>
    ${host && host.ffmpegChoose ? `<button class="sm" id="ffPick">${ff ? 'Change FFmpeg…' : 'Find ffmpeg.exe…'}</button>` : ''}`;
}
async function importFilesNow(files){
  let songs = 0, media = 0, audio = 0, decks = 0, same = 0; const bibles = [], failed = [], notes = [], packs = [], newSongs = [];
  const big = (f, max) => f.size > max && (failed.push(`${f.name}: too large to import (${Math.round(f.size / 1048576)} MB; the limit for this kind of file is ${Math.round(max / 1048576)} MB)`), true);
  const bibleFrom = async (bytes, name) => { try { bibles.push((await importBibleBytes(bytes, name)).abbr); } catch (e) { failed.push(`${name.replace(/^.*[\\/]/, '')}: ${e.message}`); } };
  for (const f of files) {
    const n = f.name.toLowerCase();
    if (n.endsWith('.sancue')) { try { await openScheduleFile(f); } catch (e) { failed.push(`${f.name}: ${e.message}`); } continue; }
    if (n.endsWith('.sancuepres')) { try { const p = await pdImportFile(f, notes); decks++; toast(`Opened “${p.title}”`); } catch (e) { failed.push(`${f.name}: ${e.message}`); } continue; }
    if (n.endsWith('.sancuemedia')) { try { const r = await mediaFileImport(f); if (r.said) packs.push(r.said); notes.push(...r.notes); } catch (e) { failed.push(`${f.name}: ${e.message}`); } continue; }
    if (/\.(ewsx|ewp|ewpx)$/.test(n)) { try { await importEasyWorship(f); } catch (e) { failed.push(`${f.name}: ${e.message}`); } continue; }
    if (PPT_EXT.test(n)) { try { await importPowerPoint(f); decks++; } catch (e) { failed.push(`${f.name}: ${e.message}`); } continue; }
    if (/\.(xml|json|txt|usr|cho|crd|pro|chopro|chordpro)$/.test(n) && big(f, n.endsWith('.json') ? IMPORT_MAX.json : n.endsWith('.xml') ? IMPORT_MAX.xml : IMPORT_MAX.text)) continue;
    if (n.endsWith('.xml')) { toast(`Importing ${f.name}…`); await bibleFrom(new Uint8Array(await f.arrayBuffer()), f.name); continue; }
    if (n.endsWith('.zip')) {
      try { const ents = await unzipEntries(f); if (ents.some(en => en.name === 'media.json')) { const r = await mediaFileImport(f); if (r.said) packs.push(r.said); notes.push(...r.notes); continue; }   // media exported as a ZIP (1.46)
        for (const en of ents.filter(en => /\.xml$/i.test(en.name))) { toast(`Importing ${en.name.replace(/^.*\//, '')}…`); await bibleFrom(await inflateEntry(en, IMPORT_MAX.xml), en.name); } }
      catch (e) { failed.push(`${f.name}: ${e.message}`); }
      continue; }
    if (f.type.startsWith('audio/') || (!f.type.startsWith('video/') && AUDIO_EXT.test(n))) { try { const a = await importAudio(f); if (a.same) same++; else audio++; } catch (e) { failed.push(`${f.name}: ${e.message}`); } continue; }
    if (f.type.startsWith('image/') || f.type.startsWith('video/')) { const id = uid();   // 1.46: exactly the same file twice is one file
      try { const t = await mediaTwin(f, 'media'); if (t) { if (t.bin) mediaRestoreQuiet(t.id); same++; continue; } await idb.put(id, f); db.media.push(mlCleanEntry({id, name: f.name, type: f.type.startsWith('video') ? 'video' : 'image', added: Date.now(), folder: ui.tab === 'media' ? ui.mediaFolder || '' : ''})); media++; } catch (e) { failed.push(`${f.name}: ${e.message}`); } }
    else if (n.endsWith('.json')) { try { const d = cleanJSON(JSON.parse(await f.text())); if (d && d.format === SONGS_FILE) { if (!Array.isArray(d.songs) || d.version > 1) failed.push(`${f.name}: ${d.version > 1 ? 'it was saved by a newer version of SanctuaryCue' : 'its list of songs is damaged'}`); else newSongs.push(...d.songs.filter(s => s && typeof s === 'object').map(songClean)); continue; }
        const probs = libraryProblems(d);
        if (probs.length) { failed.push(`${f.name}: not a SanctuaryCue backup that can be used (${probs[0]})`); continue; }
        const nd = (d.songs || []).length, ns = (d.services || []).length;
        if (confirm(`Replace your whole library (${db.songs.length} songs, ${db.services.length} schedules) with this backup (${nd} songs, ${ns} schedules)?${nd + ns < (db.songs.length + db.services.length) / 2 ? '\n\n⚠ The backup has far less in it than your library now.' : ''}\n\nOK = replace everything (Ctrl+Z undoes it until you close SanctuaryCue) · Cancel = just add its songs`)) {
          // 1.39.2: with its designed presentations, all of it or none
          const decks = d._backup && d._backup.decks; delete d._backup; let r; try { r = await pdReplaceLibrary(migrate(d), decks); } catch (e) { failed.push(`${f.name}: not imported, your library is as it was (${e && e.message || e})`); continue; }
          for (const x of r.problems) failed.push(`${f.name}: ${pdProblemText([x])}${x.kept ? ', so it stays as it was on this computer' : ''}`); }
        else newSongs.push(...(d.songs || []).filter(s => s && typeof s === 'object').map(songClean));
        db = migrate(db); } catch { failed.push(`${f.name}: not a valid SanctuaryCue backup`); toast('Not a valid SanctuaryCue backup'); } }
    else if (/\.(txt|usr|cho|crd|pro|chopro|chordpro)$/.test(n)) newSongs.push(parseSongFile(await f.text(), f.name));
  }
  if (newSongs.length) { const r = await songsAdd(newSongs); songs = r.added; if (r.replaced) packs.push(`${mlPlural(r.replaced, 'song')} with new words`); if (r.same + r.kept) packs.push(`${mlPlural(r.same + r.kept, 'song')} here already`); }
  save(); renderAll(); broadcast();
  if (decks) { ui.tab = 'pres'; renderLeft(); }
  const done = [decks && `${decks} presentation(s)`, songs && `${songs} song(s)`, media && `${media} media file(s)`, audio && `${audio} audio file(s)`, ...packs, same && `${same} already in Media`, bibles.length && `Bibles: ${bibles.join(', ')}`].filter(Boolean).join(' · ');
  if (failed.length) modal('Some files were not imported', `${done ? `<p>Imported: ${esc(done)}</p>` : ''}<ul>${[...failed, ...notes].map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
  else if (notes.length) modal('Imported', `<p>${esc(done)}</p><ul>${notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
  else if (done) toast(done + ' imported');
  else if (!files.some(f => /\.(sancue|sancuepres|sancuemedia|ewsx|ewp|ewpx)$/i.test(f.name))) toast('Nothing to import in that file');
}

