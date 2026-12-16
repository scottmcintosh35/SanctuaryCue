// Media tools that use programs already on this computer: the installed fonts (PowerShell), audio conversion
// (the church's FFmpeg) and PowerPoint import (the installed PowerPoint, hidden, read-only, macros off).
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const ipc = require('./ipc');
const { findFfmpeg } = require('./ffmpeg');
const procs = require('./procs');

/* Installed font families, straight from Windows (includes fonts installed just for this user). */
let fontList = null;
function register() {
ipc.handle('fonts', 'app', () => fontList || (fontList = new Promise(res => {
  const ps = "Add-Type -AssemblyName System.Drawing; [Console]::OutputEncoding=[Text.Encoding]::UTF8; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }";
  procs.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20000, maxBuffer: 4e6 },
    (err, out) => { const l = err ? [] : out.split(/\r?\n/).map(x => x.trim()).filter(Boolean); if (!l.length) fontList = null; res(l); });
})));
ipc.handle('audio-convert', 'main', async (_e, bytes, name) => {
  if (!(bytes instanceof Uint8Array)) return { error: 'not allowed' };
  const ff = findFfmpeg(); if (!ff) return { error: 'noffmpeg' };
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'sanctuarycue-audio-'));
  const inp = path.join(dir, 'in' + (path.extname(String(name || '')).replace(/[^.\w]/g, '') || '.bin')), out = path.join(dir, 'out.m4a');
  try {
    fs.writeFileSync(inp, Buffer.from(bytes));
    await new Promise((res, rej) => procs.execFile(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-i', inp, '-vn', '-map', '0:a:0', '-c:a', 'aac', '-b:a', '256k', out],
      { windowsHide: true, timeout: 10 * 60 * 1000, maxBuffer: 1e6 }, (err, _o, se) => err ? rej(new Error((se || err.message).toString().trim().split('\n').pop())) : res()));
    return { bytes: new Uint8Array(fs.readFileSync(out)) };
  } catch (err) { return { error: err.message || 'conversion failed' }; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
}, { error: 'not allowed' });
ipc.handle('ppt-export', 'main', async (_e, bytes, name) => {
  if (!(bytes instanceof Uint8Array)) return { error: 'not allowed' };
  const ext = (path.extname(String(name || '')).toLowerCase().match(/^\.(pptx|ppt|pptm|ppsx|pps|odp)$/) || ['.pptx'])[0];
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'sanctuarycue-ppt-'));
  const inp = path.join(dir, 'deck' + ext), out = path.join(dir, 'out');
  try {
    fs.mkdirSync(out); fs.writeFileSync(inp, Buffer.from(bytes));
    const enc = Buffer.from(PPT_PS, 'utf16le').toString('base64');
    const stdout = await new Promise((res, rej) => procs.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc],
      { windowsHide: true, timeout: 5 * 60 * 1000, maxBuffer: 2e7, env: { ...process.env, SC_PPT_IN: inp, SC_PPT_OUT: out } },
      (err, so, se) => { so = String(so || ''); if (/NOPOWERPOINT/.test(so) || so.includes('JSON')) return res(so); err ? rej(new Error(String(se || err.message).trim().split('\n').pop())) : res(so); }));
    if (/NOPOWERPOINT/.test(stdout)) return { error: 'nopowerpoint' };
    const line = stdout.split(/\r?\n/).find(l => l.startsWith('JSON'));
    if (!line) return { error: 'PowerPoint could not open the file' };
    const j = JSON.parse(line.slice(4));
    const slides = [].concat(j.slides || []).filter(x => x && path.resolve(String(x.file)).startsWith(path.resolve(out) + path.sep)).map(x => ({
      adv: +x.adv || 0, fx: +x.fx || 0, dur: +x.dur || 0,
      png: new Uint8Array(fs.readFileSync(x.file)), text: String(x.text || '').replace(/\r\n?|\v/g, '\n'), notes: String(x.notes || '').replace(/\r\n?|\v/g, '\n') }));
    return { w: j.w, h: j.h, loop: !!j.loop, advMode: +j.advMode || 2, slides };
  } catch (err) { return { error: (err.message || 'PowerPoint import failed').slice(0, 300) }; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
}, { error: 'not allowed' });
}
/* ---------------- PowerPoint ----------------
   Opens the deck in the PowerPoint installed on this PC (hidden, read-only, macros off) and saves
   each visible slide as a 1920-wide PNG, with its text and speaker notes. A PowerPoint the user
   already has open is left running. */
const PPT_PS = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$inp = $env:SC_PPT_IN; $out = $env:SC_PPT_OUT
$was = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
try { $pp = New-Object -ComObject PowerPoint.Application } catch { Write-Output 'NOPOWERPOINT'; exit 0 }
try { $pp.AutomationSecurity = 3 } catch {}
$deck = $null
try {
  $deck = $pp.Presentations.Open($inp, -1, 0, 0)
  $slW = $deck.PageSetup.SlideWidth; $slH = $deck.PageSetup.SlideHeight
  $pxW = 1920; $pxH = [int][Math]::Round(1920 * $slH / $slW)
  $res = New-Object System.Collections.ArrayList
  foreach ($s in $deck.Slides) {
    if ($s.SlideShowTransition.Hidden -ne 0) { continue }
    $f = Join-Path $out ('s' + $s.SlideIndex + '.png')
    $s.Export($f, 'PNG', $pxW, $pxH)
    $t = @(); foreach ($shp in $s.Shapes) { try { if ($shp.HasTextFrame -ne 0 -and $shp.TextFrame.HasText -ne 0) { $t += $shp.TextFrame.TextRange.Text } } catch {} }
    $n = ''
    try { foreach ($shp in $s.NotesPage.Shapes) { try { if ($shp.PlaceholderFormat.Type -eq 2) { $n = $shp.TextFrame.TextRange.Text } } catch {} } } catch {}
    $tr = $s.SlideShowTransition
    $adv = 0; if ($tr.AdvanceOnTime -ne 0) { $adv = $tr.AdvanceTime }
    $fx = 0; $dur = 0; try { $fx = $tr.EntryEffect; $dur = $tr.Duration } catch {}
    [void]$res.Add(@{ file = $f; text = ($t -join [char]10); notes = $n; adv = $adv; fx = $fx; dur = $dur })
  }
  $loop = $false; $advMode = 2; try { $loop = ($deck.SlideShowSettings.LoopUntilStopped -ne 0); $advMode = $deck.SlideShowSettings.AdvanceMode } catch {}
  Write-Output ('JSON' + (ConvertTo-Json @{ w = $slW; h = $slH; loop = $loop; advMode = $advMode; slides = @($res) } -Depth 4 -Compress))
} finally {
  if ($deck) { try { $deck.Close() } catch {} }
  if (-not $was) { try { $pp.Quit() } catch {} }
  try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pp) } catch {}
}
`;
module.exports = { register };
