// The volunteer workspace (app/js/volunteer/model.js), 1.45: what is stored, what may be done, and correcting words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app = f => fs.readFileSync(new URL('../../app/js/' + f, import.meta.url), 'utf8');
const basics = app('core/basics.js'), pick = re => re.exec(basics)[0], ctx = vm.createContext({});
vm.runInContext(pick(/const CHORD_RE = .*;/) + pick(/const stripChords = .*;/) + app('volunteer/model.js') + ';globalThis.T = {volClean, volAllowed, volQuickName, volQuickReady, volFixLine, volFixText, trainClean, VOL_PERM_KEYS, VOL_QUICK, stripChords};', ctx);
const T = ctx.T, plain = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));

test('volunteer settings are checked, and clean twice is the same', () => {
  assert.equal(T.volClean(undefined), null); assert.equal(T.volClean('x'), null);
  const old = plain(T.volClean(undefined, { old: true })); assert.equal(old.view, 'classic'); assert.equal(old.perms.setup, true);
  const v = plain(T.volClean({ view: 'huge', perms: { audio: false, words: 'yes', evil: true }, call: ' Sam\u0000 ', extra: 1, quick: [{ id: 'a', a: 'msg', name: 'Car\nlights', text: 'x'.repeat(500), secs: 99999, evil: 1 }, { id: 'a', a: 'timer', mins: -4 }, { a: 'constructor' }, { a: 'nope' }, null, ...Array(20).fill({ a: 'black' }), ...Array(20).fill({ a: 'notes' })] }));
  assert.deepEqual(v.perms, { audio: false }); assert.equal(v.view, 'simple'); assert.equal(v.call, 'Sam'); assert.equal(v.quick.length, 8); assert.equal(new Set(v.quick.map(q => q.id)).size, 8);
  assert.deepEqual(v.quick[0], { id: 'a', a: 'msg', name: 'Car lights', text: 'x'.repeat(200), secs: 600 }); assert.equal(v.quick[1].mins, 5); assert.deepEqual(plain(T.volClean(v)), v);
});
test('permissions: what volunteer mode always allowed stays allowed, new rights start switched off', () => {
  const v = T.volClean({}); for (const k of ['screens', 'schedule', 'audio', 'alert', 'lt', 'ticker', 'stage', 'notes', 'timer', 'strm', 'cam', 'check']) assert.equal(T.volAllowed(v, k), true, k);
  for (const k of ['setup', 'order', 'words', 'nonsense', '__proto__']) assert.equal(T.volAllowed(v, k), false, k);
  assert.equal(T.volAllowed(T.volClean({ perms: { timer: false, order: true } }), 'timer'), false); assert.equal(T.volAllowed(T.volClean({ perms: { order: true } }), 'order'), true);
});
test('buttons: a name from what they do, and only complete ones are ready', () => {
  const q = l => T.volClean({ quick: l }).quick, look = { audio: id => id === 'a1' ? 'Prelude' : undefined };
  const l = q([{ a: 'audio', audioId: 'a1' }, { a: 'audio', audioId: 'gone' }, { a: 'timer', mins: 7 }, { a: 'msg', text: 'Move the car' }, { a: 'lt', l1: '', l2: '' }, { a: 'ticker', name: 'News' }, { a: 'obs' }]);
  assert.deepEqual([...l].map(x => T.volQuickName(x, look)), ['Prelude', 'Play audio', 'Timer 7 min', 'Move the car', 'Lower third', 'News', 'OBS scene']);
  assert.deepEqual([...l].map(x => T.volQuickReady(x)), [true, true, true, true, false, true, false]);
});
test('correcting a word keeps the chords, wherever they are', () => {
  const fix = (raw, now) => T.volFixLine(raw, T.stripChords(raw), now);
  assert.equal(fix('Amazing [G]grase how [C]sweet', 'Amazing grace how sweet'), 'Amazing [G]grace how [C]sweet');
  assert.equal(fix('Amaz[G]ing grace', 'Amazing Grace'), 'Amaz[G]ing Grace'); assert.equal(fix('  two  spaces', 'two places'), '  two  places');
  assert.equal(fix('gr[D]aec', 'grace'), 'gr[D]ace'); assert.equal(fix('one', 'one two'), 'one two'); assert.equal(fix('[G]one', 'the one'), 'the [G]one'.replace('the [G]one', fix('[G]one', 'the one')));
  assert.equal(T.stripChords(fix('[G]one', 'the one')), 'the one'); assert.equal(T.volFixLine('abc', 'xyz', 'q'), null);
  // whatever is typed, the words come out as typed and no chord is lost
  const lines = ['[G]Praise God from [D/F#]whom all bless[Em7]ings flow', 'Holy  holy [A]holy', '[C]', 'Lord [G][C]of all'], words = ['Praise', 'God', 'x', 'flow!', 'holy,', '—', 'é'];
  for (const raw of lines) for (let k = 0; k < 40; k++) { const was = T.stripChords(raw); if (!was) continue; const w = was.split(' '); w[(k * 7) % w.length] = words[k % words.length]; if (k % 3 === 0) w.splice(k % w.length, 1); const now = w.join(' '); if (!now) continue; const r = T.volFixLine(raw, was, now); assert.equal(T.stripChords(r), now, raw + ' → ' + now); assert.equal((r.match(/\[[^\]]+\]/g) || []).length, raw.match(/\[[^\]]+\]/g).length, r); }
});
test('a line that comes back is corrected everywhere; labels and other lines stay', () => {
  const text = '[Chorus]\nHow graet thou art\n\n[Verse 1]\nO Lord my God\n\n[Chorus]\nHow [G]graet thou art';
  const r = plain(T.volFixText(text, ['How graet thou art', 'same'], ['How great thou art', 'same'])); assert.equal(r.n, 2); assert.deepEqual(r.miss, []); assert.equal(r.text, text.replaceAll('graet', 'great'));
  assert.deepEqual(plain(T.volFixText('a\nb', ['c'], ['d'])), { text: 'a\nb', n: 0, miss: ['c'] });
});
test('what was practised: only known shapes', () => {
  assert.deepEqual(plain(T.trainClean({ start: '2026-12-22', 'bad key': '2026-12-22', next: 'yes', x: 3 })), { start: '2026-12-22' }); assert.deepEqual(plain(T.trainClean([1])), {}); assert.deepEqual(plain(T.trainClean(null)), {});
});
