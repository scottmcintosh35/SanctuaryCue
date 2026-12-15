"use strict";
/* --- The Production window (?view=prod): Preview and Program monitors that show exactly what the screens show,
   the cameras with how each one is doing, Take (cut / auto), a T-bar, fade to black, freeze, previous camera,
   framing presets, and what to do if the Program camera stops. It only displays and sends commands: the control
   window (video/production.js) holds the state, so closing this window changes nothing on the screens. --- */
function runProduction(){
  document.title = 'SanctuaryCue — Production';
  document.body.className = 'prod';
  document.body.innerHTML = `<div class="pdtop"><b>🎬 Production</b>
      <span class="pdgrp" id="pdTargets" title="The screens that show the Program camera"></span>
      <span class="grow"></span><span id="pdStatus" class="pdstat"></span>
      <button id="pdCams" title="Add cameras, name them and save framing presets">⚙ Cameras…</button></div>
    <div class="pdmain">
      <div class="pdmon pv"><div class="pdlab"><span>PREVIEW</span><b id="pvName"></b></div><div class="pdscr" id="pvScr"></div><div class="pdpre" id="pvPre"></div></div>
      <div class="pdctl">
        <button id="pdCut" class="pdbig" title="Cut to the Preview camera (Enter)">CUT</button>
        <button id="pdAuto" class="pdbig auto" title="Take the Preview camera with the transition below (Space)">AUTO</button>
        <select id="pdTr" title="Transition for AUTO">${PROD_TR.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
        <label class="pdms"><input id="pdMs" type="number" min="0" max="5000" step="100"> ms</label>
        <div class="pdtbar" title="T-bar: drag down to mix by hand"><input id="pdT" type="range" min="0" max="100" value="0"></div>
        <button id="pdFtb" title="Fade the Program to black and back (B)">FTB</button>
        <button id="pdFrz" title="Freeze the Program picture (F)">Freeze</button>
        <button id="pdPrev" title="Back to the previous camera (P)">↶ Previous</button>
      </div>
      <div class="pdmon pg"><div class="pdlab"><span>PROGRAM</span><b id="pgName"></b></div><div class="pdscr" id="pgScr"></div><div class="pdpre" id="pgPre"></div></div>
    </div>
    <div class="pdscenes"><span class="muted">Scenes</span><span id="pdScenes" class="pdgrp"></span><button class="sm" id="pdScNew" title="Save what is on Preview as a scene">＋ Scene</button>
      <span class="grow"></span><button class="sm" id="pdLay" title="Picture in picture, side by side, camera over the slides…">▦ Layouts…</button></div>
    <div class="pdcams" id="pdGrid"></div>
    <div class="pdfoot"><label>If the Program camera stops: <select id="pdFb">${PROD_FALLBACK.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
      <label id="pdBkL">Backup camera <select id="pdBk"></select></label>
      <span class="grow"></span><span class="muted">Click a camera for Preview · double-click to cut · keys: 1–9 Preview, Alt+1–9 scenes, Space Auto, Enter Cut, B black, F freeze, P previous</span></div>`;
  const $p = s => document.querySelector(s), m = receiverMedia();
  const pv = createStage($p('#pvScr'), m.mediaURL, {yt: 'mute'}), pg = createStage($p('#pgScr'), m.mediaURL, {yt: 'mute'});
  const cmd = o => rsend({type: 'prod', ...o});
  let L = null, tiles = new Map(), tdrag = false;
  const target = () => (L.prod.cfg.targets[0] || 'stream'), camOf = id => L.prod.cams.find(c => c.id === id) || L.prod.layouts.find(c => c.id === id);
  const routeOf = c => c.spec ? {layout: c.spec, camId: c.id} : {dev: c.dev, frame: L.prod.st.pvFrames[c.id] || L.prod.st.frames[c.id] || null, camId: c.id};
  // the monitors: Program is the first Program screen as it is; Preview is that screen with the Preview camera on it
  function monitors(){
    const P = L.prod.st, k = target(), c = camOf(P.preview);
    pg.render({...screenState(L, k), transition: 0});
    const cams = {...L.cams, [k]: c ? routeOf(c) : null};
    pv.render({...screenState({...L, cams, black: false}, k), transition: 0});
  }
  function presets(el, id, on){
    const c = camOf(id); if (!c) { el.innerHTML = ''; return; }
    if (c.spec) { el.innerHTML = `<span class="muted">Layout</span><button class="sm" data-ly="${c.id}">✎ Edit layout</button>`; el.querySelector('[data-ly]').onclick = () => cmd({cmd: 'layouts', id: c.id}); return; }
    const st = L.prod.st, fr = on === 'pv' ? st.pvFrames[id] || st.frames[id] : st.frames[id];
    el.innerHTML = [{id: 'full', name: 'Full', z: 1, x: 0, y: 0}, ...c.presets].map(p => `<button class="sm ${camSameFrame(fr, p) ? 'on' : ''}" data-pp="${p.id}">${p.thumb ? `<img src="${p.thumb}" alt="">` : ''}${esc(p.name)}</button>`).join('');
    el.querySelectorAll('[data-pp]').forEach(b => b.onclick = () => cmd({cmd: 'preset', cam: id, preset: b.dataset.pp, on}));
  }
  function grid(){
    const P = L.prod.st, G = $p('#pdGrid');
    if (!L.prod.cams.length && !L.prod.layouts.length) { G.innerHTML = '<p class="muted">No cameras yet. <b>⚙ Cameras…</b> adds a USB camera, a capture card or a Mevo.</p>'; tiles.clear(); return; }
    const want = L.prod.cams.map(c => c.id + JSON.stringify(c.dev)).join() + '|' + L.prod.layouts.map(l => l.id + srcKey({kind: 'layout', ...l.spec})).join();
    if (G.dataset.k !== want) {   // build the tiles once per camera list, so the pictures keep running
      G.dataset.k = want; G.innerHTML = ''; tiles.clear();
      L.prod.cams.forEach((c, i) => {
        const t = document.createElement('div'); t.className = 'pdcam'; t.dataset.id = c.id;
        t.innerHTML = `<div class="pdpic"></div><div class="pdcn"><b>${i + 1}</b> ${esc(c.name)}<span class="pdh"></span></div>`;
        const pic = camPicture(c.dev, {label: false}); t.querySelector('.pdpic').appendChild(pic);
        t.onclick = () => cmd({cmd: 'preview', cam: c.id}); t.ondblclick = () => cmd({cmd: 'cut', cam: c.id});
        G.appendChild(t); tiles.set(c.id, {t, pic, meter: camMeter(pic.video)});
      });
      L.prod.layouts.forEach(l => {   // layouts: a live small picture of each (the slide's box shows a placeholder here)
        const t = document.createElement('div'); t.className = 'pdcam lay'; t.dataset.id = l.id;
        t.innerHTML = `<div class="pdpic"></div><div class="pdcn"><b>▦</b> ${esc(l.name)}<span class="pdh muted">Layout</span></div>`;
        const pic = layoutPicture(l.spec, {label: false}); t.querySelector('.pdpic').appendChild(pic);
        t.onclick = () => cmd({cmd: 'preview', cam: l.id}); t.ondblclick = () => cmd({cmd: 'cut', cam: l.id});
        G.appendChild(t); tiles.set(l.id, {t, pic, lay: true});
      }); }
    for (const l of L.prod.layouts) { const x = tiles.get(l.id); if (x && x.lay) x.pic.applyOwn(l.spec); }
    for (const [id, x] of tiles) { x.t.classList.toggle('pv', id === P.preview); x.t.classList.toggle('pg', id === P.program && !P.black); x.t.classList.toggle('fail', id === P.failed); }
  }
  // how each camera is doing: frames a second and size actually arriving, a picture that stopped, or no signal
  setInterval(() => { const now = performance.now();
    for (const [, x] of tiles) { if (x.lay) continue; const v = x.pic.video, h = x.t.querySelector('.pdh');
      const [s, cls] = x.pic.classList.contains('off') ? ['No signal', 'bad'] : !v.videoWidth ? ['Starting…', 'warn']
        : x.meter.last && now - x.meter.last > 2000 ? ['Picture stopped', 'bad'] : [`${x.meter.fps || '…'} fps · ${v.videoHeight}p`, 'ok'];
      h.textContent = s; h.className = 'pdh ' + cls; } }, 1000);
  function ui(){
    const P = L.prod.st, cfg = L.prod.cfg;
    $p('#pdTargets').innerHTML = CAM_SCREENS.map(([k, n]) => `<button class="sm ${cfg.targets.includes(k) ? 'on' : ''}" data-tg="${k}">${n}</button>`).join('');
    $p('#pdTargets').querySelectorAll('[data-tg]').forEach(b => b.onclick = () => { const k = b.dataset.tg;
      cmd({cmd: 'targets', targets: cfg.targets.includes(k) ? cfg.targets.filter(x => x !== k) : [...cfg.targets, k]}); });
    const pvc = camOf(P.preview), pgc = camOf(P.program);
    $p('#pvName').textContent = pvc ? pvc.name : 'click a camera';
    $p('#pgName').textContent = P.black ? 'Black' : pgc ? pgc.name + (P.freeze ? ' · frozen' : '') : 'no camera';
    $p('#pdStatus').innerHTML = !cfg.targets.length ? '<span class="bad">Program goes to no screen: choose one on the left</span>'
      : `● Program on ${cfg.targets.map(k => CAM_SCREENS.find(s => s[0] === k)[1]).join(', ')}` + (P.failed ? ` · <span class="bad">⚠ ${esc(camOf(P.failed)?.name || '')} stopped</span>` : '');
    if (document.activeElement !== $p('#pdTr')) $p('#pdTr').value = cfg.tr.mode;
    if (document.activeElement !== $p('#pdMs')) $p('#pdMs').value = cfg.tr.ms;
    $p('#pdMs').disabled = cfg.tr.mode === 'cut';
    $p('#pdFtb').classList.toggle('on', !!P.black); $p('#pdFrz').classList.toggle('on', !!P.freeze);
    if (!tdrag) $p('#pdT').value = P.mix ? Math.round(P.mix.a * 100) : 0;
    $p('#pdFb').value = cfg.fallback.mode;
    $p('#pdBk').innerHTML = '<option value="">choose…</option>' + L.prod.cams.map(c => `<option value="${c.id}" ${c.id === cfg.fallback.backup ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    $p('#pdBkL').style.display = cfg.fallback.mode === 'backup' ? '' : 'none';
    presets($p('#pvPre'), P.preview, 'pv'); presets($p('#pgPre'), P.program, 'pg');
    const S = $p('#pdScenes');
    const at = (s, id, pv) => s.src === id && (!s.frame || camSameFrame(pv ? P.pvFrames[id] || P.frames[id] : P.frames[id], s.frame));   // a scene is on Preview / Program when its source and framing are
    S.innerHTML = L.prod.scenes.length ? L.prod.scenes.map((s, i) => `<span class="pdsc ${at(s, P.program) && !P.black ? 'pg' : at(s, P.preview, true) ? 'pv' : ''}"><button class="sm" data-sc="${s.id}" title="Click: on Preview · double-click: take it now${i < 9 ? ` · Alt+${i + 1}` : ''}">${esc(s.name)}</button><button class="sm" data-scgo="${s.id}" title="Take it now">▶</button><button class="sm" data-sced="${s.id}" title="Edit">✎</button></span>`).join('')
      : '<span class="muted">None yet: frame a camera or pick a layout on Preview, then ＋ Scene</span>';
    S.querySelectorAll('[data-sc]').forEach(b => { b.onclick = () => cmd({cmd: 'scene', scene: b.dataset.sc}); b.ondblclick = () => cmd({cmd: 'scene', scene: b.dataset.sc, go: true}); });
    S.querySelectorAll('[data-scgo]').forEach(b => b.onclick = () => cmd({cmd: 'scene', scene: b.dataset.scgo, go: true}));
    S.querySelectorAll('[data-sced]').forEach(b => b.onclick = () => cmd({cmd: 'sceneEdit', id: b.dataset.sced}));
  }
  const settings = () => cmd({cmd: 'settings', tr: {mode: $p('#pdTr').value, ms: +$p('#pdMs').value}, fallback: {mode: $p('#pdFb').value, backup: $p('#pdBk').value}});
  $p('#pdTr').onchange = settings; $p('#pdMs').onchange = settings; $p('#pdFb').onchange = settings; $p('#pdBk').onchange = settings;
  $p('#pdCut').onclick = () => cmd({cmd: 'cut'}); $p('#pdAuto').onclick = () => cmd({cmd: 'auto'});
  $p('#pdFtb').onclick = () => cmd({cmd: 'black'}); $p('#pdFrz').onclick = () => cmd({cmd: 'freeze'}); $p('#pdPrev').onclick = () => cmd({cmd: 'previous'});
  $p('#pdCams').onclick = () => cmd({cmd: 'cameras'});
  $p('#pdLay').onclick = () => cmd({cmd: 'layouts', id: L && camOf(L.prod.st.preview)?.spec ? L.prod.st.preview : undefined});
  $p('#pdScNew').onclick = () => cmd({cmd: 'sceneEdit'});
  const T = $p('#pdT');
  T.oninput = () => { tdrag = true; cmd({cmd: 'tbar', a: T.value / 100}); };
  T.onchange = () => { tdrag = false; if (+T.value >= 100) T.value = 0; };
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input,select')) return;
    const n = /^[1-9]$/.test(e.key) ? +e.key : 0;
    if (n && e.altKey && L && L.prod.scenes[n - 1]) { cmd({cmd: 'scene', scene: L.prod.scenes[n - 1].id, go: e.shiftKey}); e.preventDefault(); }
    else if (n && L && L.prod && L.prod.cams[n - 1]) { cmd({cmd: e.shiftKey ? 'cut' : 'preview', cam: L.prod.cams[n - 1].id}); e.preventDefault(); }
    else if (e.key === ' ') { cmd({cmd: 'auto'}); e.preventDefault(); }
    else if (e.key === 'Enter') { cmd({cmd: 'cut'}); e.preventDefault(); }
    else if (e.key === 'b' || e.key === 'B') cmd({cmd: 'black'});
    else if (e.key === 'f' || e.key === 'F') cmd({cmd: 'freeze'});
    else if (e.key === 'p' || e.key === 'P') cmd({cmd: 'previous'});
    else rsend({type: 'key', key: e.key});   // arrows and the rest still move the slides
  });
  listen(d => {
    if (d.type === 'media') return m.onMedia(d.id, d.blob);
    if (d.type === 'forget') return m.forget(d.id);
    if (d.type !== 'live' || !d.live.prod) return;
    L = d.live; grid(); ui(); monitors();
  });
  rsend({type: 'hello'});
}
