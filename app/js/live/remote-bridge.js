"use strict";
/* --- phone remote bridge --- */
function pushRemote(){
  if (!host || !host.pushState || VIEW !== 'control') return;
  const p = livePayload();
  host.pushState({service: svc().name, slide: p.slide && {text: p.slide.text, label: p.slide.label}, next: p.next && {text: p.next.text, label: p.next.label},
    liveItem: live.itemId, liveIndex: live.index, message: live.message,
    flags: {clearText: live.clearText, clearBg: live.clearBg, logo: live.logo, bug: live.bug, black: live.black, outputOff: live.outputOff, notesOn: live.notesOn, tickerOn: !!live.ticker, privacy: !!live.privacy, privacyLock: !!live.privacyLock, streamBlack: !!sgNow().black, streamScreen: sgNow().screen || ''},
    notes: notesDoc() ? {on: live.notesOn, page: live.notesPage + 1, pages: live.notesPages || 0} : null,
    timer: {label: live.timer.label, running: live.timer.running, endAt: live.timer.endAt, remaining: live.timer.remaining},
    templates: db.settings.msgTemplates,
    items: svc().items.map(i => ({id: i.id, type: i.type, title: itemTitle(i), slides: i.type === 'header' ? [] : slidesFor(i).map(s => (s.text || s.label || '').split('\n')[0].slice(0, 60))}))});
}
function remoteCmd(c){
  switch (c.cmd) {
    case 'next': step(1); break;
    case 'prev': step(-1); break;
    case 'take': take(); break;
    case 'clear': clearAll(); break;
    case 'clearText': case 'clearBg': case 'logo': case 'bug': case 'black': toggle(c.cmd); break;
    case 'goto': goLive(String(c.itemId), +c.index || 0); break;
    case 'msg': showMessage(String(c.text || '').slice(0, 200), +c.secs || 0); break;
    case 'hideMsg': showMessage('', 0); break;
    case 'timer': timerToggle(); break;
    case 'output': toggleOutput(); break;
    case 'notes': notesShow(!live.notesOn); break;
    case 'ticker': live.ticker ? tickerHide() : tickerShow(); break;
    case 'notesUp': notesPage(-1); break;
    case 'notesDown': notesPage(1); break;
    case 'item': { const list = svc().items.filter(i => i.type !== 'header'), it = list[(+c.n || 1) - 1]; if (it) goLive(it.id, Math.max(0, (+c.slide || 1) - 1)); else toast(`There is no item ${c.n} in this schedule`); break; }
    case 'nextItem': case 'prevItem': { const id = itemJump(c.cmd === 'nextItem' ? 1 : -1); if (id) goLive(id, 0); break; }
    case 'audioPlay': { const n = String(c.name || '').toLowerCase().trim();
      const a = n ? db.audio.find(x => x.name.toLowerCase() === n) || db.audio.find(x => x.name.toLowerCase().includes(n)) : AP.id ? audioItem(AP.id) : null;
      if (a) playAudio(a.id, {restart: !!n}); else if (n) toast(`No audio called “${c.name}”`); break; }
    case 'audioStop': stopAudio(); break;
    case 'altItem': { const list = svc().items.filter(i => i.type !== 'header'), it = list[(+c.n || 1) - 1]; if (it) altShow(it.id, Math.max(0, (+c.slide || 1) - 1)); break; }
    case 'altNext': altStep(1); break;
    case 'altPrev': altStep(-1); break;
    case 'altMirror': altMirror(); break;
    case 'lt': { if (c.n) { const x = ltList()[(+c.n || 1) - 1]; if (x) ltShow(x.l1, x.l2, c.secs != null ? +c.secs : 15); else toast(`There is no saved lower third ${c.n}`); }
      else ltShow(String(c.l1 || c.text || '').slice(0, 120), String(c.l2 || '').slice(0, 160), +c.secs || 0); break; }
    case 'ltHide': ltHide(); break;
    // the livestream's own graphics and safety, and OBS (1.41)
    case 'slt': { if (c.n) { const x = speakers()[(+c.n || 1) - 1]; if (x) sltShow(x.name, x.title, c.secs != null ? +c.secs : 15, x.style); else toast(`There is no speaker ${c.n}`); } else sltShow(c.l1 || c.text || '', c.l2 || '', +c.secs || 0); break; }
    case 'sltHide': sltHide(); break;
    case 'streamBlack': streamBlack(c.on); break;
    case 'streamScreen': streamScreen(String(c.name || ''), c.on); break;
    case 'streamBrand': streamBrand(c.on); break;
    case 'streamRef': streamRef(c.on); break;
    case 'obsScene': obsScene(String(c.name || '')); break;
    case 'obsPreview': obsPreview(String(c.name || '')); break;
    case 'obsTake': obsTake(); break;
    // live production (cameras): cam is a number in the camera list (1 = first) or a name; preset a number or a name
    case 'camPreview': prodCmd({cmd: 'preview', cam: c.cam}); break;
    case 'camCut': prodCmd({cmd: 'cut', cam: c.cam}); break;
    case 'camAuto': prodCmd({cmd: 'auto', cam: c.cam}); break;
    case 'camBlack': prodCmd({cmd: 'black', on: c.on == null ? undefined : c.on === '1' || c.on === 'true' || c.on === true}); break;
    case 'camFreeze': prodCmd({cmd: 'freeze', on: c.on == null ? undefined : c.on === '1' || c.on === 'true' || c.on === true}); break;
    case 'camPrevious': prodCmd({cmd: 'previous'}); break;
    case 'privacy': privacySet(c.on == null ? undefined : c.on === '1' || c.on === 'true' || c.on === true, 'remote'); break;
    case 'recStart': recSet(true); break;
    case 'recStop': recSet(false); break;
    case 'camScene': prodCmd({cmd: 'scene', scene: c.n ?? c.scene, go: c.go}); break;
    case 'camPreset': prodCmd({cmd: 'preset', cam: c.cam, preset: c.preset}); break;
    case 'audioFade': fadeOutAudio(Math.min(30, +c.secs || 3)); break;
  }
}
// the next or previous item (not a header) after the live or selected one
function itemJump(dir){ const list = svc().items.filter(i => i.type !== 'header'), cur = live.itemId || ui.selItemId, k = list.findIndex(i => i.id === cur);
  const t = list[k < 0 ? (dir > 0 ? 0 : list.length - 1) : k + dir]; return t ? t.id : null; }

