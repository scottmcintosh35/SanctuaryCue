"use strict";
/* --- automatic updates (the download itself happens in the desktop shell) --- */
let updS = null;
const RELEASES = 'https://github.com/scottmcintosh35/SanctuaryCue/releases/latest';
function updText(s){
  if (!s) return '';
  if (!s.packaged) return '(updates work in the installed app)';
  switch (s.state) {
    case 'checking': return 'Checking…';
    case 'downloading': return `Downloading version ${s.latest}… ${s.percent || 0}%`;
    case 'ready': return `Version ${s.latest} has downloaded: it installs when you close SanctuaryCue.`;
    case 'portable': return `Version ${s.latest} is out. This is the portable copy, so download the new one from GitHub.`;
    case 'none': return `Up to date (checked ${new Date(s.checked).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}).`;
    case 'error': return 'Could not check for updates' + (/ENOTFOUND|ERR_INTERNET|net::/i.test(s.error) ? ': no internet connection.' : `: ${s.error}`);
    default: return '';
  }
}
function renderUpd(s){
  if (s) updS = s; s = updS; if (!s) return;
  const b = $('#updBtn'); if (b) { const show = s.state === 'ready' || s.state === 'portable'; b.hidden = !show;
    if (show) { b.textContent = s.state === 'ready' ? `⬆ Update to ${s.latest}` : `⬆ ${s.latest} is out`;
      b.title = s.state === 'ready' ? 'A new version has downloaded. It installs when you close SanctuaryCue, or click to restart now.' : 'A new version is out: click to open the download page'; } }
  const i = $('#updInfo'); if (i) i.textContent = updText(s);
}
function updClick(){
  const s = updS; if (!s) return;
  if (s.state === 'portable') { window.open(RELEASES); return; }
  if (s.state !== 'ready') return;
  const busy = anyScreenOpen(), recording = typeof recNow !== 'undefined' && recNow.on;
  modal(`Install version ${s.latest}`, `<p style="margin-top:0">Version <b>${esc(s.latest)}</b> has downloaded. It installs by itself the next time you close SanctuaryCue, so you don't have to do anything.</p>
    <p>Or restart now: SanctuaryCue closes the usual way (today's backup brought up to date${recording ? ', the recording finished and saved' : ''}), installs it and opens again. ${busy || recording ? `<b>${[busy && 'The screens are open, so they will go dark', recording && 'the recording stops'].filter(Boolean).join(', and ')}.</b> Better to wait until after the service.` : 'It takes about half a minute.'}</p>
    <p class="muted" style="font-size:12px">What's new: <a href="#" id="updNotes" style="color:var(--acc)">the release notes on GitHub</a></p>`, () => { host.updateInstall(); }, 'Restart and install');
  $('#updNotes').onclick = e => { e.preventDefault(); window.open(RELEASES); };
}

