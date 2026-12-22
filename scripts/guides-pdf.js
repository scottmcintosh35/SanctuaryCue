'use strict';
// The printable guides: docs/*.md of the list below → docs/pdf/*.pdf (US Letter; also fits A4 when printed "to fit").
//   npm run guides
// Runs in the Electron that is here anyway, so nothing else has to be installed. It knows only the Markdown the guides use:
// headings, paragraphs, lists, tables, quotes, code, pictures, bold, italic and links.
const fs = require('fs'), path = require('path'), os = require('os'), { pathToFileURL } = require('url');
const GUIDES = ['OBS_LIVESTREAM_SETUP', 'AUDIO_SETUP_X32_SSL2', 'AUDIO_MANAGEMENT', 'SERVICE_PLANNING_REHEARSAL', 'PRESENTATION_ANIMATIONS', 'VOLUNTEER_TRAINING', 'MEDIA_LIBRARY'];
const WEB = 'https://github.com/scottmcintosh35/SanctuaryCue/blob/main/docs/';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function inline(s, dir) {
  const code = []; s = esc(s).replace(/`([^`]+)`/g, (_, c) => `\uE000${code.push(c) - 1}\uE000`);
  return s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => `<img alt="${alt}" src="${pathToFileURL(path.join(dir, src))}">`)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) => `<a href="${/^https?:/.test(u) ? u : WEB + u}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/\uE000(\d+)\uE000/g, (_, i) => `<code>${code[i]}</code>`);
}
function toHtml(md, dir) {
  const L = md.replace(/\r\n/g, '\n').split('\n'), out = [], I = s => inline(s, dir), cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => I(c.trim().replace(/\\\|/g, '|')));
  const item = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
  for (let i = 0; i < L.length;) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) { const b = []; for (i++; i < L.length && !/^```/.test(L[i]); i++) b.push(L[i]); i++; out.push(`<pre>${esc(b.join('\n'))}</pre>`); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(l); if (h) { out.push(`<h${h[1].length}>${I(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^>/.test(l)) { const b = []; for (; i < L.length && /^>/.test(L[i]); i++) b.push(L[i].replace(/^>\s?/, '')); out.push(`<blockquote>${toHtml(b.join('\n'), dir)}</blockquote>`); continue; }
    if (/^\|/.test(l)) {
      const rows = []; for (; i < L.length && /^\|/.test(L[i]); i++) rows.push(L[i]);
      const head = cells(rows[0]); out.push(`<table>${head.some(c => c) ? `<thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows.slice(2).map(r => `<tr>${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`); continue;
    }
    if (item.test(l)) {
      const tag = /\d/.test(item.exec(l)[2]) ? 'ol' : 'ul', ind = item.exec(l)[1].length, items = [];
      for (; i < L.length && L[i].trim(); i++) { const m = item.exec(L[i]); if (m && m[1].length === ind) items.push([m[3]]); else items[items.length - 1].push(L[i].slice(Math.min(ind + 2, L[i].search(/\S/)))); }
      out.push(`<${tag}>${items.map(b => { const k = b.findIndex((x, n) => n && item.test(x)); return `<li>${I((k < 0 ? b : b.slice(0, k)).map(x => x.trim()).join(' '))}${k < 0 ? '' : toHtml(b.slice(k).join('\n'), dir)}</li>`; }).join('')}</${tag}>`); continue;
    }
    const b = []; for (; i < L.length && L[i].trim() && !/^(#|>|\||```)/.test(L[i]) && !(b.length && item.test(L[i])); i++) b.push(L[i].trim());
    out.push(`<p>${I(b.join(' '))}</p>`);
  }
  return out.join('\n');
}
const CSS = `body{font:10.5pt/1.45 "Segoe UI",Arial,sans-serif;color:#1a1a1a;margin:0}h1{font-size:21pt;margin:0 0 8px;color:#4a2a6b;line-height:1.2}h2{font-size:14pt;margin:20px 0 6px;color:#4a2a6b;border-bottom:1px solid #d9cfe3;padding-bottom:3px}h3{font-size:11.5pt;margin:14px 0 4px}
h1,h2,h3{break-after:avoid}p{margin:6px 0}ul,ol{margin:6px 0;padding-left:22px}li{margin:3px 0;break-inside:avoid}img{max-width:100%;max-height:4.2in;display:block;margin:10px auto;border:1px solid #ccc;border-radius:4px;break-inside:avoid}
table{border-collapse:collapse;width:100%;margin:8px 0;font-size:9.5pt}th,td{border:1px solid #cfc6d8;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f1ebf6}tr{break-inside:avoid}thead{display:table-header-group}code,pre{font-family:Consolas,monospace;font-size:9pt;background:#f4f2f6;border-radius:3px}code{padding:1px 3px}pre{padding:8px;white-space:pre-wrap}
blockquote{margin:10px 0;padding:6px 12px;border-left:4px solid #8a5cb8;background:#f8f5fb}a{color:#4a2a6b}`;
module.exports = { toHtml, GUIDES };
if (process.versions.electron && !process.env.ELECTRON_RUN_AS_NODE) {
  const { app, BrowserWindow } = require('electron'), docs = path.join(__dirname, '..', 'docs'), version = require('../package.json').version;
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'sancue-guides-')));
  app.whenReady().then(async () => {
    const out = path.join(docs, 'pdf'), tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sancue-guide-page-')), 'guide.html'); fs.mkdirSync(out, { recursive: true });
    const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
    for (const g of GUIDES) {
      const md = fs.readFileSync(path.join(docs, g + '.md'), 'utf8'), title = (/^#\s+(.*)$/m.exec(md) || ['', g])[1];
      fs.writeFileSync(tmp, `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${toHtml(md, docs)}</body></html>`);
      await win.loadFile(tmp);
      const pdf = await win.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { top: 0.6, bottom: 0.7, left: 0.7, right: 0.7 }, displayHeaderFooter: true, headerTemplate: '<span></span>', generateTaggedPDF: true, generateDocumentOutline: true,
        footerTemplate: `<div style="font:8px Segoe UI,Arial;color:#666;width:100%;padding:0 0.7in;display:flex;justify-content:space-between"><span>SanctuaryCue ${version} · ${esc(title)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>` });
      fs.writeFileSync(path.join(out, g + '.pdf'), pdf); console.log(`${g}.pdf  ${Math.round(pdf.length / 1024)} KB`);
    }
    app.quit();
  }).catch(e => { console.error(e); app.exit(1); });
}
