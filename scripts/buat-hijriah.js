// Buat public/hijriah.js memakai kriteria MABIMS baru (tinggi hilal >= 3°, elongasi >= 6,4°) saat maghrib di Indonesia.
// Hanya perlu dijalankan ulang untuk memperpanjang tabel: npm i --no-save astronomy-engine && node scripts/buat-hijriah.js
import { writeFileSync } from 'node:fs'
import * as mod from 'astronomy-engine'
const A = mod.default ?? mod
const lokasi = [[5.89, 95.32], [-7.03, 106.56], [-10.18, 123.6]].map(([a, b]) => new A.Observer(a, b, 10))
const HARI = 86400000, WIB = 7 * 3600000
const terlihat = tengahHari => lokasi.some(o => {
  const t = A.SearchRiseSet(A.Body.Sun, o, -1, new Date(tengahHari), 1)
  const eq = A.Equator(A.Body.Moon, t, o, true, true)
  return A.Horizon(t, o, eq.ra, eq.dec, null).altitude >= 3 && A.AngleFromSun(A.Body.Moon, t) >= 6.4
})
const out = []
// Ijtimak 1 Muharram 1445 H: 18 Juli 2023
let t = A.SearchMoonPhase(0, new Date('2023-07-10T00:00:00Z'), 30), bulan = 1, tahun = 1445
while (tahun <= 1480) {
  let hari = Math.floor((t.date.getTime() + WIB) / HARI) * HARI
  while (!terlihat(hari + 12 * 3600000 - WIB) || hari + 18 * 3600000 - WIB < t.date.getTime()) hari += HARI
  out.push([new Date(hari + HARI).toISOString().slice(0, 10), bulan, tahun])
  if (++bulan > 12) { bulan = 1; tahun++ }
  t = A.SearchMoonPhase(0, new Date(t.date.getTime() + 20 * HARI), 30)
}
writeFileSync('public/hijriah.js', '// Dibuat oleh scripts/buat-hijriah.js: [tanggal 1, bulan, tahun]\nexport const AWAL_BULAN = [\n' + out.map(x => '  ' + JSON.stringify(x)).join(',\n') + '\n]\n')
console.log(out.length, 'bulan, sampai', out.at(-1))
