# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately via GitHub:
**Security → Report a vulnerability** on this repository (private vulnerability reporting).
I'll confirm receipt within a few days.

## How the app is protected

- **Authentication:** Supabase Auth with email and password. Public sign-up is closed; visitors use
  the demo (`/demo`), which never talks to the backend. Passwords need 8+ characters with upper case,
  lower case and a digit; changing the password requires the current one. Optional two-factor login
  (TOTP authenticator app). Refresh tokens rotate; password-reset links only redirect to the app's
  own domain.
- **Two-factor is enforced in the database,** not just in the UI: once an account has an
  authenticator, restrictive row-level-security policies hide all of its rows from sessions that
  did not pass the second factor (`supabase/migrations/0005_mfa.sql`). The API applies the same rule.
- **Authorization:** every table has row-level security; users only see their own rows. The
  anonymous role has no table privileges at all; logged-in users only have select/insert/update/delete.
- **Limits:** size checks on every column and per-account row caps (`0003_limits.sql`).
- **API (Edge Function `api`):** verifies the login token on every request, only answers the app's
  own origins (CORS), validates symbols and dates, caps upload sizes and never returns internal errors.
- **Paid market data (Databento):** only for owner accounts, only with a two-factor session, with a
  per-request cost confirmation and a monthly budget booked in a ledger the browser cannot read or write.
- **Storage:** private bucket without policies (only the Edge Function can use it), JSON files up to 5 MB.
- **Database network:** direct Postgres connections from the internet are blocked and SSL is enforced.
  Migrations run through the Supabase Management API (`scripts/sql.sh`).
- **Browser:** strict Content-Security-Policy, HSTS, no framing, no inline scripts (`public/_headers`).
  React escapes all user content; CSV exports neutralise spreadsheet formulas.
- **Repository:** secret scanning with push protection, Dependabot, `main` cannot be deleted or
  force-pushed, workflow tokens are read-only.
- **Secrets:** nothing secret is in this repository. The Supabase URL and *publishable* key in
  `src/config.js` are public by design. API keys live in Supabase Edge Function secrets.
