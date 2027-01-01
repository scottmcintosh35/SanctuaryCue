"use strict";
/* ------------------------------------------------------------------ */
/* Crash recovery: what is on the screens is remembered, so after a    */
/* crash SanctuaryCue comes back on the same slide                     */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Automatic backups: once a day the library goes to a folder the      */
/* person chose (USB stick, OneDrive…); media, audio and imported      */
/* Bibles are copied once each                                         */
/* ------------------------------------------------------------------ */
const BK_LAST = 'sanctuary-backup-last', BK_DIRTY = 'sanctuary-backup-dirty';
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function runBackup(manual){
  const st = db.settings;
  if (!host || !host.backupLibrary) return manual && toast('Backups work in the SanctuaryCue desktop app');
  if (!st.backupRoot) { if (manual) openBackups(); return; }
  // a library that started empty because the stored one couldn't be read is not backed up by itself (it would replace
  // today's good backup); the person restores first, or backs up on purpose
  if (DB_DAMAGED && !manual) { host.log?.('warn', 'automatic backup skipped: the stored library could not be read at start-up'); return; }
  if (DB_DAMAGED && manual && !confirm('Your library couldn\'t be read when SanctuaryCue started, so it may be nearly empty. Back it up anyway?\n\n(Today\'s earlier backup is kept beside it.)')) return;
  // one backup at a time; asking while one runs (closing the app, say) waits for that one instead of skipping it
  if (runBackup.p) return runBackup.p;
  runBackup.p = runBackupNow(manual).finally(() => { runBackup.p = null; });
  return runBackup.p;
}
async function runBackupNow(manual){
  const st = db.settings;
  try { localStorage.setItem(BK_DIRTY, '0');
    // the designed presentations' decks (1.39), and what could not be read of them (1.39.2): that backup is not a good one
    // the library is taken at the same moment as its decks: what is made while the media are read is in the next backup
    const {decks, problems} = await pdBackupPayload(), lib = JSON.stringify(db);
    // 1.39.2: PowerPoint slides' pictures too, and any picture or video only a deck or its draft uses
    const blobs = {}, sizes = {}, ids = new Set([...db.media.map(m => m.id), ...db.audio.map(a => a.id), ...db.mediaBin.map(b => b.id), ...mediaIdsIn(db.presentations), ...mediaIdsIn(decks)]);
    for (const id of ids) { const b = await idb.get(id); if (b) { blobs[id] = b.type || 'application/octet-stream'; sizes[id] = b.size; } }
    // stored again since the last backup (edited or replaced under the same id): sent again whatever the folder has
    let changed = {}; try { changed = JSON.parse(localStorage.getItem(BK_CHANGED) || '{}') || {}; } catch {}
    const text = `${lib.slice(0, -1)},"_backup":${JSON.stringify({saved: new Date().toISOString(), blobs, bibles: db.bibles.map(x => x.id), decks})}}`;
    const name = `library-${localDay()}.json`, r = await host.backupLibrary(st.backupRoot, name, text, +st.backupKeep || 14);
    if (r.error) throw new Error(r.error);
    const known = (r.sizes && r.sizes.media) || {}, have = new Set((r.media || []).filter(id => !changed['media/' + id] && (known[id] === undefined || known[id] === sizes[id])));
    const haveB = new Set((r.bibles || []).filter(n => !changed['bibles/' + n])); let n = 0, repaired = 0, replaced = 0;
    const put = async (sub, id, bytes) => { const w = await host.backupPut(st.backupRoot, sub, id, bytes, r.txn); if (w && w.error) throw new Error(w.error); if (w && w.written) n++; if (w && w.repaired) repaired++; if (w && w.replaced) replaced++; };
    for (const id of Object.keys(blobs)) if (!have.has(id)) { const b = await idb.get(id); if (b) await put('media', id, new Uint8Array(await b.arrayBuffer())); }
    for (const x of db.bibles) if (!haveB.has(x.id + '.json')) { const d = await idb.get(x.id, 'bibles'); if (d) await put('bibles', x.id + '.json', new TextEncoder().encode(JSON.stringify(d))); }
    // last: this backup's commit (1.35.3: its transaction), which puts the library in place with its manifest
    let missing = 0, damaged = 0, health = 'healthy';
    if (host.backupCommit) { const c = await host.backupCommit(st.backupRoot, name, {media: Object.keys(blobs), bibles: db.bibles.map(x => x.id + '.json'), problems: problems.map(x => pdProblemText([x])), lost: problems.map(x => x.id)}, r.txn); if (c && c.error) throw new Error(c.error);
      missing = (c && c.missing) || 0; damaged = (c && c.damaged) || 0; health = (c && c.health) || 'healthy';
      if (c && c.kept) toast(problems.length ? `Today's earlier backup, which has more of your presentations, was kept as ${c.kept}` : `The library is much smaller than this morning's backup: that one was kept as ${c.kept}`); }
    // what this backup sent is no longer "changed" (unless it changed again while the backup ran)
    try { const now = JSON.parse(localStorage.getItem(BK_CHANGED) || '{}') || {}; for (const [k, v] of Object.entries(changed)) if (now[k] === v) delete now[k]; localStorage.setItem(BK_CHANGED, JSON.stringify(now)); } catch {}
    if (problems.length) {   // everything else is in the folder, but this is not a good backup: said everywhere, and tried again
      const error = `not complete: ${problems.length === 1 ? 'a designed presentation' : problems.length + ' designed presentations'} could not be backed up: ${pdProblemText(problems)}. Everything else was`;
      localStorage.setItem(BK_DIRTY, '1'); localStorage.setItem(BK_LAST, JSON.stringify({t: Date.now(), ok: false, partial: true, error, files: n, missing, damaged, repaired, replaced, health: 'incomplete'}));
      host.log?.('error', 'backup ' + error);
      if (manual) modal('The backup is not complete', `<p>Everything was backed up except:</p><ul>${problems.map(x => `<li>${esc(pdProblemText([x]))}</li>`).join('')}</ul><p>Open each one in the designer (⋯ → Earlier versions may have it), restore it from an earlier backup, or remove it. An earlier backup that has it is kept.</p>`);
      else toast('Backup ' + error);
      return; }
    localStorage.setItem(BK_LAST, JSON.stringify({t: Date.now(), ok: true, files: n, missing, damaged, repaired, replaced, health}));
    if (repaired) host.log?.('info', `backup: ${repaired} damaged file${repaired === 1 ? '' : 's'} in the backup folder copied again`);
    if (missing || damaged) toast(`Backed up, but ${[missing && `${missing} file${missing === 1 ? '' : 's'} could not be found to copy`, damaged && `${damaged} file${damaged === 1 ? ' is' : 's are'} damaged in the backup folder and no longer in the library`].filter(Boolean).join(', and ')} (see Diagnostics)`);
    else if (manual || repaired) toast(`Backed up${n - repaired > 0 ? `, including ${n - repaired} new or changed picture/video/audio file${n - repaired === 1 ? '' : 's'}` : ''}${repaired ? `; ${repaired} damaged file${repaired === 1 ? ' was' : 's were'} repaired` : ''}`);
  } catch (err) { localStorage.setItem(BK_DIRTY, '1'); localStorage.setItem(BK_LAST, JSON.stringify({t: Date.now(), ok: false, error: err.message})); host.log?.('warn', 'backup failed: ' + err.message);
    toast(`Backup failed: ${err.message}${/folder/.test(err.message) ? '' : ' (is the USB stick plugged in?)'}`); }
  finally { renderBackupInfo(); }
}
// closing the app: if anything changed since the last backup, today's backup is brought up to date first
if (VIEW === 'control' && host && host.onClosing) host.onClosing(async () => {
  // the designer's last changes first (1.39.2)
  if (typeof pdFlushDraft === 'function') try { await Promise.race([pdFlushDraft(), new Promise(r => setTimeout(r, 5000))]); } catch {}
  saveWhole(); const st = db.settings;
  if (st.backupOn && st.backupRoot && localStorage.getItem(BK_DIRTY) !== '0') {
    document.body.insertAdjacentHTML('beforeend', '<div id="closingBk" style="position:fixed;inset:0;z-index:9999;background:#000a;display:flex;align-items:center;justify-content:center;font-size:20px;color:#fff">🛟 Saving a backup before closing…</div>');
    try { await Promise.race([runBackup(false), new Promise(r => setTimeout(r, 15000))]); } catch {}
  }
  host.closeReady();
});
function backupDue(){ const st = db.settings; if (!st.backupOn || !st.backupRoot) return false;
  let l = null; try { l = JSON.parse(localStorage.getItem(BK_LAST) || 'null'); } catch {}
  return !l || !l.ok ? !l || Date.now() - l.t > 3600e3 : localDay(new Date(l.t)) !== localDay(); }
setInterval(() => { if (VIEW === 'control' && backupDue()) runBackup(false); }, 10 * 60e3);
function backupStatus(){ let l = null; try { l = JSON.parse(localStorage.getItem(BK_LAST) || 'null'); } catch {}
  if (!db.settings.backupRoot) return 'Not set up yet';
  if (!l) return 'No backup made yet';
  const when = new Date(l.t).toLocaleString([], {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
  if (!l.ok) return l.partial ? `Last backup ${when} is ${l.error}` : `Last try ${when} failed: ${l.error}`;
  const extra = [l.missing && `${l.missing} missing`, l.damaged && `${l.damaged} damaged`, l.repaired && `${l.repaired} repaired`].filter(Boolean);
  return `Last backup ${when}${extra.length ? ` (${extra.join(', ')} file${(l.missing || 0) + (l.damaged || 0) + (l.repaired || 0) === 1 ? '' : 's'})` : ''}`; }
// The last Check the whole backup… (1.36): the only check that hashes every file; a backup's rolling check hashes some.
const BK_FULL = 'sanctuary-backup-fullcheck';
function fullCheckStatus(){ let f = null; try { f = JSON.parse(localStorage.getItem(BK_FULL) || 'null'); } catch {}
  if (!f || f.root !== db.settings.backupRoot) return 'never fully checked (Backups → Check the whole backup…)';
  const when = new Date(f.t).toLocaleString([], {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
  return f.ok ? `last fully checked ${when}: ${f.files} files, all sound` : `last fully checked ${when}: ${[f.damaged && `${f.damaged} damaged`, f.missing && `${f.missing} missing`, f.left === 0 && 'all repaired since'].filter(Boolean).join(', ')}`; }
// Backups → Check the whole backup…: every file in the folder hashed against its checksum; damaged files are copied
// again from the library by a backup straight after.
async function scanBackup(){
  const root = db.settings.backupRoot; if (!root || !host || !host.backupScan) return;
  const m = modal('Checking the backup', '<p>Reading every file in the backup folder and comparing it with its checksum… This can take a few minutes on a large backup.</p>', null);
  const r = await host.backupScan(root);
  m.classList.remove('open');
  if (r.error) return toast(`The backup could not be checked: ${r.error}`);
  const badLibs = r.libraries.filter(l => l.library === 'damaged');
  let repaired = 0;
  if (r.damaged.length || r.missing.length) { await runBackup(false); try { repaired = JSON.parse(localStorage.getItem(BK_LAST) || '{}').repaired || 0; } catch {} }
  const left = Math.max(0, r.damaged.length + r.missing.length - repaired);
  localStorage.setItem(BK_FULL, JSON.stringify({t: Date.now(), root, ok: !r.damaged.length && !r.missing.length && !badLibs.length, files: r.files, damaged: r.damaged.length, missing: r.missing.length, left}));
  modal('Backup checked', `<p>${r.files} file${r.files === 1 ? '' : 's'} (${Math.max(1, Math.round(r.bytes / 1048576))} MB) checked in ${Math.max(1, Math.round(r.ms / 1000))} s.</p>
    <ul>${[`<li>${r.damaged.length ? `<b>${r.damaged.length} damaged</b>` : 'No damaged files'}</li>`, r.missing.length && `<li><b>${r.missing.length} missing</b> from the folder</li>`,
      (r.damaged.length || r.missing.length) && `<li>${repaired} copied again from your library${left ? `; ${left} could not be (no longer in the library): restoring an older backup that needs ${left === 1 ? 'it' : 'them'} will leave ${left === 1 ? 'it' : 'them'} out` : ''}</li>`,
      `<li>Libraries: ${r.libraries.length - badLibs.length} of ${r.libraries.length} match their checksum${badLibs.length ? `; damaged: ${badLibs.map(l => esc(l.name)).join(', ')}` : ''}</li>`,
      (r.links || []).length && `<li><b>${r.links.length} link${r.links.length === 1 ? '' : 's'}</b> to somewhere else, which SanctuaryCue doesn't follow: ${r.links.slice(0, 3).map(esc).join(', ')}</li>`,
      r.unrecorded.length && `<li class="muted">${r.unrecorded.length} file${r.unrecorded.length === 1 ? '' : 's'} from an older backup without a checksum yet (the next backup checks ${r.unrecorded.length === 1 ? 'it' : 'them'})</li>`].filter(Boolean).join('')}</ul>`);
  renderBackupInfo();
}
function renderBackupInfo(){ const e = $('#bkStatus'); if (e) e.textContent = backupStatus(); const f = $('#bkFull'); if (f) f.textContent = db.settings.backupRoot ? 'Backup folder ' + fullCheckStatus() : ''; }
function openBackups(){
  if (volNo('setup')) return;
  const st = db.settings, can = !!(host && host.backupLibrary);
  const m = modal('Backups', `<p class="muted" style="margin-top:0">Every day, and again when you close SanctuaryCue after making changes, it copies your songs, schedules, presentations, themes and settings to a folder you choose, ideally a <b>USB stick</b> or a <b>OneDrive / Google Drive</b> folder, so a broken computer can't take them with it. Pictures, videos, audio and imported Bibles are copied once each. The last ${+st.backupKeep || 14} days are kept.</p>
    ${can ? '' : '<p><b>Backups need the SanctuaryCue desktop app.</b></p>'}
    <label class="chk" style="font-size:14px"><input type="checkbox" id="bkOn" ${st.backupOn ? 'checked' : ''}> Back up automatically every day</label>
    <label style="margin-top:10px">Backup folder</label>
    <div class="row" style="align-items:center"><code id="bkDir" class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(st.backupRoot || '(none chosen)')}</code><button id="bkChoose">Choose folder…</button></div>
    <div class="row" style="margin-top:10px;align-items:center"><label style="margin:0">Keep</label><select id="bkKeep">${[7, 14, 30, 60].map(n => `<option value="${n}" ${(+st.backupKeep || 14) === n ? 'selected' : ''}>${n} days</option>`).join('')}</select>
      <span class="muted grow" id="bkStatus"></span></div>
    <div class="muted" id="bkFull" style="font-size:12px;margin-top:4px"></div>
    <div class="row" style="margin-top:14px"><button class="acc" id="bkNow">Back up now</button><button id="bkScan" title="Read every file in the backup folder and compare it with its checksum; damaged files are copied again from your library">Check the whole backup…</button><div class="grow"></div><button id="bkRestore">Restore from a backup…</button></div>`, null);
  renderBackupInfo();
  $('#bkOn', m).onchange = e => { st.backupOn = e.target.checked; save(); if (st.backupOn && !st.backupRoot) $('#bkChoose', m).click(); else if (backupDue()) runBackup(false); };
  $('#bkKeep', m).onchange = e => { st.backupKeep = +e.target.value; save(); };
  $('#bkChoose', m).onclick = async () => { if (!can) return; const d = await host.backupChoose(); if (!d) return;
    st.backupRoot = d; st.backupOn = true; save(); $('#bkDir', m).textContent = d; $('#bkOn', m).checked = true; runBackup(true); };
  $('#bkNow', m).onclick = () => runBackup(true);
  $('#bkScan', m).onclick = () => { if (st.backupRoot) scanBackup(); else toast('Choose a backup folder first'); };
  $('#bkRestore', m).onclick = restoreBackup;
}
async function restoreBackup(){
  if (!host || !host.backupPick) return;
  const root = db.settings.backupRoot; let list = null;
  if (root && host.backupList) { list = await host.backupList(root); if (list && list.error) list = null; }
  if (!list || !list.length) return restoreFrom(await host.backupPick());
  const dayName = n => { const d = n.match(/(\d{4}-\d\d-\d\d)/); return d ? fmtDay(d[1], true) : n; };
  const m = modal('Restore from a backup', `<p class="muted" style="margin-top:0">Pick the backup to go back to. Your library as it is now is saved first, as <i>before-restore</i>, so you can change your mind.</p>
    <div class="list" style="max-height:52vh;overflow:auto">${list.map(b => `<div class="it" style="display:flex;align-items:center;gap:8px;cursor:default"><span class="grow"><b>${esc(/^before-restore/.test(b.name) ? 'Before a restore' : dayName(b.name) + (/-kept-/.test(b.name) ? ' (kept: a smaller library replaced it)' : ''))}</b>
      <span class="muted"> · saved ${esc(new Date(b.t).toLocaleString([], {weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}))} · ${Math.max(1, Math.round(b.size / 1024))} KB</span>${b.check === 'damaged' ? ' <b style="color:var(--warn,#e8a33d)">⚠ damaged</b>' : b.health === 'damaged' ? ` <b style="color:var(--warn,#e8a33d)">⚠ ${b.damaged} damaged file${b.damaged === 1 ? '' : 's'}</b>` : b.health === 'incomplete' ? ` <span style="color:var(--warn,#e8a33d)">⚠ ${[b.missing && `${b.missing} file${b.missing === 1 ? '' : 's'} missing`, b.problems && `${b.problems} presentation${b.problems === 1 ? '' : 's'} not complete`].filter(Boolean).join(', ')}</span>` : b.health === 'interrupted' ? ' <span style="color:var(--warn,#e8a33d)">⚠ interrupted</span>' : b.manifest === 'invalid' ? ' <span style="color:var(--warn,#e8a33d)">⚠ its file list can\'t be used</span>' : ''}${b.replaced ? ` <span class="muted" title="Changed in your library since this backup; restoring brings back the newer version">· ${b.replaced} file${b.replaced === 1 ? '' : 's'} updated since</span>` : ''}</span><button class="sm" data-rs="${esc(b.name)}" ${b.check === 'damaged' ? 'disabled title="This backup changed after it was saved"' : ''}>Restore</button></div>`).join('')}</div>
    <div class="row" style="margin-top:10px"><span class="muted grow" style="font-size:12px">From each backup's list of files; every file is checked again before restoring.</span><button id="rsOther">Another backup file…</button></div>`, null);
  m.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => { const r = await host.backupRead(root, b.dataset.rs); await restoreFrom(r); });
  $('#rsOther', m).onclick = async () => { await restoreFrom(await host.backupPick()); };
}
async function restoreFrom(r){
  if (!r || !r.text) { if (r && r.error) toast(r.error); return false; }
  if (r.check === 'damaged') { modal('This backup is damaged', `<p><b>${esc(r.name || 'This backup')}</b> has changed since SanctuaryCue saved it (its checksum doesn't match), so it isn't used. Pick an earlier backup.</p>`); return false; }
  let d; try { d = cleanJSON(JSON.parse(r.text)); } catch { toast('That file is not a SanctuaryCue backup'); return false; }
  const probs = libraryProblems(d);
  if (probs.length) { modal('This backup can\'t be used', `<p>${esc(r.name || 'The file')} isn't a SanctuaryCue backup that can be restored:</p><ul>${probs.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="muted">Your library hasn't been changed.</p>`); return false; }
  const info = d._backup || {}, when = info.saved ? new Date(info.saved).toLocaleString() : r.name;
  // before anything changes: are the pictures, videos, audio and Bibles it needs in the backup folder, and does it add up?
  const need = Object.keys(info.blobs || {}), needB = (Array.isArray(info.bibles) ? info.bibles : []).map(id => id + '.json');
  let missing = 0, damaged = 0; const skip = new Set();   // files not to restore (missing, or not matching the manifest)
  const v = host.backupVerify && r.root && r.name ? await host.backupVerify(r.root, r.name) : null;
  if (v && !v.error && v.manifest === true) {
    if (v.library === 'damaged') { modal('This backup is damaged', `<p><b>${esc(r.name)}</b> doesn't match the checksum recorded when it was made, so it isn't used. Pick an earlier backup.</p>`); return false; }
    missing = v.missing.length; damaged = v.damaged.length; for (const k of [...v.missing, ...v.damaged]) skip.add(k);
  } else if (host.backupMissing) for (const [sub, names] of [['media', need], ['bibles', needB]]) if (names.length) { const m = await host.backupMissing(r.root, sub, names); missing += m && m.missing ? m.missing.length : 0; }
  // the library as it will be, and each designed presentation's deck checked, before anything is asked or changed (1.39.2)
  let nd; try { const x = {...d}; delete x._backup; nd = migrate(structuredClone(x)); } catch (err) { modal('This backup can\'t be used', `<p>${esc(r.name || 'The file')} could not be read as a library (${esc(err && err.message || err)}).</p><p class="muted">Your library hasn't been changed.</p>`); return false; }
  let integ = {count: 0, list: []}; try { integ = libraryIntegrity(nd); } catch {}
  await pdLoadAll().catch(() => {}); await PD_TIDY;
  const bad = pdCheckDecks(nd.presentations, info.decks).problems, badHere = bad.filter(x => !x.draft && PD_PUB.has(x.id)), badGone = bad.filter(x => !x.draft && !PD_PUB.has(x.id)), badDraft = bad.filter(x => x.draft);
  const notes = [badGone.length && `${badGone.length === 1 ? 'a designed presentation is' : badGone.length + ' designed presentations are'} not whole in this backup, and won't be restored: ${pdProblemText(badGone)}`,
    badHere.length && `${badHere.length === 1 ? 'a designed presentation is' : badHere.length + ' designed presentations are'} not whole in this backup, and will stay as on this computer now: ${pdProblemText(badHere)}`,
    badDraft.length && `not whole in this backup: ${pdProblemText(badDraft)}`,
    missing && `${missing} picture, video, audio or Bible file${missing === 1 ? ' is' : 's are'} not in the backup folder (they'll be missing)`,
    damaged && `${damaged} file${damaged === 1 ? ' has' : 's have'} changed since the backup was made (damaged): ${damaged === 1 ? 'it' : 'they'} won't be restored`,
    v && v.manifest === true && v.health === 'interrupted' && 'this backup was interrupted before all its files were copied',
    v && v.replaced && v.replaced.length && `${v.replaced.length} picture, video or audio file${v.replaced.length === 1 ? ' was' : 's were'} changed in your library after this backup: the newer version comes back`,
    v && v.manifest === 'invalid' && `its list of files can't be used (${v.invalid}): the files it needs are only checked for being there`,
    integ.count && `${integ.count} thing${integ.count === 1 ? '' : 's'} in it don't add up, e.g. ${integ.list.slice(0, 2).join('; ')}`].filter(Boolean);
  if (notes.length) host.log?.('warn', `restoring ${r.name}: ${notes.join('; ')}`);
  if (!confirm(`Replace your whole library with the backup from ${when}?\n\n${d.songs.length} songs, ${d.services.length} schedules.${notes.length ? '\n\n⚠ ' + notes.join('\n⚠ ') : ''}\n\nYour library as it is now is saved first (“Before a restore” in the list of backups). Until you close SanctuaryCue, Ctrl+Z also undoes this, designed presentations included.`)) return false;
  if (runBackup.p) await runBackup.p;   // a backup being made is of the library as it is
  // a safety copy of the library as it is now, next to the backup being restored; if it can't be made, ask
  let safe = '';
  try { const {decks, problems} = await pdBackupPayload(), n = new Date(), stamp = `${localDay(n)}-${String(n.getHours()).padStart(2, '0')}${String(n.getMinutes()).padStart(2, '0')}`;
    const nm = `before-restore-${stamp}.json`, w = await host.backupLibrary(r.root, nm, JSON.stringify({...db, _backup: {saved: n.toISOString(), blobs: {}, bibles: [], decks}}), +db.settings.backupKeep || 14);
    if (w && w.error) safe = w.error;
    else if (host.backupCommit) { const c = await host.backupCommit(r.root, nm, {media: [], bibles: [], problems: problems.map(x => pdProblemText([x]))}, w.txn); if (c && c.error) safe = c.error; }
    if (!safe && problems.length) safe = `not all of it: ${pdProblemText(problems)}`; } catch (err) { safe = String(err && err.message || err); }
  if (safe && !confirm(`Your library as it is now could not be saved first (${safe}).\n\nRestore anyway? Your current library will be replaced with no complete copy (Ctrl+Z still undoes it until you close SanctuaryCue).`)) return false;
  // The files first: they only add to what is here. Then the library with its decks (pdReplaceLibrary: all of it or
  // none). If anything fails, the files added are taken away again and nothing has changed (1.39.2).
  nd.settings.backupRoot = db.settings.backupRoot || r.root; nd.settings.backupOn = db.settings.backupOn ?? true;
  let got = 0, miss = 0, res; const added = [], addedB = [];
  try {
    for (const [id, type] of Object.entries(info.blobs || {})) { if (await idb.get(id)) continue; if (skip.has('media/' + id)) { miss++; continue; }
      const bytes = await host.backupGet(r.root, 'media', id); if (bytes) { await idb.put(id, new Blob([bytes], {type})); added.push(id); got++; } else miss++; }
    for (const x of nd.bibles) { if (await idb.get(x.id, 'bibles')) continue; if (skip.has('bibles/' + x.id + '.json')) { miss++; continue; } const bytes = await host.backupGet(r.root, 'bibles', x.id + '.json');
      if (bytes) { await idb.put(x.id, JSON.parse(new TextDecoder().decode(bytes)), 'bibles'); addedB.push(x.id); got++; } else miss++; }
    res = await pdReplaceLibrary(nd, info.decks);
  } catch (err) {
    const why = String(err && err.message || err); host.log?.('error', 'restore failed: ' + why);
    try { await idb.delAll(added); for (const id of addedB) await idb.del(id, 'bibles'); } catch {}
    renderAll();
    modal('The backup was not restored', `<p>Restoring <b>${esc(when)}</b> stopped: ${esc(why)}.</p><p>Your library and presentations are as they were.</p>`);
    return false;
  }
  DB_DAMAGED = ''; ui.selItemId = null; renderAll(); renderCue(); broadcast();
  const lost = res.problems, body = `<p>${lost.length ? 'The rest of your library' : 'Your library'} is back as it was on <b>${esc(when)}</b>: ${d.songs.length} songs and ${d.services.length} schedules${got ? `, plus ${got} picture, video, audio and Bible file${got === 1 ? '' : 's'}` : ''}.</p>${miss ? `<p class="muted">${miss} file${miss === 1 ? ' was' : 's were'} not in the backup folder; add ${miss === 1 ? 'it' : 'them'} again if needed.</p>` : ''}`;
  if (lost.length) { host.log?.('warn', 'restored, but not whole: ' + pdProblemText(lost, 50));
    modal('Not everything was restored', `<p><b>These designed presentations are not back as the backup had them:</b></p><ul>${lost.map(x => `<li>${esc(pdProblemText([x]))}${x.draft ? ': the published version is back' : x.kept ? ': it is still as it was on this computer' : ': it can’t be shown; try an earlier backup, or remove it'}</li>`).join('')}</ul>${body}`); }
  else modal('Backup restored', body);
  return true;
}

var RECOVER_KEY = 'sanctuary-recover';
// read before anything is written, and keep what was on screen until the person has chosen
var RECOVER_PREV = (() => { try { return JSON.parse(localStorage.getItem(RECOVER_KEY) || 'null'); } catch { return null; } })();
function rememberLive(){
  if (window.recoverHeld !== false) return;
  clearTimeout(rememberLive._t); rememberLive._t = setTimeout(() => { try {
    localStorage.setItem(RECOVER_KEY, JSON.stringify({clean: false, t: Date.now(), svcId: svc().id, itemId: live.itemId, index: live.index, slideId: (live.slides[live.index] || {}).id || '',
      bg: live.bg, deckPrev: live.deckPrev, clearText: live.clearText, clearBg: live.clearBg, black: live.black, logo: live.logo, outputOff: live.outputOff,
      notesOn: live.notesOn, notesPage: live.notesPage, stageMsg: live.stageMsg, ticker: live.ticker, screens: anyScreenOpen(), ...recoverVideoNow(), privacy: !!live.privacy, privacyLock: !!live.privacyLock, sg: live.sg ? {black: live.sg.black, screen: live.sg.screen, screenAt: live.sg.screenAt} : null}));
    if (host && host.flushStorage) host.flushStorage(); } catch {} }, 300);
}
/* 1.46.3: the cameras too, and whether the Stream and Production windows were open. Before, the words came back after a
   crash but the livestream didn't: its window stayed closed and its camera was gone. */
const winOpen = name => { const w = winByName[name]; return !!(w && !w.closed); };
function recoverVideoNow(){ const P = live.prod;
  return {cams: live.cams || null, prod: P ? {preview: P.preview, program: P.program, prev: P.prev, frames: P.frames, pvFrames: P.pvFrames, black: P.black, failed: P.failed, lost: !!P.lost} : null,
    streamWin: winOpen('sanctuary-stream'), prodWin: winOpen('sanctuary-prod')}; }
// what was on the cameras, in words: '' when there was nothing
function recoverVideoText(r){
  const c = r.cams || {}, on = CAM_SCREENS.filter(([k]) => c[k] && c[k].camId && srcById(c[k].camId)).map(([k, n]) => `${srcById(c[k].camId).name} on ${n}`);
  return [...on, ...(r.streamWin ? ['the Stream window open'] : [])].join(', ');
}
// Cameras deleted since are left out; a picture held still or halfway through a mix starts as the live camera.
function recoverVideo(r){
  const ok = id => id && srcById(id) ? id : null, c = r.cams || {}; live.cams ||= {};
  for (const [k] of CAM_SCREENS) { const x = c[k]; if (x && (x.black || x.lost || ok(x.camId))) live.cams[k] = {...x, tr: null, freeze: false, mix: null}; }
  if (r.prod) { live.prod = null; const P = prodState(), q = r.prod;
    Object.assign(P, {preview: ok(q.preview), program: ok(q.program), prev: ok(q.prev), failed: ok(q.failed), frames: q.frames || {}, pvFrames: q.pvFrames || {}, black: !!q.black, lost: !!q.lost}); }
  if (r.streamWin && !winOpen('sanctuary-stream')) openWin('stream', 'sanctuary-stream', 'width=1280,height=720');
  if (r.prodWin) openProduction();
  broadcast(); renderCamBox(); renderStreamBox();
}
// only the console's own close is a clean close: a screen or the Stream window closing must not mark it so (1.35.2)
if (VIEW === 'control') window.addEventListener('beforeunload', () => { try { const r = JSON.parse(localStorage.getItem(RECOVER_KEY) || 'null'); if (r) { r.clean = true; localStorage.setItem(RECOVER_KEY, JSON.stringify(r)); if (host && host.flushStorage) host.flushStorage(); } } catch {} });
// While privacy is on, what is remembered is kept fresh (1.36): the 6 hours below count from the last change, so a
// stream kept private with nothing changing for hours (an overnight vigil) would otherwise come back unprotected.
function keepRecoveryFresh(){ if (live.privacy || live.privacyLock || (live.sg && (live.sg.black || live.sg.screen))) rememberLive(); }
if (VIEW === 'control') setInterval(keepRecoveryFresh, 10 * 60e3);
// Stream privacy never drops by surprise: after a crash it comes back on, and a locked privacy comes back locked after
// any restart or reload within 6 hours (a clean close and reopen included).
function restorePrivacy(){
  const r = RECOVER_PREV; if (!r || Date.now() - r.t > 6 * 3600e3) return false;
  if (r.privacyLock) { live.privacy = true; live.privacyLock = true; }
  else if (r.privacy && !r.clean) live.privacy = true;
  else return false;
  host && host.log && host.log('info', `stream privacy restored${live.privacyLock ? ' and locked' : ''} after a restart`);
  return true;
}
function offerRecovery(){
  const r = RECOVER_PREV, release = () => { window.recoverHeld = false; rememberLive(); };
  if (!r || r.clean || Date.now() - r.t > 6 * 3600e3) return release();
  const sv = db.services.find(x => x.id === r.svcId), it = r.itemId && sv && sv.items.find(i => i.id === r.itemId), vid = recoverVideoText(r); if (!it && !vid) return release();
  let left = 15, tm = null;
  const m = modal('SanctuaryCue closed unexpectedly', `<p>${it ? `It was showing <b>${esc(itemTitle(it))}</b>, slide ${r.index + 1}, from “${esc(sv.name)}”${r.screens ? ', with the screens open' : ''}.` : ''}${vid ? ` ${it ? 'Cameras and livestream' : 'It had'}: <b>${esc(vid)}</b>.` : ''}</p>
    <p>Going back to it in <b id="rcLeft">${left}</b> seconds…</p>`, () => { clearInterval(tm); resume(); }, 'Go back now');
  $('[data-x]', m).textContent = 'Start fresh';
  $('[data-x]', m).addEventListener('click', () => { clearInterval(tm); release(); });
  const resume = () => { release();
    if (it) { db.currentServiceId = sv.id; ui.selItemId = it.id; save(); renderAll(); }
    if (r.screens) openScreens();
    recoverVideo(r);
    setTimeout(async () => {
      await (PD_READY || pdLoadAll()).catch(() => {});   // 1.39: visual presentations are loaded first
      if (it) goLive(it.id, pdRecoverIndex(it, r));
      Object.assign(live, {clearText: !!r.clearText, clearBg: !!r.clearBg, black: !!r.black, logo: !!r.logo, outputOff: !!r.outputOff, notesOn: !!r.notesOn, notesPage: r.notesPage || 0, stageMsg: r.stageMsg || '', ticker: r.ticker || null});
      if (it && r.bg && r.bg.kind !== 'youtube') { live.bg = r.bg; live.deckPrev = r.deckPrev; }
      broadcast(); renderService(); renderSlides(); toast('Back where you were'); }, r.screens ? 1500 : 100);
  };
  tm = setInterval(() => { left--; const e = $('#rcLeft'); if (e) e.textContent = left; if (left <= 0) { clearInterval(tm); $('#modal').classList.remove('open'); resume(); } }, 1000);
}

