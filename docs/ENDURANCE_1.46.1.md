# SanctuaryCue 1.46.1: the 8-hour endurance run

**Passed.** 480 of 480 minutes on 24 December 2026, 9:38 to 17:39, on commit `991af0d`. One thing in the
program changed afterwards: the count “(2×)” in the Songs list is no longer dimmed (A4, a style on one line of `songs.js`).
Of 45 lines in the report, 43 are judged and all 43 passed; two are only measured (the livestream camera's gaps, the graphics
chip). No limit was raised. It was the second full run: the first [did not pass](STABILITY_1.46.1_IMPLEMENTATION.md#first-8-hour-run-did-not-pass),
and the fault it found was corrected before this one.

> **Simulated, not physical:** three network cameras and one local, microphones, OBS pages, phone remotes, a full disk, network
> loss, and six outputs as windows on one monitor. No real camera, sound desk, projector, OBS or network was tested.
> Computer: Dell OptiPlex Micro Plus 7010, i7-13700T (24 threads), 32 GB, Intel UHD 770, Windows 11 Pro. Other programs were open.

Command: `npm run test:endurance` (`tests/stress.mjs --minutes 480 --outputs 6 --full`). 5,002 songs, 318 media, 4,277 cycles, 408 samples.

![Graphs of the whole run](stress-1.46.1-480min.svg)

## Over time

| Measure (average) | First hour | Last hour | First four hours | Last four hours |
|---|---|---|---|---|
| Memory, all processes | 4,608 MB | 5,050 MB | 4,743 MB | 4,989 MB |
| Processor, whole computer | 30.0 % | 37.3 % | 31.9 % | 36.2 % |
| Graphics chip, busiest engine | 46 % | 46 % | 45 % | 46 % |
| Console: JavaScript memory | 28.5 MB | 30.7 MB | 29.2 MB | 30.3 MB |
| Main process: JavaScript memory | 8.7 MB | 11.9 MB | 9.4 MB | 9.8 MB |
| Console: elements | 9,892 | 9,599 | 10,231 | 10,075 |
| Console: event listeners | 640 | 621 | 670 | 646 |
| Main process: timers | 0.1 | 0.1 | 0.1 | 0.1 |
| Main process: delay, p99 | 1.8 ms | 1.7 ms | 1.8 ms | 1.8 ms |
| Console's slowest answer in a sample | 77 ms | 113 ms | 87 ms | 108 ms |
| Longest gap in the sound | 2.9 ms | 4.4 ms | 5.5 ms | 6.3 ms |
| OBS media on disk | 8 MB | 8 MB | 8 MB | 8 MB |
| Library, pictures and logs on disk | 142 MB | 145 MB | 143 MB | 144 MB |

| Hour | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Memory (MB) | 4,591 | 4,703 | 4,791 | 4,864 | 4,923 | 5,001 | 4,982 | 5,051 |
| Processor (%) | 29.5 | 29.7 | 32.7 | 35.0 | 35.3 | 35.8 | 36.3 | 37.3 |

(The hourly table is by the clock; the report's own first and last hour are cut slightly differently.)

## Memory by process

| Process | After warm-up | End | MB an hour | First half | Second half |
|---|---|---|---|---|---|
| Console, with the screens it opens | 955 MB | 1,545 MB | 34 | 44 | 23 |
| Graphics process | 1,769 MB | 1,897 MB | 19 | 37 | 3 |
| Main process | 180 MB | 227 MB | 5 | 6 | 5 |
| Six outputs, each | 141–335 MB | 157–256 MB | −1 to 1 | −8 to 2 | 0 to 1 |
| Sound, video capture, network | 183 MB | 184 MB | 0 | 0 | 0 |
| **All** | | 5,016 MB, at most 5,322 | **62** | 88 | 35 |

## What was done to it, and what came of it

| Work | Result |
|---|---|
| An output blocked for 2 s, 475 times | the console answered within **168 ms** (limit 500); median 2 to 3 ms in every eighth of the run. The first run: 751 ms once |
| Outputs crashed on purpose, 107 times | 107 came back |
| Privacy Lock or livestream black, 611 times | nothing hidden went out to OBS, and no file |
| OBS pages: two that keep up, one slow, one that freezes, one that comes and goes | 238 let go of, 0 KB waiting, at most 5 connected; the ones that keep up never without a sign of life (longest 5.3 s) |
| Songs, schedules, layouts and presentations changed, 1,426 times | all stored, and stored whole at the end; at most 2.3 M characters beside the library |
| Sound mix | in all 408 samples; longest stop **37 ms** |
| Camera unplugged for 8 s, 285 times | came back each time; no FFmpeg left over |
| Recording for almost eight hours | 3,021 MB; stopped cleanly when the drive was “full”, and started again |
| Remote commands | 95 % within 17 ms in the worst sample; slowest 577 ms; 0 errors |
| Malformed requests, 8,556 | all refused |
| Backups | 48, all good |
| Error log, console errors | none |
| After closing | cameras released, one window left, timers and connections back down |

## What to know about these numbers

- **Memory still rises**, within the limit: 88 MB an hour in the first half, 35 in the second. Most is in the console's process,
  outside JavaScript; its JavaScript, elements and listeners are level. What holds it was not found. 1.46.0 has it too (63 MB an hour over
  240 minutes, with less work). At this rate a four-hour service adds about 250 MB.
- **The processor** rose from 30 to 37 %: a step of about 5 points after two and a half hours, then about half a point an hour. The first
  8-hour run rose too, and a fresh start right after it cost as much as its end. So most of the rise was the computer, not something that builds
  up in SanctuaryCue. That check was not repeated after this run, and the cause was not found.
- **The livestream's camera picture** stood still for over half a second 544 times, at most 9.3 s. In that time the test unplugged a
  camera 285 times and blocked the Output or Production window, which share a process with the Stream window, 383 times. All but 5 of
  the gaps are in samples with such an event. The test reports this without judging it.
- **The longest single wait of the main process** was 606 ms, in the minutes after the simulated full drive ended the recording; before that at most
  374 ms. The cause was not traced. Its p99 was at most 16 ms.
- **The slowest remote answer** (577 ms) was not traced either. Such single slow answers came in every hour, 350 to 580 ms.
- This was one computer, and one run that passed.

## The first run and this one

| | First (`f8027a9`) | This one (`991af0d`) |
|---|---|---|
| Judged lines that passed | 42 of 43 | 43 of 43 |
| Console answers while an output is busy | up to 751 ms; median 125 ms in hour 6 | up to 168 ms; median 2 to 3 ms throughout |
| Memory | 3,871 → 4,252 MB, at most 5,615; 49 MB/h | 3,844 → 5,016 MB, at most 5,322; 62 MB/h |
| Processor, average | 33.1 % | 33.9 % |
| Longest stop in the sound | 48 ms | 37 ms |

The first run ended lower because the whole library was stored after seven hours, which also gave memory back. That was the fault that
held the console up, so it now waits until no screen is open and nothing is recorded.
