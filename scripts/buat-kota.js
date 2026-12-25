// Buat public/kota.json. Pakai: node scripts/buat-kota.js <wilayah_level_1_2.sql> <kota.json myquran> <folder jadwal per id>
// Koordinat: github.com/cahyadsn/wilayah (MIT). Kelas dataran tinggi dibaca dari jadwal Kemenag: di sana maghrib ±4 menit lebih lambat.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { jadwal } from '../public/logika.js'
const [sql, daftar, folder] = process.argv.slice(2)
const kunci = s => s.toUpperCase().replace(/^KAB(UPATEN|\.)\s+/, 'KAB ').replace(/ADM(INISTRASI|\.)\s*/, '').replace(/[^A-Z]/g, '')
const idKemenag = new Map(JSON.parse(readFileSync(daftar)).data.map(k => [kunci(k.lokasi), k.id]))
const kota = [], tanpa = [], beda = {}
for (const [, nama, lat, lng, tz] of readFileSync(sql, 'utf8').matchAll(/^\('\d\d\.\d\d','((?:[^'\\]|\\.|'')*)','(?:[^'\\]|\\.|'')*',\s*([-\d.]+),\s*([-\d.]+),\s*[-\d.]+,\s*(\d+)/gm)) {
  const k = { nama: nama.replace(/\\'|''/g, "'").replace('Administrasi ', ''), lat: +(+lat).toFixed(4), lng: +(+lng).toFixed(4), tz: +tz, tinggi: false }
  // Jakarta: Kemenag hanya punya satu jadwal untuk semua kota administrasi
  const id = idKemenag.get(kunci(k.nama)) ?? (/Jakarta/.test(k.nama) ? idKemenag.get('KOTAJAKARTA') : undefined)
  const file = `${folder}/${id}.json`
  if (!id || !existsSync(file)) tanpa.push(k.nama)
  else {
    const hari = JSON.parse(readFileSync(file)).data.jadwal
    const selisih = tinggi => hari.map(h => {
      const [y, m, d] = h.date.split('-').map(Number), j = jadwal(y, m, d, { lokasi: { ...k, tinggi } })
      return ['subuh', 'terbit', 'dzuhur', 'ashar', 'maghrib', 'isya'].map(w => {
        const [H, M] = h[w].split(':').map(Number)
        return (j[w] - Date.UTC(y, m - 1, d, H - k.tz, M)) / 60000
      })
    }).flat()
    const jumlah = a => a.reduce((s, x) => s + Math.abs(x), 0)
    k.tinggi = jumlah(selisih(true)) < jumlah(selisih(false))
    const maks = Math.max(...selisih(k.tinggi).map(Math.abs))
    ;(beda[maks] ??= []).push(k.nama)
  }
  kota.push(k)
}
writeFileSync('public/kota.json', '[\n' + kota.map(k => JSON.stringify(k)).join(',\n') + '\n]\n')
console.log(kota.length, 'kota; dataran tinggi', kota.filter(k => k.tinggi).length, '; tanpa pembanding', tanpa.length, tanpa.join(', '))
for (const m in beda) console.log(`selisih maks ${m} menit: ${beda[m].length} kota`, m > 1 ? beda[m].join(', ') : '')
