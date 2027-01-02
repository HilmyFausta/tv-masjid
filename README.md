# TV Masjid

> **Kode ini boleh dilihat, tetapi bukan untuk dipakai bebas.** Untuk memasangnya di masjid, mencoba, atau menjualnya, hubungi Hilmy dulu lewat WhatsApp [0856-0638-4739](https://wa.me/6285606384739). Tanpa aktivasi, layar hanya menampilkan kontak tersebut.
>
> Contoh layar dan cara membeli: **[tvmasjid.hilmy.web.id](https://tvmasjid.hilmy.web.id)**

Layar informasi masjid untuk TV atau monitor: jam, jadwal sholat, hitung mundur iqamah, slide, laporan kas, dan teks berjalan. Berjalan **tanpa internet** dan diatur dari HP.

![Layar TV dengan data contoh](docs/tv.png)

*Nama masjid dan angka pada gambar hanya contoh.*

<img src="docs/admin.png" alt="Panel admin di HP" width="300">

> **Status: versi awal.** Sudah berjalan di laptop, STB Android (X1-Prime-c, Android 9), dan STB Armbian (HG680P).

## Fitur

- Jadwal sholat dihitung di perangkat, untuk 514 kota/kabupaten di Indonesia
- Layar berganti otomatis: menjelang adzan, adzan, hitung mundur iqamah, dan layar tenang saat sholat
- Mode Jumat (khatib, imam, muadzin) dan durasi Tarawih selama Ramadan
- Tanggal Masehi dan Hijriah, dengan koreksi sampai 2 hari
- Slide tulisan, poster, laporan kas, rekening infaq, dan petugas Jumat
- Panel admin untuk HP: simpan otomatis, dilindungi PIN, cadangan ke satu file
- Menyesuaikan layar 4:3 dan 16:9, dari 1024×768 sampai 1920×1080

## Menjalankan

Hanya untuk yang sudah mendapat izin (lihat [LICENSE](LICENSE)). Layar terbuka setelah kodenya disetujui admin pusat; sekali aktif, tetap aktif walau tanpa internet.

Perlu [Node.js](https://nodejs.org) 20.11 atau lebih baru. Internet hanya diperlukan saat pemasangan.

```bash
git clone https://github.com/HilmyFausta/tv-masjid.git
cd tv-masjid
npm install
PUSAT=https://masjid.hilmy.web.id npm start
```

1. Buka `http://localhost:8080` di komputer yang tersambung ke TV, lalu tekan **F11**.
2. Pindai QR di layar dengan HP yang berada di jaringan Wi-Fi yang sama, atau buka alamat admin yang tertulis di terminal.
3. Isi nama masjid, kota, dan PIN.

Tekan **Ctrl + C** untuk berhenti. Pengaturan tetap tersimpan.

## Memasang di STB Armbian (Linux)

Untuk STB Amlogic yang sudah berisi Armbian/Debian arm64, tanpa desktop. Jalankan sebagai root:

```bash
curl -fsSL https://raw.githubusercontent.com/HilmyFausta/tv-masjid/main/stb/linux/pasang.sh | sh
```

Skrip memasang Node LTS, Chromium, dan cage (layar penuh tanpa desktop), lalu tiga layanan systemd: server, layar HDMI, dan pembaruan tiap jam. Port 8080 hanya dibuka untuk jaringan lokal dan Tailscale.

Di HG680P, `stb/linux/wifi.sh` mengompilasi driver WiFi bawaan (RTL8189FTV) dan menyalakan hotspot **TVMASJID-LAYAR** (sandi `1234567890`, bisa diganti lewat `HOTSPOT_SANDI`). Masjid tanpa internet: pengurus menyambungkan HP ke hotspot itu dan membuka pengaturan. Selama jam STB belum sah, jam langsung mengikuti HP tanpa PIN. Kalau kernel diganti, jalankan ulang `wifi.sh`.

## Pembaruan otomatis

Setiap push ke `main` diuji oleh GitHub Actions. Kalau lulus, cabang `rilis` maju ke commit itu. STB hanya menarik dari `rilis` (`stb/perbarui.sh`), menjalankan tes lagi di STB, dan kembali ke versi lama kalau gagal. Folder `data/` tidak pernah tersentuh.

## Memasang di STB Android

Diuji pada STB Android TV bekas (Android 9, 32-bit). Penerima TV digital DVB-T2 biasa tidak bisa dipakai karena tidak punya browser.

1. Aktifkan ADB jaringan di STB, lalu pasang dari laptop: [Termux](https://github.com/termux/termux-app/releases) dan Termux:Boot (versi GitHub), browser TV Bro, dan [Tailscale](https://tailscale.com/download) bila ingin diatur dari jauh.
2. Di Termux: `pkg install nodejs-lts openssh`, salin folder ini ke `~/masjid`, lalu salin `stb/mulai-masjid` ke `~/.termux/boot/` dan `chmod 700`.
3. Masukkan kunci SSH laptop ke `~/.ssh/authorized_keys` dan tambahkan `PasswordAuthentication no` di `$PREFIX/etc/ssh/sshd_config`.

Saat STB menyala, skrip itu menjalankan SSH (port 8022), server, dan layar penuh. Kalau layar TV tertutup lebih dari 3 menit (misalnya tertimpa launcher), layar dibuka lagi.

Tiga keadaan jaringan masjid:

| Masjid punya | Yang dilakukan | Alamat di QR layar |
|---|---|---|
| LAN | Colok kabel, selesai | Alamat LAN |
| WiFi saja | Sambungkan HP ke hotspot STB, buka admin → **WiFi masjid**, pilih nama dan isi sandi | Alamat di WiFi masjid; hotspot STB jadi cadangan |
| Tidak ada | HP disambungkan ke hotspot STB; jam mengikuti HP tanpa PIN | Alamat hotspot STB |

Sandi WiFi masjid disimpan di `data/wifi.json` dan tidak pernah ditampilkan lagi. Tanpa internet, STB tidak bisa diakses dari jauh dan tidak menerima pembaruan. Di STB Android, WiFi baru dipakai kalau kabel LAN dicabut.

Dari jauh (lewat Tailscale): `ssh -p 8022 <ip-tailscale>`, `adb connect <ip-tailscale>:5555`, atau buka `http://<ip-tailscale>:8080/admin`.

## Hotspot di STB Android (X1-Prime-c)

Firmware operator mematikan hotspot biasa (tethering). Sebagai gantinya dipakai **WiFi Direct**, yang tidak perlu root. Dari laptop (STB tersambung ADB):

```bash
cd stb/android/hotspot
SDK=/path/ke/android-sdk sh build.sh      # hasilkan hotspot.apk (butuh JDK + Android SDK)
adb install -r hotspot.apk
adb shell pm grant com.x1masjid.hotspot android.permission.ACCESS_FINE_LOCATION
adb shell settings put secure location_providers_allowed +gps   # agar daftar WiFi terbaca; jangan +network: Google mematikan lagi semuanya
adb shell am start -n com.x1masjid.hotspot/.MainActivity
```

STB lalu memancarkan hotspot `DIRECT-...` (nama dan sandi dibuat sistem, tampil di layar TV sebagai teks). HP yang tersambung bisa membuka pengaturan, tapi **tidak** dapat internet dari STB (perlu root). Aplikasi ikut menyala di `stb/mulai-masjid`.

## Menu admin

| Menu | Isi |
|---|---|
| Slide | Tulisan dan poster, urutan, lama tampil |
| Laporan kas | Uang masuk dan keluar, saldo dihitung otomatis |
| Teks berjalan | Tulisan di bagian bawah layar |
| Jadwal & iqamah | Jeda iqamah, lama sholat, koreksi jadwal dan Hijriah |
| Sholat Jumat | Nama petugas, lama khutbah dan sholat |
| Data masjid | Nama, alamat, logo, lokasi, rekening |
| Tampilan | Warna, bunyi bip, coba setiap layar |
| Cadangan & PIN | Simpan, pulihkan, ganti PIN, mulai dari awal |

## Pertanyaan umum

**Muncul "Jam perlu disamakan".** Jam perangkat belum bisa dipastikan, biasanya setelah listrik mati tanpa internet. Buka admin dari HP dan masuk dengan PIN; jam akan mengikuti HP.

**Lupa PIN.** Di perangkat yang menjalankan aplikasi:

```bash
node server.js --reset-pin
```

Lalu buka admin untuk membuat PIN baru. Pengaturan masjid tidak hilang.

**Ingin melihat tampilan pada jam tertentu.** Tambahkan waktu di alamatnya: `http://localhost:8080/?t=2026-12-25T11:30:00%2B07:00`

**Mengganti port atau folder data.** `PORT=3000 DATA_DIR=/lokasi/data npm start`

## Keakuratan jadwal

Parameter: Subuh 20°, Isya 18°, dan ihtiyat yang dicocokkan dengan jadwal Kemenag 2026 (diambil lewat API myQuran). Pada sampel 9 kota dari Banda Aceh sampai Jayapura, 90% waktu sama persis dan sisanya berselisih 1 menit.

Dari 508 kota/kabupaten yang bisa dibandingkan pada Desember 2026, 498 berselisih paling banyak 1 menit. Periksa jadwal dan pakai menu koreksi untuk daerah berikut:

- **Selisih 2–5 menit:** Pohuwato, Nias Utara, Empat Lawang, Konawe Kepulauan, Pegunungan Arfak, Puncak Jaya, Paniai, Puncak, Intan Jaya, Lanny Jaya
- **Tanpa data pembanding:** Toba, Padangsidimpuan, Ogan Komering, Kep. Siau Tagulandang Biaro, Pasangkayu, Kepulauan Tanimbar

Tanggal Hijriah memakai kriteria MABIMS (tinggi hilal 3°, elongasi 6,4°). Awal Ramadan, Syawal, dan Zulhijah tetap mengikuti sidang isbat, jadi koreksi jika berbeda. Aplikasi ini bukan produk resmi Kemenag.

## Keamanan

Aplikasi ini dibuat untuk jaringan lokal dan memakai HTTP biasa. Jangan membukanya langsung ke internet. Folder `data/` berisi pengaturan, gambar, dan PIN yang sudah di-hash; folder ini tidak ikut ke Git.

## Pengembangan

```bash
npm test
```

| Lokasi | Isi |
|---|---|
| `server.js` | Server, PIN, penyimpanan |
| `public/logika.js` | Jadwal, Hijriah, dan urutan layar |
| `public/config.js` | Nilai awal dan pemeriksaan data |
| `public/tv.*`, `public/admin.*` | Layar TV dan panel admin |
| `scripts/` | Pembuat data kota, tabel Hijriah, dan kalibrasi jadwal |
| `stb/mulai-masjid` | Skrip menyala otomatis di STB (Termux:Boot) |

## Kredit

- Koordinat kota: [cahyadsn/wilayah](https://github.com/cahyadsn/wilayah), © 2025 cahya dsn, lisensi MIT
- Perhitungan sholat: [adhan](https://github.com/batoulapps/adhan-js)
- Kode QR: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)
- Font: [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans)

## Lisensi

© 2026 HilmyFausta. Semua hak dilindungi, lihat [LICENSE](LICENSE). Pemakaian perlu izin: WhatsApp [0856-0638-4739](https://wa.me/6285606384739). Komponen pihak ketiga di atas tetap memakai lisensinya masing-masing.

## Server pusat (semua masjid lewat internet)

`https://masjid.hilmy.web.id` menghubungkan tiga peran:

| Peran | Masuk dengan | Bisa apa |
|---|---|---|
| Layar TV (STB) | Otomatis, disetujui sekali oleh admin pusat | Menampilkan jadwal |
| Pengurus masjid | Pindai QR di TV (atau ketik kode masjid), lalu PIN | Mengatur masjidnya sendiri |
| Admin pusat | `/pusat`, sandi | Semua masjid: layar asli, remote, terminal, pembaruan, ganti PIN |

STB yang menghubungi pusat (HTTPS keluar), jadi router masjid tidak perlu disetel. PIN diperiksa di STB, dan pengaturan masjid disimpan di STB, bukan di pusat. Masjid tetap jalan penuh saat internet atau server pusat mati; QR di TV otomatis kembali ke alamat WiFi masjid atau hotspot layar.

Alur kode: `jauh.js` (penghubung di STB), `kendali.js` (potret layar, tombol, perintah), `pusat/server.js` (penerus), `pusat/pusat.js` (dasbor). STB memakai pusat hanya bila `PUSAT` diisi (`tv-masjid.service`, `stb/mulai-masjid`).

Masjid tanpa internet: titipkan **Perbarui aplikasi** di dasbor, lalu minta pengurus menyalakan hotspot HP `TVMASJID` (sandi `1234567890`) 10 menit. STB menyambung sendiri dan menjalankan titipan.

### Memasang server pusat

```sh
git clone -b rilis https://github.com/HilmyFausta/tv-masjid.git ~/tv-masjid && cd ~/tv-masjid
docker run --rm -u 1000:1000 -e HOME=/tmp -v "$PWD":/app -w /app node:24-alpine npm ci --omit=dev
# pusat/cloudflared/ berisi config.yml dan kredensial tunnel (tidak ikut git)
cd pusat && mkdir -p data && docker compose up -d
docker exec tv-masjid-server node pusat/server.js --atur   # tautan membuat sandi admin pusat; juga untuk lupa sandi
```

Pembaruan otomatis lewat cron: `17 * * * * ~/tv-masjid/pusat/perbarui.sh >> ~/tv-masjid/pusat/data/perbarui.log 2>&1`

### STB Android: izin potret layar dan remote

Di Termux: `pkg install android-tools`, lalu `adb connect 127.0.0.1:5555`. Di TV muncul dialog; centang **Selalu izinkan** lalu OK. Cukup sekali per STB.
