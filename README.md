# Fix Window

A one-thumb maintenance game. Five machines run in a row. Each one wears out on a hidden clock, starts to show a fault, gets worse, and breaks down. Fix it too soon and you waste a good part; fix it too late and you pay for the breakdown and the downtime. The score is the plant's value: output earned minus parts spent. Ninety seconds, one shift per day, and a share line for the group chat.

It is built on the P-F curve from reliability-centred maintenance: P is the point where a coming failure can first be detected, F is the functional failure, and the gap between them is the window to act in.

- **Live (once deployed):** https://fix.acbalaga.dev
- Part of [acbalaga.dev](https://acbalaga.dev), fun builds made with AI.

## How it plays

- **Tap a machine** to send the technician to fix it. **Press and hold** (half a second) to scan it first. Keys work too: 1 to 5 fix, Shift + 1 to 5 scan, P or Esc pauses.
- Each running machine earns output every second. A machine under repair or broken down earns nothing.
- Each bay shows a live condition-monitoring reading (vibration, oil temperature, gas in oil or ripple) for the last six seconds, with an amber warning line and a red alarm line. A healthy machine reads flat along the bottom.
- A fault builds gradually: the reading starts to creep up (only the trend and a scan show it), crosses the amber line (WARNING), crosses the red line (CRITICAL, the machine shakes), then the machine breaks down. The drawing's motion, the panel tint and the lamp's blink rate grow with it. From first creep to breakdown takes 7 to 14 seconds, about a quarter less after the 60 s mark.
- A false alarm shows WARNING while the reading stays flat. A scan confirms it as a sensor glitch.
- About a third of faults are ones the sensors miss at first: a seal or oil leak, a rattling fan guard, a hot spot on the transformer tank, smoke from an inverter vent. These show on the machine drawing from early on while the reading stays flat, and only reach the reading late. A scan confirms them.
- Where you fix it on the curve decides the result:
  - **Too early** (no fault yet): 60 in parts, 1.5 s down, and a 15% chance the work itself starts a new fault.
  - **Early catch** (found by a scan): 40 in parts, 1.5 s down.
  - **Good catch** (clear warning): 60 in parts, 1.5 s down.
  - **Close call** (loud alarm): 120 in parts, 3 s down.
  - **Breakdown**: 300 in parts, 5 s down, and the shock speeds up faults in the machines next to it.
- The technician walks along the line, so far bays take longer to reach. One more job can wait in the queue; tap it again to cancel.
- After 30 seconds the plant gets busy and machines wear faster. After 60 seconds it is ageing and every window gets shorter. False alarms show up too, and a scan tells a sensor glitch from a real fault.
- Three machines down at once trips the whole plant and ends the shift.
- The result shows your fixes on a P-F chart, your uptime, breakdowns and how much of each part's life you used, and a rank: Run to failure, Firefighter, Scheduler, Planner, Reliability lead.
- Everyone gets the same plant each day (Manila calendar day). The first shift of the day is your score; later runs are practice. The very first Start runs a short guided shift; "How to play" replays it.

Share line example:

```
Fix Window #3 · 3,140 · Planner
🟩🟩🟦🟨🟩🟩⬜🟩
Uptime 93% · 1 breakdown
```

🟦 early catch, 🟩 good catch, 🟨 close call, ⬜ too early, 🟥 breakdown.

## Develop

Node 22.12 or later.

```
npm ci
npm run dev        # Vite dev server on your network, open it on your phone
npm test           # simulation, outcomes, daily seed, share line, ranks, score tuning targets
npm run bots       # score table for five scripted players over 200 shifts
npm run typecheck
npm run build      # static site in dist/
npm run budget     # size budget
npm run e2e        # tutorial and one full shift in a phone-sized Chromium
```

## Deploy on Cloudflare (Workers Builds)

The game is a static site served by a Worker with static assets. There is no server code, no database and no secrets.

1. In the Cloudflare dashboard, go to **Workers & Pages**, then **Create**, then **Import a repository**.
2. Pick GitHub, authorize the Cloudflare app for `acbalaga/fixwindow` if asked, and select the repo.
3. Build settings:
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Root directory: `/`
   - Production branch: `main`
4. Save and deploy. The Worker name comes from `wrangler.jsonc` (`fixwindow`).
5. The first deploy attaches `fix.acbalaga.dev` as a custom domain (it is in `wrangler.jsonc` under `routes`). `acbalaga.dev` has to be a zone in the same Cloudflare account.
6. Moving from the old address: after the deploy that adds `fix.acbalaga.dev`, open the Worker's Settings, Domains & Routes, and remove `fixwindow.acbalaga.dev` if it is still listed.
7. `workers_dev` and `preview_urls` are off in `wrangler.jsonc`, so the game only answers at `fix.acbalaga.dev`. Turn them on there if you want a `workers.dev` or per-branch preview address.

Response headers (CSP and caching) live in `public/_headers`.

## Before it goes public

- No server code, secrets, cookies, analytics or third-party requests. No source maps ship.
- Headers in `public/_headers`: strict CSP, HSTS, no framing, no sniffing, no camera, mic or location.
- Share card image at `/og.png` (1200 x 630) for link previews.
- Respects reduced-motion settings; pinch-zoom is not blocked.

Left for you after deploy:

- Open https://fix.acbalaga.dev on your phone and play the guided shift and one full shift.
- Paste the link in a chat to check the preview card shows.
- Check the response headers once (for example with securityheaders.com).

## Fonts

Sofia Sans, Sofia Sans Semi Condensed and Sofia Sans Extra Condensed (Copyright 2019 The Sofia Sans Project Authors): the regular width for text, Semi Condensed for readings and numbers, Extra Condensed for the title and score. They are under the SIL Open Font License 1.1, which allows use, bundling and changes, free of charge. The license file ships next to them in `public/fonts/`. They were cut down to Latin characters and fixed at single weights to keep them small; under the OFL a cut copy is a modified version, so it must stay under the OFL and the license file must stay with it.

## Privacy

No accounts, no cookies, no analytics, no network calls after load. Today's score, the sound setting and whether you have seen the guided shift are kept only in the player's own browser (localStorage). The share line holds the day number, score, rank, uptime and outcome squares, nothing else.
