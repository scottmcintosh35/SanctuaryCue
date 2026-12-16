// Checking backups and schedule files before they touch the library (app/js/core/validate.js, run here on its own).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../app/js/core/validate.js', import.meta.url), 'utf8') + '\n;globalThis.V = {cleanJSON, libraryProblems, scheduleFileProblems, DB_VERSION};', ctx);
const { cleanJSON, libraryProblems, scheduleFileProblems } = ctx.V;
const lib = () => JSON.parse(fs.readFileSync(new URL('../fixtures/libraries/v1.34.json', import.meta.url), 'utf8'));

test('libraries from every earlier version pass', () => {
  for (const f of fs.readdirSync(new URL('../fixtures/libraries/', import.meta.url)).filter(f => f.endsWith('.json')))
    assert.deepEqual([...libraryProblems(JSON.parse(fs.readFileSync(new URL('../fixtures/libraries/' + f, import.meta.url), 'utf8')))], [], f);
});

test('things that are not libraries are refused with the reason', () => {
  const cases = [[null, /not a SanctuaryCue library/], [[], /not a SanctuaryCue library/], [{}, /songs is not a list/], [{ songs: [], services: 'x' }, /services is not a list/],
    [{ songs: [1], services: [] }, /songs\[0\] is not an entry/], [{ songs: [{ title: 'x' }], services: [] }, /songs\[0\]\.id is missing/],
    [{ songs: [], services: [{ id: 'a', items: 'x' }] }, /items is not a list/], [{ songs: [], services: [{ id: 'a', items: [{ id: 'i' }] }] }, /not a schedule item/],
    [{ songs: [{ id: 's', text: 5 }], services: [] }, /text is not text/], [{ songs: [], services: [], media: [{}] }, /media\[0\]\.id is missing/],
    [{ songs: [], services: [], settings: [] }, /settings/], [{ songs: [], services: [], dbv: 99 }, /newer version/]];
  for (const [d, re] of cases) { const p = libraryProblems(d); assert.ok(p.length && re.test(p.join('; ')), JSON.stringify(d) + ' → ' + p.join('; ')); }
  const many = lib(); many.songs = Array.from({ length: 50 }, () => ({})); assert.ok(libraryProblems(many).length <= 8, 'problems are capped');
});

test('schedule files: the right shape passes, others are refused', () => {
  const ok = { format: 'sanctuarycue-schedule', version: 1, schedule: { name: 'Sunday', items: [{ id: 'i', type: 'song', songId: 's' }] }, songs: [{ id: 's', title: 'x' }], blobs: {} };
  assert.deepEqual([...scheduleFileProblems(ok)], []);
  for (const [m, re] of [[{}, /not a SanctuaryCue schedule/], [{ ...ok, version: 2 }, /newer version/], [{ ...ok, schedule: null }, /no schedule/],
    [{ ...ok, schedule: { items: 'x' } }, /items is not a list/], [{ ...ok, schedule: { items: [{}] } }, /has no type/], [{ ...ok, songs: [{ title: 'x' }] }, /songs\[0\]\.id/],
    [{ ...ok, schedule: { items: Array(5001).fill({ type: 'text' }) } }, /too many/], [{ ...ok, blobs: [] }, /blobs/]])
    assert.match(scheduleFileProblems(m).join('; '), re);
});

test('cleanJSON drops keys that could change prototypes, and refuses absurd nesting', () => {
  const o = cleanJSON(JSON.parse('{"a":1,"__proto__":{"polluted":true},"b":{"constructor":{"prototype":{"x":1}},"c":[{"__proto__":{"y":1}}]}}'));
  assert.equal(Object.getPrototypeOf(o) === null, false);
  assert.deepEqual(Object.keys(o), ['a', 'b']); assert.deepEqual(Object.keys(o.b), ['c']); assert.deepEqual(Object.keys(o.b.c[0]), []);
  assert.equal(({}).polluted, undefined);
  let deep = '1'; for (let i = 0; i < 60; i++) deep = '[' + deep + ']';
  assert.throws(() => cleanJSON(JSON.parse(deep)), /nested too deeply/);
});

test('library cross-checks: ids used twice, references to what is not there, unknown item kinds', () => {
  const c2 = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL('../../app/js/core/validate.js', import.meta.url), 'utf8') + '\n;globalThis.I = libraryIntegrity; globalThis.S = scheduleFileProblems;', c2);
  const d = { songs: [{ id: 's1', title: 'One', themeId: 'nope' }, { id: 's1', title: 'One again' }], themes: [{ id: 't1' }], media: [{ id: 'm1' }], audio: [], presentations: [],
    cameras: [{ id: 'c1' }], layouts: [], scenes: [{ id: 'sc', name: 'Gone', src: 'c9' }],
    services: [{ id: 'v', name: 'Sunday', items: [{ id: 'a', type: 'song', songId: 's2' }, { id: 'b', type: 'media', mediaId: 'm2' }, { id: 'c', type: 'hologram' },
      { id: 'd', type: 'playlist', mediaIds: ['m1', 'm3'] }, { id: 'e', type: 'text', themeId: 't1', bgMediaId: 'm1' }] }],
    settings: { defaultThemeId: 'missing', logoMediaId: 'm9', screens: { alt: { themeId: 't1' } } } };
  const r = c2.I(d);
  assert.deepEqual({ ...r.kinds }, { duplicate: 1, theme: 2, song: 1, media: 3, type: 1, scene: 1 });
  assert.equal(r.count, 9); assert.ok(r.list.some(x => /2 songs share the id “s1”/.test(x)) && r.list.some(x => /hologram/.test(x)));
  const many = { songs: [], services: [{ id: 'v', items: Array.from({ length: 50 }, (_, i) => ({ id: 'i' + i, type: 'song', songId: 'x' })) }] };
  assert.equal(c2.I(many).count, 50); assert.equal(c2.I(many).list.length, 12, 'the list is capped, the count is not');
  const sf = { format: 'sanctuarycue-schedule', version: 1, schedule: { items: [{ id: 'i', type: 'hologram' }] } };
  assert.match([...c2.S(sf)].join(), /kind of item this version doesn't know \(hologram\)/, 'schedule files with unknown kinds of item are refused');
});
