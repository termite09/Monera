# Monera

> Private budgeting for Revolut users. Your statements live in your own Google Drive — not on anyone else's server.

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![Next.js](https://img.shields.io/badge/Next.js-16-black)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)](https://www.typescriptlang.org)

**[Try it free at mymonera.com](https://mymonera.com)** · or [run it yourself](#getting-started)

![Monera dashboard: safe to spend, budget circles and upcoming bills](public/screenshot-dashboard.png)

Export a statement from Revolut, drop it in, and see where your pay went — counted from payday to payday, not by calendar month.

## What you get

- **Safe to spend** — what you can still spend before payday, after what you've spent, saved and bills still due.
- **Budgets that follow your payday** — Needs, Wants and Savings for each pay period.
- **Every number explained** — tap any figure to see the transactions and the sum behind it.
- **Subscriptions and upcoming bills** — spot regular charges and see what's due before payday.
- **Savings goals** — save for a wedding or a holiday and watch each goal grow across pay periods.
- **Categories that learn** — fix one transaction and similar ones follow.
- **Numbers you can check** — duplicates across overlapping exports, refunds, fees and pending payments are handled, and Monera tells you if a statement is missing.
- **Your data stays yours** — everything lives in a `Monera/` folder in your Google Drive. Monera can only see files it created, and has no database of its own: your data never passes through its server.

<details>
<summary>All features</summary>

| | |
|---|---|
| **Your data, your Drive** | Everything lives in a `Monera/` folder you own. The `drive.file` permission means Monera can only see files it created. |
| **Payday-aware budgets** | Periods run payday to payday (e.g. the 24th), not by calendar month. Step back and forward, and Today takes you straight back. Change pay or the Needs / Wants / Savings split for any single period. Pay that lands up to 5 days early (a weekend, a bank holiday) counts for the period it's for. |
| **Safe to spend** | What you can still spend before payday: your pay, minus what you've spent, saved and the bills still due. A bar shows where all that's left goes: safe, bills, savings. |
| **Carry over** | Tick a box on Safe to spend to add the money you really had left, or overspent, since a month you pick: what came in, minus what you spent and saved. A month-by-month list shows what each carried over and saved. Untick it and everything is back to this period. |
| **Budget circles** | One ring per category. Spent money is a solid arc and bills still to pay are ticks, so a month that's mostly rent-to-come never looks overspent. |
| **Upcoming bills** | Everything due before payday: your regular bills on their dates, plus estimates from detected subscriptions. |
| **Tap any number** | Every figure opens the transactions and the sum behind it, as a side panel on desktop or a bottom sheet on phones. |
| **Import CSV or Excel** | Drop in a Revolut `.csv` or `.xlsx` export. Excel is converted in your browser. Fees count, refunds come off what they refund, pending payments are marked, and declined or reverted ones are skipped. Exports in Spanish, Italian and Polish are read too. |
| **Pay from any bank** | A salary sent straight to Revolut is found and offered as your pay. Money you send yourself from another bank isn't counted as income. |
| **Duplicate-safe imports** | Upload overlapping exports as often as you like: each payment counts once, even if Revolut renamed the shop or the amount settled differently. |
| **Missing statements** | The Statements page says what your statements cover, and names any days your balance changed that no statement covers. A removed statement goes to your Google Drive bin, so it can be restored. |
| **Categories that learn** | Setup asks which of your top places are Needs. After that, keyword rules sort transactions: move one, and similar ones follow, with a one-tap Undo. |
| **Transaction list** | Separate Spending, Savings, Income and All lists, with search, sort, filters, custom dates, CSV export and bulk edits. Every change can be undone. |
| **Insights** | Where your money went this period compared with the last, your bills and detected subscriptions, and each pay period across the year. |
| **Spending by day** | Which weekdays cost you most, over the period, the week or the year. |
| **Regular bills** | Rent, insurance or savings paid from another account count once their date arrives, and can be left out of a single period. |
| **Savings goals** | Make goals with an optional target, and add savings transfers to them: one at a time, or every transfer with the same name, past and future. Money taken back out comes off. Only money in Savings counts, so nothing counts twice. |
| **Savings vaults** | Money moved into any Revolut vault counts as Savings, and money taken back out isn't counted as income. |
| **Money back from friends** | When someone pays you their share of a bill, it comes off your spending (on from the start for new accounts). Monera takes a payment for their share when you bought something at least that big in the week before. Anything else is extra, and one tap changes either: extra is added on top, and your budgets, split from your pay only, don't change. |
| **One currency** | Totals are only ever added up in your main currency; anything in another currency is left out, and the dashboard says how much. |
| **Clear when things go wrong** | Every page says why loading failed (offline, sign-in expired, Drive trouble) and offers the one action that fixes it. |
| **Accessible** | Full keyboard use with visible focus, screen-reader labels, AA contrast, 44px tap targets, and no movement with reduced motion on. |
| **Fast and installable** | Edits show at once and save to Drive in order without overwriting changes from another device. Installs as an app. |

</details>

---

## Tech Stack

| Area | Choice |
|---|---|
| Framework | [Next.js 16](https://nextjs.org) (App Router) + React 19 |
| Auth | [NextAuth v5](https://authjs.dev) — Google OAuth, JWT sessions |
| Storage | Google Drive REST API (`drive.file` scope) |
| Data layer | [TanStack Query v5](https://tanstack.com/query) — in-memory cache with optimistic updates |
| Styling | Tailwind CSS v4, shadcn/ui (Radix) |
| Charts | Recharts |
| Spreadsheets | SheetJS (lazy-loaded for `.xlsx` uploads) |
| Testing | Vitest (unit), Playwright (end-to-end) |

---

## Getting Started

### Prerequisites

- Node.js 20.9 or newer (22 recommended; `nvm use` picks it up from `.nvmrc`)
- A Google Cloud project with an OAuth 2.0 Client ID (Web application type)

### 1 — Configure Google OAuth

In the [Google Cloud Console](https://console.cloud.google.com/):

1. Enable the **Google Drive API**.
2. Set up the **OAuth consent screen** — name it *Monera*, add the `drive.file` scope, and add yourself as a **Test user** while in testing mode.
3. Create an **OAuth 2.0 Client ID** (Web application) and add the redirect URIs:
   - `http://localhost:3000/api/auth/callback/google` (development)
   - `https://your-domain/api/auth/callback/google` (production)

### 2 — Environment variables

Copy the example file:

```bash
cp .env.example .env.local
```

Then fill in `.env.local`:

| Variable | What it is |
|---|---|
| `GOOGLE_CLIENT_ID` | Your OAuth client ID from step 1 |
| `GOOGLE_CLIENT_SECRET` | Your OAuth client secret from step 1 |
| `NEXTAUTH_SECRET` | A random secret that encrypts the session cookie. Make one with `openssl rand -base64 32` |
| `NEXTAUTH_URL` | Where the app runs: `http://localhost:3000` locally, your own domain in production |

### 3 — Install and run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with Google.

> **Note:** The `xlsx` package (SheetJS) is kept in `vendor/`, because SheetJS no longer publishes to npm. See [vendor/README.md](vendor/README.md).

---

## Project Structure

```
src/
├── app/
│   ├── (auth)/
│   │   ├── dashboard/
│   │   │   ├── page.tsx         # Dashboard — safe to spend, budget circles, upcoming bills, weekday chart
│   │   │   ├── useDashboardData.ts # Everything the dashboard derives for one pay period
│   │   │   ├── _components/     # Summary cards, budget circles, weekday chart, upcoming bills
│   │   │   └── _sheets/         # Drill-down sheets (income, expenses, savings…)
│   │   ├── insights/
│   │   │   ├── page.tsx         # Insights — tab switcher and shared data
│   │   │   ├── _tabs/           # Merchants, Bills & subs, Year, Goals
│   │   │   └── _components/     # Year chart, hidden-items list
│   │   ├── transactions/
│   │   │   ├── page.tsx         # Transaction list — sort, filter, bulk actions
│   │   │   └── _components/     # Rows, add/edit form, filter bar, bulk action bar
│   │   ├── settings/
│   │   │   ├── page.tsx         # Settings tabs
│   │   │   └── _components/     # Basics, period, bills and rules forms, statement words, app things
│   │   └── upload/              # CSV / XLSX import
│   ├── login/                   # Sign-in screen
│   └── api/auth/                # NextAuth route handler
├── components/                  # Shared only: ui/ (primitives), layout/, onboarding/, statements/, goals/
├── contexts/                    # AppDataContext — the one place pages get data from
├── hooks/                       # useDrive, useTransactions, useSettings, useRules, useWriteQueue …
├── lib/
│   ├── periods.ts               # Pay-period maths: keys, bounds, ranges
│   ├── format.ts                # Money, dates and period labels as text
│   ├── categories.ts            # Category colours and classes
│   ├── finance.ts               # Single source of truth for period spend and refund netting
│   ├── budget.ts                # Income, spending and allocations for one pay period
│   ├── recurring.ts             # Regular bills, and the rule for when they start counting
│   ├── insights.ts              # Period comparison, merchants, subscription detection
│   ├── safeToSpend.ts           # Forward-looking "safe to spend" calculation
│   ├── weekday.ts               # Spending-by-weekday chart data
│   ├── statements.ts            # Reading, checking and saving uploaded statements
│   ├── coverage.ts              # What the statements cover, and any stretch missing between them
│   ├── migrateSettings.ts       # Version-aware settings migration (fills missing defaults on load)
│   ├── pipeline.ts              # From loaded statements to figures: rules, leave-outs, early pay, one currency
│   ├── earlyPay.ts              # Pay that lands just before payday, and pay keywords
│   ├── categorizer/             # Keyword rules, savings moves, refunds and friends' repayments
│   ├── dedup/                   # One payment across overlapping exports; leave-outs
│   ├── transfers.ts             # Your own transfers and vault mirrors, left out
│   ├── goals.ts                 # Savings goals: what's in each, across pay periods
│   ├── paidBack.ts              # Which payments from people are their share of a purchase
│   ├── moneyIn.ts               # What money in is: pay, paid back or extra
│   ├── carryOver.ts             # What past pay periods left or overspent, added while the box is ticked
│   ├── refunds.ts               # Which purchase a refund pays back
│   ├── ruleChanges.ts           # Saving a rules edit onto Drive's latest copy
│   ├── parser/                  # CSV / XLSX parsing, amounts and dates; exports in other languages
│   ├── spreadsheet.ts           # XLSX → CSV conversion
│   └── google/                  # Drive API wrappers and folder helpers
└── types/                       # Shared TypeScript types
```

Components used by one page live next to it, in that page's `_components/`, `_sheets/` or `_tabs/` folder. Only pieces shared across pages live in `src/components/`. Data flows one way: `lib/google` talks to Drive, the hooks cache it and queue saves, `AppDataContext` hands it to pages, and the money logic in `lib/` is plain functions with unit tests.

### Known limits

- **Two devices saving in the same second.** Every save re-reads Drive's latest copy and applies only its own change, so edits from another device are kept. Drive offers no way to lock a file, though, so two saves of the same file landing within the same moment can still lose one.
- **First setup on two devices at once.** Both can create a `Monera/` folder; Monera then uses the newest one consistently.
- **A pending purchase identical to a settled one.** Two identical purchases on one day, one still pending when exported, can show as one until a later export shows both settled.

### Drive folder layout

```
Monera/
├── revolut-exports/     # Uploaded CSV statements
└── app-data/            # settings.json, category-rules.json,
                         # category-overrides.json, manual-transactions.json,
                         # excluded-transactions.json, parse-cache.json
```

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run lint` | Lint with ESLint |
| `npm test` | Run the unit tests (Vitest) |
| `npm run test:e2e` | Run the end-to-end tests (Playwright) |
| `npm run screenshots` | Recapture the landing-page screenshots from the real app with a made-up demo account |

---

## Privacy & Security

- **No server-side storage.** Data never leaves your Google Drive. Monera has no backend database.
- **No browser storage of financial data.** Transaction data is kept only in memory during the session. Transaction-list filter preferences are stored in sessionStorage, which clears when the tab closes. The IDs of Monera's own Drive folders and files are kept in localStorage so return visits open faster: IDs only, no financial data, under a key that names the Google account, removed on sign-out. The offline cache holds only the app's own files and public pages, never signed-in screens, and is cleared on sign-out.
- **Minimal OAuth scope.** `drive.file` grants access only to the files Monera creates — it cannot read the rest of your Drive.
- **Strict Content Security Policy.** Every page gets a fresh nonce (`src/proxy.ts`): only Monera's own scripts can run, so an injected script can't reach the access token in the page. HSTS and a Permissions-Policy are set too.
- **Persistent sessions.** Google OAuth is configured to always issue a refresh token, so the server renews the 1-hour access token 5 minutes before it expires — users stay signed in without being interrupted.
- **Encrypted, HttpOnly session cookie.** The refresh token never leaves it and is used only by the server. The short-lived access token is also handed to the page in your browser, which uses it to talk to Google Drive directly — so your financial data goes straight between your browser and Google and never passes through Monera's servers. Tokens are never logged.
- **No third-party sharing of personal data.** Authentication and storage are handled entirely by Google. The only other third party is Vercel Analytics, which receives anonymous, aggregated usage metrics (page views, performance) — never your name, email, or financial data.
- **Google API Limited Use.** Monera's use of data received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. See the in-app [privacy policy](src/app/privacy/page.tsx) for the full per-data-item disclosure.

---

## Deployment

Monera deploys to [Vercel](https://vercel.com) without any configuration beyond setting environment variables:

1. Import the repository in Vercel.
2. Add the four environment variables from step 2 above.
3. Add your production callback URL (`https://your-domain/api/auth/callback/google`) to the Google OAuth client.
4. Remove `public/googled381c97149c95555.html`. It proves ownership of mymonera.com to Google Search Console and is no use on your domain.

The app builds with `next build` and runs as a standard serverless Next.js application.

---

## Testing

```bash
npm test            # unit tests
npm run test:e2e    # end-to-end tests in a real browser
```

The unit tests cover the financial logic that matters most: refund netting and dashboard/reports consistency, payday-aware period math, CSV/XLSX parsing, deduplication, categorization, income reconciliation (including salary keyword and multi-employer scenarios), subscription detection, when regular bills start counting, upcoming charge estimation, overlapping Revolut exports (renamed and re-amounted duplicates, reverted payments, fees, refund rows, savings vaults) built from real rows, statement coverage and gaps, a damaged parse cache, Drive pagination, plain-language load-error messages, and settings migration.

The end-to-end tests (`tests/e2e/`) drive a production build through every screen: first-run setup, the dashboard and its drill-downs, transactions (search, filters, category changes, leave out, undo, add/edit/delete, CSV export), Insights, statement upload (CSV and Excel), every Settings tab, sign-out, expired sessions, Drive outages, offline mode, and the phone layout. They need no Google account: sign-in uses a session cookie signed with a test secret, and Google Drive is replaced by an in-memory fake inside the browser (`tests/e2e/support/fakeDrive.ts`). The clock is fixed at 15 June 2026 so every figure is predictable. The first run needs the browsers installed: `npx playwright install chromium`.

The landing-page screenshots come from the same setup: `npm run screenshots` loads a made-up demo account (`tests/screenshots/demo.ts`) into the fake Drive and captures the dashboard at desktop and phone sizes, so they always show the app as it really is.

---

## Contributing

Ideas and questions: [Discussions](https://github.com/termite09/Monera/discussions). Code changes: see [CONTRIBUTING.md](CONTRIBUTING.md). Security problems: see [SECURITY.md](SECURITY.md), please don't post them publicly.

---

## License

Licensed under the [GNU Affero General Public License v3.0](LICENSE).
