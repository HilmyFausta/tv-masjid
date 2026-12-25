import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { jadwal, hijriah, keadaan, lokal, WAKTU } from '../public/logika.js'
import { AWAL, bersihkan } from '../public/config.js'

const baca = f => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const kota = new Map(baca('../public/kota.json').map(k => [k.nama, k]))

test('jadwal berselisih paling banyak 1 menit dari Kemenag, di Aceh sampai Jayapura', () => {
  let tepat = 0, jumlah = 0
  for (const [nama, tgl, ...resmi] of baca('kemenag.json')) {
    const [y, m, d] = tgl.split('-').map(Number), lokasi = kota.get(nama)
    const j = jadwal(y, m, d, { lokasi })
    WAKTU.forEach((w, i) => {
      const l = lokal(j[w], lokasi.tz), [H, M] = resmi[i].split(':').map(Number)
      const beda = l.jam * 60 + l.menit - H * 60 - M
      assert.ok(Math.abs(beda) <= 1, `${nama} ${tgl} ${w}: beda ${beda} menit`)
      jumlah++
      if (!beda) tepat++
    })
  }
  console.log(`tepat sama ${tepat}/${jumlah}`)
  assert.ok(tepat / jumlah > 0.8)
})

test('awal bulan Hijriah sama dengan penetapan pemerintah', () => {
  for (const [y, m, d, teks] of [[2025, 3, 1, '1 Ramadan 1446 H'], [2025, 3, 31, '1 Syawal 1446 H'], [2026, 2, 19, '1 Ramadan 1447 H'], [2026, 3, 21, '1 Syawal 1447 H']]) assert.equal(hijriah(y, m, d).teks, teks)
  assert.equal(hijriah(2026, 2, 18, 1).teks, '1 Ramadan 1447 H')
  assert.match(hijriah(2070, 1, 1).teks, /H$/)
})

const cfg = bersihkan(AWAL)
const j = (y, m, d) => jadwal(y, m, d, cfg)
const MNT = 60000

test('urutan layar mengikuti jam, termasuk tepat di batas waktu', () => {
  const t = j(2026, 12, 24).ashar // Kamis
  const f = menit => keadaan(t + menit * MNT, cfg).fase
  assert.deepEqual([-5.01, -5, -0.01, 0, 3.99, 4, 13.99, 14, 23.99, 24].map(f), ['NORMAL', 'PRA', 'PRA', 'ADZAN', 'ADZAN', 'IQAMAH', 'IQAMAH', 'SHOLAT', 'SHOLAT', 'NORMAL'])
  assert.equal(keadaan(t + 5 * MNT, cfg).sampai, t + 14 * MNT)
})

test('Jumat: tanpa iqamah, label berubah; bisa dimatikan untuk musholla', () => {
  const t = j(2026, 12, 25).dzuhur
  assert.equal(keadaan(t + 5 * MNT, cfg).fase, 'JUMAT')
  assert.equal(keadaan(t - MNT, cfg).label('dzuhur'), 'Jumat')
  assert.equal(keadaan(t + 5 * MNT, { ...cfg, jumat: { ...cfg.jumat, aktif: false } }).fase, 'IQAMAH')
})

test('Tarawih dipakai sejak malam 1 Ramadan, tidak pada malam 1 Syawal', () => {
  const fase = (y, m, d) => keadaan(j(y, m, d).isya + 60 * MNT, cfg).fase
  assert.equal(fase(2026, 2, 18), 'SHOLAT')
  assert.equal(fase(2026, 3, 20), 'NORMAL')
})

test('setelah Isya, berikutnya Subuh besok; imsak dan syuruq tidak memicu layar adzan', () => {
  const k = keadaan(j(2026, 12, 24).isya + 120 * MNT, cfg)
  assert.equal(k.berikut, 'subuh')
  assert.equal(k.berikutPada, j(2026, 12, 25).subuh)
  assert.equal(keadaan(j(2026, 12, 24).terbit, cfg).fase, 'NORMAL')
  assert.equal(keadaan(j(2026, 12, 24).imsak, cfg).fase, 'NORMAL')
})

test('config rusak atau jahat tetap menghasilkan config yang aman', () => {
  assert.deepEqual(bersihkan(null), bersihkan(AWAL))
  const c = bersihkan({ nama: 5, logo: '../../etc/passwd', iqamah: { subuh: 9999 }, slide: [{ jenis: 'constructor', gambar: '/x' }, null], kas: [{ jumlah: NaN }], lokasi: { lat: 'x' } })
  assert.equal(c.logo, '')
  assert.equal(c.iqamah.subuh, 60)
  assert.deepEqual(c.slide.map(s => s.jenis), ['teks', 'teks'])
  assert.equal(c.kas[0].jumlah, 0)
  keadaan(Date.now(), c)
})
