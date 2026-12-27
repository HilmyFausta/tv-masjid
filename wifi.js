// WiFi masjid di STB Linux (NetworkManager). STB Android dilayani aplikasi stb/android/hotspot.
import { execFile } from 'node:child_process'

const NAMA = 'WIFI-MASJID', DEV = 'wlan0' // wlan1 dipakai hotspot layar
const nmcli = (...a) => new Promise((ok, gagal) => execFile('nmcli', a, { timeout: 60000, env: { ...process.env, LC_ALL: 'C' } }, (e, out, err) => e ? gagal(new Error((err || out || e.message).trim())) : ok(out)))

// Keluaran `nmcli -t -f SSID,SIGNAL`: titik dua di dalam nama ditulis \:
export const bacaDaftar = teks => [...new Set(teks.split('\n').map(b => b.slice(0, b.lastIndexOf(':')).replace(/\\(.)/g, '$1')).filter(Boolean))]

export async function pasang(wifi) {
  await nmcli('con', 'delete', NAMA).catch(() => {}) // belum pernah ada
  if (!wifi) return
  await nmcli('con', 'add', 'type', 'wifi', 'ifname', DEV, 'con-name', NAMA, 'ssid', wifi.ssid,
    'connection.autoconnect', 'yes', 'connection.autoconnect-priority', '10', 'connection.autoconnect-retries', '0',
    ...(wifi.sandi ? ['wifi-sec.key-mgmt', 'wpa-psk', 'wifi-sec.psk', wifi.sandi] : []))
  await nmcli('con', 'up', NAMA)
}
export const daftar = async () => bacaDaftar(await nmcli('-t', '-f', 'SSID,SIGNAL', 'dev', 'wifi', 'list', 'ifname', DEV))
export const tersambung = async () => (await nmcli('-g', 'GENERAL.CONNECTION', 'dev', 'show', DEV)).trim() === NAMA &&
  (await nmcli('-g', 'IP4.ADDRESS', 'dev', 'show', DEV)).trim() !== ''
