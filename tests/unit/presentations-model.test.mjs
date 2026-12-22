// Visual presentations (1.39): the deck model, limits, rich text, masters and placeholders, live slides, conversion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({ structuredClone, Date, Math, JSON });
const src = f => fs.readFileSync(new URL('../../app/js/' + f, import.meta.url), 'utf8');
vm.runInContext(['layouts/model.js', 'presentations/model.js'].map(src).join('\n') + `
;globalThis.M = {PD_LIMITS, PD_TYPES, PD_SCHEMA, PD_FORMAT, pdClean, pdCleanEl, pdCleanDoc, pdDocFromText, pdDocText, pdNewDeck, pdResolve, pdSlideText, pdLiveSlides,
  pdMediaIds, pdFonts, pdDuplicateSlides, pdMoveSlides, pdDeleteSlides, pdFromTextPres, pdFromPptPres, pdCleanEntry, pdTags, pdTrMs, pdTrMode, pdPrune,
  pdSlideFromMaster, pdAllIds, pdRecordProblem, pdSameDeck, pdCheckDecks, pdProblemText, mediaIdsIn, mediaRemap, pdAnimPlan, pdCleanAnim, pdCleanCrop, pdCleanAdj, pdCleanCells, pdCleanData, pdCleanParts, pdPartFrom, pdPartEls, pdChartText, pdTableText};`, ctx);
const M = ctx.M;
const plain = v => JSON.parse(JSON.stringify(v));
const deq = (a, b, m) => assert.deepEqual(plain(a), plain(b), ...(m ? [m] : []));
const deck = (slides, more = {}) => M.pdClean({ id: 'd1', title: 'T', canvas: { w: 1920, h: 1080 }, masters: [], slides, ...more });

test('every element type is cleaned with defaults; unknown types and fields are dropped', () => {
  assert.equal(Object.keys(M.PD_TYPES).length, 13);
  for (const t of Object.keys(M.PD_TYPES)) {
    const e = M.pdCleanEl({ type: t, x: 1, y: 2, w: 30, h: 40, evil: '<script>', onclick: 'x()', box: { size: 99999, evil: 1 } });
    assert.ok(e, t); assert.equal(e.evil, undefined); assert.equal(e.onclick, undefined);
    if (e.box) { assert.equal(e.box.size, 600); assert.equal(e.box.evil, undefined); }
  }
  for (const bad of [null, [], 'x', { type: 'script' }, { type: 'constructor' }, { type: '__proto__' }]) assert.equal(M.pdCleanEl(bad), null);
});

test('rich text is structured runs only: no HTML is kept or interpreted, styles are checked, limits hold', () => {
  const d = M.pdCleanDoc({ paras: [{ align: 'right', list: 'bullet', html: '<b>x</b>', runs: [
    { t: '<img src=x onerror=alert(1)>', b: true, color: 'red', size: 9999, font: 'Arial', onclick: 'y' },
    { t: 'same', b: true, size: 9999, font: 'Arial' }, { t: '\u0007bell\nline', i: 'yes' }, { t: '' }] }, 'junk', { list: 'roman', runs: 'no' }] });
  deq(d, { paras: [{ align: 'right', list: 'bullet', runs: [{ t: '<img src=x onerror=alert(1)>same', b: true, size: 600, font: 'Arial' }, { t: ' bell line' }] }, { runs: [] }] });
  // text is kept as text: drawing uses textContent, so the angle brackets are only characters
  const long = M.pdCleanDoc({ paras: Array.from({ length: 50 }, () => ({ runs: [{ t: 'x'.repeat(400) }] })) });
  assert.ok(M.pdDocText(long).replace(/\n/g, '').length <= M.PD_LIMITS.text);
  assert.ok(M.pdCleanDoc({ paras: Array.from({ length: 999 }, () => ({ runs: [{ t: 'a' }] })) }).paras.length <= M.PD_LIMITS.paras);
  assert.equal(M.pdDocText(M.pdDocFromText('one\ntwo\n\nfour')), 'one\ntwo\n\nfour');
  deq(M.pdCleanDoc(null), { paras: [{ runs: [] }] });
});

test('a deck: limits on slides, elements, masters; ids made unique; newer schema and other formats refused', () => {
  const many = M.pdClean({ slides: Array.from({ length: 600 }, () => ({ elements: Array.from({ length: 200 }, () => ({ type: 'shape' })) })), masters: Array.from({ length: 20 }, () => ({})) });
  assert.equal(many.slides.length, M.PD_LIMITS.slides); assert.equal(many.masters.length, M.PD_LIMITS.masters);
  assert.ok(many.slides.every(s => s.elements.length <= M.PD_LIMITS.elements));
  assert.equal(new Set(many.slides.map(s => s.id)).size, many.slides.length);
  const dup = M.pdClean({ slides: [{ id: 'saaaaaaa' }, { id: 'saaaaaaa' }, { id: 'BAD ID' }] });
  assert.equal(new Set(dup.slides.map(s => s.id)).size, 3); assert.equal(dup.slides[0].id, 'saaaaaaa');
  assert.equal(M.pdClean({ schema: 3, slides: [] }), null, 'made by a newer version');
  assert.equal(M.pdClean({ format: 'something-else' }), null);
  assert.equal(M.pdClean([]), null); assert.equal(M.pdClean('x'), null);
  assert.equal(M.pdClean({}).slides.length, 1, 'a deck always has a slide');
  const c = M.pdClean({ canvas: { w: 99999, h: 1 } }).canvas; assert.ok(c.w <= M.PD_LIMITS.canvasMax && c.h >= M.PD_LIMITS.canvasMin);
  for (const [w, h] of [[1920, 1080], [3840, 2160], [1280, 720], [1440, 1080], [1080, 1920], [2560, 1080]]) deq(M.pdClean({ canvas: { w, h } }).canvas, { w, h });
});

test('backgrounds: colour, gradients, transparent, picture, video, with fit and adjustments limited', () => {
  const s = k => deck([{ background: { kind: k, color: '#112233', color2: '#445566', angle: 999, mediaId: 'm1', fit: 'crop', dim: 5, blur: 500, brightness: 9, opacity: -1, loop: false, muted: false } }]).slides[0].background;
  for (const k of ['none', 'color', 'linear', 'radial', 'image', 'video']) assert.equal(s(k).kind, k);
  const b = s('video'); assert.equal(b.angle, 360); assert.equal(b.dim, 0.9); assert.equal(b.blur, 40); assert.equal(b.brightness, 2); assert.equal(b.opacity, 0);
  assert.equal(b.fit, 'crop'); assert.equal(b.loop, false); assert.equal(b.muted, false);
  assert.equal(s('javascript').kind, 'color');
  assert.equal(deck([{}]).slides[0].background, null, 'no background: the master’s');
});

test('masters and placeholders: the master’s look with the slide’s content and its own changes', () => {
  const d = M.pdNewDeck('d2', 'Sunday', { colors: ['#102030', '#eeeeee'] });
  const sl = d.slides[0]; const title = sl.elements.find(e => e.ph === 'title');
  assert.ok(title.ov && !('x' in title), 'a slide placeholder keeps only its content and changes');
  let r = M.pdResolve(d, sl); const rt = r.elements.find(e => e.ph === 'title');
  const mt = d.masters[0].elements.find(e => e.ph === 'title');
  assert.equal(rt.x, mt.x); assert.equal(rt.box.font, mt.box.font); assert.equal(M.pdDocText(rt.doc), 'Sunday');
  // change the master: the slide follows, except what the slide changed itself
  title.ov = { y: 700, box: { color: '#ff0000' } };
  mt.x = 333; mt.box.font = 'Verdana'; mt.box.color = '#00ff00';
  r = M.pdResolve(d, sl); const rt2 = r.elements.find(e => e.ph === 'title');
  assert.equal(rt2.x, 333); assert.equal(rt2.y, 700); assert.equal(rt2.box.font, 'Verdana'); assert.equal(rt2.box.color, '#ff0000');
  // the master's own elements are drawn under, locked; a master keeps one placeholder of each role
  const d3 = M.pdClean({ masters: [{ id: 'mmm11111', elements: [{ type: 'shape', id: 'ebar0000' }, { type: 'rich', ph: 'title' }, { type: 'rich', ph: 'title' }] }],
    slides: [{ masterId: 'mmm11111', elements: [{ type: 'shape' }] }] });
  assert.equal(d3.masters[0].elements.filter(e => e.ph === 'title').length, 1);
  const r3 = M.pdResolve(d3, d3.slides[0]); assert.equal(r3.elements[0].master, true); assert.equal(r3.elements[0].locked, true);
  assert.equal(d3.slides[0].masterId, 'mmm11111');
  assert.equal(M.pdClean({ slides: [{ masterId: 'nothere' }] }).slides[0].masterId, '', 'a master that is not there');
  // background: the slide's own, else the master's
  assert.equal(M.pdResolve(d, sl).background.kind, 'linear');
  sl.background = { kind: 'color', color: '#123456' }; assert.equal(M.pdResolve(d, sl).background.color, '#123456');
});

test('live slides: hidden slides skipped, stable ids, words in reading order, notes, timing and transitions', () => {
  const d = deck([
    { id: 'sone0000', title: 'Welcome', notes: 'Say hello', advance: { auto: 8 }, transition: { mode: 'slide-left', ms: 900 },
      elements: [{ type: 'rich', y: 500, doc: M.pdDocFromText('second') }, { type: 'rich', y: 100, doc: M.pdDocFromText('first') }, { type: 'shape' }] },
    { id: 'stwo0000', hidden: true, elements: [{ type: 'rich', doc: M.pdDocFromText('hidden') }] },
    { id: 'sthree00', elements: [{ type: 'scripture', doc: M.pdDocFromText('For God so loved'), ref: 'John 3:16' }] }], { defaults: { auto: 0, transition: { mode: 'dissolve', ms: 400 } } });
  const L = M.pdLiveSlides(d);
  deq(L.map(s => s.id), ['sone0000', 'sthree00']);
  assert.equal(L[0].text, 'first\nsecond'); assert.equal(L[0].notes, 'Say hello'); assert.equal(L[0].adv, 8); deq(L[0].tr, { mode: 'slide-left', ms: 900 });
  assert.equal(L[1].label, 'Slide 3'); deq(L[1].tr, { mode: 'dissolve', ms: 400 }); assert.equal(L[1].scripture, true);
  assert.ok(L[0].vis.elements.length === 3 && L[0].vis.canvas.w === 1920);
});

test('slide editing: duplicate, move (keeping ids), delete (a deck keeps one slide)', () => {
  const d = deck([{ id: 'saaaaaaa' }, { id: 'sbbbbbbb' }, { id: 'scccccccc' }]);
  const made = M.pdDuplicateSlides(d, ['saaaaaaa']); assert.equal(d.slides.length, 4); assert.equal(d.slides[1].id, made[0]); assert.notEqual(made[0], 'saaaaaaa');
  M.pdMoveSlides(d, ['scccccccc'], 0); assert.equal(d.slides[0].id, 'scccccccc');
  M.pdMoveSlides(d, ['saaaaaaa', 'sbbbbbbb'], 99); deq(d.slides.slice(-2).map(s => s.id), ['saaaaaaa', 'sbbbbbbb']);
  assert.equal(M.pdDeleteSlides(d, d.slides.map(s => s.id)), 4); assert.equal(d.slides.length, 1);
});

test('media and fonts a deck needs', () => {
  const d = deck([{ background: { kind: 'video', mediaId: 'mv1' }, elements: [{ type: 'image', mediaId: 'mi1' }, { type: 'rich', box: { font: 'Candara' }, doc: { paras: [{ runs: [{ t: 'x', font: 'Gabriola' }] }] } }] }],
    { masters: [{ id: 'mmm11111', background: { kind: 'image', mediaId: 'mb1' }, elements: [] }] });
  deq(M.pdMediaIds(d).sort(), ['mb1', 'mi1', 'mv1']);
  const f = M.pdFonts(d); assert.ok(f.includes('Candara') && f.includes('Gabriola'));
});

test('old presentations convert to a new visual deck; the original is not touched', () => {
  const p = { id: 'welcome', title: 'Welcome', text: '[Welcome]\nHello\n\nSecond', themeId: 'x' };
  const before = JSON.stringify(p);
  const d = M.pdFromTextPres(p, [{ label: 'Welcome', text: 'Hello' }, { label: 'Slide', text: 'Second' }], { font: 'Georgia', size: 90, color: '#fafafa', bold: true, upper: true, bg: { kind: 'color', color: '#202020' } }, 'newid1');
  assert.equal(JSON.stringify(p), before);
  assert.equal(d.slides.length, 2); assert.equal(d.title, 'Welcome (visual)'); assert.equal(d.slides[0].title, 'Welcome'); assert.equal(d.slides[1].title, '');
  const t = M.pdResolve(d, d.slides[0]).elements[0]; assert.equal(M.pdDocText(t.doc), 'Hello'); assert.equal(t.box.case, 'upper'); assert.equal(t.box.font, 'Georgia');
  const pp = { title: 'Deck', aspect: '4:3', pptx: { loop: true, mode: 'ppt', slides: [{ mediaId: 'p1', notes: 'n1', adv: 5 }, { mediaId: 'p2', notes: '', adv: 0 }] } };
  const d2 = M.pdFromPptPres(pp, 'newid2');
  assert.equal(d2.canvas.h, 1440); assert.equal(d2.defaults.end, 'loop'); assert.equal(d2.slides[0].notes, 'n1'); assert.equal(d2.slides[0].advance.auto, 5);
  assert.equal(d2.slides[1].advance, null); assert.equal(d2.slides[0].elements[0].mediaId, 'p1'); assert.equal(d2.slides[0].elements[0].type, 'image');
});

test('library entries, tags, transitions for the stage, versions kept, new slides on a master', () => {
  const e = M.pdCleanEntry({ id: 'p1', kind: 'x', title: '  Hi\u0007 ', rev: -3, slides: 1e9, canvas: { w: 5, h: 1e6 }, tags: ['a', 'a', '', 7, 'b'], folder: 'F', fav: 'yes', template: 1, usedAt: 'x', text: 'words', themeId: 3, evil: 1 });
  deq([e.kind, e.rev, e.fav, e.template, e.usedAt, e.text, e.themeId, e.tags], ['visual', 0, false, false, 0, '', '', ['a', 'b']]);
  assert.ok(e.canvas.w >= 160 && e.canvas.h <= 7680, JSON.stringify(e.canvas)); assert.equal(M.pdCleanEntry({ template: true, fav: true }).template, true);
  assert.equal(M.pdTags(Array.from({ length: 99 }, (_, i) => 't' + i)).length <= 20, true);
  deq([M.pdTrMs({ mode: 'cut', ms: 900 }), M.pdTrMs({ mode: 'fade', ms: 900 }), M.pdTrMs({ mode: 'fade', ms: 1e9 }) <= 10000, M.pdTrMs(null)], [0, 900, true, 0]);
  deq(['fade', 'cut', 'dissolve', 'slide-left', 'slide-up', 'nonsense'].map(m => M.pdTrMode({ mode: m })), ['', '', 'mix', 'slide-left', 'slide-up', '']);
  const keep = M.pdPrune([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 10); deq(keep.sort((a, b) => a - b), [1, 2]);
  const d = M.pdNewDeck('d', 'T'), m = d.masters[0], seen = M.pdAllIds(d), s = M.pdSlideFromMaster(d, m.id, seen);
  assert.equal(s.masterId, m.id); assert.ok(!seen.has(s.id) && s.elements.every(x => !seen.has(x.id)), 'new ids');
  deq(s.elements.map(x => x.ph).sort(), m.elements.filter(x => x.ph && ['rich', 'scripture', 'scriptureRef', 'image', 'video'].includes(x.type)).map(x => x.ph).sort());
});

test('1.39.2: a stored deck is whole, missing or damaged; a backup without a whole deck for every designed presentation says which', () => {
  const d = M.pdNewDeck('deck0001', 'A'), bad = plain(d); bad.slides = 'x'; const half = plain(d); half.slides.push(null);
  assert.equal(M.pdRecordProblem(d), ''); assert.equal(M.pdRecordProblem(undefined), 'missing'); assert.equal(M.pdRecordProblem(null), 'missing');
  for (const x of [bad, half, {}, 'x', { ...plain(d), slides: [] }, { ...plain(d), format: 'other' }, { ...plain(d), schema: 99 }]) assert.equal(M.pdRecordProblem(x), 'damaged', JSON.stringify(x).slice(0, 60));
  assert.ok(M.pdSameDeck(d, { ...plain(d), rev: 9, id: 'other001', modified: '2020' })); assert.ok(!M.pdSameDeck(d, { ...plain(d), title: 'B' })); assert.ok(!M.pdSameDeck(null, null));
  const e = id => ({ id, title: id.toUpperCase(), kind: 'visual' });
  const r = M.pdCheckDecks([e('aaaa'), e('bbbb'), e('cccc'), e('dddd'), { id: 'song', title: 'words only' }], { aaaa: { pub: d, draft: { deck: d, saved: 5 } }, bbbb: { pub: bad }, dddd: { pub: d, draft: { deck: bad } } });
  deq(r.good.map(x => [x.id, x.pub.id, !!x.draft]), [['aaaa', 'aaaa', true], ['dddd', 'dddd', false]]);
  deq(r.problems, [{ id: 'bbbb', title: 'BBBB', why: 'damaged' }, { id: 'cccc', title: 'CCCC', why: 'missing' }, { id: 'dddd', title: 'DDDD', why: 'damaged', draft: true }]);
  assert.equal(M.pdProblemText(r.problems, 2), '“BBBB” (damaged), “CCCC” (missing) and 1 more'); deq(M.pdCheckDecks([e('__proto__x')], null).problems.length, 1); deq(M.pdCheckDecks([e('constructor')], {}).problems[0].why, 'missing');
});
test('1.39.2: media ids are found and changed wherever they are, and nothing else is', () => {
  const o = { items: [{ mediaId: 'a', bgMediaId: 'b' }, { audioId: 'c', title: 'a' }], playlist: { mediaIds: ['a', 'd'] }, bg: { kind: 'image', mediaId: 'a' }, brand: { logoMediaId: 'e' }, id: 'a', mediaIdX: 'z', none: null, empty: { mediaId: '' } };
  deq([...M.mediaIdsIn(o)].sort(), ['a', 'b', 'c', 'd', 'e']);
  deq(M.mediaRemap(o, new Map([['a', 'N'], ['c', 'M']])), { items: [{ mediaId: 'N', bgMediaId: 'b' }, { audioId: 'M', title: 'a' }], playlist: { mediaIds: ['N', 'd'] }, bg: { kind: 'image', mediaId: 'N' }, brand: { logoMediaId: 'e' }, id: 'a', mediaIdX: 'z', none: null, empty: { mediaId: '' } });
});

// 1.44
test('1.44: a deck is schema 2 only when it uses something new, and what older decks have is unchanged', () => {
  const old = deck([{ elements: [{ type: 'rich', doc: M.pdDocFromText('Hi') }, { type: 'shape', shape: 'ellipse' }, { type: 'image', mediaId: 'm1' }] }]);
  assert.equal(old.schema, 1); for (const e of old.slides[0].elements) for (const k of ['anim', 'crop', 'adj']) assert.equal(k in e, false, k);
  for (const e of [{ type: 'table' }, { type: 'chart' }, { type: 'shape', shape: 'heart' }, { type: 'image', crop: { l: 10 } }, { type: 'image', adj: { gray: 1 } }, { type: 'rich', box: { fit: 'grow' } }, { type: 'rich', anim: { in: { kind: 'fade' } } }])
    assert.equal(deck([{ elements: [e] }]).schema, 2, JSON.stringify(e));
  assert.equal(deck([{ elements: [{ type: 'image', crop: { l: 0 }, adj: { brightness: 1 }, anim: { in: { kind: 'spin' } } }] }]).schema, 1, 'nothing that changes anything');
  const twice = deck([{ elements: [{ type: 'table', cells: [['a']] }] }]); deq(M.pdClean(plain(twice)), twice, 'cleaning again changes nothing');
});
test('1.44: movement: checked, in turn by order, together when the order is the same; a placeholder takes its master\'s unless the slide has its own; it can be switched off for a deck', () => {
  deq(M.pdCleanAnim({ in: { kind: 'slide', dir: 'sideways', ms: 1e9, delay: -5 }, out: { kind: 'evil' }, order: 999 }), { in: { kind: 'slide', dir: 'left', ms: 5000, delay: 0 }, order: 50 });
  for (const x of [null, 1, {}, { in: 'fade' }, { order: 2 }]) assert.equal(M.pdCleanAnim(x), null);
  const a = (id, order, ms, delay = 0) => ({ id, anim: { in: { kind: 'fade', ms, delay }, order } }), p = M.pdAnimPlan([a('c', 7, 100), a('a', 1, 500), a('b', 1, 200, 600), { id: 'x' }, { ...a('h', 1, 9000), hidden: true }]);
  deq(p.items.map(i => [i.id, i.delay]), [['a', 0], ['b', 600], ['c', 800]]); assert.equal(p.total, 900); deq(M.pdAnimPlan([a('a', 1, 500)], 'out'), { items: [], total: 0 });
  const m = { id: 'mmaster1', elements: [{ id: 'ephtitle', type: 'rich', ph: 'title', anim: { in: { kind: 'fade' }, order: 1 } }] }, mk = (e, more) => { const d = deck([{ masterId: 'mmaster1', elements: [{ type: 'rich', ph: 'title', doc: M.pdDocFromText('T'), ...e }] }], { masters: [m], ...more }); return M.pdResolve(d, d.slides[0]).elements[0].anim; };
  assert.equal(mk({}).in.kind, 'fade'); assert.equal(mk({ anim: { in: { kind: 'zoom' } } }).in.kind, 'zoom'); assert.equal(mk({ anim: {} }), undefined, 'none on this slide'); assert.equal(mk({}, { defaults: { noAnim: true } }), undefined);
});
test('1.44: crop, adjustments, tables and charts are checked and limited', () => {
  deq(M.pdCleanCrop({ l: 80, r: 80, t: -4, b: '10' }), { l: 80, t: 0, r: 15, b: 10 }); assert.equal(M.pdCleanCrop({ l: 'x' }), null);
  deq(M.pdCleanAdj({ brightness: 99, blur: 3, gray: 0, flipH: 'yes', flipV: true, url: 'x' }), { brightness: 2, blur: 3, flipV: true });
  deq(M.pdCleanCells([['a'], ['b', 5, null], 'no']), [['a', '', ''], ['b', '5', '']]); deq(M.pdCleanCells(null), [['']]);
  const big = M.pdCleanCells(Array.from({ length: 99 }, () => Array(99).fill('x'.repeat(999)))); deq([big.length, big[0].length, big[0][0].length], [30, 12, 300]);
  const c = M.pdCleanData({ labels: ['A', 'B'], series: [{ name: 'S', color: 'red', values: ['3', 'x', 9] }, null, { values: 'no' }] }); deq(c, { labels: ['A', 'B'], series: [{ name: 'S', color: '', values: [3, null] }, { name: '', color: '', values: [null, null] }] });
  const e = M.pdCleanEl({ type: 'chart', kind: 'evil', data: { labels: ['Jan', 'Feb'], series: [{ values: [1200, null] }] }, pre: '$', title: 'Giving' }); assert.equal(e.kind, 'column'); assert.equal(M.pdChartText(e), 'Giving\nJan: $1,200');
  const d = deck([{ elements: [{ type: 'table', y: 500, cells: [['Day', 'Time'], ['Sunday', '10 am']] }, { type: 'rich', y: 10, doc: M.pdDocFromText('This week') }] }]); assert.equal(M.pdSlideText(M.pdResolve(d, d.slides[0])), 'This week\nDay · Time\nSunday · 10 am', 'its words, for the remote and the words-only screens');
});
test('1.44: My elements: checked, kept from their own corner, and put on another slide size as one group with new ids', () => {
  assert.equal(M.pdCleanParts([null, { els: [] }, { els: [{ type: 'evil' }] }]).length, 0);
  const els = M.pdClean({ canvas: { w: 1920, h: 1080 }, slides: [{ elements: [{ id: 'eaaaaaaa', type: 'shape', x: 500, y: 300, w: 400, h: 200, strokeWidth: 10 }, { id: 'ebbbbbbb', type: 'rich', x: 520, y: 320, w: 360, h: 160, box: { size: 80 } }] }] }).slides[0].elements;
  const p = M.pdPartFrom(els, 'Name plate', new Set()); deq([p.w, p.h, p.els[1].x, p.els[1].y], [400, 200, 20, 20]); deq(M.pdCleanParts([p]), [p]);
  const same = M.pdPartEls(p, { w: 1920, h: 1080 }, new Set(['eaaaaaaa'])); assert.equal(same[0].w, 400); assert.equal(same[0].x, 760); assert.ok(same[0].group && same[0].group === same[1].group); assert.notEqual(same[0].id, 'eaaaaaaa');
  const small = M.pdPartEls(p, { w: 200, h: 200 }, new Set()); assert.equal(small[0].w, 180); assert.equal(small[1].box.size, 36);
  deq([...M.mediaIdsIn([{ els: [{ type: 'image', mediaId: 'pic1' }] }])], ['pic1'], 'its pictures are kept with the library');
});
