// The private part of the live state (1.37.1): sermon notes, stage messages and slide speaker notes. The console sends
// one entry per confidence output; the main process (windows.js routePrivate) sends each entry only to that output's
// windows, after this check. No Electron here, so it is unit tested (tests/unit/private-state.test.mjs).
//
// entryFor(id, entry, out): what output `id` may be sent. out: the main process's own copy of that output's settings
// (display-manager.js setOutputs), or null for the two Foldbacks ('fb1', 'fb2'), which always may show notes and stage
// messages (each has its own switch in the console). Anything not a confidence monitor gets nothing.
const EMPTY = Object.freeze({ notes: null, stageMsg: '', slideNotes: '', nextNotes: '', pk: '' });
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const isFb = id => id === 'fb1' || id === 'fb2';

function entryFor(id, entry, out) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return EMPTY;
  if (!isFb(id) && !(out && out.enabled !== false && out.kind === 'confidence')) return EMPTY;
  const n = entry.notes && typeof entry.notes === 'object' && typeof entry.notes.text === 'string'
    ? { text: entry.notes.text.slice(0, 200000), size: Number.isFinite(+entry.notes.size) ? +entry.notes.size : 100, page: Math.max(0, Math.floor(+entry.notes.page || 0)) } : null;
  return { notes: isFb(id) || out.notes === true ? n : null, stageMsg: isFb(id) || out.stageMsg !== false ? text(entry.stageMsg, 2000) : '',
    slideNotes: text(entry.slideNotes, 20000), nextNotes: text(entry.nextNotes, 20000), pk: text(entry.pk, 200) };
}
// Which output ids may be sent private content at all: the two Foldbacks and the confidence outputs.
const allowedIds = outputs => ['fb1', 'fb2', ...(outputs || []).filter(o => o && o.kind === 'confidence' && o.enabled !== false).map(o => o.id)];

module.exports = { entryFor, allowedIds, EMPTY };
