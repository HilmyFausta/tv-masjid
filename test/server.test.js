import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bacaDaftar } from '../wifi.js'

const dir = mkdtempSync(join(tmpdir(), 'masjid-'))
process.env.DATA_DIR = dir
process.env.PORT = '0'
const { server } = await import('../server.js')
if (!server.listening) await new Promise(r => server.once('listening', r))
const url = `http://127.0.0.1:${server.address().port}`
after(() => { server.closeAllConnections(); server.close(); rmSync(dir, { recursive: true }); setImmediate(() => process.exit()) })

let kue = ''
async function minta(metode, path, isi) {
  const r = await fetch(url + path, { method: metode, headers: { cookie: kue }, body: isi && (Buffer.isBuffer(isi) ? isi : JSON.stringify(isi)) })
  return { kode: r.status, kue: r.headers.get('set-cookie')?.split(';')[0], isi: await r.json().catch(() => null) }
}

test('alur pengurus: setup, simpan, bentrok, gambar, jam, PIN', async () => {
  for (const [m, p] of [['PUT', '/api/config'], ['POST', '/api/gambar'], ['POST', '/api/jam'], ['POST', '/api/pin'], ['POST', '/api/uji'], ['GET', '/api/wifi'], ['POST', '/api/wifi']]) assert.equal((await minta(m, p, m === 'GET' ? undefined : {})).kode, 401, p)
  assert.equal((await minta('POST', '/api/mulai', { pin: '12' })).kode, 400)
  const mulai = await minta('POST', '/api/mulai', { pin: '1234', config: { nama: 'Al-Ikhlas' } })
  assert.equal(mulai.kode, 200)
  assert.equal((await minta('POST', '/api/mulai', { pin: '9999' })).kode, 403)
  kue = mulai.kue

  const cfg = (await minta('GET', '/api/config')).isi
  assert.equal(cfg.nama, 'Al-Ikhlas')
  assert.ok(!JSON.stringify(cfg).includes('hash'))
  assert.equal((await minta('PUT', '/api/config', { ...cfg, nama: 'Baru' })).isi.nama, 'Baru')
  assert.equal((await minta('PUT', '/api/config', { ...cfg, nama: 'Usang' })).kode, 409)

  const jpg = Buffer.from('ffd8ffe000104a464946', 'hex')
  const { nama } = (await minta('POST', '/api/gambar', jpg)).isi
  assert.equal((await fetch(`${url}/gambar/${nama}`)).headers.get('content-type'), 'image/jpeg')
  assert.equal((await minta('POST', '/api/gambar', Buffer.from('<svg onload=alert(1)>'))).kode, 400)

  assert.equal((await minta('POST', '/api/jam', { now: 5 })).kode, 400)
  assert.equal((await minta('POST', '/api/jam', { now: Date.now() })).kode, 200)
  assert.equal((await minta('GET', '/api/status')).isi.jamSah, true)
  assert.equal((await minta('POST', '/api/jam-awal', { now: 1 })).kode, 403) // jam sudah sah: tanpa PIN ditolak

  // WiFi masjid: aplikasi STB (localhost) mengambil sandinya, halaman admin tidak pernah menampilkannya
  assert.equal((await minta('POST', '/api/wifi', { ssid: 'wifi A', sandi: 'pendek' })).kode, 400)
  assert.equal((await minta('POST', '/api/wifi', { ssid: 'wifi A', sandi: 'rahasia123' })).kode, 200)
  const perintah = (await minta('POST', '/api/wifi-lokal', { ssid: 'DIRECT-x', sandi: 'abc', tersambung: 'wifi A', daftar: ['wifi A'] })).isi
  assert.equal(perintah.masjid.sandi, 'rahasia123')
  const w = (await minta('GET', '/api/wifi')).isi
  assert.deepEqual([w.ssid, w.tersambung, w.daftar], ['wifi A', true, ['wifi A']])
  for (const p of ['/api/wifi', '/api/config', '/api/status']) assert.ok(!JSON.stringify((await minta('GET', p)).isi).includes('rahasia123'), p)

  const lama = kue
  kue = (await minta('POST', '/api/pin', { pin: '5678' })).kue
  const baru = kue
  kue = lama
  assert.equal((await minta('POST', '/api/uji', { fase: 'ADZAN' })).kode, 401, 'sesi lama harus gugur')
  kue = baru
  assert.equal((await minta('POST', '/api/uji', { fase: 'ADZAN' })).kode, 200)
})

test('file di luar folder publik tidak bisa diambil', async () => {
  for (const p of ['/server.js', '/data/pin.json', '/pin.json', '/gambar/..%2fpin.json', '/..%2fserver.js']) assert.equal((await fetch(url + p)).status, 404, p)
})

test('PIN dikunci setelah 5 kali salah', async () => {
  kue = ''
  for (let i = 0; i < 5; i++) assert.equal((await minta('POST', '/api/masuk', { pin: '0000' })).kode, 401)
  assert.equal((await minta('POST', '/api/masuk', { pin: '5678' })).kode, 429)
})

test('daftar WiFi nmcli: titik dua di nama, ganda, dan tersembunyi', () => {
  assert.deepEqual(bacaDaftar('wifi A:100\na\\:b:70\nwifi A:60\n:50\n'), ['wifi A', 'a:b'])
})

test('jam tetap benar saat jam sistem tiba-tiba dibetulkan NTP', async () => {
  // Jam sistem tertinggal 4 hari seperti STB yang lama dicabut, lalu melompat ke waktu benar saat menerima SIGUSR2. PATH kosong: tanpa timedatectl.
  const palsu = "const asli = Date.now; let s = -4 * 864e5; Date.now = () => asli() + s; process.on('SIGUSR2', () => { s = 0; console.log('LOMPAT') })"
  const p = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(palsu), 'server.js'], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, PUSAT: '', PATH: '', PORT: '0', DATA_DIR: join(dir, 'jam') } })
  try {
    const port = /localhost:(\d+)/.exec(String((await once(p.stdout, 'data'))[0]))[1]
    const selisih = async () => Math.abs((await (await fetch(`http://127.0.0.1:${port}/api/status`)).json()).now - Date.now())
    await fetch(`http://127.0.0.1:${port}/api/jam-awal`, { method: 'POST', body: JSON.stringify({ now: Date.now() }) }) // 403 bila jam internet sudah lebih dulu didapat
    assert.ok(await selisih() < 5000, 'sebelum melompat')
    p.kill('SIGUSR2')
    await once(p.stdout, 'data')
    assert.ok(await selisih() < 5000, 'sesudah melompat')
  } finally { p.kill('SIGKILL') }
})

test('jam dari NTP disimpan, jadi tetap sah setelah internet mati lama', async () => {
  const bin = join(dir, 'bin'), data = join(dir, 'ntp')
  mkdirSync(bin)
  writeFileSync(join(bin, 'timedatectl'), `#!${process.execPath}\nconsole.log('yes')\n`, { mode: 0o755 })
  const p = spawn(process.execPath, ['server.js'], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, PUSAT: '', PATH: bin, PORT: '0', DATA_DIR: data } })
  try {
    const port = /localhost:(\d+)/.exec(String((await once(p.stdout, 'data'))[0]))[1]
    let s
    for (let i = 0; i < 50 && !s?.jamSah; i++) { await new Promise(r => setTimeout(r, 50)); s = await (await fetch(`http://127.0.0.1:${port}/api/status`)).json() }
    assert.ok(s.jamSah && Math.abs(s.now - Date.now()) < 2000)
    assert.ok(JSON.parse(readFileSync(join(data, 'jam.json'), 'utf8')).jamNyala > 0)
  } finally { p.kill('SIGKILL') }
})
