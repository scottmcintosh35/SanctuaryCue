// Where each screen goes when displays come and go (desktop/display-plan.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { targetFor, planScreen, windowBounds } = require('../../desktop/display-plan.js');

const D = (id, x, w = 1920, h = 1080) => ({ id, bounds: { x, y: 0, width: w, height: h } });
const main = D(1, 0), proj = D(2, 1920), tv = D(3, 3840, 3840, 2160);
const cfg = (o = {}) => ({ output: { display: 'auto' }, alt: { enabled: false, display: 'auto' }, foldback: { enabled: false, display: 'auto' }, foldback2: { enabled: false, display: 'auto' }, ...o });

test('auto: screens take the external displays in order, never the operator monitor', () => {
  const c = cfg({ alt: { enabled: true, display: 'auto' } });
  assert.equal(targetFor('output', c, [main, proj, tv], 1).id, 2);
  assert.equal(targetFor('alt', c, [main, proj, tv], 1).id, 3);
  assert.equal(targetFor('output', c, [main], 1), null, 'only the operator monitor: a window');
  assert.equal(targetFor('alt', c, [main, proj], 1), null, 'nothing left for the Alternate output');
});

test('a chosen display is used while it is connected; a screen chosen elsewhere is skipped by auto', () => {
  const c = cfg({ output: { display: '3' }, alt: { enabled: true, display: 'auto' } });
  assert.equal(targetFor('output', c, [main, proj, tv], 1).id, 3);
  assert.equal(targetFor('alt', c, [main, proj, tv], 1).id, 2);
  assert.equal(targetFor('output', c, [main, proj], 1), null, 'its display unplugged');
  assert.equal(targetFor('output', cfg({ output: { display: 'window' } }), [main, proj], 1), null);
});

test('the projector is unplugged: a full-screen Output that Windows moved onto the console becomes a window', () => {
  const now = { bounds: { ...main.bounds }, fullScreen: true };
  assert.deepEqual(planScreen('output', now, cfg(), [main], 1), { action: 'window', reason: 'its display is not connected' });
  const b = windowBounds([main], 1);
  assert.deepEqual(b, { x: 480, y: 270, width: 960, height: 540 });
});

test('the projector comes back, or changes resolution: the Output goes back full screen on it', () => {
  assert.deepEqual(planScreen('output', { bounds: { x: 480, y: 270, width: 960, height: 540 }, fullScreen: false }, cfg(), [main, proj], 1), { action: 'fullscreen', display: proj });
  assert.deepEqual(planScreen('output', { bounds: { ...proj.bounds }, fullScreen: true }, cfg(), [main, proj], 1), { action: 'keep' });
  const proj4k = D(2, 1920, 3840, 2160);
  assert.equal(planScreen('output', { bounds: { ...proj.bounds }, fullScreen: true }, cfg(), [main, proj4k], 1).action, 'fullscreen');
});

test('display numbers change after waking up: the screen follows its display, a windowed screen stays a window', () => {
  const swapped = [D(1, 0), D(5, 1920)];   // the projector came back with another id
  assert.equal(planScreen('output', { bounds: { ...proj.bounds }, fullScreen: true }, cfg(), swapped, 1).action, 'keep', 'auto: same place, kept');
  assert.equal(planScreen('output', { bounds: { x: 10, y: 10, width: 960, height: 540 }, fullScreen: false }, cfg({ output: { display: 'window' } }), [main, proj], 1).action, 'keep');
});
