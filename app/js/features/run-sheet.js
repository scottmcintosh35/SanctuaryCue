"use strict";
/* ------------------------------------------------------------------ */
/* Run sheet: the schedule on paper, for the pastor, band and sound    */
/* ------------------------------------------------------------------ */
function runSheetRows(s = svc(), o = {}){
  const pi = planInfo(s); let n = 0, rows = '';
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
    if (+it.plan || (s.start && it.at)) det.unshift(`<b>⏱ ${[s.start ? planClock(s, pi.at[it.id]) : '', +it.plan ? fmtLen(+it.plan) : ''].filter(Boolean).join(', ')}</b>${pi.over[it.id] ? ` (fixed at ${clock12(it.at)}: ${fmtLen(pi.over[it.id])} late)` : ''}`);
    if (it.who) det.unshift(`<b>${esc(it.who)}</b>`);
    if (it.stopAt) det.push(`<b>Stops at ${esc(clock12(it.stopAt))}</b>, then the next item`);
    if (it.bgMediaId && mediaItem(it.bgMediaId)) det.push(`Background: ${esc(mediaItem(it.bgMediaId).name)}`);
    const kind = ({presentation: 'Slides', scripture: 'Scripture', text: 'Text', song: 'Song', media: 'Media', countdown: 'Countdown', audio: 'Audio', youtube: 'YouTube', playlist: 'Playlist'})[it.type] || it.type;
    rows += `<tr><td class="n">${n}</td><td><div class="t">${esc(itemTitle(it))}</div><div class="k">${esc(kind)}</div></td><td>${det.filter(Boolean).join('<br>')}</td><td class="nt">${esc(it.notes || '')}${o.tech && it.tech ? `<div class="tech">${esc(it.tech)}</div>` : ''}</td></tr>`;
  }
  return {rows, n};
}
const SHEET_CSS = `@page{margin:14mm 12mm}
    @media screen{body{padding:16px 20px}}
    body{font:11pt/1.35 "Segoe UI",Arial,sans-serif;color:#111;margin:0}
    h1{font-size:18pt;margin:0}.sub{color:#555;margin:2px 0 12px;font-size:9.5pt}
    table{width:100%;border-collapse:collapse}th{text-align:left;font-size:8.5pt;text-transform:uppercase;letter-spacing:.06em;color:#666;border-bottom:2px solid #333;padding:4px 6px}
    td{vertical-align:top;padding:6px;border-bottom:1px solid #ccc}tr{page-break-inside:avoid}
    td.n{width:22px;color:#666;font-weight:600}.t{font-weight:700}.k{font-size:8.5pt;color:#777;text-transform:uppercase;letter-spacing:.05em}
    td.nt{width:30%;font-style:italic;white-space:pre-wrap}.tech{font-style:normal;font-family:Consolas,monospace;font-size:9.5pt;margin-top:3px}
    tr.h td{background:#eee;font-weight:700;text-transform:uppercase;letter-spacing:.06em;font-size:9.5pt;border-bottom:2px solid #999;padding:5px 6px}
    .team{columns:2;column-gap:10mm;margin:0 0 10px;font-size:10pt}.team div{break-inside:avoid;padding:2px 0;border-bottom:1px dotted #bbb;display:flex;gap:8px}.team span{color:#555;flex:0 0 42%}.none{color:#b00020}
    h2.p{font-size:11pt;margin:12px 0 4px}.pn{white-space:pre-wrap;margin:0 0 8px}.td{list-style:none;padding:0;margin:0;columns:2}
    .sn{page-break-before:always}.sn h2{font-size:15pt;margin:0 0 8px}.sn h3{margin:10px 0 2px;font-size:12pt}.sn p{margin:0 0 3px;white-space:pre-wrap}`;
const printedOn = () => `printed ${esc(new Date().toLocaleString([], {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'}))}`;
// withNotes: the sermon notes too. o (1.43): the parts of the plan to print: team, tech, notes, tasks.
function runSheetHTML(withNotes, o = {}, s = svc()){
  const {rows, n} = runSheetRows(s, o), sn = withNotes && s.notes && s.notes.text && s.notes.text.trim() ? s.notes : null, p = s.plan, pi = planInfo(s);
  const notesHTML = sn ? `<div class="sn"><h2>Sermon notes</h2>${sn.text.split('\n').map(l => /^#+\s/.test(l) ? `<h3>${esc(l.replace(/^#+\s*/, ''))}</h3>` : `<p>${esc(l) || '&nbsp;'}</p>`).join('')}</div>` : '';
  const team = o.team && p && p.team.length ? `<div class="team">${p.team.map(t => `<div><span>${esc(t.role)}</span><b class="${t.name && t.ok !== 'no' ? '' : 'none'}">${esc(t.name || '—')}${t.ok === 'no' ? ' (can’t come)' : ''}</b></div>`).join('')}</div>` : '';
  const pn = p ? [o.notes && p.notes.team && ['For the worship team', p.notes.team], o.tech && p.notes.tech && ['Technical', p.notes.tech], o.tech && p.notes.production && ['Livestream and cameras', p.notes.production]].filter(Boolean).map(([h, t]) => `<h2 class="p">${h}</h2><p class="pn">${esc(t)}</p>`).join('') : '';
  const td = o.tasks && p && p.tasks.length ? `<h2 class="p">To do</h2><ul class="td">${p.tasks.map(t => `<li>${t.done ? '☑' : '☐'} ${esc(t.t)}</li>`).join('')}</ul>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(s.name)} — run sheet</title><style>
    ${SHEET_CSS}
  </style></head><body><h1>${esc(s.name)}</h1><div class="sub">${s.date ? esc(fmtDay(s.date, true)) + ' · ' : ''}Run sheet · ${n} item${n === 1 ? '' : 's'}${pi.total ? ` · ${s.start ? clock12(s.start) + ' to ' + planClock(s, pi.total) + ', ' : ''}${fmtLen(pi.total)} planned` : s.start ? ' · starts at ' + clock12(s.start) : ''} · ${printedOn()}</div>${team}
  <table><thead><tr><th>#</th><th>Item</th><th>Details</th><th>Notes</th></tr></thead><tbody>${rows || '<tr><td colspan="4">This schedule is empty.</td></tr>'}</tbody></table>${pn}${td}${notesHTML}</body></html>`;
}
// A printable page with its choices beside it: opts [[key, label, on]]
function openPrintable(title, name, opts, build, back){
  const m = modal(title, `<div class="row" style="align-items:center;margin-bottom:8px;flex-wrap:wrap">${opts.map(([k, l, on]) => `<label class="chk"><input type="checkbox" data-po="${k}" ${k === 'sermon' ? 'id="rsNotes"' : ''} ${on ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
      <div class="grow"></div>${host && host.runSheet ? '<button id="rsPdf">Save as PDF…</button>' : ''}<button class="acc" id="rsPrint">🖨 Print…</button></div>
    <iframe id="rsFrame" title="How it will look on paper" style="width:100%;height:62vh;border:1px solid var(--line);border-radius:6px;background:#fff"></iframe>`, null);
  $('.card', m).style.width = 'min(1000px, 95vw)';
  const html = () => build(Object.fromEntries([...m.querySelectorAll('[data-po]')].map(c => [c.dataset.po, c.checked])));
  const show = () => { $('#rsFrame', m).srcdoc = html(); }; show(); m.querySelectorAll('[data-po]').forEach(c => c.onchange = show);
  $('#rsPrint', m).onclick = async () => { if (host && host.runSheet) { const r = await host.runSheet(html(), name, 'print'); if (r && r.error) toast('Could not print: ' + r.error); } else $('#rsFrame', m).contentWindow.print(); };
  if ($('#rsPdf', m)) $('#rsPdf', m).onclick = async () => { const r = await host.runSheet(html(), name, 'pdf'); if (r && r.path) toast('Saved ' + r.path.split(/[\\/]/).pop()); else if (r && r.error) toast('Could not save: ' + r.error); };
  if (back) m.querySelector('[data-x]').addEventListener('click', () => setTimeout(back));
}
function openRunSheet(svcId){
  const s = db.services.find(x => x.id === svcId) || svc(), p = s.plan, opts = [];
  if (p && p.team.length) opts.push(['team', 'Team', true]);
  if (p && p.notes.team) opts.push(['notes', 'Worship team notes', true]);
  if ((p && (p.notes.tech || p.notes.production)) || s.items.some(i => i.tech)) opts.push(['tech', 'Technical instructions', true]);
  if (p && p.tasks.length) opts.push(['tasks', 'To-do list', false]);
  if (s.notes && s.notes.text && s.notes.text.trim()) opts.push(['sermon', 'Sermon notes (on their own page)', false]);
  openPrintable(`Run sheet · ${s.name}`, s.name + ' run sheet', opts, o => runSheetHTML(o.sermon, o, s));
}
/* What is planned in a week or a month, with who does what (1.43) */
function planOverviewHTML(from, to, o = {}){
  const l = db.services.filter(s => s.date && s.date >= from && s.date <= to && !s.archived).sort((a, b) => a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || '')), today = localDay();
  const open = o.open ? recurOpen(db.recur, db.services, from > today ? from : today, to) : [], roles = [...new Set(l.flatMap(s => s.plan ? s.plan.team.map(t => t.role) : []))];
  const names = (s, r) => (s.plan ? s.plan.team.filter(t => t.role === r) : []).map(t => t.name ? `${esc(t.name)}${t.ok === 'no' ? ' <span class="none">(can’t come)</span>' : t.ok === 'yes' ? '' : ' ?'}` : '<span class="none">—</span>').join('<br>');
  const songs = s => s.items.filter(i => i.type === 'song').map(i => esc(itemTitle(i))).join('<br>');
  const wide = l.length > 5, title = `${fmtDay(from, true)} to ${fmtDay(to, true)}`, head = s => `<b>${esc(fmtDay(s.date))}</b>${s.start ? '<br>' + esc(clock12(s.start)) : ''}<br>${esc(s.name)}`;
  // a service in each column when there are few; else a service in each row
  const table = !l.length ? '<p>No services are planned in these days.</p>' : wide
    ? `<table><thead><tr><th>Service</th><th>Team</th>${o.songs ? '<th>Songs</th>' : ''}</tr></thead><tbody>${l.map(s => `<tr><td style="width:24%">${head(s)}</td><td>${s.plan ? s.plan.team.map(t => `<span class="k">${esc(t.role)}:</span> ${t.name ? esc(t.name) + (t.ok === 'no' ? ' <span class="none">(can’t come)</span>' : t.ok === 'yes' ? '' : ' ?') : '<span class="none">—</span>'}`).join(' · ') : ''}</td>${o.songs ? `<td>${songs(s)}</td>` : ''}</tr>`).join('')}</tbody></table>`
    : `<table><thead><tr><th></th>${l.map(s => `<th style="text-transform:none;letter-spacing:0;font-size:10pt;color:#111">${head(s)}</th>`).join('')}</tr></thead><tbody>${roles.map(r => `<tr><td class="k">${esc(r)}</td>${l.map(s => `<td>${names(s, r)}</td>`).join('')}</tr>`).join('')}${o.songs ? `<tr><td class="k">Songs</td>${l.map(s => `<td>${songs(s)}</td>`).join('')}</tr>` : ''}<tr><td class="k">Preparation</td>${l.map(s => `<td>${s.plan ? esc(planProgressText(planProgress(s.plan))) : ''}</td>`).join('')}</tr></tbody></table>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Service plan</title><style>${SHEET_CSS}</style></head><body><h1>${esc(db.settings.churchName)}: services</h1><div class="sub">${esc(title)} · ${printedOn()}</div>${table}
    ${open.length ? `<h2 class="p">Not prepared yet</h2><p class="pn">${open.map(x => `${esc(fmtDay(x.date))}: ${esc(x.r.name)}`).join('\n')}</p>` : ''}${l.some(s => s.plan && s.plan.team.some(t => t.name && t.ok !== 'yes' && t.ok !== 'no')) ? '<p class="sub">? = not confirmed yet</p>' : ''}</body></html>`;
}
const openPlanOverview = (from, to, back) => openPrintable('Services and teams', `Services ${from} to ${to}`, [['songs', 'Songs', true], ...(db.recur.length ? [['open', 'Regular services without a schedule', true]] : [])], o => planOverviewHTML(from, to, o), back);
