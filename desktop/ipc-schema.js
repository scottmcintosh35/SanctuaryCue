// The arguments each IPC channel takes, checked before its handler runs (tested in tests/unit/ipc-path.test.mjs).
// Types: str, num (finite), int (whole, >= 0), bool, obj (plain object), arr, bytes (typed array, DataView or
// ArrayBuffer), any. A trailing ? also allows undefined or null; a | allows either type. More arguments than listed
// are refused. Every channel registered through ipc.js must be listed here (a test checks).
const SCHEMAS = {
  // remote control
  'remote-state': ['obj'], 'remote-info': [], 'remote-enable': ['bool', 'str?'], 'obs-live': ['str'], 'obs-media-piece': ['str', 'int', 'str', 'bytes', 'bool', 'int?', 'int?'], 'obs-media-forget': ['str'], 'obs-detect': [], 'remote-newpin': [],
  'remote-retire-pin': [], 'remote-newkey': ['str'], 'remote-set': ['obj'],
  // windows and screens
  'screens-config': ['obj'], 'displays': [], 'identify-displays': [], 'raise-main': [], 'raise-back': [], 'close-ready': [],
  'rehearsal-open': ['str', 'bool?'],
  // the Display Manager (1.37)
  'outputs-config': ['arr'], 'output-open': ['str', 'bool?'], 'output-close': ['str'], 'output-place': [], 'display-state': [],
  'display-assign': ['str', 'str', 'str?'], 'display-rename': ['str', 'str'], 'display-forget': ['str'], 'display-confirm': ['str', 'str'], 'display-use': ['str', 'str'],
  'display-group': ['obj'], 'display-group-delete': ['str'],
  // the private part of the live state, for the confidence outputs allowed to show it (1.37.1)
  'private-state': ['obj'],
  // tools and media
  'fonts': [], 'ffmpeg-info': [], 'ffmpeg-choose': [], 'audio-convert': ['bytes', 'str?'], 'ppt-export': ['bytes', 'str?'],
  'stock-list': [], 'stock-read': ['str'], 'yt-info': ['str'], 'yt-browse': [],
  'songselect-open': [], 'songselect-signout': [], 'songselect-browser': [], 'songselect-watching': [],
  // files
  'save-file': ['str', 'bytes|str', 'str?'], 'ew-read': ['bytes', 'str?', 'str?'], 'ew-library': ['bool'], 'take-open-files': [],
  'flush-storage': [], 'builtin-bible': ['str?'], 'run-sheet': ['str', 'str?', 'str?'], 'pd-render': ['arr', 'arr', 'obj'],
  // backups
  'backup-choose': [], 'backup-pick': [], 'backup-library': ['str', 'str', 'str', 'num?'], 'backup-put': ['str', 'str', 'str', 'bytes', 'str?'],
  'backup-get': ['str', 'str', 'str'], 'backup-missing': ['str', 'str', 'arr'], 'backup-list': ['str'], 'backup-read': ['str', 'str'],
  'backup-commit': ['str', 'str', 'obj', 'str?'], 'backup-verify': ['str', 'str'], 'backup-scan': ['str'],
  // diagnostics
  'log': ['str', 'str'], 'log-open': [], 'log-save': [], 'diag-info': [],
  // cameras
  'netcam-config': ['arr'], 'netcam-pass': ['str', 'str?'], 'netcam-has-pass': ['str'], 'netcam-sub': ['str', 'bool'], 'netcam-ack': ['str', 'int?'],
  // recording
  'rec-start': ['str?'], 'rec-stop': [], 'rec-state': [], 'rec-folder': [], 'rec-chunk': ['bytes'], 'rec-end': ['str?'],
  // updates
  'update-check': [], 'update-state': [], 'update-install': [],
};

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v));
const TYPES = {
  str: v => typeof v === 'string', num: v => typeof v === 'number' && Number.isFinite(v), int: v => Number.isSafeInteger(v) && v >= 0,
  bool: v => typeof v === 'boolean', obj: isObj, arr: Array.isArray, bytes: v => ArrayBuffer.isView(v) || v instanceof ArrayBuffer, any: () => true,
};
const fits = (spec, v) => {
  const opt = spec.endsWith('?'), kinds = spec.replace(/\?$/, '').split('|');
  return (opt && v == null) || kinds.some(k => TYPES[k](v));
};
// '' when the arguments fit the channel's schema, otherwise the reason.
function checkArgs(channel, args) {
  const s = SCHEMAS[channel];
  if (!s) return 'no schema for this channel';
  if (args.length > s.length) return `${args.length} arguments, expected at most ${s.length}`;
  for (let i = 0; i < s.length; i++) if (!fits(s[i], args[i])) return `argument ${i + 1} is not ${s[i].replace(/\?$/, '').replaceAll('|', ' or ')}`;
  return '';
}
module.exports = { SCHEMAS, checkArgs };
