# Contributing

Thanks for wanting to help. Ideas and questions are welcome in
[Discussions](https://github.com/termite09/Monera/discussions); security problems go through
[SECURITY.md](SECURITY.md) instead.

## Run it

Follow [Getting Started](README.md#getting-started) in the README: a Google OAuth client, a
`.env.local`, then `npm install` and `npm run dev`.

## Before you send a change

```bash
npx tsc --noEmit    # types
npm run lint        # lint
npm test            # unit tests
npm run test:e2e    # end-to-end tests (first time: npx playwright install chromium)
```

The end-to-end tests need no Google account: Drive is replaced by an in-memory fake and the clock is
fixed at 15 June 2026. If you change how a screen looks on the landing page, run
`npm run screenshots` too.

## How the code is laid out

The README's [Project Structure](README.md#project-structure) section has the map. In short: money
logic is plain, tested functions in `src/lib/`; each page keeps its own components next to it; shared
pieces live in `src/components/`. `DESIGN.md` describes the look, `PRODUCT.md` what the app is for.

## A few rules

- **No server that holds financial data.** Everything stays in the user's own Google Drive. A change
  that needs a backend for user data won't be merged.
- **Make it work for everyone.** Fix the general case, not one person's statement.
- **Never break saved data.** Settings and files already in people's Drives must keep working; add a
  migration in `src/lib/migrateSettings.ts` if the shape changes.
- **Made-up data only** in tests, fixtures and screenshots. Never commit a real statement.
- **Plain words.** Every label and message should be short and understandable at a glance.
- **Add a test** for any change to how money is counted.

## Commits

- Keep each commit small and about one thing.
- Write the title as what changed for the user, e.g. `fix: Insights compares equal-length periods`.
  Avoid vague titles like `fix` or `wip`.

## Releases

Monera uses [semantic versions](https://semver.org): `MAJOR.MINOR.PATCH`. Bug fixes bump the patch,
new features the minor, and changes that need people to redo their setup the major. Each release is a git
tag like `v1.0.0` with a GitHub release that says in plain words what changed.

By contributing you agree your work is licensed under the [AGPL v3](LICENSE), like the rest of Monera.
