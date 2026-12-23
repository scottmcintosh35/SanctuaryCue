"use strict";
/* --- free backgrounds and video loops that come with SanctuaryCue --- */
const stockName = f => f.replace(/\.\w+$/, '').replace(/-loop$/, '').split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ') + (/-loop\./.test(f) ? ' (loop)' : '');
async function importStock(asked){
  let list = []; try { list = await host.stockList(); } catch {}
  const have = new Set([...db.media, ...db.mediaBin.map(b => b.item)].map(m => m.stockFile).filter(Boolean)); let n = 0;
  if (asked) for (const b of db.mediaBin.filter(b => list.some(f => f.file === b.item.stockFile))) n += mediaRestoreQuiet(b.id);   // deleted once, wanted again
  for (const f of list) { if (have.has(f.file)) continue;
    const bytes = await host.stockRead(f.file); if (!bytes) continue;
    const video = /\.webm$/i.test(f.file), id = uid();
    await idb.put(id, new Blob([bytes], {type: video ? 'video/webm' : 'image/jpeg'}));
    db.media.push({id, name: stockName(f.file), type: video ? 'video' : 'image', stockFile: f.file, folder: 'Media packs/Backgrounds and loops', cat: video ? 'Loop' : 'Background', added: Date.now()}); n++; }
  db.settings.stockDone = true; save();
  if (ui.tab === 'media') renderMedia();
  if (n) toast(`Added ${n} free backgrounds and video loops to Media`); else if (asked) toast('All the free backgrounds are already in Media');
}

/* --- pre-service countdown --- */
const clock12 = hhmm => { const [h, m] = String(hhmm || '').split(':').map(Number); if (isNaN(h)) return '?'; const d = new Date(); d.setHours(h, m || 0, 0, 0); return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}); };
function addCountdown(){
  const s = svc(), d = new Date(Date.now() + 10 * 60000); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const it = {id: uid(), type: 'countdown', mode: 'time', time: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), mins: 5,
    text: 'Service begins in', atZero: 'end', endText: 'Welcome!'};
  s.items.splice(s.items[0]?.type === 'header' ? 1 : 0, 0, it);
  ui.preview = null; ui.selItemId = it.id; save(); renderService(); renderSlides(); renderCue();
  toast('Countdown added at the top of the schedule. Set the start time in the middle, then double-click it to go live.');
}
/* What happens when a live countdown reaches zero. */
/* "Stop at" a time of day: a looping presentation ends by itself (e.g. at 11:00 when the service starts) and the next item goes live */
function stopTarget(it){ if (!it || !it.stopAt) return 0; const [h, m] = String(it.stopAt).split(':').map(Number); if (isNaN(h)) return 0; const d = new Date(); d.setHours(h, m || 0, 0, 0); return +d; }
function armStop(it){ const t = REHEARSAL && stopTarget(it) ? rhStopAt(it) : stopTarget(it); live.stopEnd = t > Date.now() ? t : 0; live.stopItem = live.stopEnd ? it.id : null; }
function stopCheck(){
  if (!live.stopEnd || Date.now() < live.stopEnd) return;
  const id = live.stopItem; live.stopEnd = 0; live.stopItem = null;
  if (live.itemId !== id) return;
  const items = svc().items.filter(i => i.type !== 'header'), k = items.findIndex(i => i.id === id);
  for (let j = k + 1; k >= 0 && j < items.length; j++) if (slidesFor(items[j]).length) { clearTimeout(autoT); autoT = null; live.autoEnd = 0; goLive(items[j].id, 0); toast(`${itemTitle(findItem(id))} stopped at ${stopClock(id)}: ${itemTitle(items[j])} is live`); return; }
  clearTimeout(autoT); autoT = null; live.autoEnd = 0; clearAll(); toast(`${itemTitle(findItem(id))} stopped at its set time`);
}
const stopClock = id => { const t = stopTarget(findItem(id)); return t ? new Date(t).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) : ''; };
function cdCheck(){
  stopCheck();
  const sl = live.slides[live.index];
  if (!sl || !sl.cd || live.cdItem !== live.itemId || live.cdDone || !live.cdEnd || Date.now() < live.cdEnd) return;
  live.cdDone = true;
  if (sl.cd.atZero === 'next') { const p = nextPos(live.itemId, live.index, 1); if (p) goLive(p.itemId, p.index); }
}
function wireCdForm(it, grid){
  grid.insertAdjacentHTML('afterbegin', `<div class="cdform">
    <div><label>Count down</label><select id="cdMode"><option value="time">to a time of day</option><option value="mins">for a number of minutes</option></select></div>
    <div id="cdTimeW"><label>Service starts at</label><input type="time" id="cdTime" value="${esc(it.time || '')}"></div>
    <div id="cdMinsW"><label>Minutes</label><input type="number" id="cdMins" min="0.5" step="0.5" value="${esc(it.mins || 5)}"></div>
    <div><label>Words with the clock</label><input id="cdText" value="${esc(it.text || '')}" placeholder="(just the clock)"></div>
    <div><label>When it reaches zero</label><select id="cdZero"><option value="hold">stay on 0:00</option><option value="end">show a message</option><option value="next">go to the next item</option></select></div>
    <div id="cdEndW"><label>Message at zero</label><input id="cdEnd" value="${esc(it.endText || '')}"></div>
    <div class="muted" style="grid-column:1/-1">Double-click the slide (or the schedule item) to put the countdown on the screens. A countdown to a time is always right, however early you start it.
      The theme and a background dragged from Media style it like any other slide.</div></div>`);
  $('#cdMode').value = it.mode || 'time'; $('#cdZero').value = it.atZero || 'hold';
  const vis = () => { $('#cdTimeW').hidden = $('#cdMode').value !== 'time'; $('#cdMinsW').hidden = $('#cdMode').value !== 'mins'; $('#cdEndW').hidden = $('#cdZero').value !== 'end'; };
  vis();
  const upd = restart => { save(); renderService();
    if (live.itemId === it.id) { if (restart) goLive(it.id, 0); else refreshLive(); }
    renderSlides(); renderCue(); };
  $('#cdMode').onchange = e => { it.mode = e.target.value; upd(true); };
  $('#cdTime').onchange = e => { if (e.target.value) { it.time = e.target.value; upd(true); } };
  $('#cdMins').onchange = e => { const v = parseFloat(e.target.value); if (v > 0) { it.mins = v; upd(true); } };
  $('#cdText').onchange = e => { it.text = e.target.value; upd(false); };
  $('#cdZero').onchange = e => { it.atZero = e.target.value; vis(); upd(false); };
  $('#cdEnd').onchange = e => { it.endText = e.target.value; upd(false); };
}

