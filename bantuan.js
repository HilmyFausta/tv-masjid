// Dipakai bersama oleh server STB (server.js) dan server pusat (pusat/server.js)
import { readFileSync, writeFileSync, renameSync, existsSync, createReadStream, statSync, openSync, fsyncSync, closeSync } from 'node:fs'
import { join, extname } from 'node:path'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

// Tulis ke file sementara lalu ganti nama, supaya listrik mati di tengah jalan tidak merusak data
export function simpan(file, isi, mode = 0o666) {
  const tmp = file + '.tmp'
  writeFileSync(tmp, isi, { mode })
  const fd = openSync(tmp, 'r')
  fsyncSync(fd)
  closeSync(fd)
  renameSync(tmp, file)
}
export const bacaJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return null } }

const hash = (rahasia, garam) => scryptSync(rahasia, garam, 32)
export function buatHash(rahasia) {
  const garam = randomBytes(16).toString('hex')
  return { garam, hash: hash(rahasia, garam).toString('hex') }
}
export const cocokHash = (rahasia, h) => timingSafeEqual(hash(rahasia, h.garam), Buffer.from(h.hash, 'hex'))

export class Galat extends Error { constructor(kode, pesan) { super(pesan); this.kode = kode } }
export async function badan(req, maks) {
  const bagian = []
  let n = 0
  for await (const b of req) {
    if ((n += b.length) > maks) throw new Galat(413, 'File terlalu besar')
    bagian.push(b)
  }
  return Buffer.concat(bagian)
}
export async function badanJson(req, maks = 2e6) {
  let j
  try { j = JSON.parse(await badan(req, maks)) } catch (e) { throw e instanceof Galat ? e : new Galat(400, 'Data tidak terbaca') }
  return j && typeof j === 'object' ? j : {}
}

const TIPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' }
const TETAP = {
  '/': 'public/tv.html', '/admin': 'public/admin.html',
  '/lib/adhan.js': 'node_modules/adhan/lib/bundles/adhan.esm.min.js',
  '/lib/qrcode.js': 'node_modules/qrcode-generator/dist/qrcode.mjs',
  '/lib/font.woff2': 'node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2',
  '/lib/kufi.woff2': 'node_modules/@fontsource-variable/reem-kufi/files/reem-kufi-latin-wght-normal.woff2'
}
/** File halaman TV/admin untuk sebuah alamat, atau null. */
export function fileHalaman(pathname) {
  if (Object.hasOwn(TETAP, pathname)) return join(import.meta.dirname, TETAP[pathname])
  const publik = /^\/([a-z]+\.(?:js|css|json))$/.exec(pathname)
  return publik ? join(import.meta.dirname, 'public', publik[1]) : null
}
export function kirimFile(res, file) {
  if (!file || !existsSync(file) || !statSync(file).isFile()) throw new Galat(404, 'Tidak ditemukan')
  res.writeHead(200, { 'Content-Type': TIPE[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' })
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
}
export function kirimGalat(res, e, umum) {
  if (!(e instanceof Galat)) console.error(e)
  if (res.headersSent) return res.destroy()
  res.writeHead(e.kode ?? 500, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ galat: e instanceof Galat ? e.message : umum }))
}
export function kirimJson(res, isi) {
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(isi))
}

/** Pembatas tebakan sandi: 5 kali salah dikunci 1 menit, lalu 2, 4, ... sampai 60 menit. */
export function pembatas() {
  let gagal = 0, kali = 0, sampai = 0
  return {
    cek() { if (Date.now() < sampai) throw new Galat(429, `Terlalu banyak percobaan. Tunggu ${Math.ceil((sampai - Date.now()) / 60000)} menit.`) },
    salah() { if (++gagal >= 5) { gagal = 0; sampai = Date.now() + Math.min(60, 2 ** kali++) * 60000 } },
    benar() { gagal = kali = 0 }
  }
}
