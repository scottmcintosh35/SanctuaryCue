"use strict";
/* --- schedules by date: templates, copying last week, the calendar and past services --- */
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = iso => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d); };
const fmtDay = (iso, long) => dayOf(iso).toLocaleDateString([], long ? {weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'} : {weekday: 'short', month: 'short', day: 'numeric'});
function nextSunday(from = new Date()){ const d = new Date(from); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return isoDay(d); }
// The date to suggest for a new schedule: the Sunday after the last one already planned (or this Sunday).
function nextFreeSunday(){ const up = svcGroups().upcoming; if (!up.length) return nextSunday();
  const d = dayOf(up[up.length - 1].date); d.setDate(d.getDate() + 1); return nextSunday(d); }
function svcGroups(){
  const today = isoDay(new Date()), up = [], past = [], undated = [];
  for (const s of db.services) (!s.date ? undated : s.date >= today ? up : past).push(s);
  up.sort((a, b) => a.date.localeCompare(b.date)); past.sort((a, b) => b.date.localeCompare(a.date));
  return {upcoming: up, past, undated};
}
// A copy of a schedule's items with fresh ids (headers, notes and timings included).
const copyItems = (items, ids) => structuredClone(items || []).map(it => { const id = uid(); if (ids) ids.set(it.id, id); return {...it, id}; });
// …and with what hangs on those items: the timed lower thirds (1.41)
function copyPlan(from){ const ids = new Map(), items = copyItems(from && from.items, ids), cues = structuredClone((from && from.ltCues) || []).map(c => ({...c, id: uid(), ...(c.itemId ? {itemId: ids.get(c.itemId) || ''} : {})})).filter(c => c.on === 'clock' || c.itemId);
  return {items, ...(cues.length ? {ltCues: cues} : {})}; }
function deleteSchedule(id){
  const s = db.services.find(x => x.id === id); if (!s) return;
  if (db.services.length < 2) return toast('Keep at least one schedule');
  if (!confirm(`Delete the schedule “${s.name}”${s.date ? ` (${fmtDay(s.date)})` : ''}? Songs and media stay in the library.`)) return false;
  db.services = db.services.filter(x => x.id !== id);
  if (db.currentServiceId === id) { const g = svcGroups(); db.currentServiceId = (g.upcoming[0] || g.undated[0] || g.past[0]).id; ui.selItemId = null; }
  save(); renderAll(); return true;
}
function openNewSchedule(date, fromId){
  const g = svcGroups(), cur = svc(), last = [...g.past][0];
  const srcs = [['', 'An empty schedule'], ['s:' + cur.id, `A copy of the schedule that's open: “${cur.name}”${cur.date ? ` (${fmtDay(cur.date)})` : ''}`]];
  if (last && last.id !== cur.id) srcs.push(['s:' + last.id, `A copy of the last service: “${last.name}” (${fmtDay(last.date)})`]);
  for (const t of db.svcTemplates) srcs.push(['t:' + t.id, `Template: ${t.name}`]);
  const others = db.services.filter(s => s.id !== cur.id && (!last || s.id !== last.id));
  const def = fromId ? (fromId.startsWith('t:') ? fromId : 's:' + fromId) : db.svcTemplates.length ? 't:' + db.svcTemplates[0].id : (last ? 's:' + last.id : 's:' + cur.id);
  const m = modal('New schedule', `
    <div class="grid2"><div><label>Name</label><input id="nsN" style="width:100%"></div><div><label>Date of the service</label><input id="nsD" type="date" style="width:100%" value="${esc(date || nextFreeSunday())}"></div></div>
    <label style="margin-top:12px">Start with</label>
    <div id="nsSrc">${srcs.map(([v, n]) => `<label class="chk" style="display:flex;margin:5px 0"><input type="radio" name="nsSrc" value="${v}" ${v === def ? 'checked' : ''}> ${esc(n)}</label>`).join('')}
    ${others.length ? `<label class="chk" style="display:flex;margin:5px 0;align-items:center;gap:6px"><input type="radio" name="nsSrc" value="other" ${def.startsWith('s:') && others.some(s => 's:' + s.id === def) ? 'checked' : ''}> A copy of <select id="nsOther">${others.map(s => `<option value="${s.id}" ${'s:' + s.id === def ? 'selected' : ''}>${s.date ? esc(fmtDay(s.date)) + ' · ' : ''}${esc(s.name)}</option>`).join('')}</select></label>` : ''}</div>
    <p class="muted" style="font-size:12px;margin:8px 0 0">A copy keeps the headers, songs (with their arrangements and keys), Scripture, media, notes and timings, so you only change what's different this week. Save a schedule as a template in 📅 (Calendar).</p>`,
    m => { const src = (m.querySelector('[name=nsSrc]:checked') || {}).value || ''; const id = src === 'other' ? 's:' + $('#nsOther', m).value : src;
      const from = id.startsWith('s:') ? db.services.find(s => s.id === id.slice(2)) : id.startsWith('t:') ? db.svcTemplates.find(t => t.id === id.slice(2)) : null;
      const name = $('#nsN', m).value.trim() || (from ? from.name : 'Service'); const d = $('#nsD', m).value;
      const s = {id: uid(), name, ...copyPlan(from), ...(d ? {date: d} : {}), ...(from && from.start ? {start: from.start} : {})};
      db.services.push(s); db.currentServiceId = s.id; ui.selItemId = null; save(); renderAll(); preflightBadge();
      toast(`New schedule “${name}”${from ? ` with ${s.items.length} item${s.items.length === 1 ? '' : 's'}` : ''}`); }, 'Create');
  const nameFor = () => { const v = (m.querySelector('[name=nsSrc]:checked') || {}).value || ''; const id = v === 'other' ? 's:' + $('#nsOther', m).value : v;
    const from = id.startsWith('s:') ? db.services.find(s => s.id === id.slice(2)) : id.startsWith('t:') ? db.svcTemplates.find(t => t.id === id.slice(2)) : null;
    return from ? from.name : 'Service'; };
  const nIn = $('#nsN', m); let typed = false; nIn.value = nameFor(); nIn.oninput = () => typed = true;
  m.querySelectorAll('[name=nsSrc]').forEach(r => r.onchange = () => { if (!typed) nIn.value = nameFor(); });
  $('#nsOther', m)?.addEventListener('change', () => { m.querySelector('[name=nsSrc][value=other]').checked = true; if (!typed) nIn.value = nameFor(); });
}
function openCalendar(){
  let month = (() => { const d = svc().date ? dayOf(svc().date) : new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
  const m = modal('Schedules', '<div id="calBody"></div>');
  const draw = () => {
    const cur = svc(), today = isoDay(new Date()), g = svcGroups(), by = {};
    for (const s of db.services) if (s.date) (by[s.date] ||= []).push(s);
    const start = new Date(month); start.setDate(1 - start.getDay());
    const cells = []; for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d); }
    const rows = cells.slice(35).every(d => d.getMonth() !== month.getMonth()) ? cells.slice(0, 35) : cells;
    const li = s => `<li class="${s.id === cur.id ? 'cur' : ''}"><span class="dt">${s.date ? esc(fmtDay(s.date)) : '—'}</span><span class="nm" title="${esc(s.name)}">${esc(s.name)} <span class="muted" style="font-size:12px">· ${s.items.filter(i => i.type !== 'header').length} items</span></span>
      <button class="sm" data-open="${s.id}" ${s.id === cur.id ? 'disabled' : ''}>${s.id === cur.id ? 'Open now' : 'Open'}</button><button class="sm" data-copy="${s.id}" title="New schedule that starts as a copy of this one">Copy…</button><button class="sm" data-del="${s.id}" title="Delete this schedule">✕</button></li>`;
    $('#calBody', m).innerHTML = `
      <div class="row" style="align-items:center"><button class="sm" id="calPrev">◀</button><b style="min-width:150px;text-align:center">${month.toLocaleDateString([], {month: 'long', year: 'numeric'})}</b><button class="sm" id="calNext">▶</button><button class="sm" id="calToday">Today</button>
        <span class="grow"></span><span class="muted" style="font-size:12px">Click a day to open its schedule or plan a new one</span></div>
      <div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="dh">${d}</div>`).join('')}
        ${rows.map(d => { const k = isoDay(d); return `<div class="d ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${k === today ? 'today' : ''}" data-day="${k}"><span class="n">${d.getDate()}</span>${(by[k] || []).map(s => `<span class="s ${s.id === cur.id ? 'cur' : k < today ? 'past' : ''}" data-sv="${s.id}" title="${esc(s.name)}">${esc(s.name)}</span>`).join('')}</div>`; }).join('')}</div>
      <ul class="svl">${g.upcoming.length ? `<h4>Upcoming</h4>${g.upcoming.map(li).join('')}` : ''}${g.undated.length ? `<h4>No date</h4>${g.undated.map(li).join('')}` : ''}${g.past.length ? `<h4>Past services (${g.past.length})</h4>${g.past.map(li).join('')}` : ''}</ul>
      <h4 style="margin:16px 0 4px">Templates</h4>
      <p class="muted" style="font-size:12px;margin:0 0 4px">A template is a schedule to start from each week, for example your usual order of service with its headers, countdown and welcome slide.</p>
      <ul class="svl">${db.svcTemplates.map(t => `<li><span class="nm">${esc(t.name)} <span class="muted" style="font-size:12px">· ${t.items.filter(i => i.type !== 'header').length} items</span></span><button class="sm" data-tuse="${t.id}">New schedule from it…</button><button class="sm" data-tren="${t.id}">Rename</button><button class="sm" data-tdel="${t.id}">✕</button></li>`).join('') || '<li class="muted">No templates yet.</li>'}</ul>
      <div class="row" style="margin-top:6px"><button class="sm" id="calSaveT">⭐ Save “${esc(cur.name)}” as a template</button><button class="sm" id="calNew">＋ New schedule…</button></div>`;
    const go = id => { db.currentServiceId = id; ui.selItemId = null; save(); renderAll(); preflightBadge(); m.classList.remove('open'); };
    $('#calPrev', m).onclick = () => { month.setMonth(month.getMonth() - 1); draw(); };
    $('#calNext', m).onclick = () => { month.setMonth(month.getMonth() + 1); draw(); };
    $('#calToday', m).onclick = () => { const d = new Date(); month = new Date(d.getFullYear(), d.getMonth(), 1); draw(); };
    m.querySelectorAll('[data-day]').forEach(c => c.onclick = e => { const sv = e.target.closest('[data-sv]'); if (sv) return go(sv.dataset.sv);
      const l = by[c.dataset.day]; if (l && l.length) return go(l[0].id); openNewSchedule(c.dataset.day); });
    m.querySelectorAll('[data-open]').forEach(b => b.onclick = () => go(b.dataset.open));
    m.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => openNewSchedule(undefined, b.dataset.copy));
    m.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (deleteSchedule(b.dataset.del)) draw(); });
    m.querySelectorAll('[data-tuse]').forEach(b => b.onclick = () => openNewSchedule(undefined, 't:' + b.dataset.tuse));
    m.querySelectorAll('[data-tren]').forEach(b => b.onclick = async () => { const t = db.svcTemplates.find(x => x.id === b.dataset.tren); const n = await ask('Template name', t.name); if (n) { t.name = n; save(); } openCalendar(); });
    m.querySelectorAll('[data-tdel]').forEach(b => b.onclick = () => { const t = db.svcTemplates.find(x => x.id === b.dataset.tdel); if (!confirm(`Delete the template “${t.name}”? Schedules made from it stay.`)) return; db.svcTemplates = db.svcTemplates.filter(x => x !== t); save(); draw(); });
    $('#calSaveT', m).onclick = async () => { const s = svc(); const n = await ask('Template name', s.name.replace(/\s*[-–,]?\s*\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}.*$/i, '') || s.name); if (!n) return openCalendar();
      const old = db.svcTemplates.find(t => t.name.toLowerCase() === n.toLowerCase());
      if (old && !confirm(`Replace the template “${old.name}” with this schedule?`)) return openCalendar();
      if (old) { delete old.ltCues; Object.assign(old, copyPlan(s)); } else db.svcTemplates.push({id: uid(), name: n, ...copyPlan(s)});
      save(); toast(`Saved the template “${n}”`); openCalendar(); };
    $('#calNew', m).onclick = () => openNewSchedule();
  };
  draw();
}

