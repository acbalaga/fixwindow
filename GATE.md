# Release gate: Fix Window v1

> This is the record for v1 (2D plant). The 3D plant and the lessons came later. CI runs the browser and Lighthouse checks again on each pull request, and the sign screenshots in `docs/gate/` show the v1 drawings.

Fred's base gate and Fix Window v1 gate, checked on 11 Dec 2026. Browser checks run in GitHub Actions (`.github/workflows/gate.yml`) on every pull request and on `main`. Their numbers are in the run's annotations (open the run, then the "gate" job summary).

Evidence run: [gate run 48756271331](https://github.com/acbalaga/fixwindow/actions/runs/48756271331), commit bb6228b on branch `gate-fixes`, after the one-thumb layout change.

## Base gate

| Line | Result | Evidence | Date |
|---|---|---|---|
| Lighthouse mobile: Performance ≥ 90 | Pass, median 96 of 3 runs (95, 96, 97) | Gate run, Lighthouse notice | 11 Dec 2026 |
| Lighthouse mobile: Accessibility ≥ 90 | Pass, 100 on all 3 runs | Gate run, Lighthouse notice | 11 Dec 2026 |
| LCP under 2.5 s on simulated slow 4G | Pass, median 0.76 s (all 3 runs 0.76 s) | Gate run, Lighthouse notice (simulated throttling, mobile) | 11 Dec 2026 |
| 0 console errors or warnings through one full loop | Pass, 0 in all 6 browser and size runs | Gate run, Browser notices; loop is menu, tutorial, ready, full shift, result, How it works, Play again (`e2e/gate.spec.ts`) | 11 Dec 2026 |
| Renders at 360×640, 390×844, 430×932 with no horizontal scroll | Pass at all three sizes | Gate run; screenshots in the "gate" artifact | 11 Dec 2026 |
| Playwright WebKit and Chromium | Pass, both engines at all three sizes | `playwright.gate.config.ts` (6 projects) | 11 Dec 2026 |
| Tap targets ≥ 44×44 px | Pass, 0 small targets on every screen | Gate run, Browser notices | 11 Dec 2026 |
| Free-licence fonts, listed with licences | Pass | Fonts table below | 11 Dec 2026 |
| Copy reviewed against "funny, not corny" | Pass | Copy review below | 11 Dec 2026 |
| GATE.md with result, evidence and date per line | Pass | This file | 11 Dec 2026 |

Notes on the Lighthouse runs:

- The first run is sometimes a cold start, with total blocking time up to 1.2 s and performance in the 70s (seen on earlier runs, not on the evidence run). The gate scores the median of three runs.
- Layout shift is 0.11 to 0.13 since the font preloads came out (they caused three WebKit console warnings). It is not a gate line, but it is above Google's 0.1 "good" mark. Worth a follow-up if the score drops.

## Fix Window v1 gate

| Line | Result | Evidence | Date |
|---|---|---|---|
| Zero Tagalog (string scan) | Pass | `test/content.test.ts` scans every quoted string and the HTML text against a Tagalog word list; a planted "Salamat" was caught | 11 Dec 2026 |
| Generic machines, no brands or sites | Pass | `test/content.test.ts` checks a brand and site list and that the plant is the five generic machines: pump, fan, gearbox, transformer, inverter | 11 Dec 2026 |
| Unit tests: score = output minus parts, uptime beside it | Pass | `test/score.test.ts`: a scripted perfect shift gives output 4,500, parts 0, uptime 100; value always equals output minus parts; parts equal the sum of each fix's parts cost; the HUD and result screen both show uptime next to value | 11 Dec 2026 |
| P-F simulation, 100 runs each; inspection must beat run to failure and fixed replacement on median value | Pass | `test/strategies.test.ts`; table below | 11 Dec 2026 |
| P visibly detectable before F on every machine type | Pass | `docs/gate/pf-pump.png`, `pf-fan.png`, `pf-gearbox.png`, `pf-transformer.png`, `pf-inverter.png` (drawn at 390×844). On small phones the bays are shorter, and the status word, lamp, line colour and machine signs still show P | 11 Dec 2026 |
| Every input reachable in the bottom 60% of a portrait screen | Pass, 0 controls above the 40% line on any screen | Gate run, Browser notices (menu, tutorial, ready, play including all five machines, result). Pause and Mute sit on a row at the 40% line, the machines fill the space below it, the tutorial's Skip sits at the foot of the coach panel, and the Ready and Paused panels sit low | 11 Dec 2026 |
| Single input type only (tap or hold), no second-finger actions | **Accepted exception (Fred, 11 Dec 2026)** | The game uses tap to fix and hold to inspect. Fred chose to keep both because holding to inspect is the P-F lesson. No second-finger actions anywhere | 11 Dec 2026 |
| Ready for Fred to deploy | Pass, once pull request 3 is merged | Tests and gate green on bb6228b | 11 Dec 2026 |

### P-F simulation table

100 fixed seeds (`fixwindow:gate:0` to `:99`), same seeds for every strategy. The shortest P-F window in the game is 5.25 s (7 s × 0.75 in the fastest phase), so inspecting every bay every 4 s is inside P-F on every machine.

| Strategy | Median value | Median uptime % | Breakdowns per shift (mean) | Shifts that tripped the plant |
|---|---|---|---|---|
| Interval inspection, every 4 s | 2616 | 92 | 2.38 | 30 |
| Run to failure | 687 | 42 | 3.86 | 100 |
| Fixed schedule, every 8 s | 909 | 84 | 1.10 | 7 |
| Fixed schedule, every 10 s | 994.5 | 85 | 1.74 | 16 |
| Fixed schedule, every 12 s | 1159.5 | 86 | 2.65 | 19 |
| Fixed schedule, every 15 s | 1500.5 | 88 | 3.58 | 34 |
| Fixed schedule, every 20 s | 1239 | 84 | 4.83 | 60 |
| Fixed schedule, every 25 s | 818 | 78 | 5.85 | 91 |

Inspection beats run to failure by 3.8× and the best fixed schedule (15 s) by 1.7× on median value. Short fixed schedules keep breakdowns low but spend the value on parts that had life left, which is the lesson the game is meant to teach.

## Fonts

| Font | Use | Licence |
|---|---|---|
| Sofia Sans (400, 700) | Body text and buttons | SIL Open Font License 1.1, Copyright 2019 The Sofia Sans Project Authors |
| Sofia Sans Semi Condensed (400, 700) | Readings, numbers, machine labels | SIL Open Font License 1.1, same authors |
| Sofia Sans Extra Condensed (800) | Titles and the big result number | SIL Open Font License 1.1, same authors |

Licence text: `public/fonts/OFL-Sofia-Sans.txt`. All files are self-hosted from `public/fonts/`; nothing loads from a font CDN.

## Copy review

Read against "funny, not corny" on 11 Dec 2026. Changes made:

- Each result rank now has one dry line under it (for example "The plant ran. Then it didn't." for run to failure, "A quiet shift. That was you." for the top rank), and a plant trip gets "Three machines down at once. Someone will want a report."
- Kept the tutorial, How it works and machine labels plain. They teach the P-F idea, so they stay clear rather than clever.
- No puns, exclamation marks or emoji in the game text.
