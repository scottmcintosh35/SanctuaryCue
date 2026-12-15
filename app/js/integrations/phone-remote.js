"use strict";
/* --- phone remote --- */
async function openRemote(){
  if (!host) return modal('Phone remote', '<p>The phone remote is available in the SanctuaryCue desktop app.</p>');
  const m = modal('Phone remote', '<p class="muted">Loading…</p>');
  const draw = info => {
    m.querySelector('.mb').innerHTML = `
      <label class="chk" style="font-size:14px"><input type="checkbox" id="rmOn" ${info.enabled ? 'checked' : ''}> Allow phones and tablets on this network to control SanctuaryCue</label>
      ${info.enabled ? `<p>On your phone (same Wi-Fi as this computer), open:</p>
        ${info.urls.map(u => `<div style="font:600 22px ui-monospace,Consolas,monospace;margin:4px 0">${esc(u)}</div>`).join('') || '<p class="muted">No network connection found.</p>'}
        <p style="margin-bottom:0">and enter this PIN:</p><div class="pin">${esc(info.pin)}</div>
        <div class="row"><button class="sm" id="rmPin">New PIN</button></div>
        <p class="muted">The first time, Windows may ask whether to allow SanctuaryCue through the firewall: choose <b>Private networks</b>. The remote shows the live and next slides, Prev/Next, clear/black/logo/brand, alerts, the timer and every schedule item.</p>` : ''}
      <div class="edsec">Stream Deck and Bitfocus Companion</div>
      <label class="chk" style="font-size:14px"><input type="checkbox" id="rmApi" ${info.api ? 'checked' : ''}> Allow control links (for Stream Deck buttons through Companion, or any program that can open a web address)</label>
      ${info.api ? (base => `<p style="margin:8px 0 4px">In Companion, add a <b>Generic HTTP</b> connection, then give each button a <b>GET</b> action with one of these addresses${info.urls.length > 1 ? ' (use whichever address reaches this computer)' : ''}:</p>
        <table class="lt" style="font-size:12px"><tbody>${[['next', 'Next slide'], ['prev', 'Previous slide'], ['nextItem', 'Next schedule item'], ['prevItem', 'Previous schedule item'], ['item?n=3', 'Item 3 of the schedule (headers don\'t count); add &slide=2 for its 2nd slide'],
          ['clear', 'Clear everything (Esc)'], ['clearText', 'Clear / bring back the words'], ['black', 'Black screen on/off'], ['logo', 'Logo screen on/off'], ['output', 'Output ON/OFF'],
          ['msg?text=Nursery%3A%20%2342&secs=30', 'Show an alert for 30 seconds'], ['hideMsg', 'Hide the alert'], ['lt?n=1&secs=15', 'Show saved lower third 1 for 15 seconds'], ['lt?l1=Pastor%20Sam&l2=Lead%20Pastor', 'Show a lower third with these two lines'], ['ltHide', 'Hide the lower third'],
          ['camPreview?cam=2', 'Production: camera 2 on Preview'], ['camCut?cam=2', 'Production: cut to camera 2'], ['camAuto', 'Production: take Preview with the transition'],
          ['camPreset?cam=1&preset=2', 'Production: camera 1 to its preset 2'], ['camBlack', 'Production: fade to black / back'], ['camFreeze', 'Production: freeze / unfreeze'], ['camPrevious', 'Production: back to the previous camera'],
          ['privacy', 'Stream privacy on / off'], ['recStart', 'Start recording the stream'], ['recStop', 'Stop recording'],
          ['camScene?n=1', 'Production: scene 1 on Preview'], ['camScene?n=Sermon&go=1', 'Production: take the scene called Sermon now'], ['timer', 'Start or pause the timer'],
          ['audioPlay?name=Walk%20in', 'Play the audio called “Walk in” (no name: carry on)'], ['audioFade', 'Fade out the audio'], ['audioStop', 'Stop the audio'], ['state', 'What\'s on screen now (JSON, for button labels)']]
          .map(([c, d]) => (u => `<tr><td style="white-space:nowrap;max-width:430px;overflow:hidden;text-overflow:ellipsis"><code data-copy="${esc(u)}" title="${esc(u)}\nClick to copy" style="cursor:copy">${esc(u)}</code></td><td class="muted">${d}</td></tr>`)(base + '/api/' + c + (c.includes('?') ? '&' : '?') + 'pin=' + info.pin)).join('')}</tbody></table>
        <p class="muted" style="font-size:12px">Click an address to copy it. Companion on this same computer can use <code>${esc(info.local)}</code> instead. Changing the PIN changes these addresses.</p>
        ${info.enabled ? '' : `<div class="row" style="align-items:center;gap:10px">PIN <b style="font:700 20px ui-monospace,Consolas,monospace;letter-spacing:3px;color:var(--acc)">${esc(info.pin)}</b><button class="sm" id="rmPin2">New PIN</button></div>`}`)(info.urls[0] || info.local) : ''}`;
    $('#rmOn', m).onchange = async e => draw(await host.remoteEnable(e.target.checked));
    $('#rmApi', m).onchange = async e => draw(await host.remoteEnable(e.target.checked, 'api'));
    if ($('#rmPin2', m)) $('#rmPin2', m).onclick = async () => { await host.remoteNewPin(); draw(await host.remoteInfo()); };
    m.querySelectorAll('[data-copy]').forEach(c => c.onclick = () => { navigator.clipboard.writeText(c.dataset.copy); toast('Copied'); });
    if ($('#rmPin', m)) $('#rmPin', m).onclick = async () => { await host.remoteNewPin(); draw(await host.remoteInfo()); };
    pushRemote();
  };
  draw(await host.remoteInfo());
}

