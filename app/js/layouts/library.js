"use strict";
/* --- Screen layouts (1.38): the layouts in the library, and which output uses which. ----------------------------------
   db.screenLayouts holds the church's own layouts (checked by migrate(): slNormalize). An output uses a layout through
   its layoutId (the church's own outputs) or db.settings.screens[role].layoutId (the four built-in screens); '' or a
   layout that isn't there means the output draws itself as before. Only published versions reach the screens
   (slLivePayload, sent in the live state as `lays`); the designer edits drafts. --- */
const slList = () => (db.screenLayouts ||= []);
const slGet = id => slList().find(l => l.id === id) || null;
// the public copies are made again only when a layout is published (rev) or changed (modified)
const SL_PUB_CACHE = new Map();
function slLivePayload(){
  const used = new Set();
  const pub = (l, kind) => { const k = `${l.id}.${kind}|${l.rev}|${l.modified}`; used.add(k);
    if (!SL_PUB_CACHE.has(k)) SL_PUB_CACHE.set(k, slPublic(l, kind)); return SL_PUB_CACHE.get(k); };
  const r = slPayload(db.outputs, db.settings.screens, slGet, pub);
  for (const k of SL_PUB_CACHE.keys()) if (!used.has(k)) SL_PUB_CACHE.delete(k);
  return r;
}
// Which layout an output uses, and choosing one. id: an output id ('main', 'alt', 'fb1', 'fb2' or the church's own).
function slAssigned(id){ const o = (db.outputs || []).find(x => x.id === id); return o ? slOutputLayoutId(o, db.settings.screens) : ''; }
function slAssign(id, layoutId){
  const o = (db.outputs || []).find(x => x.id === id); if (!o) return false;
  const v = layoutId && slGet(layoutId) ? layoutId : '';
  if (o.builtin) db.settings.screens[SL_BUILTIN_OUT[id][0]].layoutId = v; else o.layoutId = v;
  save(); syncScreens(); broadcast(); return true;
}
// The outputs that use a layout (names, for the designer and the Saved list).
const slUsedBy = layoutId => (db.outputs || []).filter(o => slOutputLayoutId(o, db.settings.screens) === layoutId).map(o => o.name);
const slOutputKind = o => o.builtin ? SL_BUILTIN_OUT[o.id][1] : o.kind;
// A new layout (blank, from a template, or a copy), added to the library. Returns it, or null at the limit.
function slAdd(from, name){
  if (slList().length >= SL_LIMITS.layouts) { toast(`You have ${SL_LIMITS.layouts} layouts, the most a library keeps: delete one first`); return null; }
  const l = from ? slDuplicate(slList(), from) : slCreate(slList(), null, name);
  if (from && from.builtin) { l.name = slUniqueName(from.name, slList()); }
  if (name) l.name = slUniqueName(name, slList());
  slList().push(l); save(); return l;
}
function slRemove(id){
  const used = slUsedBy(id);
  for (const o of db.outputs || []) if (slOutputLayoutId(o, db.settings.screens) === id) { if (o.builtin) db.settings.screens[SL_BUILTIN_OUT[o.id][0]].layoutId = ''; else o.layoutId = ''; }
  db.screenLayouts = slDelete(slList(), id); save(); syncScreens(); broadcast(); return used;
}
// Apply to Live: the draft becomes what the screens show.
function slApply(l){ if (!slPublish(l)) return false; savePart('screenLayouts', 'settings', 'outputs'); syncScreens(); broadcast(); return true; }

/* --- files: export, import, backup and restore of layouts --- */
async function slExport(ids){
  const ls = (ids ? ids.map(slGet) : slList()).filter(Boolean); if (!ls.length) return toast('There are no layouts to export');
  const file = slExportFile(ls, db.media, (host && host.updateState ? (await host.updateState()).current : '') || '');
  const name = ls.length === 1 ? ls[0].name.replace(/[^\w\- ]+/g, '').trim() || 'layout' : `layouts-${new Date().toISOString().slice(0, 10)}`;
  download(`${name}.sclayout`, JSON.stringify(file, null, 1), 'application/json');
  toast(ls.length === 1 ? `“${ls[0].name}” exported` : `${ls.length} layouts exported`);
}
// Reads a .sclayout file chosen by the operator: checked before anything is added (slImportFile).
function slImport(onDone){
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.sclayout,.json';
  inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return;
    if (f.size > SL_LIMITS.fileBytes) return toast(`That file is too big for a layout file (over ${SL_LIMITS.fileBytes / 1048576} MB)`);
    const r = slImportFile(await f.text(), slList(), db.media);
    if (r.problems.length) { host?.log?.('warn', 'layouts: import refused: ' + r.problems.join('; ')); return modal('Layouts not imported', `<p>“${esc(f.name)}” could not be imported: ${esc(r.problems.join('; '))}.</p>`); }
    slList().push(...r.layouts); save();
    toast(`${r.layouts.length} layout${r.layouts.length === 1 ? '' : 's'} imported`);
    if (r.missing.length) modal('Some pictures or videos are missing', `<p>The imported layouts use pictures or videos that aren't in Media on this computer:</p><ul>${r.missing.slice(0, 12).map(n => `<li>${esc(n)}</li>`).join('')}</ul>
      <p class="muted">Import them into Media (with the same file names) and they are found the next time you import, or choose other ones in the designer. Until then those elements show nothing on the screens.</p>`);
    onDone && onDone(r.layouts);
  };
  inp.click();
}
// Fonts a layout names that this computer doesn't have (the designer warns; the screens use a fallback).
async function slMissingFonts(l){
  const have = new Set((await loadFonts().catch(() => [])).map(f => f.toLowerCase()));
  const first = f => String(f || '').split(',')[0].replace(/["']/g, '').trim();
  const generic = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'segoe ui', 'arial', 'georgia', 'times new roman', 'trebuchet ms']);
  const fonts = new Set((slWorking(l).elements || []).map(e => first(e && e.style && e.style.font)).filter(Boolean));
  return have.size ? [...fonts].filter(f => !have.has(f.toLowerCase()) && !generic.has(f.toLowerCase())) : [];
}
// For the main process's load estimate and window choice: does what this output shows need video or a camera?
function slOutputNeeds(o){ const l = slGet(slOutputLayoutId(o, db.settings.screens)); return {video: slUses(l, 'video') || slUses(l, 'currentSlide'), camera: slUses(l, 'camera')}; }
