"use strict";
/* --- planning a service (1.43): what is stored, checked, and the sums (no page, no storage; tested on its own) -----------
   A schedule gets  plan {status, team [{id, role, name, ok}], notes {team, tech, production}, tasks [{id, t, done}]},
   archived, and recurId + recurDate when a regular service made it. An item gets  at 'HH:MM' (starts at a set time),
   who (the person responsible) and tech (a technical instruction), besides plan, its length in seconds.
   The library gets  people [{id, name, roles}]  and  recur [{…}], the regular services.
   Loaded before core/data.js: reading the library needs it. --- */
const PLAN_STATUS = [['plan', 'Planning'], ['review', 'To be checked'], ['ready', 'Ready']];
const PLAN_OK = [['', 'Not asked'], ['wait', 'Asked'], ['yes', 'Confirmed'], ['no', 'Can’t come']];
const PLAN_ROLES = ['Worship leader', 'Vocals', 'Piano / keys', 'Guitar', 'Bass', 'Drums', 'Speaker', 'Scripture reader', 'Prayer', 'Sound', 'Slides', 'Cameras', 'Livestream', 'Lights', 'Welcome team', 'Children’s ministry', 'Communion'];
const PLAN_TASKS = ['Songs chosen', 'Slides checked', 'Sermon notes received', 'Announcements up to date', 'Team confirmed', 'Rehearsed'];
const PLAN_MAX = {team: 80, tasks: 60, people: 500, recur: 40, skip: 400, dates: 400};
const planObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const planTxt = (v, max) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\t\n]/gu, '').slice(0, max) : '';
const planLine = (v, max) => planTxt(v, max).replace(/\s+/g, ' ').trim();
const planId = (v, i, pre) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : pre + i;
const planTime = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '';
const planDay = v => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) return ''; const n = planDayNum(v); return isFinite(n) && planIso(n) === v ? v : ''; };
// whole days since 1970, so that summer time never moves a date
const planDayNum = iso => { const [y, m, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
const planIso = n => new Date(n * 864e5).toISOString().slice(0, 10);
const planUnique = l => { const seen = new Set(); return l.filter(x => !seen.has(x.id) && seen.add(x.id)); };

function planClean(p){
  if (!planObj(p)) return null;
  const n = planObj(p.notes) ? p.notes : {}, list = v => Array.isArray(v) ? v : [];
  const out = {status: PLAN_STATUS.some(s => s[0] === p.status) ? p.status : 'plan',
    team: planUnique(list(p.team).slice(0, PLAN_MAX.team).filter(planObj).map((t, i) => ({id: planId(t.id, i, 't'), role: planLine(t.role, 60), name: planLine(t.name, 80), ok: PLAN_OK.some(o => o[0] === t.ok) ? t.ok : ''})).filter(t => t.role || t.name)),
    notes: {team: planTxt(n.team, 8000), tech: planTxt(n.tech, 8000), production: planTxt(n.production, 8000)},
    tasks: planUnique(list(p.tasks).slice(0, PLAN_MAX.tasks).filter(planObj).map((t, i) => ({id: planId(t.id, i, 'k'), t: planLine(t.t, 200), done: t.done === true})).filter(t => t.t))};
  return planEmpty(out) ? null : out;
}
const planNew = () => ({status: 'plan', team: [], notes: {team: '', tech: '', production: ''}, tasks: []});
const planEmpty = p => p.status === 'plan' && !p.team.length && !p.tasks.length && !p.notes.team && !p.notes.tech && !p.notes.production;
// the planning parts of one schedule item, in place; what isn't usable goes
function planCleanItem(it){
  if (!planObj(it)) return it;
  if (it.plan !== undefined) { const v = Math.round(+it.plan); if (typeof it.plan !== 'object' && v > 0 && v <= 86400) it.plan = v; else delete it.plan; }
  for (const [k, v] of [['at', planTime(it.at)], ['who', planLine(it.who, 80)], ['tech', planTxt(it.tech, 2000).trim()]]) if (it[k] !== undefined) { if (v) it[k] = v; else delete it[k]; }
  return it;
}
// a schedule or a template, in place
function planCleanService(s){
  if (!planObj(s)) return s;
  if (s.plan !== undefined) { const p = planClean(s.plan); if (p) s.plan = p; else delete s.plan; }
  if (s.start !== undefined && !planTime(s.start)) delete s.start;
  if (s.archived !== undefined && s.archived !== true) delete s.archived;
  if (s.recurId !== undefined && (typeof s.recurId !== 'string' || !planDay(s.recurDate))) { delete s.recurId; delete s.recurDate; }
  if (Array.isArray(s.items)) s.items.forEach(planCleanItem);
  return s;
}
// for a copy of a service: the same people and tasks, nobody confirmed yet and nothing done yet
function planCopy(p){ const c = planClean(p); if (!c) return null;
  c.status = 'plan'; c.team.forEach(t => { t.ok = ''; }); c.tasks.forEach(t => { t.done = false; }); return c; }
function peopleClean(l){
  const seen = new Set();
  return planUnique((Array.isArray(l) ? l : []).slice(0, PLAN_MAX.people).filter(planObj).map((p, i) => ({id: planId(p.id, i, 'p'), name: planLine(p.name, 80), roles: [...new Set((Array.isArray(p.roles) ? p.roles : []).slice(0, 20).map(r => planLine(r, 60)).filter(Boolean))]}))
    .filter(p => p.name && !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase())));
}

// How ready the preparation is: {status, tasks [done, all], team [with a name, all], waiting, no, done (0 to 1)}
function planProgress(p){
  if (!p) return null;
  const T = p.tasks.length, D = p.tasks.filter(t => t.done).length, F = p.team.filter(t => t.name).length, Y = p.team.filter(t => t.name && t.ok === 'yes').length, all = T + p.team.length;
  return {status: p.status, tasks: [D, T], team: [F, p.team.length], confirmed: Y, waiting: p.team.filter(t => t.name && (t.ok === '' || t.ok === 'wait')).length, no: p.team.filter(t => t.ok === 'no').length, done: all ? (D + Y) / all : p.status === 'ready' ? 1 : 0};
}
function planProgressText(g){
  if (!g) return '';
  const name = PLAN_STATUS.find(s => s[0] === g.status)[1];
  return [name, g.tasks[1] ? `${g.tasks[0]} of ${g.tasks[1]} to-dos done` : '', g.team[1] ? `${g.team[0]} of ${g.team[1]} roles filled` : '', g.no ? `${g.no} can’t come` : '', g.waiting ? `${g.waiting} not confirmed` : ''].filter(Boolean).join(' · ');
}

// When each item starts, in seconds after the service starts. An item with a set time starts then: what comes before it
// may leave a gap, or run over it (then the item starts late, and the sheet says so).
function planTimes(items, start){
  const at = {}, gap = {}, over = {}; let t = 0; const st = planTime(start), sec = v => { const [h, m] = v.split(':').map(Number); return h * 3600 + m * 60; };
  for (const it of items || []) { if (!it || it.type === 'header') continue;
    if (st && planTime(it.at)) { let f = sec(it.at) - sec(st); if (f < -43200) f += 86400;   // past midnight
      if (f < t) over[it.id] = t - f; else { if (f > t) gap[it.id] = f - t; t = f; } }
    at[it.id] = t; const n = +it.plan; t += n > 0 ? n : 0; }
  return {at, total: t, gap, over};
}

/* --- regular services: every week, every second Wednesday, the first Sunday of the month… --- */
const RECUR_NTH = ['first', 'second', 'third', 'fourth', 'last'];
const RECUR_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function recurClean(l){
  const int = (v, lo, hi, d) => { const n = Math.round(+v); return isFinite(n) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, n)) : d; };
  return planUnique((Array.isArray(l) ? l : []).slice(0, PLAN_MAX.recur).filter(planObj).map((r, i) => ({id: planId(r.id, i, 'r'), name: planLine(r.name, 100) || 'Service', tplId: planId(r.tplId, '', ''),
    freq: r.freq === 'month' ? 'month' : 'week', every: int(r.every, 1, 12, 1), dow: int(r.dow, 0, 6, 0), nth: int(r.nth, 1, 5, 1), start: planTime(r.start), from: planDay(r.from), until: planDay(r.until),
    ahead: int(r.ahead, 0, 12, 0), skip: [...new Set((Array.isArray(r.skip) ? r.skip : []).map(planDay).filter(Boolean))].slice(-PLAN_MAX.skip)})).filter(r => r.from));
}
// its dates from one day to another, both included ('2027-01-03'…)
function recurDates(r, from, to){
  const a = Math.max(planDayNum(r.from), planDayNum(from)), z = Math.min(planDayNum(to), r.until ? planDayNum(r.until) : Infinity), first = planDayNum(r.from), out = [], dow = n => (n + 4) % 7;   // 1 January 1970 was a Thursday
  if (r.freq === 'week') { const w0 = first + (r.dow - dow(first) + 7) % 7, step = 7 * r.every;
    for (let n = w0 + Math.max(0, Math.ceil((a - w0) / step)) * step; n <= z && out.length < PLAN_MAX.dates; n += step) out.push(planIso(n)); }
  else { const [y0, m0] = r.from.split('-').map(Number);
    for (let k = 0, guard = 0; guard < 2400 && out.length < PLAN_MAX.dates; k += r.every, guard++) {
      const one = Math.round(Date.UTC(y0, m0 - 1 + k, 1) / 864e5), next = Math.round(Date.UTC(y0, m0 + k, 1) / 864e5); if (one > z) break;
      let n = one + (r.dow - dow(one) + 7) % 7 + 7 * (Math.min(r.nth, 4) - 1); if (r.nth === 5 && n + 7 < next) n += 7;
      if (n >= a && n <= z) out.push(planIso(n)); } }
  return out.filter(d => !r.skip.includes(d));
}
// the dates that have no schedule yet, soonest first
function recurOpen(recur, services, from, to){
  const made = new Set(services.filter(s => s && s.recurId).map(s => s.recurId + s.recurDate));
  return recur.flatMap(r => recurDates(r, from, to).filter(d => !made.has(r.id + d)).map(date => ({r, date}))).sort((a, b) => a.date.localeCompare(b.date) || a.r.start.localeCompare(b.r.start));
}
function recurText(r){
  const d = RECUR_DAYS[r.dow];
  return r.freq === 'week' ? (r.every === 1 ? `Every ${d}` : r.every === 2 ? `Every second ${d}` : `Every ${r.every} weeks on ${d}`) : `The ${RECUR_NTH[r.nth - 1]} ${d} of ${r.every === 1 ? 'the month' : r.every === 2 ? 'every second month' : `every ${r.every} months`}`;
}
