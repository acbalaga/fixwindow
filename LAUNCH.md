# Pre-launch checklist

Checked on 11 Dec 2026 against commit 6a4a371 on branch `v1`; fonts and size rechecked after the Sofia Sans swap.

## Checked from the repo

- [x] **Secrets:** none in the code or the git history. No server code, no API keys, no `.env` file. `.env`, `.dev.vars` and `.wrangler/` are in `.gitignore`.
- [x] **Packages:** `npm audit` finds 0 issues. CI runs it on every push and fails on high or critical. All dev packages are pinned to exact versions, and GitHub Actions are pinned to commit hashes.
- [x] **Security headers** (`public/_headers`, served by Workers static assets): strict Content Security Policy with no inline scripts or styles and no third-party hosts, HSTS, frame blocking, nosniff, a referrer policy, and camera, microphone and location turned off.
- [x] **No source maps or `.git`** in the build. Only `dist/` is uploaded.
- [x] **Unsafe HTML:** none. All text goes in with `textContent`; there is no `innerHTML` or `eval`.
- [x] **Saved data:** only `localStorage` on the player's phone (today's score, mute, guide seen). A broken or edited record is ignored instead of breaking the menu.
- [x] **Privacy:** no analytics, cookies, accounts or outside requests. Cloudflare logs (`observability`) are off.
- [x] **Fonts:** Sofia Sans in three widths (regular, Semi Condensed, Extra Condensed), SIL Open Font License 1.1, self-hosted, licence file in `public/fonts/`, credited in the README.
- [x] **Size:** 356 KB total with the home screen icons, 17.2 KB of gzipped script (budget 500 KB and 60 KB, checked in CI).
- [x] **Links in the page:** every file the page asks for exists in the build. The only outside link is the footer link to acbalaga.dev.
- [x] **Contrast:** body and secondary text 6.3:1 or better, the red alarm text 4.6:1, the button text 8.9:1.
- [x] **Accessibility basics:** keyboard play (1 to 5, Shift + 1 to 5, P or Esc), visible focus ring, a spoken status line for screen readers, reduced-motion setting respected by the game and the panels.
- [x] **Tests:** 40 unit tests and a full shift in a phone-sized browser at two screen sizes, green in CI.

## Not checked from here

- [ ] Play a full shift on a real phone (iPhone Safari and Android Chrome): touch, press-and-hold, sound, and the new fonts on the menu and result screens.
- [ ] After the first deploy, open `https://fix.acbalaga.dev/` and confirm the security headers arrive (browser dev tools, Network tab, the page's response headers).
- [ ] Paste the address into a chat to check the share card picks up `og.png`.

## Decisions for Fred before going public

- [x] **Extra public addresses.** Off, on Fred's call: `workers_dev` and `preview_urls` are `false`, so only `fix.acbalaga.dev` serves the game.
- [x] **Home screen icon.** PNG icons at 180 (iPhone), 192 and 512 px, plus maskable 192 and 512 for Android, linked in the head and manifest.
- [ ] **acbalaga.dev index.** The index site doesn't list Fix Window yet. That's your step once it's live.
- [ ] **Repo visibility.** Private until Fred opens it. First: pick a licence, turn on private vulnerability reporting (SECURITY.md points to it), and decide about the git history. Older commits of `test/content.test.ts` list plant site and company names. They are out of the current files, but opening the repo as it is publishes the history too.
