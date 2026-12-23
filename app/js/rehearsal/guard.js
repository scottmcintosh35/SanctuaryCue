"use strict";
/* --- the rehearsal window's walls (1.43). Loaded first, before anything that could reach out. -------------------------
   The rehearsal is the whole console in a window of its own (index.html?view=rehearse, made by the main process with a
   preload that has next to nothing in it: preload-rehearsal.js), with its own live state. Nothing from it may reach the
   screens, the livestream, OBS or the library. So what a page can reach out with is replaced here, once, for every part of
   the console, instead of asking each part to remember:
     storage      reads the library; writes stay in this window's memory; the OBS password and what the console was showing
                  can't be seen
     IndexedDB    can only be read
     channels     only 'sanctuary-rehearsal' (to the console); never 'sanctuary-live' (the screens)
     windows      none open
     WebSocket    refused, until the operator switches on "Switch OBS for real"
   The main process keeps it from the rest: its role ('rehearsal') may use only the log, fonts, displays and network
   cameras, and it can't open a window (desktop/windows.js). In every other window this file does nothing. --- */
const REHEARSAL = location.protocol === 'file:' && new URLSearchParams(location.search).get('view') === 'rehearse';
const RH = {obsReal: false, scenes: null, log: [], onlog: null, password: () => ''};
// what would have happened, or went wrong: kind 'sim' (simulated), 'do' (happened, in this window only), 'real', 'bad'
function rhLog(kind, text){ if (!REHEARSAL) return; RH.log.push({t: Date.now(), kind, text: String(text).slice(0, 300)}); if (RH.log.length > 1000) RH.log.shift(); if (RH.onlog) RH.onlog(); }
if (REHEARSAL) {
  const proto = Storage.prototype, real = {get: proto.getItem, key: proto.key}, over = new Map(), HIDE = ['sanctuary-recover', 'sanctuary-obs-pw'], store = window.localStorage;
  proto.getItem = function(k){ k = String(k); return over.has(k) ? over.get(k) : HIDE.includes(k) ? null : real.get.call(this, k); };
  proto.setItem = function(k, v){ k = String(k); if (k !== 'sanctuary-db') over.set(k, String(v)); };   // the library: what changes here is gone with the window
  proto.removeItem = function(k){ over.set(String(k), null); };
  proto.clear = function(){ for (let i = 0; i < this.length; i++) over.set(real.key.call(this, i), null); };
  RH.password = () => RH.obsReal ? real.get.call(store, 'sanctuary-obs-pw') || '' : '';
  const no = what => new DOMException(`Rehearsal: ${what}`, 'ReadOnlyError'), tx = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function(names, mode, o){ if (mode && mode !== 'readonly') throw no('nothing is stored'); return tx.call(this, names, 'readonly', o); };
  IDBFactory.prototype.deleteDatabase = () => { throw no('nothing is deleted'); };
  const BC = window.BroadcastChannel;
  window.BroadcastChannel = class { constructor(name){ if (name === 'sanctuary-rehearsal') return new BC(name); this.name = name; this.onmessage = null; } postMessage(){} close(){} addEventListener(){} removeEventListener(){} };
  window.open = () => { rhLog('sim', 'A window or screen would have opened'); return null; };
  const WS = window.WebSocket;
  window.WebSocket = class { constructor(url, p){ if (!RH.obsReal) throw new Error('Rehearsal: OBS is simulated'); return p === undefined ? new WS(url) : new WS(url, p); } };
  document.documentElement.classList.add('rehearse');
}
// The console's bridge to the shell, as this window has it: the few harmless parts, and a recording that only says so.
const rhHost = () => { const h = window.sanctuaryHost || {}, rec = {on: false}; return {...h,
  recStart: () => { rhLog('sim', 'A recording would have started'); rec.on = true; rec.since = Date.now(); return Promise.resolve({...rec, note: ''}); }, recStop: () => { if (rec.on) rhLog('sim', 'The recording would have stopped'); rec.on = false; return Promise.resolve({...rec}); }, recState: () => Promise.resolve({...rec}), onRec(){}}; };
