"use strict";
/* --- import --- */
function parseSongFile(raw, fname){
  const text = raw.replace(/^\uFEFF/, '').replace(/\r/g, '');
  const base = {id: uid(), author:'', ccli:'', copyright:'', themeId:'', arrangements:[], lines:''};
  if (/^\[S /m.test(text) && /^Words=/m.test(text)) {           // SongSelect .usr
    const kv = {}; text.split('\n').forEach(l => { const m = l.match(/^(\w+)=(.*)$/); if (m) kv[m[1]] = m[2]; });
    const fields = (kv.Fields || '').split('/t'), words = (kv.Words || '').split('/t');
    return {...base, title: kv.Title || fname, author: (kv.Author || '').replace(/\s*\|\s*/g, ', '), copyright: kv.Copyright || '',
      ccli: (text.match(/^\[S A?(\d+)\]/m) || [])[1] || '',
      text: fields.map((f, i) => `[${f.trim() || 'Verse'}]\n${(words[i] || '').split('/n').map(s => s.trim()).join('\n').trim()}`).join('\n\n')};
  }
  const lines = text.split('\n'); const ci = lines.findIndex(l => /^CCLI Song\s*#?\s*\d+/i.test(l.trim()));
  if (ci > 0) {                                                  // SongSelect lyrics .txt
    const ti = lines.findIndex(l => l.trim()); const title = lines[ti].trim();
    const foot = lines.slice(ci + 1).map(l => l.trim()).filter(Boolean);
    const author = foot[0] && !foot[0].startsWith('©') ? foot[0].replace(/\s*\|\s*/g, ', ') : '';
    const body = lines.slice(ti + 1, ci).map(l => { const t = l.trim(); return SECTION_RE.test(t) ? `\n[${t.replace(/:$/, '')}]` : t; }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    return {...base, title, author, ccli: lines[ci].match(/(\d+)/)[1], copyright: foot.find(l => l.startsWith('©')) || '', text: body};
  }
  if (/^\{(title|t):/im.test(text)) {                              // ChordPro (.cho, .pro, .chopro)
    const dir = k => (text.match(new RegExp('^\\{(?:' + k + '):\\s*(.*?)\\}\\s*$', 'im')) || [])[1] || '';
    let out = [];
    for (const l of text.split('\n')) { const t = l.trim(); const d = t.match(/^\{(\w+)(?::\s*(.*?))?\}$/);
      if (d) { const k = d[1].toLowerCase(); if (/^(soc|start_of_chorus)$/.test(k)) out.push('', `[${d[2] || 'Chorus'}]`); else if (/^(sov|start_of_verse|sob|start_of_bridge)$/.test(k)) out.push('', `[${d[2] || (k.includes('b') && !k.includes('verse') ? 'Bridge' : 'Verse')}]`);
        else if (/^(c|comment|ci)$/.test(k) && d[2] && SECTION_RE.test(d[2].trim())) out.push('', `[${d[2].trim().replace(/:$/, '')}]`); continue; }
      out.push(SECTION_RE.test(t) ? `\n[${t.replace(/:$/, '')}]` : t); }
    return {...base, title: dir('title|t') || fname.replace(/\.\w+$/, ''), author: dir('artist|composer|subtitle|st'), copyright: dir('copyright'), ccli: dir('ccli'),
      key: dir('key'), tempo: dir('tempo'), timeSig: dir('time'), text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim()};
  }
  return {...base, title: fname.replace(/\.(txt|usr)$/i, ''), text};
}
