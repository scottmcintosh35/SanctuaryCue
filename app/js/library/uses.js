"use strict";
/* --- What uses a picture, video or audio file (1.39.2; one pass over everything since 1.46) ---
   Nothing in SanctuaryCue is deleted before this has been asked: the bin, its emptying, "not used" in the library,
   duplicates and the clean-up all go by it. It looks at the whole library, the published presentations, drafts, earlier
   versions, removed presentations that can still come back, and what is showing now. --- */
// Map: id → [what uses it, in words]. An error (storage can't be read) is passed on: then nothing may be deleted.
async function mediaUseIndex(){
  const U = new Map(), say = (id, t) => { const l = U.get(id) || U.set(id, []).get(id); if (!l.includes(t)) l.push(t); }, each = (o, t) => { for (const id of mediaIdsIn(o)) say(id, t); };
  const count = (list, one, many, idsOf = mediaIdsIn) => { const n = new Map(); for (const x of list || []) for (const id of idsOf(x)) n.set(id, (n.get(id) || 0) + 1); for (const [id, k] of n) say(id, k === 1 ? one : `${k} ${many}`); };
  // the designed presentations: published, draft, earlier versions, templates; and the church logo where a slide shows it
  const by = new Map(), logo = pdLogoId();   // id → Map(presentation → {…})
  await pdEachRecord((pid, kind, d) => { if (!d) return; const ids = mediaIdsIn(d); if (logo && pdUsesLogo(d)) ids.add(logo); if (!ids.size) return;
    const p = pdEntry(pid); if (p && kind === 'version' && d.rev === p.rev) return;   // the published version's own record: not an earlier one
    for (const id of ids) { const m = by.get(id) || by.set(id, new Map()).get(id), u = m.get(pid) || {title: (p && p.title) || d.title || 'Presentation', where: [], template: !!(p && p.template), removed: !p}; if (!u.where.includes(kind)) u.where.push(kind); m.set(pid, u); } });
  for (const [id, m] of by) for (const u of m.values()) say(id, `the designed ${u.template ? 'template' : 'presentation'} “${u.title}” (${u.removed ? 'removed, but it can still be brought back' : u.where.map(w => PD_WHERE[w]).join(', ')})`);
  const st = db.settings, B = st.brand || {}, P = st.prod || {}, G = st.sg || {}, one = (id, t) => { if (typeof id === 'string' && id) say(id, t); };
  one(st.logoMediaId, 'the logo screen'); one(B.logoMediaId, 'the brand kit’s logo'); each(st.privacy, 'the stream’s privacy screen');
  one(G.brand && G.brand.mediaId, 'the livestream’s church branding'); for (const [k, n] of SG_SCREENS) each((G.screens || {})[k], `the livestream screen “${n}”`);
  for (const p of db.sgPresets || []) each(p, `the livestream preset “${p.name}”`); for (const p of db.pdParts || []) each(p, `“${p.name}” in My elements`);
  one(P.fallback && P.fallback.media, 'the standby picture for cameras');
  for (const t of db.themes) each(t, `the theme “${t.name}”`); for (const p of db.presentations) if (p.kind !== 'visual') each(p, `the presentation “${p.title}”`);
  count(db.screenLayouts, 'a screen layout', 'screen layouts');
  count(db.layouts, 'a camera layout', 'camera layouts', l => new Set([...mediaIdsIn(l), ...[...JSON.stringify(l).matchAll(/"media:([\w-]+)"/g)].map(x => x[1])]));
  count(db.designs, 'a Studio design', 'Studio designs', d => { const s = mediaIdsIn(d.els || d.elements || {}); mediaIdsIn({...d, mediaId: ''}, s); return s; });   // (not the picture the design itself makes)
  count(db.songs, 'a song’s background', 'songs’ backgrounds');
  count(db.services, 'a schedule', 'schedules', s => mediaIdsIn(s)); count(db.svcTemplates, 'a schedule template', 'schedule templates'); each(st.vol, 'a button of the volunteers');
  // a playlist of everything with a tag needs all of it
  for (const s of [...db.services, ...(db.svcTemplates || [])]) for (const it of s.items || []) if (it.type === 'playlist' && it.tag) for (const m of db.media) if ((m.tags || []).includes(it.tag)) say(m.id, `the playlist of everything tagged “${it.tag}”`);
  if (typeof live !== 'undefined') { one(live.bg && live.bg.mediaId, 'what is on the screens now'); one(live.deckPrev && live.deckPrev.mediaId, 'what is on the screens now'); each(live.slides, 'what is on the screens now'); }
  if (typeof AP !== 'undefined' && AP.id && AP.el && !AP.el.paused) say(AP.id, 'what is playing now');
  // anything else in the library that names a file, now or in a later version: enough to keep it
  const rest = {...db, settings: {...st, logoMediaId: ''}}; for (const k of ['media', 'audio', 'mediaBin', 'mediaCols', 'designs']) delete rest[k];
  for (const id of mediaIdsIn(rest)) if (!U.has(id)) say(id, 'SanctuaryCue’s settings');
  return U;
}
// Everything in SanctuaryCue that uses one file, in words ([]: nothing does).
const mediaUses = async id => (await mediaUseIndex()).get(id) || [];
const usesText = (l, max = 8) => `• ${l.slice(0, max).join('\n• ')}${l.length > max ? `\n• and ${l.length - max} more` : ''}`;
// The file is gone for good: the schedule items that are it go too, and what only had it behind the words goes without.
function mediaForget(ids){
  const gone = new Set(ids), S = db.settings;
  for (const s of [...db.services, ...(db.svcTemplates || [])]) { s.items = (s.items || []).filter(i => !(i.type === 'media' && gone.has(i.mediaId)) && !(i.type === 'audio' && gone.has(i.audioId)));
    for (const i of s.items) { if (gone.has(i.bgMediaId)) delete i.bgMediaId; if (Array.isArray(i.mediaIds)) i.mediaIds = i.mediaIds.filter(x => !gone.has(x)); } }
  if (gone.has(S.logoMediaId)) S.logoMediaId = ''; if (S.brand && gone.has(S.brand.logoMediaId)) S.brand.logoMediaId = '';
  for (const t of db.themes) if (t.bg && gone.has(t.bg.mediaId)) t.bg = {kind: 'none'};
  for (const c of db.mediaCols) c.ids = c.ids.filter(x => !gone.has(x));
}
// One file used in place of another everywhere in the library (not in designed presentations: their decks are published
// as they are). Used for duplicates, whose contents are the same.
function mediaInstead(map){
  const skip = {media: 1, audio: 1, mediaBin: 1, mediaCols: 1};
  for (const [k, v] of Object.entries(db)) if (!skip[k]) mediaRemap(v, map);
  const walk = o => { if (Array.isArray(o)) o.forEach((x, i) => { if (typeof x === 'string' && x.startsWith('media:') && map.has(x.slice(6))) o[i] = 'media:' + map.get(x.slice(6)); else walk(x); });
    else if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) { if (typeof x === 'string' && x.startsWith('media:') && map.has(x.slice(6))) o[k] = 'media:' + map.get(x.slice(6)); else walk(x); } };
  walk(db.layouts); walk(db.scenes); const P = db.settings.prod; if (P && P.fallback && map.has(P.fallback.media)) P.fallback.media = map.get(P.fallback.media);
  for (const c of db.mediaCols) c.ids = [...new Set(c.ids.map(x => map.get(x) || x))];
}
