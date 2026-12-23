"use strict";
/* --- pre-service check: is everything there before we go live? --- */
const FONT_GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|inherit|initial)$/i;
const firstFont = css => String(css || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
const SCREEN_NAMES = {output: 'Output', alt: 'Alternate output', foldback: 'Foldback', foldback2: 'Foldback 2'};
async function preflight(full){
  const out = [], add = (lvl, text, itemId, fix) => out.push({lvl, text, itemId, fix});
  const s = svc(), items = (s && s.items || []).filter(i => i.type !== 'header');
  if (!items.length) add('warn', 'This schedule is empty.');
  const blobs = new Map(), hasBlob = async id => { if (!id) return false; if (!blobs.has(id)) { let b = null; try { b = await idb.get(id); } catch {} blobs.set(id, !!(b && b.size)); } return blobs.get(id); };
  const fontUse = new Map(), useFont = (css, it) => { const f = firstFont(css); if (f && !FONT_GENERIC.test(f) && !fontUse.has(f)) fontUse.set(f, it); };
  let ytItems = [], checked = 0;
  for (const it of items) {
    const t = itemTitle(it), q = `“${t}”`;
    if (/^\(missing /.test(t)) { add('bad', `A schedule item points to a ${t.slice(9, -1)} that is no longer in the library. Remove it, or add it again.`, it.id); continue; }
    checked++;
    if (it.type === 'song' || it.type === 'text' || (it.type === 'presentation' && !pres(it.presId).pptx && pres(it.presId).kind !== 'visual')) { if (!slidesFor(it).length) add('warn', `${q} has no words.`, it.id); }
    if (it.type === 'presentation' && pres(it.presId).kind === 'visual') {   // 1.39: a designed presentation's published version
      const d = PD_PUB.get(it.presId);
      if (!d) add('bad', `${q} could not be read. Open it in the designer, or restore a backup.`, it.id);
      else { if (!slidesFor(it).length) add('warn', `${q}: every slide is hidden, so nothing will show.`, it.id);
        let k = 0; for (const id of pdFileMedia(d)) if (!(await hasBlob(id))) k++;
        if (k) add('bad', `${q}: ${k} picture${k === 1 ? ' or video is' : 's or videos are'} missing. Open it in the designer to choose them again.`, it.id);
        for (const f of pdFonts(d)) useFont(f, it);
        const dr = await pdDb.get(it.presId + ':draft').catch(() => null);
        if (dr) add('warn', `${q} has changes in the designer that aren’t published: the screens show the published version.`, it.id); } }
    if (it.type === 'presentation' && pres(it.presId).pptx) { let k = 0; for (const x of pres(it.presId).pptx.slides) if (!(await hasBlob(x.mediaId))) k++;
      if (k) add('bad', `${q}: ${k} slide picture${k === 1 ? ' is' : 's are'} missing. Import the PowerPoint again.`, it.id); }
    if (it.type === 'playlist') { const ms = playlistMedia(it); if (!ms.length) add('warn', `${q}: the playlist is empty${it.tag ? ` (nothing is tagged “${it.tag}”)` : ''}.`, it.id);
      else { let miss = 0; for (const x of ms) if (!(await hasBlob(x.id))) miss++; if (miss) add('bad', `${q}: ${miss} of its pictures or videos ${miss === 1 ? 'is' : 'are'} missing. Fix them in Media (✎ → Replace file…).`, it.id); } }
    if ((it.type === 'media' || it.type === 'audio') && mediaBinned(it.mediaId || it.audioId)) { add('bad', `${q}: it is in the recycle bin, so nothing will show. Restore it in Media → Recycle bin.`, it.id); continue; }
    if (it.type === 'media' && !(await hasBlob(it.mediaId))) add('bad', `${q}: the picture or video file is missing.`, it.id, mediaItem(it.mediaId) && {kind: 'media', id: it.mediaId});
    for (const [si, acts] of Object.entries(it.actions || {})) for (const a of acts) if (a.a === 'audio' && !(await hasBlob(a.audioId)))
      add('bad', `${q}: slide ${+si + 1} plays audio (⚡) that is missing.`, it.id, audioItem(a.audioId) && {kind: 'audio', id: a.audioId});
    if (it.type === 'audio' && !(await hasBlob(it.audioId))) add('bad', `${q}: the audio file is missing.`, it.id, audioItem(it.audioId) && {kind: 'audio', id: it.audioId});
    if (it.type === 'youtube') ytItems.push(it);
    if (it.type === 'countdown' && it.mode === 'time') { const [hh, mm] = String(it.time || '').split(':').map(Number), d = new Date(); d.setHours(hh, mm || 0, 0, 0);
      if (!isNaN(hh) && d < new Date()) add('warn', `${q}: that time has already passed today, so it will show 0:00.`, it.id); }
    if (it.bgMediaId) { const m = mediaItem(it.bgMediaId); if (!m || !(await hasBlob(m.id))) add('bad', `${q}: its background picture or video is missing.`, it.id, m && {kind: 'media', id: m.id}); }
    const tb = themeBg(it); if (tb && tb.mediaId && !(await hasBlob(tb.mediaId))) add('bad', `${q}: the theme's background picture or video is missing.`, it.id, mediaItem(tb.mediaId) && {kind: 'media', id: tb.mediaId});
    if (it.type !== 'media' && it.type !== 'audio' && it.type !== 'youtube') useFont(itemTheme(it).font, it);
  }
  if (ytItems.length) {
    if (!navigator.onLine) add('bad', `There is no internet connection, so ${ytItems.length === 1 ? 'the YouTube video' : `the ${ytItems.length} YouTube videos`} won't play.`, ytItems[0].id);
    else if (full && host && host.ytInfo) for (const it of ytItems) { const y = ytItem(it.ytId), r = await host.ytInfo(y.vid).catch(() => ({error: 'offline'}));
      if (r && r.error === 'offline') { add('bad', 'YouTube can\'t be reached, so YouTube videos won\'t play.', it.id); break; }
      if (r && (r.error === 'noembed' || r.error === 'notfound')) add('bad', `“${y.title}”: ${r.error === 'noembed' ? 'its owner no longer lets it play outside youtube.com' : 'the video has been removed from YouTube'}.`, it.id); }
  }
  // fonts
  if (host && host.fonts && fontUse.size) { let have = []; try { have = (await host.fonts()).map(f => String(typeof f === 'string' ? f : f.family || f.name || '').toLowerCase()); } catch {}
    if (have.length) { const hs = new Set(have); for (const [f, it] of fontUse) if (!hs.has(f.toLowerCase())) add('warn', `The font “${f}” isn't installed on this computer, so another font will be used (first in ${`“${itemTitle(it)}”`}).`, it.id); } }
  // timing
  { const pi = planInfo(s); if (pi.total) add('ok', `Planned length ${fmtLen(pi.total)}${s.start ? `: ${clock12(s.start)} to ${planClock(s, pi.total)}` : ''}.`); }
  // screens
  const sc = db.settings.screens || {}, roles = ['output', ...['alt', 'foldback', 'foldback2'].filter(r => sc[r] && sc[r].enabled)];
  // 1.37: where every output goes comes from the Display Manager (named displays, so a renumbered display is not
  // reported as missing), and it covers the church's own outputs too
  let dst = null; if (host && host.displayState) { try { dst = await host.displayState(); } catch {} }
  if (dst && host.displays) { let ds = []; try { ds = await host.displays(); } catch {}
    const want = dst.outputs.filter(o => o.state !== 'none'), ext = ds.filter(d => !d.primary).length; let scrBad = false;
    for (const o of want) {
      const hides = (dmOut(o.id) || {}).onMissing === 'hide';
      if (o.state === 'missing') { scrBad = true; add('bad', `The display chosen for ${o.name} isn't connected, so ${o.name} will ${hides ? 'stay hidden until it comes back' : 'open as a window'}. Check the cable, or choose again in 🖥 Displays → Display Manager.`); }
      else if (o.state === 'ambiguous') { scrBad = true; add('bad', `${o.name} won't be shown on a display: SanctuaryCue can't tell which of two identical displays is its display. Open 🖥 Displays → Display Manager, click Identify and confirm it.`); }
      else if (o.state === 'unauthorized') { scrBad = true; add('bad', `${o.name} is private (notes, stage messages or the livestream) and won't be shown full screen: ${o.reason}. Open 🖥 Displays → Display Manager and set what its display may show, or choose its display again.`); }
      else if (o.state === 'unconfirmed') { scrBad = true; add('bad', `${o.name} is private (notes, stage messages or the livestream) and won't be shown full screen until its display is confirmed: ${o.reason}. Open 🖥 Displays → Display Manager, click Identify, then Confirm or choose its display.`); }
    }
    // 1.37.3: a private output with no display of its own is a window only on a display set for the operator
    if (Array.isArray(dst.operator) && !dst.operator.length && want.some(o => o.sensitive && o.state !== 'display')) { scrBad = true; add('bad', `No display is set for the operator, so ${want.filter(o => o.sensitive && o.state !== 'display').map(o => o.name).join(', ')} will stay hidden instead of opening as a window. Open 🖥 Displays → Display Manager and set your own monitor's May show to “The operator”.`); }
    const nowin = want.filter(o => o.state === 'window' && o.reason === 'no free display');
    if (nowin.length) add('warn', !ext ? 'Only one display is connected: the screens will open as windows on this monitor. Is the projector plugged in and switched on?' : `${ext} extra display${ext === 1 ? ' is' : 's are'} connected but ${want.length} screens are switched on, so ${nowin.length} will open as a window.`);
    else if (ds.length && !scrBad) add('ok', `Screens: ${want.map(o => o.name).join(', ')}; ${ds.length} display${ds.length === 1 ? '' : 's'} connected.`);
    for (const w of dst.warnings.filter(w => /are both chosen for|may be (more than|close to)/.test(w))) add('warn', w);
  } else if (host && host.displays) { let ds = []; try { ds = await host.displays(); } catch {}
    const ext = ds.filter(d => !d.primary), ids = new Set(ds.map(d => d.id)); let auto = 0, scrBad = false;
    for (const r of roles) { const d = String((sc[r] || {}).display || 'auto');
      if (d === 'auto') auto++;
      else if (d !== 'window' && !ids.has(d)) scrBad = true, add('bad', `The display chosen for ${SCREEN_NAMES[r]} isn't connected, so ${SCREEN_NAMES[r]} will open as a window. Check the cable, or choose again in 🖥 Displays.`); }
    const taken = roles.map(r => String((sc[r] || {}).display || 'auto')).filter(d => d !== 'auto' && d !== 'window').length;
    if (auto && ext.length - taken < auto) add('warn', !ext.length ? 'Only one display is connected: the screens will open as windows on this monitor. Is the projector plugged in and switched on?' : `${ext.length} extra display${ext.length === 1 ? ' is' : 's are'} connected but ${roles.length} screens are switched on, so ${auto - Math.max(0, ext.length - taken)} will open as a window.`);
    else if (ds.length && !scrBad) add('ok', `Screens: ${roles.map(r => SCREEN_NAMES[r]).join(', ')}; ${ds.length} display${ds.length === 1 ? '' : 's'} connected.`);
  }
  if (!anyScreenOpen()) add('info', 'The screens aren\'t open yet: ▶ Screens opens them.');
  // sound
  if (db.settings.audioSink && navigator.mediaDevices) { let devs = []; try { devs = await navigator.mediaDevices.enumerateDevices(); } catch {}
    if (devs.length && !devs.some(d => d.kind === 'audiooutput' && d.deviceId === db.settings.audioSink)) add('warn', 'The sound output chosen for audio cues isn\'t connected, so the default speakers will be used.'); }
  for (const x of await audioChecks()) add(x.lvl, x.text, null, x.lvl === 'ok' || x.lvl === 'info' ? null : {label: 'Mixer…', run: () => openMixer()});   // 1.42: the livestream's sound
  for (const x of await readiness(s, full)) add(x.lvl, x.text, x.itemId, x.fix);   // 1.43: files that open, OBS, cameras, the computer, the plan
  // backups
  let l = null; try { l = JSON.parse(localStorage.getItem(BK_LAST) || 'null'); } catch {}
  const fixBk = host && host.backupLibrary ? {label: 'Backups…', run: openBackups} : null;
  if (!db.settings.backupRoot) add('info', 'Backups aren\'t set up. ⚙ Settings → 🛟 Backups copies everything to a USB stick or OneDrive every day and when you close SanctuaryCue.', null, fixBk);
  else if (!db.settings.backupOn) add('info', 'Automatic backups are switched off.', null, fixBk);
  else if (l && !l.ok) add('warn', `The last backup ${l.partial ? 'is' : 'failed:'} ${l.error}`, null, fixBk);
  else if (!l || Date.now() - l.t > 8 * 864e5) add('warn', 'There hasn\'t been a backup for over a week. Is the backup USB stick plugged in?', null, fixBk);
  // updates
  if (updS && updS.state === 'ready') add('info', `Version ${updS.latest} has downloaded. It installs when you close SanctuaryCue, after the service.`);
  const bad = out.filter(x => x.lvl === 'bad').length, warn = out.filter(x => x.lvl === 'warn').length;
  if (checked && !out.some(x => x.itemId && (x.lvl === 'bad' || x.lvl === 'warn'))) out.unshift({lvl: 'ok', text: `All ${checked} item${checked === 1 ? '' : 's'} in “${s.name}”: the songs, pictures, videos and audio are all there.`});
  return {items: out, bad, warn, checked};
}
async function preflightBadge(tell){
  const b = $('#svcCheck'); if (!b) return;
  const r = await preflight(false); if (r.bad) b.dataset.n = r.bad; else delete b.dataset.n;
  b.title = r.bad ? `Pre-service check: ${r.bad} problem${r.bad === 1 ? '' : 's'} to fix. Click to see ${r.bad === 1 ? 'it' : 'them'}.` : 'Pre-service check: missing songs, pictures, videos and audio, the screens, fonts, sound and backups';
  if (tell && r.bad) toast(`The pre-service check found ${r.bad} problem${r.bad === 1 ? '' : 's'}: click ✓ Check to see ${r.bad === 1 ? 'it' : 'them'}`);
  return r;
}
function openPreflight(){
  const m = modal('Pre-service check', '<p class="muted" style="margin:0">Checking…</p>'), body = m.querySelector('.mb');
  const ICON = {bad: '✕', warn: '!', ok: '✓', info: 'i'};
  const run = async () => {
    body.innerHTML = '<p class="muted" style="margin:0">Checking…</p>';
    const r = await preflight(true);
    const sum = r.bad ? `${r.bad} problem${r.bad === 1 ? '' : 's'} to fix${r.warn ? `, and ${r.warn} thing${r.warn === 1 ? '' : 's'} to look at` : ''}` : r.warn ? `Ready, with ${r.warn} thing${r.warn === 1 ? '' : 's'} to look at` : 'Ready to go';
    body.innerHTML = `<p class="pfsum ${r.bad ? 'bad' : r.warn ? 'warn' : 'ok'}">${r.bad ? '✕' : r.warn ? '!' : '✓'} ${sum}</p>
      <ul class="pf">${r.items.sort((a, b) => ['bad', 'warn', 'ok', 'info'].indexOf(a.lvl) - ['bad', 'warn', 'ok', 'info'].indexOf(b.lvl)).map(x => `<li class="${x.lvl}" ${x.itemId ? `data-it="${x.itemId}" title="Click to show this item"` : ''}><span class="i">${ICON[x.lvl]}</span>${x.fix && x.fix.run ? `<button class="sm" style="float:right;margin-left:8px" data-fixrun="${r.items.indexOf(x)}">${esc(x.fix.label)}</button>` : x.fix ? `<button class="sm" style="float:right;margin-left:8px" data-fixk="${x.fix.kind}" data-fixid="${x.fix.id}">Replace file…</button>` : ''}<span>${esc(x.text)}</span></li>`).join('')}</ul>
      <div class="row"><button class="sm" id="pfAgain">↻ Check again</button><span class="muted" style="font-size:12px">Checked ${new Date().toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}</span></div>`;
    body.querySelectorAll('[data-it]').forEach(li => li.onclick = e => { if (e.target.closest('[data-fixk]')) return; ui.selItemId = li.dataset.it; m.classList.remove('open'); renderService(); renderSlides(); });
    body.querySelectorAll('[data-fixk]').forEach(b => b.onclick = async e => { e.stopPropagation(); if (await replaceMediaFile(b.dataset.fixk, b.dataset.fixid)) run(); });
    body.querySelectorAll('[data-fixrun]').forEach(b => b.onclick = e => { e.stopPropagation(); m.classList.remove('open'); r.items[+b.dataset.fixrun].fix.run(); });
    $('#pfAgain', body).onclick = run;
    const b = $('#svcCheck'); if (r.bad) b.dataset.n = r.bad; else delete b.dataset.n;
    host && host.log && host.log(r.bad ? 'warn' : 'info', `pre-service check: ${sum}` + (r.bad || r.warn ? ': ' + r.items.filter(x => x.lvl === 'bad' || x.lvl === 'warn').map(x => x.text).join(' | ') : ''));
  };
  run();
}

function openSettings(focusTheme){
  if (volNo('setup')) return;
  const st = db.settings; let tid = focusTheme && db.themes.some(t => t.id === focusTheme) ? focusTheme : st.defaultThemeId;
  const m = modal('Settings & Themes', `
    <div class="grid2">
      <div><label>Church name (logo screen / brand mark when no logo image)</label><input id="stN" style="width:100%" value="${esc(st.churchName)}"></div>
      <div><label>Default theme</label><select id="stDef" style="width:100%">${themeOptions(st.defaultThemeId, false)}</select></div>
      <div><label>Scripture theme <button class="sm" id="stScG" title="Ready-made looks for Bible passages">📖 Choose…</button></label><select id="stSc" style="width:100%">${themeOptions(scriptureThemeId(), false)}</select></div>
      <div><label>Default lines per slide (songs)</label><select id="stL" style="width:100%">${LINE_OPTS.slice(1).map(([v, n]) => `<option value="${v}" ${String(st.linesPerSlide) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Fade length (ms)</label><input id="stT" type="number" min="50" max="3000" step="50" style="width:100%" value="${st.fadeMs}"></div>
      <div><label>Stream overlay key colour</label><input id="stK" type="color" value="${esc(st.streamKey)}"></div>
      <div><label>Stream overlay theme</label><select id="stST" style="width:100%">${themeOptions(st.streamThemeId, false)}</select></div>
      <div><label>CCLI license #</label><input id="stCc" style="width:100%" value="${esc(st.ccliLicense)}"></div>
      <div><label>&nbsp;</label><label class="chk"><input type="checkbox" id="stShowCc" ${st.showCcli?'checked':''}> Show song credit / CCLI on first slide</label></div>
      <div><label>&nbsp;</label><label class="chk" title="The words clear after the last verse; the background stays"><input type="checkbox" id="stBlank" ${st.blankEnd?'checked':''}> Add a blank slide after the last slide of every song</label></div>
    </div>
    <div class="row" style="margin-top:10px"><button id="stBk" title="Automatic daily backups to a USB stick or cloud folder">🛟 Backups…</button><button id="stLib" title="Links that lead nowhere, things that are in it twice, how full it is, and the media files">✓ Check the library…</button> <button id="stGuide" title="Displays, foldback, OBS, sound, cameras, branding and backups, one step at a time">🧭 Set up step by step…</button> <button id="stAcc" title="Larger text, high contrast, less movement, and using SanctuaryCue without a mouse">♿ Accessibility…</button> <button id="stVol" title="A simpler screen for volunteers: only the controls for running the service, with an optional PIN to leave it">🔒 Volunteer mode…</button><button id="stCcli">Export CCLI usage report (${db.ccliLog.length} entries)</button><button id="stCcliClr" class="sm">Clear log</button></div>
    <label>Alert templates (one per line; {word} = blank to fill in)</label><textarea id="stTpl" rows="4">${esc(st.msgTemplates.join('\n'))}</textarea>
    ${host && host.updateCheck ? `<h2 style="margin-top:18px">Updates and troubleshooting</h2>
    <div class="row" style="align-items:center;flex-wrap:wrap"><span>You have version <b id="stVer">…</b></span><span class="muted" id="updInfo"></span></div>
    <div class="row" style="align-items:center;flex-wrap:wrap"><label class="chk"><input type="checkbox" id="stUpd" ${st.autoUpdate !== false ? 'checked' : ''}> Look for new versions automatically</label><button class="sm" id="stUpdNow">Check now</button></div>
    <div class="row" style="flex-wrap:wrap"><button class="sm" id="stLogOpen" title="Show the diagnostic log file in File Explorer">📄 Open the diagnostic log</button><button class="sm" id="stLogSave" title="Save a copy of the log, with this computer's details, to send to whoever is helping you">Save the log to send…</button></div>
    <p class="muted" style="font-size:12px;margin:6px 0 0">New versions download in the background and install when you close SanctuaryCue; nothing restarts during a service. The log records start-ups, screens, crashes and errors (never song words or anything you type), to help find the cause when something goes wrong.</p>` : ''}
    <h2 style="margin-top:18px">Theme editor</h2>
    <div class="row"><select id="thSel"></select><button class="sm" id="thNew">＋ New</button><button class="sm" id="thDup">Duplicate</button><button class="sm" id="thDel">Delete</button></div>
    <div class="grid2" id="thForm"></div>
    <div style="position:relative;aspect-ratio:16/9;margin-top:10px;border-radius:6px;overflow:hidden" id="thPrev"></div>`,
  m => { const fade = +$('#stT', m).value || 400;
    Object.assign(st, {churchName:$('#stN', m).value, defaultThemeId:$('#stDef', m).value, scriptureThemeId:$('#stSc', m).value, linesPerSlide:+$('#stL', m).value || 0,
      transition: +st.transition ? fade : 0, fadeMs: fade, ccliLicense:$('#stCc', m).value, showCcli:$('#stShowCc', m).checked, blankEnd:$('#stBlank', m).checked,
      streamKey:$('#stK', m).value, streamThemeId:$('#stST', m).value, msgTemplates:$('#stTpl', m).value.split('\n').map(s => s.trim()).filter(Boolean)});
    save(); renderAll(); renderTemplates(); refreshLive(); });
  m.querySelector('[data-x]').addEventListener('click', () => { renderAll(); refreshLive(); });
  $('#stScG', m).onclick = e => { e.preventDefault(); m.classList.remove('open'); openScriptureThemes(); };
  $('#stCcli', m).onclick = exportCcli; $('#stBk', m).onclick = openBackups; $('#stGuide', m).onclick = openGuides; $('#stLib', m).onclick = openLibraryCheck; $('#stAcc', m).onclick = openAccess; $('#stVol', m).onclick = () => { m.classList.remove('open'); openVolunteer(); };
  if ($('#stUpd', m)) {
    host.updateState().then(s => { $('#stVer', m).textContent = s.current; renderUpd(s); });
    $('#stUpd', m).onchange = e => { db.settings.autoUpdate = e.target.checked; save(); };
    $('#stUpdNow', m).onclick = async () => { $('#updInfo', m).textContent = 'Checking…'; renderUpd(await host.updateCheck()); };
    $('#stLogOpen', m).onclick = () => host.logOpen();
    $('#stLogSave', m).onclick = async () => { const r = await host.logSave(); if (r && r.path) toast('Saved: ' + r.path.split(/[\\/]/).pop()); }; }
  $('#stCcliClr', m).onclick = () => { if (confirm('Clear the CCLI usage log? Export it first if you still need it.')) { db.ccliLog = []; save(); $('#stCcli', m).textContent = 'Export CCLI usage report (0 entries)'; } };
  const prev = createStage($('#thPrev', m), opMediaURL);
  let pvScr = null;   // preview with a Bible verse (null: for Scripture themes) or a song
  const pv = () => ({slide: (pvScr ?? (theme(tid).kind === 'scripture' || tid === scriptureThemeId())) ? SC_SAMPLE : {text:'Amazing grace! How sweet the sound\nThat saved a wretch like me!'}, theme:{...theme(tid)}, bg: (theme(tid).bg && theme(tid).bg.kind !== 'none') ? theme(tid).bg : live.bg, transition:0, timer:live.timer});
  const draw = () => {
    $('#thSel', m).innerHTML = themeOptions(tid, false);
    const t = theme(tid);
    $('#thForm', m).innerHTML = `
      <div><label>Name</label><input data-k="name" style="width:100%" value="${esc(t.name)}"></div>
      <div><label>Font</label><button class="fontbtn" data-fontbtn></button></div>
      <div><label>Max font size (px @1080p)</label><div class="row"><input data-k="size" type="number" style="width:90px" value="${t.size === 'auto' ? '' : t.size}" placeholder="auto" ${t.size === 'auto' ? 'disabled' : ''}><label class="chk"><input type="checkbox" data-szauto ${t.size === 'auto' ? 'checked' : ''}>Auto (fill)</label></div></div>
      <div><label>Colour</label><input data-k="color" type="color" value="${t.color}"></div>
      <div><label>Horizontal</label><select data-k="align" style="width:100%">${['left','center','right'].map(v => `<option ${v===t.align?'selected':''}>${v}</option>`).join('')}</select></div>
      <div><label>Vertical</label><select data-k="valign" style="width:100%">${['top','middle','bottom'].map(v => `<option ${v===t.valign?'selected':''}>${v}</option>`).join('')}</select></div>
      <div><label>Margin (px)</label><input data-k="pad" type="number" style="width:100%" value="${t.pad}"></div>
      <div><label>Style</label><div class="row">${['bold','upper','shadow','box'].map(k => `<label class="chk"><input type="checkbox" data-k="${k}" ${t[k]?'checked':''}>${{bold:'Bold',upper:'CAPS',shadow:'Shadow',box:'Text box'}[k]}</label>`).join('')}</div></div>
      <div><label>Background</label><select data-bgsel style="width:100%">${bgOptions(t.bg)}</select></div>
      <div><label>…or a custom colour</label><input type="color" data-bgc value="${t.bg && t.bg.kind === 'color' && /^#[0-9a-f]{6}$/i.test(t.bg.color) ? t.bg.color : '#1e3a5f'}"></div>
      <div><label>Text box colour and strength (%)</label><div class="row"><input data-k="boxColor" type="color" value="${esc(t.boxColor || '#000000')}"><input data-k="boxOp" type="number" min="0" max="100" step="5" style="width:70px" value="${t.boxOp ?? 55}"></div></div>
      <div><label>Preview with</label><select data-pvsel style="width:100%"><option value="song">A song</option><option value="scr">A Bible verse</option></select></div>
      <div style="grid-column:1/-1"><h3 style="margin:10px 0 0;font-size:13px">Scripture reference <span class="muted" style="font-weight:400">(“John 3:16 (KJV)”)</span></h3></div>
      <div><label>Position</label><select data-k="refPos" style="width:100%">${[['', 'Below the words'], ['above', 'Above the words']].map(([v, n]) => `<option value="${v}" ${(t.refPos || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Style</label><select data-k="refStyle" style="width:100%">${[['', 'Plain'], ['caps', 'SPACED CAPS'], ['italic', 'Italic']].map(([v, n]) => `<option value="${v}" ${(t.refStyle || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Size</label><select data-k="refSize" style="width:100%">${[['', 'Normal'], ['0.4', 'Small'], ['0.65', 'Large']].map(([v, n]) => `<option value="${v}" ${String(t.refSize || '') === v || (v === '' && +t.refSize === 0.5) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Colour</label><div class="row"><input data-k="refColor" type="color" value="${esc(t.refColor || t.color)}"><label class="chk"><input type="checkbox" data-k="refLine" ${t.refLine ? 'checked' : ''}>Accent line</label></div></div>`;
    $('[data-pvsel]', m).value = pv().slide === SC_SAMPLE ? 'scr' : 'song';
    $('[data-pvsel]', m).onchange = e => { pvScr = e.target.value === 'scr'; prev.render(pv()); };
    $('#thForm', m).querySelectorAll('[data-k]').forEach(inp => inp.oninput = () => { const k = inp.dataset.k;
      t[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? +inp.value : inp.value; save(); prev.render(pv()); if (k === 'name') $('#thSel', m).innerHTML = themeOptions(tid, false); });
    fontPicker($('[data-fontbtn]', m), t.font, css => { t.font = css; save(); prev.render(pv()); });
    $('[data-szauto]', m).onchange = e => { t.size = e.target.checked ? 'auto' : 96; save(); draw(); };
    $('[data-bgsel]', m).onchange = e => { t.bg = valToBg(e.target.value); save(); prev.render(pv()); };
    $('[data-bgc]', m).oninput = e => { t.bg = {kind:'color', color: e.target.value}; save(); $('[data-bgsel]', m).innerHTML = bgOptions(t.bg); prev.render(pv()); };
    prev.render(pv());
  };
  $('#thSel', m).onchange = e => { tid = e.target.value; pvScr = null; draw(); };
  $('#thNew', m).onclick = () => { const t = {...DEFAULT_THEMES[0], id:uid(), name:'New theme'}; db.themes.push(t); tid = t.id; save(); draw(); };
  $('#thDup', m).onclick = () => { const t = {...theme(tid), id:uid(), name: theme(tid).name + ' copy'}; db.themes.push(t); tid = t.id; save(); draw(); };
  $('#thDel', m).onclick = () => { if (db.themes.length < 2) return; db.themes = db.themes.filter(t => t.id !== tid); tid = db.themes[0].id; save(); draw(); };
  draw();
}

