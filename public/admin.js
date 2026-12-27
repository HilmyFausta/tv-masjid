import { TEMA, TATA, JENIS, AWAL, gambarDipakai } from './config.js'
import { keadaan, lokal, NAMA, WAKTU, SHOLAT } from './logika.js'

// Lewat server pusat alamatnya /m/KODE/admin; di jaringan masjid cukup /admin. Semua alamat di sini relatif, jadi keduanya jalan.
const LEWAT_PUSAT = location.pathname.startsWith('/m/')
const $ = id => document.getElementById(id)
const dua = n => String(n).padStart(2, '0')
const rupiah = n => (n < 0 ? '−' : '') + 'Rp ' + Math.abs(n).toLocaleString('id-ID')
function el(tag, sifat = {}, ...anak) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(sifat)) k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v)
  e.append(...anak.flat().filter(a => a != null && a !== false))
  return e
}
let cfg, kota = [], timerPesan
function pesan(t, salah = false) {
  $('pesan').textContent = t
  $('pesan').className = 'tampil' + (salah ? ' salah' : '')
  clearTimeout(timerPesan)
  timerPesan = setTimeout(() => { $('pesan').className = '' }, salah ? 5000 : 1800)
}
async function minta(metode, url, isi) {
  let r
  const biner = isi instanceof Blob
  try {
    r = await fetch(url, { method: metode, body: isi && (biner ? isi : JSON.stringify(isi)), headers: isi && !biner ? { 'Content-Type': 'application/json' } : {} })
  } catch { throw new Error(LEWAT_PUSAT ? 'HP tidak tersambung ke internet.' : 'HP tidak tersambung ke layar masjid. Periksa WiFi.') }
  const j = await r.json().catch(() => ({ galat: 'Server tidak menjawab dengan benar. Coba lagi sebentar.' }))
  if (!r.ok) throw Object.assign(new Error(j.galat), { kode: r.status })
  return j
}
// Jalankan aksi tombol: tunjukkan kesalahan, cegah ketukan ganda
const aksi = fn => async e => {
  const t = e?.currentTarget
  if (t && 'disabled' in t) t.disabled = true
  try { await fn(e) } catch (x) { pesan(x.message, true); if (x.kode === 401 && cfg) masuk() }
  if (t && 'disabled' in t) t.disabled = false
}

// --- Simpan otomatis, satu per satu supaya urutannya tidak tertukar
let timerSimpan, antre = Promise.resolve()
function simpan() {
  clearTimeout(timerSimpan)
  timerSimpan = setTimeout(kirim, 400)
}
function kirim() {
  clearTimeout(timerSimpan)
  timerSimpan = null
  antre = antre.then(async () => {
    try {
      cfg.rev = (await minta('PUT', 'api/config', cfg)).rev
      pesan('Tersimpan')
    } catch (x) {
      pesan(x.message, true)
      if (x.kode === 401) masuk()
      if (x.kode === 409) { cfg = await minta('GET', 'api/config'); beranda() }
    }
  })
  return antre
}
addEventListener('pagehide', () => { if (timerSimpan) fetch('api/config', { method: 'PUT', body: JSON.stringify(cfg), keepalive: true }) })

// --- Bagian form
const teks = (obj, k, judul, { ket, panjang, ...sifat } = {}) => el('label', {}, judul, ket && el('small', {}, ket),
  el(panjang ? 'textarea' : 'input', { value: obj[k], oninput: e => { obj[k] = e.target.value; simpan() }, ...sifat }))
const cek = (obj, k, judul, sesudah) => el('label', { className: 'cek' }, el('input', { type: 'checkbox', checked: obj[k], onchange: e => { obj[k] = e.target.checked; simpan(); sesudah?.() } }), judul)
function angka(obj, k, judul, min, maks, { ket, satuan = 'mnt', langkah = 1 } = {}) {
  const tulis = () => `${min < 0 && obj[k] > 0 ? '+' : ''}${obj[k]} ${satuan}`
  const out = el('output', {}, tulis())
  const ubah = d => () => { obj[k] = Math.min(maks, Math.max(min, obj[k] + d)); out.textContent = tulis(); simpan() }
  return el('div', { className: 'angka' }, el('span', {}, judul, ket && el('small', {}, ket)),
    el('button', { type: 'button', className: 'kedua', 'aria-label': `Kurangi ${judul}`, onclick: ubah(-langkah) }, '−'), out,
    el('button', { type: 'button', className: 'kedua', 'aria-label': `Tambah ${judul}`, onclick: ubah(langkah) }, '+'))
}
function urutan(arr, i, gambar) {
  const pindah = d => () => { [arr[i], arr[i + d]] = [arr[i + d], arr[i]]; simpan(); gambar() }
  return el('div', { className: 'baris' },
    el('button', { className: 'kedua', disabled: i === 0, onclick: pindah(-1), 'aria-label': 'Naikkan' }, '↑'),
    el('button', { className: 'kedua', disabled: i === arr.length - 1, onclick: pindah(1), 'aria-label': 'Turunkan' }, '↓'),
    el('button', { className: 'hapus', onclick: () => { if (confirm('Hapus bagian ini?')) { arr.splice(i, 1); simpan(); gambar() } } }, 'Hapus'))
}
async function kecilkan(file, maks, png) {
  let bmp
  try { bmp = await createImageBitmap(file) } catch { throw new Error('Gambar ini tidak bisa dibaca. Coba foto atau JPG lain.') }
  const s = Math.min(1, maks / Math.max(bmp.width, bmp.height))
  const c = el('canvas', { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) })
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.85))
}
const pilihGambar = (judul, maks, png, selesai) => el('label', {}, judul, el('input', {
  type: 'file', accept: 'image/*', onchange: aksi(async e => {
    const f = e.target.files[0]
    if (!f) return
    pesan('Mengirim gambar…')
    selesai((await minta('POST', 'api/gambar', await kecilkan(f, maks, png))).nama)
    await kirim()
  })
}))
function pilihKota(selesai) {
  return el('label', {}, 'Kota / kabupaten', el('small', {}, 'Ketik lalu pilih, contoh: Surabaya'),
    el('input', { value: cfg.lokasi.nama, autocomplete: 'off', required: true, list: 'kota', onfocus: e => e.target.select(), onchange: e => {
      const cari = e.target.value.trim().toLowerCase()
      const cocok = kota.find(k => k.nama.toLowerCase() === cari) ?? kota.find(k => k.nama.toLowerCase() === 'kota ' + cari) ?? kota.find(k => k.nama.toLowerCase().includes(cari))
      if (!cari || !cocok) return pesan('Kota tidak ditemukan. Pilih dari daftar.', true)
      e.target.value = cocok.nama
      cfg.lokasi = { ...cocok }
      selesai?.()
    } }))
}

// --- Halaman
let timerBeranda
function pratinjau() {
  const f = el('iframe', { src: './?pratinjau', title: 'Tampilan layar TV sekarang', tabIndex: -1 }), w = el('div', { className: 'tv' }, f)
  new ResizeObserver(() => { f.style.transform = `scale(${w.clientWidth / 1280})` }).observe(w)
  return w
}
const pilihan = (nama, obj, k, isi, sesudah) => el('div', { className: 'pilihan', role: 'radiogroup', 'aria-label': nama }, isi.map(([v, ...anak]) =>
  el('label', {}, el('input', { type: 'radio', name: nama, value: v, checked: obj[k] === v, onchange: () => { obj[k] = v; simpan(); sesudah?.() } }), el('span', {}, ...anak))))
function halaman(judul, ...isi) {
  clearInterval(timerBeranda)
  $('kepala').replaceChildren(...[judul !== null && el('button', { onclick: () => history.back() }, '← Kembali'), el('h1', {}, judul ?? cfg?.nama ?? 'Layar Masjid')].filter(Boolean))
  $('isi').replaceChildren(...isi.flat().filter(Boolean))
}
const HALAMAN = {
  slide() {
    halaman('Slide', el('p', { className: 'ket' }, 'Slide tampil bergantian di layar. Laporan kas, rekening, dan petugas Jumat hanya tampil jika datanya sudah diisi.'),
      cfg.slide.map((s, i) => el('div', { className: 'kartu' },
        el('h2', {}, `${i + 1}. ${JENIS[s.jenis]}`),
        cek(s, 'aktif', 'Tampilkan'),
        s.jenis === 'gambar' && s.gambar && el('img', { src: 'gambar/' + s.gambar, alt: 'Isi slide' }),
        s.jenis === 'gambar' ? pilihGambar(s.gambar ? 'Ganti gambar' : 'Pilih gambar', 1920, false, n => { s.gambar = n; HALAMAN.slide() }) : teks(s, 'judul', 'Judul', { maxLength: 80 }),
        s.jenis === 'teks' && teks(s, 'isi', 'Isi', { panjang: true, maxLength: 600 }),
        s.jenis === 'teks' && teks(s, 'sumber', 'Sumber', { ket: 'Boleh kosong, contoh: HR. Bukhari', maxLength: 80 }),
        angka(s, 'durasi', 'Lama tampil', 3, 300, { satuan: 'dtk', langkah: 3 }),
        urutan(cfg.slide, i, HALAMAN.slide))),
      el('h2', {}, 'Tambah slide'),
      Object.entries(JENIS).filter(([j]) => j === 'teks' || j === 'gambar' || !cfg.slide.some(s => s.jenis === j)).map(([jenis, nama]) => el('button', { className: 'kedua', onclick: () => {
        if (cfg.slide.length >= 40) return pesan('Maksimal 40 slide', true)
        cfg.slide.push({ jenis, judul: jenis === 'teks' || jenis === 'gambar' ? '' : nama, isi: '', sumber: '', gambar: '', durasi: 12, aktif: true })
        simpan(); HALAMAN.slide(); scrollTo(0, document.body.scrollHeight)
      } }, '+ ' + nama)))
  },
  kas() {
    const l = lokal(Date.now(), cfg.lokasi.tz)
    const baru = { tgl: `${l.y}-${dua(l.m)}-${dua(l.d)}`, ket: '', jumlah: '' }
    const isian = (k, judul, sifat) => el('label', {}, judul, el('input', { value: baru[k], oninput: e => { baru[k] = e.target.value }, ...sifat }))
    const tambah = tanda => () => {
      const n = Number(String(baru.jumlah).replace(/\D/g, ''))
      if (!n || !baru.ket.trim() || !baru.tgl) return pesan('Isi tanggal, keterangan, dan jumlahnya dulu', true)
      cfg.kas.push({ tgl: baru.tgl, ket: baru.ket.trim(), jumlah: tanda * n })
      simpan(); HALAMAN.kas()
    }
    halaman('Laporan kas', el('div', { className: 'status' }, 'Saldo saat ini', el('b', {}, rupiah(cfg.kas.reduce((a, k) => a + k.jumlah, 0)))),
      el('h2', {}, 'Catat baru'), isian('ket', 'Keterangan', { placeholder: 'Contoh: Infaq Jumat', maxLength: 100 }),
      isian('jumlah', 'Jumlah (Rp)', { inputMode: 'numeric', placeholder: '500.000', oninput: e => { const d = e.target.value.replace(/\D/g, '').slice(0, 12); e.target.value = d && Number(d).toLocaleString('id-ID'); baru.jumlah = d } }),
      isian('tgl', 'Tanggal', { type: 'date' }),
      el('div', { className: 'baris' }, el('button', { onclick: tambah(1) }, '+ Uang masuk'), el('button', { className: 'hapus', onclick: tambah(-1) }, '− Uang keluar')),
      el('h2', {}, 'Catatan'), !cfg.kas.length && el('p', { className: 'ket' }, 'Belum ada catatan. Untuk saldo awal, catat sebagai uang masuk.'),
      [...cfg.kas].sort((a, b) => b.tgl.localeCompare(a.tgl)).map(k => el('div', { className: 'kas' }, el('div', {}, k.ket, el('small', {}, k.tgl.split('-').reverse().join('/'))),
        el('strong', { className: k.jumlah < 0 ? 'minus' : 'plus' }, rupiah(k.jumlah)),
        el('button', { className: 'hapus', onclick: () => { if (confirm(`Hapus catatan "${k.ket}"?`)) { cfg.kas.splice(cfg.kas.indexOf(k), 1); simpan(); HALAMAN.kas() } } }, 'Hapus'))))
  },
  teks() {
    halaman('Teks berjalan', cfg.teks.map((t, i) => el('div', { className: 'kartu' }, cek(t, 'aktif', 'Tampilkan'), teks(t, 'isi', 'Tulisan', { panjang: true, maxLength: 300 }), urutan(cfg.teks, i, HALAMAN.teks))),
      cfg.teks.length < 30 && el('button', { onclick: () => { cfg.teks.push({ isi: '', aktif: true }); simpan(); HALAMAN.teks() } }, '+ Tambah tulisan'),
      angka(cfg, 'kecepatan', 'Kecepatan', 1, 5, { satuan: '' }))
  },
  waktu() {
    halaman('Jadwal & iqamah',
      el('h2', {}, 'Jeda adzan ke iqamah'), SHOLAT.map(w => angka(cfg.iqamah, w, NAMA[w], 0, 60)),
      el('h2', {}, 'Lama layar tenang saat sholat'), SHOLAT.map(w => angka(cfg.sholat, w, NAMA[w], 1, 60)),
      angka(cfg, 'tarawih', 'Isya + Tarawih', 1, 180, { ket: 'Otomatis dipakai selama Ramadan', langkah: 5 }),
      el('h2', {}, 'Sekitar adzan'), angka(cfg, 'pra', 'Pengingat sebelum adzan', 0, 30), angka(cfg, 'adzan', 'Lama layar adzan', 1, 15), angka(cfg, 'imsakMenit', 'Imsak sebelum Subuh', 0, 30),
      el('h2', {}, 'Koreksi jadwal'), el('p', { className: 'ket' }, 'Jadwal sudah mengikuti Kemenag. Ubah hanya jika masjid memakai jadwal yang berbeda.'),
      WAKTU.map(w => angka(cfg.koreksi, w, NAMA[w], -30, 30)),
      angka(cfg, 'hijriah', 'Tanggal Hijriah', -2, 2, { satuan: 'hari', ket: 'Sesuaikan jika berbeda dengan hasil sidang isbat' }))
  },
  jumat() {
    halaman('Sholat Jumat', cek(cfg.jumat, 'aktif', 'Masjid ini mengadakan sholat Jumat'),
      teks(cfg.jumat, 'khatib', 'Khatib'), teks(cfg.jumat, 'imam', 'Imam'), teks(cfg.jumat, 'muadzin', 'Muadzin'),
      angka(cfg.jumat, 'durasi', 'Lama khutbah + sholat', 5, 120, { langkah: 5 }),
      el('p', { className: 'ket' }, 'Untuk menampilkan kamera, tekan tombol pada alat HDMI switch. Tekan lagi setelah sholat untuk kembali ke layar ini.'))
  },
  masjid() {
    const l = cfg.lokasi
    halaman('Data masjid', teks(cfg, 'nama', 'Nama masjid', { maxLength: 60 }), teks(cfg, 'alamat', 'Alamat singkat', { maxLength: 120 }),
      cfg.logo && el('img', { className: 'logo', src: 'gambar/' + cfg.logo, alt: 'Logo masjid' }),
      pilihGambar(cfg.logo ? 'Ganti logo' : 'Logo masjid', 512, true, n => { cfg.logo = n; HALAMAN.masjid() }),
      cfg.logo && el('button', { className: 'hapus', onclick: () => { cfg.logo = ''; simpan(); HALAMAN.masjid() } }, 'Hapus logo'),
      el('h2', {}, 'Lokasi'), pilihKota(() => { simpan(); HALAMAN.masjid() }),
      el('details', {}, el('summary', {}, 'Titik koordinat sendiri'),
        ['lat', 'lng'].map(k => el('label', {}, k === 'lat' ? 'Lintang (latitude)' : 'Bujur (longitude)', el('input', { value: l[k], inputMode: 'text', onchange: e => {
          const n = Number(e.target.value.replace(',', '.')), [a, b] = k === 'lat' ? [-12, 8] : [94, 142]
          if (!e.target.value.trim() || !(n >= a && n <= b)) { e.target.value = l[k]; return pesan('Titik ini di luar Indonesia', true) }
          l[k] = n; simpan()
        } }))),
        el('label', {}, 'Zona waktu', el('select', { onchange: e => { l.tz = Number(e.target.value); simpan() } }, ['WIB', 'WITA', 'WIT'].map((n, i) => el('option', { value: i + 7, selected: l.tz === i + 7 }, n)))),
        cek(l, 'tinggi', 'Daerah pegunungan (maghrib ±4 menit lebih lambat)')),
      el('h2', {}, 'Rekening infaq'), teks(cfg.rekening, 'bank', 'Nama bank', { maxLength: 40 }), teks(cfg.rekening, 'nomor', 'Nomor rekening', { inputMode: 'numeric', maxLength: 40 }), teks(cfg.rekening, 'atasNama', 'Atas nama', { maxLength: 80 }),
      cfg.rekening.qris && el('img', { className: 'logo', src: 'gambar/' + cfg.rekening.qris, alt: 'Kode QRIS' }),
      pilihGambar(cfg.rekening.qris ? 'Ganti gambar QRIS' : 'Gambar QRIS (boleh kosong)', 1000, true, n => { cfg.rekening.qris = n; HALAMAN.masjid() }),
      cfg.rekening.qris && el('button', { className: 'hapus', onclick: () => { cfg.rekening.qris = ''; simpan(); HALAMAN.masjid() } }, 'Hapus QRIS'))
  },
  async wifi() {
    halaman('WiFi masjid', el('p', { className: 'ket' }, 'Memeriksa WiFi…'))
    const w = await minta('GET', 'api/wifi')
    if (location.hash !== '#wifi') return
    if (!w.bisa) return halaman('WiFi masjid', el('p', { className: 'ket' }, 'WiFi perangkat ini tidak bisa diatur dari sini. Pakai kabel LAN, atau pengaturan WiFi bawaan perangkat.'))
    const isi = { ssid: w.ssid, sandi: '' }
    const status = el('div', { className: 'status' }), daftar = el('datalist', { id: 'wifi' })
    const tulis = w => {
      status.replaceChildren('WiFi masjid', el('b', {}, w.ssid || 'Belum diatur'), el('span', {}, !w.ssid ? 'Layar tetap jalan tanpa internet' : w.tersambung ? 'Tersambung' : w.galat ?? 'Belum tersambung. Layar terus mencoba.'))
      daftar.replaceChildren(...w.daftar.map(n => el('option', { value: n })))
    }
    tulis(w)
    const kirimWifi = async () => { await minta('POST', 'api/wifi', isi); pesan(isi.ssid ? 'Menyambungkan…' : 'WiFi dilupakan') }
    halaman('WiFi masjid', status,
      el('p', { className: 'ket' }, 'Dengan internet, jam selalu tepat dan layar bisa dibantu dari jauh. Setelah tersambung, HP cukup memakai WiFi yang sama untuk membuka halaman ini.'),
      form('Sambungkan', kirimWifi,
        el('label', {}, 'Nama WiFi', el('small', {}, 'Pilih dari daftar atau ketik persis, huruf besar-kecil berpengaruh'), el('input', { value: w.ssid, list: 'wifi', required: true, autocomplete: 'off', autocapitalize: 'none', oninput: e => { isi.ssid = e.target.value } }), daftar),
        el('label', {}, 'Sandi WiFi', el('small', {}, 'Kosongkan jika WiFi tanpa sandi'), el('input', { maxLength: 63, autocomplete: 'off', autocapitalize: 'none', oninput: e => { isi.sandi = e.target.value } }))),
      w.ssid && el('button', { className: 'hapus', onclick: aksi(async () => { if (confirm(`Lupakan WiFi "${w.ssid}"?`)) { isi.ssid = isi.sandi = ''; await kirimWifi(); HALAMAN.wifi() } }) }, 'Lupakan WiFi ini'))
    // HP bisa terputus sebentar saat STB pindah saluran; coba lagi di putaran berikutnya
    timerBeranda = setInterval(() => minta('GET', 'api/wifi').then(w => w.bisa && tulis(w), () => {}), 4000)
  },
  agenda() {
    const l = lokal(Date.now(), cfg.lokasi.tz), kini = `${l.y}-${dua(l.m)}-${dua(l.d)}`
    halaman('Agenda & kajian', el('p', { className: 'ket' }, 'Yang sudah lewat hilang sendiri dari layar.'),
      el('button', { onclick: () => {
        if (cfg.agenda.length >= 60) return pesan('Maksimal 60 agenda. Hapus yang sudah lewat.', true)
        cfg.agenda.unshift({ tgl: kini, jam: '18:15', judul: '', oleh: '' })
        if (!cfg.slide.some(s => s.jenis === 'agenda')) cfg.slide.push({ jenis: 'agenda', judul: 'Agenda Masjid', isi: '', sumber: '', gambar: '', durasi: 15, aktif: true })
        simpan(); HALAMAN.agenda()
      } }, '+ Tambah agenda'),
      cfg.agenda.map((g, i) => el('div', { className: 'kartu' + (g.tgl < kini ? ' lewat' : '') },
        g.tgl < kini && el('p', { className: 'ket' }, 'Sudah lewat, tidak tampil'),
        teks(g, 'judul', 'Nama acara', { maxLength: 80, placeholder: 'Contoh: Kajian Tafsir' }),
        teks(g, 'oleh', 'Pengisi', { ket: 'Boleh kosong', maxLength: 80, placeholder: 'Contoh: Ust. Ahmad' }),
        el('div', { className: 'baris' }, teks(g, 'tgl', 'Tanggal', { type: 'date' }), teks(g, 'jam', 'Jam', { type: 'time' })),
        el('button', { className: 'hapus', onclick: () => { if (confirm('Hapus agenda ini?')) { cfg.agenda.splice(i, 1); simpan(); HALAMAN.agenda() } } }, 'Hapus'))))
  },
  tampilan() {
    const skema = t => { const s = el('i', { className: 'skema ' + t }); s.append(el('u'), el('u'), el('u')); return s }
    halaman('Tampilan layar', pratinjau(), el('p', { className: 'ket' }, 'Gambar di atas adalah layar TV-mu. Berubah beberapa detik setelah kamu memilih.'),
      el('h2', {}, 'Susunan'), pilihan('Susunan', cfg, 'tata', Object.entries(TATA).map(([k, [n, ket]]) => [k, skema(k), el('b', {}, n), el('small', {}, ket)])),
      el('h2', {}, 'Warna'), pilihan('Warna', cfg, 'tema', Object.entries(TEMA).map(([k, n]) => [k, el('i', { className: 'warna ' + k }), el('b', {}, n)])),
      el('h2', {}, 'Foto latar'), el('p', { className: 'ket' }, 'Dipakai di susunan Menara, Cakrawala, dan Serambi. Tanpa foto, layar memakai gambar masjid dengan langit yang mengikuti waktu.'),
      cfg.latar && el('img', { className: 'latar', src: 'gambar/' + cfg.latar, alt: 'Foto latar sekarang' }),
      pilihGambar(cfg.latar ? 'Ganti foto' : 'Pilih foto masjid', 1920, false, n => { cfg.latar = n; HALAMAN.tampilan() }),
      cfg.latar && el('button', { className: 'hapus', onclick: () => { cfg.latar = ''; simpan(); HALAMAN.tampilan() } }, 'Hapus foto latar'),
      el('h2', {}, 'Bunyi'), cek(cfg, 'bunyi', 'Bunyi bip menjelang adzan dan saat iqamah'),
      el('h2', {}, 'Coba layar waktu sholat'), el('p', { className: 'ket' }, 'Layar TV berubah selama 30 detik, lalu kembali sendiri.'),
      el('div', { className: 'menu' }, Object.entries({ PRA: 'Menjelang adzan', ADZAN: 'Adzan', IQAMAH: 'Hitung mundur iqamah', SHOLAT: 'Sholat berlangsung', JUMAT: 'Khutbah Jumat', NORMAL: 'Kembali ke layar utama' }).map(([fase, n]) =>
        el('button', { className: 'kecil', onclick: aksi(async () => { await minta('POST', 'api/uji', { fase }); pesan('Lihat layar TV'); scrollTo(0, 0) }) }, n))))
  },
  cadangan() {
    let pin = ''
    halaman('Cadangan & PIN', el('h2', {}, 'Cadangan'), el('p', { className: 'ket' }, 'Simpan semua pengaturan dan gambar ke HP, atau pindahkan ke perangkat lain.'),
      el('button', { onclick: aksi(async () => {
        const gambar = {}
        for (const n of new Set(gambarDipakai(cfg))) {
          const r = await fetch('gambar/' + n)
          if (!r.ok) continue
          const b = await r.blob()
          gambar[n] = await new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b) })
        }
        const url = URL.createObjectURL(new Blob([JSON.stringify({ versi: 1, config: cfg, gambar })], { type: 'application/json' }))
        el('a', { href: url, download: `cadangan-${cfg.nama.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json` }).click()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
      }) }, 'Simpan cadangan'),
      el('label', {}, 'Pulihkan dari cadangan', el('input', { type: 'file', accept: '.json,application/json', onchange: aksi(async e => {
        let d
        try { d = JSON.parse(await e.target.files[0].text()) } catch { throw new Error('File cadangan tidak terbaca') }
        if (d?.versi !== 1 || !d.config) throw new Error('Ini bukan file cadangan layar masjid')
        if (!confirm('Semua pengaturan sekarang akan diganti dengan isi cadangan. Lanjutkan?')) return
        const nama = {}
        for (const [lama, data] of Object.entries(d.gambar ?? {})) {
          if (!/^data:image\/(jpeg|png);base64,/.test(data)) continue
          nama[lama] = (await minta('POST', 'api/gambar', await (await fetch(data)).blob())).nama
        }
        const c = d.config
        await ganti({ ...c, logo: nama[c.logo] ?? '', latar: nama[c.latar] ?? '', rekening: { ...c.rekening, qris: nama[c.rekening?.qris] ?? '' }, slide: (c.slide ?? []).map(s => ({ ...s, gambar: nama[s.gambar] ?? '' })) })
      }) })),
      el('h2', {}, 'Ganti PIN'), el('label', {}, 'PIN baru', el('small', {}, '4 sampai 12 angka'), el('input', { type: 'password', inputMode: 'numeric', autocomplete: 'new-password', maxLength: 12, oninput: e => { pin = e.target.value } })),
      el('button', { className: 'kedua', onclick: aksi(async () => { await minta('POST', 'api/pin', { pin }); pesan('PIN sudah diganti') }) }, 'Ganti PIN'),
      el('h2', {}, 'Mulai dari awal'), el('button', { className: 'hapus', onclick: aksi(async () => { if (confirm('Semua slide, laporan kas, dan pengaturan akan DIHAPUS. Sudah menyimpan cadangan?')) await ganti(structuredClone(AWAL)) }) }, 'Hapus semua pengaturan'))
  }
}
async function ganti(c) {
  await antre
  cfg = await minta('PUT', 'api/config', { ...c, rev: cfg.rev })
  pesan('Selesai')
  location.hash = ''
}

const MENU = {
  'Isi layar': [['slide', 'Slide', 'Poster, pengumuman, hadits'], ['teks', 'Teks berjalan', 'Tulisan di bawah layar'], ['agenda', 'Agenda & kajian', 'Acara yang akan datang'], ['kas', 'Laporan kas', 'Uang masuk dan keluar'], ['jumat', 'Sholat Jumat', 'Khatib, imam, muadzin']],
  'Pengaturan': [['tampilan', 'Tampilan layar', 'Susunan, warna, foto'], ['waktu', 'Jadwal & iqamah', 'Lama iqamah, koreksi'], ['masjid', 'Data masjid', 'Nama, kota, rekening'], ['wifi', 'WiFi masjid', 'Sambungkan ke internet'], ['cadangan', 'Cadangan & PIN', 'Simpan, ganti PIN']]
}
function beranda() {
  const jam = el('b'), ket = el('span')
  halaman(null, pratinjau(), el('div', { className: 'status' }, jam, ket, el('span', { className: 'jalur' }, LEWAT_PUSAT ? 'Tersambung lewat internet' : 'Tersambung langsung ke layar')),
    Object.entries(MENU).map(([judul, isi]) => [el('h2', {}, judul), el('div', { className: 'menu' }, isi.map(([h, n, k]) => el('button', { onclick: () => { location.hash = h } }, n, el('small', {}, k))))]).flat(),
    LEWAT_PUSAT && el('p', { className: 'ket' }, 'Simpan halaman ini di layar utama HP supaya mudah dibuka lagi. Kalau internet masjid mati, sambungkan HP ke WiFi masjid atau hotspot layar, lalu pindai kode di TV.'))
  const detak = () => {
    const now = Date.now(), l = lokal(now, cfg.lokasi.tz), k = keadaan(now, cfg), b = lokal(k.berikutPada, cfg.lokasi.tz)
    jam.textContent = `${dua(l.jam)}:${dua(l.menit)}:${dua(l.detik)}`
    ket.textContent = `Berikutnya ${k.label(k.berikut)} pukul ${dua(b.jam)}:${dua(b.menit)}, ${cfg.lokasi.nama}`
  }
  detak()
  timerBeranda = setInterval(detak, 1000)
}
const rute = () => { scrollTo(0, 0); aksi(async () => (HALAMAN[location.hash.slice(1)] ?? beranda)())() }
addEventListener('hashchange', () => cfg && rute())

// --- Masuk & pertama kali
async function siap() {
  // Samakan jam STB dengan HP. Dilakukan setiap kali pengurus membuka halaman ini.
  if (!LEWAT_PUSAT) await minta('POST', 'api/jam', { now: Date.now() })
  cfg = await minta('GET', 'api/config')
  rute()
}
const isianPin = (ket, baru) => el('label', {}, 'PIN', ket && el('small', {}, ket), el('input', { id: 'pin', type: 'password', inputMode: 'numeric', autocomplete: baru ? 'new-password' : 'current-password', maxLength: 12, required: true }))
const form = (tombol, kirimkan, ...isi) => el('form', { onsubmit: e => { e.preventDefault(); aksi(kirimkan)({ currentTarget: e.submitter }) } }, isi, el('button', {}, tombol))
function masuk() {
  halaman(null, el('h2', {}, 'Masuk'), form('Masuk', async () => { await minta('POST', 'api/masuk', { pin: $('pin').value }); await siap() }, isianPin()),
    el('p', { className: 'ket' }, 'Lupa PIN? Hubungi admin pusat, PIN bisa dibuat ulang dari jauh.'))
}
async function pertama() {
  cfg = await minta('GET', 'api/config')
  // PIN direset teknisi: data lama tetap dipakai, cukup buat PIN
  const baru = cfg.rev === 0
  if (baru) { cfg.nama = ''; cfg.lokasi = { nama: '' } }
  halaman(null, el('h2', {}, baru ? 'Atur layar masjid' : 'Buat PIN baru'), form('Selesai', async () => {
    if (!cfg.lokasi.nama) throw new Error('Pilih kota atau kabupaten dari daftar')
    await minta('POST', 'api/mulai', { pin: $('pin').value, config: baru ? { nama: cfg.nama, lokasi: cfg.lokasi } : undefined })
    await siap()
  }, baru && el('label', {}, 'Nama masjid', el('input', { required: true, maxLength: 60, placeholder: 'Contoh: Masjid Al-Ikhlas', oninput: e => { cfg.nama = e.target.value } })),
  baru && pilihKota(), isianPin('Buat 4 sampai 12 angka, lalu ingat baik-baik', true)))
}

aksi(async () => {
  kota = await (await fetch('kota.json')).json()
  $('kota').append(...kota.map(k => el('option', { value: k.nama })))
  let s
  try { s = await minta('GET', 'api/status') } catch (x) {
    // Layar mati atau internet masjid putus: beri tahu langkahnya, dan coba lagi sendiri
    halaman(null, el('h2', {}, 'Layar belum bisa dihubungi'), el('p', {}, x.message),
      LEWAT_PUSAT && el('ol', {}, ['Pastikan TV dan kotak STB menyala.', 'Pastikan internet masjid menyala.', 'Tanpa internet: di masjid, sambungkan HP ke WiFi masjid atau hotspot layar, lalu pindai kode di TV.'].map(t => el('li', {}, t))),
      el('button', { onclick: () => location.reload() }, 'Coba lagi'))
    return void setTimeout(() => location.reload(), 20000)
  }
  if (!s.jamSah && !LEWAT_PUSAT) await minta('POST', 'api/jam-awal', { now: Date.now() }) // cukup tersambung, tanpa PIN
  await (!s.siap ? pertama() : s.masuk ? siap() : masuk())
})()
