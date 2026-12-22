"use strict";
/* --- the simple volunteer screen (1.45) -----------------------------------------------------------------------------------
   The same console, laid out for a finger: what is live and what comes next side by side, the schedule with a ▶ on every
   item, the slides under it, and a bar of large buttons. No second set of controls: the previews are the console's own,
   moved here and back (volLayout), and every button calls the function its small brother calls. The boxes on the right
   that a volunteer may use open over the slides with "More". --- */
const VW = {on: false, t: 0, back: [], more: false, em: false, said: ''};
function volMove(el, to){ if (!el) return; const mark = document.createComment('vol'); el.before(mark); VW.back.push([el, mark]); to.append(el); }
function volLayout(on){
  if (on === VW.on) { if (on) volDrawBar(); return; } VW.on = on; document.body.classList.toggle('vsimple', on);
  const v = previewStage && previewStage.vid('get'), played = v && !v.paused && !v.ended;
  if (on) {
    const S = document.createElement('div'); S.id = 'volStat'; S.setAttribute('role', 'region'); S.setAttribute('aria-label', 'What is on the screens'); S.innerHTML = '<div id="vsChips"></div><span class="grow"></span><span id="vsClock"></span><span id="vsSay" class="sr" role="status"></span>'; $('header').after(S);
    const T = document.createElement('div'); T.id = 'volTop'; T.innerHTML = `<section class="vtc" id="vtLive" aria-label="Live now"><div class="vth"><b>LIVE NOW</b><span id="vtL"></span></div></section><section class="vtc" id="vtNext" aria-label="Next"><div class="vth"><b id="vtNh">NEXT</b><span id="vtN"></span></div></section>`; $('#center').prepend(T);
    for (const s of ['#preview', '#vidBar', '#planBar', '#altBar']) volMove($(s), $('#vtLive')); volMove($('#cueView'), $('#vtNext'));
    const B = document.createElement('div'); B.id = 'volBar'; B.setAttribute('role', 'toolbar'); B.setAttribute('aria-label', 'Run the service'); $('#app').append(B); volDrawBar();
    VW.t = setInterval(volDraw, 500); $('#slides').scrollTop = 0;
  } else {
    clearInterval(VW.t); VW.more = VW.em = false; document.body.classList.remove('vmore'); for (const [el, mark] of VW.back.reverse()) mark.replaceWith(el); VW.back = []; for (const s of ['#volStat', '#volTop', '#volBar', '#volEm']) $(s)?.remove();
  }
  if (previewStage) { previewStage.render(livePayload()); if (played) previewStage.vid('play'); } renderCue(); volDraw(); window.dispatchEvent(new Event('resize'));
}
const volBtn = (id, big, small, cls = '', title = '') => `<button id="${id}" class="vb ${cls}" ${title ? `title="${esc(title)}"` : ''}><b>${big}</b>${small ? `<small>${esc(small)}</small>` : ''}</button>`;
function volDrawBar(){
  const B = $('#volBar'); if (!B) return; const q = volCfg().quick, L = volLook();
  B.innerHTML = `<div class="vbg">${volBtn('vbBack', '◀', 'Back', 'nav')}${volBtn('vbNext', '▶', 'Next', 'nav next')}</div><div class="vbg">${volBtn('vbClear', 'Clear', 'words', '', 'Take the words off. The background stays')}${volBtn('vbBlack', 'Black', 'screens')}${volBtn('vbLogo', 'Logo', '')}</div>
    <div class="vbg vq">${q.map(x => `<button class="vb q" data-vq="${esc(x.id)}" aria-pressed="false"><b>${esc(volQuickName(x, L))}</b></button>`).join('')}</div><div class="vbg">${volBtn('vbMore', '☰', 'More', '', 'Audio, alerts, lower thirds, timer…')}${volBtn('vbEm', '🚨', 'Emergency', 'em')}</div>`;
  $('#vbBack').onclick = () => step(-1); $('#vbNext').onclick = () => ui.cue ? take() : step(1);
  $('#vbClear').onclick = () => toggle('clearText'); $('#vbBlack').onclick = () => toggle('black'); $('#vbLogo').onclick = () => toggle('logo');
  $('#vbMore').onclick = () => volMore(!VW.more); $('#vbEm').onclick = () => volEmergency(!VW.em);
  B.querySelectorAll('[data-vq]').forEach(b => b.onclick = () => { const x = volCfg().quick.find(y => y.id === b.dataset.vq); if (x) volQuickRun(x); });
  $('#vbMore').hidden = !['audio', 'alert', 'lt', 'ticker', 'stage', 'notes', 'timer', 'strm', 'cam'].some(k => volMay(k) && !panelCfg().hidden.includes(k)); volDraw();
}
function volMore(on){ VW.more = on; document.body.classList.toggle('vmore', on); if (on && VW.em) volEmergency(false); volDraw(); }

/* ---- the volunteer's own buttons: what each does, and whether it is on now ---- */
const VOL_DO = {
  audio: {on: q => AP.id === q.audioId && AP.el && !AP.el.paused, go: (q, on) => on ? fadeOutAudio(2) : audioItem(q.audioId) ? playAudio(q.audioId, {restart: true}) : toast('That audio is no longer in the library')},
  audioStop: {go: () => stopAudio()}, audioFade: {go: q => fadeOutAudio(q.secs || 3)},
  msg: {on: q => !!live.message && live.message === q.text, go: (q, on) => showMessage(on ? '' : q.text, on ? 0 : q.secs)},
  lt: {on: q => !!live.lt && live.lt.l1 === q.l1 && live.lt.l2 === q.l2, go: (q, on) => on ? ltHide() : ltShow(q.l1, q.l2, q.secs)}, ltHide: {go: () => ltHide()},
  ticker: {on: () => !!live.ticker, go: (q, on) => on ? tickerHide() : tickerShow()},
  stage: {on: q => !!live.stageMsg && live.stageMsg === q.text, go: (q, on) => { live.stageMsg = on ? '' : q.text; broadcast(); }},
  timer: {on: () => live.timer.running, go: (q, on) => { if (on) return timerToggle(); timerSet(q.mins * 60); timerToggle(); }},
  notes: {on: () => !!live.notesOn, go: (q, on) => notesShow(!on)}, clearBg: {on: () => !!live.clearBg, go: () => toggle('clearBg')}, bug: {on: () => !!live.bug, go: () => toggle('bug')},
  output: {on: () => !!live.outputOff, go: () => toggleOutput()}, sblack: {on: () => sgNow().black, go: (q, on) => streamBlack(!on)}, sscr: {on: q => sgNow().screen === q.scr, go: (q, on) => streamScreen(on ? '' : q.scr, !on)},
  slt: {on: q => !!sgNow().lt && sgNow().lt.l1 === q.l1, go: (q, on) => on ? sltHide() : sltShow(q.l1, q.l2, q.secs)},
  scene: {go: q => sceneRecall(q.scene, true)}, obs: {on: q => OBSC.ok && OBSC.last === q.obs, go: q => obsScene(q.obs)}};
function volQuickRun(q){ const d = VOL_DO[q.a]; if (!d) return; try { d.go(q, d.on ? !!d.on(q) : false); } catch (e) { host?.log?.('warn', 'volunteer button failed: ' + (e.message || e)); toast('⚠ That did not work'); } volDraw(); }

/* ---- what is live, in words ---- */
const volStreams = () => { const h = streamHealth(); return h.pic.lvl !== 'off' || h.obs.lvl !== 'off' || h.snd.lvl !== 'off' || !!OBS_ON; };
function volStatus(){
  const out = [], put = (lvl, t, act) => out.push({lvl, t, act}), it = findItem(live.itemId), n = live.slides ? live.slides.length : 0;
  if (!REHEARSAL) { if (anyScreenOpen()) put('ok', 'Screens on'); else put('warn', 'Screens are closed', volMay('screens') ? 'screens' : ''); }
  if (live.outputOff) put('bad', 'OUTPUT IS OFF', volMay('screens') ? 'output' : ''); if (live.black) put('bad', 'BLACK', 'black'); if (live.logo) put('warn', 'Logo is showing', 'logo');
  if (live.clearText && live.itemId && !(live.bg && live.bg.deck)) put('warn', 'Words are off', live.cleared ? '' : 'clearText'); if (live.message) put('warn', 'Alert is showing', 'msg'); if (live.lt) put('info', 'Lower third is showing', 'lt');
  if (live.timer.running) put('info', 'Timer ' + fmtVT(Math.max(0, timerRemaining(live.timer) / 1000)));
  if (volStreams()) { const h = streamHealth(), g = sgNow(), w = [h.pic, h.snd, h.obs].filter(x => x.lvl === 'bad')[0];
    if (live.privacy) put('bad', live.privacyLock ? 'Livestream hidden (locked)' : 'Livestream hidden'); else if (g.black) put('bad', 'Livestream is black', 'sblack'); else if (g.screen) put('warn', 'Livestream: ' + sgScreenName(g.screen), 'sscr'); else if (w) put('bad', w.t); else put('ok', OBSC.stream && OBSC.stream.on ? 'Livestream is on' : 'Livestream ready'); }
  return {chips: out, title: it ? itemTitle(it) : '', at: it && n ? `${live.index + 1} of ${n}` : ''};
}
const VOL_UNDO = {screens: () => { openScreens(); }, output: () => toggleOutput(), black: () => toggle('black'), logo: () => toggle('logo'), clearText: () => toggle('clearText'), msg: () => showMessage('', 0), lt: () => ltHide(), sblack: () => streamBlack(false), sscr: () => streamScreen('')};
function volDraw(){
  if (!VW.on || !$('#volStat')) return; const s = volStatus(), C = $('#vsChips');
  const h = s.chips.map(c => c.act ? `<button class="vs ${c.lvl}" data-vs="${c.act}" title="Press to ${c.act === 'screens' ? 'open the screens' : 'switch this off'}">${esc(c.t)}<i aria-hidden="true">${c.act === 'screens' ? '▶' : '✕'}</i></button>` : `<span class="vs ${c.lvl}">${esc(c.t)}</span>`).join('');
  if (C._h !== h) { C._h = h; C.innerHTML = h; C.querySelectorAll('[data-vs]').forEach(b => b.onclick = () => { VOL_UNDO[b.dataset.vs](); volDraw(); }); }
  const put = (id, t) => { const e = $(id); if (e && e.textContent !== t) e.textContent = t; }, off = live.outputOff || live.black || !s.title;
  put('#vsClock', clockStr()); put('#vtL', s.title ? `${s.title} · ${s.at}` : 'Nothing yet: press ▶ next to an item'); $('#vtLive').classList.toggle('off', off);
  put('#vtNh', ui.cue ? 'CHOSEN: PRESS NEXT TO SHOW IT' : 'NEXT'); put('#vtN', $('#cueLabel').textContent);
  // said to a screen reader when it changes: not the clock, not the timer
  const say = [s.title && `${s.title}, slide ${s.at}`, ...s.chips.filter(c => c.lvl === 'bad' || c.act).map(c => c.t)].filter(Boolean).join('. '); if (say !== VW.said) { VW.said = say; put('#vsSay', say); }
  const on = (id, v) => { const b = $(id); if (b) { b.classList.toggle('on', !!v); b.setAttribute('aria-pressed', !!v); } }; on('#vbClear', live.clearText); on('#vbBlack', live.black); on('#vbLogo', live.logo); on('#vbMore', VW.more); on('#vbEm', VW.em);
  for (const b of document.querySelectorAll('#volBar [data-vq]')) { const q = volCfg().quick.find(x => x.id === b.dataset.vq), d = q && VOL_DO[q.a], v = !!(d && d.on && d.on(q)); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); }
  if (VW.em) volEmDraw();
}

/* ---- when something is wrong: everything dark or silent with one press, and who to ask ---- */
const VOL_EM = [
  ['black', '⬛', 'Everything black', 'All screens' , () => live.black && (!volStreams() || sgNow().black || live.privacy), on => { live.black = on; if (volStreams()) streamBlack(on); else broadcast(); }],
  ['hide', '🔒', 'Hide the livestream', 'Picture and sound; the room is not touched', () => !!live.privacy, on => privacySet(on, 'operator')],
  ['mute', '🔇', 'Stop all sound', 'Audio, videos and the livestream', () => volQuiet(), on => volSilence(on)]];
const volMutes = () => !!(db.settings.mix && db.settings.mix.sources && db.settings.mix.sources.length);
const volQuiet = () => !!VW.quiet && (!AP.el || AP.el.paused) && (!volMutes() || mixCfg().master.mute === true);
function volSilence(on){ VW.quiet = on; if (on) { stopAudio(); if (live.bg && live.bg.kind === 'video' && live.vid) { live.vid.muted = true; vidCmd('sound', {muted: true}); renderVidBar(); } } if (volMutes()) mixCmd({op: 'master', field: 'mute', value: on}); else broadcast(); }
function volEmergency(on){
  VW.em = on; $('#volEm')?.remove(); if (!on) return volDraw(); if (VW.more) volMore(false);
  const E = document.createElement('div'); E.id = 'volEm'; E.setAttribute('role', 'region'); E.setAttribute('aria-label', 'Emergency'); const call = volCfg().call;
  E.innerHTML = VOL_EM.filter(x => x[0] !== 'hide' || volStreams()).map(([k, ic, n, d]) => `<button class="vb em1" data-em="${k}"><b>${ic} ${n}</b><small>${k === 'black' && volStreams() ? 'All screens and the livestream' : d}</small><i></i></button>`).join('') + `<div class="vecall"><b>Ask for help</b><p>${call ? esc(call).replace(/\n/g, '<br>') : 'Nobody was filled in: 🔒 Volunteer mode in Settings.'}</p></div><button id="vecX" title="Close">✕</button>`;
  $('#volBar').before(E); E.querySelectorAll('[data-em]').forEach(b => b.onclick = () => { const x = VOL_EM.find(y => y[0] === b.dataset.em); x[5](!x[4]()); volDraw(); }); $('#vecX').onclick = () => { volEmergency(false); $('#vbEm').focus(); }; volDraw();
}
function volEmDraw(){ document.querySelectorAll('#volEm [data-em]').forEach(b => { const on = !!VOL_EM.find(y => y[0] === b.dataset.em)[4](); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); const t = on ? 'ON: press to go back' : ''; if (b.lastElementChild.textContent !== t) b.lastElementChild.textContent = t; }); }

/* ---- correcting a word (permission "words"): only the words of one slide, everywhere they stand in that item ---- */
const volWordsFor = it => { if (!it) return null; if (it.type === 'song') { const s = song(it.songId); return s ? {o: s, k: 'text'} : null; } if (it.type === 'text') return {o: it, k: 'text'}; if (it.type === 'presentation') { const p = pres(it.presId); return p && p.kind !== 'visual' && !p.pptx ? {o: p, k: 'text'} : null; } return null; };
function volWords(it){
  if (REHEARSAL || !it || volNo('words')) return; const src = volWordsFor(it); if (!src) return toast('The words of this item can’t be changed here'); const list = slidesFor(it);
  let i = live.itemId === it.id && live.index >= 0 ? live.index : 0;
  const m = modal(`Correct the words · ${itemTitle(it)}`, `<label for="vwS">Slide</label><select id="vwS">${list.map((s, k) => `<option value="${k}">${k + 1}${s.label ? ' · ' + esc(s.label) : ''}: ${esc(String(s.text || '').split('\n')[0].slice(0, 60))}</option>`).join('')}</select><div id="vwL"></div><p class="muted">Lines that come back (a chorus) are corrected everywhere in this item. To add or remove lines, ask someone with the full app.</p>`,
    () => { const was = lines(), now = [...m.querySelectorAll('[data-vw]')].map(e => stripChords(e.value)); if (now.some(x => !x)) { a11yError(m, 'A line can’t be empty'); return false; } const r = volFixText(src.o[src.k], was, now); if (r.miss.length) { a11yError(m, `This line can’t be changed here: “${r.miss[0]}”`); return false; } if (!r.n) return; src.o[src.k] = r.text; save(); refreshLive(); renderService(); renderSlides(); host?.log?.('info', 'volunteer corrected words'); toast(`Corrected${r.n > 1 ? ` in ${r.n} places` : ''}`); }, 'Correct');
  const lines = () => String(list[i].text || '').split('\n').map(x => stripChords(x)).filter(Boolean), draw = () => { $('#vwL', m).innerHTML = lines().map((l, k) => `<input data-vw="${k}" aria-label="Line ${k + 1}" spellcheck="true" value="${esc(l)}">`).join(''); };
  $('#vwS', m).value = String(i); $('#vwS', m).onchange = e => { i = +e.target.value; draw(); }; draw();
}
