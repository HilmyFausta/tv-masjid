#!/bin/sh
# WiFi STB Linux: driver RTL8189FTV (HG680P dll.) dan hotspot layar. Jalankan sebagai root. Aman diulang.
set -e
K=$(uname -r)
B=/lib/modules/$K/build

# 1. Driver: chip SDIO Realtek 024c:f179 tidak ada di kernel ophub, jadi dikompilasi di STB.
if grep -qs 0xf179 /sys/bus/sdio/devices/*/device && ! modinfo 8189fs >/dev/null 2>&1; then
  [ -d "$B" ] || { echo "header kernel $K tidak ada, driver WiFi dilewati"; exit 0; }
  apt-get install -y -qq --no-install-recommends build-essential bc >/dev/null
  # modpost di paket header ophub butuh glibc lebih baru dari Debian 12: buat ulang dengan glibc lokal
  if "$B/scripts/mod/modpost" 2>&1 | grep -q GLIBC_; then
    (cd "$B/scripts/mod" && gcc -O2 -I. -I../include -o modpost modpost.c file2alias.c sumversion.c symsearch.c)
  fi
  rm -rf /usr/src/rtl8189fs
  git clone -q --depth 1 -b rtl8189fs https://github.com/jwrdegoede/rtl8189ES_linux.git /usr/src/rtl8189fs
  echo "Mengompilasi driver WiFi (10-20 menit)..."
  # Kernel ophub dibuat GCC 14+; GCC 12 tak kenal -fmin-function-alignment, pakai padanannya -falign-functions
  make -C /usr/src/rtl8189fs -j4 ARCH=arm64 KSRC="$B" CONFIG_CC_HAS_MIN_FUNCTION_ALIGNMENT= > /tmp/wifi-build.log 2>&1
  mkdir -p "/lib/modules/$K/updates"
  cp /usr/src/rtl8189fs/8189fs.ko "/lib/modules/$K/updates/"
  depmod -a
  echo 8189fs > /etc/modules-load.d/8189fs.conf
  modprobe 8189fs
  sleep 5
fi

# 2. Hotspot layar di wlan1. 8189fs membuat wlan0 + wlan1; wlan0 tetap bebas menyambung ke WiFi masjid.
#    shortcut: sandi sama untuk semua STB dan tertulis di layar; ganti lewat HOTSPOT_SANDI bila perlu.
if ip link show wlan1 >/dev/null 2>&1 && ! nmcli -t -f NAME con | grep -qx LAYAR-AP; then
  SANDI=${HOTSPOT_SANDI:-1234567890}
  nmcli con add type wifi ifname wlan1 con-name LAYAR-AP ssid TVMASJID-LAYAR 802-11-wireless.mode ap 802-11-wireless.band bg \
    ipv4.method shared ipv4.addresses 10.42.0.1/24 ipv6.method disabled connection.autoconnect yes \
    wifi-sec.key-mgmt wpa-psk wifi-sec.psk "$SANDI" wifi-sec.proto rsn wifi-sec.pairwise ccmp wifi-sec.group ccmp >/dev/null
  printf 'LAYAR_SSID=TVMASJID-LAYAR\nLAYAR_SANDI=%s\n' "$SANDI" > /etc/default/tv-masjid
  chmod 640 /etc/default/tv-masjid
  nmcli con up LAYAR-AP >/dev/null || true
fi
if command -v ufw >/dev/null && ufw status | grep -q active && ip link show wlan1 >/dev/null 2>&1; then
  ufw allow in on wlan1 to any port 67 proto udp >/dev/null # DHCP untuk HP yang tersambung
  ufw allow in on wlan1 to any port 53 >/dev/null
  for o in eth0 wlan0; do ufw route allow in on wlan1 out on $o >/dev/null; done # internet lewat LAN / WiFi masjid, bila ada
fi
