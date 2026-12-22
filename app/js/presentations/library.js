"use strict";
/* --- Visual presentations (1.39): in the Presentations library. ----------------------------------------------------
   Cards with the first slide drawn small, opening the designer, a copy, removal (kept 30 days), and making a
   designed copy of a words-only or PowerPoint presentation (the original stays as it is). New ones start from a
   template (templates.js) in the brand kit's colours and fonts. --- */
function pdCardHTML(p){
  const n = p.slides || 0, sel = ui.preview && ui.preview.presId === p.id;
  return `<div class="card2 ${sel ? 'sel' : ''} ${PRES_SEL.has(p.id) ? 'picked' : ''}" draggable="true" data-newtype="pres" data-newid="${p.id}" data-p="${p.id}">${presCheck(p)}
    <div class="th pdth" data-pdth="${p.id}" style="aspect-ratio:${p.canvas ? p.canvas.w + '/' + p.canvas.h : '16/9'}">${p.broken ? '<div class="laymiss">Can\'t be read: open Earlier versions or a backup</div>' : ''}</div>
    <div class="nm row"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(p.title)} · ${n} slide${n === 1 ? '' : 's'}${(p.tags || []).length ? ' · ' + esc(p.tags.join(', ')) : ''}">${p.fav ? '★ ' : ''}✦ ${esc(p.title)}</span>
      <button class="sm" data-padd="${p.id}" title="Add to schedule">＋</button><button class="sm acc" data-pdes="${p.id}" title="Open in the Presentation Designer">Design</button>
      <button class="sm" data-pdmore="${p.id}" title="More: copy, rename, tags, remove">⋯</button></div></div>`;
}
const PD_CARD_VIEWS = [];   // the cards' small slides: let go each time the grid is drawn again
function pdWireCards(M){
  for (const v of PD_CARD_VIEWS.splice(0)) v.destroy();
  presThumbs(M, el => { if (el.dataset.pimg !== undefined) return void (el.dataset.pimg && miWant(el.dataset.pimg, 'image').then(() => { const u = miThumb(el.dataset.pimg); if (u) el.style.backgroundImage = `url("${u}")`; }));
    const d = PD_PUB.get(el.dataset.pdth); if (!d || !d.slides.length) return;
    const s = d.slides.find(x => !x.hidden) || d.slides[0], v = createDeckView(el, {mediaURL: opMediaURL, logoId: pdLogoId(), still: true}); v.render(pdResolve(d, s), s.id); PD_CARD_VIEWS.push(v); });
  M.querySelectorAll('[data-pdes]').forEach(b => b.onclick = () => openPresDesigner(b.dataset.pdes));
  M.querySelectorAll('[data-pconv]').forEach(b => b.onclick = () => pdConvertUI(b.dataset.pconv));
  M.querySelectorAll('[data-pdmore]').forEach(b => b.onclick = () => pdCardMenu(b.dataset.pdmore));
}
function pdCardMenu(id){
  const p = pdEntry(id); if (!p) return;
  const m = modal(p.title, `<div class="ldBtnGrid" style="grid-template-columns:1fr">
      <button data-a="open">✦ Open in the designer</button><button data-a="fav">${p.fav ? '☆ Not a favourite' : '★ Favourite'}</button><button data-a="tpl" title="New designed presentations can start as a copy of it">${p.template ? '▭ Not a template' : '▣ Use as a template'}</button>
      <button data-a="ren">✎ Rename…</button><button data-a="tags">🏷 Tags…</button><button data-a="folder">📁 Folder…</button><button data-a="dup">⧉ Make a copy</button><button data-a="exp">⇪ Export (file, PDF, pictures)…</button><button data-a="del">✕ Remove…</button></div>
    <p class="muted">${p.slides} slide${p.slides === 1 ? '' : 's'} · version ${p.rev}${p.usedAt ? ' · last used ' + esc(new Date(p.usedAt).toLocaleDateString()) : ''}</p>`);
  m.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { $('#modal').classList.remove('open'); const a = b.dataset.a;
    if (a === 'open') return openPresDesigner(id);
    if (a === 'fav') { p.fav = !p.fav; save(); return renderPresGrid(); }
    if (a === 'tpl') { p.template = !p.template; save(); toast(p.template ? 'New designed presentations can now start from it' : 'No longer a template'); return renderPresGrid(); }
    if (a === 'ren') { const n = await ask('Presentation name', p.title); if (!n) return;
      try { const o = await pdOpenDeck(id); if (!o) return toast('The presentation could not be read'); if (o.draft) await pdSaveDraft(id, {...o.deck, title: n});
        await pdPublish(id, {...structuredClone(PD_PUB.get(id)), title: n}, {keepDraft: true}); } catch (e) { toast('Not renamed: ' + (e && e.message || e)); }   // 1.39.2: its draft stays a draft
      renderPresGrid(); renderService(); return; }
    if (a === 'tags') { const t = await ask('Tags, separated by commas (e.g. Christmas, announcements)', (p.tags || []).join(', ')); if (t === null || t === undefined) return; p.tags = pdTags(String(t).split(',').map(x => x.trim())); save(); return renderPresGrid(); }
    if (a === 'dup') { try { const c = await pdDuplicate(id); if (c) { renderPresGrid(); toast('Copy made: ' + c.title); } } catch (e) { toast('No copy made: ' + (e && e.message || e)); } return; }
    if (a === 'exp') return pdExportUI(id);
    if (a === 'folder') { const f = await ask('Folder (e.g. Christmas 2026; leave empty for none)', p.folder || ''); if (f === null || f === undefined) return; p.folder = slLine(String(f), 60); save(); return renderPres(); }
    if (a === 'del') return deletePres(p);
  });
}
// A designed copy of a words-only or PowerPoint presentation.
async function pdConvertUI(id){
  const p = pres(id); if (!p || p.kind === 'visual') return;
  const deck = p.pptx ? pdFromPptPres(p, PD_DECK_ID.test(p.id) ? p.id : 'deck') : pdFromTextPres(p, docSlides('pres', p), theme(p.themeId), 'deck');
  if (!deck) return toast('That presentation could not be copied');
  deck.title = (p.title || 'Presentation') + (p.pptx ? '' : ' (designed)');
  try { const n = await pdCreate(deck); renderPresGrid(); toast('Designed copy made: the original stays as it was'); openPresDesigner(n.id); }
  catch (e) { toast('Not copied: ' + (e && e.message || e)); }
}

// The control slide strip (renderSlides): each designed slide drawn as it looks, only while it is in sight, and let
// go when it scrolls away or the strip is drawn again (a deck can have 500 slides).
const PD_STRIP = {views: new Map(), io: null};
function pdStripThumbs(grid, slides){
  for (const v of PD_STRIP.views.values()) v.destroy(); PD_STRIP.views.clear();
  if (PD_STRIP.io) { PD_STRIP.io.disconnect(); PD_STRIP.io = null; }
  if (!grid || !slides || !slides.some(s => s.vis)) return;
  const draw = el => { const sl = slides[+el.closest('.slide').dataset.i]; if (!sl || !sl.vis || PD_STRIP.views.has(el)) return;
    const v = createDeckView(el, {mediaURL: opMediaURL, logoId: pdLogoId(), still: true}); v.render(sl.vis, sl.id || ''); PD_STRIP.views.set(el, v); };
  const drop = el => { const v = PD_STRIP.views.get(el); if (v) { v.destroy(); PD_STRIP.views.delete(el); } };
  PD_STRIP.io = new IntersectionObserver(es => { for (const e of es) (e.isIntersecting ? draw : drop)(e.target); }, {root: null, rootMargin: '200px'});
  grid.querySelectorAll('.slide .vis').forEach(el => { el.textContent = ''; el.style.position = 'relative'; el.style.background = '#000'; PD_STRIP.io.observe(el); });
}

// Library filters (1.39): designed ones, favourites, recently used (newest first), a folder.
function pdFilterOptions(){
  const folders = presFolders(), tags = mediaTags(db.presentations);
  return `<option value="">All presentations</option><option value="vis">Designed</option><option value="txt">Words only</option><option value="ppt">From PowerPoint</option><option value="fav">★ Favourites</option><option value="recent">🕘 Used in the last 30 days</option>`
    + folders.map(f => `<option value="f:${esc(f.path)}">${'\u00a0\u00a0'.repeat(f.depth)}📁 ${esc(f.name)} (${f.count})</option>`).join('') + tags.map(([t, n]) => `<option value="t:${esc(t)}">🏷 ${esc(t)} (${n})</option>`).join('');
}
function pdFilter(list){
  const f = ui.presF || '';
  if (f === 'vis') return list.filter(p => p.kind === 'visual');
  if (f === 'txt') return list.filter(p => p.kind !== 'visual' && !p.pptx); if (f === 'ppt') return list.filter(p => p.pptx);
  if (f === 'fav') return list.filter(p => p.fav);
  if (f === 'recent') { const since = Date.now() - 30 * 86400000; return list.filter(p => (p.usedAt || 0) > since).sort((a, b) => b.usedAt - a.usedAt); }
  if (f.startsWith('f:')) return list.filter(p => mlInFolder(p, f.slice(2))); if (f.startsWith('t:')) return list.filter(p => (p.tags || []).includes(f.slice(2)));
  return list;
}
