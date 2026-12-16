// Checks IPC arguments before a handler sees them, without Electron (tested in tests/unit/payload.test.mjs).
// Electron passes arguments by structured clone, so in the main process they can be: null/undefined, booleans,
// numbers, bigints, strings, plain objects, arrays, Maps, Sets, Dates, typed arrays / DataView / Buffer and
// ArrayBuffers. Anything else (class instances, RegExp, Error, …) is refused, as are nesting deeper than `maxDepth`,
// more than `maxItems` values in all, objects that contain themselves, and more than `maxBytes` of data
// (strings counted as UTF-8 bytes). It stops as soon as a limit is passed, so a huge payload costs little.
const LIMITS = { maxDepth: 32, maxItems: 200000 };

function checkPayload(args, maxBytes, { maxDepth = LIMITS.maxDepth, maxItems = LIMITS.maxItems } = {}) {
  let bytes = 0, items = 0, why = '';
  const onPath = new Set(), counted = new Set();
  const fail = w => { why = w; return false; };
  const walk = (v, depth) => {
    if (++items > maxItems) return fail(`more than ${maxItems} values`);
    if (v === null || v === undefined || typeof v === 'boolean') { bytes += 1; }
    else if (typeof v === 'number') { bytes += 8; }
    else if (typeof v === 'bigint') { bytes += 8; }
    else if (typeof v === 'string') {
      if (v.length > maxBytes - bytes) return fail('too large');      // UTF-8 never takes fewer bytes than characters
      bytes += Buffer.byteLength(v, 'utf8');
    }
    else if (typeof v !== 'object') return fail(`a ${typeof v} can't be sent`);
    else if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && v instanceof SharedArrayBuffer)) {
      bytes += v.byteLength;
    }
    else if (v instanceof Date) { bytes += 8; }
    else {
      const proto = Object.getPrototypeOf(v);
      const kind = Array.isArray(v) ? 'array' : v instanceof Map ? 'map' : v instanceof Set ? 'set' : (proto === Object.prototype || proto === null) ? 'object' : '';
      if (!kind) return fail(`a ${(v.constructor && v.constructor.name) || 'value'} can't be sent`);
      if (onPath.has(v)) return fail('an object that contains itself');
      if (counted.has(v)) return true;                            // the same object again, elsewhere: counted once
      if (depth >= maxDepth) return fail(`nested more than ${maxDepth} deep`);
      onPath.add(v); counted.add(v);
      if (kind === 'array' || kind === 'set') { for (const x of v) if (!walk(x, depth + 1) || bytes > maxBytes) break; }
      else if (kind === 'map') { for (const [k, x] of v) if (!walk(k, depth + 1) || !walk(x, depth + 1) || bytes > maxBytes) break; }
      else for (const k of Object.keys(v)) { bytes += Buffer.byteLength(k, 'utf8'); if (!walk(v[k], depth + 1) || bytes > maxBytes) break; }
      onPath.delete(v);
    }
    if (!why && bytes > maxBytes) fail('too large');
    return !why;
  };
  for (const a of args) if (!walk(a, 0)) break;
  return why;
}
// Kept for callers of 1.35.1: true when the arguments are over `limit` bytes (or refused for another reason).
const sizeOver = (args, limit) => !!checkPayload(args, limit);
module.exports = { checkPayload, sizeOver, LIMITS };
