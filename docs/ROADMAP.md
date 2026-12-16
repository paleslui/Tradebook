# Tradebook roadmap

## Idea: AI on top of journal + backtests

Original note (Luigi, 2026-12-04): *journal + backtests + KI hinzufügen (Strategie-Analyse (technisch, visuell), beste Entries/Uhrzeiten etc., wie viele waren ein Loss, hätten aber ein Win sein können, wenn anders gehandelt).*

What that means in features:

- **Strategy analysis, technical:** per setup, compute win rate, expectancy and R by time of day, weekday, volatility, distance to VWAP / prior-day levels, trend vs. range days. The AI summarizes what works and what doesn't.
- **Strategy analysis, visual:** for each trade, a chart snapshot with entry/exit, stop/target and the 1-minute candles before and after. Send it to a vision model to classify the setup and comment on the entry quality.
- **Best entries and times:** heatmaps by entry hour / minute bucket; "your best 30-minute window"; suggested no-trade times.
- **"Losses that could have been wins":** replay each losing trade against the stored candles and test alternatives:
  - wider stop (e.g. +25%, +50%, structure-based stop) → would price have reached the target?
  - later entry (wait for a pullback / next candle close)
  - earlier exit / partial at 1R, trailing stop, breakeven after 1R
  - report: "X of Y losses would have been winners with rule Z", plus the cost of that rule on the winners (so it isn't cherry-picked).
- **Coach chat:** ask questions about your own data ("why do I lose on Mondays?"), answered from the stats above.

Needs first: trades with stop/target and entry/exit timestamps (backtest trades already have them), candles stored per trade, a backend so the AI key stays on the server.

## Plan to go online (multi-user, login)

1. **Accounts + database**: Supabase (Postgres + Auth). Tables: trades, notes, sessions, each row owned by a user, protected by row-level security. Replace `src/lib/store.js` (localStorage) with Supabase calls; one-click import of existing localStorage data.
2. **Login UI**: email + password and/or magic link, password reset; every page behind login.
3. **API protection**: `/api/*` verifies the Supabase session token; per-user limits on paid data downloads.
4. **Hosting**: Node app (`npm run build && npm start`) behind a reverse proxy with HTTPS, on Luigi's own server (or a Hostpoint Managed Flex Server M+, the Hostpoint product that supports Node.js). Domain from Hostpoint pointed at it via DNS.
5. **Deploy pipeline**: push to GitHub → server pulls, builds, restarts.
6. **Market-data licensing check** before letting other users see CME data (see README / chat notes).

## Trading/backtest improvements (from earlier)

- Limit and stop entry orders, partial exits, drag stop/target on the chart
- Indicators: VWAP, EMAs, prior-day high/low/close, session levels; drawing tools
- Journal: R-multiples, mistake/emotion tags, screenshots, playbooks
- Analytics: date-range filters everywhere, drawdown, live vs. backtest comparison
- More markets: stocks (Alpaca), crypto (Binance), forex (OANDA)
