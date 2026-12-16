#!/usr/bin/env bash
# Deploy Tradebook to hl1: copy the code over SSH, then rebuild and restart the containers.
# Usage: npm run deploy        (or: HOST=otherhost npm run deploy)
set -euo pipefail

HOST="${HOST:-hl1}"
DIR="${DIR:-tradebook}"
cd "$(dirname "$0")/.."

echo "→ Copying code to $HOST:~/$DIR"
rsync -az --delete \
  --exclude node_modules --exclude dist --exclude data --exclude .git \
  --exclude .env --exclude .tunnel.env --exclude .DS_Store \
  ./ "$HOST:$DIR/"

echo "→ Building and restarting on $HOST"
ssh "$HOST" "cd $DIR && test -f .env || { echo 'Missing ~/$DIR/.env on the server (see .env.example)'; exit 1; } \
  && mkdir -p data && chmod 777 data \
  && if [ -f .tunnel.env ]; then docker compose up -d --build --remove-orphans; \
     else echo '  (no .tunnel.env yet: starting the app without the Cloudflare tunnel)'; docker compose up -d --build app; fi \
  && docker image prune -f >/dev/null \
  && sleep 3 && curl -fsS http://127.0.0.1:8787/api/health && echo ' ← app is healthy'"
