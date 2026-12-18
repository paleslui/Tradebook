# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately via GitHub:
**Security → Report a vulnerability** on this repository (private vulnerability reporting).
I'll confirm receipt within a few days.

## How the app is protected

- **Authentication:** Supabase Auth (email + password, email confirmation, refresh-token rotation).
  Passwords need 8+ characters with upper case, lower case and a digit. Changing the password
  requires the current one.
- **Authorization:** every table (`trades`, `notes`, `sessions`) has row-level security; users can
  only read and write their own rows. The anonymous role has no access.
- **Limits:** size checks on every column and per-account row caps (`supabase/migrations/0003_limits.sql`).
- **API:** the Edge Function `api` validates the login token on every request, only accepts calls
  from the app's own origins (CORS), validates symbols and dates, and caps upload sizes.
  Paid data sources (Databento) are restricted to the owner account.
- **Candle cache:** private Storage bucket without policies; only the Edge Function (service role)
  can read or write it.
- **Browser:** strict Content-Security-Policy, HSTS, no framing, no inline scripts
  (`public/_headers`). React escapes all user content; CSV exports neutralise spreadsheet formulas.
- **Secrets:** nothing secret is in this repository. The Supabase URL and *publishable* key in
  `src/config.js` are public by design (they ship to every browser). API keys live in Supabase
  Edge Function secrets.
