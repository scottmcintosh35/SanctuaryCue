"use strict";
/* --- The "Livestream graphics" window (1.41): the settings behind the Livestream box, each with a live preview. --- */
const SG_TABS = [['lt', 'Lower thirds'], ['speakers', 'Speakers'], ['ref', 'Scripture reference'], ['brand', 'Branding'], ['screens', 'Screens'], ['timed', 'Timed'], ['show', 'What the stream shows'], ['presets', 'Presets']];
let sgTab = 'lt', sgStage = null;
const sgOpt = (l, v) => l.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
const sgChk = (id, on, t, hint) => `<label class="chk" style="font-size:14px;margin:6px 0"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> <span>${t}${hint ? `<br><span class="muted">${hint}</span>` : ''}</span></label>`;
const sgMediaOpts = (v, none) => `<option value="">${none}</option>` + db.media.filter(m => m.type === 'image' || m.type === 'video').map(m => `<option value="${m.id}" ${m.id === v ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
function openStreamStudio(tab){
  if (volNo('setup')) return;
  if (tab) sgTab = tab; if (sgStage) { sgStage.destroy(); sgStage = null; }
  const m = modal('Livestream graphics', `<div class="tabs" role="tablist" aria-label="Livestream graphics">${SG_TABS.map(([k, n]) => `<button class="sm" role="tab" aria-selected="${k === sgTab}" data-sgt="${k}">${n}</button>`).join('')}</div>
    <div class="sgwin"><div id="sgF" role="tabpanel"></div><div class="sgpv"><div class="host" id="sgPv"></div><p class="muted" id="sgPvT">Only the livestream shows this. The room’s screens don’t change.</p></div></div>`, null);
  m.querySelector('.card').classList.add('wide');
  m.querySelectorAll('[data-sgt]').forEach(b => b.onclick = () => openStreamStudio(b.dataset.sgt));
  sgStage = createStage($('#sgPv', m), opMediaURL); const st = sgStage;
  const gone = new MutationObserver(() => { if (!m.classList.contains('open') || !st || !$('#sgPv') || !$('#sgPv').firstChild) { gone.disconnect(); if (sgStage === st) { st.destroy(); sgStage = null; } } }); gone.observe(m, {attributes: true, attributeFilter: ['class']});
  const F = $('#sgF', m), c = sgCfg(), base = {aspect: '16:9', slide: null, bg: {kind: 'color', color: 'linear-gradient(135deg,#27374d,#526d82)'}, clearBg: false, transition: 400, timer: {}, logo: {}, bug: {}, theme: theme()};
  let n = 1; const draw = o => st.render({...base, ltMs: c.trMs, ...o});
  const keep = () => { db.settings.sg = Object.assign(c, sgClean(c)); sgRefS.key = ''; save(); broadcast(); renderStreamBox(); };
  const wire = fn => F.querySelectorAll('input,select,textarea').forEach(e => { if (!e.dataset.own) e.onchange = fn; if (e.type === 'range' || e.type === 'color' || e.type === 'text') e.oninput = e.dataset.own ? e.oninput : fn; });
  ({
    lt(){ const own = !!c.lt, s = {...sgCleanStyle(c.lt || db.settings.ltStyle)};
      F.innerHTML = `${sgChk('gOwn', own, 'A look of its own on the livestream', 'Otherwise the livestream uses the room’s lower-third style (🎨 Style in the Lower third box).')}
        <fieldset ${own ? '' : 'disabled'}><div class="grid2"><div><label for="gLook">Look</label><select id="gLook">${sgOpt(LT_LOOKS, s.look)}</select></div><div><label for="gAnim">Comes in and goes out</label><select id="gAnim">${sgOpt(LT_ANIMS, s.anim)}</select></div>
          <div><label for="gPos">Position</label><select id="gPos">${sgOpt([['left', 'Bottom left'], ['center', 'Bottom centre'], ['right', 'Bottom right']], s.pos)}</select></div><div><label for="gAc">Accent colour</label><input type="color" id="gAc" value="${esc(s.accent)}"></div>
          <div><label for="gDk">Background darkness</label><input type="range" id="gDk" min="0" max="100" step="5" value="${s.dark}"></div><div><label for="gFont">Font</label><input type="text" id="gFont" value="${esc(s.font || '')}" placeholder="Segoe UI"></div></div></fieldset>
        <label for="gMs">Livestream graphics take <b id="gMsT">${(c.trMs / 1000).toFixed(2)} s</b> to come and go</label><input type="range" id="gMs" min="0" max="2000" step="50" value="${c.trMs}">
        <div class="row" style="margin-top:8px"><button class="sm" id="gPlay">▶ Play it</button></div>`;
      const cur = () => sgCleanStyle({look: $('#gLook', m).value, anim: $('#gAnim', m).value, pos: $('#gPos', m).value, accent: $('#gAc', m).value, dark: $('#gDk', m).value, font: $('#gFont', m).value}), pv = hide => draw({lt: hide ? null : {l1: 'Pastor Sam Lee', l2: 'Lead Pastor', n, style: cur()}});
      wire(() => { c.trMs = +$('#gMs', m).value; $('#gMsT', m).textContent = (c.trMs / 1000).toFixed(2) + ' s'; const on = $('#gOwn', m).checked; c.lt = on ? cur() : null; F.querySelector('fieldset').disabled = !on; keep(); pv(); });
      $('#gPlay', m).onclick = () => { pv(true); setTimeout(() => { n++; pv(); }, c.trMs + 250); }; pv(); },
    speakers(){ const l = speakers();
      F.innerHTML = `<p class="muted" style="margin-top:0">Names you use again and again. They are in the list of the Livestream box, and in slide actions (⚡).</p>
        <div class="sglist">${l.map((s, i) => `<div class="row" data-sp="${i}"><input type="text" data-own="1" data-f="name" value="${esc(s.name)}" aria-label="Name" placeholder="Name" class="grow"><input type="text" data-own="1" data-f="title" value="${esc(s.title)}" aria-label="Title" placeholder="Title" class="grow"><select data-own="1" data-f="look" aria-label="Look"><option value="">Usual look</option>${sgOpt(LT_LOOKS, s.style && s.style.look)}</select><button class="sm" data-try title="See it here">▶</button><button class="sm" data-rm aria-label="Remove ${esc(s.name)}">✕</button></div>`).join('') || '<p class="muted">No speakers yet.</p>'}</div>
        <div class="row" style="margin-top:8px"><button class="sm" id="spAdd">＋ Add a speaker</button>${ltList().length ? '<button class="sm" id="spImp" title="Adds each saved lower third that isn’t here yet">Copy the saved lower thirds</button>' : ''}</div>`;
      const fin = () => { db.sgSpeakers = sgCleanSpeakers(l.map(s => s)); save(); renderStreamBox(); };
      F.querySelectorAll('[data-sp]').forEach(r => { const s = l[+r.dataset.sp];
        r.querySelectorAll('[data-f]').forEach(e => e.onchange = () => { const f = e.dataset.f; if (f === 'look') { if (e.value) s.style = {...sgCleanStyle(c.lt || db.settings.ltStyle), look: e.value}; else delete s.style; } else s[f] = e.value.trim(); if (s.name || s.title) save(), renderStreamBox(); draw({lt: {l1: s.name, l2: s.title, n: ++n, style: s.style || c.lt || db.settings.ltStyle || {}}}); });
        r.querySelector('[data-try]').onclick = () => { draw({lt: null}); setTimeout(() => draw({lt: {l1: s.name, l2: s.title, n: ++n, style: s.style || c.lt || db.settings.ltStyle || {}}}), 300); };
        r.querySelector('[data-rm]').onclick = () => { l.splice(+r.dataset.sp, 1); fin(); openStreamStudio(); }; });
      $('#spAdd', m).onclick = () => { if (l.length >= SG_MAX.speakers) return toast(`At most ${SG_MAX.speakers} speakers`); l.push({id: uid(), name: 'New speaker', title: ''}); fin(); openStreamStudio(); const r = [...document.querySelectorAll('[data-sp] [data-f=name]')].at(-1); if (r) { r.focus(); r.select(); } };
      if ($('#spImp', m)) $('#spImp', m).onclick = () => { for (const x of ltList()) if (!l.some(s => s.name === x.l1 && s.title === x.l2)) l.push({id: uid(), name: x.l1 || '', title: x.l2 || ''}); fin(); openStreamStudio(); };
      draw({}); },
    ref(){ const r = c.ref;
      F.innerHTML = `${sgChk('rOn', r.on, 'Show the reference while a Bible passage is live', 'For a livestream that shows a camera without the words, or as a caption beside them.')}
        <div class="grid2"><div><label for="rPos">Position</label><select id="rPos">${sgOpt(SG_CORNERS, r.pos)}</select></div><div><label for="rAn">Comes in and goes out</label><select id="rAn">${sgOpt(LT_ANIMS, r.anim)}</select></div>
        <div><label for="rSecs">Hide after (seconds)</label><input type="number" id="rSecs" min="0" max="600" value="${r.secs || ''}" placeholder="While it is live"></div><div style="align-self:end">${sgChk('rTr', r.tr, 'With the translation')}</div></div>
        <p class="muted">It uses the livestream’s lower-third colours and look.</p>`;
      const pv = () => { const s = c.lt || db.settings.ltStyle || {}; draw({sgDraw: r.on ? {ref: {l1: 'John 3:16', l2: r.tr ? 'KJV' : '', pos: r.pos, anim: r.anim, style: {look: s.look, accent: s.accent, dark: s.dark, font: s.font}}, brand: null, ms: c.trMs} : null}); };
      wire(() => { Object.assign(r, {on: $('#rOn', m).checked, pos: $('#rPos', m).value, anim: $('#rAn', m).value, secs: +$('#rSecs', m).value || 0, tr: $('#rTr', m).checked}); keep(); pv(); }); pv(); },
    brand(){ const b = c.brand;
      F.innerHTML = `${sgChk('bOn', b.on, 'Show the church’s branding on the livestream')}
        <div class="grid2"><div><label for="bM">Picture</label><select id="bM">${sgMediaOpts(b.mediaId, db.settings.logoMediaId ? 'The church’s logo' : 'None')}</select></div><div><label for="bT">Words</label><input type="text" id="bT" value="${esc(b.text)}" placeholder="${esc(db.settings.churchName || '')}" maxlength="80"></div>
        <div><label for="bPos">Position</label><select id="bPos">${sgOpt(SG_CORNERS, b.pos)}</select></div><div><label for="bAn">Comes in and goes out</label><select id="bAn">${sgOpt(LT_ANIMS, b.anim)}</select></div>
        <div><label for="bLp">While it is on</label><select id="bLp">${sgOpt(SG_LOOPS, b.loop)}</select></div><div><label for="bSz">Size</label><input type="range" id="bSz" min="25" max="300" step="5" value="${b.size}"></div><div><label for="bOp">Strength</label><input type="range" id="bOp" min="10" max="100" step="5" value="${b.op}"></div></div>`;
      const pv = () => draw({sgDraw: {ref: null, brand: b.on ? sgPayload().brand : null, ms: c.trMs}});
      wire(() => { Object.assign(b, {on: $('#bOn', m).checked, mediaId: $('#bM', m).value, text: $('#bT', m).value, pos: $('#bPos', m).value, anim: $('#bAn', m).value, loop: $('#bLp', m).value, size: +$('#bSz', m).value, op: +$('#bOp', m).value}); keep(); pv(); }); pv(); },
    screens(){ const k = openStreamStudio.scr ||= 'standby', s = c.screens[k];
      F.innerHTML = `<div class="tabs small">${SG_SCREENS.map(([x, t]) => `<button class="sm ${x === k ? 'pick' : ''}" data-scr="${x}">${t}</button>`).join('')}</div>
        <label for="cT">Words</label><textarea id="cT" rows="2" maxlength="300">${esc(s.text)}</textarea><label for="cS">Second line</label><input type="text" id="cS" value="${esc(s.sub)}" maxlength="300">
        <div class="grid2"><div><label for="cM">Background</label><select id="cM">${sgMediaOpts(s.mediaId, 'Colour only')}</select></div><div><label for="cC">Colour</label><input type="color" id="cC" value="${esc(s.color)}"></div>
        <div><label for="cCd">Countdown</label><select id="cCd">${sgOpt([['', 'None'], ['service', 'To the start time of the schedule'], ['mins', 'A number of minutes']], s.cd)}</select></div><div><label for="cMin">Minutes</label><input type="number" id="cMin" min="1" max="600" value="${s.mins}" ${s.cd === 'mins' ? '' : 'disabled'}></div>
        <div><label for="cO">Switch OBS to the scene</label><input type="text" id="cO" list="obsScenes" value="${esc(s.obs)}" placeholder="(leave OBS alone)"><datalist id="obsScenes">${OBSC.scenes.map(x => `<option value="${esc(x)}">`).join('')}</datalist></div><div style="align-self:end">${sgChk('cMu', s.mute, 'Mute the livestream’s sound')}</div></div>
        <div class="row" style="margin-top:8px"><button class="${sgNow().screen === k ? 'on' : 'acc'}" id="cGo">${sgNow().screen === k ? 'Take it off the livestream' : 'Show it on the livestream now'}</button></div>`;
      F.querySelectorAll('[data-scr]').forEach(b => b.onclick = () => { openStreamStudio.scr = b.dataset.scr; openStreamStudio(); });
      const pv = () => { const o = sgScreenOut(k, Date.now()); draw({bg: o.bg, slide: o.slide, theme: o.theme, vid: {muted: true}}); };
      wire(() => { Object.assign(s, {text: $('#cT', m).value, sub: $('#cS', m).value, mediaId: $('#cM', m).value, color: $('#cC', m).value, cd: $('#cCd', m).value, mins: +$('#cMin', m).value || 5, obs: $('#cO', m).value, mute: $('#cMu', m).checked}); $('#cMin', m).disabled = s.cd !== 'mins'; keep(); Object.assign(s, c.screens[k]); c.screens[k] = s; pv(); });
      $('#cGo', m).onclick = () => { streamScreen(k); openStreamStudio(); }; pv(); },
    timed(){ const s = svc(), l = s.ltCues ||= [], items = s.items.filter(i => i.type !== 'header');
      F.innerHTML = `<p class="muted" style="margin-top:0">Lower thirds that come by themselves in “${esc(s.name)}”: a while after an item starts, or at a time of day. For one exact slide, use its ⚡ actions instead.</p>
        <div class="sglist">${l.map((q, i) => `<div class="sgcue" data-q="${i}"><div class="row"><select data-own="1" data-f="on" aria-label="When"><option value="item" ${q.on === 'item' ? 'selected' : ''}>After an item starts</option><option value="clock" ${q.on === 'clock' ? 'selected' : ''}>At a time of day</option></select>
          ${q.on === 'clock' ? `<input type="time" data-own="1" data-f="time" value="${esc(q.time)}" aria-label="Time">` : `<select data-own="1" data-f="itemId" aria-label="Item" class="grow">${items.map(it => `<option value="${it.id}" ${it.id === q.itemId ? 'selected' : ''}>${esc(itemTitle(it))}</option>`).join('')}</select><input type="number" data-own="1" data-f="after" min="0" max="36000" value="${q.after}" style="width:72px" aria-label="Seconds after it starts"><span class="muted">s later</span>`}</div>
          <div class="row"><input type="text" data-own="1" data-f="l1" value="${esc(q.l1)}" placeholder="Name" aria-label="First line" class="grow"><input type="text" data-own="1" data-f="l2" value="${esc(q.l2)}" placeholder="Second line" aria-label="Second line" class="grow"><input type="number" data-own="1" data-f="secs" min="0" max="3600" value="${q.secs}" style="width:64px" aria-label="Seconds it stays"><span class="muted">s</span>
            <select data-own="1" data-f="to" aria-label="Where"><option value="stream" ${q.to === 'stream' ? 'selected' : ''}>Livestream only</option><option value="all" ${q.to === 'all' ? 'selected' : ''}>Every screen</option></select><button class="sm" data-rm aria-label="Remove">✕</button></div></div>`).join('') || '<p class="muted">None yet.</p>'}</div>
        <button class="sm" id="qAdd">＋ Add one</button>`;
      F.querySelectorAll('[data-q]').forEach(r => { const q = l[+r.dataset.q]; r.querySelectorAll('[data-f]').forEach(e => e.onchange = () => { q[e.dataset.f] = e.type === 'number' ? Math.max(0, +e.value || 0) : e.value; save(); if (e.dataset.f === 'on') openStreamStudio(); else draw({lt: {l1: q.l1, l2: q.l2, n: ++n, style: c.lt || db.settings.ltStyle || {}}}); });
        r.querySelector('[data-rm]').onclick = () => { l.splice(+r.dataset.q, 1); save(); openStreamStudio(); }; });
      $('#qAdd', m).onclick = () => { if (!items.length) return toast('Put something in the schedule first'); l.push({id: uid(), on: 'item', itemId: ui.selItemId && items.some(i => i.id === ui.selItemId) ? ui.selItemId : items[0].id, after: 5, time: '', to: 'stream', l1: speakers()[0]?.name || 'Name', l2: speakers()[0]?.title || '', secs: 10}); save(); openStreamStudio(); }; draw({}); },
    show(){ F.innerHTML = `${sgChk('wW', c.words, 'The words (songs, Scripture)', 'For the words-only Stream window and OBS page. The full service always shows what the room sees.')}${sgChk('wL', c.roomLt, 'The room’s lower thirds')}${sgChk('wA', c.alerts, 'Audience alerts', 'Switch off to keep “parent of 24, please come to the nursery” off the livestream.')}${sgChk('wT', c.ticker, 'The scrolling ticker')}${sgChk('wO', c.obsTicker, 'The ticker on the words-only OBS page too', 'Up to 1.40 it never showed there.')}
        <div class="edsec">OBS Browser Source</div>${sgChk('wF', c.obsFull, 'Full service: everything the room sees, with pictures and videos', 'Otherwise see-through, with only the words and graphics. Videos are silent inside OBS. A camera that SanctuaryCue puts on the livestream can’t be opened inside OBS: the page is then see-through over OBS’s own camera.')}
        <div class="edsec">Stream black</div>${sgChk('wM', c.blackMute, 'Also mutes the livestream’s sound', 'Only the sound mixed in SanctuaryCue. OBS’s own sound sources are not touched.')}`;
      wire(() => { Object.assign(c, {words: $('#wW', m).checked, roomLt: $('#wL', m).checked, alerts: $('#wA', m).checked, ticker: $('#wT', m).checked, obsTicker: $('#wO', m).checked, obsFull: $('#wF', m).checked, blackMute: $('#wM', m).checked}); keep(); pv(); });
      const pv = () => st.render({...screenState({...outPublicLive(livePayload()), stream: {...livePayload().stream}}, 'stream'), transition: 0}); $('#sgPvT', m).textContent = 'The Stream window as it is now.'; pv(); },
    presets(){ const l = db.sgPresets || [];
      F.innerHTML = `<p class="muted" style="margin-top:0">Keep how the whole livestream is set up (words or full service, key colour, theme, graphics, screens, the OBS scenes in use) under a name, for example “Sunday morning” and “Funeral”.</p>
        <div class="sglist">${l.map(p => `<div class="row"><b class="grow">${esc(p.name)}${p.id === db.settings.sgPreset ? ' <span class="muted">· used last</span>' : ''}</b><button class="sm" data-use="${p.id}">Use</button><button class="sm" data-del="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button></div>`).join('') || '<p class="muted">None yet.</p>'}</div>
        <div class="row" style="margin-top:8px"><input type="text" data-own="1" id="prN" placeholder="Name" maxlength="60" class="grow" aria-label="Name of the preset"><button class="sm" id="prS">★ Save how it is now</button></div>`;
      F.querySelectorAll('[data-use]').forEach(b => b.onclick = () => { streamPresetUse(b.dataset.use); toast('Livestream set up as in the preset'); openStreamStudio(); });
      F.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (!confirm('Remove this preset?')) return; db.sgPresets = l.filter(p => p.id !== b.dataset.del); save(); openStreamStudio(); });
      $('#prS', m).onclick = () => { const v = $('#prN', m).value.trim(); if (!v) return toast('Type a name first'); if (l.some(p => p.name === v) && !confirm(`Replace the preset “${v}”?`)) return; streamPresetSave(v); openStreamStudio(); };
      const pv = () => st.render({...screenState(outPublicLive(livePayload()), 'stream'), transition: 0}); pv(); $('#sgPvT', m).textContent = 'The Stream window as it is now.'; }
  })[sgTab]();
}
