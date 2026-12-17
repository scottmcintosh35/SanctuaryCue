"use strict";
/* --- foldback layout designer: drag and resize the parts of a foldback screen --- */
const FB_PARTS = {current: 'Current slide', next: 'Next slide', clock: 'Clock', timer: 'Timer', message: 'Stage message', notes: 'Sermon notes', mirror: 'What the audience sees', info: 'Key & tempo', plan: 'Service timing'};
const FB_PRESETS = {
  std: {n: 'Current + next', boxes: [{k: 'clock', x: 1, y: 1, w: 22, h: 10}, {k: 'info', x: 24, y: 1, w: 44, h: 10}, {k: 'timer', x: 69, y: 1, w: 30, h: 10}, {k: 'current', x: 1, y: 12, w: 98, h: 52}, {k: 'message', x: 1, y: 65, w: 98, h: 10}, {k: 'next', x: 1, y: 76, w: 98, h: 23}]},
  preacher: {n: 'Preacher: notes and timer', boxes: [{k: 'clock', x: 1, y: 1, w: 24, h: 12}, {k: 'message', x: 26, y: 1, w: 38, h: 12}, {k: 'timer', x: 65, y: 1, w: 34, h: 18}, {k: 'notes', x: 1, y: 14, w: 63, h: 85}, {k: 'current', x: 65, y: 20, w: 34, h: 50, fs: 60}, {k: 'next', x: 65, y: 71, w: 34, h: 28, fs: 60}]},
  band: {n: 'Band: big words and chords', boxes: [{k: 'info', x: 1, y: 1, w: 30, h: 10}, {k: 'message', x: 32, y: 1, w: 44, h: 10}, {k: 'clock', x: 77, y: 1, w: 22, h: 10}, {k: 'current', x: 1, y: 12, w: 98, h: 62, fs: 120}, {k: 'next', x: 1, y: 75, w: 98, h: 24}]},
  audience: {n: 'Audience view + next', boxes: [{k: 'mirror', x: 1, y: 1, w: 62, h: 62}, {k: 'clock', x: 64, y: 1, w: 35, h: 13}, {k: 'timer', x: 64, y: 15, w: 35, h: 15}, {k: 'message', x: 64, y: 31, w: 35, h: 14}, {k: 'info', x: 64, y: 46, w: 35, h: 17}, {k: 'next', x: 1, y: 64, w: 98, h: 35}]}
};
// r: 'foldback' or 'foldback2'; own (1.37): one of the church's own confidence outputs (its fb settings are designed)
function openFoldbackDesigner(r, own){
  const sc = db.settings.screens, f = own ? own.fb : sc[r]; if (!f) return;
  const scrName = own ? own.name : SCREEN_NAMES[r], scrOpen = own ? outputOpenNow(own.id) : screenOpen(r);
  if (!(f.boxes || []).length) f.boxes = structuredClone(FB_PRESETS.std.boxes);
  let sel = 0, saveT = null;
  const commit = () => { f.layout = 'custom'; clearTimeout(saveT); saveT = setTimeout(() => { save(); syncScreens(); }, 300); broadcast(); };
  const m = modal(`${scrName}: your own layout`, `
    <p class="muted" style="margin-top:0">Drag the boxes to move them and the corner to resize them. The ${esc(scrName)} changes as you go${scrOpen ? '' : ' (open it with ▶ Screens to watch)'}.</p>
    <div style="display:grid;grid-template-columns:1fr 210px;gap:14px;align-items:start"><div class="fbd" id="fbd"></div><div>
      <div class="side-h" style="margin-top:0">Show on this screen</div><div id="fbParts"></div>
      <div class="side-h">Selected box</div><div id="fbSel" class="muted" style="font-size:12px"></div>
      <div class="side-h">Start from</div><div id="fbPre"></div></div></div>`);
  m.querySelector('.card').style.width = 'min(1000px, 96vw)';
  const D = $('#fbd', m), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), snap = v => Math.round(v);
  const draw = () => {
    D.innerHTML = f.boxes.map((b, i) => `<div class="bx ${i === sel ? 'sel' : ''}" data-i="${i}" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%">${esc(FB_PARTS[b.k] || b.k)}${b.fs && b.fs !== 100 ? ` · ${b.fs}%` : ''}<span class="rz" data-rz="${i}"></span></div>`).join('');
    $('#fbParts', m).innerHTML = Object.entries(FB_PARTS).map(([k, n]) => `<label class="chk" style="display:flex"><input type="checkbox" data-part="${k}" ${f.boxes.some(b => b.k === k) ? 'checked' : ''}> ${esc(n)}</label>`).join('');
    const b = f.boxes[sel];
    $('#fbSel', m).innerHTML = b ? `<b style="color:var(--fg)">${esc(FB_PARTS[b.k])}</b><label style="display:block;margin-top:6px">Text size <span id="fbFsV">${b.fs || 100}%</span></label><input type="range" id="fbFs" min="40" max="200" step="10" value="${b.fs || 100}" style="width:100%">
      <div class="row" style="margin-top:6px;gap:4px"><button class="sm" id="fbFront" title="Bring to the front">To front</button><button class="sm" id="fbDel">Remove</button></div>` : 'Click a box.';
    $('#fbPre', m).innerHTML = Object.entries(FB_PRESETS).map(([k, p]) => `<button class="sm" data-pre="${k}" style="display:block;width:100%;margin:0 0 4px;text-align:left">${esc(p.n)}</button>`).join('');
    wire();
  };
  const wire = () => {
    D.querySelectorAll('.bx').forEach(el => el.onpointerdown = e => {
      const i = +el.dataset.i, b = f.boxes[i], resize = !!e.target.dataset.rz, R = D.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, s = {...b};
      if (sel !== i) { sel = i; draw(); } const box = D.querySelector(`[data-i="${i}"]`); try { box.setPointerCapture(e.pointerId); } catch {} e.preventDefault();
      box.onpointermove = ev => { const dx = (ev.clientX - x0) / R.width * 100, dy = (ev.clientY - y0) / R.height * 100;
        if (resize) { b.w = clamp(snap(s.w + dx), 6, 100 - b.x); b.h = clamp(snap(s.h + dy), 5, 100 - b.y); }
        else { b.x = clamp(snap(s.x + dx), 0, 100 - b.w); b.y = clamp(snap(s.y + dy), 0, 100 - b.h); }
        Object.assign(box.style, {left: b.x + '%', top: b.y + '%', width: b.w + '%', height: b.h + '%'}); commit(); };
      box.onpointerup = () => { box.onpointermove = box.onpointerup = null; };
    });
    m.querySelectorAll('[data-part]').forEach(c => c.onchange = () => { const k = c.dataset.part;
      if (c.checked) { f.boxes.push({k, x: 30, y: 35, w: 40, h: k === 'current' || k === 'notes' || k === 'mirror' ? 40 : 15}); sel = f.boxes.length - 1; }
      else { f.boxes = f.boxes.filter(b => b.k !== k); sel = Math.min(sel, f.boxes.length - 1); }
      commit(); draw(); });
    if ($('#fbFs', m)) $('#fbFs', m).oninput = e => { f.boxes[sel].fs = +e.target.value; $('#fbFsV', m).textContent = e.target.value + '%'; commit(); };
    if ($('#fbFs', m)) $('#fbFs', m).onchange = draw;
    if ($('#fbFront', m)) $('#fbFront', m).onclick = () => { const [b] = f.boxes.splice(sel, 1); f.boxes.push(b); sel = f.boxes.length - 1; commit(); draw(); };
    if ($('#fbDel', m)) $('#fbDel', m).onclick = () => { f.boxes.splice(sel, 1); sel = Math.max(0, sel - 1); commit(); draw(); };
    m.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { f.boxes = structuredClone(FB_PRESETS[b.dataset.pre].boxes); sel = 0; commit(); draw(); });
  };
  draw(); commit();
}

