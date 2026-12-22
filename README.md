# Fix Window

**A 90-second browser game about when to fix a machine.** Fix it too soon and you waste a good part. Fix it too late and it breaks. The time in between is your window.

Play it at **[fix.acbalaga.dev](https://fix.acbalaga.dev)**. It's free and runs on any phone, with no sign-up.

| The plant | A repair | A lesson |
|---|---|---|
| ![Menu with the 3D plant running behind it](docs/screens/menu.jpg) | ![The technician kneels to repair the transformer](docs/screens/play.jpg) | ![Lesson with a gearbox near failure and its clues](docs/screens/lesson.jpg) |

## How to play

You run five machines with one technician: a pump, a fan, a gearbox, a transformer and an inverter.

- **Tap** a machine to send the technician to fix it.
- **Press and hold** for half a second to scan it first.
- On a keyboard, 1 to 5 fix, Shift + 1 to 5 scan, and P or Esc pauses.

Each machine has a card with a live reading. Watch the line:

| What you see | What it means | Fix it now and you get |
|---|---|---|
| Flat along the bottom | Healthy | **Too early**: 60 in parts, and a 15% chance the work starts a new fault |
| Creeping up, no warning | A fault has started | **Early catch**: 40 in parts, 1.5 s down |
| Over the amber line, WARNING | Clear signs | **Good catch**: 60 in parts, 1.5 s down |
| Over the red line, CRITICAL | Nearly gone | **Close call**: 120 in parts, 3 s down |
| DOWN | Too late | **Breakdown**: 300 in parts, 5 s down, and its neighbours wear faster |

Watch the machines as well as the lines. About a third of faults show on the machine first: a leak, a rattling guard, a hot spot, smoke from a vent. Some alarms are false, and a scan tells you which.

Your score is output earned minus parts spent. Everyone gets the same shift each day (Manila time), your first run counts, and you can share the result:

```
Fix Window #3 · 3,140 · Planner
🟩🟩🟦🟨🟩🟩⬜🟩
Uptime 93% · 1 breakdown
```

🟦 early catch, 🟩 good catch, 🟨 close call, ⬜ too early, 🟥 breakdown.

## Learn the P-F curve

The game is built on an idea from reliability-centred maintenance. **P** (potential failure) is the first moment a coming failure can be detected. **F** (functional failure) is when the machine stops doing its job. The time from P to F is the window to act in.

Six short lessons in the game explain it, with no engineering background needed. Each has a 3D machine to try things on and a one-question check.

1. What the P-F curve is
2. The signs, from first to last
3. How often to look
4. Too early costs money too
5. What the sensors miss
6. Out in the real world

They draw on Nowlan and Heap's *Reliability-Centered Maintenance* (1978), SAE JA1011 and JA1012, IEC 60300-3-11 and ISO 17359. The game squeezes months into seconds and its numbers are tuned for play, so don't use them to plan real maintenance.

## Privacy

There are no accounts, cookies, analytics or ads, and the game makes no network requests once it has loaded. Today's score, your sound setting and your lesson progress stay in your browser's local storage.

## Run it yourself

You need Node 22.12 or later.

```bash
npm ci
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Rules, scoring, lessons, layout and 3D model checks |
| `npm run typecheck` | TypeScript |
| `npm run build` | Static site in `dist/` |
| `npm run budget` | Fails if the build passes 500 KB, or 60 KB of gzipped script |
| `npm run e2e` | A full shift in a phone-sized browser (build first) |
| `npm run bots` | Scores for scripted players, used to tune the game |

### How it's built

TypeScript and Vite, with no runtime dependencies.

- `src/sim.ts` holds every rule. It is deterministic: the same seed and the same taps always give the same shift.
- `src/gl.ts`, `src/models.ts` and `src/scene.ts` are the 3D plant, on a small WebGL2 renderer written for this game. A general 3D library would not fit the size budget.
- `src/render.ts` draws the cards and labels. Without WebGL2 it draws a plain version of the plant, so the game still works.
- `src/lessons.ts` holds the lesson text and `src/learn.ts` puts it on screen.

The game respects your reduced-motion setting, plays from the keyboard, and announces machine states to screen readers.

### Deploy

Any static host can serve `dist/`. This repo is set up for Cloudflare Workers Builds: build with `npm run build`, deploy with `npx wrangler deploy`, production branch `main`. To deploy your own copy, change `name` and `routes` in `wrangler.jsonc`. Security headers and caching are in `public/_headers`, so carry them over if you use another host.

## Security

Please report problems privately. See [SECURITY.md](SECURITY.md).

## Licence

The code has no open-source licence yet, so normal copyright applies: you can read it, but ask before reusing it.

The Sofia Sans fonts (Copyright 2019 The Sofia Sans Project Authors) are under the [SIL Open Font License 1.1](public/fonts/OFL-Sofia-Sans.txt). They were cut down to Latin characters and single weights.

---

A fun build made with AI, part of [acbalaga.dev](https://acbalaga.dev).
