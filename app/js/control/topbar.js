"use strict";
/* --- the tabs of the top bar (1.47) ---------------------------------------------------------------------------------
   Sixteen buttons of the top bar are in four tabs: a click opens a list with each button's name and what it is for.
   They are the same buttons as before (same ids, same handlers); only their place is new. The lists are popovers: the
   browser closes one when something else is clicked. Volunteer mode shows only a few of these buttons, so there they
   stay in the bar itself, as they were (hmPlace). --- */
// id, sign, words in the bar (volunteer mode), name in the list, what it is for, tooltip
const HM = [
  ['hmSchedule', 'Schedule', [
    ['svcNew', '＋', '', 'New schedule', 'Empty, a copy, or from a template', 'New schedule: empty, a copy of an earlier one, or from a template'],
    ['svcCal', '📅', '', 'Calendar', 'All schedules by date', 'Calendar: all schedules by date, past services and templates'],
    ['svcRen', '✎', '', 'Rename or change date', '', 'Rename this schedule, or change its date'],
    ['svcSave', '💾', '', 'Save to a file', 'To open on another computer', 'Save this schedule, with its songs, presentations and media, to one file you can open on another computer'],
    ['svcOpen', '📂', '', 'Open a file', 'SanctuaryCue or EasyWorship', 'Open a schedule file: SanctuaryCue (.sancue) or EasyWorship (.ewsx)'],
    ['svcPrint', '🖨', 'Run sheet', 'Run sheet', 'Print it for the pastor and team', 'Print the schedule, with notes, song orders and timings, for the pastor and team'],
    null,
    ['svcDel', '🗑', '', 'Delete this schedule', '', 'Delete this schedule']]],
  ['hmChecks', 'Checks', [
    ['sunBtn', '☀', 'Sunday check', 'Sunday check', 'Screens, sound and slides, step by step', 'Sunday check: open the screens, show a test slide, play a test sound and check everything, step by step'],
    ['svcCheck', '✓', 'Check', 'Check this schedule', 'Missing songs, pictures and videos', 'Pre-service check: missing songs, pictures, videos and audio, the screens, fonts, sound and backups']]],
  ['hmScreens', 'Screens & Livestream', [
    ['displaysBtn', '🖥', '', 'Displays', 'Which display shows what', 'Choose which display gets Output, Alternate output and Foldback'],
    ['layoutsBtn', '▦', '', 'Layouts', 'Design what each screen shows', 'Layout Designer: design what each screen shows (words, Scripture, cameras, clock, notes…)'],
    ['openStream', '📡', '', 'Stream Overlay', 'Words for OBS and your livestream', 'Lyrics for your livestream: a see-through OBS Browser Source or a green-screen window, and OBS scene switching']]],
  ['hmTools', 'Tools', [
    ['remoteBtn', '📱', '', 'Phone Remote', 'Run the service from a phone', 'Phone Remote: run the service from a phone or tablet'],
    ['importBtn', '📥', '', 'Import', 'Songs, presentations, pictures, backups', 'Import songs, presentations, pictures, videos, audio or a backup'],
    ['exportBtn', '📤', '', 'Export', 'A backup, or songs to share', 'Export: a backup of the whole library, or songs to share'],
    ['settingsBtn', '⚙', '', 'Settings', '', 'Settings']]]];
// where a button goes when it is in the bar itself: left of the gap, or before ▶ Screens
const HM_RIGHT = ['sunBtn'];
const hmItem = ([id, ic, words, name, hint, tip]) => `<button id="${id}" class="hmi" title="${esc(tip)}" aria-label="${esc(name)}"><span class="mi">${ic}</span>${words ? `<span class="hl${HM_RIGHT.includes(id) ? '' : ' hl2'}"> ${words}</span>` : ''}<span class="hm"><b>${esc(name)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span></button>`;
const hmHTML = () => HM.map(([id, name, items]) => `<button id="${id}" class="hmt" popovertarget="${id}L">${esc(name)}<i aria-hidden="true">▼</i></button><div id="${id}L" class="hmenu" popover role="group" aria-label="${esc(name)}">${items.map(x => x ? hmItem(x) : '<hr>').join('')}</div>`).join('');
const hmOpen = () => $('header .hmenu:popover-open'), hmTab = L => document.getElementById(L.id.slice(0, -1));
// keys: it was used with the keyboard, so the tab has the focus next. After the mouse nothing has it: a tab that kept it
// would take Space and the arrows (the browser counts it as reached with the keyboard as soon as a key is pressed), and
// they have to go on moving the slides.
function hmClose(L, keys){ L.hidePopover(); if (keys) hmTab(L).focus({focusVisible: true}); else if (document.activeElement?.closest('header')) document.activeElement.blur(); }
function hmStart(){
  for (const t of document.querySelectorAll('header .hmt')) t.addEventListener('click', e => { if (e.detail) t.blur(); });   // (detail: 0 for a click made with a key)
  // something chosen: the list closes first, so that a dialog opened with the keyboard gives the focus back to the tab
  for (const L of document.querySelectorAll('header .hmenu')) L.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.parentElement === L && L.matches(':popover-open')) hmClose(L, !e.detail); }, true);
  window.addEventListener('keydown', hmKey, true);
}
// Before every other key handler: Esc closes an open list and nothing else (it would clear the screens). ↑ and ↓ go
// through the list when a tab or the list has the focus, so with the keyboard only.
function hmKey(e){
  const L = hmOpen(), a = document.activeElement, own = a && (a.matches('.hmt') ? document.getElementById(a.id + 'L') : a.closest('.hmenu'));
  if (e.key === 'Escape') { if (L) { e.preventDefault(); e.stopImmediatePropagation(); hmClose(L, !!own); } return; }
  const d = {ArrowDown: 1, ArrowUp: -1}[e.key]; if (!d || !own || e.ctrlKey || e.altKey || e.metaKey) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (!own.matches(':popover-open')) own.showPopover({source: a});
  const k = [...own.querySelectorAll('button')].filter(b => b.offsetWidth && !b.disabled), i = k.indexOf(a); if (k.length) k[i < 0 ? (d > 0 ? 0 : k.length - 1) : (i + d + k.length) % k.length].focus({focusVisible: true});
}
// Volunteer mode (and rehearsals): the few buttons a volunteer has stand in the bar; otherwise they are in their lists.
function hmPlace(inBar){
  const hd = $('header'); if (!hd || !$('#hmSchedule') || hd.classList.contains('nomenu') === inBar) return; const L = hmOpen(); if (L) L.hidePopover();
  hd.classList.toggle('nomenu', inBar); const gap = hd.querySelector('.grow');
  for (const [id, , items] of HM) { const list = document.getElementById(id + 'L'); const hr = list.querySelector('hr');
    for (const x of items) { if (!x) { if (hr) list.append(hr); continue; } const b = document.getElementById(x[0]); if (!inBar) list.append(b); else if (HM_RIGHT.includes(x[0])) $('#openOut').before(b); else gap.before(b); } }
  hdrFit();
}
// how many problems the pre-service check found: on its button, and on the tab it is in
function hmBadge(n){ for (const b of [$('#svcCheck'), $('#hmChecks')]) if (b) { if (n) b.dataset.n = n; else delete b.dataset.n; } const t = $('#hmChecks'); if (t) { if (n) t.setAttribute('aria-label', `Checks: ${n} problem${n === 1 ? '' : 's'} to fix`); else t.removeAttribute('aria-label'); } }
