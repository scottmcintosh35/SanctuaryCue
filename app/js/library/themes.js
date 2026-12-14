"use strict";
/* --- library: themes --- */
function bgOptions(bg){
  const cur = !bg || !bg.kind || bg.kind === 'none' ? 'none' : bg.kind === 'color' ? 'c:' + bg.color : 'm:' + bg.mediaId;
  const opts = [['none', 'None (keep the current background)'], ...GRADIENTS.map(([n, g]) => ['c:' + g, 'Gradient: ' + n]),
    ...db.media.map(m => ['m:' + m.id, (m.type === 'video' ? 'Video: ' : 'Image: ') + m.name])];
  if (cur.startsWith('c:') && !opts.some(o => o[0] === cur)) opts.splice(1, 0, [cur, 'Colour: ' + bg.color]);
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
    <p class="muted">Click a theme to apply it to the selected item. ★ makes it the default for everything without its own theme. Themes set the font, layout and background.</p>
    <div class="side-h">Selected item</div><div id="thSelInfo" class="muted"></div>`;
  $('#thNewL').onclick = () => { const t = {...structuredClone(DEFAULT_THEMES[0]), id: uid(), name: 'New theme'}; db.themes.push(t); save(); openSettings(t.id); };
  $('#libCount').textContent = `${db.themes.length} themes`;
  const M = $('#libMain');
  M.innerHTML = `<div class="cards">${db.themes.map(t => `<div class="card2" data-t="${t.id}"><div class="th"><div></div></div>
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

