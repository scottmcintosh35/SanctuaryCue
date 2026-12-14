"use strict";
/* --- Fonts: everything installed on this computer, with a searchable picker --- */
const COMMON_FONTS = ['Arial', 'Arial Black', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Century Gothic', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Franklin Gothic Medium', 'Gabriola',
  'Georgia', 'Impact', 'Lucida Sans Unicode', 'Palatino Linotype', 'Segoe Print', 'Segoe Script', 'Segoe UI', 'Sitka Text', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
let FONT_FAMILIES = null;
const fontFamilyOf = css => (css || '').split(',')[0].replace(/["']/g, '').trim() || 'Segoe UI';
const fontCss = fam => `"${fam.replace(/"/g, '')}", ${/serif|times|georgia|palatino|cambria|constantia|garamond|book|roman|sitka/i.test(fam) && !/sans/i.test(fam) ? 'serif' : 'sans-serif'}`;
async function loadFonts(){
  if (FONT_FAMILIES) return FONT_FAMILIES;
  let fams = [];
  try { if (window.queryLocalFonts) fams = [...new Set((await window.queryLocalFonts()).map(f => f.family))]; } catch {}
  if (!fams.length && host && host.fonts) try { fams = [...new Set(await host.fonts())]; } catch {}
  if (!fams.length) return COMMON_FONTS;              // not cached, so the next try can still find them
  return FONT_FAMILIES = fams.filter(f => !/^(@|Marlett$|MT Extra$)/.test(f)).sort((a, b) => a.localeCompare(b));
}
function closeFontPop(){ document.querySelector('.fontpop')?.remove(); document.removeEventListener('mousedown', fontPopOutside, true); }
function fontPopOutside(e){ if (!e.target.closest('.fontpop')) closeFontPop(); }
function fontPicker(btn, current, onPick){
  const show = css => { btn.textContent = fontFamilyOf(css); btn.style.fontFamily = css; };
  show(current);
  btn.onclick = async e => {
    e.stopPropagation(); if (document.querySelector('.fontpop')) return closeFontPop();
    const all = await loadFonts(), recent = (db.settings.recentFonts || []).filter(f => f !== fontFamilyOf(current)).slice(0, 6);
    const pop = document.createElement('div'); pop.className = 'fontpop';
    pop.innerHTML = `<input placeholder="🔍 Search ${all.length} fonts" spellcheck="false"><div class="fl"></div>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.left = Math.max(6, Math.min(r.left, innerWidth - 340)) + 'px';
    pop.style.top = (r.bottom + 450 < innerHeight ? r.bottom + 4 : Math.max(6, r.top - 444)) + 'px';
    const cur = fontFamilyOf(current), list = pop.querySelector('.fl'), q = pop.querySelector('input');
    const row = f => `<div data-ff="${esc(f)}" class="${f === cur ? 'pick' : ''}" style="font-family:${esc(fontCss(f))}" title="${esc(f)}">${esc(f)}</div>`;
    const draw = () => { const t = q.value.trim().toLowerCase(), hit = all.filter(f => f.toLowerCase().includes(t));
      list.innerHTML = (!t && recent.length ? `<div class="fh">Recently used</div>${recent.map(row).join('')}<div class="fh">${FONT_FAMILIES ? 'On this computer' : 'Common fonts'}</div>` : '')
        + (hit.map(row).join('') || '<div class="fh">No font matches</div>');
      list.querySelectorAll('[data-ff]').forEach(d => d.onclick = () => { const f = d.dataset.ff, css = fontCss(f);
        db.settings.recentFonts = [f, ...(db.settings.recentFonts || []).filter(x => x !== f)].slice(0, 8); save();
        current = css; show(css); closeFontPop(); onPick(css); }); };
    q.oninput = draw; draw(); q.focus();
    list.querySelector('.pick')?.scrollIntoView({block: 'center'});
    document.addEventListener('mousedown', fontPopOutside, true);
  };
}
function themeOptions(sel, allowDefault = true){ return (allowDefault ? `<option value="">Theme: default</option>` : '') + db.themes.map(t => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join(''); }
const LINE_OPTS = [['', 'Default'], ['0', 'Whole stanza'], ['1', '1 line'], ['2', '2 lines'], ['3', '3 lines'], ['4', '4 lines'], ['6', '6 lines']];
const lineOptions = sel => LINE_OPTS.map(([v, n]) => `<option value="${v}" ${String(sel ?? '') === v ? 'selected' : ''}>${n}</option>`).join('');
function refreshLive(){ if (live.itemId) { const it = findItem(live.itemId); if (it) { live.slides = slidesFor(it); if (live.index >= live.slides.length) live.index = live.slides.length - 1; } } broadcast(); }

