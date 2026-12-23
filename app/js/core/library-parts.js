"use strict";
/* --- The library as parts (1.46.1) -----------------------------------------------------------------------------------
   A big library (5,000 songs are about 6 MB of text) can't be written as a whole at every change: storing it holds up
   the console, the messages between windows and the cameras. So a save compares it, record by record, with the copy
   before, and stores only the records that changed, beside the stored library (data.js, ASIDE).
     lpSnap(d, prev)     a copy of the library as text, in parts: one text per song, medium, setting … A record that is as
                         it was shares its text with `prev`, so 40 undo steps cost little more than one library.
                         String(snap) is exactly JSON.stringify(d); snap.length its length.
     lpDelta(now, base)  what has to change in `base` to make it `now`, as JSON text ('' = nothing)
     lpApply(d, delta)   does that to a library that was read
   Plain functions over plain data: no storage, no page. */
const LP_REC = 'r', LP_LIST = 'l', LP_MAP = 'm', LP_VAL = 'v';
const lpPlain = v => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.toJSON !== 'function';
// a list whose every entry has an id of its own is compared by id, any other list by place
function lpIds(a){ const ids = new Array(a.length), seen = new Set(); for (let i = 0; i < a.length; i++) { const x = a[i], id = x && typeof x === 'object' && !Array.isArray(x) ? x.id : null; if (typeof id !== 'string' || seen.has(id)) return null; seen.add(id); ids[i] = id; } return ids; }
class LpSnap {
  constructor(keys, parts){ this.keys = keys; this.parts = parts; this.own = 0; let n = 2 + Math.max(0, keys.length - 1); for (const k of keys) n += JSON.stringify(k).length + 1 + parts.get(k).size; this.length = n; }
  toString(){ return '{' + this.keys.map(k => JSON.stringify(k) + ':' + lpText(this.parts.get(k))).join(',') + '}'; }
}
function lpText(p){ return p.t === LP_VAL ? p.js[0] : p.t === LP_MAP ? '{' + p.js.map((s, i) => JSON.stringify(p.ids[i]) + ':' + s).join(',') + '}' : '[' + p.js.join(',') + ']'; }
function lpPart(v, old, count){
  let t, ids = null, vals;
  if (Array.isArray(v)) { ids = lpIds(v); t = ids ? LP_REC : LP_LIST; vals = v; }
  else if (lpPlain(v)) { t = LP_MAP; ids = []; vals = []; for (const k of Object.keys(v)) { const x = v[k]; if (x === undefined || typeof x === 'function' || typeof x === 'symbol') continue; ids.push(k); vals.push(x); } }
  else { t = LP_VAL; vals = [v]; }
  const o = old && old.t === t ? old : null, js = new Array(vals.length); let same = !!o && o.js.length === js.length, at = null, p = 0, size = t === LP_VAL ? 0 : 2 + Math.max(0, js.length - 1);
  for (let i = 0; i < js.length; i++) {
    let s = JSON.stringify(vals[i]), was; if (s === undefined) s = 'null';
    if (o) {
      if (!ids) was = o.js[i];
      else if (o.ids[p] === ids[i]) was = o.js[p++];
      else { same = false; at ||= new Map(o.ids.map((id, n) => [id, n])); const n = at.get(ids[i]); if (n !== undefined) { was = o.js[n]; p = n + 1; } }
    }
    if (was === s) s = was; else { same = false; count.own += s.length; }
    js[i] = s; size += s.length; if (t === LP_MAP) size += JSON.stringify(ids[i]).length + 1;
  }
  return same ? o : {t, ids, js, size};
}
// only: the top-level parts that may have changed (the others are taken from `prev` without looking)
function lpSnap(d, prev = null, only = null){
  const keys = [], parts = new Map(), count = {own: 0}; let same = !!prev;
  for (const k of Object.keys(d)) { const v = d[k]; if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
    const old = prev && prev.parts.get(k), p = old && only && !only.includes(k) ? old : lpPart(v, old, count);
    if (p !== old) same = false; keys.push(k); parts.set(k, p); }
  if (same && keys.length === prev.keys.length && keys.every((k, i) => k === prev.keys[i])) return prev;
  const s = new LpSnap(keys, parts); s.own = count.own; return s;
}
function lpPartDelta(p, b){
  if (!b || b.t !== p.t || p.t === LP_VAL) return '{"v":' + lpText(p) + '}';
  if (p.t === LP_LIST) { let h = 0; while (h < p.js.length && h < b.js.length && p.js[h] === b.js[h]) h++; return `{"h":${h},"t":[${p.js.slice(h).join(',')}]}`; }
  const at = new Map(b.ids.map((id, n) => [id, n])), now = new Set(p.ids), set = [], gone = b.ids.filter(id => !now.has(id)), left = b.ids.filter(id => now.has(id)), added = [];
  p.ids.forEach((id, i) => { const n = at.get(id); if (n === undefined) added.push(id); if (n === undefined || b.js[n] !== p.js[i]) set.push(`[${JSON.stringify(id)},${p.js[i]}]`); });
  const order = left.concat(added), moved = order.some((id, i) => id !== p.ids[i]);
  return `{"${p.t}":[${set.join(',')}]${gone.length ? ',"x":' + JSON.stringify(gone) : ''}${moved ? ',"o":' + JSON.stringify(p.ids) : ''}}`;
}
function lpDelta(now, base){
  if (now === base) return '';
  const out = []; for (const k of now.keys) { const p = now.parts.get(k), b = base.parts.get(k); if (p !== b) out.push(`[${JSON.stringify(k)},${lpPartDelta(p, b)}]`); }
  const gone = base.keys.filter(k => !now.parts.has(k)); return out.length || gone.length ? `{"set":[${out.join(',')}],"gone":${JSON.stringify(gone)}}` : '';
}
const lpPut = (o, k, v) => Object.defineProperty(o, k, {value: v, writable: true, enumerable: true, configurable: true});
// An error means the delta doesn't belong to this library; then `d` is not to be used.
function lpApply(d, delta){
  for (const k of delta.gone) delete d[k];
  for (const [k, x] of delta.set) {
    if ('v' in x) { lpPut(d, k, x.v); continue; }
    if ('h' in x) { if (!Array.isArray(d[k]) || d[k].length < x.h) throw new Error('the changes do not fit the list ' + k); lpPut(d, k, d[k].slice(0, x.h).concat(x.t)); continue; }
    const list = 'r' in x, set = x.r || x.m; if (!set || !d[k] || Array.isArray(d[k]) !== list) throw new Error('the changes do not fit ' + k);
    const m = new Map(list ? d[k].map(r => [r.id, r]) : Object.entries(d[k])); for (const id of x.x || []) m.delete(id); for (const [id, v] of set) m.set(id, v);
    const ids = x.o || [...m.keys()]; if (ids.some(id => !m.has(id))) throw new Error('the changes do not fit the order of ' + k);
    if (list) lpPut(d, k, ids.map(id => m.get(id))); else { const o = {}; for (const id of ids) lpPut(o, id, m.get(id)); lpPut(d, k, o); }
  }
  return d;
}
