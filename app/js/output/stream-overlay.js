"use strict";
/* --- Stream overlay: the Stream window (words over green, or the full service), or a see-through Browser Source for OBS --- */
async function openStreamOverlay(){
  if (volNo('setup')) return;
  const m = modal('Stream overlay', '<div id="soBody"><p class="muted">Loading…</p></div>');
  const draw = info => {
    const full = db.settings.streamFull === true;
    const local = info ? `${info.local}/obs?key=${info.obsKey}` : '', lan = info ? info.urls.map(u => `${u}/obs?key=${info.obsKey}`) : [];
    $('#soBody', m).innerHTML = `
      <div class="edsec" style="margin-top:0">OBS Browser Source <span class="muted" style="font-weight:400">(recommended: see-through, no green screen)</span></div>
      ${host ? `<label class="chk" style="font-size:14px"><input type="checkbox" id="soObs" ${info.obs ? 'checked' : ''}> Give OBS a Browser Source</label>
      ${info.obs ? `<div style="margin:6px 0 2px"><label class="chk" style="font-size:14px"><input type="radio" name="soPage" id="soPW" ${sgCfg().obsFull ? '' : 'checked'}> <span><b>Words and graphics</b>, see-through</span></label><label class="chk" style="font-size:14px;margin-top:4px"><input type="radio" name="soPage" id="soPF" ${sgCfg().obsFull ? 'checked' : ''}> <span><b>Full service:</b> everything the room sees, with pictures and videos</span></label></div>` : ''}
      ${info.obs ? `<p style="margin:8px 0 4px">In OBS: <b>Sources → ＋ → Browser</b>, paste this address as the <b>URL</b>, and set <b>Width 1920, Height 1080</b>:</p>
        <div class="row" style="gap:6px"><input readonly value="${esc(local)}" style="flex:1;font-family:ui-monospace,Consolas,monospace" id="soUrl"><button class="sm" id="soCopy">Copy</button></div>
        ${lan.length ? `<p class="muted" style="font-size:12px;margin:6px 0 0">OBS on another computer on this network: ${lan.map(u => `<code>${esc(u)}</code>`).join(' or ')}</p>` : ''}
        <p class="muted" style="font-size:12px">The words use the <b>Stream overlay theme</b> in ⚙ Settings. The address carries its own key: <button class="sm" id="soKey">New key</button> stops every OBS that has the old address. ${info.obsClients ? `<b style="color:#5fd37a">● ${info.obsClients} connected</b>` : 'Nothing connected yet.'}</p>` : ''}`
      : '<p class="muted">Needs the SanctuaryCue desktop app.</p>'}
      <div class="edsec">Stream window</div>
      <p class="muted" style="margin:0 0 6px">A window to capture in OBS, vMix and other programs. What it shows is remembered:</p>
      <label class="chk" style="font-size:14px"><input type="radio" name="soMode" id="soWords" ${full ? '' : 'checked'}> <span><b>Words only</b>, over green to key out</span></label>
      <label class="chk" style="font-size:14px;margin-top:4px"><input type="radio" name="soMode" id="soFull" ${full ? 'checked' : ''}> <span><b>Full service:</b> everything the room sees (backgrounds, pictures, videos, slides, logo), nothing to key out</span></label>
      <p class="muted" style="font-size:12px;margin:6px 0">${full ? 'Privacy still covers it, and Output OFF makes it black. Videos are silent in this window: take their sound from the computer or the soundboard. ' : ''}<b>📷 With a camera:</b> pick one for the <i>Stream window</i> in the Live cameras box and this window shows the camera with the words over it, ready to capture as it is${full ? ' (the camera is shown instead of the full service)' : ''}.</p>
      <button class="sm" id="soWin">${full ? 'Open the Stream window' : 'Open the green-screen window'}</button>
      <div class="edsec">Livestream only</div><div class="row"><button class="sm" id="soGfx">🎨 Livestream graphics…</button><button class="sm" id="soRdy">✓ Is it ready?</button><button class="sm" id="soBox"></button></div>
      <div class="edsec">OBS scene switching</div>
      <p style="margin:0 0 6px" id="obsState">${obsStateHTML()}</p><div class="row"><button class="sm" id="soWiz">🧭 Connect OBS step by step…</button><button class="sm" id="soScn">Set up OBS scene switching…</button></div>`;
    if ($('#soObs', m)) $('#soObs', m).onchange = async e => { const i = await host.remoteEnable(e.target.checked, 'obs'); OBS_ON = !!(i && i.obs); obsLast = ''; pushObs(); draw(i); };
    if ($('#soKey', m)) $('#soKey', m).onclick = async () => { if (confirm('Make a new OBS address? Every OBS using the old one stops showing the words until you paste the new address.')) draw(await host.remoteNewKey('obs')); };
    if ($('#soCopy', m)) $('#soCopy', m).onclick = () => { navigator.clipboard.writeText($('#soUrl', m).value); toast('Copied: paste it into OBS'); };
    $('#soWords', m).onchange = $('#soFull', m).onchange = () => { db.settings.streamFull = $('#soFull', m).checked; save(); broadcast(); draw(info); $(db.settings.streamFull ? '#soFull' : '#soWords', m).focus(); };
    $('#soWin', m).onclick = () => { m.classList.remove('open'); openWin('stream', 'sanctuary-stream', 'width=1280,height=720'); };
    $('#soScn', m).onclick = () => openObsSetup(); $('#soWiz', m).onclick = () => openObsWizard(); $('#soGfx', m).onclick = () => openStreamStudio(); $('#soRdy', m).onclick = openStreamReady;
    if ($('#soPW', m)) $('#soPW', m).onchange = $('#soPF', m).onchange = () => { sgCfg().obsFull = $('#soPF', m).checked; save(); broadcast(); };
    { const b = $('#soBox', m), hid = panelCfg().hidden.includes('strm'); b.textContent = hid ? 'Show the Livestream box' : 'Hide the Livestream box'; b.onclick = () => { const c = panelCfg(); c.hidden = hid ? c.hidden.filter(x => x !== 'strm') : [...c.hidden, 'strm']; applyPanels(); save(); draw(info); }; }
  };
  draw(host ? await host.remoteInfo() : null);
}

