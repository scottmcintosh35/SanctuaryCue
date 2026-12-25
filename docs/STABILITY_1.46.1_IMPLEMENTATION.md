# SanctuaryCue 1.46.1: reliability, performance and endurance

A release that adds no features. It corrects defects found by measuring 1.46.0 and reading its code, puts limits on what
had none, and tests the result for longer than before. This document is the plan, the record of what was found and done,
and the results. Measurements are from one computer unless it says otherwise:

> Dell OptiPlex Micro Plus 7010 · Intel Core i7-13700T · 32 GB · Intel UHD Graphics 770 (integrated) · Windows 11 Pro ·
> one 1920×1080 monitor. Cameras, OBS and sound sources are **simulated** in every automated test.

## 1. Architecture, as it bears on this release

| Part | Where | What matters here |
|---|---|---|
| Library | `app/js/core/data.js`, `localStorage['sanctuary-db']` | One JSON text. Chromium copies a stored value to the browser process, and the **old and the new value** to every other window of the app that has touched localStorage |
| Decks, media | IndexedDB `sanctuary-decks`, `sanctuary` | Own transactions; a deck is published atomically |
| Live state | BroadcastChannel (screens), IPC (private notes; the OBS state) | Sent on every change, small |
| OBS page | `desktop/remote-server.js`, `obs-server.js`, `obs-media.js`; `app/js/output/receivers.js` | Server-sent events and media over local HTTP, with the OBS key |
| Sound | `app/js/video/sound.js`, `app/js/audio/` | Web Audio in the Stream window; meters to the console |
| Recording, network cameras | `desktop/recording.js`, `desktop/netcam*.js` | FFmpeg processes |

## 2. Baseline: 1.46.0

### Large libraries
`npm run test:library -- --root <1.46.0>`: 1,500 pictures, a deck of 500 slides, a simulated network camera at 30 pictures
a second in the Stream window, two windows open. Milliseconds, median of three. *Console* is the longest time its page
stood still, *messages* the slowest answer from the main process, *camera* the longest gap between two pictures (33 ms is
one picture).

| Songs | Library | Publish a deck: console / messages / camera | Apply a layout | Change one song | Change the schedule | Memory, all processes |
|---|---|---|---|---|---|---|
| 1,000 | 1.2 M characters | 7 / 15 / 37 | 7 / 14 / 42 | 7 / 12 / 38 | 6 / 10 / 40 | 1,003 MB |
| 5,000 | 5.9 M characters | 31 / 91 / 100 | 28 / 72 / 76 | 29 / 79 / 84 | 31 / 67 / 73 | 1,466 MB |
| 10,000 | 11.6 M characters | 61 / 176 / 180 | 54 / 148 / 156 | 53 / 156 / 158 | 58 / 154 / 160 | 1,638 MB |
| 20,000 | 23.2 M characters | 114 / 342 / 350 | 121 / 330 / 335 | 108 / 321 / 326 | 110 / 307 / 312 | 2,474 MB |

The pause grows with the library and with every window that is open: at 5,000 songs and six outputs the stress test
measured about 500 ms.

### Memory and time (from `PROFESSIONAL_EXPANSION_IMPLEMENTATION.md` §8, six outputs)

| Run of 1.46.0 | Start → end | Growth after warm-up | Processor |
|---|---|---|---|
| 60 min | 3,626 → 3,925 MB | 9 MB/h | 17.5 % |
| 60 min, without layouts and designed presentations | 3,446 → 3,836 MB | 49 MB/h | – |
| 240 min, with the livestream | 4,061 → 4,427 MB | 63 MB/h | – |

Open question from then (issue #13): the main process's native memory grew 20–40 MB an hour in some runs.

## 3. Defects found, and the plan

| # | Found in 1.46.0 | Correction | Test |
|---|---|---|---|
| L1 | Every change in a big library stores all of it again; the browser copies it several times and sends it to every window | Only changed records are stored, beside the library, in one atomic value; whole again when large, idle, or closing | `library-parts.test.mjs`, e2e “big library 1.46.1”, `test:library` |
| L2 | Every screen, the Stream window and the Production window read the whole library at their start (private notes too), made a second copy for undo, and never used either | They don't read it | `library-parts.test.mjs`, e2e |
| L3 | Each undo step is a full copy of the library | Steps share what didn't change | `library-parts.test.mjs` |
| L4 | The mark that ties the changes to their library looked at 65,536 characters of it only: an edit elsewhere of the same length gave the same mark | All of it is looked at | `library-parts.test.mjs` |
| L5 | *In 1.46.1 itself, found by the first 8-hour run:* the changes beside the library (L1) were one value, written again at every save. With hundreds of songs changed the console answered in 125 ms instead of 2, and storing the library whole during the service, to clear them, took 751 ms | The changes are a chain of pieces of about 48,000 characters; a save writes only the last. While a screen is open or something is recorded, the library is not stored whole (up to 6 M characters of changes) | `library-parts.test.mjs`: “a save late in a long day”, “during a service”, “one thing changed again and again”, “stopped at any moment”, “a missing piece” |
| O1 | A connected OBS that stops reading: every state is queued for it in memory, without limit | At most one connection buffer; only the newest state waits; cut after 15 s | `obs-clients.test.mjs`, e2e |
| O2 | Privacy Lock or black waits behind older content for a slow OBS | The slow connection is cut at once; the next begins with the hidden picture | `obs-clients.test.mjs` |
| O3 | A frozen or vanished OBS keeps its place (of 10) and counts as connected | Pages answer a sign of life; silent ones are let go, and make room | `obs-clients.test.mjs` |
| O4 | The OBS page gives up for good after one error answer (SanctuaryCue restarting, overlay off for a moment) | It connects again, after 1 to 10 s | e2e |
| M1 | The media cache's 2 GB limit could be passed: files on the livestream were never counted out, one file could be 4 GB, and several could come at once | One limit for everything, also what is on its way; a file that doesn't fit is refused with the reason | `obs-media.test.mjs` |
| M2 | No limit on requests waiting, downloads open, or their time; a stalled download kept its file open for ever | Limits on each | `obs-media.test.mjs` |
| M3 | The disk could be filled | 1 GB stays free | `obs-media.test.mjs` |
| M4 | Files were written while everything else in the main process waited | Written in the background, in order | `obs-media.test.mjs` |
| M5 | A file no longer wanted was still fetched to the end; one asked for again could mix with the earlier answer | Cancelled; answers carry the number of their request | `obs-media.test.mjs` |
| M6 | Temporary folders stay after a crash | Removed at the next start | `obs-media.test.mjs` |
| S1 | A sound device whose driver never answers held its source “opening” for ever | Given up after 15 s and tried again; a late answer is let go of | e2e “sound mixer 1.46.1” |
| S2 | Sound processing (gate, compressor, limiter) that failed to load once stayed off until the window was opened again | Tried again after 30 s | e2e “recording 1.46.1” |
| S3 | When Windows' sound was away for longer than one try, the mix stayed stopped | Asked again every 3 s | e2e “sound mixer 1.46.1” |
| R1 | A recording to a drive that is too slow kept what waits in memory, without limit | Ends with everything up to then saved once 192 MB wait | e2e “recording 1.46.1” |
| R2 | One lost piece of a recording stopped all later pieces | The chain goes on | e2e “recording 1.46.1” |
| B1 | A file restored or used again while the recycle bin was being emptied could lose its contents | Checked again just before each deletion | e2e “media 1.46.1” |
| A1 | On small screens, and with Windows' scaling at 125–200 %, the console's smallest size (1100 × 650) was larger than the screen: what is at the right and the bottom was out of reach | The windows' smallest size is never more than their display has; below about 1000 × 560 the controls get smaller | e2e “accessibility 1.46.1”: 5 resolutions × 5 scalings, every window |
| A2 | The Production window was 3 to 80 pixels too tall at many sizes | It takes the height it needs into account | the same test |
| A3 | In the layout designer, the picture of a saved layout without words had no name for screen readers | It is named “Open …” | e2e “accessibility 1.45: everything has a name” (saved layouts) |
| A4 | In the Songs list, the count of a song used on several days, “(2×)”, was too faint: contrast 3.3 to 3.9, where 4.5 is needed | Shown like the words beside it | e2e “accessibility 1.45: everything has a name” (songs used twice) |
| D1 | The health of OBS connections was not shown anywhere | Diagnostics → Remote and security → OBS Browser Source | e2e “OBS Browser Source 1.46.1” |

### Memory of the main process (issue #13)

`tests/memory-probe.cjs` repeats one activity at a time in an empty app. Nothing kept growing when it was repeated: windows,
messages, 5.8 MB library writes, blob files, IndexedDB, the live state to eight windows, child processes, HTTP. Two
activities hold memory that JavaScript has finished with but not collected yet:

| Repeated | Memory of the process, after each round | Then idle for 30 s |
|---|---|---|
| Writing a recording (750 MB each time) | 27 → 192 → 112 → 244 MB | **59 MB** |
| Reading a camera's pictures (780 MB each time) | 28 → 37 → 36 → 53 MB | **28 MB** |

The main process has a small JavaScript heap (about 7 MB), so a full collection is rare, and the buffers of recordings and
cameras wait for it. It goes up and down by up to 200 MB and comes back: not a leak. Slopes measured over an hour catch
part of such a wave, which is why different runs showed −1 to +40 MB an hour.

## 4. Order of work

1. Large libraries (L1–L4). 2. OBS connections and media (O, M). 3. Sound. 4. Memory, issue #13. 5. Data recovery,
accessibility, privacy. 6. The stress and endurance harness covers 1.41–1.46. 7. All suites. 8. 60, 60 and 240 minutes
compared with 1.46.0. 9. 480 minutes on the final code. 10. Windows builds.

Rules kept throughout: no performance limit is raised and no assertion weakened to make a test pass; where an assertion
described the old way of storing, it is replaced by one at least as strict and named here (section 6).

## 5. Results

### Large libraries (the same benchmark, the same computer)

| Songs | Library | Publish a deck: console / messages / camera | Apply a layout | Change one song | Change the schedule | Memory, all processes |
|---|---|---|---|---|---|---|
| 1,000 | 1.2 M characters | 7 / 6 / 37 | 6 / 6 / 36 | 6 / 6 / 40 | 6 / 6 / 36 | 878 MB |
| 5,000 | 5.9 M characters | 7 / 6 / 38 | 6 / 6 / 40 | 7 / 8 / 40 | 8 / 8 / 40 | 1,070 MB |
| 10,000 | 11.6 M characters | 6 / 6 / 41 | 6 / 6 / 39 | 14 / 14 / 43 | 15 / 15 / 40 | 1,106 MB |
| 20,000 | 23.2 M characters | 6 / 6 / 40 | 6 / 6 / 40 | 30 / 30 / 60 | 29 / 29 / 52 | 1,361 MB |

Publishing and applying a layout no longer depend on the size of the library. Changing a song or a schedule looks at all
of it (30 ms at 20,000 songs) and stores only that record.

### Stress runs, six outputs, compared with 1.46.0

Everything is simulated: cameras, microphone, remote clients, outputs as windows.

| Run | | Memory, all processes | Growth after warm-up | Processor | Checks |
|---|---|---|---|---|---|
| 60 min | 1.46.0 | 3,626 → 3,925 MB | 9 MB/h | 17.5 % | 29 of 29 |
| | 1.46.1 | 3,471 → 3,396 MB, at most 3,771 | −488 MB/h (by half: +146, −262) | 20.0 % | all |
| 60 min, no layouts or presentations | 1.46.0 | 3,446 → 3,836 MB | 49 MB/h | 18.3 % | 27 of 27 |
| | 1.46.1 | 3,182 → 3,506 MB, at most 3,614 | 89 MB/h (by half: +157, −20) | 17.2 % | all |
| 240 min, with the livestream | 1.46.0 | 4,061 → 4,427 MB | 63 MB/h | 18.5 %, at most 21.2 % | 32 of 32 |
| | 1.46.1 | 3,602 → 4,047 MB, at most 4,142 | 54 MB/h (by half: +69, +57) | 18.6 %, at most 22.3 % | 32 of 32 |

**The processor.** 20.0 % against 17.5 % was looked into with short runs (7 or 8 minutes, everything on), one after another:

| Order | 1.46.0 | 1.46.1 |
|---|---|---|
| old, new, old, new | 16.6, 16.6 % | 18.1, 18.0 % |
| new, old | flat, about 17 % | 17, then about 20 % |
| new, old (with one timed piece of work beside it) | flat, about 17 % | flat, about 17 % |
| new, new, old, old | 17.0, 16.9 % | 16.5, 16.6 % |

In three of six runs, 1.46.1 went from 17 to 20 % after three to four minutes; 1.46.0 never did, in six. All busy processes rose
by about the same share, FFmpeg too, whose work is always the same; the work done (pictures, slide changes) and the clock speed were
alike. That fits a computer that was slower for a time better than a program that does more, but the cause was **not found**.
No code was changed for it. Over 240 minutes the two versions use the same: 18.6 % against 18.5 %. By hour, 1.46.1 took 17.9, 18.7,
18.9 and 19.0 %.

**240 minutes.** Growth is a little lower than in 1.46.0 and still there: 54 MB an hour in all processes, of which about 30 in the
console window, 15 in the graphics process and 5 in the main process. JavaScript memory, listeners, DOM nodes and timers stay
level. The console answered within 159 ms while an output was blocked for 2 seconds (277 times). Nothing was in the error log.
[Graphs](stress-1.46.1-240min.svg).

### First 8-hour run: did not pass

480 of 480 minutes, six outputs, everything of `stress-full.mjs`: **42 of 43 judged checks** (two more
lines are only measured). “The console answers while an output is
busy” (limit 500 ms) had 751 ms once. The answers, in the order of the run, show why:

| Part of the run | Typical answer (median) | Slowest |
|---|---|---|
| first 2 hours | 2 ms | 121 ms |
| hour 4 | 48 ms | 85 ms |
| hour 6 | 125 ms | 326 ms |
| 7 h 16 min: the library stored whole, the changes cleared | – | 751 ms |
| after that | 2 ms | 160 ms |

That is defect L5. It was corrected, and the 8 hours were run again on the corrected program. Short runs of the same work that begin
with 1,100 songs changed already (`--changed 1100`), in this order:

| Run | Console answers while an output is busy | Processor | Main process (100 % = one core) |
|---|---|---|---|
| before, 6 min | 95, 91, 200, 2 ms | about 30 % | – |
| corrected, 6 min | 2, 2, 5, 1 ms | about 36 % | – |
| corrected, 4 min | 3, 2, 12 ms | 31.0 % | 21 % |
| before, 4 min | 93, 79 ms | 29.4 % | 26 % |
| corrected, 4 min | 2, 2, 52 ms | 30.5 % | 21 % |
| before, 4 min | 113, 77 ms | 32.1 % | 26 % |

**The processor in that run** rose from 30 to 39 %, and clearing the changes did not lower it. A fresh start straight afterwards,
with the same work, was at 35 to 41 % after four minutes. So it did not build up in SanctuaryCue: the same work cost more on this
computer that morning than in the night. What made the difference (the monitor on, someone at the computer) was not measured.
This is also the likeliest explanation of the steps in the short runs above.

### Second 8-hour run: passed

480 of 480 minutes on the corrected program: **43 of 43 judged checks**. The console answered within 168 ms while an output was busy,
with a median of 2 to 3 ms from the beginning to the end. Memory 3,844 → 5,016 MB (at most 5,322), 62 MB an hour: 88 in the first half, 35 in the
second. Processor 33.9 %, at most 41.9 %. Everything measured, by hour and by process, and what remains unexplained:
[ENDURANCE_1.46.1.md](ENDURANCE_1.46.1.md).

The comparisons of 60 and 240 minutes above were made before L5 was corrected; the 8 hours cover the corrected program.
Only A4, a style on one line, came after them.

### Windows builds

Built from the final program files (with A4) on the test computer; not published. The Release workflow makes its own when a version is tagged, so
the published files will have other checksums.

| Check | Result |
|---|---|
| Installer (187 MB) and portable program (170 MB) | built; both archives whole; version 1.46.1 |
| Program files inside | the same as in the repository |
| `latest.yml`, `SHA256SUMS.txt`, SBOM | `verify-release.mjs`: passed |
| Unpacked program and portable program started, with a profile of their own | console complete, no errors, closed by itself |
| Installer run | **not done:** it would replace the SanctuaryCue installed on that computer |

## 6. Tests that were changed

- **e2e “big library 1.46”** said that after a song is changed the whole library is stored. That is no longer so, on purpose
  (L1). It now says that the change is stored beside the library, and that `saveWhole()` puts it together. The tests that
  nothing is lost and that an old copy is never used are unchanged, and `library-parts.test.mjs` adds more.
- **e2e “recording recovery”** slept 2.5 s after a crash and then used the console. On a busy computer the console was not
  back yet, and the tests after it failed too. It now waits until the console is there. What it checks is the same.
- **e2e “big library 1.46.1”** allows the numbered pieces (`sanctuary-db-aside-1` …) beside `sanctuary-db-aside` (L5); that
  the library itself is not stored, the size of each write, and that everything comes back are checked as before.
- No limit was raised, here or in the stress test.

### Failures on the way, and their causes

| Failure | Cause | Resolution |
|---|---|---|
| “recording recovery” and the tests after it, once | the fixed wait above, while other tests ran at the same time | waits for the console |
| “Scripture themes” and “live cameras”: page not found | the suite was run in three parts; these tests use the Output opened by an earlier part | each part opens it first (`E2E_SHARD`) |
| “media 1.46: 1500 pictures”, only when run alone (also on 1.46.0) | the bundled backgrounds are in sight as well then: 135 small pictures, the limit is 130 | none needed: each of the 135 was on the screen; passes in the full suite |
| CI: “accessibility 1.45: everything has a name”: `layout designer: noName` | a real defect (A3): a layout saved by an earlier test had no words. Run in three parts, that test and this one were in different parts, so it did not show here | corrected; the test makes such a layout itself now |
| The same test, once: contrast 3.4 on a message | run right after a recording test, it met that test’s message during its 0.2 s fade; at rest the message is readable | none needed; passes alone and in the suite’s order |
| CI, twice, on commits that changed only documents: the same test, `lowContrast … “(2×)”` | a real defect (A4), in 1.46.0 too. Both runs went past midnight (UTC), so songs had been used on two days for the first time | corrected; the test gives songs two days itself now, and fails without the correction |
| Stress trial: “backups were made”, “the sound went on”, “a frozen page is let go of” | faults in the new test code: folder not allowed; a page held up on purpose was counted as silence; the simulated OBS never answered at all | corrected |

## 7. Hardware

**Tested on real hardware:** the computer named at the top (an OptiPlex Micro with integrated graphics), with one monitor.
Everything else in this document is simulated. These checks are **outstanding**; each needs the equipment. Write down the date,
the model, the driver or firmware, and what was seen.

- [ ] **Behringer X32 by USB:** both channels heard; 48 kHz; 30 minutes without crackling; unplugged and plugged into another socket during a recording
- [ ] **SSL 2:** line inputs, gain at −18 to −6 dB; the same unplugging test
- [ ] **OBS Studio:** Browser Source with words and with the whole service; OBS closed and opened during a service; its network cable out for a minute; Privacy while OBS is recording
- [ ] **Projector as Output**, and a second screen as Alternate: switched off and on, unplugged, the computer asleep and awake
- [ ] **Confidence monitors** (Foldback, Foldback 2): never shown on the projector when their own screen is unplugged
- [ ] **USB cameras** and **network cameras**: an hour; unplugged and back; the Wi-Fi off for a minute
- [ ] **Sound and picture in step:** a clap in front of the camera; the delay in the mixer
- [ ] **A recording of a whole livestream:** 90 minutes, plays to the end, in step at the end too
- [ ] **A full service** with volunteers: every screen, camera, the mixer, OBS and a phone remote, from the check to the last song

