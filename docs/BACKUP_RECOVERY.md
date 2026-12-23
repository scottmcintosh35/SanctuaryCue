# Backups and recovery

How SanctuaryCue keeps the library safe, what is in a backup folder, and what to do when something goes wrong.
(Operator-facing steps are also in Help → Backups.)

## Where things live

| What | Where | Notes |
|---|---|---|
| Songs, schedules, presentations, themes, settings | the app's page storage (`localStorage`, key `sanctuary-db`) | written whole on every change, so a stop half way leaves the previous library |
| The slides of designed presentations: published, draft, last 10 versions | their own storage (IndexedDB `sanctuary-decks`) | the library has only their names; a backup's library file has the published slides, the draft and, since 1.46, the earlier versions (newest first, up to 48 MB in all) |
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
  library-2026-12-14-kept-101500.json     an earlier backup of that day, kept because the library shrank a lot, or
                                          (1.39.2) because it has a designed presentation the next one couldn't read
  before-restore-2026-12-14-1015.json     the library as it was just before a restore
  checksums.json                          since 1.35.2: hash and size of each file in media/ and bibles/;
                                          since 1.35.3 also its time, when it was last hashed, and files found damaged
  library-2026-12-14.json.txn-<id>        since 1.35.3: a backup in progress (removed if it never finishes)
  media/<id>                              pictures, videos and audio, copied once each
  bibles/<id>.json                        imported Bibles
```

The last 14 days are kept (Backups → Keep); kept-, before-restore- files are not removed automatically.

## How a backup is made (1.35.2, transactions and media checks since 1.35.3)

1. **One at a time.** The main process runs backup operations one after another; a backup asked for while one runs
   (closing the app during the daily backup, say) waits for it.
2. **Leftovers cleaned.** `.part` files older than 10 minutes, left by an interrupted backup, are removed.
3. **The library, staged (1.35.3).** Each backup is a transaction with its own id. The library is written beside the
   finished one as `library-<day>.json.txn-<id>`, with its checksum (each file to a unique `.part`, read back and
   compared, then renamed). Today's finished backup is not touched yet. Staged files of a backup that never finished
   (from an earlier run of SanctuaryCue, or more than 30 minutes old) are removed.
4. **The rolling check (1.35.3).** Up to 256 MB of the files already in the folder are hashed and compared with
   `checksums.json`: those never checked first, then those checked longest ago, so over several backups every file is
   checked. A file that no longer matches is marked damaged and copied again in step 5.
5. **Files.** A picture, video, audio file or Bible is copied again unless it is recorded in `checksums.json`,
   unchanged since in size *and* time, and not marked damaged. A copy that turns out to have the same contents is not
   rewritten (it is hashed and compared, not just measured); one with different contents is rewritten and counted as
   **repaired** if the copy in the folder no longer matched its record (damage), or **replaced** if it still matched
   (1.36: the library has a newer version). Files without a record (folders from before 1.35.2) are compared this way
   once. Free space is checked first.

   **Changed in the library (1.36).** A picture, drawing, audio file or Bible stored again under the same id (edited in
   Studio, replaced from Media, an audio file replaced) is remembered by the console and sent again at the next
   backup, even though the folder already has a sound file of that name; so is a file whose size in the library differs
   from its record. Before 1.36 such a change was never backed up: the folder kept the first version.

   **Only into a running backup (1.36).** Each file is sent for its backup's transaction; a file for a transaction
   that isn't running (finished, replaced, abandoned or made up) is refused and nothing is written.
6. **The commit**, last, and only for the newest transaction of that library. The staged library is checked again;
   the manifest is built, listing the library's hash and every file with the hash it was *written* with (never a fresh
   hash of a file that no longer matches: that one is listed as damaged), plus any file that could not be found to
   copy. Then, in order: the manifest as `.manifest.json.next`, the staged checksum as `.sha256.next`, the staged
   library over today's, the checksum and manifest into place. A stop at any step leaves a finished backup: the old
   one, or the new one whose `.next` files match it and are put in place on the next read. The **shrink guard** (if
   the new library has less than half the songs and schedules of today's earlier backup, and that had at least 10,
   the earlier one is kept as `-kept-<time>`) and the daily rotation run here.

   A commit for an older transaction (a newer backup of the same library started since), an unknown one, or one
   already committed is refused, and an older one's staged files are removed. The before-restore copy is a
   transaction too.

Automatic backups don't run while the stored library could not be read at start-up (it would be nearly empty); a
manual backup then asks first.

## Designed presentations in a backup (1.39.2)

Every designed presentation in the library must be in the backup with its published slides, whole. If its record can't
be read, or is missing or damaged, SanctuaryCue uses the copy in memory (what the screens show), then the copy kept
with its versions, and writes the record again. If there is none, or if it can't be known whether there is a draft:

- everything else is still backed up, but the backup is **not complete**: the message, the status line, the Sunday
  check and Diagnostics say so and name the presentation, the restore list says "N presentations not complete", and
  it is tried again (every hour, and when closing);
- the manifest lists them in `problems`, so the health is *incomplete*;
- if today's earlier backup has the presentation, that one is kept as `-kept-<time>`.

Backups made with 1.39.0 and 1.39.1 left such a presentation out **without saying so**. Restoring one names what isn't in it.

Since 1.39.2 a backup also has PowerPoint slides' pictures, and pictures used only by a designed presentation or its
draft. **Earlier versions never backed up PowerPoint slide pictures**: the first backup with 1.39.2 is larger, and
restoring an older backup on another computer leaves PowerPoint slides without their pictures.

Since 1.46 the earlier versions are in it as well (`vers` beside `pub` and `draft`). A version that can't be read is left
out and noted in the log: the presentation itself is whole, so the backup is still complete. Restoring adds the versions
this computer doesn't have. Older SanctuaryCue versions ignore them. Media in the recycle bin is in backups too.

## How healthy is a backup? (1.35.3)

A committed manifest (one that matches its library) means the backup *finished*; it doesn't mean every file is still
there and sound. Each backup is described separately for its library and its files:

| Health | Meaning |
|---|---|
| healthy | finished; the library and every picture, video, audio file and Bible it needs are there and match their hashes (checked before a restore) |
| complete | in the restore list: finished, with nothing known to be missing or damaged (the list doesn't hash every file; a restore and the full check do) |
| incomplete | finished, but files are missing (they couldn't be found to back up, or have gone since): ⚠ N files missing; or designed presentations could not be read (1.39.2): ⚠ N presentations not complete |
| damaged | the library, or files it needs, don't match their hashes: ⚠ N damaged files (or ⚠ damaged for the library) |
| interrupted | the library is newer than its manifest: the backup stopped before finishing (only possible with backups from 1.35.2) |
| unverified | no manifest (a backup from before 1.35.2), or one that can't be used: only the library's checksum is known |

**Updated since (1.36).** An older backup's manifest lists each file with the hash it had then. When a picture was
changed in the library later, the folder has the newer version (the folder keeps one copy of each file, not one per
day). Such a file matches the folder's current record but not the old manifest: it is reported as **updated since**
(in the restore list, "· N files updated since"), not as damaged, and a restore of that older backup brings back the
newer version. Real damage (matching neither) is still damaged.

**Quick and full checks.** The restore list is quick: it reads each manifest and the folder's records, and hashes
nothing, so its "complete" means *nothing known to be wrong*. Before a restore, every file that backup needs is
hashed. **Check the whole backup…** hashes every file in the folder and every library, and is the only check that
covers files no backup needs any more; its last result ("last fully checked …") is shown in the Backups window and in
Diagnostics, and kept in `checksums.json`. A backup's own rolling check (step 4) hashes up to 256 MB each time.

**Links (1.36).** A symbolic link, or a Windows junction, inside the backup folder is never followed, written through,
read or deleted: `media/` and `bibles/` must be real folders, and their files real files. A backup into a folder whose
`media/` is a link to somewhere else fails with a message saying so; a link where a file should be is reported by the
full check and treated as missing before a restore. The backup folder itself can be anywhere (it is the folder you
chose). OneDrive files kept online only, and other Windows placeholders, are ordinary files and work as before.

**Manifests and `checksums.json` are checked** before they are used: their format and version, every hash and size,
and every path. Only `media/<name>` and `bibles/<name>` are allowed: no `..`, no separators or absolute paths, no
other folders, no Windows device names (`CON`, `NUL`…), no names ending in a dot or space, no `.part`. A manifest that
fails is reported ("its list of files can't be used") and not followed; the files are then only checked for being
there, as for older backups. Bad entries in `checksums.json` are dropped (the files are then compared again).

**Check the whole backup…** (🛟 Backups) hashes every file in the folder and checks every library, then runs a backup
straight away, which copies damaged and missing files again from the library. It reports how many were checked,
damaged, missing and repaired, and any that couldn't be repaired because the library no longer has them (restoring
an older backup that needs those leaves them out). It can take a few minutes on a large folder.

## Restoring

Backups → pick a backup → SanctuaryCue checks before anything changes:

- **With a manifest (1.35.2 and later):** the library and every file are checked against their hashes. A damaged
  library is refused. Missing or damaged files are named, and are not restored (the rest is). An interrupted backup
  is named as such, and so is a manifest that can't be used.
- **Older backups:** the library's `.sha256` if there is one (`damaged` is refused, `none` means a backup from before
  1.35), and missing files are named.
- The library is also checked for things that don't add up (duplicate ids, schedule items pointing at missing songs).
- Every designed presentation's slides are checked (1.39.2): those missing or damaged in the backup are named, with what
  will happen (left out, or kept as they are on this computer).
- The library as it is now is saved as `before-restore-…` first; if that fails, or isn't all of it, you are asked.

**All or nothing (1.39.2).** Files are added first (nothing here is overwritten), then all the slides are written in one
step, then the library. If any of it fails, the added files are removed, the library and slides are as they were, and
the message says *The backup was not restored*. "Backup restored" is only said when every designed presentation is
back; otherwise *Not everything was restored* names each one. If SanctuaryCue or the computer stops half way, the next
start puts the slides from before back, to go with the library.

**Undoing a restore.** Until SanctuaryCue is closed, Ctrl+Z brings back the library *and* the designed presentations
(published and draft) from before the restore, and Ctrl+Y goes forward again. If the slides can't be put back, the undo
doesn't happen and says so. After closing, or if undo has too many changes to go back through (10 to 40 steps, fewer
with a big library), restore **Before a restore** from the list of backups: it has the same library, published slides and drafts.

The same goes for **Import** of a library file that replaces everything. **Export** files have the designed
presentations' slides since 1.39.2 (before, only their names); pictures and other media are not in them.

## When things go wrong

| Situation | What you see | What to do |
|---|---|---|
| The stored library can't be read at start-up | A message at start-up, Diagnostics and the Sunday check; the damaged copy is kept as `sanctuary-db-damaged-<time>` | Restore the latest backup |
| The library can't be saved (storage full) | A "Changes are not being saved" message; Diagnostics and the Sunday check say so | Back up now, then remove old schedules or unused songs: it saves again by itself (tried every 30 s and on every change) |
| The library is getting big (over 7 MB) | Diagnostics → Library → Stored size; the Sunday check | Remove what isn't needed; the storage holds about 10 MB |
| Media storage error (disk full) | The import says which file failed; Diagnostics → Library → Media storage | Free disk space and import it again |
| Backup drive full, read-only, unplugged | "Backup failed: the backup drive is full" (or read-only, no permission, not there) | Free space or plug the drive in; today's earlier backup is untouched |
| A designed presentation can't be read | "The backup is not complete", naming it | Open it in the designer (⋯ → Earlier versions), restore a backup that has it, or remove it; then back up |
| A restore failed or was interrupted | "The backup was not restored", or a message at the next start | Nothing is lost: the library is as before. Free disk space and try again |
| A backup file was changed or damaged | "This backup is damaged" when restoring | Pick an earlier backup |
| Some files missing or damaged in a backup | Named before restoring; "⚠ N files missing / damaged" in the restore list | Restore anyway (those files will be missing) or pick another backup |
| A file in the backup folder damaged (USB stick failing) | "N damaged files were repaired" after a backup, or the full check's report | Nothing, if it was repaired; if the stick keeps damaging files, replace it |
| SanctuaryCue closed during a backup | Nothing: the finished backup is as it was | Nothing; the next backup removes the unfinished one |
| A link or junction in the backup folder | "… is a link to somewhere else, which SanctuaryCue doesn't follow" | Remove the link, or choose another backup folder |
| An older backup lists "N files updated since" | The pictures were changed in the library after that backup | Nothing: restoring it brings back the newer versions |

## Tests

- Unit: `tests/unit/backup-store.test.mjs`: interrupted writes and checksum updates, missing and wrong checksums,
  concurrent operations, low disk, manifests, partial copies, old formats, generations; since 1.35.3 same-size
  corruption and repair, the rolling check's budget, manifests never vouching for a damaged file, health, manifest and
  path validation, transaction steps and interruptions, the full check; since 1.36 replaced files (not called damaged
  in older manifests), links and junctions never followed, the last full check kept; since 1.39.2 backups without some
  presentations. `presentations-model.test.mjs`: whole, missing and damaged slides.
- End to end (`tests/e2e.mjs`): back up and restore; checks and refusals; the shrink guard and missing files; backup
  transactions (manifest, damaged media before restore, three backups at once, an unfinished backup, a full drive);
  1.35.3: bit rot repaired by the next backup, overlapping backups (only the newer commits), an abandoned backup, the
  full check from the Backups window, health in the restore list, an invalid manifest;
  library storage (storage full while saving, media storage errors, oversized imports).
  1.39.2: presentations that can't be read, missing and damaged records, PowerPoint pictures, failed, partial and
  interrupted restores, a library that doesn't fit, undo and redo across a restore, Export and Import.
- Not automated: a real USB stick pulled out during a backup, a real full drive, OneDrive's own syncing. See the
  hardware checklist in RELEASE_CHECKLIST.md.
