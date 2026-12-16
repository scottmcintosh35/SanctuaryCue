// Splits FFmpeg's MJPEG output into whole JPEG pictures (start marker FFD8 to end marker FFD9; FFmpeg's pictures
// carry nothing else). Only the newest whole picture of each piece is kept, so a slow window never gets a queue of
// old pictures, and the unfinished part is never allowed to grow past `max` bytes (a stream that has stopped making
// sense is dropped rather than filling memory). No Electron here, so it can be tested on its own.
const SOI = Buffer.from([0xff, 0xd8]), EOI = Buffer.from([0xff, 0xd9]);

class FrameSplitter {
  constructor(max = 8 * 1024 * 1024) { this.max = max; this.buf = Buffer.alloc(0); this.dropped = 0; }
  // Add a piece; returns {frame: the newest whole picture or null, count: how many whole pictures were in it}.
  push(chunk) {
    let buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk, frame = null, count = 0;
    for (;;) {
      const s = buf.indexOf(SOI); if (s < 0) { buf = Buffer.alloc(0); break; }
      const e = buf.indexOf(EOI, s + 2); if (e < 0) { if (s) buf = buf.subarray(s); break; }
      frame = buf.subarray(s, e + 2); buf = buf.subarray(e + 2); count++;
    }
    if (buf.length > this.max) { buf = Buffer.alloc(0); this.dropped++; }
    // keep our own copy of the small unfinished part, so the big piece it came from can be freed
    this.buf = buf.length ? Buffer.from(buf) : buf;
    return { frame, count };
  }
  get pending() { return this.buf.length; }
}
module.exports = { FrameSplitter };
