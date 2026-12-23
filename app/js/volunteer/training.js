"use strict";
/* --- practising (1.45): the rehearsal window with a coach -----------------------------------------------------------------
   Everything a volunteer does here happens in the rehearsal window (rehearsal/guard.js): the screens, the livestream, OBS
   and the library can't be reached from it. The coach asks for one thing at a time and looks at the live state to see
   whether it was done. What was finished is kept on this computer only. --- */
const trainRead = () => { try { return trainClean(JSON.parse(localStorage.getItem(TRAIN_KEY) || 'null')); } catch { return {}; } };
/* [key, what to do, a hint, where to look, done(), set up(), only if()] */
const TRAIN = [
  ['start', 'Start the service: put “Welcome” on the screens.', 'Press the green ▶ next to it.', () => trGo('Welcome'), () => trLive('Welcome')],
  ['next', 'Go to the next slide.', 'The large Next button, or the space bar.', () => '#vbNext', () => live.index > TR.at.index || live.itemId !== TR.at.itemId],
  ['back', 'That was one too many. Go back one slide.', 'The Back button, or ← on the keyboard.', () => '#vbBack', () => TR.was !== null && live.index < TR.was, () => { goLive(trItem('Welcome').id, 1); TR.was = 1; }],
  ['song', 'The song starts now. Show “Amazing Grace”.', 'Press ▶ next to the song.', () => trGo('Amazing Grace'), () => trLive('Amazing Grace')],
  ['jump', 'The band skips ahead. Show slide 3 of the song at once.', 'Press the slide itself in the middle.', () => '#slides .slide[data-i="2"]', () => trLive('Amazing Grace') && live.index === 2],
  ['clear', 'The band plays without singing. Take the words off, but leave the background.', 'Press Clear.', () => '#vbClear', () => live.clearText && !live.black],
  ['words', 'They sing again. Bring the words back.', 'Press Clear once more. Next brings them back too.', () => '#vbClear', () => !live.clearText, () => { if (!live.clearText) toggle('clearText'); }],
  ['black', 'Somebody is praying. Make the screens black.', 'Press Black.', () => '#vbBlack', () => live.black],
  ['light', 'Bring the picture back.', 'Press Black again, or ✕ on the red sign at the top.', () => '#vbBlack', () => !live.black, () => { if (!live.black) toggle('black'); }],
  ['alert', 'A car has its lights on. Show an alert with any words you like.', 'More → Audience alert: type it, then Show.', () => VW.more ? '#msgShow' : '#vbMore', () => !!live.message, null, () => volMay('alert')],
  ['alertoff', 'Take the alert off again.', 'Hide in the same box, or ✕ on the sign at the top.', () => '[data-vs=msg]', () => !live.message, () => { if (!live.message) showMessage('Blue car: your lights are on', 0); }, () => volMay('alert')],
  ['name', 'The speaker comes up. Show a name as a lower third.', 'More → Lower third: type a name, then Show.', () => VW.more ? '#ltShow' : '#vbMore', () => !!live.lt, null, () => volMay('lt')],
  ['timer', 'Start a countdown.', 'More → Timer: Start.', () => VW.more ? '#tmGo' : '#vbMore', () => live.timer.running, () => { if (live.timer.running) timerToggle(); }, () => volMay('timer')],
  ['wrong', 'Oh no: the wrong song is on the screens! Show “Amazing Grace” again.', 'Stay calm. Press ▶ next to the right item.', () => trGo('Amazing Grace'), () => trLive('Amazing Grace') && !live.black, () => { goLive(trItem('Doxology').id, 0); }],
  ['emergency', 'Something is on the screens that nobody should see. Make everything black.', '🚨 Emergency → Everything black.', () => VW.em ? '[data-em=black]' : '#vbEm', () => live.black && VW.em, () => { if (live.black) toggle('black'); }],
  ['calm', 'It is solved. Go back to the service.', 'Press the same button again.', () => '[data-em=black]', () => !live.black, () => { if (!live.black) { live.black = true; broadcast(); } if (!VW.em) volEmergency(true); }],
  ['end', 'The service is over. Show “Goodbye”.', 'Close the red panel with ✕ if it is in the way.', () => trGo('Goodbye'), () => trLive('Goodbye')]];
const TR = {i: -1, list: [], at: {}, was: null, ok: false, t: 0, hi: null};
const trItem = t => svc().items.find(i => i.type !== 'header' && itemTitle(i).startsWith(t)), trLive = t => { const it = findItem(live.itemId); return !!it && itemTitle(it).startsWith(t); };
const trGo = t => { const it = trItem(t); return it ? `#svcList .it[data-id="${it.id}"] .vgo` : ''; };
// the sample service: made in the rehearsal window, never stored
function trainService(){
  const ag = SAMPLE_SONGS.find(s => s.id === 'amazing'), dx = SAMPLE_SONGS.find(s => s.id === 'doxology');
  for (const s of [ag, dx]) { const i = db.songs.findIndex(x => x.id === 'practice-' + s.id), c = {...structuredClone(s), id: 'practice-' + s.id}; if (i < 0) db.songs.push(c); else db.songs[i] = c; }
  const h = title => ({id: uid(), type: 'header', title}), x = (title, text) => ({id: uid(), type: 'text', title, text});
  return {id: 'practice', name: 'Practice service', items: [h('Before the service'), x('Welcome', 'Welcome!\nWe are glad you are here.\n\nPlease silence your phone.\n\nThe service begins shortly.'), h('Worship'), {id: uid(), type: 'song', songId: 'practice-amazing'}, {id: uid(), type: 'song', songId: 'practice-doxology'}, h('Message'), x('Today’s reading', 'Psalm 23\n\nThe LORD is my shepherd;\nI shall not want.'), h('End'), x('Goodbye', 'Go in peace.\nSee you next Sunday!')]};
}

/* ---- in the console ---- */
function openTraining(){
  if (REHEARSAL) return; const done = trainRead(), n = TRAIN.filter(t => done[t[0]]).length;
  const m = modal('🎓 Practise running a service', `<p style="margin-top:0">A window opens with a sample service and the volunteer’s screen. A coach asks for one thing at a time: ${TRAIN.length} short exercises, about ten minutes. <b>${RH_SAFE}.</b></p>
    <p>${n ? `${n} of ${TRAIN.length} exercises were done on this computer.` : 'Nobody has practised on this computer yet.'}</p>
    ${n ? `<details><summary>Which ones</summary><ul class="tcl">${TRAIN.map(t => `<li>${done[t[0]] ? '✓' : '○'} ${esc(t[1])}</li>`).join('')}</ul></details>` : ''}
    <div class="row" style="margin-top:12px"><button class="acc" id="trGo">🎓 Start practising</button><button id="trOwn" title="The coach is not there; everything else is the same">Practise with “${esc(svc().name)}”</button><button id="trCard">🖨 Quick-reference guide…</button>${n ? '<button id="trReset">Start over for someone new</button>' : ''}</div>`);
  const go = async own => { if (!host || !host.rehearsalOpen) return toast('Practising works in the SanctuaryCue app'); rhListen(); saveFlush(); const r = await host.rehearsalOpen(own ? svc().id : 'practice', true); if (!r || r.error) return a11yError(m, 'The practice window could not be opened' + (r && r.error ? ': ' + r.error : '')); m.classList.remove('open'); if (r.again) toast('A rehearsal or practice window is already open: it is in front now'); };
  $('#trGo', m).onclick = () => go(false); $('#trOwn', m).onclick = () => go(true); $('#trCard', m).onclick = () => openQuickCard(openTraining); if ($('#trReset', m)) $('#trReset', m).onclick = () => { localStorage.removeItem(TRAIN_KEY); openTraining(); };
}
function trainKeep(id){ if (!TRAIN.some(t => t[0] === id)) return; const d = trainRead(); d[id] = isoDay(new Date()); localStorage.setItem(TRAIN_KEY, JSON.stringify(d)); }

/* ---- in the practice window ---- */
function trainStart(){
  document.title = 'SanctuaryCue — Practice'; $('.rhT').textContent = '🎓 PRACTICE'; $('#rhGo').hidden = $('#rhSkip').hidden = $('#rhList').hidden = $('#rhObsL').hidden = $('#rhClock').hidden = true;
  const want = new URLSearchParams(location.search).get('svc'); if (want !== 'practice') return volApply();
  db.services.unshift(trainService()); db.currentServiceId = 'practice'; ui.selItemId = null; volApply(); renderAll();
  const b = document.createElement('div'); b.id = 'tcBar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Coach'); $('#rhBar').after(b);
  TR.list = TRAIN.filter(t => !t[6] || t[6]()); trainTo(0); TR.t = setInterval(trainLook, 200);
}
function trainTo(i){
  TR.i = i; TR.ok = false; TR.was = null; const x = TR.list[i], b = $('#tcBar'); b.classList.remove('ok');
  if (!x) { clearInterval(TR.t); trainHi(''); b.classList.add('ok'); b.innerHTML = `<div class="tcT" role="status"><b>🎉 That’s everything. You can run a service.</b><small>Go on practising here as long as you like: nothing leaves this window.</small></div><button id="tcAgain">Once more</button><button class="acc" id="tcEnd">Finish</button>`; $('#tcAgain').onclick = () => { trainTo(0); TR.t = setInterval(trainLook, 200); }; $('#tcEnd').onclick = () => window.close(); return; }
  if (x[5]) x[5](); TR.at = {itemId: live.itemId, index: live.index};
  b.innerHTML = `<span class="tcN">${i + 1} of ${TR.list.length}</span><div class="tcT" role="status"><b>${esc(x[1])}</b><small id="tcH"></small></div><button id="tcHint">Show me</button><button id="tcSkip">Skip</button>`;
  trainHi(''); $('#tcHint').onclick = () => { $('#tcH').textContent = x[2]; TR.show = true; trainLook(); }; $('#tcSkip').onclick = () => trainTo(i + 1); TR.show = false;
}
function trainHi(sel){ const e = sel ? document.querySelector(sel) : null; if (TR.hi === e) return; TR.hi?.classList.remove('tcHi'); TR.hi = e; e?.classList.add('tcHi'); e?.scrollIntoView?.({block: 'nearest'}); }
function trainLook(){
  const x = TR.list[TR.i]; if (!x || TR.ok) return; let ok = false; try { ok = !!x[4](); } catch {}
  if (!ok) return trainHi(TR.show ? x[3]() : ''); TR.ok = true; trainHi(''); RHT.bc?.postMessage({type: 'trained', id: x[0]}); const b = $('#tcBar'), i = TR.i; b.classList.add('ok'); $('.tcT', b).innerHTML = '<b>✓ Well done</b>'; $('#tcHint').hidden = true; setTimeout(() => { if (TR.i === i) trainTo(i + 1); }, 1100);
}

/* ---- the guide to print: one page, made from what this church's volunteers have ---- */
function quickCardHTML(o = {}){
  const c = db.settings.vol || {view: 'simple', perms: {}, quick: [], call: ''}, may = k => volAllowed(c, k), L = volLook(), simple = c.view !== 'classic', row = (a, b) => `<tr><td><b>${a}</b></td><td>${b}</td></tr>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Running the service</title><style>${SHEET_CSS}
    td:first-child{width:34%}h2{font-size:13pt;margin:16px 0 4px}.box{border:2px solid #333;border-radius:6px;padding:8px 12px;margin-top:14px}.big{font-size:12.5pt}ol{margin:4px 0;padding-left:20px}li{margin:3px 0}</style></head><body><h1>Running the service</h1><div class="sub">${esc(db.settings.churchName || '')} · SanctuaryCue · ${printedOn()}</div>
  <h2>Before the service</h2><ol class="big">${may('check') ? '<li><b>☀ Sunday check</b>: goes through the screens, the sound and the schedule with you.</li>' : ''}${may('screens') ? '<li><b>▶ Screens</b>: opens the screens. The sign at the top says “Screens on”.</li>' : '<li>The sign at the top must say “Screens on”.</li>'}<li>${simple ? 'Press the green <b>▶</b> next to the first item.' : 'Double-click the first item in the schedule.'}</li></ol>
  <h2>During the service</h2><table class="big">${row('Next slide', `${simple ? 'The large <b>Next</b> button' : '<b>Next ▶</b>'}, the space bar or →`)}${row('One slide back', `${simple ? '<b>Back</b>' : '<b>◀ Prev</b>'} or ←`)}${row('Another slide', 'Press the slide itself in the middle')}${row('Another item', simple ? '<b>▶</b> next to it' : 'Double-click it in the schedule')}${row('Words off, picture stays', `${simple ? '<b>Clear</b>' : '<b>Text</b>'} or F2. The same again: words on`)}${row('Everything black', '<b>Black</b> or B. The same again: picture back')}${row('The church’s logo', '<b>Logo</b> or F4')}
  ${may('alert') ? row('An alert', `${simple ? 'More → ' : ''}Audience alert: type it, Show. Hide takes it off`) : ''}${may('lt') ? row('A name on the screens', `${simple ? 'More → ' : ''}Lower third: type it, Show`) : ''}${may('timer') ? row('A countdown', `${simple ? 'More → ' : ''}Timer: Start / Pause, or T`) : ''}${may('audio') ? row('Music', `${simple ? 'More → ' : ''}Audio: Play, Fade out`) : ''}${may('words') ? row('A spelling mistake', 'Choose the item, then ✎ Correct the words') : ''}</table>
  ${simple && c.quick.length ? `<h2>Your own buttons</h2><table>${c.quick.map(q => row(esc(volQuickName(q, L)), esc(VOL_QUICK[q.a].n) + (VOL_DO[q.a].on ? '. Press again to take it off' : ''))).join('')}</table>` : ''}
  <div class="box"><h2 style="margin-top:0">When something is wrong</h2><ol><li>${simple ? '<b>🚨 Emergency → Everything black</b>' : 'Press <b>B</b>: black'}. Then think.</li><li>Wrong slide? Press the right one. Nothing else is needed.</li><li>Screens dark? Look at the signs at the top: ${simple ? 'press ✕ on a red one' : 'is <b>Output</b> ON?'}</li></ol>${c.call ? `<p class="big"><b>Ask for help:</b> ${esc(c.call).replace(/\n/g, '<br>')}</p>` : '<p><b>Ask for help:</b> ________________________________</p>'}</div>${o.practise ? '<p>New? Practise first: <b>🎓 Practise</b> at the top opens a sample service that can’t reach the screens.</p>' : ''}</body></html>`;
}
function openQuickCard(back){ openPrintable('🖨 Quick-reference guide for volunteers', 'SanctuaryCue - running the service', [['practise', 'Mention practising', true]], quickCardHTML, back); }
