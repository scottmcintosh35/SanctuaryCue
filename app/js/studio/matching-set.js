"use strict";
/* --- Matching set: one design becomes Welcome, Offering, Closing… pictures (and a lyrics theme) --- */
function dsSetVariant(d, kind){
  const v = structuredClone(d), k = SET_KINDS.find(x => x[0] === kind);
  const texts = v.els.filter(e => e.t === 'text'), bySize = texts.slice().sort((a, b) => (+b.size || 0) - (+a.size || 0));
  const title = texts.find(e => e.role === 'title') || bySize[0], sub = texts.find(e => e.role === 'sub') || (texts.some(e => e.role) ? null : bySize[1]);
  if (kind === 'lyrics') {   // keep the look, take away the words so song lyrics can go on top
    v.els = v.els.filter(e => e.t !== 'text' && e.t !== 'qr' && !(e.t === 'cross' && e.h < v.h * .3) && !(e.t === 'rect' && Math.min(e.w, e.h) < 30));   // no words, small crosses or thin lines
    v.els.push({...S('rect', 0, 0, v.w, v.h, {fill: '#000000'}), op: .25});
  } else { if (title) title.text = k[1]; if (sub) sub.text = k[2]; }
  v.id = uid(); delete v.mediaId; v.name = `${d.name} · ${k[1]}`; return {v, title};
}
function dsMakeSet(){
  const name = DS.d.name.replace(/ · .*$/, '') || 'Series';
  const md = modal('Make a matching set', `<p class="muted">Makes pictures that match this design, with its title changed for each part of the service. They're saved in Media with the tag below, so you can find them, drag them onto the schedule or put them in a playlist.</p>
    <label>Set name (the Media tag)</label><input id="msName" style="width:100%" value="${esc(name)}">
    <div class="msKinds">${SET_KINDS.map(([k, n, s]) => `<label><input type="checkbox" data-mk="${k}" ${k === 'prayer' || k === 'announce' ? '' : 'checked'}> <b>${n}</b> <span class="muted">${esc(s || 'no words: for song lyrics on top')}</span></label>`).join('')}</div>
    <label style="margin-top:8px"><input type="checkbox" id="msTheme" checked> Also make a lyrics theme from the lyrics background</label>
    <p class="muted">The biggest text becomes the title, and the next biggest the line under it. To choose different text, select it and pick “Used in matching sets as”.</p>`, async () => {
      const tag = $('#msName').value.trim() || name, kinds = [...md.querySelectorAll('[data-mk]:checked')].map(x => x.dataset.mk), wantTheme = $('#msTheme').checked;
      if (!kinds.length) return; toast('Making the set…'); let lyr = null, titleEl = null; const made = [];
      for (const k of kinds) { const {v, title} = dsSetVariant(DS.d, k); v.name = `${tag} · ${SET_KINDS.find(x => x[0] === k)[1]}`;
        const old = db.designs.find(x => x.setTag === tag && x.setKind === k); if (old) { v.id = old.id; v.mediaId = old.mediaId; }
        v.setTag = tag; v.setKind = k; const m = await dsSaveToMedia(v, [tag]); made.push(m); if (k === 'lyrics') lyr = m; if (title) titleEl = title; }
      if (lyr && wantTheme) { const t = titleEl || {}, ex = db.themes.find(x => x.bg && x.bg.mediaId === lyr.id);
        const th = {...(ex || {}), id: ex ? ex.id : uid(), name: `${tag} lyrics`, font: fontCss(t.font || brand().head), size: 88, color: t.color || '#ffffff', align: 'center', valign: 'middle',
          upper: false, shadow: true, bold: !!t.bold, box: false, pad: 140, bg: {kind: 'image', mediaId: lyr.id}};
        if (!ex) db.themes.push(th); else Object.assign(ex, th); save(); }
      ui.tab = 'media'; ui.mediaF = 'all'; ui.mediaTag = tag; renderLeft?.();
      toast(`Made ${made.length} matching picture${made.length === 1 ? '' : 's'}, tagged “${tag}” in Media${lyr && wantTheme ? `, and the theme “${tag} lyrics”` : ''}.`);
    }, 'Make the set');
}

