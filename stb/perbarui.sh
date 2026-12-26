#!/bin/sh
# Tarik versi baru dari cabang rilis (hanya berisi commit yang lulus CI). Gagal tes: kembali ke versi lama.
# Linux: dijalankan timer systemd sebagai root. Termux: jalankan manual atau dari skrip boot.
set -e
cd "$(dirname "$0")/.."
CABANG=${CABANG:-rilis}
[ "$(id -u)" = 0 ] && [ -z "$PREFIX" ] && U="runuser -u masjid --" || U=
$U git fetch -q origin "$CABANG"
LAMA=$($U git rev-parse HEAD)
BARU=$($U git rev-parse FETCH_HEAD)
[ "$LAMA" = "$BARU" ] && exit 0
$U git checkout -q -f -B "$CABANG" "$BARU"
if ! { $U npm ci --omit=dev --no-audit --no-fund >/dev/null && $U node --test >/dev/null 2>&1; }; then
  echo "pembaruan $BARU gagal tes, kembali ke $LAMA"
  $U git checkout -q -f -B "$CABANG" "$LAMA"; $U npm ci --omit=dev --no-audit --no-fund >/dev/null
  exit 1
fi
echo "diperbarui $LAMA -> $BARU"
if [ -n "$PREFIX" ]; then pkill -f '^node server' || true # Termux: loop di skrip boot menyalakan lagi
else cp stb/linux/*.service stb/linux/*.timer /etc/systemd/system/; systemctl daemon-reload
  systemctl restart tv-masjid; systemctl restart tv-masjid-layar; fi
