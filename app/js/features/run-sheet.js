"use strict";
/* ------------------------------------------------------------------ */
/* Run sheet: the schedule on paper, for the pastor, band and sound    */
/* ------------------------------------------------------------------ */
function runSheetRows(){
  const s = svc(), pi = planInfo(s); let n = 0, rows = '';
  const timerTxt = d => { if (!d) return ''; if (d.pptx) { const m = d.pptx.mode ?? 'ppt', own = Object.keys(d.pptx.per || {}).length;
      const t = m === 'off' ? '' : m === 'ppt' ? (d.pptx.slides.some(x => x.adv) ? 'PowerPoint timings' : '') : `every ${m} s`; return [t, own ? `${own} slide${own > 1 ? 's' : ''} with own time` : '', d.pptx.loop ? 'loops' : ''].filter(Boolean).join(', '); }
    const tm = d.timing || {}, own = Object.keys(tm.per || {}).length; return [+tm.auto ? `every ${tm.auto} s` : '', own ? `${own} slide${own > 1 ? 's' : ''} with own time` : '', (tm.loop || d.loop) && (+tm.auto || own) ? 'loops' : ''].filter(Boolean).join(', '); };
  for (const it of s.items) {
    if (it.type === 'header') { rows += `<tr class="h"><td colspan="4">${esc(itemTitle(it))}</td></tr>`; continue; }
    n++; let sl = []; try { sl = slidesFor(it); } catch {}
    const det = [];
    if (it.type === 'song') { const sg = song(it.songId);
      const order = sl.map(x => x.label || '').filter((l, i, a) => l && l !== a[i - 1]);
      if (order.length) det.push(`<b>Order:</b> ${order.map(esc).join(' → ')}`);
      if (sg && sg.number) det.push(`<b>Hymn ${esc(sg.number)}</b>`);
      const inf = songInfoText(it); if (inf) det.push(`<b>${esc(inf)}</b>`);
      if (sg) det.push([sg.author, sg.ccli ? 'CCLI ' + sg.ccli : ''].filter(Boolean).map(esc).join(' · ')); }
    else if (it.type === 'presentation' || it.type === 'text') { det.push(`${sl.length} slide${sl.length === 1 ? '' : 's'}`); const t = timerTxt(docOf(it)); if (t) det.push(`<b>Timer:</b> ${esc(t)}`); }
    else if (it.type === 'scripture') det.push(`${sl.length} slide${sl.length === 1 ? '' : 's'}${it.version ? ' · ' + esc(it.version) : ''}`);
    else if (it.type === 'media') { const m = mediaItem(it.mediaId); if (m) det.push(m.type === 'video' ? `Video${it.loop !== false ? ', loops' : ''}${it.audio ? ', with sound' : ''}` : 'Picture'); }
    else if (it.type === 'countdown') det.push(it.atZero === 'next' ? 'then the next item goes live' : '');
    else if (it.type === 'audio') det.push(`Audio${it.loop ? ', loops' : ''}`);
    else if (it.type === 'playlist') det.push(`${sl.length} picture${sl.length === 1 ? '' : 's'} / video${sl.length === 1 ? '' : 's'}, ${+it.secs || 8} s each${it.tag ? `, everything tagged “${esc(it.tag)}”` : ''}${it.loop !== false ? ', loops' : ''}`);
    else if (it.type === 'youtube') det.push('YouTube video');
    if (+it.plan) det.unshift(`<b>⏱ ${s.start ? planClock(s, pi.at[it.id]) + ', ' : ''}${fmtLen(+it.plan)}</b>`);
    if (it.stopAt) det.push(`<b>Stops at ${esc(stopClock(it.id))}</b>, then the next item`);
    if (it.bgMediaId && mediaItem(it.bgMediaId)) det.push(`Background: ${esc(mediaItem(it.bgMediaId).name)}`);
    const kind = ({presentation: 'Slides', scripture: 'Scripture', text: 'Text', song: 'Song', media: 'Media', countdown: 'Countdown', audio: 'Audio', youtube: 'YouTube', playlist: 'Playlist'})[it.type] || it.type;
    rows += `<tr><td class="n">${n}</td><td><div class="t">${esc(itemTitle(it))}</div><div class="k">${esc(kind)}</div></td><td>${det.filter(Boolean).join('<br>')}</td><td class="nt">${esc(it.notes || '')}</td></tr>`;
  }
  return {rows, n};
}
function runSheetHTML(withNotes){
  const s = svc(), {rows, n} = runSheetRows(), sn = withNotes && notesDoc();
  const notesHTML = sn ? `<div class="sn"><h2>Sermon notes</h2>${sn.text.split('\n').map(l => /^#+\s/.test(l) ? `<h3>${esc(l.replace(/^#+\s*/, ''))}</h3>` : `<p>${esc(l) || '&nbsp;'}</p>`).join('')}</div>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(s.name)} — run sheet</title><style>
    @page{margin:14mm 12mm}
    @media screen{body{padding:16px 20px}}
    body{font:11pt/1.35 "Segoe UI",Arial,sans-serif;color:#111;margin:0}
    h1{font-size:18pt;margin:0}.sub{color:#555;margin:2px 0 12px;font-size:9.5pt}
    table{width:100%;border-collapse:collapse}th{text-align:left;font-size:8.5pt;text-transform:uppercase;letter-spacing:.06em;color:#666;border-bottom:2px solid #333;padding:4px 6px}
    td{vertical-align:top;padding:6px;border-bottom:1px solid #ccc}tr{page-break-inside:avoid}
    td.n{width:22px;color:#666;font-weight:600}.t{font-weight:700}.k{font-size:8.5pt;color:#777;text-transform:uppercase;letter-spacing:.05em}
    td.nt{width:30%;font-style:italic;white-space:pre-wrap}
    tr.h td{background:#eee;font-weight:700;text-transform:uppercase;letter-spacing:.06em;font-size:9.5pt;border-bottom:2px solid #999;padding:5px 6px}
    .sn{page-break-before:always}.sn h2{font-size:15pt;margin:0 0 8px}.sn h3{margin:10px 0 2px;font-size:12pt}.sn p{margin:0 0 3px;white-space:pre-wrap}
  </style></head><body><h1>${esc(s.name)}</h1><div class="sub">Run sheet · ${n} item${n === 1 ? '' : 's'}${planInfo(s).total ? ` · ${s.start ? clock12(s.start) + ' to ' + planClock(s, planInfo(s).total) + ', ' : ''}${fmtLen(planInfo(s).total)} planned` : ''} · printed ${esc(new Date().toLocaleString([], {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'}))}</div>
  <table><thead><tr><th>#</th><th>Item</th><th>Details</th><th>Notes</th></tr></thead><tbody>${rows || '<tr><td colspan="4">This schedule is empty.</td></tr>'}</tbody></table>${notesHTML}</body></html>`;
}
function openRunSheet(){
  const has = !!notesDoc();
  const m = modal(`Run sheet · ${svc().name}`, `<div class="row" style="align-items:center;margin-bottom:8px">
      ${has ? '<label class="chk"><input type="checkbox" id="rsNotes"> include the sermon notes (on their own page)</label>' : '<span class="muted">Tip: notes you add under schedule items print in the Notes column.</span>'}
      <div class="grow"></div>${host && host.runSheet ? '<button id="rsPdf">Save as PDF…</button>' : ''}<button class="acc" id="rsPrint">🖨 Print…</button></div>
    <iframe id="rsFrame" style="width:100%;height:62vh;border:1px solid var(--line);border-radius:6px;background:#fff"></iframe>`, null);
  $('.card', m).style.width = 'min(1000px, 95vw)';
  const html = () => runSheetHTML($('#rsNotes', m)?.checked);
  const show = () => { $('#rsFrame', m).srcdoc = html(); }; show();
  if ($('#rsNotes', m)) $('#rsNotes', m).onchange = show;
  const name = svc().name + ' run sheet';
  $('#rsPrint', m).onclick = async () => { if (host && host.runSheet) { const r = await host.runSheet(html(), name, 'print'); if (r && r.error) toast('Could not print: ' + r.error); } else $('#rsFrame', m).contentWindow.print(); };
  if ($('#rsPdf', m)) $('#rsPdf', m).onclick = async () => { const r = await host.runSheet(html(), name, 'pdf'); if (r && r.path) toast('Saved ' + r.path.split(/[\\/]/).pop()); else if (r && r.error) toast('Could not save: ' + r.error); };
}

