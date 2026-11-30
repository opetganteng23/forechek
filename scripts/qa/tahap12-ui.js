/* eslint-env node, browser */
// UI Tahap 12: unggah gambar, tolak SVG, lengkapi alt dan caption, pemeriksaan, salin kode, hapus, pratinjau benar-benar tampil.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { BASE, sleep, rec, body, waitText, noOverflow, shoot, register, login, run } = require('./ui-lib')
const { makePng } = require('../../packages/figures/test/fixtures')

const click = (P, id, i = 0) => P.evaluate((id, i) => { const e = document.querySelectorAll(`[data-testid=${id}]`)[i]; if (e && !e.disabled) { e.click(); return true } return false }, id, i)
const tab = (P, label) => P.evaluate((label) => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.trim() === label)?.click(), label)

run(async ({ P, db, errors, csp }) => {
  const email = `uit12${Date.now()}@ui.test`
  const user = await register(db, { name: 'UI Gambar', email, ip: '198.19.120.1' })
  await login(P, email)
  const pid = await P.evaluate(async () => {
    const h = { 'content-type': 'application/json' }
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Proyek UI Gambar' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: h, body: JSON.stringify({ baseRevision: 0, source: '# Naskah UI Gambar\n\n## Pendahuluan\nLihat \\ref{fig:alur}.\n' }) })
    return id
  })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-t12-'))
  const file = (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data); return f }
  const overflow = []
  const snap = async (name) => { overflow.push(...(await shoot(P, 'tahap12', name))) }
  const pick = async (f) => (await P.$('[data-testid=figure-file]')).uploadFile(f)
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')
  await tab(P, 'Gambar'); await P.waitForSelector('[data-testid=figure-file]')
  rec('tab Gambar: keadaan kosong dan penjelasan batas serta metadata', await waitText(P, 'Belum ada gambar') && (await body(P)).includes('metadata lain dibuang') && (await body(P)).includes('SVG tidak diterima'))
  await snap('gambar-kosong')
  await pick(file('jahat.png', '<svg><script>alert(1)</script></svg>'))
  rec('SVG berkedok PNG ditolak dengan pesan jelas', await waitText(P, 'Hanya gambar PNG dan JPEG'))
  await pick(file('alur.png', makePng(800, 400, { noise: false })))
  await P.waitForSelector('[data-testid=figure-item]')
  rec('unggah berhasil: kartu gambar dan pemeriksaan tampil', await waitText(P, 'Gambar diunggah') && (await body(P)).includes('Teks alternatif belum diisi') && (await body(P)).includes('fig:alur'))
  rec('pratinjau gambar benar-benar termuat (CSP tidak memblokir)', await P.waitForFunction(() => { const i = document.querySelector('[data-testid=figure-item] img'); return i && i.complete && i.naturalWidth === 800 }, { timeout: 15000 }).then(() => true, () => false))
  await snap('gambar-belum-lengkap')
  const type = async (id, v) => { await P.click(`[data-testid=figure-${id}]`, { count: 3 }); await P.keyboard.down('Control'); await P.keyboard.press('KeyA'); await P.keyboard.up('Control'); await P.keyboard.type(v) }
  await type('altText', 'Diagram alur penelitian'); await type('caption', 'Alur penelitian'); await type('label', 'fig:alur')
  await click(P, 'figure-save')
  rec('perubahan disimpan dan temuan hilang', await waitText(P, 'Perubahan disimpan.') && await P.waitForFunction(() => !document.querySelector('[data-testid=figure-checks]'), { timeout: 15000 }).then(() => true, () => false))
  rec('potongan kode memakai label dan nama berkas ekspor', (await body(P)).includes('![Diagram alur penelitian](figures/fig-alur.png)'))
  await P.browserContext().overridePermissions(BASE, ['clipboard-read', 'clipboard-sanitized-write']).catch(() => {})
  await click(P, 'figure-copy')
  rec('tombol salin memberi umpan balik', await P.waitForFunction(() => /Disalin\.|Salin manual/.test(document.body.innerText), { timeout: 8000 }).then(() => true, () => false))
  await snap('gambar-lengkap')
  await click(P, 'figure-delete'); await P.waitForSelector('[data-testid=confirm-cancel]'); await P.click('[data-testid=confirm-cancel]'); await sleep(400)
  rec('batal hapus: gambar tetap ada', (await db.collection('figures').countDocuments({ userId: user._id })) === 1)
  await click(P, 'figure-delete'); await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]')
  rec('hapus: kartu hilang', await waitText(P, 'Gambar dihapus.') && (await db.collection('figures').countDocuments({ userId: user._id })) === 0)
  await pick(file('lebar.png', makePng(320, 200)))
  rec('resolusi rendah diperingatkan', await waitText(P, 'kemungkinan buram'))
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
  rec('tidak ada overflow pada tangkapan', overflow.length === 0, overflow.slice(0, 3).join(' | '))
  rec('tidak ada pelanggaran CSP dan pageerror', csp.length === 0 && errors.length === 0, JSON.stringify([...csp, ...errors].slice(0, 3)))
  fs.rmSync(dir, { recursive: true, force: true })
})
