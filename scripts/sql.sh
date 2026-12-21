#!/usr/bin/env bash
# Run a SQL file (or -c "sql") against the Tradebook database through the Supabase Management API.
# Works even though direct Postgres connections are blocked by the network restriction.
# Uses the access token of the logged-in Supabase CLI (macOS keychain) or $SUPABASE_ACCESS_TOKEN.
set -euo pipefail
REF="${SUPABASE_PROJECT_REF:-owbkhrdsucyexlvlrdca}"
TOKEN="${SUPABASE_ACCESS_TOKEN:-}"
if [ -z "$TOKEN" ]; then
  TOKEN=$(security find-generic-password -s "Supabase CLI" -w 2>/dev/null || true)
  case "$TOKEN" in go-keyring-base64:*) TOKEN=$(printf '%s' "${TOKEN#go-keyring-base64:}" | base64 -d);; esac
fi
[ -n "$TOKEN" ] || { echo "No Supabase token: run 'supabase login' or set SUPABASE_ACCESS_TOKEN" >&2; exit 1; }
if [ "${1:-}" = "-c" ]; then SQL="$2"; else SQL=$(cat "$1"); fi
BODY=$(SQL="$SQL" python3 -c 'import json,os; print(json.dumps({"query": os.environ["SQL"]}))')
curl -sS --fail-with-body -X POST "https://api.supabase.com/v1/projects/$REF/database/query" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d "$BODY"
echo
