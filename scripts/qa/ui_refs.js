/* eslint-env node, browser */
// UI tab Referensi: pencarian, verifikasi, duplikat, entri manual, sitasi karangan di chat, hapus, mobile. Penyedia literatur fixture.
const { BASE, sleep, rec, body, waitText, clickText, noOverflow, shot, register, login, run } = require('./ui-lib')

async function fill(p, sel, value) {
  await p.click(sel)
  await p.keyboard.down('Control'); await p.keyboard.press('KeyA'); await p.keyboard.up('Control'); await p.keyboard.press('Backspace')
  if (value) await p.type(sel, value)
}
const listCount = async (P) => Number((await body(P)).match(/Daftar referensi proyek \((\d+)\)/)?.[1] ?? NaN)

run(async ({ P, db, errors }) => {
  const email = `uiref${Date.now()}@ui.test`
  await register(db, { name: 'UI Ref', email, ip: '198.19.8.8' })
  await login(P, email)
  const pid = await P.evaluate(async () => (await (await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Proyek UI Referensi' }) })).json()).data.project._id)
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')

  rec('tab Referensi ada', await clickText(P, 'button', 'Referensi'))
  rec('keadaan kosong + penjelasan kandidat vs terverifikasi', await waitText(P, 'Belum ada referensi') && (await body(P)).includes('kandidat'))

  // pencarian
  const search = async (q) => { await fill(P, '#lit-q', q); await clickText(P, 'button', 'Cari') }
  await P.waitForSelector('#lit-q')
  await search('adaptive sparse attention language')
  rec('hasil pencarian tampil dengan provider dan waktu', await waitText(P, 'Diambil') && await waitText(P, 'fixture'))
  rec('keterbatasan cakupan ditampilkan (kandidat bukan referensi; Garuda belum)', (await body(P)).includes('KANDIDAT') && (await body(P)).includes('Garuda'))
  rec('provider fixture diberi label data uji', (await body(P)).includes('Data uji (fixture), bukan sumber nyata'))
  await search('reproducibility machine learning pipelines')
  rec('kandidat tanpa DOI diberi peringatan', await waitText(P, 'Tanpa DOI: tidak dapat berstatus terverifikasi'))

  // tambah kandidat ber-DOI
  await search('adaptive sparse attention language'); await sleep(1500)
  rec('tambah kandidat -> terverifikasi', await clickText(P, 'button', 'Verifikasi dan tambahkan') && await waitText(P, 'Referensi ditambahkan setelah lolos verifikasi') && await waitText(P, 'wulandari2021adaptive'))
  rec('daftar menampilkan status Terverifikasi + asal + waktu pemeriksaan', (await body(P)).includes('Terverifikasi') && (await body(P)).includes('Diperiksa'))
  rec('tambah ulang -> pesan duplikat jelas', (await clickText(P, 'button', 'Verifikasi dan tambahkan')) && await waitText(P, 'Referensi ini sudah ada di daftar'))

  // kandidat tanpa DOI tidak bisa ditambah
  await search('reproducibility machine learning pipelines'); await sleep(1500)
  await clickText(P, 'button', 'Verifikasi dan tambahkan')
  rec('kandidat tanpa DOI ditolak dengan alasan', await waitText(P, 'belum lolos verifikasi sehingga tidak dapat ditambahkan'))

  // manual: DOI palsu
  await fill(P, '#m-doi', '10.99999/fx.9999.999'); await fill(P, '#m-title', 'Makalah Karangan Pengguna'); await fill(P, '#m-authors', 'Fiktif Nama'); await fill(P, '#m-year', '2022')
  await clickText(P, 'button', 'Periksa')
  rec('verifikasi manual DOI palsu -> Belum terverifikasi + alasan', await waitText(P, 'DOI tidak ditemukan di sumber') && (await body(P)).includes('Belum terverifikasi'))
  await clickText(P, 'button', 'Periksa dan simpan')
  rec('simpan manual: tersimpan dengan status "Belum terverifikasi" (bukan terverifikasi)', await waitText(P, 'Disimpan sebagai') && await waitText(P, 'nama2022makalah'))

  // sitasi karangan di chat tidak lolos (integrasi UI)
  await clickText(P, 'button', 'Chat'); await P.waitForSelector('#chat-input')
  await P.click('#chat-input'); await P.type('#chat-input', '[[say:Lihat \\cite{wulandari2021adaptive} dan \\cite{halusinasi2024ai}.]]'); await P.keyboard.press('Enter')
  rec('chat: sitasi sah dipertahankan, sitasi karangan diganti penanda', await waitText(P, '[referensi belum terverifikasi]') && await P.evaluate(() => { const bubbles = [...document.querySelectorAll('[role=log] .bg-base-muted')]; const t = bubbles.length ? bubbles[bubbles.length - 1].innerText : ''; return t.includes('wulandari2021adaptive') && !t.includes('halusinasi2024ai') }))

  // verifikasi ulang & hapus
  await clickText(P, 'button', 'Referensi'); await waitText(P, 'Daftar referensi proyek')
  rec('verifikasi ulang berjalan', await clickText(P, 'button', 'Verifikasi ulang') && await waitText(P, 'selesai.'))
  const before = await listCount(P)
  await clickText(P, 'button', 'Hapus')
  await sleep(1500)
  const after = await listCount(P)
  rec('hapus referensi mengurangi daftar', after === before - 1, `${before}->${after}`)

  // aksesibilitas + mobile
  rec('semua input tab Referensi berlabel', await P.evaluate(() => { const els = [...document.querySelectorAll('#lit-q,#lit-y,#m-doi,#m-year,#m-title,#m-authors')]; return els.length === 6 && els.every((e) => document.querySelector(`label[for="${e.id}"]`)) }))
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
  await shot(P, 'refs-mobile.png')
  await P.setViewport({ width: 1280, height: 900 }); await shot(P, 'refs-desktop.png')
  rec('tidak ada pageerror JS', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})
