"use strict";
/* --- library: themes --- */
function bgOptions(bg){
  const cur = !bg || !bg.kind || bg.kind === 'none' ? 'none' : bg.kind === 'color' ? 'c:' + bg.color : 'm:' + bg.mediaId;
  const opts = [['none', 'None (keep the current background)'], ...GRADIENTS.map(([n, g]) => ['c:' + g, 'Gradient: ' + n]),
    ...db.media.map(m => ['m:' + m.id, (m.type === 'video' ? 'Video: ' : 'Image: ') + m.name])];
  if (cur.startsWith('c:') && !opts.some(o => o[0] === cur)) opts.splice(1, 0, [cur, /gradient\(/.test(bg.color) ? 'Gradient: this theme’s own' : 'Colour: ' + bg.color]);
  return opts.map(([v, n]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
}
function valToBg(v){
  if (v === 'none') return {kind:'none'};
  if (v.startsWith('c:')) return {kind:'color', color: v.slice(2)};
  const m = mediaItem(v.slice(2)); return m ? {kind: m.type, mediaId: m.id} : {kind:'none'};
}
function updateThemeSel(){
  if (ui.tab !== 'themes' || !$('#thSelInfo')) return;
  const it = findItem(ui.selItemId); const cur = it && it.type !== 'media' ? (itemThemeId(it) || db.settings.defaultThemeId) : null;
  $('#thSelInfo').textContent = it ? `${itemTitle(it)}: ${it.type === 'media' ? 'media (no theme)' : theme(itemThemeId(it)).name}` : 'Nothing selected';
  document.querySelectorAll('#libMain [data-t]').forEach(c => c.classList.toggle('sel', c.dataset.t === cur));
}
function renderThemes(){
  $('#libSide').innerHTML = `<button class="acc" id="thNewL" style="width:100%">＋ New theme</button>
    <input id="thQ" type="search" style="width:100%;margin-top:8px" placeholder="🔍 Search themes" value="${esc(ui.themeQ || '')}">
    <button id="thScL" style="width:100%;margin-top:6px" title="Ready-made looks for Bible passages">📖 Scripture themes…</button>
    <button id="thLayL" style="width:100%;margin-top:6px" title="Place the words, Scripture, cameras, clock and more anywhere on a screen, per output">▦ Screen layouts…</button>
    <p class="muted" style="margin:4px 0 8px">Scripture uses <b>${esc(theme(scriptureThemeId()).name)}</b>.</p>
    <p class="muted">Click a theme to apply it to the selected item. ★ makes it the default for everything without its own theme. Themes set the font, layout and background.</p>
    <div class="side-h">Selected item</div><div id="thSelInfo" class="muted"></div>`;
  $('#thScL').onclick = openScriptureThemes;
  $('#thLayL').onclick = () => openLayoutDesigner();
  $('#thNewL').onclick = () => { const t = {...structuredClone(DEFAULT_THEMES[0]), id: uid(), name: 'New theme'}; db.themes.push(t); save(); openSettings(t.id); };
  $('#thQ').oninput = e => { ui.themeQ = e.target.value; renderThemeGrid(); };
  renderThemeGrid();
}
function renderThemeGrid(){
  const Q = mlQuery(ui.themeQ), list = db.themes.filter(t => mlWords(Q, [t.name, t.font, t.kind])); $('#libCount').textContent = list.length === db.themes.length ? `${list.length} themes` : `${list.length} of ${db.themes.length} themes`;
  const M = $('#libMain'); M.onclick = M.ondblclick = null;
  M.innerHTML = `${list.length ? '' : '<div class="empty">Nothing found.</div>'}<div class="cards">${list.map(t => `<div class="card2" data-t="${t.id}"><div class="th"><div></div></div>
    <div class="nm row"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${t.id === db.settings.defaultThemeId ? '★ ' : ''}${esc(t.name)}</span>
    <button class="sm" data-tdef="${t.id}" title="Make this the default theme">★</button><button class="sm" data-tedit="${t.id}">Edit</button></div></div>`).join('')}</div>`;
  M.querySelectorAll('[data-t]').forEach(c => { const t = theme(c.dataset.t);
    createStage(c.querySelector('.th>div'), opMediaURL).render({slide:{text:'Amazing grace!\nHow sweet the sound'}, theme: t, bg: t.bg && t.bg.kind !== 'none' ? t.bg : {kind:'none'}, transition:0, timer:{showOnOutput:false}, logo:{}, bug:{}});
    c.onclick = e => { if (e.target.tagName === 'BUTTON') return;
      const it = findItem(ui.selItemId); if (!it) return toast('Select a schedule item first (or ★ to make this the default)');
      if (it.type === 'media') return toast('Media cues don’t use themes');
      it.themeId = t.id; save(); updateThemeSel(); renderSlides(); renderService(); if (live.itemId === it.id) refreshLive(); else renderCue();
      toast(`“${t.name}” applied to ${itemTitle(it)}`); }; });
  M.querySelectorAll('[data-tdef]').forEach(b => b.onclick = () => { db.settings.defaultThemeId = b.dataset.tdef; save(); renderThemes(); renderSlides(); refreshLive(); });
  M.querySelectorAll('[data-tedit]').forEach(b => b.onclick = () => openSettings(b.dataset.tedit));
  updateThemeSel();
}


/* --- Scripture themes: ready-made looks for Bible passages, picked in one click --- */
const SC = (id, name, o) => ({id, name, kind: 'scripture', font: 'Georgia, "Times New Roman", serif', size: 80, color: '#ffffff', align: 'center', valign: 'middle',
  upper: false, shadow: true, bold: false, box: false, pad: 140, refStyle: 'caps', refSize: 0.4, refLine: true, ...o});
const SANS = '"Segoe UI", Arial, sans-serif';
const SCRIPTURE_THEMES = [
  SC('sc-parchment', 'Parchment', {color: '#3b2a1a', shadow: false, refColor: '#8a2b1d', pad: 160,
    bg: {kind: 'color', color: 'radial-gradient(ellipse at 50% 45%, #fbf3df 0%, #efdfba 60%, #d9bf8c 100%)'}}),
  SC('sc-night', 'Night Watch', {color: '#f4f1ea', refColor: '#e3b766',
    bg: {kind: 'color', color: 'linear-gradient(160deg, #0b1026 0%, #1b2550 60%, #2c3a6e 100%)'}}),
  SC('sc-lectern', 'Lectern', {align: 'left', color: '#f2efe8', refColor: '#d9a441', refPos: 'above', pad: 150,
    bg: {kind: 'color', color: 'linear-gradient(180deg, #1c1c1e 0%, #2d2c2a 100%)'}}),
  SC('sc-clean', 'Clean Light', {font: SANS, align: 'left', color: '#1d232b', shadow: false, refColor: '#0e7c86', size: 76,
    bg: {kind: 'color', color: 'linear-gradient(180deg, #ffffff 0%, #eef1f4 100%)'}}),
  SC('sc-waters', 'Still Waters', {color: '#f3efe0', refColor: '#cfe8c9', refStyle: 'italic', refSize: 0.5, refLine: false,
    bg: {kind: 'color', color: 'linear-gradient(135deg, #06281f 0%, #0f4a3a 55%, #2f7a63 100%)'}}),
  SC('sc-dawn', 'Dawn', {font: SANS, color: '#ffffff', refColor: '#fff1cf',
    bg: {kind: 'color', color: 'linear-gradient(180deg, #2a1b3d 0%, #7b3f61 45%, #e3875f 80%, #f6c177 100%)'}}),
  SC('sc-royal', 'Royal', {color: '#f6e7c1', refColor: '#d4af37',
    bg: {kind: 'color', color: 'radial-gradient(circle at 30% 20%, #5b2a86 0%, #2a0f45 60%, #14061f 100%)'}}),
  SC('sc-stone', 'Stone', {color: '#ffffff', refStyle: 'italic', refSize: 0.5, refLine: false,
    bg: {kind: 'color', color: 'radial-gradient(ellipse at center, #4f545a 0%, #25282c 75%)'}}),
  SC('sc-memory', 'Memory Verse', {font: SANS, bold: true, upper: true, size: 92, refColor: '#7fd1c7', refSize: 0.4,
    bg: {kind: 'color', color: 'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)'}}),
  SC('sc-lower', 'Livestream Verse', {font: SANS, align: 'left', valign: 'bottom', size: 54, shadow: false, box: true, boxColor: '#101418', boxOp: 80,
    pad: 50, refPos: 'above', refColor: '#e8a33d', refSize: 0.65, refLine: false}),
];
const SC_SAMPLE = {text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.', ref: 'John 3:16 (KJV)'};
function scriptureThemeId(){ return db.settings.scriptureThemeId || 'scripture'; }
// a built-in theme the library doesn't have (yet, or any more) is added from its original
function ensureTheme(id){
  if (db.themes.some(t => t.id === id)) return;
  const src = [...SCRIPTURE_THEMES, ...DEFAULT_THEMES].find(t => t.id === id); if (src) db.themes.push(structuredClone(src));
}
function useScriptureTheme(id){
  ensureTheme(id); db.settings.scriptureThemeId = id; save();
  renderSlides(); renderService(); refreshLive(); renderCue();
  if (ui.tab === 'themes') renderThemes(); else if (ui.tab === 'bible') renderBible();
}
function openScriptureThemes(){
  const ids = ['scripture', ...SCRIPTURE_THEMES.map(t => t.id)];
  const look = id => db.themes.find(t => t.id === id) || [...SCRIPTURE_THEMES, ...DEFAULT_THEMES].find(t => t.id === id);
  const m = modal('📖 Scripture themes', `<p class="muted" style="margin-top:0">Click a look to use it for every Bible passage. Your changes to a look are kept; <b>Edit</b> changes its font, colours and reference.
    To give one passage its own look, select it in the schedule and click a theme in the <b>Themes</b> tab.</p>
    <div class="cards" id="scCards" style="grid-template-columns:repeat(auto-fill,minmax(230px,1fr))">${ids.map(id => `<div class="card2" data-sct="${id}"><div class="th"><div></div></div>
      <div class="nm row"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" data-scn></span><button class="sm" data-scedit="${id}">Edit</button></div></div>`).join('')}</div>`);
  m.querySelector('.card').style.width = 'min(1100px, 94vw)';
  const mark = () => m.querySelectorAll('[data-sct]').forEach(c => { const on = c.dataset.sct === scriptureThemeId();
    c.classList.toggle('sel', on); c.querySelector('[data-scn]').textContent = (on ? '✓ ' : '') + look(c.dataset.sct).name; });
  m.querySelectorAll('[data-sct]').forEach(c => { const t = look(c.dataset.sct);
    createStage(c.querySelector('.th>div'), opMediaURL).render({slide: SC_SAMPLE, theme: t, bg: t.bg && t.bg.kind !== 'none' ? t.bg : {kind: 'none'}, transition: 0, timer: {showOnOutput: false}, logo: {}, bug: {}});
    c.onclick = e => { if (e.target.tagName === 'BUTTON') return; useScriptureTheme(c.dataset.sct); mark(); toast(`Scripture now uses “${look(c.dataset.sct).name}”`); }; });
  m.querySelectorAll('[data-scedit]').forEach(b => b.onclick = () => { ensureTheme(b.dataset.scedit); save(); m.classList.remove('open'); openSettings(b.dataset.scedit); });
  mark();
  return m;
}
