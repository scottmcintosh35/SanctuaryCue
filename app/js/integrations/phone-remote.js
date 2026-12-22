"use strict";
/* --- phone remote --- */
async function openRemote(){
  if (volNo('setup')) return;
  if (!host) return modal('Phone remote', '<p>The phone remote is available in the SanctuaryCue desktop app.</p>');
  const m = modal('Phone remote', '<p class="muted">Loading…</p>');
  const draw = info => {
    m.querySelector('.mb').innerHTML = `${remoteWarnHTML(info)}
      <label class="chk" style="font-size:14px"><input type="checkbox" id="rmOn" ${info.enabled ? 'checked' : ''}> Allow phones and tablets on this network to control SanctuaryCue</label>
      ${info.enabled ? `<p>On your phone (same Wi-Fi as this computer), open:</p>
        ${info.urls.map(u => `<div style="font:600 22px ui-monospace,Consolas,monospace;margin:4px 0">${esc(u)}</div>`).join('') || '<p class="muted">No network connection found.</p>'}
        <p style="margin-bottom:0">and enter this PIN:</p><div class="pin">${esc(info.pin)}</div>
        <div class="row"><button class="sm" id="rmPin">New PIN</button></div>
        <p class="muted">The first time, Windows may ask whether to allow SanctuaryCue through the firewall: choose <b>Private networks</b>. The remote shows the live and next slides, Prev/Next, clear/black/logo/brand, alerts, the timer and every schedule item.</p>` : ''}
      <div class="edsec">Stream Deck and Bitfocus Companion</div>
      <label class="chk" style="font-size:14px"><input type="checkbox" id="rmApi" ${info.api ? 'checked' : ''}> Allow control links (for Stream Deck buttons through Companion, or any program that can open a web address)</label>
      ${info.api ? (base => `<p style="margin:8px 0 4px">In Companion, add a <b>Generic HTTP</b> connection, then give each button a <b>POST</b> action with one of these addresses${info.urls.length > 1 ? ' (use whichever address reaches this computer)' : ''}:</p>
        <table class="lt" style="font-size:12px"><tbody>${[['next', 'Next slide'], ['prev', 'Previous slide'], ['nextItem', 'Next schedule item'], ['prevItem', 'Previous schedule item'], ['item?n=3', 'Item 3 of the schedule (headers don\'t count); add &slide=2 for its 2nd slide'],
          ['clear', 'Clear everything (Esc)'], ['clearText', 'Clear / bring back the words'], ['black', 'Black screen on/off'], ['logo', 'Logo screen on/off'], ['output', 'Output ON/OFF'],
          ['msg?text=Nursery%3A%20%2342&secs=30', 'Show an alert for 30 seconds'], ['hideMsg', 'Hide the alert'], ['lt?n=1&secs=15', 'Show saved lower third 1 for 15 seconds'], ['lt?l1=Pastor%20Sam&l2=Lead%20Pastor', 'Show a lower third with these two lines'], ['ltHide', 'Hide the lower third'],
          ['slt?n=1', 'Livestream only: show speaker 1'], ['slt?l1=Pastor%20Sam&l2=Lead%20Pastor&secs=15', 'Livestream only: a lower third with these lines'], ['sltHide', 'Livestream only: hide the lower third'], ['streamBlack', 'Livestream only: black on or off (streamBlack?on=1, on=0)'],
          ['streamScreen?name=standby', 'Livestream screen on or off (standby, technical, pre, post)'], ['streamBrand', 'Livestream: church branding on or off'], ['streamRef', 'Livestream: Scripture reference on or off'],
          ['obsScene?name=Main', 'OBS: switch to this scene'], ['obsPreview?name=Main', 'OBS: put this scene on Preview'], ['obsTake', 'OBS: take the Preview'],
          ['camPreview?cam=2', 'Production: camera 2 on Preview'], ['camCut?cam=2', 'Production: cut to camera 2'], ['camAuto', 'Production: take Preview with the transition'],
          ['camPreset?cam=1&preset=2', 'Production: camera 1 to its preset 2'], ['camBlack', 'Production: fade to black / back'], ['camFreeze', 'Production: freeze / unfreeze'], ['camPrevious', 'Production: back to the previous camera'],
          ['privacy', 'Stream privacy on / off'], ['recStart', 'Start recording the stream'], ['recStop', 'Stop recording'],
          ['camScene?n=1', 'Production: scene 1 on Preview'], ['camScene?n=Sermon&go=1', 'Production: take the scene called Sermon now'], ['timer', 'Start or pause the timer'],
          ['audioPlay?name=Walk%20in', 'Play the audio called “Walk in” (no name: carry on)'], ['audioFade', 'Fade out the audio'], ['audioStop', 'Stop the audio'], ['state', 'What\'s on screen now (JSON, for button labels)']]
          .map(([c, d]) => (u => `<tr><td style="white-space:nowrap;max-width:430px;overflow:hidden;text-overflow:ellipsis"><code data-copy="${esc(u)}" title="${esc(u)}\nClick to copy" style="cursor:copy">${esc(u)}</code></td><td class="muted">${d}</td></tr>`)(base + '/api/' + c + (c.includes('?') ? '&' : '?') + 'key=' + info.apiKey)).join('')}</tbody></table>
        <p class="muted" style="font-size:12px">Click an address to copy it. Companion on this same computer can use <code>${esc(info.local)}</code> instead. The addresses carry their own key (not the phone PIN): <button class="sm" id="rmKey">New key</button> stops every button that has the old one.</p>
        <p class="muted" style="font-size:12px;margin-top:-4px">Better, where the program allows headers (Companion does): leave <code>key=…</code> off the address and send the header <code data-copy="Bearer ${esc(info.apiKey)}" title="Click to copy the header value" style="cursor:copy">Authorization: Bearer ${esc(info.apiKey.slice(0, 6))}…</code> (click to copy its value). Then the key doesn't show in addresses or logs.</p>
        <label class="chk"><input type="checkbox" id="rmGet" ${info.apiGet ? 'checked' : ''}> Also accept <b>GET</b> (buttons set up before 1.35.1 use it)</label>
        <p class="muted" style="font-size:12px;margin:0 0 6px 24px">GET addresses can be opened by mistake (a browser preview, a link checker). Once your buttons use POST, untick this.</p>
        <div style="margin:6px 0 2px">Control links may also change:</div>
        <label class="chk"><input type="checkbox" data-perm="production" ${info.perms.production ? 'checked' : ''}> Cameras and production (cuts, presets, scenes, black, freeze)</label>
        <label class="chk"><input type="checkbox" data-perm="privacy" ${info.perms.privacy ? 'checked' : ''}> Stream privacy</label>
        <label class="chk"><input type="checkbox" data-perm="record" ${info.perms.record ? 'checked' : ''}> Start and stop recording</label>
        ${info.legacyPin ? `<label class="chk" style="margin-top:6px"><input type="checkbox" id="rmLegacy" checked> Old addresses with the PIN (from before 1.35) still work for control links and OBS</label>
          <p class="muted" style="font-size:12px;margin:2px 0 0">Kept on so buttons and OBS sources set up earlier don't stop working. <a href="#" class="rmMig">Move them to the new addresses…</a></p>` : ''}`)(info.urls[0] || info.local) : ''}
      ${info.enabled || info.api || info.obs ? `<div class="edsec">Network</div>
        <div class="row" style="align-items:center;gap:8px"><label style="margin:0">Listen on</label><select id="rmBind">
          <option value="all" ${info.bind === 'all' ? 'selected' : ''}>Every network on this computer</option>
          <option value="local" ${info.bind === 'local' ? 'selected' : ''}>This computer only (Companion and OBS here, no phones)</option>
          ${[...new Set([...info.nets, ...(/^\d/.test(info.bind) ? [info.bind] : [])])].map(a => `<option value="${esc(a)}" ${info.bind === a ? 'selected' : ''}>Only the network with address ${esc(a)}</option>`).join('')}</select></div>
        <p class="muted" style="font-size:12px;margin:4px 0 0">Choose the church's production network if this computer is also on a guest or public network. Never forward this port to the internet.</p>
        <label class="chk" style="margin-top:6px"><input type="checkbox" id="rmStrict" ${info.strictSecure ? 'checked' : ''}> Strict security: if Windows can't encrypt the PIN and keys, serve this computer only (no phones)</label>
        <p class="muted" style="font-size:12px;margin:2px 0 0 24px">Encryption is ${info.encrypted ? '<b>working</b> on this computer' : '<b style="color:var(--warn,#e8a33d)">not available</b> on this Windows account'}.</p>
        ${info.error ? `<p style="color:var(--warn,#e8a33d)">⚠ ${esc(info.error)}</p>` : ''}` : ''}`;
    $('#rmOn', m).onchange = async e => draw(await host.remoteEnable(e.target.checked));
    $('#rmApi', m).onchange = async e => draw(await host.remoteEnable(e.target.checked, 'api'));
    if ($('#rmKey', m)) $('#rmKey', m).onclick = async () => { if (confirm('Make a new key for the control links? Every Stream Deck / Companion button using the old addresses stops working until it gets the new one.')) draw(await host.remoteNewKey('api')); };
    m.querySelectorAll('[data-perm]').forEach(c => c.onchange = async () => draw(await host.remoteSet({perms: {[c.dataset.perm]: c.checked}})));
    if ($('#rmLegacy', m)) $('#rmLegacy', m).onchange = async e => {
      if (!e.target.checked && !confirm(legacyStillUsed(info) ? `${legacyStillUsed(info)}\n\nTurn the old addresses off anyway? Those stop working.` : 'Turn the old PIN addresses off? Buttons and OBS sources still using them stop working.')) { e.target.checked = true; return; }
      draw(await host.remoteSet({legacyPin: e.target.checked})); };
    if ($('#rmGet', m)) $('#rmGet', m).onchange = async e => draw(await host.remoteSet({apiGet: e.target.checked}));
    m.querySelectorAll('.rmMig').forEach(a => a.onclick = e => { e.preventDefault(); openRemoteMigrate(); });
    if ($('#rmPin6', m)) $('#rmPin6', m).onclick = async () => { await host.remoteNewPin(); draw(await host.remoteInfo()); toast('New 6-digit PIN: phones need it next time'); };
    if ($('#rmBind', m)) $('#rmBind', m).onchange = async e => draw(await host.remoteSet({bind: e.target.value}));
    if ($('#rmStrict', m)) $('#rmStrict', m).onchange = async e => draw(await host.remoteSet({strictSecure: e.target.checked}));
    m.querySelectorAll('.rmEnc').forEach(a => a.onclick = e => { e.preventDefault(); remoteEncHelp(); });
    m.querySelectorAll('[data-copy]').forEach(c => c.onclick = () => { navigator.clipboard.writeText(c.dataset.copy); toast('Copied'); });
    if ($('#rmPin', m)) $('#rmPin', m).onclick = async () => { await host.remoteNewPin(); draw(await host.remoteInfo()); };
    pushRemote();
  };
  draw(await host.remoteInfo());
}
// The warning at the top of Phone remote: old PIN addresses on, or a 4-digit PIN.
function remoteWarnHTML(info){
  const w = [];
  if (info.encrypted === false) w.push(`<b>${info.storage && info.storage.available && info.storage.encryptError ? 'Windows says it can encrypt, but encrypting the PIN and keys failed' : 'Windows can\'t encrypt the PIN and keys on this account'}</b>, so they are saved as plain text in SanctuaryCue's settings file. ${info.limitedToLocal ? '<b>Strict security is on: only this computer is served, phones can\'t connect.</b> ' : ''}<a href="#" class="rmEnc">How to fix this…</a>`);
  if (info.storage && !info.storage.saved) w.push(`<b>The remote settings could not be saved</b> (${esc(info.storage.saveError)}). A new PIN or key works now, but after SanctuaryCue restarts the old one would work again. Check that SanctuaryCue's settings folder can be written to (disk space, permissions), then change something here to save again.`);
  if (info.legacyPin) w.push(`<b>Old PIN addresses are on.</b> Anyone with the phone PIN can also use the control links and the OBS feed. <a href="#" class="rmMig">Move to the new addresses…</a>`);
  if (info.shortPin) w.push(`<b>The PIN has only ${info.pin.length} digits</b> (from before 1.35). ${info.legacyPin ? 'The assistant makes a 6-digit one at the end.' : '<button class="sm" id="rmPin6">Make a 6-digit PIN</button>'}`);
  return w.length ? `<div class="rmwarn" style="border:1px solid #e8a33d;background:#3a2a10;color:#ffd8a0;border-radius:6px;padding:8px 10px;margin:0 0 10px">${w.map(x => `<div>⚠ ${x}</div>`).join('')}</div>` : '';
}
// What to do when Windows can't encrypt (safeStorage unavailable).
function remoteEncHelp(){
  modal('Encrypting the remote PIN and keys', `<p>SanctuaryCue keeps the phone PIN, the OBS key and the control-link key encrypted with Windows' own protection for your account. On this computer Windows says it can't do that right now, so they are saved as plain text in SanctuaryCue's settings file, readable by anyone who can open your user folder.</p>
    <p><b>Usually fixed by:</b></p><ul>
    <li>Signing in to Windows with your own password or PIN (not a temporary or guest profile), then restarting SanctuaryCue.</li>
    <li>Not running SanctuaryCue as a different user (Run as…), or from a service or scheduled task.</li>
    <li>If the computer was restored from an image or the profile was copied from another computer, signing out and in again.</li></ul>
    <p>When encryption works again, SanctuaryCue encrypts them by itself the next time it starts: nothing to do. Making a <b>New PIN</b> and <b>New key</b> afterwards is wise, since the plain-text ones may have been copied.</p>
    <p>Until then, tick <b>Strict security</b> under Network to keep phones out, or set <b>Listen on</b> to <i>This computer only</i>. Companion and OBS on this computer keep working either way.</p>`);
}
const remoteAgo = t => { const s = Math.round((Date.now() - t) / 1000); return s < 90 ? `${s} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
function legacyStillUsed(info){
  const u = info.legacyUse || {}, w = [];
  if (u.obs) w.push(`OBS at ${u.obs.ip} used the old address ${remoteAgo(u.obs.t)}.`);
  if (u.api) w.push(`A control link from ${u.api.ip} used the old address ${remoteAgo(u.api.t)}.`);
  return w.join(' ');
}
// Migration assistant: moves OBS and Stream Deck / Companion from the old PIN addresses to their own keys. Nothing
// changes until the last step, so everything keeps working while the addresses are swapped one by one; SanctuaryCue
// shows which old addresses are still being used.
async function openRemoteMigrate(){
  const m = modal('Move to the new addresses', '<p class="muted">Loading…</p>');
  const draw = info => {
    const base = (info.urls[0] || info.local), u = info.legacyUse || {}, since = new Date(info.legacySince).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
    const status = (x, what) => x ? `<p style="color:#ffb35c;margin:4px 0">⚠ ${what} at ${esc(x.ip)} still used the old address ${remoteAgo(x.t)}.</p>` : `<p style="color:#5fd37a;margin:4px 0">✓ No ${what} has used the old address since ${since}.</p>`;
    m.querySelector('.mb').innerHTML = `<p style="margin-top:0">Until 1.35, OBS and the Stream Deck buttons used the phone PIN. Now each has its own key. Swap the addresses one at a time: the old ones keep working until the last step.</p>
      <div class="edsec">1 · OBS Browser Source</div>
      ${info.obs ? `<p style="margin:4px 0">In OBS, double-click the Browser source and replace its URL with:</p>
        <div class="row" style="gap:6px"><input readonly value="${esc(base + '/obs?key=' + info.obsKey)}" style="flex:1;font-family:ui-monospace,Consolas,monospace" id="mgObs"><button class="sm" data-copyin="mgObs">Copy</button></div>${status(u.obs, 'OBS')}`
        : '<p class="muted" style="margin:4px 0">The OBS Browser Source is off: nothing to do.</p>'}
      <div class="edsec">2 · Stream Deck / Companion buttons</div>
      ${info.api ? `<p style="margin:4px 0">In each button's address, replace <code>pin=${esc(info.pin)}</code> with <code>key=${esc(info.apiKey)}</code> <button class="sm" data-copy="key=${esc(info.apiKey)}">Copy</button>, or remove it and send the header <code>Authorization: Bearer …</code> <button class="sm" data-copy="Bearer ${esc(info.apiKey)}">Copy</button>. While you're there, change the action from GET to <b>POST</b>.</p>${status(u.api, 'control link')}`
        : '<p class="muted" style="margin:4px 0">Control links are off: nothing to do.</p>'}
      <div class="edsec">3 · Finish</div>
      <p style="margin:4px 0">Turns the old addresses off and makes a new 6-digit PIN for phones (people using the phone remote will need it).</p>
      <div class="row" style="gap:8px"><button class="sm" id="mgRefresh">↻ Check again</button><button class="sm acc" id="mgDone">Turn off the old addresses</button></div>`;
    m.querySelectorAll('[data-copy]').forEach(c => c.onclick = () => { navigator.clipboard.writeText(c.dataset.copy); toast('Copied'); });
    m.querySelectorAll('[data-copyin]').forEach(c => c.onclick = () => { navigator.clipboard.writeText($('#' + c.dataset.copyin, m).value); toast('Copied: paste it into OBS'); });
    $('#mgRefresh', m).onclick = async () => draw(await host.remoteInfo());
    $('#mgDone', m).onclick = async () => {
      const still = legacyStillUsed(info);
      if (!confirm(still ? `${still}\n\nTurn the old addresses off anyway? Those stop working, and phones need the new PIN.` : 'Turn the old addresses off and make a new 6-digit PIN for phones?')) return;
      const i = await host.remoteRetirePin(); toast(`Done: the new phone PIN is ${i.pin}`); openRemote();
    };
  };
  draw(await host.remoteInfo());
}

