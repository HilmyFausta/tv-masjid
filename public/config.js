// Bentuk config masjid, nilai awal, dan pembersihnya. Server memakai bersihkan() untuk semua data yang masuk.
export const TEMA = { zamrud: 'Zamrud', biru: 'Biru Samudera', cokelat: 'Cokelat Elegan', tosca: 'Tosca', marun: 'Marun', ungu: 'Ungu Senja', malam: 'Biru Malam' }
export const TATA = {
  tenang: ['Tenang', 'Bersih dan minimalis, mudah dibaca dari jauh'],
  menara: ['Menara', 'Panel jadwal di kiri dengan jam jarum, foto besar di kanan'],
  cakrawala: ['Cakrawala', 'Foto memenuhi layar, jadwal berjajar di bawah'],
  serambi: ['Serambi', 'Paling ramai: jadwal, slide, jam jarum, kas, dan agenda sekaligus']
}
export const JENIS = { teks: 'Tulisan', gambar: 'Gambar / poster', kas: 'Laporan kas', rekening: 'Rekening infaq', jumat: 'Petugas Jumat', agenda: 'Agenda / kajian' }

export const AWAL = {
  rev: 0,
  nama: 'Masjid Kami',
  alamat: '',
  logo: '',
  lokasi: { nama: 'Kota Surabaya', lat: -7.2459, lng: 112.7378, tz: 7, tinggi: false },
  koreksi: { imsak: 0, subuh: 0, terbit: 0, dzuhur: 0, ashar: 0, maghrib: 0, isya: 0 },
  imsakMenit: 10,
  hijriah: 0,
  pra: 5,
  adzan: 4,
  iqamah: { subuh: 15, dzuhur: 10, ashar: 10, maghrib: 7, isya: 10 },
  sholat: { subuh: 10, dzuhur: 10, ashar: 10, maghrib: 10, isya: 10 },
  tarawih: 75,
  jumat: { aktif: true, durasi: 45, khatib: '', imam: '', muadzin: '' },
  tema: 'zamrud',
  tata: 'tenang',
  latar: '', // foto latar; kosong: gambar langit bawaan
  agenda: [],
  bunyi: false,
  kecepatan: 3,
  teks: [
    { isi: 'Mohon nonaktifkan atau senyapkan HP selama berada di dalam masjid', aktif: true },
    { isi: 'Luruskan dan rapatkan shaf demi kesempurnaan sholat berjamaah', aktif: true }
  ],
  slide: [
    { jenis: 'teks', judul: 'Selamat Datang', isi: 'Mari makmurkan masjid dengan sholat berjamaah', sumber: '', gambar: '', durasi: 12, aktif: true },
    { jenis: 'teks', judul: 'Hadits Pilihan', isi: 'Sebaik-baik kalian adalah orang yang belajar Al-Qur’an dan mengajarkannya.', sumber: 'HR. Bukhari', gambar: '', durasi: 15, aktif: true },
    { jenis: 'kas', judul: 'Laporan Kas Masjid', isi: '', sumber: '', gambar: '', durasi: 15, aktif: true },
    { jenis: 'rekening', judul: 'Infaq & Sedekah', isi: '', sumber: '', gambar: '', durasi: 12, aktif: true },
    { jenis: 'jumat', judul: 'Petugas Sholat Jumat', isi: '', sumber: '', gambar: '', durasi: 12, aktif: true },
    { jenis: 'agenda', judul: 'Agenda Masjid', isi: '', sumber: '', gambar: '', durasi: 15, aktif: true }
  ],
  kas: [],
  rekening: { bank: '', nomor: '', atasNama: '', qris: '' }
}

const str = (v, awal, maks = 120) => (typeof v === 'string' ? v.trim().slice(0, maks) : awal)
const num = (v, awal, min, maks) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(maks, Math.max(min, v)) : awal)
const int = (v, awal, min, maks) => Math.round(num(v, awal, min, maks))
const bool = (v, awal) => (typeof v === 'boolean' ? v : awal)
const berkas = v => (typeof v === 'string' && /^[a-f0-9]{16}\.(jpg|png)$/.test(v) ? v : '')
const angka = (v, awal, min, maks) => Object.fromEntries(Object.keys(awal).map(k => [k, int(v?.[k], awal[k], min, maks)]))
const daftar = (v, awal, maks, fn) => (Array.isArray(v) ? v.slice(0, maks).map(x => fn(x ?? {})) : awal)

export function bersihkan(c) {
  c = c && typeof c === 'object' ? c : {}
  const A = AWAL
  return {
    rev: int(c.rev, 0, 0, Number.MAX_SAFE_INTEGER),
    nama: str(c.nama, A.nama, 60) || A.nama,
    alamat: str(c.alamat, A.alamat),
    logo: berkas(c.logo),
    lokasi: {
      nama: str(c.lokasi?.nama, A.lokasi.nama),
      // Batas wilayah Indonesia; di luar itu rumus ufuk tidak berlaku
      lat: num(c.lokasi?.lat, A.lokasi.lat, -12, 8),
      lng: num(c.lokasi?.lng, A.lokasi.lng, 94, 142),
      tz: int(c.lokasi?.tz, A.lokasi.tz, 7, 9),
      tinggi: bool(c.lokasi?.tinggi, false)
    },
    koreksi: angka(c.koreksi, A.koreksi, -30, 30),
    imsakMenit: int(c.imsakMenit, A.imsakMenit, 0, 30),
    hijriah: int(c.hijriah, 0, -2, 2),
    pra: int(c.pra, A.pra, 0, 30),
    adzan: int(c.adzan, A.adzan, 1, 15),
    iqamah: angka(c.iqamah, A.iqamah, 0, 60),
    sholat: angka(c.sholat, A.sholat, 1, 60),
    tarawih: int(c.tarawih, A.tarawih, 1, 180),
    jumat: {
      aktif: bool(c.jumat?.aktif, true),
      durasi: int(c.jumat?.durasi, A.jumat.durasi, 5, 120),
      khatib: str(c.jumat?.khatib, ''), imam: str(c.jumat?.imam, ''), muadzin: str(c.jumat?.muadzin, '')
    },
    tema: Object.hasOwn(TEMA, c.tema) ? c.tema : A.tema,
    tata: Object.hasOwn(TATA, c.tata) ? c.tata : A.tata,
    latar: berkas(c.latar),
    agenda: daftar(c.agenda, A.agenda, 60, a => ({
      tgl: /^\d{4}-\d\d-\d\d$/.test(a.tgl) ? a.tgl : '2000-01-01', jam: /^\d\d:\d\d$/.test(a.jam) ? a.jam : '', judul: str(a.judul, '', 80), oleh: str(a.oleh, '', 80)
    })),
    bunyi: bool(c.bunyi, A.bunyi),
    kecepatan: int(c.kecepatan, A.kecepatan, 1, 5),
    teks: daftar(c.teks, A.teks, 30, t => ({ isi: str(t.isi, '', 300), aktif: bool(t.aktif, true) })),
    slide: daftar(c.slide, A.slide, 40, s => ({
      jenis: Object.hasOwn(JENIS, s.jenis) ? s.jenis : 'teks',
      judul: str(s.judul, '', 80), isi: str(s.isi, '', 600), sumber: str(s.sumber, '', 80),
      gambar: berkas(s.gambar), durasi: int(s.durasi, 12, 3, 300), aktif: bool(s.aktif, true)
    })),
    // jumlah: rupiah bulat, minus = pengeluaran
    kas: daftar(c.kas, A.kas, 2000, k => ({
      tgl: /^\d{4}-\d\d-\d\d$/.test(k.tgl) ? k.tgl : '2000-01-01', ket: str(k.ket, '', 100), jumlah: int(k.jumlah, 0, -1e12, 1e12)
    })),
    rekening: { bank: str(c.rekening?.bank, '', 40), nomor: str(c.rekening?.nomor, '', 40), atasNama: str(c.rekening?.atasNama, '', 80), qris: berkas(c.rekening?.qris) }
  }
}

/** Semua file gambar yang dirujuk config. */
export const gambarDipakai = c => [c.logo, c.latar, c.rekening.qris, ...c.slide.map(s => s.gambar)].filter(Boolean)
