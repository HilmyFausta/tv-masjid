const $ = id => document.getElementById(id)
function el(tag, sifat = {}, ...anak) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(sifat)) k in e ? (e[k] = v) : e.setAttribute(k, v)
  e.append(...anak.flat().filter(a => a != null && a !== false))
  return e
}
let timerPesan
function pesan(t, salah = false) {
  $('pesan').textContent = t
  $('pesan').className = 'tampil' + (salah ? ' salah' : '')
  clearTimeout(timerPesan)
  timerPesan = setTimeout(() => { $('pesan').className = '' }, salah ? 6000 : 2500)
}
async function minta(metode, url, isi, mentah) {
  let r
  try { r = await fetch(url, { method: metode, body: isi && JSON.stringify(isi) }) } catch { throw new Error('Tidak tersambung ke server pusat.') }
  if (r.ok && mentah) return r
  const j = await r.json().catch(() => ({ galat: 'Server tidak menjawab dengan benar.' }))
  if (!r.ok) throw Object.assign(new Error(j.galat), { kode: r.status })
  return j
}
const aksi = fn => async e => {
  e?.preventDefault?.()
  const t = e?.submitter ?? e?.currentTarget
  if (t && 'disabled' in t) t.disabled = true
  try { await fn(e) } catch (x) { pesan(x.message, true); if (x.kode === 401) formMasuk() }
  if (t && 'disabled' in t) t.disabled = false
}
const kirimAksi = (id, nama, arg, mentah) => minta('POST', '/api/utama/aksi', { id, nama, arg }, mentah)
const lama = ms => { const m = Math.max(0, Math.round(ms / 60000)); return m < 1 ? 'baru saja' : m < 60 ? `${m} menit` : m < 1440 ? `${Math.floor(m / 60)} jam` : `${Math.floor(m / 1440)} hari` }
const waktu = t => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

let data, timer, bersih = []
function halaman(judul, kembali, ...isi) {
  clearTimeout(timer)
  bersih.forEach(f => f())
  bersih = []
  $('isi').className = ''
  $('kepala').replaceChildren(...[kembali && el('button', { onclick: () => { location.hash = '' } }, '← Semua masjid'), el('h1', {}, judul), data && el('button', { onclick: aksi(async () => { await minta('POST', '/api/utama/keluar', {}); data = null; formMasuk() }) }, 'Keluar')].filter(Boolean))
  $('isi').replaceChildren(...isi.flat().filter(Boolean))
}

// --- Masuk
function formMasuk() {
  data = null
  const sandi = el('input', { type: 'password', autocomplete: 'current-password', required: true })
  halaman('Pusat TV Masjid', false, el('h2', {}, 'Masuk sebagai admin pusat'), el('form', { onsubmit: aksi(async () => { await minta('POST', '/api/utama/masuk', { sandi: sandi.value }); await mulai() }) }, el('label', {}, 'Sandi', sandi), el('button', {}, 'Masuk')),
    el('p', { className: 'ket' }, el('a', { href: '/' }, 'Saya pengurus masjid')))
  $('isi').className = 'sempit'
}
function formAtur(kunci) {
  const sandi = el('input', { type: 'password', autocomplete: 'new-password', minLength: 10, required: true })
  halaman('Pusat TV Masjid', false, el('h2', {}, 'Buat sandi admin pusat'), el('p', { className: 'ket' }, 'Dengan sandi ini kamu bisa mengendalikan semua layar masjid. Jangan pakai sandi yang sudah dipakai di tempat lain.'),
    el('form', { onsubmit: aksi(async () => { await minta('POST', '/api/utama/atur', { kunci, sandi: sandi.value }); history.replaceState(null, '', '/pusat'); await mulai() }) }, el('label', {}, 'Sandi baru', el('small', {}, 'Minimal 10 karakter'), sandi), el('button', {}, 'Simpan sandi')))
  $('isi').className = 'sempit'
}

// --- Semua masjid
const muat = async () => { data = await minta('GET', '/api/utama/masjid') }
const tertinggal = m => data.versi && m.kabar.versi && m.kabar.versi !== data.versi
function masalah(m) {
  const k = m.kabar
  if (!m.daring) return []
  return [!k.siap && 'Belum diatur pengurus', !k.jamSah && 'Jam belum benar', k.siap && (k.layar === null || k.layar > 120) && 'Layar TV tidak menampilkan halaman', tertinggal(m) && 'Belum versi terbaru', k.disk > 92 && 'Penyimpanan hampir penuh'].filter(Boolean)
}
const tanda = m => el('span', { className: 'tanda' + (m.daring ? '' : ' putus') }, m.daring ? 'Tersambung' : m.terakhir ? `Terputus ${lama(data.sekarang - m.terakhir)}` : 'Belum pernah tersambung')
const potret = new Map() // id -> { url, pada }
async function ambilPotret(id) {
  const b = await (await kirimAksi(id, 'layar', undefined, true)).blob()
  if (potret.has(id)) URL.revokeObjectURL(potret.get(id).url)
  const p = { url: URL.createObjectURL(b), pada: Date.now() }
  potret.set(id, p)
  return p
}
let cari = ''
async function daftar() {
  await muat()
  const sah = data.masjid.filter(m => m.sah), baru = data.masjid.filter(m => !m.sah)
  const wadah = el('div', { className: 'daftar' }), ringkas = el('div', { className: 'ringkas' })
  const gambar = () => {
    const semua = data.masjid.filter(m => m.sah), putus = semua.filter(m => !m.daring).length, perlu = semua.filter(m => masalah(m).length).length
    ringkas.replaceChildren(el('span', {}, el('b', {}, semua.length), 'masjid'), el('span', {}, el('b', {}, semua.length - putus), 'tersambung'), el('span', {}, el('b', {}, putus), 'terputus'), el('span', {}, el('b', {}, perlu), 'perlu dilihat'))
    const q = cari.toLowerCase()
    wadah.replaceChildren(...semua.filter(m => [m.id, m.kabar.nama, m.kabar.kota, m.catatan].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (a.daring - b.daring) || (masalah(b).length - masalah(a).length) || String(a.kabar.nama).localeCompare(b.kabar.nama))
      .map(m => el('a', { className: 'stb', href: '#' + m.id },
        el('div', { className: 'gambar' + (potret.has(m.id) ? ' ada' : '') }, potret.has(m.id) ? el('img', { src: potret.get(m.id).url, alt: 'Layar ' + m.kabar.nama }) : m.daring ? 'Mengambil gambar layar…' : 'Tidak ada gambar, layar terputus'),
        el('div', { className: 'teks' }, el('strong', {}, m.kabar.nama ?? m.id), el('small', {}, m.kabar.kota ?? ''), tanda(m), masalah(m).map(t => el('div', { className: 'peringatan' }, t)), m.antre.length > 0 && el('small', {}, 'Titipan menunggu: ' + m.antre.join(', '))))))
    if (!wadah.children.length) wadah.append(el('p', { className: 'ket' }, semua.length ? 'Tidak ada yang cocok.' : 'Belum ada masjid. Nyalakan STB yang tersambung internet; kodenya akan muncul di sini untuk disetujui.'))
  }
  halaman('Pusat TV Masjid', false,
    baru.map(m => el('div', { className: 'baru' }, el('div', {}, el('strong', {}, `STB baru: ${m.kabar.nama ?? '-'}`), el('small', {}, ` Kode ${m.id}, ${m.kabar.kota ?? ''}, daftar ${waktu(m.dibuat)}`)),
      el('button', { onclick: aksi(async () => { await minta('POST', '/api/utama/ubah', { id: m.id, sah: true }); pesan('Disetujui'); await daftar() }) }, 'Setujui'),
      el('button', { className: 'hapus', onclick: aksi(async () => { if (confirm(`Tolak STB ${m.id}?`)) { await minta('POST', '/api/utama/hapus', { id: m.id }); await daftar() } }) }, 'Tolak'))),
    ringkas,
    el('div', { className: 'alat' }, el('label', {}, 'Cari masjid', el('input', { type: 'search', value: cari, oninput: e => { cari = e.target.value; gambar() } })),
      el('button', { className: 'kedua', style: 'width:auto;margin:0', onclick: aksi(async () => {
        const s = data.masjid.filter(m => m.sah && tertinggal(m))
        if (!s.length) return pesan('Semua sudah versi terbaru')
        if (!confirm(`Perbarui ${s.length} layar? Yang terputus diperbarui saat tersambung lagi.`)) return
        for (const m of s) await kirimAksi(m.id, 'perbarui').catch(() => {})
        pesan('Permintaan pembaruan dikirim')
      }) }, 'Perbarui semua')),
    wadah,
    sah.length > 0 && el('h2', {}, 'Pengumuman untuk semua masjid'), sah.length > 0 && formPengumuman())
  gambar()
  let putaran = 0
  const ulang = async () => {
    try {
      await muat()
      if (data.masjid.filter(m => !m.sah).length !== baru.length) return void daftar()
      gambar()
      // Gambar layar diambil satu per satu supaya internet masjid tidak terbebani
      if (putaran++ % 6 === 0) for (const m of data.masjid.filter(m => m.sah && m.daring)) {
        if (!wadah.isConnected || document.hidden) break
        await ambilPotret(m.id).catch(() => {})
        gambar()
      }
    } catch (x) { if (x.kode === 401) return formMasuk() }
    if (wadah.isConnected) timer = setTimeout(ulang, 10000)
  }
  ulang()
}
function formPengumuman() {
  const t = el('textarea', { value: data.pengumuman, maxLength: 300, placeholder: 'Contoh: Awal Ramadan jatuh pada hari ...' })
  return el('form', { onsubmit: aksi(async () => { await minta('POST', '/api/utama/pengumuman', { teks: t.value }); pesan(t.value.trim() ? 'Tampil di teks berjalan semua masjid' : 'Pengumuman dihapus') }) }, el('p', { className: 'ket' }, 'Muncul di teks berjalan semua layar yang tersambung. Kosongkan untuk menghapus.'), t, el('button', {}, 'Simpan pengumuman'))
}

// --- Satu masjid
async function rinci(id) {
  await muat()
  const cariM = () => data.masjid.find(m => m.id === id)
  let m = cariM()
  if (!m) return void (location.hash = '')
  const android = m.kabar.jenis === 'android'
  const wStatus = el('div'), wInfo = el('dl'), wRiwayat = el('ul', { className: 'riwayat' })
  const gambarInfo = () => {
    const k = m.kabar
    wStatus.replaceChildren(tanda(m), ...masalah(m).map(t => el('div', { className: 'peringatan' }, t)), ...(m.antre.length ? [el('div', { className: 'ket' }, 'Dititipkan sampai tersambung lagi: ' + m.antre.join(', '))] : []))
    wInfo.replaceChildren(...Object.entries({
      'Kode': id, 'Kota': k.kota, 'STB': android ? 'Android' : 'Linux (Armbian)', 'Versi': k.versi + (tertinggal(m) ? ` (terbaru ${data.versi})` : ' (terbaru)'),
      'Jaringan': k.ip?.join(', '), 'WiFi tersimpan': k.wifi || 'Belum diatur', 'Menyala': k.hidup && lama(k.hidup * 1000), 'Memori / disk': k.ram && `${k.ram}% / ${k.disk ?? '?'}%`, 'Kabar terakhir': m.terakhir && waktu(m.terakhir)
    }).filter(([, v]) => v).flatMap(([n, v]) => [el('dt', {}, n), el('dd', {}, v)]))
    wRiwayat.replaceChildren(...m.riwayat.map(r => el('li', {}, el('time', {}, waktu(r.pada)), ' ', r.apa)))
  }
  gambarInfo()
  const segar = async () => { await muat(); m = cariM(); if (!m) return void (location.hash = ''); gambarInfo() }

  // Layar: gambar asli dari STB, berulang selama halaman terbuka
  const img = el('img', { alt: 'Layar TV masjid sekarang', className: android ? 'bisaketuk' : '', hidden: true }), ketLayar = el('p', {}, 'Mengambil gambar layar…')
  let hidup = true, timerLayar, sibuk = false
  const tampilkan = p => { img.src = p.url; img.hidden = false; ketLayar.textContent = `Gambar asli dari layar, pukul ${new Date(p.pada).toLocaleTimeString('id-ID')}` }
  if (potret.has(id)) tampilkan(potret.get(id))
  async function layar(sekali) {
    clearTimeout(timerLayar)
    if (!sibuk && !document.hidden) {
      sibuk = true
      try { tampilkan(await ambilPotret(id)) } catch (x) { ketLayar.textContent = `Gambar layar tidak bisa diambil: ${x.message}` }
      sibuk = false
    }
    if (hidup) timerLayar = setTimeout(layar, m.daring ? 4000 : 15000)
  }
  const tombol = nama => aksi(async () => { await kirimAksi(id, 'tombol', nama); setTimeout(layar, 500) })
  if (android) img.onclick = aksi(async e => {
    const r = img.getBoundingClientRect()
    await kirimAksi(id, 'ketuk', { x: (e.clientX - r.left) / r.width * img.naturalWidth, y: (e.clientY - r.top) / r.height * img.naturalHeight })
    setTimeout(layar, 600)
  })
  const jalan = (nama, label, tanya, sesudah) => el('button', { className: 'kedua', onclick: aksi(async () => {
    if (tanya && !confirm(tanya)) return
    const r = await kirimAksi(id, nama)
    pesan(r.titip ? 'Layar sedang terputus. Dijalankan begitu tersambung lagi.' : sesudah)
    await segar()
  }) }, label)

  // Perintah
  const keluaran = el('pre', { tabIndex: 0, ariaLabel: 'Hasil perintah' }, 'Hasil perintah tampil di sini.')
  const baris = el('input', { placeholder: 'Contoh: uptime', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, ariaLabel: 'Perintah' })
  const riwayat = []
  let posisi = 0
  baris.onkeydown = e => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    posisi = Math.max(0, Math.min(riwayat.length, posisi + (e.key === 'ArrowUp' ? -1 : 1)))
    baris.value = riwayat[posisi] ?? ''
  }
  const perintah = async teks => {
    if (!teks.trim()) return
    riwayat.push(teks); posisi = riwayat.length
    keluaran.textContent += `\n$ ${teks}\n`
    baris.value = ''
    try { const h = await kirimAksi(id, 'perintah', teks); keluaran.textContent += h.keluaran + (h.kode ? `[selesai dengan kode ${h.kode}]\n` : '') } catch (x) { keluaran.textContent += `[gagal: ${x.message}]\n` }
    keluaran.scrollTop = keluaran.scrollHeight
  }
  const SIAP = android
    ? { 'Catatan server': 'tail -n 40 ~/masjid.log', 'Jaringan': "adb -s 127.0.0.1:5555 shell ip -br -4 addr", 'Penyimpanan': 'df -h ~', 'Aplikasi di layar': "adb -s 127.0.0.1:5555 shell dumpsys window windows | grep mCurrentFocus" }
    : { 'Catatan server': 'journalctl -u tv-masjid -n 40 --no-pager', 'Jaringan': 'nmcli dev; ip -br -4 addr', 'Penyimpanan': 'df -h /', 'Suhu': 'cat /sys/class/thermal/thermal_zone0/temp' }

  // Pesan untuk pengurus masjid tanpa internet
  const kontak = el('input', { value: m.kontak, inputMode: 'tel', placeholder: '08…' }), catatan = el('textarea', { value: m.catatan, placeholder: 'Alamat pemasangan, jenis TV, dan lain-lain' })
  const teksMinta = () => `Assalamu'alaikum. Layar TV ${m.kabar.nama ?? 'masjid'} perlu tersambung internet sebentar untuk pembaruan. Mohon di dekat TV nyalakan hotspot HP dengan nama TVMASJID dan sandi 1234567890, lalu biarkan menyala 10 menit. Layar akan tersambung sendiri. Terima kasih.`
  const nomorWa = () => kontak.value.replace(/\D/g, '').replace(/^0/, '62')

  halaman(m.kabar.nama ?? id, true, el('div', { className: 'rinci' },
    el('div', {},
      el('div', { className: 'monitor' }, img, ketLayar),
      el('div', { className: 'deret' }, el('a', { href: `/m/${id}/admin`, target: '_blank' }, el('button', { type: 'button', tabIndex: -1 }, 'Buka pengaturan masjid')),
        jalan('muat-layar', 'Muat ulang layar', '', 'Layar dimuat ulang'), jalan('perbarui', 'Perbarui aplikasi', '', 'Pembaruan berjalan, 1 sampai 3 menit'), jalan('nyala-ulang', 'Nyalakan ulang STB', 'Nyalakan ulang STB ini? Layar mati sekitar 1 menit.', 'STB sedang dinyalakan ulang')),
      android && el('h2', {}, 'Remote'), android && el('p', { className: 'ket' }, 'Bisa juga mengetuk langsung pada gambar layar di atas.'),
      android && el('div', { className: 'remote' }, [['atas', '▲', 'Atas'], ['kiri', '◀', 'Kiri'], ['ok', 'OK', 'OK'], ['kanan', '▶', 'Kanan'], ['bawah', '▼', 'Bawah']].map(([n, t, l]) => el('button', { className: 'kedua', ariaLabel: l, onclick: tombol(n) }, t))),
      android && el('div', { className: 'remotelain' }, [['kembali', 'Kembali'], ['beranda', 'Beranda'], ['suara-turun', 'Suara −'], ['suara-naik', 'Suara +']].map(([n, t]) => el('button', { className: 'kedua', onclick: tombol(n) }, t))),
      el('h2', {}, 'Terminal'), el('p', { className: 'ket' }, 'Perintah dijalankan di STB, paling lama 60 detik.'),
      el('div', { className: 'remotelain' }, Object.entries(SIAP).map(([n, c]) => el('button', { className: 'kedua', onclick: aksi(() => perintah(c)) }, n))),
      keluaran, el('form', { className: 'perintah', onsubmit: aksi(() => perintah(baris.value)) }, baris, el('button', {}, 'Jalankan'))),
    el('div', {},
      el('h2', {}, 'Keadaan'), wStatus, el('br'), wInfo,
      m.kabar.tailscale && el('h2', {}, 'SSH dan ADB langsung'), m.kabar.tailscale && el('p', { className: 'ket' }, 'Dari laptop yang tersambung Tailscale:'),
      m.kabar.tailscale && (android ? [`ssh -p 8022 ${m.kabar.tailscale}`, `adb connect ${m.kabar.tailscale}:5555`, `scrcpy -s ${m.kabar.tailscale}:5555`] : [`ssh root@${m.kabar.tailscale}`]).map(t => el('p', {}, el('code', {}, t))),
      el('h2', {}, 'Pengurus masjid'), el('form', { onsubmit: aksi(async () => { await minta('POST', '/api/utama/ubah', { id, kontak: kontak.value, catatan: catatan.value }); pesan('Tersimpan') }) }, el('label', {}, 'Nomor WhatsApp', kontak), el('label', {}, 'Catatan', catatan), el('button', { className: 'kedua' }, 'Simpan')),
      el('h2', {}, 'Masjid tanpa internet'), el('p', { className: 'ket' }, 'Titipkan "Perbarui aplikasi", lalu minta pengurus menyalakan hotspot HP. Layar tersambung sendiri dan titipan dijalankan.'),
      el('button', { className: 'kedua', onclick: aksi(async () => { if (nomorWa()) return void open(`https://wa.me/${nomorWa()}?text=${encodeURIComponent(teksMinta())}`, '_blank', 'noopener'); await navigator.clipboard.writeText(teksMinta()); pesan('Pesan disalin') }) }, 'Kirim pesan minta hotspot'),
      el('h2', {}, 'Buat ulang PIN pengurus'), el('button', { className: 'kedua', onclick: aksi(async () => {
        const pin = prompt('PIN baru untuk pengurus (4 sampai 12 angka):')
        if (!pin) return
        await minta('POST', `/m/${id}/api/pin`, { pin }); pesan('PIN diganti. Beri tahu pengurus.')
      }) }, 'Ganti PIN'),
      el('h2', {}, 'Riwayat'), wRiwayat,
      el('h2', {}, 'Hapus'), el('button', { className: 'hapus', onclick: aksi(async () => { if (confirm('Hapus masjid ini dari pusat? Pengaturan di STB tidak hilang; STB akan muncul lagi sebagai STB baru.')) { await minta('POST', '/api/utama/hapus', { id }); location.hash = '' } }) }, 'Hapus dari pusat'))))
  bersih.push(() => { hidup = false; clearTimeout(timerLayar) })
  layar()
  const ulang = async () => { await segar().catch(x => x.kode === 401 && formMasuk()); if (hidup) timer = setTimeout(ulang, 8000) }
  timer = setTimeout(ulang, 8000)
}

const rute = () => { scrollTo(0, 0); return /^#[A-Z0-9]{8}$/.test(location.hash) ? rinci(location.hash.slice(1)) : daftar() }
async function mulai() {
  const atur = /^#atur=([a-f0-9]+)$/.exec(location.hash)?.[1]
  if (atur) return formAtur(atur)
  if (!(await minta('GET', '/api/utama/saya')).masuk) return formMasuk()
  await rute()
}
addEventListener('hashchange', aksi(async () => { if (data || location.hash.startsWith('#atur')) await mulai() }))
aksi(mulai)()
