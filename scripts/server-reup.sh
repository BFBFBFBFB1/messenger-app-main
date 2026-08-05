#!/bin/bash
# Paste this on the VPS (in /opt/messenger) AFTER uploading a new archive,
# OR run from Windows: .\scripts\upload-and-deploy.ps1 -ServerIp "161.104.17.181"
set -e
cd /opt/messenger

docker rm -f messenger-frontend-1 2>/dev/null || true

if [ ! -f .env ]; then
  echo "JWT_SECRET_KEY=$(openssl rand -hex 32)" > .env
fi
set -a
# shellcheck disable=SC1091
. ./.env
set +a

docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.server.yml ps
echo "--- health ---"
curl -sS http://127.0.0.1:8000/health
echo
echo "--- caddy ---"
curl -sS -I http://127.0.0.1/ | head -n 8
