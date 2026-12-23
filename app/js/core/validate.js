"use strict";
/* ------------------------------------------------------------------ */
/* Checking files from outside before they touch the library: backups  */
/* being restored and schedule files (.sancue) being opened. A file    */
/* that doesn't have the shape SanctuaryCue writes is refused with the */
/* first few problems, instead of half-loading. (No DOM here: the      */
/* tests run it on its own.)                                           */
/* ------------------------------------------------------------------ */
const DB_VERSION = 1;   // the library's format; migrate() brings older ones up to it
// Largest files read whole when importing (pictures, videos and audio are stored as they are and have no limit here).
const LIB_WARN_BYTES = 7 * 1048576;   // Diagnostics and the Sunday check warn above this (the browser's storage holds about 10 MB)
const IMPORT_MAX = {json: 100 * 1048576, xml: 100 * 1048576, text: 5 * 1048576};
const SCHEDULE_FILE_VERSION = 1;
// The kinds of schedule item this version can show.
const ITEM_TYPES = ['song', 'presentation', 'scripture', 'text', 'media', 'playlist', 'youtube', 'header', 'countdown', 'audio'];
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
  for (const k of ['themes', 'media', 'audio', 'presentations', 'bibles', 'youtube', 'designs', 'cameras', 'layouts', 'scenes', 'svcTemplates', 'sgSpeakers', 'sgPresets', 'pdParts']) listProblems(out, d, k, {need: {id: 'id'}});
  listProblems(out, d, 'screenLayouts', {max: 1000, need: {id: 'id', name: 'text?', elements: 'list'}});   // 1.38
  if (d.ccliLog !== undefined && !Array.isArray(d.ccliLog)) out.push('ccliLog is not a list');
  if (d.settings !== undefined && !isObj(d.settings)) out.push('settings is not a set of settings');
  return out.slice(0, 8);
}
// Things in a library that don't add up, without stopping it being used: ids used twice, schedule items, songs,
// scenes and settings pointing at songs, media, themes, cameras that aren't there, and item kinds this version doesn't
// know. `extra` adds what a schedule file brings with it. Returns {count, list (the first 12, in words), kinds}.
function libraryIntegrity(d, extra = {}, most = 12){
  const list = [], kinds = {}; let count = 0;
  const add = (kind, text) => { count++; kinds[kind] = (kinds[kind] || 0) + 1; if (list.length < most) list.push(text); };
  if (!isObj(d)) return {count: 0, list, kinds};
  const arr = k => [...(Array.isArray(d[k]) ? d[k] : []), ...(Array.isArray(extra[k]) ? extra[k] : [])].filter(isObj);
  const ids = k => new Set(arr(k).map(x => x.id));
  for (const k of ['songs', 'services', 'themes', 'media', 'audio', 'presentations', 'bibles', 'youtube', 'cameras', 'layouts', 'scenes', 'svcTemplates', 'screenLayouts']) {
    const seen = new Map();
    for (const x of Array.isArray(d[k]) ? d[k] : []) if (isObj(x) && isIdStr(x.id)) seen.set(x.id, (seen.get(x.id) || 0) + 1);
    for (const [id, n] of seen) if (n > 1) add('duplicate', `${n} ${k} share the id “${id.slice(0, 40)}”`);
  }
  const songs = ids('songs'), media = ids('media'), audio = ids('audio'), pres = ids('presentations'), themes = ids('themes'), yt = ids('youtube'), cams = ids('cameras'), layouts = ids('layouts');
  const theme = (id, where) => { if (id && typeof id === 'string' && !themes.has(id)) add('theme', `${where} uses a theme that isn't there`); };
  const svcs = [...arr('services'), ...(isObj(extra.schedule) ? [extra.schedule] : [])];
  for (const s of svcs) {
    const name = `“${String(s.name || 'a schedule').slice(0, 40)}”`;
    (Array.isArray(s.items) ? s.items : []).forEach((it, j) => {
      if (!isObj(it)) return;
      const at = `${name}, item ${j + 1}`;
      if (!ITEM_TYPES.includes(it.type)) { add('type', `${at} is a kind of item this version doesn't know (${String(it.type).slice(0, 30)})`); return; }
      if (it.type === 'song' && !songs.has(it.songId)) add('song', `${at} is a song that isn't in the library`);
      if (it.type === 'presentation' && !pres.has(it.presId)) add('presentation', `${at} is a presentation that isn't in the library`);
      if (it.type === 'media' && it.mediaId && !media.has(it.mediaId)) add('media', `${at} is a picture or video that isn't in Media`);
      if (it.type === 'audio' && it.audioId && !audio.has(it.audioId)) add('audio', `${at} is audio that isn't in the library`);
      if (it.type === 'youtube' && it.ytId && yt.size && !yt.has(it.ytId) && !/^[\w-]{11}$/.test(it.ytId)) add('youtube', `${at} is a YouTube video that isn't in the library`);
      if (it.type === 'playlist' && Array.isArray(it.mediaIds)) { const miss = it.mediaIds.filter(id => !media.has(id)).length; if (miss) add('media', `${at}: ${miss} picture${miss === 1 ? '' : 's'} or video${miss === 1 ? '' : 's'} of the playlist aren't in Media`); }
      if (it.bgMediaId && !media.has(it.bgMediaId)) add('media', `${at} has a background that isn't in Media`);
      theme(it.themeId, at);
    });
  }
  for (const s of arr('songs')) { theme(s.themeId, `the song “${String(s.title || '').slice(0, 40)}”`); if (s.bgMediaId && !media.has(s.bgMediaId)) add('media', `the song “${String(s.title || '').slice(0, 40)}” has a background that isn't in Media`); }
  for (const p of arr('presentations')) theme(p.themeId, `the presentation “${String(p.title || '').slice(0, 40)}”`);
  for (const s of arr('scenes')) if (s.src && !cams.has(s.src) && !layouts.has(s.src)) add('scene', `the scene “${String(s.name || '').slice(0, 40)}” uses a camera or layout that isn't there`);
  const st = isObj(d.settings) ? d.settings : {};
  for (const k of ['defaultThemeId', 'scriptureThemeId', 'streamThemeId']) theme(st[k], `the setting ${k}`);
  if (isObj(st.screens)) for (const [r, sc] of Object.entries(st.screens)) if (isObj(sc)) theme(sc.themeId, `the ${r} screen`);
  for (const o of arr('outputs')) if (isObj(o)) theme(o.themeId, `the output “${String(o.name || '').slice(0, 40)}”`);
  if (st.logoMediaId && !media.has(st.logoMediaId)) add('media', 'the logo screen uses a picture that isn\'t in Media');
  // 1.41: the livestream's branding and screens
  if (isObj(st.sg)) for (const [x, where] of [[st.sg.brand, 'the livestream\'s church branding'], ...Object.entries(isObj(st.sg.screens) ? st.sg.screens : {}).map(([k, x]) => [x, `the livestream screen “${k.slice(0, 20)}”`])])
    if (isObj(x) && typeof x.mediaId === 'string' && x.mediaId && !media.has(x.mediaId)) add('media', `${where} uses a picture or video that isn't in Media`);
  // 1.38: pictures and videos a screen layout uses
  for (const l of arr('screenLayouts')) { const miss = (Array.isArray(l.elements) ? l.elements : []).filter(e => isObj(e) && (e.type === 'image' || e.type === 'video') && isObj(e.bind) && e.bind.mediaId && !media.has(e.bind.mediaId)).length;
    if (miss) add('media', `the screen layout “${String(l.name || '').slice(0, 40)}” uses ${miss} picture${miss === 1 ? '' : 's'} or video${miss === 1 ? '' : 's'} that aren't in Media`); }
  return {count, list, kinds};
}
// The manifest inside a schedule file (schedule.json).
function scheduleFileProblems(m){
  if (!isObj(m) || m.format !== 'sanctuarycue-schedule') return ['it is not a SanctuaryCue schedule file'];
  if (typeof m.version === 'number' && m.version > SCHEDULE_FILE_VERSION) return ['it was saved by a newer version of SanctuaryCue'];
  const out = [];
  if (!isObj(m.schedule)) return ['it has no schedule in it'];
  if (m.schedule.name !== undefined && typeof m.schedule.name !== 'string') out.push('the schedule name is not text');
  listProblems(out, m.schedule, 'items', {required: true, max: 5000, need: {}});
  if (Array.isArray(m.schedule.items)) m.schedule.items.forEach((it, j) => { if (out.length >= 8 || !isObj(it)) return;
    if (typeof it.type !== 'string') out.push(`items[${j}] has no type`);
    else if (!ITEM_TYPES.includes(it.type)) out.push(`items[${j}] is a kind of item this version doesn't know (${String(it.type).slice(0, 30)})`); });
  for (const k of ['songs', 'presentations', 'themes', 'youtube', 'media', 'audio']) listProblems(out, m, k, {need: {id: 'id'}});
  if (m.blobs !== undefined && !isObj(m.blobs)) out.push('blobs is not a list of files');
  if (m.outputs !== undefined && !Array.isArray(m.outputs)) out.push('outputs is not a list');
  return out.slice(0, 8);
}
