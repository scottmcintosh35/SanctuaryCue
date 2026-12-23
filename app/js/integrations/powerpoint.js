"use strict";
/* --- PowerPoint: each slide becomes a picture (made by PowerPoint on this PC); without PowerPoint, the words come in as text slides --- */
const PPT_EXT = /\.(pptx|ppt|pptm|ppsx|pps|odp)$/i;
function pptSlides(p){ return p.pptx.slides.map((x, i) => ({label: 'Slide ' + (i + 1), text: '', notes: x.notes || '', adv: (p.pptx.mode ?? 'ppt') === 'ppt' ? +x.adv || 0 : 0, media: {id: x.mediaId, type: 'image', name: `${p.title} · ${i + 1}`, fit: 'contain', deck: true}})); }
function nearAspect(w, h){ const r = w / h; return Object.entries(ASPECTS).sort((a, b) => Math.abs(a[1] - r) - Math.abs(b[1] - r))[0][0]; }
async function importPowerPoint(f){
  const title = f.name.replace(PPT_EXT, '');
  toast(`Opening “${f.name}” with PowerPoint… (large decks can take a minute)`);
  const r = host && host.pptExport ? await host.pptExport(new Uint8Array(await f.arrayBuffer()), f.name) : {error: 'nohost'};
  if (r.slides && r.slides.length) {
    const timed = r.slides.some(x => +x.adv > 0);
    const p = {id: uid(), title, themeId: '', text: '', source: 'powerpoint', file: f.name, importedAt: Date.now(), aspect: nearAspect(r.w || 16, r.h || 9),
      pptx: {slides: [], loop: !!r.loop, mode: timed && r.advMode !== 1 ? 'ppt' : 'off'}};
    for (const x of r.slides) { const id = uid(); await idb.put(id, new Blob([x.png], {type: 'image/png'})); p.pptx.slides.push({mediaId: id, text: x.text || '', notes: x.notes || '', adv: Math.max(0, Math.round((+x.adv || 0) * 10) / 10)}); }
    // PowerPoint's transitions become a cross-fade of about the same length (or a cut when the slides have none)
    const fx = r.slides.filter(x => +x.fx > 0);
    p.transition = fx.length * 2 >= r.slides.length ? {mode: 'fade', ms: Math.min(3000, Math.max(200, Math.round(fx.reduce((a, x) => a + (+x.dur || .7), 0) / fx.length * 1000)))} : {mode: 'cut'};
    db.presentations.push(p); save();
    if (timed) toast(`“${title}”: ${p.pptx.mode === 'ppt' ? 'keeps its slide timings' : 'has slide timings (switched off in PowerPoint)'}${p.pptx.loop ? ' and loops' : ''}`);
    return p;
  }
  if (r.slides) throw new Error('it has no slides (or they are all hidden)');
  if (!/\.pptx$/i.test(f.name)) throw new Error(r.error === 'nopowerpoint' || r.error === 'nohost' ? 'this file type needs Microsoft PowerPoint on this computer' : r.error);
  const texts = await pptxText(f);                       // no PowerPoint: keep the words
  if (!texts.some(Boolean)) throw new Error(r.error === 'nopowerpoint' ? 'no text found, and PowerPoint isn’t installed to copy the slide designs' : r.error || 'no text found');
  const kept = texts.map((t, i) => [t, +texts.adv[i] || 0]).filter(x => x[0]), times = kept.map(x => x[1]).filter(Boolean);
  const auto = times.length ? times.sort((a, b) => times.filter(v => v === b).length - times.filter(v => v === a).length)[0] : 0;
  db.presentations.push({id: uid(), title, themeId: '', text: kept.map(x => x[0]).join('\n\n'), source: 'powerpoint-text', file: f.name, ...(auto ? {timing: {auto, loop: texts.loop}} : {})});
  save(); toast(`“${title}”: PowerPoint isn’t installed here, so only the words were imported`);
}
async function pptxText(f){
  const ents = await unzipEntries(f), get = async n => { const e = ents.find(x => x.name === n); return e ? new TextDecoder().decode(await inflateEntry(e)) : ''; };
  const rels = {}; for (const m of (await get('ppt/_rels/presentation.xml.rels')).matchAll(/<Relationship\b[^>]*>/g)) { const id = (m[0].match(/Id="([^"]+)"/) || [])[1], t = (m[0].match(/Target="([^"]+)"/) || [])[1]; if (id && t) rels[id] = 'ppt/' + t.replace(/^\/?ppt\//, '').replace(/^\.\//, ''); }
  let order = [...(await get('ppt/presentation.xml')).matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)].map(m => rels[m[1]]).filter(Boolean);
  if (!order.length) order = ents.map(e => e.name).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
  const unx = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  const out = []; out.adv = []; out.loop = /<p:showPr\b[^>]*\bloop="(1|true)"/.test(await get('ppt/presProps.xml'));
  for (const n of order) { const x = await get(n); if (/<p:sld\b[^>]*\bshow="0"/.test(x)) continue;
    out.adv.push(+((x.match(/<p:transition\b[^>]*\badvTm="(\d+)"/) || [])[1] || 0) / 1000);
    out.push(x.split('</a:p>').map(p => unx([...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => m[1]).join('')).trim()).filter(Boolean).join('\n')); }
  return out;
}
async function deletePres(p, asked = false){
  if (!p || !asked && !confirm(`Remove “${p.title}” from SanctuaryCue?`)) return;
  // its slide pictures go at the next start, unless something needs them then: a designed copy, its draft or an earlier
  // version of it, or this presentation brought back with undo (1.39.2)
  if (p.pptx) mediaTrash(p.pptx.slides.map(x => x.mediaId).filter(Boolean));
  db.presentations = db.presentations.filter(x => x.id !== p.id); db.services.forEach(s => s.items = s.items.filter(i => i.presId !== p.id));
  if (p.kind === 'visual') await pdRemove(p.id);   // its decks are kept 30 days
  if (ui.preview && ui.preview.presId === p.id) { ui.preview = null; ui.selItemId = null; }
  save(); renderPresGrid(); renderService(); renderSlides();
}


