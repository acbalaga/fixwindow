# Security

## Reporting a problem

Please don't open a public issue. Use **Report a vulnerability** on this repository's Security tab. Say what you found and how to reproduce it. Only the latest version on `main` is supported.

## What there is to protect

Fix Window is a static site. It has no server code, database, accounts or secrets, and makes no network requests once loaded.

- `public/_headers` sets a Content Security Policy that starts from `default-src 'none'` and allows only this site's own scripts, styles, fonts, images and manifest.
- Text reaches the page as text, never as HTML.
- Saved scores are checked field by field when read. A damaged or edited record is ignored.
- Packages are pinned to exact versions and GitHub Actions to commit hashes. CI runs `npm audit`.

Scores live in the player's own browser and can be edited there, so a shared score is a brag, not proof. That is by design: there is no leaderboard.
