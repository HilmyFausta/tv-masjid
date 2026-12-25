// Cari ihtiyat yang paling cocok dengan jadwal Kemenag. Pakai: node scripts/kalibrasi.js <folder berisi idkota-bulan.json>
import { readFileSync, readdirSync } from 'node:fs'
import { Coordinates, CalculationMethod, PrayerTimes, Rounding } from 'adhan'
const kota = {
  '0119': [5.5483, 95.3238, 7], '0228': [3.5952, 98.6722, 7], 1301: [-6.1754, 106.8272, 7], 1219: [-6.9175, 107.6191, 7],
  1638: [-7.2575, 112.7521, 7], 2013: [-0.0263, 109.3425, 7], 2622: [-5.1477, 119.4327, 8], 1922: [-10.1772, 123.607, 8], 3329: [-2.5337, 140.7181, 9]
}
const map = { subuh: 'fajr', terbit: 'sunrise', dzuhur: 'dhuhr', ashar: 'asr', maghrib: 'maghrib', isya: 'isha' }
const semua = {}
// Menit yang dibutuhkan matahari untuk turun 1 derajat di ufuk
const menitPerDerajat = (lat, y, m, d) => {
  const r = Math.PI / 180, n = (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 864e5
  const dek = 23.44 * r * Math.sin(2 * Math.PI * (284 + n) / 365)
  return 4 / Math.sqrt(Math.cos(lat * r) ** 2 - Math.sin(dek) ** 2)
}
for (const f of readdirSync(process.argv[2])) {
  const id = f.slice(0, 4), [lat, lng, tz] = kota[id]
  for (const h of JSON.parse(readFileSync(`${process.argv[2]}/${f}`)).data.jadwal) {
    const [y, m, d] = h.date.split('-').map(Number)
    const p = CalculationMethod.Other()
    p.fajrAngle = 20; p.ishaAngle = 18; p.rounding = Rounding.None
    const t = new PrayerTimes(new Coordinates(lat, lng), new Date(y, m - 1, d), p)
    for (const k in map) {
      const [H, M] = h[k].split(':').map(Number)
      ;(semua[k] ??= []).push({ id, resmi: Date.UTC(y, m - 1, d, H - tz, M) / 60000, mentah: t[map[k]].getTime() / 60000, perDerajat: menitPerDerajat(lat, y, m, d) })
    }
  }
}
for (const k of ['terbit', 'maghrib']) for (const id in kota) {
  const rows = semua[k].filter(r => r.id === id), arah = k === 'terbit' ? -1 : 1
  let best = { n: -1 }
  for (let h = 0; h <= 1000; h += 1) {
    const n = rows.filter(r => (arah < 0 ? Math.floor : Math.ceil)(r.mentah + arah * (2 + 1.76 / 60 * Math.sqrt(h) * r.perDerajat)) === r.resmi).length
    if (n > best.n) best = { n, h, sampai: h }; else if (n === best.n) best.sampai = h
  }
  console.log(k, id, `cocok ${best.n}/${rows.length} pada tinggi ${best.h}-${best.sampai} m`)
}
