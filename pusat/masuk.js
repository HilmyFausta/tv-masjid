const $ = id => document.getElementById(id)
$('cari').onsubmit = async e => {
  e.preventDefault()
  let galat
  try {
    const r = await fetch('/api/cari', { method: 'POST', body: JSON.stringify({ kode: $('kode').value }) }), j = await r.json()
    if (r.ok) return location.assign(`/m/${j.id}/admin`)
    galat = j.galat
  } catch { galat = 'HP tidak tersambung ke internet.' }
  $('pesan').textContent = galat
  $('pesan').className = 'tampil salah'
  setTimeout(() => { $('pesan').className = '' }, 6000)
}
