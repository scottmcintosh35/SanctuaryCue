"use strict";
/* --- accessibility (1.45): keyboard, screen readers, size of the text, contrast, less movement ---------------------------
   The console draws itself with innerHTML and onclick handlers. Instead of asking each of its parts to remember roles,
   names and keys, one observer goes over what was added and:
     - gives a button with only a sign on it (✕, ⧉) its tooltip as its name, and a field its label
     - makes anything that can be clicked reachable: role=button, one stop for Tab per list, arrows inside the list
   Keys work on a control only when it was reached with the keyboard (:focus-visible). After a click with the mouse, Space,
   Enter and the arrows go on running the service, as they always did. The screens (outputs) are never touched. --- */
const A11Y_KEY = 'sanctuary-a11y', A11Y_SIZES = [100, 110, 125, 150];
// kept on this computer, not in the library: it goes with the person and the monitor, not with the songs
function a11yClean(x){ x = x && typeof x === 'object' ? x : {}; return {text: A11Y_SIZES.includes(+x.text) ? +x.text : 100, contrast: x.contrast === 'high' ? 'high' : 'normal', motion: x.motion === 'less' ? 'less' : 'system'}; }
function a11yRead(){ try { return a11yClean(JSON.parse(localStorage.getItem(A11Y_KEY) || 'null')); } catch { return a11yClean(null); } }
let A11Y = a11yClean(null);
// how much larger the text really is: never so large that the window can't hold the controls (about 1000 × 560 is needed).
// 1.46.1: and smaller than 100% in a window that has less than that, which is what Windows' own scaling (125–200%) leaves
// of a small screen: before, the controls at the right and the bottom were out of reach there
// (the Production window needs more height: its monitors, buttons, cameras and sound are all in sight at once)
const uiz = () => Math.max(.4, Math.min(A11Y.text / 100, innerWidth / 1000, innerHeight / (VIEW === 'prod' ? 660 : 560)));
function a11yApply(){
  const r = document.documentElement; r.classList.toggle('hc', A11Y.contrast === 'high'); r.classList.toggle('lessmo', A11Y.motion === 'less' || matchMedia('(prefers-reduced-motion: reduce)').matches);
  r.style.setProperty('--uiz', String(+uiz().toFixed(3)));
}
function a11ySet(o){ A11Y = a11yClean({...A11Y, ...o}); try { localStorage.setItem(A11Y_KEY, JSON.stringify(A11Y)); } catch {} a11yApply(); }
// the console and the Production window
function a11yStart(){
  A11Y = a11yRead(); document.documentElement.classList.add('ctl'); a11yApply();
  window.addEventListener('resize', a11yApply); matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', a11yApply);
  window.addEventListener('storage', e => { if (e.key === A11Y_KEY) { A11Y = a11yRead(); a11yApply(); } });
  document.addEventListener('keydown', a11yKey, true); document.addEventListener('keydown', a11yEsc);
  let todo = new Set(), t = 0; const run = () => { t = 0; const l = todo; todo = new Set(); for (const n of l) if (n.isConnected) a11yFix(n); };
  new MutationObserver(ms => { for (const m of ms) { if (!m.addedNodes.length || m.target.closest?.(A11Y_SKIP)) continue; let el = false; for (const n of m.addedNodes) if (n.nodeType === 1) el = true; if (el) todo.add(m.target); }
    if (todo.size && !t) t = setTimeout(run, 30); }).observe(document.body, {childList: true, subtree: true});
  a11yFix(document.body);
}

/* ---- names and roles ---- */
const A11Y_SKIP = '#preview,#cueView,#rhPv,.stage,.pdView,.slide .vis,.layer';   // pictures of the screens: nothing to press in them
const A11Y_FOCUS = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable],iframe';
const A11Y_AREA = '#modal,#slides,#svcBox,#libMain,#hBody,#helpSide,.pdPrev,#pdStage,#ldStage,#dsOv,[data-area],body,html,video,canvas,.pdel';   // surfaces with a handler of their own, not buttons
const A11Y_ROWS = '#libMain tr[data-song],#libMain tr[data-aid]';
const a11yWords = s => /[\p{L}\p{N}]/u.test(s || ''), a11yFirst = s => String(s || '').split('\n')[0].trim();
const A11Y_NAMES = {szRange: 'Slide size', soUrl: 'Address for OBS', audSeek: 'Position in the audio', audVol: 'Volume', msgTpl: 'Alert templates', ltTpl: 'Saved lower thirds', itTheme: 'Theme for this item', ltDur: 'Hide the lower third after', msgDur: 'Hide the alert after', tkSpeed: 'Ticker speed', vbSeek: 'Position in the video', dmAdd: 'Add an output', dmTarget: 'Display', thSel: 'Theme to change', edBgType: 'Background', edZoom: 'Zoom', mCat: 'Category', mbDays: 'Keep deleted files for'};
// a label that stands just before a field, as most of the dialogs have them
function a11yLabelOf(el){
  for (let n = el, up = 0; n && up < 3; n = n.parentElement, up++) { let p = n.previousElementSibling; while (p && !a11yWords(p.textContent)) p = p.previousElementSibling;
    if (p) { if (p.matches('label,b,.pdL,.muted,span') && !p.querySelector('input,select,textarea') && p.textContent.trim().length < 90) return p; if (p.matches('label')) { const c = [...p.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent).join(' ').trim(); return c ? {textContent: c} : null; } return null; } }
  return null;
}
function a11yName(el){
  if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) return;
  if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') { if (!a11yWords(el.textContent) && el.title) el.setAttribute('aria-label', a11yFirst(el.title)); return; }
  if (el.labels && [...el.labels].some(l => a11yWords(l.textContent))) return;
  const n = A11Y_NAMES[el.id]; if (n) return el.setAttribute('aria-label', n);
  const l = a11yLabelOf(el), t = l && l.textContent.replace(/\s+/g, ' ').trim() || el.title || el.placeholder; if (t) el.setAttribute('aria-label', a11yFirst(t).slice(0, 120));
}
function a11yFix(root){
  if (root.closest && root.closest(A11Y_SKIP)) return;
  for (const el of root.querySelectorAll('button,input:not([type=hidden]),select,textarea')) a11yName(el);
  const lists = new Set();
  const press = el => { if (el.dataset.ak !== undefined || el.closest(A11Y_SKIP)) { if (el.dataset.ak !== undefined) lists.add(el.parentElement); return; }
    if (!el.onclick && !el.ondblclick && !el.matches(A11Y_ROWS)) return; if (el.matches(A11Y_FOCUS) || el.matches(A11Y_AREA) || el.matches('label')) return;
    el.dataset.ak = ''; if (el.tagName !== 'TR') el.setAttribute('role', 'button'); el.tabIndex = -1; a11yName(el); lists.add(el.parentElement); };
  if (root.nodeType === 1 && root !== document.body) press(root);
  for (const el of root.querySelectorAll('div,span,tr,li,img,svg,i,b,td,code')) press(el);
  for (const p of lists) a11yRove(p);
}
const a11yKids = p => p ? [...p.children].filter(e => e.dataset.ak !== undefined && e.offsetParent !== null) : [];
// one stop for Tab in each list: the chosen one, or the first
function a11yRove(p, to){
  const k = [...(p ? p.children : [])].filter(e => e.dataset.ak !== undefined); if (!k.length) return;
  const at = to || k.find(e => e === document.activeElement) || k.find(e => e.matches('.sel,.live,.on,.cur,.pick')) || k.find(e => !e.matches('.hdr')) || k[0];
  for (const e of k) { e.tabIndex = e === at ? 0 : -1; if (e.matches('.slide,.it')) { if (e.classList.contains('live')) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current'); } }
}

/* ---- keys ---- */
// After a press, most lists are drawn again: the focus goes to the same row in the new list.
function a11yKeep(el){
  const a = [...el.attributes].find(x => /^data-(?!ak$)/.test(x.name) && x.value), box = el.closest('[id]:not([data-ak])'), i = a11yKids(el.parentElement).indexOf(el);
  const back = () => { if (el.isConnected && document.activeElement === el) return; if (document.activeElement && document.activeElement !== document.body) return; const b = box && document.getElementById(box.id); if (!b) return;
    const n = a && b.querySelector(`[${a.name}="${CSS.escape(a.value)}"]`); const t = n || (el.isConnected ? el : null); if (!t && i < 0) return; if (t) { a11yFix(t.parentElement); a11yRove(t.parentElement, t); t.focus({focusVisible: true}); } };
  whenDrawn(() => { back(); setTimeout(back, 120); });
}
function a11yKey(e){
  const el = e.target; if (e.key === 'F1' && e.shiftKey) { e.preventDefault(); e.stopPropagation(); return helpHere(el); }
  const m = $('#modal'); if (e.key === 'Tab' && m && m.classList.contains('open') && !$('#qs')?.classList.contains('open')) a11yTrap(e, m);
  if (!el || !el.matches || !el.matches(':focus-visible')) return;
  const press = e.key === 'Enter' || e.key === ' ';
  if (el.dataset.ak === undefined) { if (press && !e.ctrlKey && !e.altKey && el.matches('button,summary,a[href],input[type=checkbox],input[type=radio],input[type=color]')) e.stopPropagation(); return; }   // its own key: not Take or Next
  const stop = () => { e.preventDefault(); e.stopPropagation(); };
  if (press && !e.ctrlKey && !e.altKey) { stop(); a11yKeep(el); if (e.key === 'Enter' && el.ondblclick) el.dispatchEvent(new MouseEvent('dblclick')); else if (e.key === 'Enter' && el.matches('#libMain tr')) el.dispatchEvent(new MouseEvent('dblclick', {bubbles: true})); else el.click(); return; }
  const d = {ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1}[e.key];
  if (e.altKey && d && el.closest('#svcList')) { stop(); a11yKeep(el); return svcMove(el.dataset.id, d); }
  if (e.ctrlKey || e.altKey || e.metaKey || !(d || e.key === 'Home' || e.key === 'End')) return;
  const k = a11yKids(el.parentElement); let i = k.indexOf(el); if (i < 0) return; stop();
  if (e.key === 'Home') i = 0; else if (e.key === 'End') i = k.length - 1;
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && k.length > 1) { // rows of a grid: the one below or above
    const r = el.getBoundingClientRect(), row = k.filter(x => { const q = x.getBoundingClientRect(); return d > 0 ? q.top >= r.bottom - 2 : q.bottom <= r.top + 2; }); if (!row.length) return;
    const edge = row.reduce((a, x) => { const q = x.getBoundingClientRect(); return d > 0 ? Math.min(a, q.top) : Math.max(a, q.top); }, d > 0 ? Infinity : -Infinity), mid = r.left + r.width / 2, dist = x => { const q = x.getBoundingClientRect(); return Math.abs(q.left + q.width / 2 - mid); };
    i = k.indexOf(row.filter(x => Math.abs(x.getBoundingClientRect().top - edge) < 4).sort((a, b) => dist(a) - dist(b))[0]); }
  else i = Math.max(0, Math.min(k.length - 1, i + d));
  a11yRove(el.parentElement, k[i]); k[i].focus({focusVisible: true}); k[i].scrollIntoView({block: 'nearest'});
}
// a dialog keeps the focus, closes with Esc, and gives the focus back to what opened it if that was done with the keyboard
const a11yStops = m => [...m.querySelectorAll('button,input,select,textarea,a[href],summary,[tabindex="0"],iframe')].filter(e => !e.disabled && e.offsetParent !== null);
function a11yTrap(e, m){ const s = a11yStops(m); if (!s.length) return; const a = document.activeElement; if (a && a.closest && (a.closest('#helpSide') || a.closest('#editor.open,#studio.open') && !m.contains(a))) return;
  if (!m.contains(a) || a === m.firstElementChild && e.shiftKey) { e.preventDefault(); s[e.shiftKey ? s.length - 1 : 0].focus({focusVisible: true}); } else if (e.shiftKey && a === s[0]) { e.preventDefault(); s[s.length - 1].focus({focusVisible: true}); } else if (!e.shiftKey && a === s[s.length - 1]) { e.preventDefault(); s[0].focus({focusVisible: true}); } }
function a11yEsc(e){ if (e.key !== 'Escape' || e.defaultPrevented) return; if ($('#helpSide')?.classList.contains('open')) { e.preventDefault(); e.stopImmediatePropagation(); return helpSideClose(); }
  const m = $('#modal'); if (!m || !m.classList.contains('open') || $('#qs')?.classList.contains('open')) return; const x = m.querySelector('.foot [data-x]'); if (x) { e.preventDefault(); e.stopImmediatePropagation(); x.click(); } }
let a11yBack = null;
function a11yDialog(m, again){
  const c = m.firstElementChild, a = document.activeElement; if (!again) a11yBack = a && a !== document.body && a.matches(':focus-visible') && !m.contains(a) ? a : null;
  c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-labelledby', 'mTitle'); c.tabIndex = -1;
  setTimeout(() => { if (c.isConnected && m.classList.contains('open') && !m.contains(document.activeElement) && !document.activeElement?.closest?.('#helpSide')) c.focus({focusVisible: false}); });
}
function a11yDialogClosed(){ const b = a11yBack; a11yBack = null; if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('#modal')) return; if (b && b.isConnected && b.offsetParent) b.focus({focusVisible: true}); else document.activeElement?.blur?.(); }
// what is wrong with a dialog's fields, said in the dialog itself (role=alert), next to its buttons
function a11yError(m, text){ const f = m.querySelector('.foot'); if (!f) return; let e = f.querySelector('.mErr'); if (!e) { e = document.createElement('span'); e.className = 'mErr'; e.setAttribute('role', 'alert'); f.prepend(e); } e.textContent = text ? '⚠ ' + text.replace(/^⚠\s*/, '') : ''; }
// One place up or down in the schedule (headers too)
function svcMove(id, d){ if (volOn() && !volMay('order')) return toast('Volunteer mode: the order stays as it is'); const l = svc().items, i = l.findIndex(x => x.id === id), j = i + d; if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; save(); renderService(); toast(`“${itemTitle(l[j])}” is now number ${j + 1}`); }

/* ---- the window ---- */
function openAccess(){
  const m = modal('♿ Accessibility', `<p class="muted" style="margin-top:0">For this window and the Production window, on this computer. The screens and the livestream don’t change.</p>
    <fieldset class="acf"><legend>Size of the text and buttons</legend><div class="seg acs">${A11Y_SIZES.map(s => `<button data-acs="${s}">${s}%</button>`).join('')}</div><p class="muted" id="acNote"></p></fieldset>
    <label class="chk acl"><input type="checkbox" id="acHc" ${A11Y.contrast === 'high' ? 'checked' : ''}> High contrast: black, white and yellow</label>
    <label class="chk acl"><input type="checkbox" id="acMo" ${A11Y.motion === 'less' ? 'checked' : ''}> Less movement in this window</label>
    <p class="muted">Windows’ own settings are followed too: contrast themes, and <i>Animation effects</i> off.</p>
    <p>${K('Tab')} goes from part to part, the arrows go through a list, ${K('Enter')} or ${K('Space')} presses. A yellow ring shows where you are. ${K('Shift')}+${K('F1')} explains it.</p>`);
  const draw = () => { m.querySelectorAll('[data-acs]').forEach(b => { const on = +b.dataset.acs === A11Y.text; b.classList.toggle('pick', on); b.setAttribute('aria-pressed', on); }); const z = Math.round(uiz() * 100); $('#acNote', m).textContent = z < A11Y.text - 1 ? `This window has room for ${z}%. Make it larger to get ${A11Y.text}%.` : ''; };
  m.querySelectorAll('[data-acs]').forEach(b => b.onclick = () => { a11ySet({text: +b.dataset.acs}); draw(); });
  $('#acHc', m).onchange = e => a11ySet({contrast: e.target.checked ? 'high' : 'normal'}); $('#acMo', m).onchange = e => a11ySet({motion: e.target.checked ? 'less' : 'system'}); draw();
}

/* ---- help in place: a panel at the side that leaves the dialog under it as it is ---- */
const HELP_FOR = [[/^📋 Plan/, 'plan'], [/^Check and clean up|^Media packs|^Export \d+ file|the library|^Library checked/i, 'medialib'], [/when it goes live$/, 'actions'], [/^Sermon notes/, 'notes'], [/^Rehearsal/, 'rehearse'], [/your own layout$/, 'fblayout'], [/Diagnostics/, 'updates'], [/Volunteer mode/, 'volunteer'], [/Stream privacy|Livestream graphics|Is the livestream ready/, 'obs'], [/^📷 Cameras/, 'cameras'],
  [/Scripture themes|^Choose a theme|^Settings/, 'themes'], [/Sound mixer|Add a sound source/, 'mixer'], [/Sunday check/, 'sunday'], [/^▦ Layouts/, 'layouts'], [/^Stream overlay/, 'obs'], [/OBS/, 'obs'], [/^Phone remote/, 'remote'], [/^Shapes and My|^Crop$|^Slide size|^Timing and trans|^New designed|^Presentation$|chart’s numbers|^The table/, 'pdes'],
  [/^Schedules$|^New schedule/, 'calendar'], [/^Pre-service check/, 'check'], [/^Paste a licensed/, 'bible'], [/matching set/, 'studio'], [/^Lower third/, 'lowerthird'], [/EasyWorship/, 'easyworship'], [/^Displays$|^Display Manager/, 'dm'], [/ackup/, 'backup'], [/^Arrange boxes/, 'arrange'], [/Accessibility/, 'access'], [/Practise|Training/, 'training'], [/step by step/, 'guides']];
const HELP_PANEL = {live: 'live', audio: 'audio', next: 'live', alert: 'alerts', lt: 'lowerthird', ticker: 'alerts', stage: 'alerts', notes: 'notes', timer: 'countdown', strm: 'obs', cam: 'cameras'};
const helpForTitle = t => { const x = HELP_FOR.find(([re]) => re.test(t)); return x ? x[1] : ''; };
function helpTopicOf(el){
  const m = $('#modal'); if (m && m.classList.contains('open')) return helpForTitle($('#mTitle', m)?.textContent || '') || 'start';
  if ($('#pdes')?.classList.contains('open')) return 'pdes'; if (document.querySelector('.ldes.open,#ldes.open')) return 'layouts'; if ($('#studio')?.classList.contains('open')) return 'studio'; if ($('#editor')?.classList.contains('open')) return 'editor';
  const b = el && el.closest && el.closest('[data-panel]'); if (b) return HELP_PANEL[b.dataset.panel] || 'layout';
  if (el && el.closest && el.closest('#lib')) return {songs: 'songs', bible: 'bible', media: 'media', pres: 'pres', themes: 'themes'}[ui.tab] || 'layout'; if (el && el.closest && el.closest('#left')) return 'schedule'; if (el && el.closest && el.closest('#center')) return 'live'; return volOn() ? 'volunteer' : 'layout';
}
const helpHere = el => helpSide(helpTopicOf(el));
let helpFrom = null;
function helpSide(id){
  let s = $('#helpSide'); if (!s) { s = document.createElement('aside'); s.id = 'helpSide'; s.setAttribute('role', 'complementary'); s.setAttribute('aria-label', 'Help'); document.body.appendChild(s); }
  const t = HELP.find(x => x[0] === id) || HELP[0]; if (!s.classList.contains('open')) helpFrom = document.activeElement;
  s.innerHTML = `<div class="hsTop"><b>❓ Help</b><button class="sm" id="hsAll">All topics</button><button class="sm" id="hsX" aria-label="Close help">✕</button></div><article class="help hsBody" tabindex="0">${t[2]}</article>`; s.classList.add('open');
  $('#hsX', s).onclick = helpSideClose; $('#hsAll', s).onclick = () => { if ($('#modal').classList.contains('open') || document.querySelector('#pdes.open,#editor.open,#studio.open')) return helpList(); helpSideClose(); openHelp(id); };
  $('.hsBody', s).onclick = e => { const l = e.target.closest('[data-help]'); if (l) { e.preventDefault(); helpSide(l.dataset.help); } }; $('.hsBody', s).focus({focusVisible: false});
}
// all topics inside the panel, when a dialog or an editor is open behind it
function helpList(){ const b = $('#helpSide .hsBody'); b.innerHTML = `<h3>All topics</h3><ul>${HELP.map(([id, t]) => `<li><a href="#" data-help="${id}">${esc(t)}</a></li>`).join('')}</ul>`; b.scrollTop = 0; }
function helpSideClose(){ const s = $('#helpSide'); if (!s) return; s.classList.remove('open'); s.innerHTML = ''; const f = helpFrom; helpFrom = null; if (f && f.isConnected && f !== document.body) f.focus({focusVisible: false}); }
