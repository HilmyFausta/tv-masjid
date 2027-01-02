// Server TV Masjid. Jalan di STB, tanpa internet. Data ada di folder data/ (atau DATA_DIR).
import http from 'node:http'
import { readFileSync, renameSync, mkdirSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { networkInterfaces, uptime } from 'node:os'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { setDefaultResultOrder } from 'node:dns'
import { bersihkan, gambarDipakai, AWAL } from './public/config.js'
import * as wifiLinux from './wifi.js'
import { simpan, bacaJson, buatHash, cocokHash, Galat, badan, badanJson, fileHalaman, kirimFile, kirimGalat, kirimJson, pembatas } from './bantuan.js'
import { hubungkan } from './jauh.js'
import { perangkat } from './kendali.js'

const PORT = Number(process.env.PORT ?? 8080)
const DATA = process.env.DATA_DIR ?? join(import.meta.dirname, 'data')
const GAMBAR = join(DATA, 'gambar'), F_CONFIG = join(DATA, 'config.json'), F_PIN = join(DATA, 'pin.json'), F_JAM = join(DATA, 'jam.json'), F_WIFI = join(DATA, 'wifi.json')
mkdirSync(GAMBAR, { recursive: true })

if (process.argv.includes('--reset-pin')) {
  rmSync(F_PIN, { force: true })
  console.log('PIN dihapus. Buka halaman admin untuk membuat PIN baru. Pengaturan masjid tidak berubah.')
  process.exit()
}

let config = bacaJson(F_CONFIG)
if (!config && existsSync(F_CONFIG)) {
  renameSync(F_CONFIG, `${F_CONFIG}.rusak-${Date.now()}`)
  console.error('config.json rusak, disisihkan. Memakai nilai awal.')
}
config = bersihkan(config ?? AWAL)

// --- Jam. STB tanpa baterai jam bisa salah setelah listrik mati, jadi jam baru dipercaya setelah NTP atau disamakan dari HP.
const BOOT = (() => { try { return readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim() } catch { return String(process.pid) } })()
const jamTersimpan = bacaJson(F_JAM)
// Jam benar saat STB mulai menyala. Dihitung dari lama menyala, bukan Date.now(): jam sistem bisa melompat saat dibetulkan NTP, lalu selisihnya terhitung dua kali.
const hidup = () => uptime() * 1000
let jamNyala = jamTersimpan?.boot === BOOT ? jamTersimpan.jamNyala ?? null : null
function aturJam(baru) {
  const beda = jamNyala === null || Math.abs(baru - jamNyala) > 2000
  jamNyala = baru
  if (beda) simpan(F_JAM, JSON.stringify({ boot: BOOT, jamNyala })) // jarang menulis, supaya memori STB awet
}
const cekNtp = () => execFile('timedatectl', ['show', '-p', 'NTPSynchronized', '--value'], (e, out) => {
  // Hasil NTP ikut disimpan: statusnya kembali 'no' beberapa jam setelah internet mati, padahal jamnya masih benar
  if (!e && out.trim() === 'yes') aturJam(Date.now() - hidup())
  else jamInternet() // Termux tak punya timedatectl; sebagian jaringan memblokir NTP
})
// Banyak jaringan rumah/hotspot memberi alamat IPv6 tapi tidak meneruskannya; fetch lalu menggantung sampai timeout.
setDefaultResultOrder('ipv4first')
// Ambil jam dari header Date server internet. Pakai HTTP biasa: HTTPS gagal kalau jam STB sangat salah.
async function jamInternet() {
  try {
    const t0 = hidup()
    const r = await fetch('http://connectivitycheck.gstatic.com/generate_204', { method: 'HEAD', signal: AbortSignal.timeout(5000) })
    const tgl = Date.parse(r.headers.get('date'))
    if (!(tgl > Date.UTC(2026, 0, 1))) return
    const baru = Math.round(tgl + 500 - (t0 + hidup()) / 2) // header Date dibulatkan ke detik
    if (jamNyala === null || Math.abs(baru - jamNyala) > 2000) aturJam(baru)
  } catch {} // tanpa internet: tetap pakai jam dari HP
}
cekNtp()
setInterval(cekNtp, 30000).unref()
const sekarang = () => jamNyala === null ? Date.now() : Math.round(jamNyala + hidup())

// --- PIN & sesi
const sesi = new Set()
// Pembatas terpisah: tebakan dari internet tidak boleh mengunci pengurus yang ada di masjid
const batas = { lokal: pembatas(), pusat: pembatas() }
function pasangPin(pin) {
  simpan(F_PIN, JSON.stringify(buatHash(pin)))
  sesi.clear()
}
const pinSah = p => typeof p === 'string' && /^\d{4,12}$/.test(p)
// Permintaan yang diteruskan server pusat membawa token acak ini; dari jaringan lokal tidak ada yang tahu isinya
const TOKEN = randomBytes(24).toString('hex')
const lewatPusat = req => req.headers['x-pusat'] === TOKEN
const utama = req => lewatPusat(req) && req.headers['x-utama'] === '1' // admin besar, tanpa PIN
const masuk = req => utama(req) || sesi.has(/(?:^|;\s*)sesi=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1])
function beriSesi(res) {
  const id = randomBytes(24).toString('hex')
  sesi.add(id)
  res.setHeader('Set-Cookie', `sesi=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`)
}

// --- Alamat halaman admin
// Dua alamat: jaringan masjid (LAN/WiFi, dipakai bila ada) dan hotspot STB (192.168.49.x WiFi Direct, 10.42.0.x AP Linux)
function alamatAdmin() {
  // Lewati antarmuka virtual (docker0 172.17.x tetap ada walau kabel/WiFi putus)
  const ip = Object.entries(networkInterfaces()).filter(([n]) => !/^(docker|br-|veth|virbr|lxc)/.test(n))
    .sort(([a], [b]) => b.startsWith('wl') - a.startsWith('wl')) // HP pengurus ada di WiFi, jadi dahulukan WiFi daripada LAN
    .flatMap(([n, a]) => a.map(i => ({ ...i, wifi: n.startsWith('wl') })))
    .filter(i => i.family === 'IPv4' && !i.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(i.address))
  const hotspotIp = i => /^(192\.168\.49\.|10\.42\.0\.)/.test(i.address)
  const url = i => i ? `http://${i.address}:${PORT}/admin` : null // null: tidak ada jaringan, QR tidak berguna
  const masjid = ip.find(i => !hotspotIp(i)), hotspot = url(ip.find(hotspotIp))
  const lokal = url(masjid) ?? hotspot
  // Lewat internet bila bisa: HP pengurus tidak perlu satu jaringan dengan layar
  if (pusat?.tersambung && pusat.sah) return { admin: `${pusat.url}/m/${pusat.id}/admin`, adminLokal: lokal, adminHotspot: hotspot, jaringan: 'internet' }
  return { admin: lokal, adminLokal: lokal, adminHotspot: hotspot, jaringan: masjid ? (masjid.wifi && wifiMasjid?.ssid) || 'masjid' : null }
}
function hapusGambarTakTerpakai() {
  const pakai = new Set(gambarDipakai(config))
  for (const f of readdirSync(GAMBAR)) {
    // Beri waktu 1 jam: gambar bisa baru diunggah dan belum disimpan ke slide
    if (!pakai.has(f) && Date.now() - statSync(join(GAMBAR, f)).mtimeMs > 3600000) rmSync(join(GAMBAR, f))
  }
}
function simpanConfig(baru) {
  const c = { ...bersihkan(baru), rev: config.rev + 1 }
  simpan(F_CONFIG, JSON.stringify(c, null, 1))
  config = c
  hapusGambarTakTerpakai()
}

let pusat = null // sambungan ke server pusat, lihat jauh.js
const kabar = () => ({
  ...perangkat(), nama: config.nama, kota: config.lokasi.nama, alamat: config.alamat, tata: config.tata, tema: config.tema, siap: existsSync(F_PIN),
  jamSah: jamNyala !== null, jam: sekarang(), layar: layarTerakhir ? Math.round((Date.now() - layarTerakhir) / 1000) : null, wifi: wifiMasjid?.ssid ?? ''
})
let uji = null
let layarTerakhir = 0 // kapan halaman TV terakhir bertanya; dipakai penjaga di skrip boot STB
let wifiLokal = null // {ssid,sandi} hotspot WiFi Direct, dilaporkan aplikasi Android di STB
// WiFi masjid {ssid,sandi,versi}. Sandinya di file sendiri: config.json bisa dibaca siapa saja di jaringan.
let wifiMasjid = bacaJson(F_WIFI)
let wifiAndroid = null, wifiDiminta = 0, wifiGalat = null
const LINUX = process.env.WIFI_ATUR === '1' // diisi tv-masjid.service; tanpa ini WiFi laptop pengembang tidak disentuh

const FASE = ['NORMAL', 'PRA', 'ADZAN', 'IQAMAH', 'SHOLAT', 'JUMAT']

const api = {
  'GET /api/status': req => (req.url.includes('tv=1') && !lewatPusat(req) && (layarTerakhir = Date.now()), {
    now: sekarang(), jamSah: jamNyala !== null, siap: existsSync(F_PIN), rev: config.rev, masuk: masuk(req),
    uji: uji && uji.sampai > Date.now() ? uji.fase : null, ...alamatAdmin(), nyala: process.uptime(),
    aktif: !!pusat?.aktif, kode: pusat?.id ?? null, pusat: pusat ? { tersambung: pusat.tersambung, sah: pusat.sah, alamat: pusat.url } : null, pengumuman: pusat?.pengumuman ?? '',
    wifi: lewatPusat(req) && !masuk(req) ? null : process.env.LAYAR_SSID ? { ssid: process.env.LAYAR_SSID, sandi: process.env.LAYAR_SANDI } : wifiLokal, // hotspot STB sendiri (Linux: env; Android: dari aplikasi WiFi Direct)
    layar: layarTerakhir ? Math.round((Date.now() - layarTerakhir) / 1000) : null
  }),
  'GET /api/config': () => config,
  // Aplikasi hotspot WiFi Direct di STB Android melaporkan nama & sandi WiFi-nya. Hanya dari localhost.
  'POST /api/wifi-lokal': async req => {
    if (lewatPusat(req) || !/^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress)) throw new Galat(403, 'Hanya dari perangkat ini')
    const { ssid, sandi, tersambung, daftar } = await badanJson(req)
    wifiLokal = ssid ? { ssid: String(ssid), sandi: String(sandi ?? '') } : null
    wifiAndroid = { tersambung: String(tersambung ?? ''), daftar: Array.isArray(daftar) ? daftar.map(String) : [], pada: Date.now() }
    // Jawaban = perintah untuk aplikasi. pindai hanya saat halaman WiFi terbuka, karena memindai mengganggu hotspot.
    return { masjid: wifiMasjid, pindai: Date.now() - wifiDiminta < 30000 }
  },
  // Jam belum sah (listrik padam, tanpa internet): HP yang membuka halaman admin menyamakan jam tanpa PIN.
  // Setelah sah, jam hanya bisa diubah pengurus yang sudah masuk (POST /api/jam).
  'POST /api/jam-awal': req => {
    if (jamNyala !== null) throw new Galat(403, 'Jam sudah benar')
    return setelJam(req)
  },
  'POST /api/mulai': async (req, res) => {
    const b = await badanJson(req)
    if (existsSync(F_PIN)) throw new Galat(403, 'Masjid ini sudah diatur. Silakan masuk dengan PIN.')
    if (!pinSah(b.pin)) throw new Galat(400, 'PIN harus 4 sampai 12 angka')
    if (b.config) simpanConfig({ ...config, ...b.config })
    pasangPin(b.pin)
    beriSesi(res)
    return { ok: true }
  },
  'POST /api/masuk': async (req, res) => {
    const { pin } = await badanJson(req)
    const b = batas[lewatPusat(req) ? 'pusat' : 'lokal']
    b.cek()
    const p = bacaJson(F_PIN)
    if (!p || !pinSah(pin) || !cocokHash(pin, p)) {
      b.salah()
      throw new Galat(401, 'PIN salah')
    }
    b.benar()
    beriSesi(res)
    return { ok: true }
  }
}
async function setelJam(req) {
  if (lewatPusat(req)) return { ok: true } // ada internet: jam STB sudah diambil dari sana, jam HP bisa saja melenceng
  const { now } = await badanJson(req)
  if (!(now > Date.UTC(2026, 0, 1) && now < Date.UTC(2100, 0, 1))) throw new Galat(400, 'Jam HP tidak masuk akal')
  aturJam(now - hidup())
  return { ok: true }
}
const apiAdmin = {
  'PUT /api/config': async req => {
    const baru = await badanJson(req)
    if (baru.rev !== config.rev) throw new Galat(409, 'Pengaturan baru saja diubah dari HP lain')
    simpanConfig(baru)
    return config
  },
  'POST /api/gambar': async req => {
    const b = await badan(req, 6e6)
    const jenis = b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png' : null
    if (!jenis) throw new Galat(400, 'File harus berupa gambar')
    const nama = `${randomBytes(8).toString('hex')}.${jenis}`
    simpan(join(GAMBAR, nama), b)
    return { nama }
  },
  'POST /api/jam': setelJam,
  'GET /api/wifi': async () => {
    wifiDiminta = Date.now()
    const dasar = { bisa: true, ssid: wifiMasjid?.ssid ?? '', galat: wifiGalat }
    if (LINUX) {
      try { return { ...dasar, tersambung: await wifiLinux.tersambung(), daftar: await wifiLinux.daftar() } } catch { return { bisa: false } } // STB tanpa WiFi
    }
    if (!wifiAndroid || Date.now() - wifiAndroid.pada > 60000) return { bisa: false }
    return { ...dasar, tersambung: !!wifiMasjid?.ssid && wifiAndroid.tersambung === wifiMasjid.ssid, daftar: wifiAndroid.daftar }
  },
  'POST /api/wifi': async req => {
    const { ssid, sandi = '' } = await badanJson(req)
    if (typeof ssid !== 'string' || typeof sandi !== 'string' || Buffer.byteLength(ssid) > 32 || /[\0-\x1f]/.test(ssid + sandi)) throw new Galat(400, 'Nama WiFi tidak sah')
    if (ssid && sandi && !/^[\x20-\x7e]{8,63}$/.test(sandi)) throw new Galat(400, 'Sandi WiFi harus 8 sampai 63 karakter')
    wifiMasjid = { ssid, sandi: ssid && sandi, versi: Date.now() } // ssid kosong: lupakan WiFi
    simpan(F_WIFI, JSON.stringify(wifiMasjid), 0o600)
    wifiGalat = null
    if (LINUX) {
      const versi = wifiMasjid.versi
      wifiLinux.pasang(ssid ? wifiMasjid : null).catch(e => {
        console.error('WiFi masjid:', e.message)
        if (wifiMasjid.versi === versi) wifiGalat = /secrets|802-11-wireless-security/i.test(e.message) ? 'Sandi WiFi salah' : 'WiFi belum terjangkau. Layar akan terus mencoba.'
      })
    }
    return { ok: true }
  },
  'POST /api/uji': async req => {
    const { fase } = await badanJson(req)
    if (!FASE.includes(fase)) throw new Galat(400, 'Tampilan tidak dikenal')
    uji = { fase, sampai: Date.now() + 30000 }
    return { ok: true }
  },
  'POST /api/pin': async (req, res) => {
    const { pin } = await badanJson(req)
    if (!pinSah(pin)) throw new Galat(400, 'PIN harus 4 sampai 12 angka')
    pasangPin(pin)
    beriSesi(res)
    return { ok: true }
  }
}

export const tutupPusat = () => pusat?.tutup()
export const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://x')
    const rute = `${req.method} ${pathname}`
    if (pathname.startsWith('/api/')) {
      if (apiAdmin[rute] && !masuk(req)) throw new Galat(401, 'Silakan masuk dulu')
      const fn = api[rute] ?? apiAdmin[rute]
      if (!fn) throw new Galat(404, 'Tidak ditemukan')
      const hasil = await fn(req, res)
      return kirimJson(res, hasil)
    }
    if (req.method !== 'GET') throw new Galat(405, 'Tidak didukung')
    const gambar = /^\/gambar\/([a-f0-9]{16}\.(?:jpg|png))$/.exec(pathname)
    if (gambar) return kirimFile(res, join(GAMBAR, gambar[1]))
    return kirimFile(res, fileHalaman(pathname))
  } catch (e) { kirimGalat(res, e, 'Terjadi kesalahan di perangkat') }
})
server.listen(PORT, () => {
  console.log(`TV    : http://localhost:${server.address().port}/\nAdmin : ${alamatAdmin().admin ?? 'belum ada jaringan'}`)
  // Hanya di STB (diisi tv-masjid.service / stb/mulai-masjid), supaya laptop pengembang tidak ikut terdaftar
  if (process.env.PUSAT) pusat = hubungkan({ url: process.env.PUSAT, port: server.address().port, data: DATA, token: TOKEN, kabar })
})
