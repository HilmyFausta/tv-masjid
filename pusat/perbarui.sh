#!/bin/sh
# Dijalankan cron di server pusat: ikuti cabang rilis (hanya commit yang lulus tes), mulai ulang server bila berubah.
set -e
cd "$(dirname "$0")/.."
git fetch -q origin rilis
[ "$(git rev-parse HEAD)" = "$(git rev-parse FETCH_HEAD)" ] && exit 0
git checkout -q -f -B rilis FETCH_HEAD
docker run --rm -u 1000:1000 -e HOME=/tmp -v "$PWD":/app -w /app node:24-alpine npm ci --omit=dev --no-audit --no-fund >/dev/null
docker restart tv-masjid-server >/dev/null
echo "$(date '+%F %T') pusat diperbarui ke $(git log -1 --format=%h)"
