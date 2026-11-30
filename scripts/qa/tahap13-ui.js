/* eslint-env node, browser */
// UI Tahap 13: diagram Mermaid dirender di peramban (bukan tiruan), ditolak bila berbahaya, disimpan sebagai gambar,
// sumbernya dapat dibuka lagi; ekspor memakai template LaTeX milik pengguna.
const { BASE, sleep, rec, body, waitText, noOverflow, shoot, register, login, run } = require('./ui-lib')

const TPL = '\\documentclass{article}\n\\begin{document}\n\\title{Contoh}\n\\maketitle\n\\section{X}\nCONTOH\n\\end{document}\n'
const click = (P, id) => P.evaluate((id) => { const e = document.querySelector(`[data-testid=${id}]`); if (e && !e.disabled) { e.click(); return true } return false }, id)
const tab = (P, label) => P.evaluate((label) => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.trim() === label)?.click(), label)
const setSource = (P, v) => P.$eval('[data-testid=diagram-source]', (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, v)
const rendered = (P) => P.waitForFunction(() => { const i = document.querySelector('[data-testid=diagram-preview]'); return i && i.complete && i.naturalWidth > 100 }, { timeout: 45000 }).then(() => true, () => false)

run(async ({ P, db, errors, csp }) => {
  const email = `uit13${Date.now()}@ui.test`
  const user = await register(db, { name: 'UI Diagram', email, ip: '198.19.130.1' })
  await login(P, email)
  const pid = await P.evaluate(async (tpl) => {
    const h = { 'content-type': 'application/json' }
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Proyek UI Diagram' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: h, body: JSON.stringify({ baseRevision: 0, source: '# Naskah UI Diagram\n\n## Introduction\nIsi asli.\n' }) })
    await fetch(`/api/projects/${id}/target/template`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': 'templatku.tex' }, body: tpl })
    return id
  }, TPL)
  const overflow = []
  const snap = async (name) => { overflow.push(...(await shoot(P, 'tahap13', name))) }
  const external = []
  P.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) external.push(r.url()) })
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')
  await tab(P, 'Gambar'); await P.waitForSelector('[data-testid=diagram-toggle]')
  await P.click('[data-testid=diagram-toggle]')
  await click(P, 'diagram-sample')
  rec('contoh diagram terisi; simpan nonaktif sebelum pratinjau', (await P.$eval('[data-testid=diagram-source]', (e) => e.value.startsWith('flowchart'))) && await P.$eval('[data-testid=diagram-save]', (e) => e.disabled))
  await click(P, 'diagram-render')
  rec('Mermaid benar-benar merender menjadi PNG di peramban', await rendered(P), await body(P).then((t) => t.slice(0, 200)))
  await P.$eval('[data-testid=diagram-preview]', (e) => e.scrollIntoView({ block: 'center' }))
  await snap('diagram-pratinjau')
  rec('PNG hasil render tidak kosong (ada piksel gelap)', await P.evaluate(() => { const i = document.querySelector('[data-testid=diagram-preview]'); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 120) dark++; return dark > 500 }))
  await click(P, 'diagram-save')
  rec('disimpan sebagai gambar dengan sumber diagram', await waitText(P, 'Diagram disimpan sebagai gambar') && await P.waitForSelector('[data-testid=figure-diagram]').then(() => true, () => false))
  const doc = await db.collection('figures').findOne({ userId: user._id })
  rec('database: PNG bersih dan sumber tersimpan', doc.mime === 'image/png' && doc.width > 100 && doc.diagramSource.startsWith('flowchart TD'), { w: doc.width })
  for (const [name, source] of [['sequence', 'sequenceDiagram\n  Penulis->>Sistem: unggah\n  Sistem-->>Penulis: hasil'], ['kelas', 'classDiagram\n  class Model {\n    +latih()\n  }\n  Model <|-- CNN'], ['pie', 'pie title Data\n  "Latih" : 80\n  "Uji" : 20']]) {
    await setSource(P, source); await click(P, 'diagram-render')
    rec(`jenis diagram ${name} dapat dirender`, await rendered(P), await body(P).then((t) => (t.match(/Diagram tidak[^.]+/) || [''])[0]))
  }
  await setSource(P, 'flowchart TD\n  A-->B\n  click A "https://evil.example"'); await click(P, 'diagram-render')
  rec('perintah click ditolak dengan alasan, tanpa pratinjau', await waitText(P, 'Tidak diizinkan: perintah click') && (await P.$('[data-testid=diagram-preview]')) === null)
  await setSource(P, 'flowchart TD\n  A[[[[ -->'); await click(P, 'diagram-render')
  rec('sintaks rusak: pesan jelas, halaman tetap utuh', await waitText(P, 'Diagram tidak dapat dirender') && (await P.$('[data-testid=diagram-source]')) !== null)
  await snap('diagram-galat')
  await setSource(P, '')
  await click(P, 'figure-diagram')
  rec('buka sumber diagram mengisi editor', await P.waitForFunction(() => document.querySelector('[data-testid=diagram-source]').value.startsWith('flowchart TD'), { timeout: 8000 }).then(() => true, () => false))
  rec('tidak ada permintaan ke alamat luar', external.length === 0, external.slice(0, 3).join(' '))

  await tab(P, 'Ekspor'); await P.waitForSelector('[data-testid=export-template]')
  const value = await P.$eval('[data-testid=export-template] option:nth-child(2)', (o) => o.value)
  await P.select('[data-testid=export-template]', value)
  rec('memilih template: peringatan pengisian tampil', await waitText(P, 'diisikan ke template Anda'))
  const zip = await P.evaluate(async (pid, t) => { const r = await fetch(`/api/projects/${pid}/export?template=${t}`); const b = new Uint8Array(await r.arrayBuffer()); return { s: r.status, pk: b[0] === 0x50 && b[1] === 0x4b, text: new TextDecoder().decode(b) } }, pid, value)
  rec('unduhan berisi naskah di template', zip.s === 200 && zip.pk && zip.text.includes('Isi asli.') && !zip.text.includes('CONTOH\n'))
  await snap('ekspor-template')
  const downloaded = P.waitForRequest((r) => /\/export(\?|$)/.test(r.url()) && !r.url().includes('format=json'), { timeout: 15000 }).then((r) => r.url(), () => '')
  await click(P, 'export-download'); await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]')
  rec('tombol unduh memakai template terpilih', (await downloaded).endsWith(`/export?template=${value}`), await downloaded)
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
  rec('tidak ada overflow pada tangkapan', overflow.length === 0, overflow.slice(0, 3).join(' | '))
  rec('tidak ada pelanggaran CSP dan pageerror', csp.length === 0 && errors.length === 0, JSON.stringify([...csp, ...errors].slice(0, 3)))
})
