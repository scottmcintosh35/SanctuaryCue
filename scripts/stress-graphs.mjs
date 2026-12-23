// Graphs of a stress test (1.46.1): node scripts/stress-graphs.mjs <stress-samples-….json> <out.svg> ["title"]
// One small graph for each measure over the time of the run, each with its own scale from zero and one line, so nothing
// has to be told apart by colour. The figures at the right are the first and the last hour (or quarter, in a shorter
// run). A static SVG: the numbers are in the report's tables.
import fs from 'node:fs';

const [src, out, title = 'Stress test'] = process.argv.slice(2);
if (!src || !out) { console.error('node scripts/stress-graphs.mjs <samples.json> <out.svg> ["title"]'); process.exit(1); }
const { samples } = JSON.parse(fs.readFileSync(src, 'utf8')), MB = 1048576;
const proc = n => s => ((s.procs || []).find(p => p.name === n) || {}).mb;
const names = [...new Set(samples.flatMap(s => (s.procs || []).map(p => p.name)))].filter(n => !/^FFmpeg for/.test(n));
const top = names.map(n => [n, Math.max(...samples.map(proc(n)).filter(Number.isFinite))]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);
const LABEL = { 'Worship Presentation': 'Console and the screens it opens' };
const panels = [['Memory, all processes (MB)', s => s.mem / MB], ['Processor (% of the computer)', s => s.cpu / (s.cpus || 1)],
  ...(samples.some(s => s.full && s.full.gpu != null) ? [['Graphics chip (% of its busiest engine)', s => s.full && s.full.gpu]] : []),
  ...(samples.some(s => s.full) ? [['Console: slowest answer (ms)', s => s.full && s.full.console && s.full.console.max]] : []),
  ['Main process: JavaScript (MB)', s => s.main && s.main.heap / MB], ['Console: JavaScript (MB)', s => s.ctl && s.ctl.heap / MB],
  ['Console: elements', s => s.ctl && s.ctl.nodes], ['Console: listeners', s => s.ctl && s.ctl.listeners],
  ...top.map(n => [`${LABEL[n] || n} (MB)`, proc(n)])];
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const COLS = 3, PW = 380, PH = 170, GAP = 24, L = 46, R = 12, T = 34, B = 24, W = COLS * PW + (COLS + 1) * GAP, HEAD = 70;
const last = samples.at(-1).t, part = last >= 7200 ? 3600 : last / 4, partName = last >= 7200 ? 'hour' : 'quarter';
const nice = v => { if (!(v > 0)) return 1; const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(k => k * p).find(k => k >= v); };
const num = v => v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 20 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const cell = ([name, get], i) => {
  const pts = samples.map(s => [s.t, get(s)]).filter(p => Number.isFinite(p[1])); if (pts.length < 2) return '';
  const x0 = GAP + (i % COLS) * (PW + GAP), y0 = HEAD + Math.floor(i / COLS) * (PH + GAP), max = nice(Math.max(...pts.map(p => p[1]))), w = PW - L - R, h = PH - T - B;
  const X = t => x0 + L + t / last * w, Y = v => y0 + T + h - v / max * h;
  const a = mean(pts.filter(p => p[0] <= pts[0][0] + part).map(p => p[1])), b = mean(pts.filter(p => p[0] >= last - part).map(p => p[1]));
  const step = last >= 14400 ? 7200 : last >= 7200 ? 3600 : 900, ticks = []; for (let t = 0; t <= last + 60; t += step) ticks.push(Math.min(t, last));
  return `<text x="${x0}" y="${y0 + 14}" class="n">${esc(name)}</text><text x="${x0 + PW - R}" y="${y0 + 14}" class="v" text-anchor="end">${num(a)} → ${num(b)}</text>` +
    [0, .5, 1].map(k => `<line x1="${x0 + L}" x2="${x0 + PW - R}" y1="${Y(max * k)}" y2="${Y(max * k)}" class="${k ? 'g' : 'b'}"/><text x="${x0 + L - 6}" y="${Y(max * k) + 4}" class="t" text-anchor="end">${num(max * k)}</text>`).join('') +
    ticks.map(t => `<text x="${X(t)}" y="${y0 + PH - 6}" class="t" text-anchor="${t === 0 ? 'start' : 'middle'}">${last >= 7200 ? Math.round(t / 3600) + ' h' : Math.round(t / 60) + ' min'}</text>`).join('') +
    `<polyline points="${pts.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}"/>`;
};
const H = HEAD + Math.ceil(panels.length / COLS) * (PH + GAP);
fs.writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}: ${panels.length} measures over time"><style>text{font-family:Segoe UI,system-ui,sans-serif;fill:#191919}.h{font-size:20px;font-weight:600}.s,.t{fill:#666666}.s{font-size:13px}.t{font-size:11px}.n{font-size:13px;font-weight:600}.v{font-size:13px;fill:#666666}.g{stroke:#e7e7e7}.b{stroke:#bbbbbb}polyline{fill:none;stroke:#257de0;stroke-width:1.8;stroke-linejoin:round}</style><rect width="100%" height="100%" fill="#ffffff"/><text x="${GAP}" y="32" class="h">${esc(title)}</text><text x="${GAP}" y="52" class="s">Top right of each graph: the average of the first ${partName} → the last ${partName}. Every scale starts at zero.</text>${panels.map(cell).join('')}</svg>\n`);
console.log(`${out}: ${panels.length} graphs from ${samples.length} samples`);
