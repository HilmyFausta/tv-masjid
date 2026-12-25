// Semua hitungan waktu. Dipakai TV, admin, dan tes. Tampilan selalu diturunkan dari jam saat ini, jadi TV yang baru menyala langsung benar.
import { Coordinates, CalculationMethod, PrayerTimes, Rounding } from 'adhan'
import { AWAL_BULAN } from './hijriah.js'

export const WAKTU = ['imsak', 'subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya']
export const SHOLAT = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya']
export const NAMA = { imsak: 'Imsak', subuh: 'Subuh', terbit: 'Syuruq', dzuhur: 'Dzuhur', ashar: 'Ashar', maghrib: 'Maghrib', isya: 'Isya' }
const BULAN_HIJRIAH = ['Muharram', 'Safar', 'Rabiul Awal', 'Rabiul Akhir', 'Jumadil Awal', 'Jumadil Akhir', 'Rajab', "Sya'ban", 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah']
const MENIT = 60000, HARI = 86400000

/** Tanggal & jam di masjid, tidak bergantung zona waktu perangkat. */
export function lokal(now, tz) {
  const d = new Date(now + tz * 60 * MENIT)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hari: d.getUTCDay(), jam: d.getUTCHours(), menit: d.getUTCMinutes(), detik: d.getUTCSeconds() }
}

/** Jadwal satu hari (epoch ms). Ihtiyat hasil pencocokan dengan jadwal Kemenag 2026, lihat scripts/kalibrasi.js. */
export function jadwal(y, m, d, { lokasi, koreksi = {}, imsakMenit = 10 }) {
  const p = CalculationMethod.Other()
  p.fajrAngle = 20
  p.ishaAngle = 18
  p.rounding = Rounding.None
  const t = new PrayerTimes(new Coordinates(lokasi.lat, lokasi.lng), new Date(y, m - 1, d), p)
  // Kemenag memakai matahari -1° (dataran rendah) atau -2° (dataran tinggi), adhan memakai -0,833°
  const r = Math.PI / 180
  const deklinasi = 23.44 * r * Math.sin(2 * Math.PI * (284 + (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / HARI) / 365)
  const ufuk = ((lokasi.tinggi ? 2 : 1) - 0.833) * 4 / Math.sqrt(Math.cos(lokasi.lat * r) ** 2 - Math.sin(deklinasi) ** 2)
  const naik = (w, ihtiyat) => Math.ceil(w.getTime() / MENIT + ihtiyat)
  const menit = {
    subuh: naik(t.fajr, 2),
    terbit: Math.floor(t.sunrise.getTime() / MENIT - 2 - ufuk),
    dzuhur: naik(t.dhuhr, 3),
    ashar: naik(t.asr, 2),
    maghrib: naik(t.maghrib, 2 + ufuk),
    isya: naik(t.isha, 2)
  }
  menit.imsak = menit.subuh + (koreksi.subuh ?? 0) - imsakMenit
  return Object.fromEntries(WAKTU.map(w => [w, (menit[w] + (koreksi[w] ?? 0)) * MENIT]))
}

/** Tanggal Hijriah untuk satu tanggal Masehi. */
export function hijriah(y, m, d, koreksi = 0) {
  const hari = Date.UTC(y, m - 1, d) + koreksi * HARI
  let i = AWAL_BULAN.length - 1
  while (i >= 0 && Date.parse(AWAL_BULAN[i][0]) > hari) i--
  const tgl = i < 0 ? 99 : (hari - Date.parse(AWAL_BULAN[i][0])) / HARI + 1
  if (tgl <= 30) {
    const [, bulan, tahun] = AWAL_BULAN[i]
    return { tgl, bulan, tahun, teks: `${tgl} ${BULAN_HIJRIAH[bulan - 1]} ${tahun} H` }
  }
  // Di luar tabel: kalender Umm al-Qura bawaan browser, bisa beda sehari
  const b = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }).formatToParts(hari).map(x => [x.type, parseInt(x.value)]))
  return { tgl: b.day, bulan: b.month, tahun: b.year, teks: `${b.day} ${BULAN_HIJRIAH[b.month - 1]} ${b.year} H` }
}

/** Keadaan layar pada saat `now`: NORMAL, PRA, ADZAN, IQAMAH, SHOLAT, atau JUMAT. */
export function keadaan(now, cfg) {
  const { tz } = cfg.lokasi
  const h = lokal(now, tz)
  const hariIni = jadwal(h.y, h.m, h.d, cfg)
  const b = lokal(now + HARI, tz)
  const besok = jadwal(b.y, b.m, b.d, cfg)
  const jumat = h.hari === 5 && cfg.jumat.aktif
  // Hari Hijriah berganti saat maghrib
  const malam = now >= hariIni.maghrib
  const hij = malam ? hijriah(b.y, b.m, b.d, cfg.hijriah) : hijriah(h.y, h.m, h.d, cfg.hijriah)
  const label = w => (w === 'dzuhur' && jumat ? 'Jumat' : NAMA[w])

  const berikut = SHOLAT.find(w => hariIni[w] > now)
  const hasil = { fase: 'NORMAL', jadwal: hariIni, hijriah: hij, jumat, label, berikut: berikut ?? 'subuh', berikutPada: berikut ? hariIni[berikut] : besok.subuh }

  for (const w of [...SHOLAT].reverse()) {
    const mulai = hariIni[w]
    if (now < mulai - cfg.pra * MENIT) continue
    if (now < mulai) return { ...hasil, fase: 'PRA', waktu: w, sampai: mulai }
    let sampai = mulai + cfg.adzan * MENIT
    if (now < sampai) return { ...hasil, fase: 'ADZAN', waktu: w, sampai }
    if (w === 'dzuhur' && jumat) {
      sampai += cfg.jumat.durasi * MENIT
      if (now < sampai) return { ...hasil, fase: 'JUMAT', waktu: w, sampai }
      break
    }
    sampai += cfg.iqamah[w] * MENIT
    if (now < sampai) return { ...hasil, fase: 'IQAMAH', waktu: w, sampai }
    sampai += (w === 'isya' && hij.bulan === 9 ? cfg.tarawih : cfg.sholat[w]) * MENIT
    if (now < sampai) return { ...hasil, fase: 'SHOLAT', waktu: w, sampai }
    break
  }
  return hasil
}
