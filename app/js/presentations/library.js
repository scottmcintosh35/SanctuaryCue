"use strict";
/* --- Visual presentations (1.39): in the Presentations library. ----------------------------------------------------
   Cards with the first slide drawn small, opening the designer, a copy, removal (kept 30 days), and making a
   designed copy of a words-only or PowerPoint presentation (the original stays as it is). New ones start from a
   template (templates.js) in the brand kit's colours and fonts. --- */
function pdCardHTML(p){
  const n = p.slides || 0, sel = ui.preview && ui.preview.presId === p.id;
  return `<div class="card2 ${sel ? 'sel' : ''}" draggable="true" data-newtype="pres" data-newid="${p.id}" data-p="${p.id}">
    <div class="th pdth" data-pdth="${p.id}" style="aspect-ratio:${p.canvas ? p.canvas.w + '/' + p.canvas.h : '16/9'}">${p.broken ? '<div class="laymiss">Can\'t be read: open Earlier versions or a backup</div>' : ''}</div>
    <div class="nm row"><span class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(p.title)} · ${n} slide${n === 1 ? '' : 's'}${(p.tags || []).length ? ' · ' + esc(p.tags.join(', ')) : ''}">${p.fav ? '★ ' : ''}✦ ${esc(p.title)}</span>
      <button class="sm" data-padd="${p.id}" title="Add to schedule">＋</button><button class="sm acc" data-pdes="${p.id}" title="Open in the Presentation Designer">Design</button>
      <button class="sm" data-pdmore="${p.id}" title="More: copy, rename, tags, remove">⋯</button></div></div>`;
}
const PD_CARD_VIEWS = [];   // the cards' small slides: let go each time the grid is drawn again
function pdWireCards(M){
  for (const v of PD_CARD_VIEWS.splice(0)) v.destroy();
  M.querySelectorAll('[data-pdth]').forEach(el => { const d = PD_PUB.get(el.dataset.pdth); if (!d || !d.slides.length) return;
    const s = d.slides.find(x => !x.hidden) || d.slides[0], v = createDeckView(el, {mediaURL: opMediaURL, logoId: pdLogoId()}); v.render(pdResolve(d, s), s.id); PD_CARD_VIEWS.push(v); });
  M.querySelectorAll('[data-pdes]').forEach(b => b.onclick = () => openPresDesigner(b.dataset.pdes));
  M.querySelectorAll('[data-pconv]').forEach(b => b.onclick = () => pdConvertUI(b.dataset.pconv));
  M.querySelectorAll('[data-pdmore]').forEach(b => b.onclick = () => pdCardMenu(b.dataset.pdmore));
}
function pdCardMenu(id){
  const p = pdEntry(id); if (!p) return;
  const m = modal(p.title, `<div class="ldBtnGrid" style="grid-template-columns:1fr">
      <button data-a="open">✦ Open in the designer</button><button data-a="fav">${p.fav ? '☆ Not a favourite' : '★ Favourite'}</button>
      <button data-a="ren">✎ Rename…</button><button data-a="tags">🏷 Tags…</button><button data-a="dup">⧉ Make a copy</button><button data-a="exp">⇪ Export (file, PDF, pictures)…</button><button data-a="del">✕ Remove…</button></div>
    <p class="muted">${p.slides} slide${p.slides === 1 ? '' : 's'} · version ${p.rev}${p.usedAt ? ' · last used ' + esc(new Date(p.usedAt).toLocaleDateString()) : ''}</p>`);
  m.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { $('#modal').classList.remove('open'); const a = b.dataset.a;
    if (a === 'open') return openPresDesigner(id);
    if (a === 'fav') { p.fav = !p.fav; save(); return renderPresGrid(); }
    if (a === 'ren') { const n = await ask('Presentation name', p.title); if (!n) return; const o = await pdOpenDeck(id); if (!o) return;
      o.deck.title = n; if (o.draft) await pdSaveDraft(id, o.deck); const pub = structuredClone(PD_PUB.get(id)); pub.title = n; await pdPublish(id, pub); renderPresGrid(); renderService(); return; }
    if (a === 'tags') { const t = await ask('Tags, separated by commas (e.g. Christmas, announcements)', (p.tags || []).join(', ')); if (t === null || t === undefined) return; p.tags = pdTags(String(t).split(',').map(x => x.trim())); save(); return renderPresGrid(); }
    if (a === 'dup') { try { const c = await pdDuplicate(id); if (c) { renderPresGrid(); toast('Copy made: ' + c.title); } } catch (e) { toast('No copy made: ' + (e && e.message || e)); } return; }
    if (a === 'exp') return pdExportUI(id);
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
