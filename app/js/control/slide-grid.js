"use strict";
/* --- center slide grid --- */
function renderAudioItem(it, head, grid){
  const a = audioItem(it.audioId), on = AP.id === it.audioId && audioPlaying();
  head.innerHTML = `<h2>${esc(itemTitle(it))} <span class="muted">audio</span></h2><label class="chk"><input type="checkbox" id="itALoop" ${it.loop ? 'checked' : ''}> loop</label>`;
  grid.innerHTML = a ? `<div class="audcard" style="grid-column:1/-1"><div class="big">♪</div><div><h3>${esc(a.name)}</h3><div class="muted">${fmtDur(a.dur)}${a.how ? ' · ' + esc(a.how) : ''}</div>
      <div class="row" style="margin-top:10px"><button class="acc" id="itAPlay">${on ? '↺ Play from the start' : '▶ Play'}</button>${on ? '<button id="itAFade">Fade out</button><button id="itAStop">■ Stop</button>' : ''}</div>
      <p class="muted">Double-click it in the schedule to play. The screen doesn't change, and the arrow keys skip over audio. Volume, seek and output are in the <b>Audio</b> panel on the right.</p></div></div>`
    : '<div class="empty" style="grid-column:1/-1">This audio file is no longer in the library.</div>';
  $('#itALoop').onchange = e => { it.loop = e.target.checked; save(); if (AP.id === it.audioId && AP.el) { AP.el.loop = it.loop; renderAudioBar(); } };
  if ($('#itAPlay')) $('#itAPlay').onclick = () => { playAudio(it.audioId, {restart: true, loop: !!it.loop}).then(() => renderSlides()); };
  if ($('#itAFade')) $('#itAFade').onclick = () => { fadeOutAudio(3); setTimeout(renderSlides, 3100); };
  if ($('#itAStop')) $('#itAStop').onclick = () => { stopAudio(); renderSlides(); };
  renderCue();
}
