# Tradebook

A trading journal with backtesting, inspired by TradeZella.

> **Version 1, as of December 2026.** This repository shows an earlier version of Tradebook.
> Newer versions are developed privately and are published here with a delay. The live site
> may already run a newer version than the code here.
>
> Pull requests are not accepted, because published code also feeds the private versions.
> Bug reports and ideas are welcome as issues; security problems go through
> [SECURITY.md](SECURITY.md).

Live: https://tradebook.novus-opus.ch · **Try the demo, no account needed: https://tradebook.novus-opus.ch/demo**

![Backtesting replay in the demo](docs/replay.gif)

![Dashboard](docs/dashboard.png)

![Backtesting replay](docs/backtest.png)

*Screenshots and the replay use generated demo data.*

## Demo mode

`/demo` runs the whole app without an account: about 110 made-up trades, a few journal notes and a backtest session with made-up 1-minute candles. You can add trades, write notes and trade the replay. Nothing is sent to a server: the demo never talks to Supabase or the API, and everything stays in the current browser tab (closing the tab resets it). Uploading your own candles and real market data need an account.

## How it runs

| Part | Where | Cost |
|---|---|---|
| Web app (static build) | Cloudflare Pages, project `tradebook` | free |
| Login, trades, notes, sessions | Supabase (Postgres + Auth, row-level security) | free plan |
| Market-data API | Supabase Edge Function `api` (`supabase/functions/api`) | free plan |
| Candle cache | Supabase Storage, private bucket `candles` | free plan (1 GB) |
| Demo candles | generated in the browser (`src/lib/demoData.js`) | – |

Nothing runs on a home server, so the site is up 24/7.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173, uses the live Supabase project
```

## Deploy

```bash
npm run deploy       # build + upload to Cloudflare Pages (needs `npx wrangler login` once)
npm run deploy:api   # deploy the Edge Function (needs the Supabase CLI, logged in)
```

Database changes live in `supabase/migrations/`. Direct Postgres access is blocked by a network restriction, so apply them through the Management API: `scripts/sql.sh supabase/migrations/<file>.sql` (uses the Supabase CLI login).

Edge Function secrets (never in git):

```bash
supabase secrets set --project-ref owbkhrdsucyexlvlrdca OWNER_USER_IDS=<your auth user id>
supabase secrets set --project-ref owbkhrdsucyexlvlrdca DATABENTO_API_KEY=db-... DATABENTO_MAX_COST=1 DATABENTO_MONTHLY_BUDGET=20
```

## Accounts and data

- Email + password login, password reset, password change and optional two-factor login (authenticator app) under **Settings**. Sign-up is closed for now; visitors use the demo. Each user only sees their own rows (row-level security), and with two-factor on, not even a correct password alone unlocks them.
- The first login in a browser that still has data from the offline version offers to import it.
- The API only answers logged-in users. Databento is only offered to accounts whose user id is in `OWNER_USER_IDS` (CME data may not be shown to other people without a distribution licence). Uploaded CSV candles are private to the user who uploaded them.
- Supabase emails (confirmation, reset) currently use Supabase's built-in sender, which only delivers to members of the Supabase organization. Before inviting other users, set up custom SMTP.

## Features

- **Dashboard** – net P&L, trade and day win %, profit factor, avg win/loss, expectancy, cumulative P&L, daily P&L, recent trades, top symbols.
- **Trade log** – add / edit / delete trades, search and filter, CSV import and export.
- **Calendar** – monthly P&L calendar with weekly totals; click a day to open it in the journal.
- **Journal** – per-day stats, trades, P&L by trade and a journal note for any day.
- **Reports** – breakdowns by setup, symbol, weekday, hour and side.
- **Backtesting** – bar-by-bar replay of 1-minute candles (made-up demo data, your own CSV uploads, or CME futures via Databento for the owner account):
  - sessions you can pause and resume (position and replay time are saved)
  - 1m / 5m / 15m / 1h candles built from 1-minute data, with the current candle forming live
  - play / step one minute / step one candle, 1×–60× speed, jump to any date and time (New York time)
  - market orders with stop and target in points, editable stop/target, stop to breakeven, flatten
  - stops are checked before targets inside a bar (conservative), and gaps fill at the bar's open
  - commission per contract per side, correct futures P&L using point values (ES $50, NQ $20, CL $1,000…)
  - every closed trade goes into the journal tagged **BT**; the sidebar switch shows **Live**, **Backtest** or **All** trades in every report
  - keyboard: Space play/pause · → step 1 min · Shift+→ next candle · B buy · S sell · F flatten

## Market data

| Source | Markets | Cost | Setup |
|---|---|---|---|
| Databento | CME futures (ES, NQ, CL, GC, …) | pay per download, 1-min bars are cheap | Edge Function secret, owner accounts only |
| Demo data | anything | free (made-up prices, generated in the browser) | none |
| CSV upload | anything | whatever your vendor charges | upload on the Backtesting page (private per user) |

### Databento setup

1. Create an account at https://databento.com and copy your API key from the portal.
2. Store it as an Edge Function secret (never in the repo):
   `supabase secrets set --project-ref owbkhrdsucyexlvlrdca DATABENTO_API_KEY=db-... DATABENTO_MAX_COST=1`
3. Make sure your account's user id (Supabase › Authentication › Users) is in `OWNER_USER_IDS`. No redeploy needed; secrets apply on the next request.

Tradebook uses the continuous highest-volume contract (`ES.v.0`), so rolls happen automatically; prices are not back-adjusted, so roll days can show a jump. The contract in use is shown next to the symbol during replay.

**Costs:** before downloading, the Edge Function asks Databento for the price. If one request costs more than `DATABENTO_MAX_COST` (default $1), the app asks you to confirm. Downloaded days are cached in the private Supabase Storage bucket `candles` and never downloaded again (except the most recent day, which may still be incomplete). Identical requests made at the same time are merged, so nothing is paid for twice.

### CSV format

1-minute bars with a header like `time,open,high,low,close,volume`, or the headerless `timestamp,open,high,low,close,volume` layout most vendors use. Accepted timestamps: `2026-11-02 09:30:00`, `2026-11-02T14:30:00Z`, `11/02/2026` + separate `Time` column, or unix seconds/ms/ns. Pick the time zone of the file when uploading.

## Structure

```
supabase/
  migrations/           tables + row-level security, candles bucket
  functions/api/        market-data API: providers, candles (cached), CSV import
src/
  App.jsx               sidebar, page switching, live/backtest switch, trade modal
  config.js             Supabase URL + publishable key (public by design)
  lib/store.js          trades, notes, sessions in Supabase
  lib/stats.js          P&L and statistics
  lib/instruments.js    futures specs (point value, tick size)
  lib/candles.js        time zones, timeframe aggregation, candle CSV parser
  lib/demoData.js       demo candles generated in the browser
  lib/demoStore.js      demo mode (/demo): made-up data in the browser tab, no backend
  lib/marketData.js     client for the API
  components/           charts, replay chart (lightweight-charts), trade table, trade form
  pages/                Dashboard, Trades, Calendar, Journal, Reports, Backtest, ReplaySession, Settings, Login
```

### Adding a market

Add a provider object in `supabase/functions/api/index.ts` with `fetchRange({ symbol, start, end })` returning 1-minute bars `[{ time, open, high, low, close, volume }]` (time = unix seconds), and add it to `PROVIDERS`. Candidates: Alpaca (US stocks, free tier), Binance (crypto, free), OANDA (forex).

## Next steps

- More providers: stocks, crypto, forex
- Limit and stop entry orders, scaling in/out, partial exits
- Drawing tools and indicators on the replay chart (VWAP, EMAs, session levels)
- Automated backtests from written rules
- Before opening sign-ups to everyone: custom SMTP for auth emails, a per-user storage quota for CSV uploads, and a monthly Databento budget

## Security

See [SECURITY.md](SECURITY.md) for how the app is protected and how to report a vulnerability.

## License

Copyright © 2026 Luigi Palese.

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE).
You may read, use, change and share this software for any noncommercial
purpose. Commercial use needs permission: info@novus-opus.ch.

Versions published before 27 December 2026 were released under AGPL-3.0, and
versions before 20 December 2026 under MIT or Apache-2.0.

Charts by [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) (Apache 2.0).
