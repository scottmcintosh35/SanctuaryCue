// Size check for IPC arguments, without Electron (tested in tests/unit/payload.test.mjs).
// Roughly how many bytes the arguments hold, stopping as soon as `limit` is passed (so a huge payload costs little).
function sizeOver(args, limit) {
  let n = 0; const seen = new Set();
  const walk = v => {
    if (n > limit) return;
    if (v == null || typeof v === 'number' || typeof v === 'boolean') { n += 8; return; }
    if (typeof v === 'string') { n += v.length * 2; return; }
    if (ArrayBuffer.isView(v)) { n += v.byteLength; return; }
    if (v instanceof ArrayBuffer) { n += v.byteLength; return; }
    if (typeof v !== 'object' || seen.has(v)) { n += 8; return; }
    seen.add(v);
    if (Array.isArray(v)) { for (const x of v) { walk(x); if (n > limit) return; } return; }
    for (const k of Object.keys(v)) { n += k.length * 2; walk(v[k]); if (n > limit) return; }
  };
  for (const a of args) walk(a);
  return n > limit;
}
module.exports = { sizeOver };
