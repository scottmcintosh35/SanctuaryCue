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
  const today = isoDay(new Date()), up = [], past = [], undated = [], archived = [];
  for (const s of db.services) (s.archived ? archived : !s.date ? undated : s.date >= today ? up : past).push(s);
  up.sort((a, b) => a.date.localeCompare(b.date)); for (const l of [past, archived]) l.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return {upcoming: up, past, undated, archived};
}
// A copy of a schedule's items with fresh ids (headers, notes and timings included).
const copyItems = (items, ids) => structuredClone(items || []).map(it => { const id = uid(); if (ids) ids.set(it.id, id); return {...it, id}; });
// …and with what hangs on those items: the timed lower thirds (1.41), and the start time and the plan (1.43)
function copyPlan(from){ const ids = new Map(), items = copyItems(from && from.items, ids), cues = structuredClone((from && from.ltCues) || []).map(c => ({...c, id: uid(), ...(c.itemId ? {itemId: ids.get(c.itemId) || ''} : {})})).filter(c => c.on === 'clock' || c.itemId);
  const plan = planCopy(from && from.plan), start = planTime(from && from.start);
  return {items, ...(cues.length ? {ltCues: cues} : {}), ...(plan ? {plan} : {}), ...(start ? {start} : {})}; }
function deleteSchedule(id){
  const s = db.services.find(x => x.id === id); if (!s) return;
  if (db.services.length < 2) return toast('Keep at least one schedule');
  if (!confirm(`Delete the schedule “${s.name}”${s.date ? ` (${fmtDay(s.date)})` : ''}? Songs and media stay in the library.`)) return false;
  const rec = s.recurId && db.recur.find(r => r.id === s.recurId); if (rec && !rec.skip.includes(s.recurDate)) rec.skip.push(s.recurDate);   // a deleted regular service is not made again
  db.services = db.services.filter(x => x.id !== id);
  if (db.currentServiceId === id) { const g = svcGroups(); db.currentServiceId = (g.upcoming[0] || g.undated[0] || g.past[0] || g.archived[0]).id; ui.selItemId = null; }
  save(); renderAll(); return true;
}
function openNewSchedule(date, fromId){
  if (volNo('setup')) return;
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
    <p class="muted" style="font-size:12px;margin:8px 0 0">A copy keeps the headers, songs (with their arrangements and keys), Scripture, media, notes, timings, the team and the to-do list, so you only change what's different this week. Save a schedule as a template in 📅 (Calendar).</p>`,
    m => { const src = (m.querySelector('[name=nsSrc]:checked') || {}).value || ''; const id = src === 'other' ? 's:' + $('#nsOther', m).value : src;
      const from = id.startsWith('s:') ? db.services.find(s => s.id === id.slice(2)) : id.startsWith('t:') ? db.svcTemplates.find(t => t.id === id.slice(2)) : null;
      const name = $('#nsN', m).value.trim() || (from ? from.name : 'Service'); const d = $('#nsD', m).value;
      const s = {id: uid(), name, ...copyPlan(from), ...(d ? {date: d} : {})};
      db.services.push(s); db.currentServiceId = s.id; ui.selItemId = null; save(); renderAll(); preflightBadge();
      toast(`New schedule “${name}”${from ? ` with ${s.items.length} item${s.items.length === 1 ? '' : 's'}` : ''}`); }, 'Create');
  const nameFor = () => { const v = (m.querySelector('[name=nsSrc]:checked') || {}).value || ''; const id = v === 'other' ? 's:' + $('#nsOther', m).value : v;
    const from = id.startsWith('s:') ? db.services.find(s => s.id === id.slice(2)) : id.startsWith('t:') ? db.svcTemplates.find(t => t.id === id.slice(2)) : null;
    return from ? from.name : 'Service'; };
  const nIn = $('#nsN', m); let typed = false; nIn.value = nameFor(); nIn.oninput = () => typed = true;
  m.querySelectorAll('[name=nsSrc]').forEach(r => r.onchange = () => { if (!typed) nIn.value = nameFor(); });
  $('#nsOther', m)?.addEventListener('change', () => { m.querySelector('[name=nsSrc][value=other]').checked = true; if (!typed) nIn.value = nameFor(); });
}
// The calendar (1.43: month and week, regular services, templates, people, archive). Where it was is kept while the app runs.
const CAL = {tab: 'month', day: null};
const CAL_TABS = [['month', 'Month'], ['week', 'Week'], ['regular', 'Regular services'], ['tpl', 'Templates'], ['people', 'People'], ['arch', 'Archive']];
function openCalendar(tab){
  if (volNo('setup')) return;
  if (CAL_TABS.some(t => t[0] === tab)) CAL.tab = tab;
  CAL.day = (d => new Date(d.getFullYear(), d.getMonth(), d.getDate()))(CAL.day || (svc().date && !svc().archived ? dayOf(svc().date) : new Date()));
  const m = modal('Schedules', `<div class="tabs" role="tablist" aria-label="Schedules">${CAL_TABS.map(([k, n]) => `<button class="sm" role="tab" data-calt="${k}">${n}</button>`).join('')}</div><div id="calBody" role="tabpanel"></div>`);
  m.querySelector('.card').classList.add('wide');
  m.querySelectorAll('[data-calt]').forEach(b => b.onclick = () => { CAL.tab = b.dataset.calt; draw(); });
  const B = $('#calBody', m), again = () => openCalendar();
  const go = id => { db.currentServiceId = id; ui.selItemId = null; save(); renderAll(); preflightBadge(); m.classList.remove('open'); };
  const li = s => { const cur = s.id === svc().id, g = planProgress(s.plan); return `<li class="${cur ? 'cur' : ''}">${planDot(s)}<span class="dt">${s.date ? esc(fmtDay(s.date)) : '—'}</span><span class="nm" title="${esc(s.name)}${g ? '\n' + esc(planProgressText(g)) : ''}">${esc(s.name)} <span class="muted" style="font-size:12px">· ${s.items.filter(i => i.type !== 'header').length} items${g ? ' · ' + esc(planProgressText(g)) : ''}</span></span>
      <button class="sm" data-open="${s.id}" ${cur ? 'disabled' : ''}>${cur ? 'Open now' : 'Open'}</button><button class="sm" data-plan="${s.id}">Plan…</button><button class="sm" data-copy="${s.id}" title="New schedule that starts as a copy of this one">Copy…</button><button class="sm" data-arch="${s.id}" title="${s.archived ? 'Put it back with the other schedules' : 'Keep it, but out of the lists'}">${s.archived ? 'Bring back' : 'Archive'}</button><button class="sm" data-del="${s.id}" title="Delete this schedule" aria-label="Delete ${esc(s.name)}">✕</button></li>`; };
  // one day's services, and the regular ones that have no schedule yet
  const dayMap = (from, to) => { const by = {}; for (const s of db.services) if (s.date && !s.archived && s.date >= from && s.date <= to) (by[s.date] ||= {sv: [], open: []}).sv.push(s);
    const today = isoDay(new Date()); for (const o of recurOpen(db.recur, db.services, from > today ? from : today, to)) (by[o.date] ||= {sv: [], open: []}).open.push(o);
    for (const d of Object.values(by)) d.sv.sort((a, b) => (a.start || '').localeCompare(b.start || '')); return by; };
  const ghost = o => `<button class="s ghost" data-mk="${esc(o.r.id)}" data-on="${o.date}" title="${esc(o.r.name)}: ${esc(recurText(o.r))}. Click to make its schedule">＋ ${o.r.start ? esc(clock12(o.r.start)) + ' ' : ''}${esc(o.r.name)}</button>`;
  const wire = () => {
    B.querySelectorAll('[data-open]').forEach(b => b.onclick = () => go(b.dataset.open));
    B.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => openPlan('order', b.dataset.plan));
    B.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => openNewSchedule(undefined, b.dataset.copy));
    B.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (deleteSchedule(b.dataset.del)) draw(); });
    B.querySelectorAll('[data-arch]').forEach(b => b.onclick = () => { const s = db.services.find(x => x.id === b.dataset.arch); if (archiveSchedule(s, !s.archived)) draw(); });
    B.querySelectorAll('[data-mk]').forEach(b => b.onclick = e => { e.stopPropagation(); const r = db.recur.find(x => x.id === b.dataset.mk); if (!r) return; const s = recurMake(r, b.dataset.on); toast(`Made “${s.name}” for ${fmtDay(s.date)}`); go(s.id); });
    B.querySelectorAll('[data-day]').forEach(c => c.onclick = e => { if (e.target.closest('[data-mk]')) return; const sv = e.target.closest('[data-sv]'); if (sv) return go(sv.dataset.sv);
      const l = db.services.filter(s => s.date === c.dataset.day && !s.archived); if (l.length && !e.target.closest('[data-newon]')) return go(l[0].id); openNewSchedule(c.dataset.day); });
  };
  const nav = (title, step) => `<div class="row" style="align-items:center"><button class="sm" id="calPrev" aria-label="Previous ${step}">◀</button><b style="min-width:190px;text-align:center">${esc(title)}</b><button class="sm" id="calNext" aria-label="Next ${step}">▶</button><button class="sm" id="calToday">Today</button><span class="grow"></span><button class="sm" id="calPrint" title="Everything planned in this ${step}, with who does what, on paper or as a PDF">🖨 Print this ${step}…</button><button class="sm acc" id="calNew">＋ New schedule…</button></div>`;
  const wireNav = (move, from, to) => { $('#calPrev', m).onclick = () => { move(-1); draw(); }; $('#calNext', m).onclick = () => { move(1); draw(); }; $('#calToday', m).onclick = () => { CAL.day = null; again(); }; $('#calNew', m).onclick = () => openNewSchedule(); $('#calPrint', m).onclick = () => openPlanOverview(from, to, again); };
  const drawers = {
    month(){
      const month = new Date(CAL.day.getFullYear(), CAL.day.getMonth(), 1), cur = svc(), today = isoDay(new Date()), g = svcGroups();
      const start = new Date(month); start.setDate(1 - start.getDay()); const cells = []; for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); cells.push(d); }
      const rows = cells.slice(35).every(d => d.getMonth() !== month.getMonth()) ? cells.slice(0, 35) : cells, by = dayMap(isoDay(rows[0]), isoDay(rows[rows.length - 1]));
      B.innerHTML = nav(month.toLocaleDateString([], {month: 'long', year: 'numeric'}), 'month') + `<div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="dh">${d}</div>`).join('')}
        ${rows.map(d => { const k = isoDay(d), x = by[k] || {sv: [], open: []}; return `<div class="d ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${k === today ? 'today' : ''}" data-day="${k}"><span class="n">${d.getDate()}</span>${x.sv.map(s => `<button class="s ${s.id === cur.id ? 'cur' : k < today ? 'past' : ''}" data-sv="${s.id}" title="${esc(s.name)}${s.plan ? '\n' + esc(planProgressText(planProgress(s.plan))) : ''}">${planDot(s)}${esc(s.name)}</button>`).join('')}${x.open.map(ghost).join('')}</div>`; }).join('')}</div>
      <p class="muted" style="font-size:12px;margin:6px 0 0">Click a day to open its schedule or plan a new one. <i class="pdot plan"></i> planning <i class="pdot review"></i> to be checked <i class="pdot ready"></i> ready <i class="pdot no"></i> somebody can’t come. Dashed: a regular service without a schedule yet.</p>
      <ul class="svl">${g.upcoming.length ? `<h4>Upcoming</h4>${g.upcoming.map(li).join('')}` : ''}${g.undated.length ? `<h4>No date</h4>${g.undated.map(li).join('')}` : ''}${g.past.length ? `<h4>Past services (${g.past.length})</h4>${g.past.slice(0, 60).map(li).join('')}${g.past.length > 60 ? `<li class="muted">…and ${g.past.length - 60} older. The Archive tab puts old ones away together.</li>` : ''}` : ''}</ul>`;
      wireNav(n => { CAL.day = new Date(month.getFullYear(), month.getMonth() + n, 1); }, isoDay(month), isoDay(new Date(month.getFullYear(), month.getMonth() + 1, 0)));
    },
    week(){
      const s0 = new Date(CAL.day); s0.setDate(s0.getDate() - s0.getDay()); const days = Array.from({length: 7}, (_, i) => new Date(s0.getFullYear(), s0.getMonth(), s0.getDate() + i)), from = isoDay(days[0]), to = isoDay(days[6]), by = dayMap(from, to), today = isoDay(new Date()), cur = svc();
      B.innerHTML = nav(`${days[0].toLocaleDateString([], {month: 'short', day: 'numeric'})} – ${days[6].toLocaleDateString([], {month: 'short', day: 'numeric', year: 'numeric'})}`, 'week') + `<div class="calw">${days.map(d => { const k = isoDay(d), x = by[k] || {sv: [], open: []};
        return `<div class="wd ${k === today ? 'today' : ''}" data-day="${k}"><div class="wh">${d.toLocaleDateString([], {weekday: 'short'})} <b>${d.getDate()}</b></div>${x.sv.map(s => { const pi = planInfo(s), g = planProgress(s.plan), T = s.plan ? s.plan.team.filter(t => t.name) : []; return `<div class="wc ${s.id === cur.id ? 'cur' : ''}" data-sv="${s.id}"><b>${planDot(s)}${esc(s.name)}</b><span>${s.start ? esc(clock12(s.start)) + (pi.total ? '–' + esc(planClock(s, pi.total)) : '') : pi.total ? fmtLen(pi.total) : 'no start time'} · ${s.items.filter(i => i.type !== 'header').length} items</span>${g ? `<span>${esc(planProgressText(g))}</span>` : ''}${T.length ? `<span class="tm">${T.slice(0, 12).map(t => `${esc(t.role)}: <b class="ok-${t.ok || 'none'}">${esc(t.name)}</b>`).join('<br>')}${T.length > 12 ? '<br>…' : ''}</span>` : ''}</div>`; }).join('')}${x.open.map(ghost).join('')}<button class="sm wn" data-newon aria-label="New schedule on ${esc(fmtDay(k))}">＋</button></div>`; }).join('')}</div>`;
      wireNav(n => { CAL.day = new Date(CAL.day.getFullYear(), CAL.day.getMonth(), CAL.day.getDate() + 7 * n); }, from, to);
    },
    regular(){
      const today = isoDay(new Date());
      B.innerHTML = `<p class="muted" style="margin-top:0">Services that come back: every Sunday, every second Wednesday, the first Sunday of the month. Their schedules are made from a template, when you click them in the calendar or by themselves some weeks ahead.</p>
        <ul class="svl">${db.recur.map(r => { const n = recurOpen([r], db.services, today, planIso(planDayNum(today) + 56)).length, t = db.svcTemplates.find(x => x.id === r.tplId); return `<li><span class="nm"><b>${esc(r.name)}</b> <span class="muted">· ${esc(recurText(r))}${r.start ? ' at ' + esc(clock12(r.start)) : ''} · ${t ? 'from “' + esc(t.name) + '”' : 'empty'} · ${r.ahead ? `made ${r.ahead} week${r.ahead === 1 ? '' : 's'} ahead` : 'made by hand'}${r.until ? ' · until ' + esc(fmtDay(r.until)) : ''}</span></span>
          <button class="sm" data-rall="${esc(r.id)}" ${n ? '' : 'disabled'} title="Make the schedules of the next 8 weeks now">${n ? `Make the next ${n}` : 'Made for 8 weeks'}</button><button class="sm" data-redit="${esc(r.id)}">Change…</button><button class="sm" data-rdel="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">✕</button></li>`; }).join('') || '<li class="muted">None yet.</li>'}</ul><div class="row" style="margin-top:8px"><button class="sm acc" id="rcNew">＋ New regular service…</button></div>`;
      $('#rcNew', m).onclick = () => db.recur.length >= PLAN_MAX.recur ? toast(`At most ${PLAN_MAX.recur} regular services`) : openRecur('', again);
      B.querySelectorAll('[data-redit]').forEach(b => b.onclick = () => openRecur(b.dataset.redit, again));
      B.querySelectorAll('[data-rall]').forEach(b => b.onclick = () => { const r = db.recur.find(x => x.id === b.dataset.rall), l = recurOpen([r], db.services, today, planIso(planDayNum(today) + 56)); l.forEach(o => recurMake(r, o.date)); save(); renderHeader(); toast(`Made ${l.length} schedule${l.length === 1 ? '' : 's'}`); draw(); });
      B.querySelectorAll('[data-rdel]').forEach(b => b.onclick = () => { const r = db.recur.find(x => x.id === b.dataset.rdel); if (!confirm(`Delete the regular service “${r.name}”? The schedules already made stay.`)) return; db.recur = db.recur.filter(x => x !== r); save(); draw(); });
    },
    tpl(){
      const cur = svc();
      B.innerHTML = `<p class="muted" style="margin-top:0">A template is a schedule to start from: your usual order of service with its headers, countdown and welcome slide, the lengths and start time, the roles, the notes and the to-do list. Nobody is confirmed and nothing is done in a new one.</p>
      <ul class="svl">${db.svcTemplates.map(t => { const g = planProgress(t.plan); return `<li><span class="nm">${esc(t.name)} <span class="muted" style="font-size:12px">· ${t.items.filter(i => i.type !== 'header').length} items${t.start ? ' · ' + esc(clock12(t.start)) : ''}${g && g.team[1] ? ` · ${g.team[1]} roles` : ''}${g && g.tasks[1] ? ` · ${g.tasks[1]} to-dos` : ''}</span></span><button class="sm" data-tuse="${t.id}">New schedule from it…</button><button class="sm" data-tren="${t.id}">Rename</button><button class="sm" data-tdel="${t.id}" aria-label="Delete ${esc(t.name)}">✕</button></li>`; }).join('') || '<li class="muted">No templates yet.</li>'}</ul>
      <div class="row" style="margin-top:6px"><button class="sm" id="calSaveT">⭐ Save “${esc(cur.name)}” as a template</button></div>`;
      B.querySelectorAll('[data-tuse]').forEach(b => b.onclick = () => openNewSchedule(undefined, 't:' + b.dataset.tuse));
      B.querySelectorAll('[data-tren]').forEach(b => b.onclick = async () => { const t = db.svcTemplates.find(x => x.id === b.dataset.tren); const n = await ask('Template name', t.name); if (n) { t.name = n; save(); } again(); });
      B.querySelectorAll('[data-tdel]').forEach(b => b.onclick = () => { const t = db.svcTemplates.find(x => x.id === b.dataset.tdel), u = db.recur.filter(r => r.tplId === t.id); if (!confirm(`Delete the template “${t.name}”? Schedules made from it stay.${u.length ? `\n\n${u.map(r => '“' + r.name + '”').join(', ')} would start empty from now on.` : ''}`)) return; db.svcTemplates = db.svcTemplates.filter(x => x !== t); save(); draw(); });
      $('#calSaveT', m).onclick = async () => { const s = svc(); const n = await ask('Template name', s.name.replace(/\s*[-–,]?\s*\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}.*$/i, '') || s.name); if (!n) return again();
        const old = db.svcTemplates.find(t => t.name.toLowerCase() === n.toLowerCase());
        if (old && !confirm(`Replace the template “${old.name}” with this schedule?`)) return again();
        if (old) { delete old.ltCues; delete old.plan; delete old.start; Object.assign(old, copyPlan(s)); } else db.svcTemplates.push({id: uid(), name: n, ...copyPlan(s)});
        save(); toast(`Saved the template “${n}”`); again(); };
    },
    people(){
      const today = isoDay(new Date()), up = db.services.filter(s => s.date && s.date >= today && !s.archived && s.plan), next = p => up.filter(s => s.plan.team.some(t => t.name.toLowerCase() === p.name.toLowerCase())).sort((a, b) => a.date.localeCompare(b.date));
      B.innerHTML = `<p class="muted" style="margin-top:0">The people who help, and what they do. Only names and roles are kept, in your library on this computer. Names typed in a plan come here by themselves.</p>
        <table class="pltab"><thead><tr><th>Name</th><th>Roles (with commas)</th><th>Coming up</th><th></th></tr></thead><tbody>${[...db.people].sort((a, b) => a.name.localeCompare(b.name)).map(p => { const l = next(p); return `<tr data-pp="${esc(p.id)}"><td><input data-k="name" aria-label="Name" value="${esc(p.name)}" maxlength="80"></td><td><input data-k="roles" aria-label="Roles of ${esc(p.name)}" value="${esc(p.roles.join(', '))}" style="width:100%"></td><td class="muted">${l.slice(0, 4).map(s => esc(fmtDay(s.date))).join(', ')}${l.length > 4 ? '…' : ''}</td><td><button class="sm" data-x1 aria-label="Remove ${esc(p.name)}">✕</button></td></tr>`; }).join('') || '<tr><td colspan="4" class="muted">Nobody yet.</td></tr>'}</tbody></table>
        <div class="row" style="margin-top:8px"><input id="ppN" placeholder="Name" aria-label="New person" maxlength="80"><button class="sm" id="ppAdd">＋ Add</button></div>`;
      B.querySelectorAll('[data-pp]').forEach(tr => { const p = db.people.find(x => x.id === tr.dataset.pp);
        tr.querySelector('[data-k=roles]').onchange = e => { p.roles = peopleClean([{name: 'x', roles: e.target.value.split(',')}])[0].roles; save(); e.target.value = p.roles.join(', '); };
        tr.querySelector('[data-k=name]').onchange = e => { const v = planLine(e.target.value, 80), was = p.name.toLowerCase(); if (!v || db.people.some(x => x !== p && x.name.toLowerCase() === v.toLowerCase())) { toast(v ? 'That name is already in the list' : 'A name is needed'); e.target.value = p.name; return; }
          for (const s of [...up, ...db.svcTemplates]) { for (const t of (s.plan && s.plan.team) || []) if (t.name.toLowerCase() === was) t.name = v; for (const it of s.items) if (it.who && it.who.toLowerCase() === was) it.who = v; } p.name = v; save(); };
        tr.querySelector('[data-x1]').onclick = () => { db.people = db.people.filter(x => x !== p); save(); draw(); }; });
      const add = () => { const v = planLine($('#ppN', m).value, 80); if (!v) return $('#ppN', m).focus(); planRemember(v); save(); draw(); $('#ppN', m).focus(); }; $('#ppAdd', m).onclick = add; $('#ppN', m).onkeydown = e => { if (e.key === 'Enter') add(); };
    },
    arch(){
      const a = svcGroups().archived, lim = isoDay(new Date(new Date().setMonth(new Date().getMonth() - 3))), old = svcGroups().past.filter(s => s.date < lim && s.id !== svc().id);
      B.innerHTML = `<p class="muted" style="margin-top:0">Archived schedules are kept whole, and are in your backups, but out of the lists and the calendar.</p>${old.length ? `<div class="row" style="margin-bottom:6px"><button class="sm" id="archOld">Archive the ${old.length} service${old.length === 1 ? '' : 's'} older than 3 months</button></div>` : ''}<ul class="svl">${a.map(li).join('') || '<li class="muted">Nothing is archived.</li>'}</ul>`;
      if (old.length) $('#archOld', m).onclick = () => { for (const s of old) s.archived = true; save(); renderHeader(); toast(`Archived ${old.length}`); draw(); };
    }};
  const draw = () => { m.querySelectorAll('[data-calt]').forEach(b => b.setAttribute('aria-selected', b.dataset.calt === CAL.tab)); drawers[CAL.tab](); wire(); };
  draw();
}
function archiveSchedule(s, on){
  if (!s) return false;
  if (on && s.id === svc().id) { const g = svcGroups(), n = [...g.upcoming, ...g.undated, ...g.past].find(x => x !== s); if (!n) { toast('Keep at least one schedule out of the archive'); return false; } if (live.itemId && s.items.some(i => i.id === live.itemId)) { toast('This schedule is on the screens now'); return false; } db.currentServiceId = n.id; ui.selItemId = null; }
  if (on) s.archived = true; else delete s.archived; save(); renderAll(); toast(on ? `Archived “${s.name}”` : `“${s.name}” is back`); return true;
}
