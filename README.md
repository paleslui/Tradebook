# Tradebook

A trading journal with backtesting, inspired by TradeZella.

Live: https://tradebook.novus-opus.ch — runs on hl1 in Docker, reached through a Cloudflare Tunnel; accounts and data in Supabase.

## Run locally

```bash
cp .env.example .env     # fill in SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, OWNER_EMAILS
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173) and log in.

## Deploy

```bash
npm run deploy           # rsync to hl1:~/tradebook, docker compose up -d --build, health check
```

On hl1, `~/tradebook/.env` holds the same keys as above (plus `DATABENTO_API_KEY`), and `~/tradebook/.tunnel.env` holds `TUNNEL_TOKEN=…` from Cloudflare Zero Trust → Tunnels. The tunnel's public hostname points to `http://app:8787`. Downloaded candles live in `~/tradebook/data` and survive deploys.

## Accounts and data

- Login (email + password, password reset) via Supabase Auth. Trades, journal notes and backtest sessions are stored in Supabase tables with row-level security, so each user only sees their own rows. Schema: `supabase/migrations/`.
- The first login in a browser that still has data from the offline version offers to import it.
- The API (`/api/*`) only answers logged-in users. Databento is only offered to accounts listed in `OWNER_EMAILS` (CME data may not be shown to other people without a distribution licence). Uploaded CSV candles are private to the user who uploaded them.

- **Journal:** click **Add sample data** in the sidebar to explore with demo trades.
- **Backtesting:** open **Backtesting**, create a session with **Demo data** to try it without an API key, or set up Databento (below) for real CME futures data.

## Features

- **Dashboard** – net P&L, trade and day win %, profit factor, avg win/loss, expectancy, cumulative P&L, daily P&L, recent trades, top symbols.
- **Trade log** – add / edit / delete trades, search and filter, CSV import and export.
- **Calendar** – monthly P&L calendar with weekly totals; click a day to open it in the journal.
- **Journal** – per-day stats, trades, P&L by trade and a journal note for any day.
- **Reports** – breakdowns by setup, symbol, weekday, hour and side.
- **Backtesting** – bar-by-bar replay of historical 1-minute data:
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
| Databento | CME futures (ES, NQ, CL, GC, …) | pay per download, 1-min bars are cheap | API key in `.env` |
| Demo data | anything | free (made-up prices) | none |
| CSV upload | anything | whatever your vendor charges | upload on the Backtesting page |

### Databento setup

1. Create an account at https://databento.com and copy your API key from the portal.
2. `cp .env.example .env` and set `DATABENTO_API_KEY=...`
3. Restart `npm run dev`.

Tradebook uses the continuous highest-volume contract (`ES.v.0`), so rolls happen automatically; prices are not back-adjusted, so roll days can show a jump. The contract in use is shown next to the symbol during replay.

**Costs:** before downloading, the server asks Databento for the price. If it is above `DATABENTO_MAX_COST` (default $1) the app asks you to confirm. Downloaded days are saved in `data/cache/` and never downloaded again (except the most recent day, which may still be incomplete). Identical requests made at the same time are merged, so nothing is paid for twice.

### CSV format

1-minute bars with a header like `time,open,high,low,close,volume`, or the headerless `timestamp,open,high,low,close,volume` layout most vendors use. Accepted timestamps: `2026-11-02 09:30:00`, `2026-11-02T14:30:00Z`, `11/02/2026` + separate `Time` column, or unix seconds/ms/ns. Pick the time zone of the file when uploading.

## Structure

```
server/
  api.js                /api/providers, /api/candles, /api/candles/import
  cache.js              per-day candle cache in data/cache/
  providers/            databento.js, demo.js, csv.js — add new markets here
  index.js              standalone server (npm run build && npm start)
src/
  App.jsx               sidebar, page switching, live/backtest switch, trade modal
  lib/store.js          trades, notes, sessions + localStorage
  lib/stats.js          P&L and statistics
  lib/instruments.js    futures specs (point value, tick size)
  lib/candles.js        time zones, timeframe aggregation, candle CSV parser
  lib/marketData.js     browser client for the local API
  components/           charts, replay chart (lightweight-charts), trade table, trade form
  pages/                Dashboard, Trades, Calendar, Journal, Reports, Backtest, ReplaySession
```

### Adding a market

Create `server/providers/<name>.js` exporting `{ id, name, assetClasses, needsKey, configured(), fetchRange({ symbol, start, end }) }` that returns 1-minute bars `[{ time, open, high, low, close, volume }]` (time = unix seconds), and register it in `server/providers/index.js`. Candidates: Alpaca (US stocks, free tier), Binance (crypto, free), OANDA (forex).

## Next steps

- More providers: stocks, crypto, forex
- Limit and stop entry orders, scaling in/out, partial exits
- Drawing tools and indicators on the replay chart (VWAP, EMAs, session levels)
- Automated backtests from written rules
- Backend + auth (e.g. Supabase) so journal data syncs across devices
