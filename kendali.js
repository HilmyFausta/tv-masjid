// Kendali jarak jauh oleh admin besar: layar, tombol, mulai ulang, perintah. Dipanggil hanya lewat server pusat.
import { execFile, spawn } from 'node:child_process'
import { join } from 'node:path'
import { networkInterfaces, totalmem, freemem, uptime } from 'node:os'
import { statfsSync } from 'node:fs'

export const ANDROID = !!process.env.PREFIX?.includes('com.termux')
const DIR = import.meta.dirname
const jalankan = (cmd, arg, opsi = {}) => new Promise((ok, gagal) =>
  execFile(cmd, arg, { timeout: 20000, maxBuffer: 2e7, encoding: 'buffer', ...opsi }, (e, out, err) => e ? gagal(new Error((err?.toString() || e.message).trim().slice(0, 500))) : ok(out)))

// STB Android: adb di dalam Termux ke STB itu sendiri, supaya punya izin memotret dan menekan tombol
const ADB = '127.0.0.1:5555'
async function adb(...arg) {
  const opsi = { timeout: 25000 }
  try { return await jalankan('adb', ['-s', ADB, ...arg], opsi) } catch {
    await jalankan('adb', ['disconnect', ADB]).catch(() => {})
    await jalankan('adb', ['connect', ADB])
    return jalankan('adb', ['-s', ADB, ...arg], opsi)
  }
}
const URL_TV = 'http://127.0.0.1:8080/'
const bukaTv = ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', URL_TV, '-n', 'com.phlox.tvwebbrowser/.activity.main.MainActivity']
const TOMBOL = { atas: 19, bawah: 20, kiri: 21, kanan: 22, ok: 23, kembali: 4, beranda: 3, 'suara-naik': 24, 'suara-turun': 25 }
const angka = v => { const n = Math.round(Number(v)); if (!(n >= 0 && n < 10000)) throw new Error('Titik tidak sah'); return String(n) }
const systemctl = (...a) => jalankan('systemctl', a)

export const AKSI = {
  // Potret layar yang sebenarnya, bukan gambar ulang
  async layar() {
    if (ANDROID) return { tipe: 'image/png', isi: await adb('exec-out', 'screencap', '-p') }
    const uid = process.getuid()
    return { tipe: 'image/jpeg', isi: await jalankan('grim', ['-t', 'jpeg', '-q', '70', '-s', '0.67', '-'], { env: { ...process.env, XDG_RUNTIME_DIR: `/run/user/${uid}`, WAYLAND_DISPLAY: 'wayland-0' } }) }
  },
  async tombol(nama) {
    if (!ANDROID) throw new Error('Tombol remote hanya ada di STB Android')
    if (!Object.hasOwn(TOMBOL, nama)) throw new Error('Tombol tidak dikenal')
    await adb('shell', 'input', 'keyevent', String(TOMBOL[nama]))
  },
  async ketuk({ x, y } = {}) {
    if (!ANDROID) throw new Error('Ketuk layar hanya ada di STB Android')
    await adb('shell', 'input', 'tap', angka(x), angka(y))
  },
  async 'muat-layar'() {
    if (!ANDROID) return void await systemctl('restart', '--no-block', 'tv-masjid-layar.service')
    await adb('shell', 'am', 'force-stop', 'com.phlox.tvwebbrowser')
    await adb(...bukaTv)
  },
  async perbarui() {
    if (!ANDROID) return void await systemctl('start', '--no-block', 'tv-masjid-perbarui.service')
    spawn('sh', [join(DIR, 'stb/perbarui.sh')], { detached: true, stdio: 'ignore' }).unref()
  },
  async 'nyala-ulang'() {
    // Ditunda supaya jawaban sempat terkirim
    if (ANDROID) await adb('get-state')
    setTimeout(() => (ANDROID ? adb('reboot') : systemctl('reboot')).catch(e => console.error('nyala-ulang:', e.message)), 1500)
  },
  perintah: teks => new Promise(ok => {
    const [cmd, arg] = ['sh', ['-c', String(teks)]]
    execFile(cmd, arg, { timeout: 60000, maxBuffer: 2e5, cwd: DIR }, (e, out, err) => ok({ keluaran: out + err, kode: e ? e.code ?? (e.killed ? 'dihentikan setelah 60 detik' : 1) : 0 }))
  })
}

let versi = ''
execFile('git', ['log', '-1', '--format=%h'], { cwd: DIR }, (e, out) => { versi = e ? '' : out.trim() })
export function perangkat() {
  const ip = Object.entries(networkInterfaces()).flatMap(([n, a]) => a.filter(i => i.family === 'IPv4' && !i.internal).map(i => ({ n, ip: i.address })))
  const disk = (() => { try { const d = statfsSync(DIR); return Math.round((1 - d.bavail / d.blocks) * 100) } catch { return null } })()
  return {
    jenis: ANDROID ? 'android' : 'linux', versi, ram: Math.round((1 - freemem() / totalmem()) * 100), disk, hidup: Math.round(uptime()),
    ip: ip.filter(i => !/^(docker|br-|veth)/.test(i.n)).map(i => `${i.n} ${i.ip}`),
    tailscale: ip.find(i => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.ip))?.ip ?? null
  }
}
