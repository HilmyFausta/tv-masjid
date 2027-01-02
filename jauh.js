// Penghubung STB ke server pusat. STB yang menelepon keluar, jadi jalan di LAN/WiFi masjid mana pun tanpa menyetel router.
// Pusat meneruskan permintaan HP pengurus ke server lokal ini; PIN tetap diperiksa di STB, data tetap tinggal di STB.
import { randomBytes, randomInt } from 'node:crypto'
import dns from 'node:dns'
import { join } from 'node:path'
import { bacaJson, simpan } from './bantuan.js'
import { AKSI } from './kendali.js'

const HURUF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // tanpa I, O, 0, 1 supaya mudah dibaca dari TV
// Yang boleh diteruskan. wifi-lokal (berisi sandi WiFi) dan jam-awal (tanpa PIN) sengaja tidak ada.
const BOLEH = /^\/(api\/(status|config|masuk|mulai|gambar|jam|uji|pin|wifi)|gambar\/[a-f0-9]{16}\.(jpg|png))$/

// DNS router bisa menyimpan jawaban lama atau hanya memberi IPv6 yang tidak punya jalur. Khusus alamat pusat, tanya DNS publik dulu, baru DNS router.
export const cariAlamat = (host, tanya, asli) => (nama, opsi, cb) => {
  if (nama !== host) return asli(nama, opsi, cb)
  tanya(nama, (e, a) => {
    if (e || !a.length) return asli(nama, opsi, cb)
    opsi.all ? cb(null, a.map(address => ({ address, family: 4 }))) : cb(null, a[0], 4)
  })
}

export function hubungkan({ url, port, data, token, kabar }) {
  const publik = new dns.Resolver({ timeout: 3000, tries: 1 })
  publik.setServers(['1.1.1.1', '8.8.8.8'])
  // fetch bawaan Node tidak menerima pilihan lookup, jadi dns.lookup yang diganti
  dns.lookup = cariAlamat(new URL(url).hostname, publik.resolve4.bind(publik), dns.lookup)
  const F = join(data, 'pusat.json')
  let s = bacaJson(F)
  if (!s?.id || !s?.kunci) {
    s = { id: Array.from({ length: 8 }, () => HURUF[randomInt(HURUF.length)]).join(''), kunci: randomBytes(32).toString('hex'), sah: false, pengumuman: '' }
    simpan(F, JSON.stringify(s), 0o600)
  }
  // Aktivasi sekali untuk selamanya: layar yang sudah dibeli tidak boleh terkunci karena pusat mati atau datanya hilang
  s.aktif ||= s.sah
  const keadaan = { id: s.id, tersambung: false, sah: s.sah, aktif: s.aktif, pengumuman: s.pengumuman, url }
  const kepala = { authorization: `Bearer ${s.id}.${s.kunci}` }
  const kirim = (jalur, isi, tambahan) => fetch(url + jalur, { method: 'POST', body: isi, headers: { ...kepala, ...tambahan }, signal: AbortSignal.timeout(60000) })
  const balas = async (no, status, tipe, isi, kue) => {
    const r = await kirim(`/stb/balas/${no}`, isi, { 'content-type': 'application/octet-stream', 'x-status': String(status), 'x-tipe': tipe, ...(kue && { 'x-kue': kue }) })
    await r.arrayBuffer()
  }
  const json = o => Buffer.from(JSON.stringify(o))

  async function layani(p) {
    try {
      if (p.t === 'aksi') {
        if (!Object.hasOwn(AKSI, p.nama)) throw new Error('Perintah tidak dikenal. Perbarui layar ini dulu.')
        const h = await AKSI[p.nama](p.arg)
        return await (h?.tipe ? balas(p.no, 200, h.tipe, h.isi) : balas(p.no, 200, 'application/json', json(h ?? { ok: true })))
      }
      const { pathname, search } = new URL(p.jalur, 'http://x')
      if (!BOLEH.test(pathname)) return await balas(p.no, 404, 'application/json', json({ galat: 'Tidak ditemukan' }))
      const r = await fetch(`http://127.0.0.1:${port}${pathname}${search}`, {
        method: p.metode, body: p.isi ? Buffer.from(p.isi, 'base64') : undefined, signal: AbortSignal.timeout(20000),
        headers: { cookie: p.kue ?? '', 'x-pusat': token, ...(p.utama && { 'x-utama': '1' }) }
      })
      await balas(p.no, r.status, r.headers.get('content-type') ?? 'application/json', Buffer.from(await r.arrayBuffer()), r.headers.get('set-cookie'))
    } catch (e) {
      await balas(p.no, 500, 'application/json', json({ galat: e.message })).catch(() => {})
    }
  }
  function terima(p) {
    if (p.t !== 'sah') return void (p.t !== 'denyut' && layani(p))
    keadaan.sah = p.sah
    keadaan.pengumuman = p.pengumuman ?? ''
    keadaan.aktif ||= p.sah
    if (s.sah !== p.sah || s.pengumuman !== keadaan.pengumuman) {
      s = { ...s, sah: p.sah, aktif: keadaan.aktif, pengumuman: keadaan.pengumuman }
      simpan(F, JSON.stringify(s), 0o600)
    }
  }

  let tunggu = 2000, berhenti = false, putus
  ;(async () => {
    while (!berhenti) {
      let timerKabar, timerDiam
      const batal = putus = new AbortController()
      // Pusat berdenyut tiap 20 detik. Diam lebih dari 60 detik berarti sambungan mati tanpa pemberitahuan (mis. WiFi hilang).
      const diam = () => { clearTimeout(timerDiam); timerDiam = setTimeout(() => batal.abort(), 60000) }
      try {
        diam()
        const r = await fetch(`${url}/stb/aliran`, { method: 'POST', body: JSON.stringify(kabar()), headers: kepala, signal: batal.signal })
        if (!r.ok) throw new Error(`pusat menjawab ${r.status}`)
        keadaan.tersambung = true
        tunggu = 2000
        const lapor = () => kirim('/stb/kabar', JSON.stringify(kabar())).then(r => r.arrayBuffer(), () => {})
        timerKabar = setInterval(lapor, 30000)
        setTimeout(lapor, 5000) // saat baru menyala, versi dan jam belum terbaca di kabar pertama
        let sisa = ''
        const huruf = new TextDecoder()
        for await (const b of r.body) {
          diam()
          const baris = (sisa + huruf.decode(b, { stream: true })).split('\n')
          sisa = baris.pop()
          for (const x of baris) if (x.startsWith('data: ')) terima(JSON.parse(x.slice(6)))
        }
      } catch (e) {
        if (keadaan.tersambung) console.error('pusat terputus:', e.message)
      }
      clearInterval(timerKabar)
      clearTimeout(timerDiam)
      keadaan.tersambung = false
      if (!berhenti) await new Promise(r => setTimeout(r, tunggu * (0.7 + Math.random() * 0.6)))
      tunggu = Math.min(tunggu * 2, 60000)
    }
  })()
  keadaan.tutup = () => { berhenti = true; putus?.abort() }
  return keadaan
}
