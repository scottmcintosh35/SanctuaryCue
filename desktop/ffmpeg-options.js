// What the church's own copy of FFmpeg can do. Every church has another version, so it is asked, not guessed from its
// version number (builds from Git have none). No Electron here, so it can be tested on its own.
const fs = require('fs');
const procs = require('./procs');

/* RTSP cameras: the option that gives up on a camera that doesn't answer. In FFmpeg 5 and later it is "-timeout"; in
   FFmpeg 4 it is "-stimeout", and "-timeout" there means "wait for a camera to connect to this computer", so no camera
   ever gave a picture (until 1.46.2). Only FFmpeg 4's help names "-stimeout". */
const rtspTimeoutOption = help => /^\s*-stimeout\s/m.test(String(help || '')) ? '-stimeout' : '-timeout';

const known = new Map();   // file|size|time -> option: asked once for each FFmpeg, and again when it is updated
const fileKey = ff => { try { const s = fs.statSync(ff); return `${ff}|${s.size}|${s.mtimeMs}`; } catch { return ff; } };
// cb(option): at once when it is known, otherwise once FFmpeg has answered. One that can't answer gets today's option; asked again next time.
function rtspTimeout(ff, cb) {
  const k = fileKey(ff); if (known.has(k)) return cb(known.get(k));
  procs.execFile(ff, ['-hide_banner', '-h', 'demuxer=rtsp'], { windowsHide: true, encoding: 'utf8', timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => {
    const opt = rtspTimeoutOption(out); if (!err && /-timeout\s/.test(out)) known.set(k, opt);
    cb(opt);
  });
}
module.exports = { rtspTimeoutOption, rtspTimeout };
