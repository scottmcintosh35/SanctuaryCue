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

(continued in section 4 as the work goes on)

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
