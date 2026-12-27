#!/bin/sh
# Pasang TV Masjid di STB Armbian/Debian arm64 (jalankan sebagai root). Aman diulang.
set -e
D=/opt/tv-masjid
REPO=${REPO:-https://github.com/HilmyFausta/tv-masjid.git}

apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends cage xwayland grim chromium fonts-noto-core dnsmasq-base git curl xz-utils ca-certificates python3

if ! node -e 'process.exit(+process.versions.node.split(".")[0] < 20)' 2>/dev/null; then
  V=$(curl -s https://nodejs.org/dist/index.json | python3 -c 'import json,sys;print(next(r["version"] for r in json.load(sys.stdin) if r["lts"]))')
  F=node-$V-linux-arm64.tar.xz
  cd /tmp && curl -sO https://nodejs.org/dist/$V/$F
  curl -s https://nodejs.org/dist/$V/SHASUMS256.txt | grep " $F\$" | sha256sum -c
  rm -rf /opt/node && mkdir /opt/node && tar -xJf $F -C /opt/node --strip-components=1 && rm $F
  ln -sf /opt/node/bin/node /opt/node/bin/npm /usr/local/bin/
fi

id masjid >/dev/null 2>&1 || useradd -m -s /usr/sbin/nologin masjid
usermod -aG video,render,input,systemd-journal masjid # journal: catatan server terbaca dari pusat
[ -d $D/.git ] || git clone -q -b rilis "$REPO" $D 2>/dev/null || git clone -q "$REPO" $D
chown -R masjid:masjid $D
cd $D && runuser -u masjid -- npm ci --omit=dev --no-audit --no-fund

# Kiosk: jangan tawarkan terjemahan, jangan simpan sandi
mkdir -p /etc/chromium/policies/managed
echo '{"TranslateEnabled": false, "PasswordManagerEnabled": false}' > /etc/chromium/policies/managed/tv-masjid.json

# Hotspot HP pengurus untuk masjid tanpa internet: STB menyambung sendiri begitu hotspot bernama ini menyala
if ! nmcli -t -f NAME con | grep -qx TVMASJID; then
  nmcli con add type wifi con-name TVMASJID ssid "${WIFI_SSID:-TVMASJID}" wifi-sec.key-mgmt wpa-psk wifi-sec.psk "${WIFI_PASS:-1234567890}" \
    connection.autoconnect yes connection.autoconnect-retries 0 >/dev/null || true
fi

sh stb/linux/wifi.sh

cp stb/linux/*.service stb/linux/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl disable --now getty@tty1 2>/dev/null || true
systemctl enable --now tv-masjid tv-masjid-layar tv-masjid-perbarui.timer
systemctl restart tv-masjid # baca ulang /etc/default/tv-masjid

if command -v ufw >/dev/null && ufw status | grep -q active; then
  for n in 192.168.0.0/16 10.0.0.0/8 172.16.0.0/12; do ufw allow from $n to any port 8080 proto tcp >/dev/null; done
  ufw allow in on tailscale0 to any port 8080 proto tcp >/dev/null
fi
echo "Selesai. Admin: http://$(hostname -I | cut -d' ' -f1):8080/admin"
