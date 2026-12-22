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
      <button id="pdPriv" title="Show the privacy screen on the livestream only (P stays Previous). Right-click to set it up.">🔓 Privacy</button>
      <button id="pdRec" title="Record the Stream window with the sound mix">● Record</button><span id="pdRecT" class="pdrect"></span><select id="pdRecW" title="What to record: the livestream's picture with the sound mix, the room's Output (picture only), or both as two files">${REC_WHAT.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><select id="pdRecSz" title="The size of the recording">${REC_SIZES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><button class="sm" id="pdRecF" title="Open the recordings folder">📁</button><button class="sm" id="pdDiag" title="Diagnostics: frames a second, cameras, sound, recording (opens in the main window)">🩺</button>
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
    <div class="pdsound"><div class="pdsh"><button class="sm" id="pdSndT" title="Show or hide the sound mixer">🔊 Stream sound ▾</button><select id="pdAddSnd"><option value="">＋ Add a sound source…</option></select>
        <span class="muted">Send the mix to</span><select id="pdSink"></select><button class="sm" id="pdMix" title="Equalizer, compressor, noise gate, left and right, headphones, presets… (in the main window)">🎚 Full mixer…</button><span class="grow"></span><span class="muted" id="pdSndNote"></span></div><div class="pdstrips" id="pdStrips"></div></div>
    <div class="pdfoot"><label>If the Program camera stops: <select id="pdFb">${PROD_FALLBACK.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
      <label id="pdBkL">Backup camera <select id="pdBk"></select></label><label id="pdPicL">Picture <select id="pdPic"></select></label>
      <span class="grow"></span><span class="muted">Click a camera for Preview · double-click to cut · keys: 1–9 Preview, Alt+1–9 scenes, Space Auto, Enter Cut, B black, F freeze, P previous</span></div>`;
  const $p = s => document.querySelector(s), m = receiverMedia();
  const pv = createStage($p('#pvScr'), m.mediaURL, {yt: 'mute'}), pg = createStage($p('#pgScr'), m.mediaURL, {yt: 'mute'});
  const cmd = o => rsend({type: 'prod', ...o});
  // The monitors are 16:9 and as wide as their column, which on a shorter screen pushes the camera grid, the sound and
  // the bottom row off the window. Narrow them until everything fits, keeping one whole row of cameras, names included
  // (1.42: before, 120 px was kept, which cut the names off).
  const fitMon = () => {
    const z = uiz(), box = e => { const r = e.getBoundingClientRect(); return {width: r.width / z, height: r.height / z, top: r.top / z, bottom: r.bottom / z}; }, winH = window.innerHeight / z;   // z: larger text (1.45)
    document.body.classList.toggle('pdcompact', winH < 1000);   // smaller buttons and T-bar in the middle
    document.body.classList.toggle('pdtight', winH < 800);      // …side by side (1.42)
    const scr = [$p('#pvScr'), $p('#pgScr')], grid = $p('#pdGrid'), col = box(scr[0].parentElement).width;
    const others = [...document.body.children].filter(e => e !== grid && getComputedStyle(e).position !== 'fixed' && getComputedStyle(e).display !== 'none').reduce((a, e) => a + box(e).height, 0);
    const row = Math.max(120, ...[...grid.querySelectorAll('.pdcam')].slice(0, 12).map(t => Math.ceil(box(t).height) + 12)); grid.style.minHeight = row + 'px';
    const h = box(scr[0]).height, over = others + row + 2 - winH;   // 2: rounding must not bring up a scroll bar
    // never smaller than the middle column's height allows: the row is that tall anyway (on a very short window the page scrolls)
    const mon = scr[0].parentElement, ctl = $p('.pdctl'), hOf = e => box(e).height;
    const around = [...mon.children].filter(e => e !== scr[0]).reduce((a, e) => a + hOf(e), 0) + 12;   // the label and the presets, with the gaps
    const at = [...ctl.children].map(e => box(e)), ctlH = Math.max(...at.map(r => r.bottom)) - Math.min(...at.map(r => r.top));
    const floor = Math.max(240, (ctlH - around) * 16 / 9);
    const w = Math.max(floor, Math.min(col, (h - over) * 16 / 9));
    if (Math.abs(w - box(scr[0]).width) > 2) scr.forEach(s => { s.parentElement.style.setProperty('--monw', w + 'px'); });
  };
  window.addEventListener('resize', fitMon);
  const ro = new ResizeObserver(() => requestAnimationFrame(fitMon));
  for (const e of document.body.children) if (e.id !== 'pdGrid') ro.observe(e);   // the sound panel opening, a new sound strip, a wrapped bottom row
  setTimeout(fitMon, 50);
  let L = null, tiles = new Map(), tdrag = false;
  const target = () => (L.prod.cfg.targets[0] || 'stream'), camOf = id => L.prod.cams.find(c => c.id === id) || L.prod.layouts.find(c => c.id === id)
    || (typeof id === 'string' && id.startsWith('media:') && L.prod.media.filter(x => 'media:' + x.id === id).map(x => ({id, name: '🖼 ' + x.name}))[0]) || null;
  const routeOf = c => !c.spec && !c.dev ? null : c.spec ? {layout: c.spec, camId: c.id} : {dev: c.dev, frame: L.prod.st.pvFrames[c.id] || L.prod.st.frames[c.id] || null, camId: c.id};
  // the monitors: Program is the first Program screen as it is; Preview is that screen with the Preview camera on it
  function monitors(){
    const P = L.prod.st, k = target(), c = camOf(P.preview);
    pg.render({...screenState(L, k), transition: 0});
    const cams = {...L.cams, [k]: c ? routeOf(c) : null};
    pv.render({...screenState({...L, cams, black: false, privacy: null, sg: L.sg ? {...L.sg, black: false, screen: null} : null}, k), transition: 0});   // Preview shows the next shot, also during privacy
  }
  function presets(el, id, on){
    const c = camOf(id); if (!c) { el.innerHTML = ''; return; }
    if (!c.presets && !c.spec) { el.innerHTML = '<span class="muted">Standby picture</span>'; return; }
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
        t.innerHTML = `<div class="pdpic"></div><div class="pdcn"><b>${i + 1}</b> <span class="nm" title="${esc(c.name)}">${esc(c.name)}</span><span class="pdh"></span></div>`;
        const pic = camPicture(c.dev, {label: false}); t.querySelector('.pdpic').appendChild(pic);
        t.onclick = () => cmd({cmd: 'preview', cam: c.id}); t.ondblclick = () => cmd({cmd: 'cut', cam: c.id});
        G.appendChild(t); tiles.set(c.id, {t, pic, meter: camMeter(pic.video)});
      });
      L.prod.layouts.forEach(l => {   // layouts: a live small picture of each (the slide's box shows a placeholder here)
        const t = document.createElement('div'); t.className = 'pdcam lay'; t.dataset.id = l.id;
        t.innerHTML = `<div class="pdpic"></div><div class="pdcn"><b>▦</b> <span class="nm" title="${esc(l.name)}">${esc(l.name)}</span><span class="pdh muted">Layout</span></div>`;
        const pic = layoutPicture(l.spec, {label: false, mediaURL: m.mediaURL}); t.querySelector('.pdpic').appendChild(pic);
        t.onclick = () => cmd({cmd: 'preview', cam: l.id}); t.ondblclick = () => cmd({cmd: 'cut', cam: l.id});
        G.appendChild(t); tiles.set(l.id, {t, pic, lay: true});
      });
      requestAnimationFrame(fitMon); }
    for (const l of L.prod.layouts) { const x = tiles.get(l.id); if (x && x.lay) x.pic.applyOwn(l.spec); }
    for (const [id, x] of tiles) { x.t.classList.toggle('pv', id === P.preview); x.t.classList.toggle('pg', id === P.program && !P.black); x.t.classList.toggle('fail', id === P.failed); }
  }
  // how each camera is doing: frames a second and size actually arriving, a picture that stopped, or no signal
  setInterval(() => { const now = performance.now();
    for (const [, x] of tiles) { if (x.lay) continue; const v = x.pic.video, h = x.t.querySelector('.pdh');
      const [s, cls] = x.pic.classList.contains('off') ? ['No signal', 'bad'] : !v.videoWidth ? ['Starting…', 'warn']
        : x.meter.last && now - x.meter.last > 2000 ? ['Picture stopped', 'bad'] : [`${x.meter.fps || '…'} fps · ${v.videoHeight}p`, 'ok'];
      h.textContent = s; h.className = 'pdh ' + cls; } }, 1000);
  // the sound panel: one strip per source (meter, level, mute, lip-sync delay, follows a camera) and the master
  let meters = {}, sndK = '';
  async function devs(){
    const ds = await navigator.mediaDevices.enumerateDevices().catch(() => []), mix = L.prod.mix;
    const ins = ds.filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications' && !mix.sources.some(s => s.deviceId === d.deviceId));
    $p('#pdAddSnd').innerHTML = '<option value="">＋ Add a sound source…</option>' + ins.map(d => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Microphone')}</option>`).join('');
    const outs = ds.filter(d => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
    $p('#pdSink').innerHTML = `<option value="">Recordings only (not played)</option>` + outs.map(d => `<option value="${esc(d.deviceId)}" ${d.deviceId === mix.sink ? 'selected' : ''}>${esc(d.label || 'Speakers')}</option>`).join('');
  }
  navigator.mediaDevices.addEventListener('devicechange', () => L && devs());
  $p('#pdAddSnd').onchange = e => { const o = e.target.selectedOptions[0]; if (e.target.value) cmd({cmd: 'mix', op: 'add', deviceId: e.target.value, label: o.textContent}); };
  $p('#pdSink').onchange = e => cmd({cmd: 'mix', op: 'sink', value: e.target.value, label: e.target.value ? e.target.selectedOptions[0].textContent : ''});
  $p('#pdMix').onclick = () => cmd({cmd: 'mixer'});
  function strips(){
    const mix = L.prod.mix, k = JSON.stringify([mix.sources.map(s => [s.id, s.name]), L.prod.cams.map(c => [c.id, c.name])]);
    const strip = (id, name, s, master) => `<div class="pdstrip ${master ? 'mst' : ''}" data-ss="${id}"><div class="pdsn">${master ? '<b>Stream</b>' : `<input class="pdsnm" value="${esc(name)}" data-f="name">`}<span class="pdsst"></span>
        ${master ? '' : '<button class="sm" data-f="del" title="Remove this source">✕</button>'}</div>
      <div class="pdmeter"><i></i><b></b></div>
      <div class="row pdsr"><input type="range" min="-60" max="12" step="0.5" data-f="gain" title="Level (dB)"><span class="pddb"></span><button class="sm" data-f="mute">M</button></div>
      ${master ? '' : `<div class="row pdsr"><label title="Delay the sound to line it up with the picture">Delay <input type="number" min="0" max="2000" step="10" data-f="delay"> ms</label>
        <select data-f="follow" title="Only heard while this camera is on the stream"><option value="">Always on</option>${L.prod.cams.map(c => `<option value="${c.id}">With ${esc(c.name)}</option>`).join('')}</select></div>`}</div>`;
    if (k !== sndK) { sndK = k;
      $p('#pdStrips').innerHTML = mix.sources.map(s => strip(s.id, s.name, s)).join('') + strip('master', 'Stream', mix.master, true);
      $p('#pdStrips').querySelectorAll('[data-ss]').forEach(el => { const id = el.dataset.ss, m = id === 'master';
        const set = (field, value) => cmd(m ? {cmd: 'mix', op: 'master', field, value} : {cmd: 'mix', op: 'set', id, field, value});
        el.querySelectorAll('[data-f]').forEach(c => { const f = c.dataset.f;
          if (f === 'del') c.onclick = () => cmd({cmd: 'mix', op: 'del', id});
          else if (f === 'mute') c.onclick = () => set('mute', !c.classList.contains('on'));
          else if (f === 'gain') c.oninput = () => { el.querySelector('.pddb').textContent = dbText(+c.value); set('gain', +c.value); };
          else c.onchange = () => set(f, c.value); }); });
      devs(); }
    for (const s of [...mix.sources, {id: 'master', ...mix.master}]) { const el = $p(`[data-ss="${s.id}"]`); if (!el) continue;
      const g = el.querySelector('[data-f=gain]'); if (document.activeElement !== g) { g.value = s.gain || 0; el.querySelector('.pddb').textContent = dbText(+s.gain || 0); }
      el.querySelector('[data-f=mute]').classList.toggle('on', !!s.mute);
      const d = el.querySelector('[data-f=delay]'); if (d && document.activeElement !== d) d.value = s.delay || 0;
      const f = el.querySelector('[data-f=follow]'); if (f) f.value = s.follow || ''; }
    $p('#pdSndNote').textContent = L.prod.privacy && L.prod.mixMuted ? 'Muted by privacy' : '';
  }
  const dbText = v => v <= -60 ? '−∞' : (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
  function showMeters(){ const now = Date.now();
    const stale = now - (meters.t || 0) > 1500;   // no meters: the Stream window is closed
    for (const el of document.querySelectorAll('[data-ss]')) { const id = el.dataset.ss, v = stale ? -60 : meters.lv?.[id] ?? -60, st = meters.st?.[id];
      el.querySelector('.pdmeter i').style.width = Math.max(0, (v + 60) / 60 * 100) + '%'; el.querySelector('.pdmeter b').textContent = v <= -60 ? '' : v.toFixed(0);
      el.querySelector('.pdmeter').classList.toggle('hot', v > -3);
      const sst = el.querySelector('.pdsst'); if (sst) { sst.textContent = stale ? '' : st && st !== 'ok' ? (st === 'opening' ? 'starting…' : st) : ''; sst.className = 'pdsst ' + (st && st !== 'ok' && st !== 'opening' ? 'bad' : 'muted'); } }
    if (stale && L && L.prod.mix.sources.length) $p('#pdSndNote').textContent = 'Open the Stream window: the sound is mixed there';
  }
  setInterval(showMeters, 150);
  const sndOpen = on => { document.body.classList.toggle('sndshut', !on); $p('#pdSndT').textContent = `🔊 Stream sound ${on ? '▾' : '▸'}`; try { localStorage.setItem('pdSnd', on ? '1' : '0'); } catch {} };
  $p('#pdSndT').onclick = () => sndOpen(document.body.classList.contains('sndshut'));
  sndOpen(localStorage.getItem('pdSnd') !== '0');
  function ui(){
    const P = L.prod.st, cfg = L.prod.cfg;
    $p('#pdPriv').textContent = L.prod.privacyLock ? '🔐 PRIVACY LOCKED' : L.prod.privacy ? '🔒 PRIVACY ON' : '🔓 Privacy';
    $p('#pdPriv').title = L.prod.privacyLock ? 'Stream privacy is locked on: unlock it in the main window' : 'Show the privacy screen on the livestream only (P stays Previous). Right-click to set it up.'; $p('#pdPriv').classList.toggle('privon', L.prod.privacy);
    document.body.classList.toggle('private', L.prod.privacy);
    const R = L.prod.rec || {}, roomRec = !!(R.on && (R.files || []).some(f => / Output\.\w+$/.test(f)));
    $p('#pdRecT').title = L.prod.privacy && roomRec ? 'Privacy covers the livestream only: the recording of the room\'s screens (Output) carries on' : '';
    $p('#pdRecT').classList.toggle('privrec', !!(L.prod.privacy && roomRec)); $p('#pdRecT').dataset.room = L.prod.privacy && roomRec ? '⚠ room still recording' : '';
    $p('#pdRec').textContent = R.on ? '■ Stop recording' : '● Record'; $p('#pdRec').classList.toggle('recon', !!R.on); recSince = R.on ? R.since : 0;
    strips();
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
    $p('#pdPic').innerHTML = `<option value="">${L.prod.media.length ? 'choose…' : 'add a picture in Media first'}</option>` + L.prod.media.map(x => `<option value="${x.id}" ${x.id === cfg.fallback.media ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    $p('#pdPicL').style.display = cfg.fallback.mode === 'picture' ? '' : 'none';
    if (document.activeElement !== $p('#pdRecSz')) $p('#pdRecSz').value = L.prod.recSize;
    if (document.activeElement !== $p('#pdRecW')) $p('#pdRecW').value = L.prod.recWhat;
    presets($p('#pvPre'), P.preview, 'pv'); presets($p('#pgPre'), P.program, 'pg');
    const S = $p('#pdScenes');
    const at = (s, id, pv) => s.src === id && (!s.frame || camSameFrame(pv ? P.pvFrames[id] || P.frames[id] : P.frames[id], s.frame));   // a scene is on Preview / Program when its source and framing are
    S.innerHTML = L.prod.scenes.length ? L.prod.scenes.map((s, i) => `<span class="pdsc ${at(s, P.program) && !P.black ? 'pg' : at(s, P.preview, true) ? 'pv' : ''}"><button class="sm" data-sc="${s.id}" title="Click: on Preview · double-click: take it now${i < 9 ? ` · Alt+${i + 1}` : ''}">${esc(s.name)}</button><button class="sm" data-scgo="${s.id}" title="Take it now">▶</button><button class="sm" data-sced="${s.id}" title="Edit">✎</button></span>`).join('')
      : '<span class="muted">None yet: frame a camera or pick a layout on Preview, then ＋ Scene</span>';
    S.querySelectorAll('[data-sc]').forEach(b => { b.onclick = () => cmd({cmd: 'scene', scene: b.dataset.sc}); b.ondblclick = () => cmd({cmd: 'scene', scene: b.dataset.sc, go: true}); });
    S.querySelectorAll('[data-scgo]').forEach(b => b.onclick = () => cmd({cmd: 'scene', scene: b.dataset.scgo, go: true}));
    S.querySelectorAll('[data-sced]').forEach(b => b.onclick = () => cmd({cmd: 'sceneEdit', id: b.dataset.sced}));
  }
  const settings = () => cmd({cmd: 'settings', tr: {mode: $p('#pdTr').value, ms: +$p('#pdMs').value}, fallback: {mode: $p('#pdFb').value, backup: $p('#pdBk').value, media: $p('#pdPic').value}});
  $p('#pdTr').onchange = settings; $p('#pdMs').onchange = settings; $p('#pdFb').onchange = settings; $p('#pdBk').onchange = settings; $p('#pdPic').onchange = settings;
  $p('#pdRecSz').onchange = e => cmd({cmd: 'recSize', size: e.target.value});
  $p('#pdRecW').onchange = e => cmd({cmd: 'recWhat', what: e.target.value});
  $p('#pdCut').onclick = () => cmd({cmd: 'cut'}); $p('#pdAuto').onclick = () => cmd({cmd: 'auto'});
  $p('#pdFtb').onclick = () => cmd({cmd: 'black'}); $p('#pdFrz').onclick = () => cmd({cmd: 'freeze'}); $p('#pdPrev').onclick = () => cmd({cmd: 'previous'});
  $p('#pdCams').onclick = () => cmd({cmd: 'cameras'});
  $p('#pdPriv').onclick = () => cmd({cmd: 'privacy'}); $p('#pdPriv').oncontextmenu = e => { e.preventDefault(); cmd({cmd: 'privacySetup'}); };
  $p('#pdRec').onclick = () => cmd({cmd: 'rec'}); $p('#pdRecF').onclick = () => cmd({cmd: 'recFolder'}); $p('#pdDiag').onclick = () => cmd({cmd: 'diag'});
  let recSince = 0;
  setInterval(() => { const s = recSince ? Math.max(0, Math.round((Date.now() - recSince) / 1000)) : 0;
    $p('#pdRecT').textContent = recSince ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}${$p('#pdRecT').dataset.room ? ' ' + $p('#pdRecT').dataset.room : ''}` : ''; }, 500);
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
    if (d.type === 'meters') { meters = {...d, t: Date.now()}; return; }
    if (d.type !== 'live' || !d.live.prod) return;
    d.live.prod.mixMuted = !!(d.live.mix && d.live.mix.muted);
    L = d.live; grid(); ui(); monitors();
  });
  rsend({type: 'hello'});
}
