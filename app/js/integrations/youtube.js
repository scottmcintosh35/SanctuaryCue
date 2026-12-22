"use strict";
/* --- YouTube --- */
const ytItem = id => db.youtube.find(y => y.id === id);
const ytS = {state: -1, t: 0, d: 0, muted: false, error: null};   // as reported by the main Output's player
const parseClock = v => { const p = String(v || '').trim().split(':').map(x => +x); return p.some(isNaN) ? 0 : p.reduce((a, b) => a * 60 + b, 0); };
const fmtClock = s => +s > 0 ? fmtTime(s * 1000) : '';
function parseYt(text){
  const t = String(text || '').trim(); if (/^[\w-]{11}$/.test(t)) return {vid: t, start: 0};
  let u; try { u = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); } catch { return null; }
  const h = u.hostname.replace(/^(www|m|music)\./, ''); let vid = null;
  if (h === 'youtu.be') vid = u.pathname.slice(1, 12);
  else if (/^youtube(-nocookie)?\.com$/.test(h)) vid = u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/) || [])[1];
  if (!vid || !/^[\w-]{11}$/.test(vid)) return null;
  const m = String(u.searchParams.get('t') || u.searchParams.get('start') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  return {vid, start: m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0};
}
async function addYoutube(text){
  const p = parseYt(text); if (!p) { toast('That isn’t a YouTube video link'); return null; }
  const old = db.youtube.find(y => y.vid === p.vid && (+y.start || 0) === p.start);
  if (old) { toast(`“${old.title}” is already in the library`); return old; }
  const info = host && host.ytInfo ? await host.ytInfo(p.vid) : null;
  if (info && info.error === 'noembed') { modal('This video can’t be played here', '<p>Its owner only allows it to play on youtube.com, so YouTube won’t play it in other apps (including SanctuaryCue). Look for another upload of the same video.</p>'); return null; }
  if (info && info.error === 'notfound') { toast('YouTube couldn’t find that video. Is it private or removed?'); return null; }
  const y = {id: uid(), vid: p.vid, title: info?.title || 'YouTube video ' + p.vid, author: info?.author || '', start: p.start, end: 0, added: Date.now()};
  db.youtube.push(y); save();
  if (ui.tab === 'media') renderMedia();
  toast(info && info.title ? `Added “${y.title}”` : `Added video ${p.vid} (couldn’t reach YouTube for its title)`);
  return y;
}
function ytGridHTML(list){
  const liveVid = live.bg.kind === 'youtube' && !live.clearBg ? live.bg.vid : null;
  return `<div class="ytgrid">${list.map(y => `<div class="ytc ${ui.preview && ui.preview.ytId === y.id ? 'sel' : ''} ${liveVid === y.vid ? 'live' : ''}" data-yid="${y.id}" draggable="true" data-newtype="youtube" data-newid="${y.id}" title="${esc(y.title)}${y.author ? ' · ' + esc(y.author) : ''}">
    <div class="vis" style="background-image:url('${ytThumb(y.vid, 'mqdefault')}')">${+y.start || +y.end ? `<i>${fmtClock(y.start) || '0:00'} – ${fmtClock(y.end) || 'end'}</i>` : ''}</div>
    <div class="cap"><span class="grow">${esc(y.title)}</span><button class="sm" data-yadd="${y.id}" title="Add to schedule">＋</button><button class="sm" data-ydel="${y.id}" title="Remove">✕</button></div></div>`).join('')}</div>`;
}
function previewYt(id){ ui.preview = {id: 'preview-yt-' + id, type: 'youtube', ytId: id}; ui.selItemId = ui.preview.id; renderMediaGrid(); renderSlides(); renderCue(); }
function wireYtGrid(P){
  P.querySelectorAll('[data-yid]').forEach(c => { c.onclick = e => { if (e.target.tagName !== 'BUTTON') previewYt(c.dataset.yid); };
    c.ondblclick = e => { if (e.target.tagName !== 'BUTTON') addToService({type: 'youtube', ytId: c.dataset.yid}); }; });
  P.querySelectorAll('[data-yadd]').forEach(b => b.onclick = () => addToService({type: 'youtube', ytId: b.dataset.yadd}));
  P.querySelectorAll('[data-ydel]').forEach(b => b.onclick = () => { const y = ytItem(b.dataset.ydel); if (!confirm(`Remove “${y.title}” from SanctuaryCue? (It stays on YouTube.)`)) return;
    db.youtube = db.youtube.filter(x => x.id !== y.id); db.services.forEach(s => s.items = s.items.filter(i => i.ytId !== y.id));
    if (ui.preview && ui.preview.ytId === y.id) { ui.preview = null; ui.selItemId = null; }
    save(); renderMedia(); renderService(); renderSlides(); });
}
// Ctrl+V on the YouTube tab adds the link on the clipboard.
document.addEventListener('paste', e => { if (VIEW !== 'control' || ui.tab !== 'media' || ui.mediaF !== 'youtube') return;
  const tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
  const t = e.clipboardData.getData('text'); if (t) { e.preventDefault(); addYoutube(t); } });
const ytLive = it => live.itemId === it.id && live.bg.kind === 'youtube' && !live.clearBg;
const ytCmd = (func, args) => send({type: 'yt', func, args});
function ytStop(){ if (live.bg.kind !== 'youtube') return; live.bg = live.prevBg || {kind: 'none'}; broadcast(); renderSlides(); if (ui.tab === 'media') renderMediaGrid(); }
function onYtInfo(info){
  const prev = ytS.state; Object.assign(ytS, Object.fromEntries(Object.entries(info).filter(([, v]) => v !== null)));
  if (info.error) ytS.error = info.error;
  if (live.bg.kind !== 'youtube' || live.clearBg) return;
  if (ytS.state === 0 && prev !== 0) {                     // the video finished
    const it = findItem(live.itemId), a = (it && it.after) || 'clear';
    if (it && it.type === 'youtube') {
      if (a === 'next') { const p = nextPos(it.id, live.index, 1); if (p) return goLive(p.itemId, p.index); }
      if (a === 'logo') live.logo = true;
      if (a !== 'stay') { live.bg = live.prevBg || {kind: 'none'}; broadcast(); }
    }
  }
  updYtUI(prev !== ytS.state);
}
const YT_STATE = {'-1': 'starting', 0: 'finished', 1: 'playing', 2: 'paused', 3: 'loading', 5: 'ready'};
function updYtUI(full){
  const it = findItem(ui.selItemId); if (!it || it.type !== 'youtube' || !$('#ytTime')) return;
  if (full) return renderSlides();
  const on = ytLive(it);
  $('#ytTime').textContent = !on ? '' : ytS.error ? `YouTube can’t play this video here (error ${ytS.error}).` : `${fmtTime((ytS.t || 0) * 1000)}${ytS.d ? ' / ' + fmtTime(ytS.d * 1000) : ''} · ${YT_STATE[ytS.state] || ''}`;
}
function renderYtItem(it, head, grid){
  const y = ytItem(it.ytId), isPreview = ui.preview && it === ui.preview, on = ytLive(it);
  head.innerHTML = `<h2 ${isPreview ? 'draggable="true" data-newtype="preview" title="Drag onto the schedule"' : ''}>${esc(itemTitle(it))} <span class="muted">YouTube${isPreview ? ' · preview, not in schedule' : ''}</span></h2>
    ${isPreview ? '<button class="acc" id="addPrev">＋ Add to schedule</button>' : ''}`;
  if ($('#addPrev')) $('#addPrev').onclick = () => addToService(newItemFrom({t: 'preview'}));
  if (!y) { grid.innerHTML = '<div class="empty" style="grid-column:1/-1">This video is no longer in the library.</div>'; return; }
  grid.innerHTML = `<div class="ytcard"><div class="vis ${on ? 'on' : ''}" style="background-image:url('${ytThumb(y.vid)}')"></div><div>
    <h3 style="margin:0 0 2px">${esc(y.title)}</h3><div class="muted">${esc(y.author)}</div>
    <div class="row" style="margin-top:12px"><button class="acc" id="ytGo">${on ? '↺ Restart' : '▶ Play on the screens'}</button>
      ${on ? `<button id="ytPause">${ytS.state === 2 ? '▶ Resume' : '⏸ Pause'}</button><button id="ytMute">${ytS.muted ? '🔈 Sound on' : '🔇 Mute'}</button><button id="ytStop">■ Stop</button>` : ''}</div>
    <div id="ytTime" class="muted" style="margin-top:6px;font-variant-numeric:tabular-nums;min-height:18px"></div>
    <div class="row" style="margin-top:10px;gap:14px;flex-wrap:wrap">
      <label>Start at <input id="ytStart" style="width:70px" placeholder="0:00" value="${fmtClock(y.start)}"></label>
      <label>Stop at <input id="ytEnd" style="width:70px" placeholder="end" value="${fmtClock(y.end)}"></label>
      <label>When it ends <select id="ytAfter"><option value="clear">clear the video</option><option value="logo">show the logo</option><option value="next">go to the next item</option><option value="stay">leave YouTube's end screen</option></select></label></div>
    <p class="muted">Plays full screen on the Output with sound (muted on the Alternate output and foldback; the previews here show the thumbnail). It streams from YouTube, so it needs internet. YouTube may show an ad first on some videos, and some owners don't allow playing outside youtube.com.</p></div></div>`;
  $('#ytAfter').value = it.after || 'clear';
  $('#ytAfter').onchange = e => { it.after = e.target.value; if (!isPreview) save(); };
  const setT = (k, el) => { y[k] = parseClock(el.value); el.value = fmtClock(y[k]); save(); if (live.itemId === it.id) live.slides = slidesFor(it); renderMediaGrid(); };
  $('#ytStart').onchange = e => setT('start', e.target); $('#ytEnd').onchange = e => setT('end', e.target);
  $('#ytGo').onclick = () => goLive(it.id, 0);
  if ($('#ytPause')) $('#ytPause').onclick = () => { const play = ytS.state === 2; ytCmd(play ? 'playVideo' : 'pauseVideo'); ytS.state = play ? 1 : 2; renderSlides(); };
  if ($('#ytMute')) $('#ytMute').onclick = () => { ytS.muted = !ytS.muted; ytCmd(ytS.muted ? 'mute' : 'unMute'); renderSlides(); };
  if ($('#ytStop')) $('#ytStop').onclick = ytStop;
  updYtUI(false); renderCue();
}
function renderSlides(){
  updateThemeSel();
  const head = $('#centerHead'), grid = $('#slides'); const it = findItem(ui.selItemId);
  if (it && it.type === 'audio') return renderAudioItem(it, head, grid);
  if (it && it.type === 'youtube') return renderYtItem(it, head, grid);
  if (!it) { head.innerHTML = '<h2 class="muted">Nothing selected</h2>'; grid.innerHTML = '<div class="empty" style="grid-column:1/-1">Pick something from the schedule' + (volOn() ? '' : ' or the library below it') + '.<br><br>' + (volOn() ? '' : 'New here? <button class="acc" id="emGuide">🧭 Set up step by step</button> <button id="emTrain">🎓 Practise a service</button><br><br>') + 'Click <b>❓ Help</b> at the top for a quick tour.<br><br>Keys: → / Space next · ← previous · Enter take cued slide · Esc clear all · F2 text · F3 background · F4 logo · F6 brand · B black · T timer<br><br>＋ Countdown (above the schedule) adds a clock before the service · Media → ▶ YouTube plays YouTube videos</div>'; if ($('#emGuide')) { $('#emGuide').onclick = openGuides; $('#emTrain').onclick = () => openTraining(); } return; }
  const slides = slidesFor(it), th = itemTheme(it), isPreview = ui.preview && it === ui.preview, tbg = themeBg(it);
  const s = it.type === 'song' ? song(it.songId) : null;
  head.innerHTML = `<h2 ${isPreview ? 'draggable="true" data-newtype="preview" title="Drag onto the schedule"' : ''}>${esc(itemTitle(it))} <span class="muted">${it.type}${isPreview ? ' · preview, not in schedule' : ''}</span></h2>
    ${isPreview ? '<button class="acc" id="addPrev">＋ Add to schedule</button>' : ''}
    ${s ? `<select id="itArr" title="Arrangement"><option value="">Arrangement: as written</option>${(s.arrangements||[]).map(a => `<option value="${a.id}" ${a.id === it.arrangementId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
           <select id="itLines" title="Lyric reflow: lines per slide">${LINE_OPTS.map(([v, n]) => `<option value="${v}" ${String(it.lines ?? '') === v ? 'selected' : ''}>${v === '' ? 'Reflow: song default' : 'Reflow: ' + n}</option>`).join('')}</select>` : ''}
    ${it.type === 'presentation' && pres(it.presId)?.pptx ? (pp => `<select id="itAdv" title="Advance slides automatically">${pp.pptx.slides.some(x => x.adv) ? '<option value="ppt">Slide timer: PowerPoint timings</option>' : ''}<option value="off">Slide timer: off</option>${[3, 5, 8, 10, 15, 20, 30, 60].map(n => `<option value="${n}">Slide timer: ${n} s</option>`).join('')}</select>
      <label class="chk" title="After the last slide, start again"><input type="checkbox" id="itPLoop" ${pp.pptx.loop ? 'checked' : ''}> loop</label>`)(pres(it.presId)) : ''}
    ${s && (s.key || hasChords(s.text)) ? `<select id="itKey" title="Play this song in another key: chords on the foldback move with it">${Array.from({length: 13}, (_, k) => k - 6).map(n => `<option value="${n}">${s.key ? 'Key: ' + transposeKey(s.key, n) + (n ? ` (${n > 0 ? '+' : ''}${n})` : ' (as written)') : 'Key: ' + (n ? (n > 0 ? '+' : '') + n + ' semitones' : 'as written')}</option>`).join('')}</select>` : ''}
    ${(it.type === 'presentation' && pres(it.presId) && !pres(it.presId).pptx && pres(it.presId).kind !== 'visual') || it.type === 'text' ? (tm => `<select id="itTime" title="Go to the next slide automatically after this many seconds">
      <option value="0">Slide timer: off</option>${[3, 5, 8, 10, 15, 20, 30, 45, 60, 90, 120].map(n => `<option value="${n}">Slide timer: ${n < 60 ? n + ' s' : n / 60 + ' min'}</option>`).join('')}${tm.auto && ![3, 5, 8, 10, 15, 20, 30, 45, 60, 90, 120].includes(+tm.auto) ? `<option value="${+tm.auto}">Slide timer: ${+tm.auto} s</option>` : ''}<option value="custom">Slide timer: other…</option></select>
      <label class="chk" title="After the last slide, start again from the first"><input type="checkbox" id="itTLoop" ${tm.loop ? 'checked' : ''}> loop</label>`)(docOf(it).timing || {}) : ''}
    ${it.type === 'presentation' || it.type === 'text' ? `<label class="chk" title="At this time of day the presentation stops and the next item in the schedule goes live (e.g. 11:00 when the service starts). Leave empty to keep going until you click something else.">stop at <input type="time" id="itStop" value="${esc(it.stopAt || '')}" style="width:auto"></label>` : ''}
    ${it.type === 'playlist' ? `<button id="itPl" title="Choose the pictures and videos, their order and how long each shows">✎ Edit playlist</button><span class="muted" style="font-size:12px">${(n => `${n} item${n === 1 ? '' : 's'} · ${+it.secs || 8} s each${it.loop !== false ? ' · loops' : ''}`)(slidesFor(it).length)}</span>` : it.type !== 'media' && !(it.type === 'presentation' && pres(it.presId)?.kind === 'visual') ? `<select id="itTheme">${themeOptions(it.themeId || '')}</select>` : '<label class="chk"><input type="checkbox" id="itLoop"> loop</label><label class="chk" title="Play the sound of the video through the Output screen (you can also turn it on or off while it plays, under the Live preview)"><input type="checkbox" id="itAudio"> sound</label>'}
    ${it.type === 'presentation' && pres(it.presId)?.kind === 'visual' ? '<button id="itEdit" title="Open the Presentation Designer: the screens change only when you publish">✦ Designer</button>' : s || (it.type === 'presentation' && !pres(it.presId)?.pptx) || it.type === 'text' ? '<button id="itEdit" title="Open the editor: words, slides, formatting, timing">✎ Editor</button>' : ''}
    ${db.settings.screens.alt.enabled && svc().items.includes(it) && it.type !== 'audio' ? `<button id="itAlt" class="${live.altOwn && live.altOwn.itemId === it.id ? 'on' : ''}" title="Show this item on the Alternate output (lobby, overflow, side screens) instead of a copy of the Output. It keeps going there on its own, with its slide timer, while you carry on here.">➜ Alternate</button>` : ''}
    ${takesBg(it) ? (it.bgMediaId && mediaItem(it.bgMediaId) ? `<span class="bgchip" title="Background for this item. Drag another picture or video from Media to change it."><span>${mediaItem(it.bgMediaId).type === 'video' ? '🎞' : '🖼'} ${esc(mediaItem(it.bgMediaId).name)}</span><button class="sm" id="itBgX" title="Remove the background">✕</button></span>` : '<span class="muted" style="font-size:12px">Drag a picture or video from Media here to set the background</span>') : ''}`;
  if ($('#itBgX')) $('#itBgX').onclick = () => setItemBg(it, null);
  if ($('#itPl')) $('#itPl').onclick = () => editPlaylist(it);
  if ($('#itAdv')) { const pp = pres(it.presId); $('#itAdv').value = String(pp.pptx.mode ?? 'ppt');
    const retime = () => { save(); renderSlides(); if (live.itemId === it.id) { live.slides = slidesFor(it); scheduleAuto(it, live.index); } };
    $('#itAdv').onchange = e => { pp.pptx.mode = e.target.value; retime(); };
    $('#itPLoop').onchange = e => { pp.pptx.loop = e.target.checked; retime(); }; }
  const changed = () => { save(); renderSlides(); renderService(); if (live.itemId === it.id) refreshLive(); else renderCue(); };
  if ($('#itKey')) { $('#itKey').value = String(+it.transpose || 0); $('#itKey').onchange = e => { const n = +e.target.value; if (n) it.transpose = n; else delete it.transpose; changed(); }; }
  if ($('#itStop')) $('#itStop').onchange = e => { if (e.target.value) it.stopAt = e.target.value; else delete it.stopAt; save(); renderService();
    if (live.itemId === it.id) armStop(it);
    toast(it.stopAt ? (stopTarget(it) > Date.now() ? `At ${stopClock(it.id)} this stops and the next item goes live` : `${stopClock(it.id)} has already passed today; it will work next time`) : 'No stop time: it keeps going until you click something else'); };
  const td = $('#itTime') ? docOf(it) : null, ppx = it.type === 'presentation' ? pres(it.presId)?.pptx : null;
  const retimeD = () => { if (td.timing && !(+td.timing.auto > 0) && !(td.timing.per && Object.keys(td.timing.per).length) && !td.timing.loop) delete td.timing; save(); renderSlides(); if (live.itemId === it.id) scheduleAuto(it, live.index); };
  if (td) { $('#itTime').value = String(+(td.timing || {}).auto || 0);
    $('#itTime').onchange = async e => { let v = e.target.value;
      if (v === 'custom') { v = await ask('Seconds on each slide', String(+(td.timing || {}).auto || 12), 'number'); if (v == null) return renderSlides(); }
      td.timing = {...(td.timing || {}), auto: Math.max(0, Math.min(3600, Math.round(+v) || 0))}; retimeD();
      toast(td.timing?.auto ? `Each slide now moves on after ${td.timing.auto} s while this is live` : 'Slide timer off: slides change when you click'); };
    $('#itTLoop').onchange = e => { td.timing = {...(td.timing || {}), loop: e.target.checked}; retimeD(); }; }
  if ($('#addPrev')) $('#addPrev').onclick = () => addToService(newItemFrom({t:'preview'}));
  if ($('#itArr')) $('#itArr').onchange = e => { if (e.target.value) it.arrangementId = e.target.value; else delete it.arrangementId; changed(); };
  if ($('#itLines')) $('#itLines').onchange = e => { if (e.target.value === '') delete it.lines; else it.lines = +e.target.value; changed(); };
  if ($('#itTheme')) $('#itTheme').onchange = e => { it.themeId = e.target.value; changed(); };
  if ($('#itLoop')) { $('#itLoop').checked = it.loop !== false; $('#itLoop').onchange = e => { it.loop = e.target.checked; save(); }; $('#itAudio').checked = !!it.audio; $('#itAudio').onchange = e => { it.audio = e.target.checked; save(); }; }
  const pr = it.type === 'presentation' ? pres(it.presId) : null;
  if ($('#itAlt')) $('#itAlt').onclick = () => live.altOwn && live.altOwn.itemId === it.id ? altMirror() : altShow(it.id, 0);
  if (volOn() && !isPreview && !REHEARSAL && volMay('words') && volWordsFor(it)) { head.insertAdjacentHTML('beforeend', '<button id="itWords" class="vkeep">✎ Correct the words</button>'); $('#itWords').onclick = () => volWords(it); }
  if ($('#itEdit')) $('#itEdit').onclick = () => s ? editSong(s.id) : pr && pr.kind === 'visual' ? openPresDesigner(pr.id) : pr ? editPres(pr.id) : editText(it);
  if (live.pdStale && live.pdStale.itemId === it.id) head.insertAdjacentHTML('beforeend', '<div class="pdStale" role="status">The slide on the screens was deleted in the designer and stays up until you move on. Next goes to the slide after it.</div>');
  const fontCss = `font-family:${esc(th.font)};color:${th.color};font-weight:${th.bold?700:400};text-transform:${th.upper?'uppercase':'none'};text-align:${th.align};background:${tbg && tbg.kind === 'color' ? esc(tbg.color) : '#000'}`;
  grid.innerHTML = slides.map((sl, i) => `<div class="slide ${live.itemId === it.id && live.index === i ? 'live' : ''} ${ui.cue && ui.cue.itemId === it.id && ui.cue.index === i ? 'cued' : ''}" data-i="${i}">
      <div class="vis" ${sl.media ? `data-media="${sl.media.id}"` : ''} style="${fontCss}">${sl.media ? '' : esc(sl.cd ? [sl.text, cdText(sl.cd)].filter(Boolean).join('\n') : sl.text)}</div>
      <div class="lab" style="background:${groupColor(sl.media ? 'media' : sl.label)}"><span>${i+1}${sl.label ? ' · ' + esc(sl.label) : ''}</span>${svc().items.includes(it) ? actBadge(it, i) : ''}${td ? (own => `<span class="tsec ${own ? 'own' : ''}" data-tsec="${i}" title="Click to give this slide its own time">⏱ ${own || +(td.timing || {}).auto || '–'}${own || (td.timing || {}).auto ? ' s' : ''}</span>`)(+((td.timing || {}).per || {})[i] || 0) : ppx ? (own => { const m = ppx.mode ?? 'ppt', base = m === 'off' ? 0 : m === 'ppt' ? +(sl.adv || 0) : +m, v = own || base; return `<span class="tsec ${own ? 'own' : ''}" data-psec="${i}" title="Click to give this slide its own time">⏱ ${v ? v + ' s' : '–'}</span>`; })(+((ppx.per || {})[i]) || 0) : `<span>${sl.adv ? '⏱ ' + sl.adv + ' s' : sl.media ? esc(sl.media.name) : ''}</span>`}</div><span class="tleft"></span></div>`).join('') || '<div class="empty">No slides.</div>';
  if (it.type === 'countdown') wireCdForm(it, grid);
  grid.querySelectorAll('[data-psec]').forEach(c => c.onclick = async e => { e.stopPropagation(); const i = +c.dataset.psec, cur = +((ppx.per || {})[i]) || '';
    const v = await ask(`Seconds for slide ${i + 1} (leave empty to use the slide timer)`, String(cur), 'text'); if (v == null) return;
    const per = {...(ppx.per || {})}; if (+v > 0) per[i] = Math.min(3600, Math.round(+v)); else delete per[i];
    if (Object.keys(per).length) ppx.per = per; else delete ppx.per; save(); renderSlides(); if (live.itemId === it.id) scheduleAuto(it, live.index); });
  grid.querySelectorAll('[data-tsec]').forEach(c => c.onclick = async e => { e.stopPropagation(); const i = +c.dataset.tsec, tm = td.timing || {}, cur = +((tm.per || {})[i]) || '';
    const v = await ask(`Seconds for slide ${i + 1} (leave empty to use the slide timer${tm.auto ? ', ' + tm.auto + ' s' : ''})`, String(cur), 'text'); if (v == null) return;
    const per = {...(tm.per || {})}; if (+v > 0) per[i] = Math.min(3600, Math.round(+v)); else delete per[i];
    td.timing = {...tm, per}; if (!Object.keys(per).length) delete td.timing.per; retimeD(); });
  grid.querySelectorAll('[data-act]').forEach(c => c.onclick = e => { e.stopPropagation(); editSlideActions(it, +c.dataset.act); });
  if (pr && pr.kind === 'visual') pdStripThumbs(grid, slides); else pdStripThumbs(null);   // 1.39: designed slides drawn as they look
  grid.querySelectorAll('.slide').forEach(el => {
    el.onclick = () => { const i = +el.dataset.i;
      if (db.settings.reviewMode) { ui.cue = {itemId: it.id, index: i}; renderSlides(); renderCue(); } else goLive(it.id, i); };
    el.ondblclick = () => goLive(it.id, +el.dataset.i);
  });
  const ibg = takesBg(it) && it.bgMediaId && mediaItem(it.bgMediaId);
  if (ibg) opMediaURL(ibg.id).then(u => { if (!u) return; grid.querySelectorAll('.vis:not([data-media])').forEach(v => {
    if (ibg.type === 'video') { v.style.position = 'relative'; v.insertAdjacentHTML('afterbegin', `<video src="${u}#t=1" muted preload="metadata" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0"></video>`);
      v.style.isolation = 'isolate'; [...v.childNodes].filter(n => n.nodeType === 3).forEach(n => { const sp = document.createElement('span'); sp.style.cssText = 'position:relative;z-index:1'; sp.textContent = n.textContent; n.replaceWith(sp); }); }
    else { v.style.backgroundImage = `url("${u}")`; v.style.backgroundSize = 'cover'; v.style.backgroundPosition = 'center'; } }); });
  grid.querySelectorAll('[data-media]').forEach(async el => { const m = slides[+el.closest('.slide').dataset.i]?.media; if (!m) return; const u = await opMediaURL(m.id); if (!u) return; el.style.backgroundSize = m.fit === 'contain' ? 'contain' : 'cover'; el.style.backgroundPosition = 'center'; el.style.backgroundRepeat = 'no-repeat';
    if (m.type === 'video') el.innerHTML = `<video src="${u}#t=1" muted preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>`; else el.style.backgroundImage = `url("${u}")`; });
}

