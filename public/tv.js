import { keadaan, lokal, WAKTU, SHOLAT } from './logika.js'
import qrcode from 'qrcode'

const $ = id => document.getElementById(id)
const HARI = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const dua = n => String(n).padStart(2, '0')
const rupiah = n => (n < 0 ? '−' : '') + 'Rp ' + Math.abs(n).toLocaleString('id-ID')
function el(tag, kelas, ...anak) {
  const e = document.createElement(tag)
  if (kelas) e.className = kelas
  e.append(...anak)
  return e
}
const isiTeks = (e, t) => { if (e.textContent !== t) e.textContent = t }

let cfg, status, selisih = 0
// Untuk mencoba tampilan di laptop: /?t=2026-12-25T11:30:00+07:00
const param = new URLSearchParams(location.search)
const paksa = Date.parse(param.get('t'))
// Dibuka sebagai pratinjau di HP admin: jangan dihitung sebagai layar TV, jangan berbunyi
const PRATINJAU = param.has('pratinjau')
const mulaiHalaman = Date.now()
const sekarang = () => (paksa ? paksa + Date.now() - mulaiHalaman : Date.now() + selisih)

async function ambilStatus() {
  try {
    const s = await (await fetch(document.hidden || PRATINJAU ? 'api/status' : 'api/status?tv=1')).json()
    selisih = s.now - Date.now()
    if (!cfg || s.rev !== cfg.rev) pasangConfig(await (await fetch('api/config')).json())
    if (status && s.nyala < status.nyala) location.reload() // server baru menyala (mis. setelah pembaruan): muat kode baru
    const pengumumanBaru = s.pengumuman !== status?.pengumuman
    status = s
    if (pengumumanBaru) pasangTeks()
  } catch (e) {
    // Server sedang memulai ulang: tampilan terakhir tetap jalan
    console.warn('server belum menjawab', e)
  }
  setTimeout(ambilStatus, 2000)
}

function pasangConfig(c) {
  cfg = c
  document.body.dataset.tema = c.tema
  document.body.dataset.tata = c.tata
  $('latar').style.backgroundImage = c.latar ? `url(gambar/${c.latar})` : ''
  $('latar').classList.toggle('foto', !!c.latar)
  $('nama').textContent = c.nama.replace(/-/g, '-\u2060') // Al-Ikhlas tidak terpotong di tanda hubung
  $('alamat').textContent = c.alamat
  $('logo').hidden = !c.logo
  if (c.logo) $('logo').src = 'gambar/' + c.logo
  pasangTeks()
  indeks = -1
  gantiSlide()
}

// --- Teks berjalan
let animasi
function pasangTeks() {
  const aktif = cfg.teks.filter(t => t.aktif && t.isi)
  if (status?.pengumuman) aktif.push({ isi: status.pengumuman })
  $('teks').replaceChildren(...aktif.map(t => el('span', '', t.isi)))
  animasi?.cancel()
  if (!aktif.length) return
  const lebar = $('teks').parentNode.clientWidth, panjang = $('teks').offsetWidth
  const kecepatan = lebar * (0.03 + cfg.kecepatan * 0.015) // px per detik
  animasi = $('teks').animate([{ transform: `translateX(${lebar}px)` }, { transform: `translateX(${-panjang}px)` }], { duration: (lebar + panjang) / kecepatan * 1000, iterations: Infinity })
}

// --- Agenda yang belum lewat, terdekat dulu
function agendaBerikut(maks) {
  const l = lokal(sekarang(), cfg.lokasi.tz), kini = `${l.y}-${dua(l.m)}-${dua(l.d)}`
  return cfg.agenda.filter(a => a.judul && a.tgl >= kini).sort((a, b) => (a.tgl + a.jam).localeCompare(b.tgl + b.jam)).slice(0, maks)
    .map(a => { const t = new Date(a.tgl + 'T00:00Z'); return { ...a, hari: a.tgl === kini ? 'Hari ini' : `${HARI[t.getUTCDay()]}, ${t.getUTCDate()} ${BULAN[t.getUTCMonth()].slice(0, 3)}` } })
}

// --- Slide
let indeks = -1, timerSlide
function daftarSlide() {
  const j = cfg.jumat
  const s = cfg.slide.filter(s => s.aktif && ({
    teks: s.isi || s.judul, gambar: s.gambar, kas: cfg.kas.length, rekening: cfg.rekening.nomor || cfg.rekening.qris, jumat: j.aktif && (j.khatib || j.imam || j.muadzin), agenda: agendaBerikut(1).length
  })[s.jenis])
  // QR admin hanya 5 menit pertama setelah STB menyala, supaya tidak dipindai jamaah
  if (status?.admin && status.nyala < 300) s.push({ jenis: 'qr', durasi: 12 })
  return s.length ? s : [{ jenis: 'teks', judul: '', isi: cfg.nama, sumber: cfg.alamat, durasi: 30 }]
}
const qr = url => {
  const q = qrcode(0, 'M')
  q.addData(url)
  q.make()
  const d = el('div', 'qr')
  d.innerHTML = q.createSvgTag({ scalable: true, margin: 2 })
  return d
}
function buatSlide(s) {
  const isi = el('div', 'isi')
  if (s.judul) isi.append(el('h2', '', s.judul))
  if (s.jenis === 'teks') {
    const b = el('p', 'besar', s.isi)
    const n = s.isi.length
    // Tata letak ramai: tulisan lebih kecil supaya gambar masjid tetap terlihat
    b.style.fontSize = (n < 60 ? 4.4 : n < 120 ? 3.4 : n < 220 ? 2.6 : n < 380 ? 2 : 1.6) * (cfg.tata === 'tenang' || n >= 220 ? 1 : 0.75) + 'rem'
    isi.append(b)
    if (s.sumber) isi.append(el('p', 'sumber', s.sumber))
  } else if (s.jenis === 'kas') {
    const bulan = Object.values(lokal(sekarang(), cfg.lokasi.tz)).slice(0, 2).map(dua).join('-')
    const total = f => cfg.kas.filter(f).reduce((a, k) => a + k.jumlah, 0)
    const kiri = el('div', 'kiri', 'Saldo saat ini', el('div', 'angka', rupiah(total(() => true))),
      el('div', '', 'Masuk bulan ini ', el('span', 'masuk', rupiah(total(k => k.jumlah > 0 && k.tgl.startsWith(bulan))))),
      el('div', '', 'Keluar bulan ini ', el('span', 'keluar', rupiah(-total(k => k.jumlah < 0 && k.tgl.startsWith(bulan))))))
    const baris = [...cfg.kas].sort((a, b) => b.tgl.localeCompare(a.tgl)).slice(0, 5).map(k => {
      const [, m, d] = k.tgl.split('-').map(Number)
      return el('tr', '', el('td', '', `${d} ${BULAN[m - 1].slice(0, 3)}`), el('td', '', k.ket), el('td', k.jumlah < 0 ? 'keluar' : 'masuk', rupiah(k.jumlah)))
    })
    isi.append(el('div', 'dua kasdua', kiri, el('table', '', ...baris)))
  } else if (s.jenis === 'rekening') {
    const r = cfg.rekening
    const nomor = [el('p', 'sumber', r.bank), el('p', 'angka', r.nomor), el('p', 'sumber', r.atasNama && 'a.n. ' + r.atasNama)]
    if (r.qris) {
      const q = el('img', 'qris')
      q.src = 'gambar/' + r.qris
      isi.append(el('div', 'dua qrisdua', q, el('div', '', ...(r.nomor ? nomor : [el('p', 'sumber', 'Pindai dengan aplikasi bank atau dompet digital')]))))
    } else isi.append(...nomor)
  } else if (s.jenis === 'jumat') {
    const p = el('div', 'petugas')
    for (const k of ['khatib', 'imam', 'muadzin']) if (cfg.jumat[k]) p.append(el('div', '', k[0].toUpperCase() + k.slice(1), el('b', '', cfg.jumat[k])))
    isi.append(p)
  } else if (s.jenis === 'agenda') {
    isi.append(el('table', 'agenda', ...agendaBerikut(4).map(a => el('tr', '', el('td', '', a.hari, el('small', '', a.jam)), el('td', '', a.judul, el('small', '', a.oleh))))))
  } else if (s.jenis === 'qr') {
    const langkah = status.jaringan === 'internet'
      ? ['1. Pindai kode ini dengan HP, pakai internet apa saja', '2. Masukkan PIN']
      : [`1. Sambungkan HP ke ${status.jaringan ? namaJaringan() : hotspotTeks()}`, `2. Pindai kode ini, atau buka ${status.admin}`]
    isi.append(el('div', 'dua pengurus', qr(status.admin), el('div', 'kiri', el('h2', '', 'Untuk pengurus: atur layar ini dari HP'), ...langkah.map(t => el('p', '', t)), cadangan())))
  }
  return isi
}
// Kecilkan slide sampai isinya muat, berapa pun panjang tulisan dan bentuk layarnya
function muatkan(isi) {
  if (!isi.classList.contains('isi')) return
  const gaya = getComputedStyle(isi), ruang = isi.clientHeight - parseFloat(gaya.paddingTop) - parseFloat(gaya.paddingBottom)
  const tinggi = isi.lastChild.getBoundingClientRect().bottom - isi.firstChild.getBoundingClientRect().top
  const besar = isi.querySelector('.besar')
  if (tinggi <= ruang) return
  if (besar) {
    const lain = tinggi - besar.offsetHeight
    let px = parseFloat(getComputedStyle(besar).fontSize)
    while (besar.offsetHeight > ruang - lain && px > 10) besar.style.fontSize = --px + 'px'
  } else for (const e of isi.children) e.style.zoom = ruang / tinggi
}
async function gantiSlide() {
  clearTimeout(timerSlide)
  const s = daftarSlide()
  indeks = (indeks + 1) % s.length
  const kini = s[indeks], rev = cfg.rev
  timerSlide = setTimeout(gantiSlide, kini.durasi * 1000)
  let baru
  if (kini.jenis === 'gambar') {
    baru = el('img', 'poster')
    baru.src = 'gambar/' + kini.gambar
    try { await baru.decode() } catch { baru = buatSlide({ jenis: 'teks', judul: kini.judul, isi: cfg.nama }) }
    if (rev !== cfg.rev) return
  } else baru = buatSlide(kini)
  $('slide').classList.add('ganti')
  setTimeout(() => {
    $('slide').replaceChildren(baru)
    muatkan(baru)
    $('slide').classList.remove('ganti')
    $('titik').replaceChildren(...(s.length > 1 ? s.map((_, i) => el('i', i === indeks ? 'kini' : '')) : []))
  }, 700)
}

// --- Bunyi
let audio
function bip(kali) {
  if (!cfg.bunyi || PRATINJAU) return
  audio ??= new AudioContext()
  for (let i = 0; i < kali; i++) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.5
    o.frequency.value = 880
    g.gain.setValueAtTime(0.2, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35)
    o.connect(g).connect(audio.destination)
    o.start(t)
    o.stop(t + 0.4)
  }
}

// --- Layar penuh
let kunciLayar = '', hitungEl
// Layar yang belum disetujui admin pusat (lihat LICENSE) hanya menampilkan cara menghubungi pemilik
const WA = '6285606384739'
const belumAktif = () => [el('div', 'atas', 'Layar ini belum diaktifkan'), qr(`https://wa.me/${WA}?text=${encodeURIComponent(`Assalamualaikum, saya mau mengaktifkan TV Masjid. Kode: ${status.kode ?? '-'}`)}`),
  el('div', 'bawah', 'Untuk memakai TV Masjid, hubungi Hilmy lewat WhatsApp 0856-0638-4739 atau pindai kode ini.'),
  el('div', 'alamat', 'tvmasjid.hilmy.web.id'), el('p', 'sumber', status.kode ? `Kode layar: ${status.kode}` : '')]
function relung(...anak) { return el('div', 'relung', ...anak) }
// shortcut: satu nama hotspot untuk semua masjid; pindahkan ke config kalau tiap masjid perlu nama sendiri
const HOTSPOT = 'TVMASJID'
// Hotspot STB sendiri: tulis nama dan sandinya, QR hanya untuk alamat pengaturan
const hotspotTeks = () => status.wifi ? `WiFi ${status.wifi.ssid} (sandi ${status.wifi.sandi})` : 'hotspot layar ini'
const namaJaringan = () => status.jaringan === 'masjid' ? 'WiFi masjid' : `WiFi ${status.jaringan}`
// Ada jaringan masjid: hotspot STB hanya jalan cadangan (sandi WiFi masjid berubah, atau LAN dan WiFi beda jaringan)
const cadangan = () => el('p', 'sumber', status.jaringan === 'internet' ? `Atau buka ${status.pusat.alamat.replace('https://', '')} dan ketik kode ${status.kode}`
  : status.jaringan && status.wifi && status.adminHotspot ? `Tidak terbuka? Pakai ${hotspotTeks()}, buka ${status.adminHotspot}` : '')
const pindai = pesan => status.admin
  ? [qr(status.admin), el('div', 'bawah', `${status.jaringan === 'internet' ? '' : `Sambungkan HP ke ${status.jaringan ? namaJaringan() : hotspotTeks()}, lalu pindai kode ini. `}${pesan}`),
    el('div', 'alamat', status.jaringan === 'internet' ? '' : status.admin), cadangan()]
  : [el('div', 'bawah', `Layar belum tersambung ke jaringan. Nyalakan hotspot HP bernama ${HOTSPOT}, layar akan tersambung sendiri.`)]
function pasangLayar(fase, k, nama) {
  const kunci = [fase, k.waktu, cfg.rev, status.admin, status.jaringan, status.adminHotspot, status.wifi?.ssid, status.kode].join()
  if (kunci === kunciLayar) return
  const awal = kunciLayar === ''
  kunciLayar = kunci
  document.body.dataset.fase = fase
  hitungEl = el('div', 'hitung')
  const p = $('penuh')
  if (fase === 'KUNCI') p.replaceChildren(relung(...belumAktif()))
  else if (fase === 'BELUM') p.replaceChildren(relung(el('div', 'atas', 'Selamat datang'), ...pindai('Pindai kode ini dengan HP untuk mengatur layar masjid')))
  else if (fase === 'JAM') p.replaceChildren(relung(el('div', 'atas', 'Jam perlu disamakan'), ...pindai('Listrik sempat mati sehingga jam belum tentu benar. Begitu halaman pengaturan terbuka di HP, jam layar mengikuti jam HP. Tidak perlu PIN.')))
  else if (fase === 'PRA') p.replaceChildren(relung(el('div', 'atas', `Menjelang ${nama}`), hitungEl, el('div', 'bawah', 'Mari bersiap dan mengambil air wudhu')))
  else if (fase === 'ADZAN') p.replaceChildren(relung(el('div', 'atas', 'Telah masuk waktu'), el('div', 'utama', nama), (hitungEl = el('div', 'atas')), el('div', 'bawah', 'Mari menjawab adzan')))
  else if (fase === 'IQAMAH') p.replaceChildren(relung(el('div', 'atas', `Iqamah ${nama}`), hitungEl, el('div', 'bawah', 'Luruskan dan rapatkan shaf. Mohon nonaktifkan HP.')))
  else if (fase === 'SHOLAT' || fase === 'JUMAT') {
    hitungEl = el('div', 'jamkecil')
    p.replaceChildren(el('div', 'tenang', hitungEl, el('p', '', fase === 'JUMAT' ? 'Khutbah dan sholat Jumat sedang berlangsung' : `Sholat ${nama} sedang berlangsung`), el('p', '', 'Mohon tenang dan nonaktifkan HP')))
  } else p.replaceChildren()
  if (!awal && fase === 'PRA') bip(2)
  if (!awal && fase === 'SHOLAT') bip(3)
}

// --- Jam jarum dan kolom samping (hanya tampil di tata letak yang ramai)
const SVG = (tag, sifat) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(sifat)) e.setAttribute(k, v); return e }
const jarum = [['jarum-jam', -48, 7], ['jarum-menit', -70, 4.5], ['jarum-detik', -76, 1.6]].map(([kelas, y, w]) => SVG('line', { class: kelas, x1: 0, y1: 12, x2: 0, y2: y, 'stroke-width': w }))
{
  const bintang = [0, 45].map(p => SVG('rect', { class: 'bintang', x: -62, y: -62, width: 124, height: 124, transform: `rotate(${p})` }))
  const garis = Array.from({ length: 60 }, (_, i) => SVG('line', { class: i % 5 ? 'menit' : 'jam', x1: 0, x2: 0, y1: -88, y2: i % 5 ? -84 : -79, transform: `rotate(${i * 6})` }))
  const angka = [12, 3, 6, 9].map(n => { const t = SVG('text', { x: Math.sin(n * Math.PI / 6) * 66, y: -Math.cos(n * Math.PI / 6) * 66 + 7 }); t.textContent = n; return t })
  $('analog').append(SVG('circle', { class: 'muka', r: 95 }), ...bintang, ...garis, ...angka, ...jarum, SVG('circle', { class: 'poros', r: 4.5 }))
}
let kunciSamping = ''
function gambarSamping() {
  const agenda = agendaBerikut(2), j = cfg.jumat, saldo = cfg.kas.reduce((a, k) => a + k.jumlah, 0)
  const kunci = JSON.stringify([cfg.rev, agenda, innerHeight])
  if (kunci === kunciSamping) return
  kunciSamping = kunci
  const kartu = (judul, ...isi) => el('div', 'kartu', el('h3', '', judul), ...isi)
  $('samping').replaceChildren(...[
    cfg.kas.length && kartu('Saldo kas', el('b', '', rupiah(saldo))),
    agenda.length && kartu('Agenda', ...agenda.map(a => el('p', '', el('small', '', [a.hari, a.jam].filter(Boolean).join(' ')), a.judul))),
    j.aktif && j.khatib && kartu('Khatib Jumat', el('p', '', j.khatib)),
    !agenda.length && cfg.rekening.nomor && kartu('Infaq ' + cfg.rekening.bank, el('b', '', cfg.rekening.nomor))
  ].filter(Boolean).slice(0, 3))
  const s = $('samping')
  $('analog').classList.toggle('sendiri', !s.children.length) // belum ada kas/agenda: jam mengisi kolomnya
  while (s.children.length > 1 && s.scrollHeight > s.clientHeight) s.lastChild.remove()
}

const jm = (ms, tz) => { const l = lokal(ms, tz); return `${dua(l.jam)}:${dua(l.menit)}` }
let kunciJadwal = ''
function gambar() {
  if (!cfg || !status) return
  const now = sekarang(), { tz } = cfg.lokasi, l = lokal(now, tz)
  const k = keadaan(now, cfg)
  let fase = k.fase
  if (status.uji) {
    fase = status.uji
    k.waktu ??= k.berikut
    k.sampai = now + 90000 - (now % 60000)
  }
  if (status.aktif === false) fase = 'KUNCI'
  else if (!status.siap) fase = 'BELUM'
  else if (!status.jamSah && !paksa) fase = 'JAM'
  pasangLayar(fase, k, k.waktu ? k.label(k.waktu) : '')

  isiTeks($('jm'), `${dua(l.jam)}:${dua(l.menit)}`)
  isiTeks($('dt'), dua(l.detik))
  isiTeks($('masehi'), `${HARI[l.hari]}, ${l.d} ${BULAN[l.m - 1]} ${l.y}`)
  isiTeks($('hijriah'), k.hijriah.teks)

  const sisa = Math.max(0, Math.ceil((k.sampai - now) / 1000))
  if (['PRA', 'IQAMAH'].includes(fase)) isiTeks(hitungEl, `${dua(Math.floor(sisa / 60))}:${dua(sisa % 60)}`)
  else if (fase === 'ADZAN' || fase === 'SHOLAT' || fase === 'JUMAT') isiTeks(hitungEl, `${dua(l.jam)}:${dua(l.menit)}`)

  const kj = [l.d, k.berikut, cfg.rev, k.jumat].join()
  if (kj !== kunciJadwal) {
    kunciJadwal = kj
    $('jadwal').replaceChildren(...WAKTU.map(w => el('div', 'waktu' + (w === k.berikut ? ' berikut' : ''), el('em', ''), el('span', '', k.label(w)), el('b', '', jm(k.jadwal[w], tz)),
      el('small', 'iq', SHOLAT.includes(w) && k.label(w) !== 'Jumat' ? 'Iqamah ' + jm(k.jadwal[w] + (cfg.adzan + cfg.iqamah[w]) * 60000, tz) : ''))))
  }
  const s = Math.max(0, Math.ceil((k.berikutPada - now) / 1000))
  isiTeks($('jadwal').children[WAKTU.indexOf(k.berikut)].firstChild, `− ${dua(Math.floor(s / 3600))}:${dua(Math.floor(s / 60) % 60)}:${dua(s % 60)}`)

  const sudut = [(l.jam % 12) * 30 + l.menit / 2, l.menit * 6 + l.detik / 10, l.detik * 6]
  jarum.forEach((g, i) => g.setAttribute('transform', `rotate(${sudut[i]})`))
  const w = k.jadwal
  $('latar').dataset.langit = now < w.imsak ? 'malam' : now < w.terbit ? 'subuh' : now < w.ashar ? 'siang' : now < w.maghrib ? 'sore' : now < w.isya ? 'senja' : 'malam'
  gambarSamping()

  // Geser sedikit tiap menit supaya gambar tidak membekas di monitor
  const g = [[0, 0], [3, 2], [-3, 3], [2, -3], [-2, -2]][l.menit % 5]
  $('geser').style.transform = `translate(${g[0]}px, ${g[1]}px)`
  const tenang = document.querySelector('.tenang')
  if (tenang) tenang.style.transform = `translate(${(l.menit % 7 - 3) * 5}vw, ${(l.menit % 5 - 2) * 8}vh)`
}
function detak() {
  gambar()
  setTimeout(detak, 1000 - (sekarang() % 1000) + 5)
}

addEventListener('resize', () => cfg && pasangTeks())
document.fonts.load('600 20px Jakarta').then(() => cfg && pasangTeks())
// Wake Lock hanya ada di localhost/HTTPS; di STB layar juga dijaga oleh pengaturan kiosk
const jaga = () => navigator.wakeLock?.request('screen').catch(() => {})
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && jaga())
jaga()
await ambilStatus()
detak()
