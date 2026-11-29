/* eslint-env node, browser */
// UI usulan edit (tab Edit): daftar, perbandingan, terima, kedaluwarsa, tolak, lalu tab Ekspor. Penyedia AI palsu.
const { BASE, sleep, rec, body, waitText, clickText, noOverflow, shot, register, login, run } = require('./ui-lib')

const MD = '# Naskah UI Edit\n\n## Abstract\nAbstrak asli untuk uji tampilan usulan edit pada antarmuka.\n\n## Introduction\nPendahuluan asli.\n\n## References\n[1] A. Author, "Title," 2020.\n'
const EDITOR = 'textarea[aria-label="Editor naskah"]'
const DIFF = 'pre[aria-label="Perbandingan sebelum dan sesudah"]'
const hasButton = (P, label) => P.evaluate((label) => [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === label), label)

run(async ({ P, db, errors }) => {
  const email = `uied${Date.now()}@ui.test`
  await register(db, { name: 'UI Edit', email, ip: '198.19.20.20' })
  await login(P, email)
  const pid = await P.evaluate(async (md) => {
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Proyek UI Edit' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRevision: 0, source: md }) })
    return id
  }, MD)
  const project = () => P.evaluate(async (pid) => (await (await fetch(`/api/projects/${pid}`)).json()).data, pid)
  // usulan lewat agen (provider demo palsu), memakai API chat dari dalam halaman
  const propose = (section, text) => P.evaluate(async (pid, section, text) => {
    const r = await fetch(`/api/projects/${pid}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clientRequestId: `ui-${Date.now()}-${Math.floor(Math.random() * 1e9)}`, content: `[[tool:propose_edit ${JSON.stringify({ section, new_text: text, reason: 'Perjelas bagian ini' })}]] perbaiki` }) })
    await r.text()
  }, pid, section, text)
  const open = async () => { await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' }); await P.waitForSelector(EDITOR) }
  await propose('abstract', 'Abstrak baru hasil usulan yang lebih jelas.')
  await propose('introduction', 'Pendahuluan baru yang berbeda.')
  await open()

  rec('tab Edit dan Ekspor ada', (await clickText(P, 'button', 'Edit')) && await hasButton(P, 'Ekspor'))
  rec('penjelasan: AI hanya mengusulkan', await waitText(P, 'mengusulkan'))
  rec('daftar usulan tampil dengan status Menunggu keputusan', await waitText(P, 'Menunggu keputusan') && /Abstract/i.test(await body(P)))
  await clickText(P, 'ul button', 'Abstract')
  rec('diff before/after tampil (baris dihapus dan ditambah)', await waitText(P, 'Abstrak baru hasil usulan') && await P.evaluate((d) => !!document.querySelector(`${d} .bg-red-50`) && !!document.querySelector(`${d} .bg-green-50`), DIFF))
  rec('naskah belum berubah sebelum diterima', (await project()).currentVersion.source === MD)
  await shot(P, 'edit-desktop.png')
  rec('tombol Terima dan Tolak ada', await hasButton(P, 'Terima usulan') && await hasButton(P, 'Tolak'))
  await clickText(P, 'button', 'Terima usulan')
  rec('menerima usulan: pesan sukses versi 2', await waitText(P, 'Naskah menjadi versi 2'))
  const srv = await project()
  rec('naskah di server berisi teks baru dan versi 2', srv.currentVersion.number === 2 && srv.currentVersion.source.includes('Abstrak baru hasil usulan'))
  // usulan kedua kedaluwarsa karena versi dasar berubah
  await clickText(P, 'ul button', 'Introduction')
  rec('usulan dari versi lama ditampilkan Kedaluwarsa', await waitText(P, 'Kedaluwarsa'))
  rec('usulan kedaluwarsa: tidak ada tombol Terima', !(await hasButton(P, 'Terima usulan')))
  // tolak usulan baru
  await propose('conclusion', 'x')
  await propose('abstract', 'Abstrak alternatif yang akan ditolak pengguna.')
  await open()
  await clickText(P, 'button', 'Edit'); await waitText(P, 'Abstrak')
  await clickText(P, 'ul button', 'Abstract')
  await waitText(P, 'Abstrak alternatif')
  await clickText(P, 'button', 'Tolak')
  rec('menolak usulan: pesan naskah tidak berubah', await waitText(P, 'Usulan ditolak. Naskah tidak berubah.') && (await project()).currentVersion.number === 2)
  // Ekspor
  await clickText(P, 'button', 'Ekspor')
  rec('ekspor: peringatan sebelum submit dan tombol unduh', await waitText(P, 'Peringatan sebelum submit') && await P.evaluate(() => !!document.querySelector('[data-testid=export-download]')))
  rec('ekspor: Overleaf = unggah manual, tanpa klaim satu klik', (await body(P)).includes('Upload Project') && (await body(P)).includes('Impor satu klik belum tersedia'))
  rec('ekspor: template venue tidak disertakan dinyatakan', (await body(P)).includes('venue'))
  await shot(P, 'export-desktop.png')
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal di tab Ekspor', await noOverflow(P))
  await clickText(P, 'button', 'Edit'); await sleep(600)
  rec('mobile 375px: tanpa overflow horizontal di tab Edit', await noOverflow(P))
  rec('tidak ada pageerror JS', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})
