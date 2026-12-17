// "Restart and install": SanctuaryCue closes the usual way first; the installer starts only when it has closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createInstaller } = require('../../desktop/update-install.js');

const setup = (hasWin = true) => {
  const app = new EventEmitter(), order = [], logs = [];
  app.quit = () => order.push('quit');
  const updater = { install: (silent, runAfter) => order.push(`install ${silent} ${runAfter}`) };
  const inst = createInstaller({ app, log: (l, m) => logs.push(m), getUpdater: () => updater, closeMain: () => { order.push('close console'); return hasWin; } });
  return { app, order, logs, inst };
};

test('the console closes first (its last backup); the installer starts only at will-quit, then runs SanctuaryCue again', () => {
  const { app, order, inst } = setup();
  assert.equal(inst.request('1.36.0'), true);
  assert.deepEqual(order, ['close console'], 'nothing installed while the console makes its backup and recordings finish');
  app.emit('before-quit'); assert.deepEqual(order, ['close console']);
  app.emit('will-quit');
  assert.deepEqual(order, ['close console', 'install true true'], 'silently, and SanctuaryCue starts again after');
});

test('asked twice: one close, one install; without a console window it quits the usual way', () => {
  const a = setup(); a.inst.request('1.36.0'); assert.equal(a.inst.request('1.36.0'), false); a.app.emit('will-quit');
  assert.deepEqual(a.order, ['close console', 'install true true']);
  const b = setup(false); b.inst.request('1.36.0'); assert.deepEqual(b.order, ['close console', 'quit']);
});

test('an ordinary close does not install from here (electron-updater installs on quit by itself, without restarting)', () => {
  const { app, order } = setup(); app.emit('will-quit'); assert.deepEqual(order, []);
});

test('an installer that cannot start is logged, and closing goes on', () => {
  const app = new EventEmitter(), logs = []; app.quit = () => {};
  const inst = createInstaller({ app, log: (l, m) => logs.push(l + ' ' + m), getUpdater: () => ({ install: () => { throw new Error('no installer'); } }), closeMain: () => true });
  inst.request('1.36.0'); assert.doesNotThrow(() => app.emit('will-quit'));
  assert.ok(logs.some(l => /^error update: could not start the installer: no installer/.test(l)));
});
