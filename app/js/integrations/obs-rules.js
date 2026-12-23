"use strict";
/* --- OBS Studio: the settings and which scene goes with what (1.41). Pure, and loaded before the library is read:
   migrate() (core/data.js) checks the stored settings with obsClean. --- */
const OBS_URL = 'ws://127.0.0.1:4455';
// the kinds of item a scene can be chosen for; '' for one of them = the general rule (videos / everything else)
const OBS_KINDS = [['song', 'Songs'], ['scripture', 'Scripture'], ['presentation', 'Presentations'], ['text', 'Text and announcements'], ['image', 'Pictures and slideshows'], ['video', 'Videos and YouTube'], ['countdown', 'Countdowns']];
// checked when the library is loaded, restored or imported: names of scenes, an address, nothing else
function obsClean(c){
  if (!c || typeof c !== 'object' || Array.isArray(c)) return undefined;
  const name = v => typeof v === 'string' ? v.trim().slice(0, 200) : '', rules = r => { r = r && typeof r === 'object' ? r : {}; const t = r.type && typeof r.type === 'object' ? r.type : {};
    const o = {video: name(r.video), other: name(r.other), clear: name(r.clear)}, ty = Object.fromEntries(OBS_KINDS.map(([k]) => [k, name(t[k])]).filter(x => x[1])); if (Object.keys(ty).length) o.type = ty; return o; };
  const seen = new Set(), o = {on: c.on === true};
  if (typeof c.url === 'string') o.url = /^wss?:\/\/[^\s]{1,200}$/.test(c.url) ? c.url : OBS_URL;
  o.rules = rules(c.rules);
  if (c.auto === 'preview') o.auto = 'preview';
  if (c.resync === false) o.resync = false;
  const ps = (Array.isArray(c.presets) ? c.presets : []).slice(0, 30).map(p => p && typeof p === 'object' && /^[\w-]{1,40}$/.test(p.id || '') && !seen.has(p.id) && seen.add(p.id) ? {id: p.id, name: name(p.name).slice(0, 60) || 'Preset', rules: rules(p.rules)} : null).filter(Boolean);
  if (ps.length) o.presets = ps; if (typeof c.preset === 'string' && seen.has(c.preset)) o.preset = c.preset;
  return o;
}
// Which scene the rules want when an item goes live (null item: the screens were cleared)
function obsKind(it, sl){
  if (it.type === 'youtube' || (sl && (sl.yt || (sl.media && sl.media.type === 'video' && !sl.media.deck)))) return 'video';
  return it.type === 'media' || it.type === 'playlist' ? 'image' : it.type;
}
function obsRuleScene(rules, it, sl){ const r = rules || {}; if (!it) return r.clear || ''; const k = obsKind(it, sl); return (r.type && r.type[k]) || (k === 'video' ? r.video : r.other) || ''; }
