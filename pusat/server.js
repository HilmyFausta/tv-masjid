// Server pusat TV Masjid. Tidak menyimpan pengaturan masjid: hanya daftar STB, lalu meneruskan permintaan ke STB yang tepat.
import http from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { simpan, bacaJson, buatHash, cocokHash, Galat, badan, badanJson, fileHalaman, kirimFile, kirimGalat, kirimJson, pembatas } from '../bantuan.js'

const PORT = Number(process.env.PORT_PUSAT ?? 8088)
const DATA = process.env.DATA_PUSAT ?? join(import.meta.dirname, 'data')
const ALAMAT = process.env.ALAMAT_PUSAT ?? 'https://masjid.hilmy.web.id'
const AKAR = join(import.meta.dirname, '..')
const F = join(DATA, 'pusat.json')
const MAKS_MENUNGGU = 50 // STB belum disetujui; membatasi pendaftaran iseng
mkdirSync(DATA, { recursive: true })

const sha = t => createHash('sha256').update(t).digest('hex')
const sama = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const db = { utama: null, atur: null, sesi: {}, masjid: {}, pengumuman: '', ...bacaJson(F) }
const tulis = () => simpan(F, JSON.stringify(db, null, 1), 0o600)
let timerTulis
const tulisNanti = () => { timerTulis ??= setTimeout(() => { timerTulis = null; tulis() }, 5000) }

// Sandi admin besar dibuat lewat tautan sekali pakai (juga untuk lupa sandi): node pusat/server.js --atur
if (process.argv.includes('--atur')) {
  const kunci = randomBytes(24).toString('hex')
  simpan(join(DATA, 'atur.json'), JSON.stringify({ hash: sha(kunci), sampai: Date.now() + 86400000 }), 0o600)
  console.log(`Buka sekali dalam 24 jam untuk membuat sandi admin besar:\n${ALAMAT}/pusat#atur=${kunci}`)
  process.exit()
}
// Versi kode di server ini, untuk menandai STB yang tertinggal
const versi = (() => {
  try {
    const kepala = readFileSync(join(AKAR, '.git/HEAD'), 'utf8').trim()
    if (!kepala.startsWith('ref: ')) return kepala.slice(0, 7)
    const ref = kepala.slice(5)
    try { return readFileSync(join(AKAR, '.git', ref), 'utf8').slice(0, 7) } catch { return readFileSync(join(AKAR, '.git/packed-refs'), 'utf8').split('\n').find(b => b.endsWith(' ' + ref))?.slice(0, 7) ?? '' }
  } catch { return '' }
})()

// --- STB
const aliran = new Map() // id -> res yang sedang terbuka
const menunggu = new Map() // nomor permintaan -> { id, selesai }
let nomor = 0
const daring = id => aliran.has(id)
const tulisAliran = (res, p) => res.write(`data: ${JSON.stringify(p)}\n\n`)
const kirimSah = id => aliran.has(id) && tulisAliran(aliran.get(id), { t: 'sah', sah: !!db.masjid[id]?.sah, pengumuman: db.pengumuman })
function catat(id, apa) {
  const m = db.masjid[id]
  m.riwayat = [{ pada: Date.now(), apa }, ...(m.riwayat ?? [])].slice(0, 60)
  tulisNanti()
}
function mintaStb(id, pesan, batas) {
  const res = aliran.get(id)
  if (!res) throw new Galat(503, 'Layar masjid ini sedang tidak tersambung ke internet.')
  const no = `${++nomor}-${randomBytes(6).toString('hex')}`
  return new Promise((ok, gagal) => {
    const timer = setTimeout(() => { menunggu.delete(no); gagal(new Galat(503, 'Layar masjid tidak menjawab. Coba lagi sebentar.')) }, batas)
    menunggu.set(no, { id, selesai: h => { clearTimeout(timer); menunggu.delete(no); ok(h) } })
    tulisAliran(res, { ...pesan, no })
  })
}
function kenaliStb(req, daftar) {
  const [, id, kunci] = /^Bearer ([A-HJ-NP-Z2-9]{8})\.([a-f0-9]{64})$/.exec(req.headers.authorization ?? '') ?? []
  if (!id) throw new Galat(401, 'STB tidak dikenal')
  if (!Object.hasOwn(db.masjid, id)) {
    if (!daftar) throw new Galat(401, 'STB tidak dikenal')
    if (Object.values(db.masjid).filter(m => !m.sah).length >= MAKS_MENUNGGU) throw new Galat(429, 'Antrean pendaftaran penuh')
    db.masjid[id] = { hash: sha(kunci), sah: false, dibuat: Date.now(), kabar: {}, catatan: '', kontak: '', antre: [], riwayat: [] }
  }
  if (!sama(db.masjid[id].hash, sha(kunci))) throw new Galat(401, 'STB tidak dikenal')
  return id
}
async function terimaKabar(id, req) {
  db.masjid[id].kabar = await badanJson(req, 2e4)
  db.masjid[id].terakhir = Date.now()
  tulisNanti()
}
async function stb(req, res, pathname) {
  if (req.method !== 'POST') throw new Galat(405, 'Tidak didukung')
  if (pathname === '/stb/aliran') {
    const id = kenaliStb(req, true)
    await terimaKabar(id, req)
    const lama = aliran.get(id)
    aliran.set(id, res)
    lama?.end() // sambungan baru menggantikan yang lama
    if (!lama) catat(id, 'Tersambung')
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
    kirimSah(id)
    const denyut = setInterval(() => {
      if (Date.now() - db.masjid[id]?.terakhir > 100000) return res.destroy() // kabar tiap 30 detik berhenti: anggap putus
      tulisAliran(res, { t: 'denyut' })
    }, 20000)
    res.on('close', () => {
      clearInterval(denyut)
      if (aliran.get(id) !== res) return
      aliran.delete(id)
      if (db.masjid[id]) catat(id, 'Terputus')
    })
    // Perintah yang dititipkan saat layar sedang tidak ada internet
    const antre = db.masjid[id].antre
    if (db.masjid[id].sah && antre.length) {
      db.masjid[id].antre = []
      for (const nama of antre) mintaStb(id, { t: 'aksi', nama }, 60000).then(() => catat(id, `Titipan "${nama}" dijalankan`), () => { db.masjid[id]?.antre.push(nama); tulisNanti() })
    }
    return
  }
  const id = kenaliStb(req, false)
  if (pathname === '/stb/kabar') {
    await terimaKabar(id, req)
    return kirimJson(res, { ok: true })
  }
  const no = /^\/stb\/balas\/([\w-]+)$/.exec(pathname)?.[1]
  const m = menunggu.get(no)
  if (!m || m.id !== id) throw new Galat(404, 'Tidak ada yang menunggu')
  m.selesai({ status: Number(req.headers['x-status']) || 500, tipe: String(req.headers['x-tipe'] ?? ''), kue: req.headers['x-kue'], isi: await badan(req, 2e7) })
  kirimJson(res, { ok: true })
}

// --- Admin besar
const kue = (req, nama) => new RegExp(`(?:^|;\\s*)${nama}=([a-f0-9]+)`).exec(req.headers.cookie ?? '')?.[1]
const aman = ALAMAT.startsWith('https') ? '; Secure' : ''
const HARI30 = 2592000
function utama(req) {
  const s = kue(req, 'utama')
  return !!s && db.sesi[sha(s)] > Date.now()
}
function beriSesi(res) {
  const s = randomBytes(24).toString('hex')
  for (const [k, sampai] of Object.entries(db.sesi)) if (sampai < Date.now()) delete db.sesi[k]
  db.sesi[sha(s)] = Date.now() + HARI30 * 1000
  tulis()
  res.setHeader('Set-Cookie', `utama=${s}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${HARI30}${aman}`)
}
// Per alamat IP dan masjid. shortcut: hilang saat server dimulai ulang; STB punya pembatasnya sendiri.
const batasKode = new Map()
const alamatIp = req => req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress
function batasUntuk(kunci) {
  if (batasKode.size > 5000) batasKode.clear()
  if (!batasKode.has(kunci)) batasKode.set(kunci, pembatas())
  return batasKode.get(kunci)
}
const cariMasjid = id => { if (!Object.hasOwn(db.masjid, id)) throw new Galat(404, 'Masjid tidak ditemukan'); return db.masjid[id] }
const ringkas = (id, m) => ({ id, daring: daring(id), sah: m.sah, dibuat: m.dibuat, terakhir: m.terakhir, kabar: m.kabar, catatan: m.catatan, kontak: m.kontak, antre: m.antre, riwayat: m.riwayat })
const TITIP = ['perbarui', 'nyala-ulang'] // boleh dititipkan untuk layar yang sedang tidak ada internet

const umum = {
  'POST /api/cari': async req => {
    const batas = batasUntuk('cari ' + alamatIp(req))
    batas.cek()
    const id = String((await badanJson(req)).kode ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (!Object.hasOwn(db.masjid, id)) { batas.salah(); throw new Galat(404, 'Kode masjid tidak ditemukan. Kodenya tampil di layar TV setelah STB dinyalakan ulang.') }
    batas.benar()
    return { id }
  },
  'GET /api/utama/saya': req => ({ masuk: utama(req) }),
  'POST /api/utama/atur': async (req, res) => {
    const { kunci, sandi } = await badanJson(req)
    const fa = join(DATA, 'atur.json'), a = bacaJson(fa)
    if (!a || a.sampai < Date.now() || typeof kunci !== 'string' || !sama(a.hash, sha(kunci))) throw new Galat(403, 'Tautan sudah dipakai atau kedaluwarsa')
    if (typeof sandi !== 'string' || sandi.length < 10 || sandi.length > 200) throw new Galat(400, 'Sandi minimal 10 karakter')
    simpan(fa, 'null', 0o600)
    db.utama = buatHash(sandi)
    db.sesi = {}
    beriSesi(res)
    return { ok: true }
  },
  'POST /api/utama/masuk': async (req, res) => {
    // Per IP, supaya orang lain tidak bisa mengunci admin besar dari luar
    const batas = batasUntuk('utama ' + alamatIp(req))
    batas.cek()
    const { sandi } = await badanJson(req)
    if (!db.utama || typeof sandi !== 'string' || sandi.length > 200 || !cocokHash(sandi, db.utama)) { batas.salah(); throw new Galat(401, 'Sandi salah') }
    batas.benar()
    beriSesi(res)
    return { ok: true }
  }
}
const khususUtama = {
  'POST /api/utama/keluar': (req, res) => {
    delete db.sesi[sha(kue(req, 'utama'))]
    tulis()
    res.setHeader('Set-Cookie', 'utama=; Path=/; Max-Age=0')
    return { ok: true }
  },
  'GET /api/utama/masjid': () => ({ versi, pengumuman: db.pengumuman, sekarang: Date.now(), masjid: Object.entries(db.masjid).map(([id, m]) => ringkas(id, m)) }),
  'POST /api/utama/pengumuman': async req => {
    db.pengumuman = String((await badanJson(req)).teks ?? '').trim().slice(0, 300)
    tulis()
    for (const id of aliran.keys()) if (db.masjid[id].sah) kirimSah(id)
    return { ok: true }
  },
  'POST /api/utama/ubah': async req => {
    const b = await badanJson(req), m = cariMasjid(b.id)
    if (typeof b.catatan === 'string') m.catatan = b.catatan.slice(0, 1000)
    if (typeof b.kontak === 'string') m.kontak = b.kontak.replace(/[^\d+]/g, '').slice(0, 20)
    if (typeof b.sah === 'boolean') { m.sah = b.sah; catat(b.id, b.sah ? 'Disetujui' : 'Persetujuan dicabut') }
    tulis()
    kirimSah(b.id)
    return { ok: true }
  },
  'POST /api/utama/hapus': async req => {
    const { id } = await badanJson(req)
    cariMasjid(id)
    delete db.masjid[id]
    aliran.get(id)?.end()
    tulis()
    return { ok: true }
  },
  'POST /api/utama/aksi': async (req, res) => {
    const { id, nama, arg } = await badanJson(req), m = cariMasjid(id)
    if (!m.sah) throw new Galat(403, 'Setujui masjid ini dulu')
    if (!daring(id) && TITIP.includes(nama)) {
      if (!m.antre.includes(nama)) m.antre.push(nama)
      tulis()
      return { titip: true }
    }
    const h = await mintaStb(id, { t: 'aksi', nama, arg }, 90000)
    if (!['layar', 'tombol', 'ketuk'].includes(nama)) catat(id, nama === 'perintah' ? `Perintah: ${String(arg).slice(0, 80)}` : `Aksi: ${nama}`)
    teruskan(res, h)
  }
}

// --- Halaman masjid lewat internet: /m/KODE/admin. File halaman dari server ini; hanya data dan gambar yang datang dari STB.
function teruskan(res, h) {
  const gambar = /^image\/(jpeg|png)$/.test(h.tipe)
  res.writeHead(h.status, { 'Content-Type': gambar ? h.tipe : 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(h.isi)
}
async function masjid(req, res, id, sisa, search) {
  if (!Object.hasOwn(db.masjid, id)) throw new Galat(404, 'Kode masjid tidak ditemukan')
  if (sisa === '') { res.writeHead(302, { Location: `/m/${id}/admin` }); return res.end() }
  if (!/^\/(api|gambar)\//.test(sisa)) {
    if (req.method !== 'GET') throw new Galat(405, 'Tidak didukung')
    return kirimFile(res, fileHalaman(sisa))
  }
  if (!db.masjid[id].sah) throw new Galat(403, 'Layar ini belum disetujui admin pusat. Sementara itu, atur lewat WiFi masjid atau hotspot layar.')
  const masuk = sisa === '/api/masuk', batas = batasUntuk(`${id} ${alamatIp(req)}`)
  if (masuk) batas.cek()
  const isi = req.method === 'GET' ? null : await badan(req, 6e6)
  const h = await mintaStb(id, { t: 'minta', metode: req.method, jalur: sisa + search, kue: `sesi=${kue(req, 'sesi') ?? ''}`, utama: utama(req), isi: isi?.toString('base64') }, 30000)
  if (masuk) h.status === 200 ? batas.benar() : h.status === 401 && batas.salah()
  // Kue sesi dikurung di alamat masjid itu sendiri, jadi tidak pernah terkirim ke masjid lain
  const sesi = /^sesi=([a-f0-9]{48});/.exec(h.kue ?? '')?.[1]
  if (sesi) res.setHeader('Set-Cookie', `sesi=${sesi}; HttpOnly; SameSite=Strict; Path=/m/${id}/; Max-Age=${HARI30}${aman}`)
  teruskan(res, h)
}

// Skrip sisipan di halaman diizinkan lewat hash-nya; skrip lain hanya dari server ini
const sisipan = ['public/tv.html', 'public/admin.html'].flatMap(f => [...readFileSync(join(AKAR, f), 'utf8').matchAll(/<script(?: type="importmap")?>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`))
const CSP = `default-src 'self'; script-src 'self' ${sisipan.join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'`
const HALAMAN = { '/': 'masuk.html', '/pusat': 'pusat.html', '/masuk.js': 'masuk.js', '/pusat.js': 'pusat.js', '/pusat.css': 'pusat.css' }

export const server = http.createServer(async (req, res) => {
  try {
    const { pathname, search } = new URL(req.url, 'http://x')
    if (pathname.startsWith('/stb/')) return await stb(req, res, pathname)
    res.setHeader('Content-Security-Policy', CSP)
    res.setHeader('Referrer-Policy', 'same-origin')
    const m = /^\/m\/([A-HJ-NP-Z2-9]{8})(\/.*)?$/.exec(pathname)
    if (m) return await masjid(req, res, m[1], m[2] ?? '', search)
    const rute = `${req.method} ${pathname}`
    if (Object.hasOwn(khususUtama, rute) && !utama(req)) throw new Galat(401, 'Silakan masuk dulu')
    const fn = Object.hasOwn(umum, rute) ? umum[rute] : Object.hasOwn(khususUtama, rute) ? khususUtama[rute] : null
    if (fn) {
      const hasil = await fn(req, res)
      return hasil && kirimJson(res, hasil)
    }
    if (pathname === '/sehat') return kirimJson(res, { ok: true, daring: aliran.size })
    if (req.method === 'GET' && Object.hasOwn(HALAMAN, pathname)) return kirimFile(res, join(import.meta.dirname, HALAMAN[pathname]))
    if (req.method === 'GET' && /^\/(admin\.css|lib\/font\.woff2)$/.test(pathname)) return kirimFile(res, fileHalaman(pathname))
    throw new Galat(404, 'Tidak ditemukan')
  } catch (e) { kirimGalat(res, e, 'Terjadi kesalahan di server pusat') }
})
server.listen(PORT, process.env.IKAT ?? '127.0.0.1', () => console.log(`Pusat: ${ALAMAT} (port ${server.address().port}, versi ${versi || '?'})`))
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { tulis(); process.exit() })
