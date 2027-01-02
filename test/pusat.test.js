import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'

// Satu server pusat dan dua STB sungguhan sebagai proses terpisah
const dir = mkdtempSync(join(tmpdir(), 'pusat-')), akar = join(import.meta.dirname, '..')
const proses = []
function jalan(file, env) {
  return new Promise((ok, gagal) => {
    const p = spawn(process.execPath, [file], { cwd: akar, env: { ...process.env, ...env } })
    proses.push(p)
    let log = ''
    p.stdout.on('data', d => { log += d; const port = /(?:localhost:|\(port )(\d+)/.exec(log)?.[1]; if (port) ok(`http://127.0.0.1:${port}`) })
    p.stderr.on('data', d => { log += d })
    p.on('exit', () => gagal(new Error(log)))
  })
}
after(() => { for (const p of proses) p.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }) })
const sampai = async (fn, ket) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)) } assert.fail('tidak terjadi: ' + ket) }
async function minta(url, metode, path, isi, kue = '') {
  const r = await fetch(url + path, { method: metode, headers: { cookie: kue }, body: isi && JSON.stringify(isi), redirect: 'manual' })
  const teks = await r.text()
  let j
  try { j = JSON.parse(teks) } catch {}
  return { kode: r.status, kue: r.headers.get('set-cookie'), isi: j, teks }
}

test('pusat: persetujuan, isolasi antar masjid, admin besar, titipan', async () => {
  const envPusat = { PORT_PUSAT: '0', DATA_PUSAT: join(dir, 'pusat'), ALAMAT_PUSAT: 'http://pusat.uji' }
  const pusat = await jalan('pusat/server.js', envPusat)
  const stb = n => jalan('server.js', { PORT: '0', DATA_DIR: join(dir, n), PUSAT: pusat, WIFI_ATUR: '', LAYAR_SSID: 'HOTSPOT', LAYAR_SANDI: 'rahasiahotspot' })
  const [a, b] = await Promise.all([stb('a'), stb('b')])
  for (const [u, pin] of [[a, '1111'], [b, '2222']]) assert.equal((await minta(u, 'POST', '/api/mulai', { pin, config: { nama: 'Masjid ' + pin } })).kode, 200)
  const kodeA = (await minta(a, 'GET', '/api/status')).isi.kode, kodeB = (await minta(b, 'GET', '/api/status')).isi.kode
  assert.match(kodeA, /^[A-HJ-NP-Z2-9]{8}$/)
  await sampai(async () => (await minta(pusat, 'POST', '/api/cari', { kode: kodeB.toLowerCase() })).kode === 200, 'STB terdaftar')
  assert.equal((await minta(pusat, 'GET', `/m/${kodeA}/api/status`)).kode, 403, 'belum disetujui')

  assert.equal((await minta(a, 'GET', '/api/status')).isi.aktif, false, 'layar terkunci sebelum disetujui')

  // Sandi admin besar: tautan sekali pakai
  const tautan = execFileSync(process.execPath, ['pusat/server.js', '--atur'], { cwd: akar, env: { ...process.env, ...envPusat }, encoding: 'utf8' })
  const kunci = /atur=([a-f0-9]+)/.exec(tautan)[1]
  assert.equal((await minta(pusat, 'POST', '/api/utama/atur', { kunci: 'salah', sandi: 'sandi-panjang' })).kode, 403)
  const atur = await minta(pusat, 'POST', '/api/utama/atur', { kunci, sandi: 'sandi-panjang' })
  assert.equal(atur.kode, 200)
  assert.equal((await minta(pusat, 'POST', '/api/utama/atur', { kunci, sandi: 'sandi-penyusup' })).kode, 403, 'tautan hanya sekali')
  const kueUtama = atur.kue.split(';')[0]
  for (const [m, p] of [['GET', '/api/utama/masjid'], ['POST', '/api/utama/aksi'], ['POST', '/api/utama/ubah'], ['POST', '/api/utama/hapus'], ['POST', '/api/utama/pengumuman']]) assert.equal((await minta(pusat, m, p, m === 'POST' ? { id: kodeA, nama: 'perintah', arg: 'id' } : undefined)).kode, 401, p)
  for (const id of [kodeA, kodeB]) await minta(pusat, 'POST', '/api/utama/ubah', { id, sah: true }, kueUtama)
  await sampai(async () => (await minta(a, 'GET', '/api/status')).isi.admin === `${pusat}/m/${kodeA}/admin`, 'QR menunjuk pusat')

  // Aktivasi berlaku selamanya: tetap aktif walau persetujuan dicabut (atau data pusat hilang) dan STB dinyalakan ulang
  assert.equal((await minta(b, 'GET', '/api/status')).isi.aktif, true)
  await minta(pusat, 'POST', '/api/utama/ubah', { id: kodeB, sah: false }, kueUtama)
  await sampai(async () => (await minta(b, 'GET', '/api/status')).isi.pusat.sah === false, 'dicabut')
  assert.equal((await minta(b, 'GET', '/api/status')).isi.aktif, true, 'tetap aktif')
  assert.equal(JSON.parse(readFileSync(join(dir, 'b/pusat.json'), 'utf8')).aktif, true, 'tersimpan di STB')
  await minta(pusat, 'POST', '/api/utama/ubah', { id: kodeB, sah: true }, kueUtama)
  await sampai(async () => (await minta(b, 'GET', '/api/status')).isi.pusat.sah, 'disetujui lagi')

  // Pengurus A masuk lewat internet; sesinya tidak berlaku di masjid B
  assert.equal((await minta(pusat, 'POST', `/m/${kodeA}/api/masuk`, { pin: '2222' })).kode, 401)
  const masuk = await minta(pusat, 'POST', `/m/${kodeA}/api/masuk`, { pin: '1111' })
  assert.equal(masuk.kode, 200)
  assert.ok(masuk.kue.includes(`Path=/m/${kodeA}/;`))
  const kueA = masuk.kue.split(';')[0]
  const cfg = (await minta(pusat, 'GET', `/m/${kodeA}/api/config`)).isi
  assert.equal((await minta(pusat, 'PUT', `/m/${kodeA}/api/config`, { ...cfg, nama: 'Al-Falah', tata: 'serambi' }, kueA)).isi.nama, 'Al-Falah')
  assert.equal((await minta(a, 'GET', '/api/config')).isi.tata, 'serambi')
  assert.equal((await minta(pusat, 'PUT', `/m/${kodeB}/api/config`, { ...cfg, nama: 'Dibajak' }, kueA)).kode, 401, 'sesi A di masjid B')
  assert.equal((await minta(pusat, 'POST', '/api/utama/aksi', { id: kodeA, nama: 'perintah', arg: 'id' }, kueA)).kode, 401, 'pengurus bukan admin besar')

  // Yang tidak boleh lewat internet, dan kepala palsu dari jaringan lokal
  await minta(a, 'POST', '/api/wifi', { ssid: 'x', sandi: 'sandiwifi1' })
  for (const p of ['/api/wifi-lokal', '/api/jam-awal', '/api/../server.js', '/gambar/..%2fpin.json']) assert.ok([400, 404, 405].includes((await minta(pusat, 'POST', `/m/${kodeA}${p}`, {}, kueUtama)).kode), p)
  assert.ok(!(await minta(pusat, 'GET', `/m/${kodeA}/api/status`)).teks.includes('rahasiahotspot'))
  const palsu = await fetch(`${b}/api/uji`, { method: 'POST', headers: { 'x-pusat': 'x', 'x-utama': '1' }, body: '{"fase":"ADZAN"}' })
  assert.equal(palsu.status, 401)

  // Admin besar: tanpa PIN, ganti PIN, perintah
  assert.equal((await minta(pusat, 'POST', `/m/${kodeB}/api/pin`, { pin: '3333' }, kueUtama)).kode, 200)
  assert.equal((await minta(b, 'POST', '/api/masuk', { pin: '3333' })).kode, 200)
  assert.equal((await minta(pusat, 'POST', '/api/utama/aksi', { id: kodeA, nama: 'perintah', arg: 'echo halo; exit 3' }, kueUtama)).isi.keluaran, 'halo\n')
  assert.equal((await minta(pusat, 'POST', '/api/utama/aksi', { id: kodeA, nama: 'constructor' }, kueUtama)).kode, 500)
  await minta(pusat, 'POST', '/api/utama/pengumuman', { teks: 'Halo semua' }, kueUtama)
  await sampai(async () => (await minta(b, 'GET', '/api/status')).isi.pengumuman === 'Halo semua', 'pengumuman')

  // STB lain tidak bisa mengaku sebagai A; layar terputus: 503 dan titipan disimpan
  const tiru = await fetch(`${pusat}/stb/aliran`, { method: 'POST', headers: { authorization: `Bearer ${kodeA}.${'0'.repeat(64)}` }, body: '{}' })
  assert.equal(tiru.status, 401)
  proses[1].kill('SIGKILL'); proses[2].kill('SIGKILL')
  await sampai(async () => (await minta(pusat, 'GET', `/m/${kodeA}/api/status`)).kode === 503, 'terputus')
  assert.equal((await minta(pusat, 'POST', '/api/utama/aksi', { id: kodeA, nama: 'perbarui' }, kueUtama)).isi.titip, true)
  await sampai(() => { try { return JSON.parse(readFileSync(join(dir, 'pusat/pusat.json'), 'utf8')).masjid[kodeA].antre.includes('perbarui') } catch { return false } }, 'titipan tersimpan')

  // Tebakan PIN dari satu alamat dikunci
  for (let i = 0; i < 5; i++) await minta(pusat, 'POST', '/api/utama/masuk', { sandi: 'tebak' })
  assert.equal((await minta(pusat, 'POST', '/api/utama/masuk', { sandi: 'sandi-panjang' })).kode, 429)
})
