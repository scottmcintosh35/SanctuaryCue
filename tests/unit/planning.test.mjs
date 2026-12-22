// Service planning (app/js/planning/model.js), 1.43: what is stored, item times, and the dates of regular services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../app/js/planning/model.js', import.meta.url), 'utf8') + ';globalThis.T = {planClean, planCleanService, planCopy, peopleClean, planProgress, planProgressText, planTimes, recurClean, recurDates, recurOpen, recurText, planDayNum, planIso, PLAN_MAX}', ctx);
const T = ctx.T, plain = v => JSON.parse(JSON.stringify(v)), rec = o => T.recurClean([{ id: 'r1', name: 'Sunday', from: '2026-12-01', ...o }])[0];

test('a plan is checked: unknown values fall back, control characters go, and clean twice is the same', () => {
  const p = plain(T.planClean({ status: 'x', team: [{ id: 'a', role: ' Sound\u0000 ', name: 'Sam\nLee', ok: 'yes' }, { id: 'a', role: 'twice' }, { role: 'Vocals', ok: 'maybe', evil: 1 }, null, 4, {}], notes: { tech: 'Mic 3\r\nMic 4', team: 7 }, tasks: [{ t: 'Songs', done: 'yes' }, { t: '' }], other: 1 }));
  assert.deepEqual(p, { status: 'plan', team: [{ id: 'a', role: 'Sound', name: 'Sam Lee', ok: 'yes' }, { id: 't2', role: 'Vocals', name: '', ok: '' }], notes: { team: '', tech: 'Mic 3\nMic 4', production: '' }, tasks: [{ id: 'k0', t: 'Songs', done: false }] });
  assert.deepEqual(plain(T.planClean(p)), p);
  for (const bad of [null, 3, 'x', [], {}, { status: 'plan', team: 'x', tasks: {} }]) assert.equal(T.planClean(bad), null);
  assert.equal(T.planClean({ status: 'ready' }).status, 'ready');
  assert.equal(T.planClean({ team: Array.from({ length: 999 }, () => ({ role: 'x' })) }).team.length, T.PLAN_MAX.team);
});
test('a schedule keeps its other parts, and loses only what is not usable', () => {
  const s = plain(T.planCleanService({ id: 's', name: 'N', start: '10:00', archived: 'yes', recurId: 'r1', recurDate: 'soon', plan: 5, items: [{ id: 1, type: 'song', plan: '240', at: '9:5', who: ' Ann ', tech: '', bgMediaId: 'm' }, { id: 2, type: 'text', plan: -4, at: '10:15' }] }));
  assert.deepEqual(s, { id: 's', name: 'N', start: '10:00', items: [{ id: 1, type: 'song', plan: 240, who: 'Ann', bgMediaId: 'm' }, { id: 2, type: 'text', at: '10:15' }] });
});
test('a copy keeps people and to-dos, with nobody confirmed and nothing done', () => {
  const c = plain(T.planCopy({ status: 'ready', team: [{ id: 'a', role: 'Sound', name: 'Sam', ok: 'yes' }], tasks: [{ id: 'b', t: 'Songs', done: true }] }));
  assert.deepEqual([c.status, c.team[0].name, c.team[0].ok, c.tasks[0].done], ['plan', 'Sam', '', false]); assert.equal(T.planCopy(undefined), null);
});
test('people: no name twice, roles listed once', () => {
  assert.deepEqual(plain(T.peopleClean([{ name: 'Sam', roles: ['Sound', 'Sound', 3] }, { name: 'sam' }, { name: '' }, 'x'])), [{ id: 'p0', name: 'Sam', roles: ['Sound'] }]);
});
test('how ready it is', () => {
  const g = T.planProgress(T.planClean({ status: 'review', team: [{ role: 'Sound', name: 'Sam', ok: 'yes' }, { role: 'Slides' }, { role: 'Prayer', name: 'Al', ok: 'no' }, { role: 'Bass', name: 'Jo', ok: 'wait' }], tasks: [{ t: 'a', done: true }, { t: 'b' }] }));
  assert.equal(T.planProgressText(g), 'To be checked · 1 of 2 to-dos done · 3 of 4 roles filled · 1 can’t come · 1 not confirmed'); assert.ok(Math.abs(g.done - 2 / 6) < 1e-9); assert.equal(T.planProgressText(null), '');
});
test('item times: lengths add up; a set time leaves a gap or is run over; midnight; no start time', () => {
  const items = [{ type: 'header' }, { id: 'a', plan: 600 }, { id: 'b', plan: 300, at: '10:15' }, { id: 'c', plan: 60 }, { id: 'd', at: '10:18' }], t = plain(T.planTimes(items, '10:00'));
  assert.deepEqual(t, { at: { a: 0, b: 900, c: 1200, d: 1260 }, total: 1260, gap: { b: 300 }, over: { d: 180 } });
  assert.deepEqual(plain(T.planTimes(items, '')), { at: { a: 0, b: 600, c: 900, d: 960 }, total: 960, gap: {}, over: {} });
  assert.equal(T.planTimes([{ id: 'a', plan: 60 }, { id: 'b', at: '00:10' }], '23:30').at.b, 2400);
  assert.deepEqual(plain(T.planTimes(null, '10:00')), { at: {}, total: 0, gap: {}, over: {} });
});
test('regular services: weekly, every second week, the nth and the last day of the month, an end, and left-out dates', () => {
  assert.deepEqual(plain(T.recurDates(rec({ dow: 0 }), '2026-12-22', '2027-01-10')), ['2026-12-27', '2027-01-03', '2027-01-10']);
  assert.deepEqual(plain(T.recurDates(rec({ dow: 3, every: 2 }), '2026-12-01', '2026-12-31')), ['2026-12-02', '2026-12-16', '2026-12-30']);
  assert.deepEqual(plain(T.recurDates(rec({ dow: 3, every: 2 }), '2026-12-10', '2026-12-31')), ['2026-12-16', '2026-12-30'], 'the rhythm counts from the first date, not from today');
  assert.deepEqual(plain(T.recurDates(rec({ freq: 'month', dow: 0, nth: 1 }), '2026-12-01', '2027-03-31')), ['2026-12-06', '2027-01-03', '2027-02-07', '2027-03-07']);
  assert.deepEqual(plain(T.recurDates(rec({ freq: 'month', dow: 0, nth: 5 }), '2026-12-01', '2027-03-31')), ['2026-12-27', '2027-01-31', '2027-02-28', '2027-03-28']);
  assert.deepEqual(plain(T.recurDates(rec({ dow: 0, until: '2026-12-13', skip: ['2026-12-06'] }), '2026-12-01', '2027-12-31')), ['2026-12-13']);
  assert.equal(T.recurDates(rec({ dow: 0, from: '2000-01-01' }), '2000-01-01', '2099-01-01').length, T.PLAN_MAX.dates, 'never without end');
  assert.deepEqual(plain(T.recurDates(rec({}), '2027-02-01', '2027-01-01')), []);
});
test('dates never move with summer time', () => { for (let n = 20000; n < 24000; n++) assert.equal(T.planDayNum(T.planIso(n)), n); });
test('regular services: checked, and what has no schedule yet', () => {
  assert.deepEqual(plain(T.recurClean([{ name: 'x' }, { from: '2026-02-30' }, 3])), [], 'a first date is needed');
  const r = rec({ dow: 0, every: 99, nth: 'x', ahead: null, start: '25:00', skip: ['2026-12-06', 'x'] }); assert.deepEqual([r.every, r.nth, r.ahead, r.start, plain(r.skip)], [12, 1, 0, '', ['2026-12-06']]);
  const w = rec({ dow: 0 }), open = T.recurOpen([w], [{ recurId: 'r1', recurDate: '2026-12-13', date: '2026-12-14' }, null], '2026-12-07', '2026-12-27'); assert.deepEqual(plain(open.map(o => o.date)), ['2026-12-20', '2026-12-27'], 'a service moved to another day is not made again');
  assert.deepEqual([T.recurText(w), T.recurText(rec({ dow: 3, every: 2 })), T.recurText(rec({ freq: 'month', nth: 5, dow: 0 }))], ['Every Sunday', 'Every second Wednesday', 'The last Sunday of the month']);
});
