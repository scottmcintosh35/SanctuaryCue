"use strict";
/* --- planning a service (1.43): the 📋 Plan window. Order (times, people, technical instructions), Team, Notes, To do.
   What is stored and how it is checked: planning/model.js. The calendar and the regular services: control/calendar.js. --- */
const PLAN_TABS = [['order', 'Order of service'], ['team', 'Team'], ['notes', 'Notes'], ['tasks', 'To do']];
let planTab = 'order';
// the schedule's plan; made when something is first written in it, and taken away again when it is empty
const planFor = s => s.plan ||= planNew();
function planSave(s){ if (s.plan && planEmpty(s.plan)) delete s.plan; save(); }
// a name typed for a role is remembered, so it can be chosen next time (📅 → People changes the list)
function planRemember(name, role){
  name = planLine(name, 80); role = planLine(role, 60); if (!name || db.people.length >= PLAN_MAX.people) return;
  let p = db.people.find(x => x.name.toLowerCase() === name.toLowerCase()); if (!p) db.people.push(p = {id: uid(), name, roles: []});
  if (role && !p.roles.includes(role) && p.roles.length < 20) p.roles.push(role);
}
const planPeopleFor = role => { const r = String(role || '').toLowerCase(), has = p => r && p.roles.some(x => x.toLowerCase() === r); return [...db.people].sort((a, b) => has(b) - has(a) || a.name.localeCompare(b.name)); };
const planOptions = (l, v) => l.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
const planDot = s => { const g = planProgress(s.plan), k = !g ? 'none' : g.no ? 'no' : g.status; return `<i class="pdot ${k}" title="${esc(g ? planProgressText(g) : 'Nothing planned yet')}"></i>`; };

function openPlan(tab = planTab, svcId){
  if (volNo('setup')) return;
  const s = db.services.find(x => x.id === svcId) || svc(), current = s === svc(); planTab = PLAN_TABS.some(t => t[0] === tab) ? tab : 'order';
  const m = modal(`📋 Plan · ${s.name}`, `<div class="plhead"><label>Date <input type="date" id="plDate" value="${esc(s.date || '')}"></label><label title="Without a start time, times count from when the first item goes live">Starts at <input type="time" id="tmStart" value="${esc(s.start || '')}"></label>
      <label>Preparation <select id="plStatus">${planOptions(PLAN_STATUS, s.plan ? s.plan.status : 'plan')}</select></label><span class="muted grow" id="plSum" role="status"></span>
      <button class="sm" id="plPrint" title="The plan on paper or as a PDF">🖨 Print / PDF…</button>${current ? '<button class="sm" id="plReh" title="Go through the whole service in its own window. Nothing reaches the screens, the livestream or OBS">🎭 Rehearse…</button>' : ''}</div>
    <div class="tabs" role="tablist" aria-label="Service plan">${PLAN_TABS.map(([k, n]) => `<button class="sm" role="tab" aria-selected="${k === planTab}" data-plt="${k}">${n}</button>`).join('')}</div>
    <div id="plBody" role="tabpanel"></div><datalist id="plRoles"></datalist>`, null);
  m.querySelector('.card').classList.add('wide');
  const B = $('#plBody', m), commit = () => { planSave(s); if (current) { renderService(); broadcast(); } renderHeader(); sum(); };
  const sum = () => { const g = planProgress(s.plan), t = planInfo(s); $('#plSum', m).textContent = [t.total ? `${fmtLen(t.total)}${s.start ? `, ${clock12(s.start)} to ${planClock(s, t.total)}` : ''}` : '', g ? planProgressText({...g, status: g.status}).split(' · ').slice(1).join(' · ') : ''].filter(Boolean).join(' · '); };
  $('#plRoles', m).innerHTML = [...new Set([...PLAN_ROLES, ...db.people.flatMap(p => p.roles)])].map(r => `<option value="${esc(r)}">`).join('');
  $('#plDate', m).onchange = e => { if (e.target.value) s.date = e.target.value; else delete s.date; commit(); };
  $('#tmStart', m).onchange = e => { if (e.target.value) s.start = e.target.value; else delete s.start; commit(); if (planTab === 'order') times(); };
  $('#plStatus', m).onchange = e => { planFor(s).status = e.target.value; commit(); };
  $('#plPrint', m).onclick = () => openRunSheet(s.id);
  if (current) $('#plReh', m).onclick = () => { m.classList.remove('open'); openRehearsal(); };
  m.querySelectorAll('[data-plt]').forEach(b => b.onclick = () => openPlan(b.dataset.plt, s.id));
  let times = () => {};
  ({order, team, notes, tasks})[planTab](); sum();

  function order(){
    B.innerHTML = `<div class="row" style="align-items:center;margin-bottom:8px"><span class="muted grow">Lengths are minutes, or minutes:seconds like 3:30. During the service the Live panel and the foldback show the time left and whether you’re ahead or behind.</span>
        <button class="sm" id="tmSug" title="Fill in empty lengths from song slides, countdowns, audio and timed slides">Suggest lengths</button><button class="sm" id="tmClr">Clear lengths</button></div>
      <div class="plwrap"><table class="pltab" id="tmTab"><thead><tr><th>Time</th><th>Item</th><th>Length</th><th title="For an item that starts at a set time, whatever comes before it">Fixed start</th><th>Who</th><th>For the sound, camera and slides people</th></tr></thead><tbody>${s.items.map(it => it.type === 'header'
        ? `<tr class="h"><td colspan="6">${esc(itemTitle(it))}</td></tr>`
        : `<tr><td class="tm" data-at="${it.id}"></td><td>${esc(itemTitle(it))}</td><td><input data-len="${it.id}" aria-label="Length of ${esc(itemTitle(it))}" value="${+it.plan ? fmtLen(+it.plan).replace(' min', '') : ''}" placeholder="—" style="width:64px;text-align:right"></td>
           <td><input type="time" data-fix="${it.id}" aria-label="Fixed start of ${esc(itemTitle(it))}" value="${esc(it.at || '')}"></td><td><input data-who="${it.id}" list="plPpl" aria-label="Who does ${esc(itemTitle(it))}" value="${esc(it.who || '')}" maxlength="80"></td>
           <td><input data-tech="${it.id}" aria-label="Technical instruction for ${esc(itemTitle(it))}" value="${esc(it.tech || '')}" maxlength="2000" placeholder="e.g. mic 3, camera 2 wide"></td></tr>`).join('')
        || '<tr><td colspan="6" class="muted">This schedule is empty.</td></tr>'}</tbody></table></div><datalist id="plPpl">${planPeopleFor('').map(p => `<option value="${esc(p.name)}">`).join('')}</datalist><b id="tmTot"></b>`;
    times = () => { const pi = planInfo(s);
      for (const it of s.items) { const c = B.querySelector(`[data-at="${it.id}"]`); if (!c) continue; const late = pi.over[it.id], gap = pi.gap[it.id];
        c.textContent = s.start ? planClock(s, pi.at[it.id]) : fmtLen(pi.at[it.id]).replace(' min', ':00'); c.classList.toggle('late', !!late);
        c.title = late ? `What comes before runs ${fmtLen(late)} past its fixed start` : gap ? `${fmtLen(gap)} free before it` : ''; if (late) c.textContent += ' ⚠'; else if (gap) c.textContent += ' ◦'; }
      const L = Object.keys(pi.over).length;
      $('#tmTot', m).textContent = pi.total ? `Total ${fmtLen(pi.total)}${s.start ? `, ${clock12(s.start)} to ${planClock(s, pi.total)}` : ''}${L ? ` · ⚠ ${L} item${L === 1 ? '' : 's'} can’t start at the fixed time` : ''}` : 'No lengths yet'; };
    const item = (e, k) => s.items.find(i => i.id === e.target.dataset[k]);
    B.querySelectorAll('[data-len]').forEach(i => i.onchange = e => { const it = item(e, 'len'), v = parseLen(i.value);
      if (isNaN(v)) { toast('Type minutes, or minutes:seconds like 3:30'); return; } if (v) it.plan = Math.min(86400, v); else delete it.plan; i.value = v ? fmtLen(it.plan).replace(' min', '') : ''; commit(); times(); });
    B.querySelectorAll('[data-fix]').forEach(i => i.onchange = e => { const it = item(e, 'fix'); if (i.value) it.at = i.value; else delete it.at; if (i.value && !s.start) toast('Set when the service starts too, so the fixed time can be used'); commit(); times(); });
    B.querySelectorAll('[data-who]').forEach(i => i.onchange = e => { const it = item(e, 'who'), v = planLine(i.value, 80); if (v) { it.who = v; planRemember(v); } else delete it.who; commit(); });
    B.querySelectorAll('[data-tech]').forEach(i => i.onchange = e => { const it = item(e, 'tech'), v = planTxt(i.value, 2000).trim(); if (v) it.tech = v; else delete it.tech; commit(); });
    $('#tmSug', m).onclick = () => { let n = 0; for (const it of s.items) if (it.type !== 'header' && !(+it.plan)) { const v = suggestLen(it); if (v) { it.plan = v; n++; } }
      commit(); order(); toast(n ? `Suggested ${n} length${n === 1 ? '' : 's'}: check them, especially songs` : 'Nothing to suggest: type the lengths in'); };
    $('#tmClr', m).onclick = () => { if (!confirm('Clear the planned length of every item in this schedule?')) return; for (const it of s.items) delete it.plan; commit(); order(); };
    times();
  }
  function team(){
    const l = s.plan ? s.plan.team : [];
    B.innerHTML = `<p class="muted" style="margin-top:0">Who does what. A name you type is remembered, and offered first for that role next time. SanctuaryCue sends no messages: “Asked” and “Confirmed” are for you to set.</p>
      <table class="pltab"><thead><tr><th>Role</th><th>Name</th><th>Answer</th><th></th></tr></thead><tbody>${l.map(t => `<tr data-tm="${esc(t.id)}"><td><input data-k="role" list="plRoles" aria-label="Role" value="${esc(t.role)}" maxlength="60"></td><td><input data-k="name" list="plP-${esc(t.id)}" aria-label="Name for ${esc(t.role)}" value="${esc(t.name)}" maxlength="80" placeholder="nobody yet"><datalist id="plP-${esc(t.id)}">${planPeopleFor(t.role).map(p => `<option value="${esc(p.name)}">`).join('')}</datalist></td>
        <td><select data-k="ok" aria-label="Answer of ${esc(t.name || t.role)}" class="ok-${t.ok || 'none'}">${planOptions(PLAN_OK, t.ok)}</select></td><td><button class="sm" data-x1 aria-label="Remove ${esc(t.role)}" title="Remove">✕</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No roles yet.</td></tr>'}</tbody></table>
      <div class="row" style="margin-top:8px"><input id="plAddR" list="plRoles" placeholder="Role, e.g. Sound" aria-label="New role" maxlength="60"><button class="sm" id="plAdd">＋ Add role</button><span class="grow"></span>${l.length ? '' : '<button class="sm" id="plUsual" title="Worship leader, vocals, keys, speaker, sound, slides, cameras, livestream">＋ The usual roles</button>'}${planLastTeam(s) ? '<button class="sm" id="plLast">The same team as the last service</button>' : ''}</div>`;
    B.querySelectorAll('[data-tm]').forEach(tr => { const t = l.find(x => x.id === tr.dataset.tm);
      tr.querySelectorAll('[data-k]').forEach(i => i.onchange = () => { const k = i.dataset.k; t[k] = k === 'ok' ? i.value : planLine(i.value, k === 'role' ? 60 : 80); if (k === 'name') { t.ok = ''; planRemember(t.name, t.role); } if (!t.role && !t.name) s.plan.team = s.plan.team.filter(x => x !== t); commit(); if (k !== 'role') redraw(i, tr, k); });
      tr.querySelector('[data-x1]').onclick = () => { s.plan.team = s.plan.team.filter(x => x !== t); commit(); team(); }; });
    const add = r => { r = planLine(r, 60); if (!r) return $('#plAddR', m).focus(); if (l.length >= PLAN_MAX.team) return toast(`At most ${PLAN_MAX.team} roles`); planFor(s).team.push({id: uid(), role: r, name: '', ok: ''}); commit(); team(); $('#plAddR', m).focus(); };
    $('#plAdd', m).onclick = () => add($('#plAddR', m).value); $('#plAddR', m).onkeydown = e => { if (e.key === 'Enter') add(e.target.value); };
    if ($('#plUsual', m)) $('#plUsual', m).onclick = () => { planFor(s).team.push(...['Worship leader', 'Vocals', 'Piano / keys', 'Speaker', 'Sound', 'Slides', 'Cameras', 'Livestream'].map(role => ({id: uid(), role, name: '', ok: ''}))); commit(); team(); };
    if ($('#plLast', m)) $('#plLast', m).onclick = () => { if (l.some(t => t.name) && !confirm('Replace the team in this plan?')) return; planFor(s).team = planCopy(planLastTeam(s).plan).team.map(t => ({...t, id: uid()})); commit(); team(); };
  }
  // the answer's colour and the "nobody yet" need a new drawing; the keyboard stays where it was going
  function redraw(i, tr, k){ setTimeout(() => { const a = document.activeElement, row = a && a.closest?.('[data-tm]'), at = row && B.contains(row) ? [row.dataset.tm, a.dataset.k] : i === a ? [tr.dataset.tm, k] : null; if (a && a.id && B.contains(a)) return; team(); if (at && at[1]) B.querySelector(`[data-tm="${at[0]}"] [data-k="${at[1]}"]`)?.focus(); }); }
  function notes(){
    const n = s.plan ? s.plan.notes : planNew().notes, F = [['team', 'For the worship team', 'Keys, repeats, who starts, when to rehearse…'], ['tech', 'Technical', 'Microphones, lights, what to connect…'], ['production', 'Livestream and cameras', 'Which camera when, what stays off the livestream…']];
    B.innerHTML = `<p class="muted" style="margin-top:0">For the whole service. They are printed with the plan and never shown on a screen. A note for one item goes under that item in the schedule; the sermon notes are in the Sermon notes box.</p><div class="plnotes">${F.map(([k, t, p]) => `<div><label for="pln-${k}">${t}</label><textarea id="pln-${k}" data-pn="${k}" rows="13" style="width:100%" maxlength="8000" placeholder="${esc(p)}">${esc(n[k])}</textarea></div>`).join('')}</div>`;
    B.querySelectorAll('[data-pn]').forEach(t => t.onchange = () => { planFor(s).notes[t.dataset.pn] = planTxt(t.value, 8000); commit(); });
  }
  function tasks(){
    const l = s.plan ? s.plan.tasks : [];
    B.innerHTML = `<p class="muted" style="margin-top:0">What has to be done before the service. A template keeps the list, so every week starts with it.</p>
      <ul class="pltasks">${l.map(t => `<li data-tk="${esc(t.id)}" class="${t.done ? 'done' : ''}"><label class="chk"><input type="checkbox" ${t.done ? 'checked' : ''}> <span>${esc(t.t)}</span></label><button class="sm" aria-label="Remove ${esc(t.t)}" title="Remove">✕</button></li>`).join('') || '<li class="muted">Nothing yet.</li>'}</ul>
      <div class="row" style="margin-top:8px"><input id="plAddT" class="grow" placeholder="e.g. Baptism video from Anna" aria-label="New to-do" maxlength="200"><button class="sm" id="plAddTb">＋ Add</button>${l.length ? '' : '<button class="sm" id="plUsualT">＋ The usual list</button>'}</div>`;
    B.querySelectorAll('[data-tk]').forEach(li => { const t = l.find(x => x.id === li.dataset.tk);
      li.querySelector('input').onchange = e => { t.done = e.target.checked; commit(); li.classList.toggle('done', t.done); }; li.querySelector('button').onclick = () => { s.plan.tasks = s.plan.tasks.filter(x => x !== t); commit(); tasks(); }; });
    const add = v => { v = planLine(v, 200); if (!v) return $('#plAddT', m).focus(); if (l.length >= PLAN_MAX.tasks) return toast(`At most ${PLAN_MAX.tasks} to-dos`); planFor(s).tasks.push({id: uid(), t: v, done: false}); commit(); tasks(); $('#plAddT', m).focus(); };
    $('#plAddTb', m).onclick = () => add($('#plAddT', m).value); $('#plAddT', m).onkeydown = e => { if (e.key === 'Enter') add(e.target.value); };
    if ($('#plUsualT', m)) $('#plUsualT', m).onclick = () => { planFor(s).tasks.push(...PLAN_TASKS.map(t => ({id: uid(), t, done: false}))); commit(); tasks(); };
  }
}
// the latest dated service before this one that has a team
function planLastTeam(s){ const d = s.date || '9999'; return db.services.filter(x => x !== s && x.date && x.date < d && x.plan && x.plan.team.some(t => t.name)).sort((a, b) => b.date.localeCompare(a.date))[0]; }
const openTiming = () => openPlan('order');

/* --- regular services: schedules made from a template, by hand or some weeks ahead by themselves --- */
function recurMake(r, date){
  const tpl = db.svcTemplates.find(t => t.id === r.tplId), s = {id: uid(), name: r.name, items: [], ...(tpl ? copyPlan(tpl) : {}), date, recurId: r.id, recurDate: date}; if (r.start) s.start = r.start;
  db.services.push(s); return s;
}
// at the start, and when the day changes: the services that are to be made ahead by themselves
function recurAhead(){
  const today = localDay(); if (recurAhead.day === today) return 0; recurAhead.day = today;
  const n = db.recur.filter(r => r.ahead > 0).flatMap(r => recurOpen([r], db.services, today, planIso(planDayNum(today) + 7 * r.ahead))).map(o => recurMake(o.r, o.date)).length;
  if (n) { saveNoUndo(); renderHeader(); toast(`📅 ${n} regular service${n === 1 ? '' : 's'} added to the calendar`); } return n;
}
function openRecur(id, back){
  const r = db.recur.find(x => x.id === id) || {id: uid(), name: 'Sunday service', tplId: (db.svcTemplates[0] || {}).id || '', freq: 'week', every: 1, dow: 0, nth: 1, start: '', from: isoDay(new Date()), until: '', ahead: 0, skip: []}, isNew = !db.recur.includes(r);
  const m = modal(isNew ? 'New regular service' : 'Regular service', `<div class="grid2"><div><label for="rcN">Name</label><input id="rcN" style="width:100%" maxlength="100" value="${esc(r.name)}"></div>
      <div><label for="rcT">Made from</label><select id="rcT" style="width:100%"><option value="">An empty schedule</option>${db.svcTemplates.map(t => `<option value="${t.id}" ${t.id === r.tplId ? 'selected' : ''}>Template: ${esc(t.name)}</option>`).join('')}</select></div>
      <div><label>When</label><div class="row"><select id="rcF" aria-label="How often">${planOptions([['week', 'Every week'], ['week2', 'Every second week'], ['month', 'Every month']], r.freq === 'month' ? 'month' : r.every === 2 ? 'week2' : 'week')}</select><select id="rcNth" aria-label="Which one in the month">${RECUR_NTH.map((n, i) => `<option value="${i + 1}" ${r.nth === i + 1 ? 'selected' : ''}>the ${n}</option>`).join('')}</select><select id="rcD" aria-label="Day of the week">${RECUR_DAYS.map((n, i) => `<option value="${i}" ${r.dow === i ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      <div><label for="rcS">Starts at</label><input type="time" id="rcS" value="${esc(r.start)}"> <span class="muted">(empty: as in the template)</span></div>
      <div><label for="rcA">From</label><input type="date" id="rcA" value="${esc(r.from)}"> <label for="rcU" style="display:inline">until</label> <input type="date" id="rcU" value="${esc(r.until)}"> <span class="muted">(empty: no end)</span></div>
      <div><label for="rcW">Make the schedules</label><select id="rcW" style="width:100%">${planOptions([['0', 'When I click the day in the calendar'], ['1', 'By itself, 1 week ahead'], ['2', 'By itself, 2 weeks ahead'], ['4', 'By itself, 4 weeks ahead'], ['8', 'By itself, 8 weeks ahead'], ['12', 'By itself, 12 weeks ahead']], String([0, 1, 2, 4, 8, 12].includes(r.ahead) ? r.ahead : 4))}</select></div></div>
    <p class="muted" id="rcNext" role="status"></p>`, () => { const v = read(); if (!v) { toast('Choose the first day'); return false; } if (isNew) db.recur.push(v); else Object.assign(r, v); save(); recurAhead.day = ''; recurAhead(); setTimeout(() => back && back()); }, isNew ? 'Add' : 'Save');
  const read = () => recurClean([{...r, name: $('#rcN', m).value, tplId: $('#rcT', m).value, freq: $('#rcF', m).value === 'month' ? 'month' : 'week', every: $('#rcF', m).value === 'week2' ? 2 : 1, nth: +$('#rcNth', m).value, dow: +$('#rcD', m).value, start: $('#rcS', m).value, from: $('#rcA', m).value, until: $('#rcU', m).value, ahead: +$('#rcW', m).value}])[0];
  const show = () => { const v = read(), t = localDay(); $('#rcNth', m).hidden = $('#rcF', m).value !== 'month'; const d = v ? recurDates(v, t, planIso(planDayNum(t) + 400)).slice(0, 4) : []; $('#rcNext', m).textContent = d.length ? 'Next: ' + d.map(x => fmtDay(x)).join(', ') + '…' : 'There is no such day between these dates.'; };
  m.querySelectorAll('input,select').forEach(e => e.addEventListener('change', show)); show();
  if (back) m.querySelector('[data-x]').addEventListener('click', () => setTimeout(back));
}
