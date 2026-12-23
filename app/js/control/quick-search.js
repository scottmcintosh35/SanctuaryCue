"use strict";
/* --- quick search (Ctrl+K): one box for everything --- */
const QS = {sel: 0, res: []};
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'`]/g, '');
function qsScore(text, q, words){ const t = fold(text); if (!t) return 0;
  if (t === q) return 100; if (t.startsWith(q)) return 80; if (t.split(/[^a-z0-9]+/).some(w => w.startsWith(q))) return 60; if (t.includes(q)) return 45;
  return words.length > 1 && words.every(w => t.includes(w)) ? 35 : 0; }
const qsMark = (text, q) => { const s = String(text || ''), i = fold(s).indexOf(q); return i < 0 || !q ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length)); };
function quickSearch(raw){
  const q = fold(raw.trim()).replace(/^#/, ''), words = q.split(/\s+/).filter(Boolean), out = [];
  if (!q) { // nothing typed: the schedule that's open, then recent schedules
    for (const it of svc().items.filter(i => i.type !== 'header').slice(0, 12)) out.push({g: 'In this schedule', ic: '▸', t: itemTitle(it), go: () => { ui.preview = null; ui.selItemId = it.id; renderService(); renderSlides(); renderCue(); }});
    for (const s of [...svcGroups().upcoming, ...svcGroups().undated].slice(0, 5)) if (s.id !== svc().id) out.push({g: 'Schedules', ic: '📅', t: s.name, d: s.date ? fmtDay(s.date) : '', go: () => { db.currentServiceId = s.id; ui.selItemId = null; save(); renderAll(); }});
    return out;
  }
  const add = (score, r) => { if (score > 0) out.push({...r, score}); };
  const ref = resolveRef(raw.trim());
  if (ref) add(95, {g: 'Scripture', ic: '📖', t: ref, d: 'open in Scriptures', go: () => { ui.tab = 'bible'; ui.bible.ref = raw.trim(); renderLeft(); const i = $('#bRef'); if (i) { i.value = raw.trim(); i.dispatchEvent(new Event('input')); } }});
  const inSvc = new Set(svc().items.map(i => i.songId).filter(Boolean)), num = /^\d+[a-z]?$/.test(q);
  for (const s of db.songs) {
    let sc = num && fold(s.number) === q ? 99 : Math.max(qsScore(s.title, q, words), qsScore(s.number, q, words) && num ? 70 : 0, qsScore(s.author, q, words) * .6);
    let hit = '';
    if (!sc && q.length >= 3) { const line = stripChords(s.text || '').split('\n').find(l => fold(l).includes(q) || (words.length > 1 && words.every(w => fold(l).includes(w)))); if (line) { sc = 30; hit = line.trim(); } }
    const u = songUse(s.id);
    add(sc, {g: 'Songs', ic: '♪', t: s.title, html: (s.number ? `<span class="d" style="margin:0 6px 0 0">#${esc(s.number)}</span>` : '') + qsMark(s.title, q) + (hit ? `<span class="d">“${qsMark(hit, q)}”</span>` : s.author ? `<span class="d">${esc(s.author)}</span>` : '') + (inSvc.has(s.id) ? '<span class="d">· in this schedule</span>' : u.last ? `<span class="d">· last used ${esc(agoText(u.last))}</span>` : ''),
      go: () => { ui.tab = 'songs'; ui.songQ = ''; renderLeft(); previewSong(s.id); }, add: () => addToService({type: 'song', songId: s.id})});
  }
  for (const p of db.presentations) add(qsScore(p.title, q, words), {g: 'Presentations', ic: '▤', t: p.title, go: () => { ui.tab = 'pres'; ui.presQ = ''; renderLeft(); ui.preview = {id: 'preview-pres-' + p.id, type: 'presentation', presId: p.id}; ui.selItemId = ui.preview.id; renderSlides(); renderCue(); }, add: () => addToService({type: 'presentation', presId: p.id})});
  for (const m of db.media) add(Math.max(qsScore(m.name, q, words), ...(m.tags || []).map(t => qsScore(t, q, words) * .8)), {g: 'Media', ic: m.type === 'video' ? '🎞' : '🖼', t: m.name, d: (m.tags || []).join(', '), go: () => { ui.tab = 'media'; ui.mediaF = 'all'; ui.mediaQ = m.name; renderLeft(); }, add: () => addToService({type: 'media', mediaId: m.id})});
  for (const a of db.audio) add(qsScore(a.name, q, words), {g: 'Audio', ic: '🔊', t: a.name, go: () => { ui.tab = 'media'; ui.mediaF = 'audio'; ui.mediaQ = a.name; renderLeft(); }, add: () => addToService({type: 'audio', audioId: a.id})});
  for (const y of db.youtube) add(qsScore(y.title, q, words), {g: 'YouTube', ic: '▶', t: y.title, go: () => { ui.tab = 'media'; ui.mediaF = 'youtube'; renderLeft(); previewYt(y.id); }, add: () => addToService({type: 'youtube', ytId: y.id})});
  for (const s of db.services) add(Math.max(qsScore(s.name, q, words), s.date && (fold(fmtDay(s.date, true)).includes(q) || s.date.includes(q)) ? 50 : 0) - (s.id === svc().id ? 5 : 0), {g: 'Schedules', ic: '📅', t: s.name, d: s.date ? fmtDay(s.date) : '', go: () => { db.currentServiceId = s.id; ui.selItemId = null; save(); renderAll(); preflightBadge(); }});
  for (const it of svc().items) if (it.type !== 'header' && it.type !== 'song') add(qsScore(itemTitle(it), q, words), {g: 'In this schedule', ic: '▸', t: itemTitle(it), go: () => { ui.preview = null; ui.selItemId = it.id; renderService(); renderSlides(); renderCue(); }});
  for (const [id, t, body] of HELP) add(Math.max(qsScore(t, q, words), q.length >= 4 && fold(body.replace(/<[^>]+>/g, ' ')).includes(q) ? 20 : 0) * .7, {g: 'Help', ic: '?', t, go: () => openHelp(id)});
  const order = ['Scripture', 'Songs', 'In this schedule', 'Presentations', 'Media', 'Audio', 'YouTube', 'Schedules', 'Help'];
  out.sort((a, b) => b.score - a.score);
  const top = out.slice(0, 40), best = {}; for (const r of top) best[r.g] = Math.max(best[r.g] || 0, r.score);
  return top.sort((a, b) => (best[b.g] - best[a.g]) || order.indexOf(a.g) - order.indexOf(b.g) || b.score - a.score);
}
function openQuickSearch(){
  if (volNo('setup')) return;
  let el = $('#qs');
  if (!el) { el = document.createElement('div'); el.id = 'qs';
    el.innerHTML = `<div class="box card"><input id="qsIn" placeholder="Find a song, hymn number, Bible verse, picture, video, schedule or help topic…" autocomplete="off" spellcheck="false"><div class="res" id="qsRes"></div>
      <div class="foot">↑ ↓ choose · <b>Enter</b> open · <b>Ctrl+Enter</b> or <b>＋</b> add to the schedule · <b>Esc</b> close</div></div>`;
    document.body.appendChild(el);
    el.onclick = e => { if (e.target === el) closeQuickSearch(); };
    const inp = $('#qsIn');
    inp.oninput = () => { QS.sel = 0; drawQS(); };
    inp.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); closeQuickSearch(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); QS.sel = Math.min(QS.res.length - 1, QS.sel + 1); drawQS(true); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); QS.sel = Math.max(0, QS.sel - 1); drawQS(true); }
      else if (e.key === 'Enter') { e.preventDefault(); qsPick(QS.sel, e.ctrlKey || e.metaKey); }
    };
  }
  el.classList.add('open'); const inp = $('#qsIn'); inp.value = ''; QS.sel = 0; drawQS(); setTimeout(() => inp.focus(), 0);
}
function closeQuickSearch(){ $('#qs')?.classList.remove('open'); }
function qsPick(i, adding){
  const r = QS.res[i]; if (!r) return;
  if (adding && !r.add) return toast('That can’t be added to the schedule');
  closeQuickSearch(); (adding ? r.add : r.go)();
}
function drawQS(keep){
  const q = fold($('#qsIn').value.trim()).replace(/^#/, ''), box = $('#qsRes');
  if (!keep) QS.res = quickSearch($('#qsIn').value);
  let g = '', i = 0;
  box.innerHTML = QS.res.length ? QS.res.map(r => (r.g !== g ? `<div class="grp">${esc(g = r.g)}</div>` : '') + `<div class="r ${i === QS.sel ? 'on' : ''}" data-i="${i++}"><span class="ic">${esc(r.ic)}</span><span class="t">${r.html || qsMark(r.t, q) + (r.d ? `<span class="d">${esc(r.d)}</span>` : '')}</span>${r.add ? `<button class="sm" data-add title="Add to the schedule (Ctrl+Enter)">＋</button>` : ''}</div>`).join('')
    : `<div class="muted" style="padding:14px">Nothing found for “${esc($('#qsIn').value)}”.</div>`;
  box.querySelectorAll('.r').forEach(d => d.onclick = e => qsPick(+d.dataset.i, !!e.target.closest('[data-add]')));
  box.querySelector('.r.on')?.scrollIntoView({block: 'nearest'});
}

