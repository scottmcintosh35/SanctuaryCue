"use strict";
/* ------------------------------------------------------------------ */
/* Checking files from outside before they touch the library: backups  */
/* being restored and schedule files (.sancue) being opened. A file    */
/* that doesn't have the shape SanctuaryCue writes is refused with the */
/* first few problems, instead of half-loading. (No DOM here: the      */
/* tests run it on its own.)                                           */
/* ------------------------------------------------------------------ */
const DB_VERSION = 1;   // the library's format; migrate() brings older ones up to it
const SCHEDULE_FILE_VERSION = 1;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isIdStr = v => typeof v === 'string' && v.length > 0 && v.length <= 200;
// A copy of parsed JSON without keys that could change an object's prototype when merged (__proto__, constructor,
// prototype), and not deeper than 40 levels.
function cleanJSON(v, depth = 0){
  if (depth > 40) throw new Error('nested too deeply');
  if (Array.isArray(v)) return v.map(x => cleanJSON(x, depth + 1));
  if (!v || typeof v !== 'object') return v;
  const o = {};
  for (const k of Object.keys(v)) if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = cleanJSON(v[k], depth + 1);
  return o;
}
// Checks a list: `need` says what each entry must have.
function listProblems(out, d, key, {required = false, max = 200000, need = {}} = {}){
  const a = d[key];
  if (a === undefined && !required) return;
  if (!Array.isArray(a)) { out.push(`${key} is not a list`); return; }
  if (a.length > max) { out.push(`${key} has too many entries (${a.length})`); return; }
  for (let i = 0; i < a.length && out.length < 8; i++) {
    const x = a[i];
    if (!isObj(x)) { out.push(`${key}[${i}] is not an entry`); continue; }
    for (const [f, kind] of Object.entries(need)) {
      const v = x[f];
      if (kind === 'id' && !isIdStr(v)) out.push(`${key}[${i}].${f} is missing`);
      else if (kind === 'text?' && v !== undefined && v !== null && typeof v !== 'string') out.push(`${key}[${i}].${f} is not text`);
      else if (kind === 'list' && !Array.isArray(v)) out.push(`${key}[${i}].${f} is not a list`);
    }
  }
}
// A whole library (a backup, or what is stored). Returns a list of problems; empty means it can be used.
function libraryProblems(d){
  if (!isObj(d)) return ['it is not a SanctuaryCue library'];
  const out = [];
  if (typeof d.dbv === 'number' && d.dbv > DB_VERSION) out.push('it was made by a newer version of SanctuaryCue');
  listProblems(out, d, 'songs', {required: true, need: {id: 'id', title: 'text?', text: 'text?'}});
  listProblems(out, d, 'services', {required: true, need: {id: 'id', name: 'text?', items: 'list'}});
  if (Array.isArray(d.services)) d.services.forEach((s, i) => { if (isObj(s) && Array.isArray(s.items)) s.items.forEach((it, j) => {
    if (out.length < 8 && (!isObj(it) || !isIdStr(it.id) || typeof it.type !== 'string')) out.push(`services[${i}].items[${j}] is not a schedule item`); }); });
  for (const k of ['themes', 'media', 'audio', 'presentations', 'bibles', 'youtube', 'designs', 'cameras', 'layouts', 'scenes', 'svcTemplates']) listProblems(out, d, k, {need: {id: 'id'}});
  if (d.ccliLog !== undefined && !Array.isArray(d.ccliLog)) out.push('ccliLog is not a list');
  if (d.settings !== undefined && !isObj(d.settings)) out.push('settings is not a set of settings');
  return out.slice(0, 8);
}
// The manifest inside a schedule file (schedule.json).
function scheduleFileProblems(m){
  if (!isObj(m) || m.format !== 'sanctuarycue-schedule') return ['it is not a SanctuaryCue schedule file'];
  if (typeof m.version === 'number' && m.version > SCHEDULE_FILE_VERSION) return ['it was saved by a newer version of SanctuaryCue'];
  const out = [];
  if (!isObj(m.schedule)) return ['it has no schedule in it'];
  if (m.schedule.name !== undefined && typeof m.schedule.name !== 'string') out.push('the schedule name is not text');
  listProblems(out, m.schedule, 'items', {required: true, max: 5000, need: {}});
  if (Array.isArray(m.schedule.items)) m.schedule.items.forEach((it, j) => { if (out.length < 8 && isObj(it) && typeof it.type !== 'string') out.push(`items[${j}] has no type`); });
  for (const k of ['songs', 'presentations', 'themes', 'youtube', 'media', 'audio']) listProblems(out, m, k, {need: {id: 'id'}});
  if (m.blobs !== undefined && !isObj(m.blobs)) out.push('blobs is not a list of files');
  return out.slice(0, 8);
}
