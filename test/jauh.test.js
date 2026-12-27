import test from 'node:test'
import assert from 'node:assert/strict'
import { cariAlamat } from '../jauh.js'

test('alamat pusat dicari lewat DNS publik, DNS router hanya cadangan', () => {
  const asli = (n, o, cb) => cb(null, 'router', 4), hasil = (f, n, o = {}) => { let h; f(n, o, (e, a) => { h = a }); return h }
  const jalan = cariAlamat('pusat.id', (n, cb) => cb(null, ['1.2.3.4']), asli)
  assert.equal(hasil(jalan, 'pusat.id'), '1.2.3.4')
  assert.deepEqual(hasil(jalan, 'pusat.id', { all: true }), [{ address: '1.2.3.4', family: 4 }])
  assert.equal(hasil(jalan, 'lain.id'), 'router')
  assert.equal(hasil(cariAlamat('pusat.id', (n, cb) => cb(new Error('diblokir')), asli), 'pusat.id'), 'router')
})
