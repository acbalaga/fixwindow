# CLAUDE.md — Fix Window (repo: acbalaga/fixwindow)

A one-thumb portrait maintenance game for fixwindow.acbalaga.dev. Static site, deployed by Cloudflare Workers Builds from `main`.

## Layout

- `src/sim.ts`: pure, deterministic shift simulation (fixed 1/60 s step). No DOM. All rules and numbers live here.
- `src/bots.ts` + `scripts/bots.test.ts`: scripted players used to tune the score (`npm run bots` prints the table).
- `src/rng.ts`, `src/daily.ts`: seeded PRNG and the Manila-day seed and number.
- `src/share.ts`: the share text. `src/rank.ts`: the rank names and score bands.
- `src/render.ts`: 2D canvas drawing of the plant. `src/plot.ts`: the P-F chart on the result screen (SVG).
- `src/tutorial.ts`: the scripted first shift. `src/main.ts`: input, loop, HUD, menus. `src/audio.ts`: synthesized sounds.
- `test/`: Vitest for the simulation and game bits. `e2e/`: Playwright tutorial and full shift at phone size.

## Rules

- Game logic changes go in `sim.ts` with a test first. Same seed and same taps must give the same shift.
- After a change to numbers in `sim.ts`, run `npm run bots` and keep `test/game-bits.test.ts` green: tapping on a timer must score well under a careful player, and breakdown-only play must stay in the lowest rank.
- No network calls at runtime, no cookies, no third-party origins (CSP in `public/_headers`).
- Exact dependency versions, lockfile committed. Justify any new package in the PR.
- Copy: plain English, no Tagalog. No em dashes in user-facing copy.
- Keep the size budget green (`npm run budget`).
- Fonts in `public/fonts/` are SIL OFL 1.1 cut to Latin. Keep each OFL file next to its font, and add no font without a license that allows bundling.
- Fred merges and deploys. Do not push to `main` directly.
