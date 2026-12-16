# Backups and recovery

How SanctuaryCue keeps the library safe, what is in a backup folder, and what to do when something goes wrong.
(Operator-facing steps are also in Help → Backups.)

## Where things live

| What | Where | Notes |
|---|---|---|
| Songs, schedules, presentations, themes, settings | the app's page storage (`localStorage`, key `sanctuary-db`) | written whole on every change, so a stop half way leaves the previous library |
| Pictures, videos, audio, imported Bibles | the app's media storage (IndexedDB `sanctuary`) | |
| Phone remote PIN and keys, FFmpeg path | `remote.json` in the app's data folder | PIN and keys encrypted by Windows when it can (see REMOTE_SECURITY.md) |
| Network camera passwords | `netcam-secrets.json` in the app's data folder | only stored encrypted; never in the library or a backup |
| Backups | the folder chosen in 🛟 Backups (a USB stick or a OneDrive / Google Drive folder is best) | |

## A backup folder

```
SanctuaryCue Backup/
  library-2026-12-14.json                 the library on that day (replaced through the day)
  library-2026-12-14.json.sha256          its SHA-256 (since 1.35)
  library-2026-12-14.manifest.json        since 1.35.2: written last; the library's hash and every file it needs
  library-2026-12-14-kept-101500.json     an earlier backup of that day, kept because the library shrank a lot
  before-restore-2026-12-14-1015.json     the library as it was just before a restore
  checksums.json                          since 1.35.2: hash and size of each file in media/ and bibles/
  media/<id>                              pictures, videos and audio, copied once each
  bibles/<id>.json                        imported Bibles
```

The last 14 days are kept (Backups → Keep); kept-, before-restore- files are not removed automatically.

## How a backup is made (1.35.2)

1. **One at a time.** The main process runs backup operations one after another; a backup asked for while one runs
   (closing the app during the daily backup, say) waits for it.
2. **Leftovers cleaned.** `.part` files older than 10 minutes, left by an interrupted backup, are removed.
3. **The library.** Its checksum is written as `.sha256.next`, then the library (to a unique `.part`, read back and
   compared, then renamed), then the checksum is moved into place. A stop at any point leaves either the old pair or
   the new pair; a `.next` left behind is used on the next read if it matches.
4. **The shrink guard.** If the new library has less than half the songs and schedules of today's earlier backup (and
   that had at least 10), the earlier one is kept as `-kept-<time>` instead of being replaced.
5. **Files.** Each picture, video, audio file and Bible not already there (or whose size no longer matches
   `checksums.json`) is written the same verified way. Free space is checked first.
6. **The manifest**, last. It lists the library's hash and every file's hash and size, and any file that could not be
   found to copy. A library without a matching manifest is an interrupted backup.

Automatic backups don't run while the stored library could not be read at start-up (it would be nearly empty); a
manual backup then asks first.

## Restoring

Backups → pick a backup → SanctuaryCue checks before anything changes:

- **With a manifest (1.35.2 and later):** the library and every file are checked against their hashes. A damaged
  library is refused. Missing or damaged files are named, and are not restored (the rest is). An interrupted backup
  is named as such.
- **Older backups:** the library's `.sha256` if there is one (`damaged` is refused, `none` means a backup from before
  1.35), and missing files are named.
- The library is also checked for things that don't add up (duplicate ids, schedule items pointing at missing songs).
- The library as it is now is saved as `before-restore-…` first; if that fails you are asked. Ctrl+Z also undoes a
  restore until SanctuaryCue is closed.

## When things go wrong

| Situation | What you see | What to do |
|---|---|---|
| The stored library can't be read at start-up | A message at start-up, Diagnostics and the Sunday check; the damaged copy is kept as `sanctuary-db-damaged-<time>` | Restore the latest backup |
| The library can't be saved (storage full) | A "Changes are not being saved" message; Diagnostics and the Sunday check say so | Back up now, then remove old schedules or unused songs: it saves again by itself (tried every 30 s and on every change) |
| The library is getting big (over 7 MB) | Diagnostics → Library → Stored size; the Sunday check | Remove what isn't needed; the storage holds about 10 MB |
| Media storage error (disk full) | The import says which file failed; Diagnostics → Library → Media storage | Free disk space and import it again |
| Backup drive full, read-only, unplugged | "Backup failed: the backup drive is full" (or read-only, no permission, not there) | Free space or plug the drive in; today's earlier backup is untouched |
| A backup file was changed or damaged | "This backup is damaged" when restoring | Pick an earlier backup |
| Some files missing or damaged in a backup | Named before restoring | Restore anyway (those files will be missing) or pick another backup |

## Tests

- Unit: `tests/unit/backup-store.test.mjs`: interrupted writes and checksum updates, missing and wrong checksums,
  concurrent operations, low disk, manifests, partial copies, old formats, generations.
- End to end (`tests/e2e.mjs`): back up and restore; checks and refusals; the shrink guard and missing files; backup
  transactions (manifest, damaged media before restore, three backups at once, an unfinished backup, a full drive);
  library storage (storage full while saving, media storage errors, oversized imports).
- Not automated: a real USB stick pulled out during a backup, a real full drive, OneDrive's own syncing. See the
  hardware checklist in RELEASE_CHECKLIST.md.
