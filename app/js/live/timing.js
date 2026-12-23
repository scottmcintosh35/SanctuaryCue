"use strict";
/* --- service timing: a planned length for each item, and during the service how far ahead or behind you are --- */
const fmtLen = sec => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : s ? `${m}:${String(s).padStart(2, '0')}` : `${m} min`; };
const parseLen = v => { v = String(v || '').trim().replace(/\s*(min|mins|m)$/i, ''); if (!v) return 0;
  const p = v.split(':').map(Number); if (p.some(x => !isFinite(x) || x < 0)) return NaN;
  return Math.round(p.length === 1 ? p[0] * 60 : p.length === 2 ? p[0] * 60 + p[1] : p[0] * 3600 + p[1] * 60 + p[2]); };
const planInfo = (s = svc()) => planTimes(s && s.items, s && s.start);   // 1.43: with the items that start at a set time (planning/model.js)
function planBase(s){ // when the schedule starts: its start time today, or else when its first item went live today
  if (s.start && !REHEARSAL && (!s.date || s.date === localDay())) { const [hh, mm] = s.start.split(':').map(Number); const d = new Date(); d.setHours(hh, mm, 0, 0); return +d; }
  return planRun && planRun.svcId === s.id && planRun.day === localDay() ? planRun.base : null; }
function planClock(s, offsetSec){ if (!s.start) return ''; const [hh, mm] = s.start.split(':').map(Number); const d = new Date(2000, 0, 1, hh, mm); d.setSeconds(offsetSec);
  return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}); }
let planRun = null;
function planStart(itemId){ const s = svc(); if (!s.items.some(i => i.id === itemId)) return;
  if (!planRun || planRun.svcId !== s.id || planRun.day !== localDay()) planRun = {svcId: s.id, day: localDay(), base: Date.now() - (planInfo(s).at[itemId] || 0) * 1000}; }
function planNow(){
  const s = svc(), it = live.itemId && s.items.find(i => i.id === live.itemId); if (!it || !(+it.plan) || !live.itemSince) return null;
  const pi = planInfo(s), base = planBase(s), len = +it.plan * 1000;
  return {title: itemTitle(it), endAt: live.itemSince + len, plannedEnd: base != null ? base + pi.at[it.id] * 1000 + len : null, svcEnd: base != null ? base + pi.total * 1000 : null};
}
// {left: seconds left in this item (negative = over), drift: seconds behind (negative = ahead) or null}
function planState(p, now = Date.now()){ if (!p) return null;
  return {left: Math.round((p.endAt - now) / 1000), drift: p.plannedEnd != null ? Math.round((Math.max(now, p.endAt) - p.plannedEnd) / 1000) : null}; }
const mmss = x => { x = Math.abs(Math.round(x)); return (x >= 3600 ? Math.floor(x / 3600) + ':' + String(Math.floor(x % 3600 / 60)).padStart(2, '0') : Math.floor(x / 60)) + ':' + String(x % 60).padStart(2, '0'); };
const driftText = d => d == null ? '' : Math.abs(d) < 30 ? 'on time' : `${Math.abs(d) < 60 ? Math.abs(d) + ' s' : Math.round(Math.abs(d) / 60) + ' min'} ${d > 0 ? 'behind' : 'ahead'}`;
const leftText = l => l >= 0 ? `${mmss(l)} left` : `${mmss(l)} over`;
function renderPlanBar(){
  const b = $('#planBar'); if (!b) return; const p = planNow(), st = planState(p);
  if (!st) { if (!b.hidden) b.hidden = true; return; }
  b.hidden = false; b.className = 'planbar' + (st.left < 0 ? ' over' : st.drift > 120 ? ' late' : '');
  const ends = p.svcEnd != null ? new Date(p.svcEnd + Math.max(0, st.drift || 0) * 1000 + Math.min(0, st.drift || 0) * 1000).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) : '';
  const html = `<span class="l">${leftText(st.left)}</span><span class="t">⏱ ${esc(p.title)}${st.drift != null ? ` · <b>${driftText(st.drift)}</b>` : ''}${ends ? ` · ends ~${ends}` : ''}</span>`;
  if (b._h !== html) { b._h = html; b.innerHTML = html; }
}
function suggestLen(it){
  const sl = (() => { try { return slidesFor(it); } catch { return []; } })();
  if (it.type === 'song') return Math.max(180, Math.ceil(sl.length * 30 / 30) * 30);
  if (it.type === 'countdown') return it.mode === 'time' ? 0 : (+it.mins || 5) * 60;
  if (it.type === 'audio') { const a = audioItem(it.audioId); return a && a.dur ? Math.round(a.dur) : 0; }
  if (it.type === 'media') { const m = mediaItem(it.mediaId); return m && m.type === 'video' && m.dur && it.loop === false ? Math.round(m.dur) : 0; }
  if (it.type === 'scripture') return 120;
  if (it.type === 'playlist') return it.loop !== false ? 0 : sl.reduce((t, x, i) => t + (autoPlan(it, i)?.secs || 0), 0);
  const d = docOf(it), tm = d && d.timing; if (tm && +tm.auto && !tm.loop) return sl.length * tm.auto;
  return 0; }
