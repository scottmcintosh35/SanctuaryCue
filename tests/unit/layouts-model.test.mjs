// Screen layouts (1.38): the data model, limits, migration, templates, publishing, the public copy and files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({ structuredClone, Date, Math, JSON });
const src = f => fs.readFileSync(new URL('../../app/js/' + f, import.meta.url), 'utf8');
vm.runInContext(['core/validate.js', 'layouts/model.js', 'layouts/templates.js'].map(src).join('\n') + `
;globalThis.M = {SL_SCHEMA, SL_LIMITS, SL_TYPES, SL_KINDS, SL_TEMPLATES, slClean, slCleanEl, slCleanBody, slMigrate, slNormalize, slCreate, slDuplicate, slRename, slDelete,
  slEnsureDraft, slPublish, slDiscard, slRestoreVersion, slPublic, slPayload, slExportFile, slImportFile, slMissingMedia, slWorking, slUses, slTemplate, slPrivateType, libraryProblems};`, ctx);
const M = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v));
// (values made in the test's own context are compared as plain JSON)
const deq = (a, b, m) => assert.deepEqual(plain(a), plain(b), ...(m ? [m] : []));
const el = (type, more = {}) => ({ type, x: 10, y: 20, w: 300, h: 100, ...more });
const lay = (elements, more = {}) => M.slClean({ id: 'labc12345', name: 'Test', canvas: { w: 1920, h: 1080 }, elements, rev: 1, ...more });

test('the 21 element types, each cleaned with defaults; unknown types and fields are dropped', () => {
  assert.equal(Object.keys(M.SL_TYPES).length, 21);
  for (const t of Object.keys(M.SL_TYPES)) {
    const e = M.slCleanEl({ type: t, x: 5, y: 6, w: 70, h: 80, bogus: 1, style: { evil: '<script>', size: 9999 }, bind: { mediaId: 'm1', other: 'x' } });
    assert.ok(e, t); assert.equal(e.type, t); assert.equal(e.bogus, undefined, 'unknown field kept for ' + t);
    assert.equal(e.style.evil, undefined); if ('size' in e.style) assert.equal(e.style.size, 600, 'size capped for ' + t);
    assert.equal(e.bind.other, undefined);
  }
  assert.equal(M.slCleanEl({ type: 'script', x: 0 }), null);
  for (const t of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.equal(M.slCleanEl({ type: t }), null, t + ' is not an element type');   // 1.39
  assert.equal(M.slCleanEl(null), null); assert.equal(M.slCleanEl([1]), null);
});

test('limits: elements, per-type counts, sizes, positions, rotation, opacity, canvas', () => {
  const many = Array.from({ length: 400 }, () => el('shape'));
  assert.equal(M.slCleanBody({ elements: many }).elements.length, M.SL_LIMITS.elements);
  const cams = M.slCleanBody({ elements: Array.from({ length: 9 }, () => el('camera')) }).elements;
  assert.equal(cams.length, M.SL_LIMITS.perType.camera, 'at most 4 cameras');
  const e = M.slCleanEl({ type: 'text', x: -1e9, y: 1e9, w: 0, h: -5, rot: 9999, opacity: 7, bind: { text: 'x'.repeat(5000) } });
  assert.equal(e.x, -1920); assert.equal(e.y, 2160); assert.equal(e.w, 4); assert.equal(e.h, 4); assert.equal(e.rot, 360); assert.equal(e.opacity, 1);
  assert.equal(e.bind.text.length, M.SL_LIMITS.text);
  const b = M.slCleanBody({ canvas: { w: 99999, h: 3 } });
  deq(plain(b.canvas), { w: 7680, h: 1280 }, 'canvas within 160–7680 and 6:1');
  assert.ok(M.slCleanEl({ type: 'text', style: { minSize: 300, size: 100 } }).style.minSize <= 100, 'the smallest size is not above the largest');
});

test('schema: a layout is whitelisted, ids renewed when unusable, z equal to the order, groups of one dissolved', () => {
  const l = M.slClean({ id: 'BAD ID', name: ' A\u0007name ', schema: 1, canvas: { w: 1920, h: 1080 }, display: '\\\\.\\DISPLAY2', monitor: 12, elements: [el('text', { id: 'e1', group: 'gone' }), el('clock', { id: 'e1' }), el('shape', { group: 'g1' }), el('shape', { group: 'g1' })] });
  assert.match(l.id, /^l[a-z0-9]{8}$/); assert.equal(l.name, 'A name'); assert.equal(l.schema, M.SL_SCHEMA);
  assert.equal(l.display, undefined); assert.equal(l.monitor, undefined, 'no display data kept');
  assert.notEqual(l.elements[0].id, l.elements[1].id, 'duplicate element ids renewed');
  deq(l.elements.map(e => e.z), [0, 1, 2, 3]);
  assert.equal(l.elements[0].group, '', 'a group of one is no group'); assert.equal(l.elements[2].group, 'g1');
  deq(plain(M.slClean(plain(l))), plain(l), 'cleaning twice gives the same');
  assert.equal(M.slClean({ schema: 2, elements: [] }), null, 'a newer schema is not guessed at');
  assert.equal(M.slClean('x'), null);
});

test('migration: 1.37 Foldback boxes (schema 0) become elements; a layout without a schema is schema 1', () => {
  const m = M.slClean({ name: 'Old', boxes: [{ k: 'current', x: 1, y: 12, w: 98, h: 52, fs: 120 }, { k: 'notes', x: 0, y: 0, w: 50, h: 50 }, { k: 'info', x: 0, y: 0, w: 10, h: 10 }, { k: 'nope', x: 0, y: 0, w: 1, h: 1 }] });
  deq(m.elements.map(e => e.type), ['lyrics', 'sermonNotes', 'text']);
  deq([m.elements[0].x, m.elements[0].y, m.elements[0].w, m.elements[0].h], [19, 130, 1882, 562]);
  assert.equal(m.elements[0].style.size, 115); assert.equal(m.elements[2].bind.text, '{info}');
  deq(m.elements[1].outputs, ['confidence']); assert.equal(m.category, 'stage');
  assert.equal(M.slClean({ name: 'No schema', elements: [el('clock')] }).elements.length, 1);
});

test('private types only ever apply to confidence outputs, even when a file says otherwise', () => {
  for (const t of ['sermonNotes', 'stageMessage']) {
    assert.ok(M.slPrivateType(t));
    deq(plain(M.slCleanEl({ type: t, outputs: ['audience', 'stream'] }).outputs), ['confidence']);
  }
  assert.ok(!M.slPrivateType('lyrics') && !M.slPrivateType('chords') && !M.slPrivateType('nextSlide'));
});

test('the public copy: published only, per kind, no private elements outside confidence, no names or drafts', () => {
  const l = lay([el('lyrics'), el('sermonNotes'), el('stageMessage'), el('clock', { outputs: ['confidence'] }), el('shape', { hidden: true }), el('qr', { outputs: ['stream'] })]);
  l.draft = { ...M.slWorking(l), elements: [el('camera')] };
  const aud = M.slPublic(l, 'audience'), conf = M.slPublic(l, 'confidence'), str = M.slPublic(l, 'stream');
  deq(aud.elements.map(e => e.type), ['lyrics']);
  deq(conf.elements.map(e => e.type), ['lyrics', 'sermonNotes', 'stageMessage', 'clock']);
  deq(str.elements.map(e => e.type), ['lyrics', 'qr']);
  assert.ok(!JSON.stringify(aud).includes('camera'), 'the draft never reaches the screens');
  for (const k of ['name', 'draft', 'history', 'description']) assert.equal(aud[k], undefined, k);
  assert.equal(aud.elements[0].name, undefined);
  // malformed: an unknown kind is treated as an audience output
  deq(M.slPublic(l, 'whatever').elements.map(e => e.type), ['lyrics']);
});

test('payload: which output uses which layout; switched-off outputs and never-applied layouts get none', () => {
  const a = lay([el('lyrics'), el('sermonNotes')]), b = M.slClean({ ...lay([el('clock')]), id: 'lnew00001', rev: 0 });
  const find = id => [a, b].find(l => l.id === id);
  const outputs = [{ id: 'main', builtin: true }, { id: 'alt', builtin: true }, { id: 'fb1', builtin: true }, { id: 'fb2', builtin: true },
    { id: 'o1', kind: 'confidence', enabled: true, layoutId: a.id }, { id: 'o2', kind: 'audience', enabled: false, layoutId: a.id }, { id: 'o3', kind: 'stream', enabled: true, layoutId: b.id }];
  const screens = { output: { layoutId: a.id }, alt: { layoutId: 'missing' }, foldback: { layoutId: a.id }, foldback2: {} };
  const r = M.slPayload(outputs, screens, find);
  deq(plain(r.byOut), { main: `${a.id}.audience`, fb1: `${a.id}.confidence`, o1: `${a.id}.confidence` });
  deq(r.defs[`${a.id}.audience`].elements.map(e => e.type), ['lyrics']);
  deq(r.defs[`${a.id}.confidence`].elements.map(e => e.type), ['lyrics', 'sermonNotes']);
});

test('draft, publish, versions, discard: the screens get the published version only', () => {
  const l = lay([el('lyrics')]);
  const d = M.slEnsureDraft(l); d.elements.push(el('clock'));
  assert.equal(M.slPublic(l, 'audience').elements.length, 1, 'editing never changes what is live');
  assert.ok(M.slPublish(l)); assert.equal(l.rev, 2); assert.equal(l.draft, null); assert.equal(l.elements.length, 2); assert.equal(l.history.length, 1);
  M.slEnsureDraft(l).elements = []; M.slDiscard(l); assert.equal(l.elements.length, 2, 'discarding keeps the published version');
  assert.ok(M.slRestoreVersion(l, 1)); assert.equal(l.draft.elements.length, 1); assert.equal(l.elements.length, 2, 'restoring makes a draft');
  for (let i = 0; i < 9; i++) { M.slEnsureDraft(l); M.slPublish(l); }
  assert.equal(l.history.length, M.SL_LIMITS.history, 'at most 5 earlier versions');
  assert.equal(M.slPublish(l), false, 'nothing to publish');
});

test('the first Apply to Live keeps no empty earlier version', () => {
  const l = M.slCreate([], null, 'New'); M.slEnsureDraft(l).elements.push(el('clock'));
  assert.ok(M.slPublish(l)); assert.equal(l.rev, 1); deq(plain(l.history || []), []);
  M.slEnsureDraft(l); assert.ok(M.slPublish(l)); assert.equal(l.rev, 2); assert.equal(l.history.length, 1); assert.equal(l.history[0].rev, 1);
});

test('create, duplicate, rename, delete; names unique; a new layout starts as an unapplied draft', () => {
  let list = [];
  const a = M.slCreate(list, null, 'Sunday'); list.push(a);
  assert.equal(a.rev, 0); assert.ok(a.draft, 'starts as a draft');
  const b = M.slDuplicate(list, a); list.push(b); assert.equal(b.name, 'Sunday copy'); assert.notEqual(b.id, a.id);
  const c = M.slCreate(list, null, 'Sunday'); assert.equal(c.name, 'Sunday 2'); list.push(c);
  assert.equal(M.slRename(list, c, 'sunday copy'), 'sunday copy 2');
  list = M.slDelete(list, b.id); deq(list.map(l => l.id), [a.id, c.id]);
  const n = M.slNormalize([...list, { id: a.id, name: 'Sunday', elements: [] }, { builtin: true, id: 't-x', name: 'T', elements: [] }]);
  assert.equal(n.length, 3); assert.equal(new Set(n.map(l => l.id)).size, 3); assert.equal(new Set(n.map(l => l.name.toLowerCase())).size, 3);
  assert.ok(!n.some(l => l.builtin), 'a built-in template is never stored');
  assert.equal(M.slNormalize(Array.from({ length: 150 }, (_, i) => ({ name: 'L' + i, elements: [] }))).length, M.SL_LIMITS.layouts);
});

test('the 16 templates: original, valid, editable copies, at the right shapes', () => {
  const names = ['Classic Worship', 'Modern Worship', 'Scripture Focus', 'Minimalist Worship', 'Livestream Lower Third', 'Sermon Title', 'Pastor Confidence', 'Choir Monitor', 'Band Monitor',
    'Lobby Announcements', 'Nursery Display', 'Pre-service Countdown', 'Side-by-Side Camera and Lyrics', 'Full Camera Overlay', 'Vertical Display', 'Ultra-Wide Display'];
  deq(M.SL_TEMPLATES.map(t => t.name), names);
  for (const t of M.SL_TEMPLATES) {
    assert.ok(t.builtin && t.elements.length >= 1, t.name);
    deq(plain(M.slClean(plain(t))), plain(t), t.name + ' is already clean');
    const urls = JSON.stringify(t).match(/\bhttps?:\/\/[^"\s\\]+/g) || [];
    assert.ok(urls.every(u => new URL(u).hostname === 'example.org'), t.name + ' uses no outside assets: ' + urls.join(' '));
    assert.ok(t.elements.every(e => !e.bind.mediaId), t.name + ' uses no pictures');
    const copy = M.slCreate([], t); assert.ok(!copy.builtin); deq(copy.draft.elements.length, t.elements.length);
  }
  deq(plain(M.slTemplate('t-vertical-display').canvas), { w: 1080, h: 1920 });
  deq(plain(M.slTemplate('t-ultra-wide-display').canvas), { w: 3840, h: 1080 });
  assert.ok(M.slTemplate('t-pastor-confidence').elements.some(e => e.type === 'sermonNotes'));
  assert.ok(!M.slTemplate('t-choir-monitor').elements.some(e => M.slPrivateType(e.type)), 'the choir sees nothing private');
});

test('export and import: round trip, no display data, ids and names kept unique, media found by name', () => {
  const l = lay([el('image', { bind: { mediaId: 'm-old' } }), el('lyrics')], { name: 'Mine' });
  const file = M.slExportFile([l], [{ id: 'm-old', name: 'Logo.PNG', type: 'image', path: 'C:\\secret\\logo.png' }, { id: 'unused', name: 'x' }], '1.38.0');
  assert.equal(file.format, 'sanctuarycue-layouts'); assert.equal(file.version, 1); deq(plain(file.media), [{ id: 'm-old', name: 'Logo.PNG', type: 'image' }]);
  const text = JSON.stringify(file);
  assert.ok(!/display|monitor|secret/i.test(text), 'no display or computer data in the file');
  const r = M.slImportFile(text, [l], [{ id: 'm-new', name: 'logo.png', type: 'image' }]);
  deq(r.problems, []); assert.equal(r.layouts.length, 1);
  assert.notEqual(r.layouts[0].id, l.id, 'a clashing id is renewed'); assert.equal(r.layouts[0].name, 'Mine 2');
  assert.equal(r.layouts[0].elements[0].bind.mediaId, 'm-new', 'found by name'); deq(r.missing, []);
  const r2 = M.slImportFile(text, [], []); deq(plain(r2.missing), ['Logo.PNG'], 'missing media reported, layout kept');
  assert.equal(r2.layouts[0].rev, 0); deq(plain(r2.layouts[0].history), []);
});

test('import refuses malformed, oversized, newer and hostile files without importing anything', () => {
  const ok = JSON.stringify(M.slExportFile([lay([el('clock')])], [], '1.38.0'));
  const bad = [['not json {', /not readable/], ['[]', /not a SanctuaryCue layout file/], [JSON.stringify({ format: 'other' }), /not a SanctuaryCue layout file/],
    [JSON.stringify({ format: 'sanctuarycue-layouts', version: 9, layouts: [{}] }), /newer version/], [JSON.stringify({ format: 'sanctuarycue-layouts', version: 1, layouts: [] }), /no layouts/],
    [JSON.stringify({ format: 'sanctuarycue-layouts', version: 1, layouts: [{ schema: 7, elements: [] }] }), /none of its layouts/],
    ['x'.repeat(M.SL_LIMITS.fileBytes + 1), /too big/], ['['.repeat(60) + ']'.repeat(60), /nested too deeply|not a SanctuaryCue/],
    [JSON.stringify({ format: 'sanctuarycue-layouts', version: 1, layouts: Array.from({ length: 101 }, () => ({})) }), /too many/],
    [JSON.stringify({ format: 'sanctuarycue-layouts', version: 1, layouts: [{ id: 'x' }] }), /damaged/], [JSON.stringify({ format: 'sanctuarycue-layouts', version: 1, layouts: [null] }), /damaged/],
    [JSON.stringify({ format: 'sanctuarycue-layouts', version: 1, layouts: [{ elements: [] }, 'x'] }), /damaged/]];
  for (const [t, re] of bad) { const r = M.slImportFile(t, [], []); assert.equal(r.layouts.length, 0); assert.match(r.problems[0], re); }
  const proto = M.slImportFile(ok.replace('"layouts":[', '"__proto__":{"polluted":1},"layouts":['), [], []);
  assert.equal(proto.layouts.length, 1); assert.equal(({}).polluted, undefined, 'no prototype pollution');
  const full = Array.from({ length: M.SL_LIMITS.layouts }, (_, i) => ({ id: 'l' + String(i).padStart(8, '0') }));
  assert.match(M.slImportFile(ok, full, []).problems[0], /already has/);
});

test('library check: a backup with screen layouts is accepted; a damaged list is refused; missing media found', () => {
  const lib = { songs: [], services: [], screenLayouts: [lay([el('lyrics')])] };
  deq(M.libraryProblems(plain(lib)), []);
  assert.match(M.libraryProblems({ songs: [], services: [], screenLayouts: 'x' })[0], /screenLayouts is not a list/);
  deq(M.slMissingMedia(lay([el('video', { bind: { mediaId: 'gone' } })]), []), ['gone']);
  assert.ok(M.slUses(lay([el('camera')]), 'camera') && !M.slUses(lay([el('camera', { hidden: true })]), 'camera'));
});
