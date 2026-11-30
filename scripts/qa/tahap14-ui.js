/* eslint-env node, browser */
// UI Tahap 14: grafik dari CSV (digambar sungguhan), impor draw.io lalu pratinjau dan simpan, unduh draw.io, ekspor Word.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { BASE, sleep, rec, body, waitText, noOverflow, shoot, register, login, run } = require('./ui-lib')

const DRAW = '<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="a" value="Mulai" vertex="1"/><mxCell id="b" value="Selesai" vertex="1"/><mxCell id="e" edge="1" source="a" target="b"/></root></mxGraphModel></diagram></mxfile>'
const CSV = 'Metode,Akurasi latih,Akurasi uji\nRegresi,0.81,0.78\nPohon,0.92,0.80\nHutan acak,0.95,0.88'
const click = (P, id) => P.evaluate((id) => { const e = document.querySelector(`[data-testid=${id}]`); if (e && !e.disabled) { e.click(); return true } return false }, id)
const tab = (P, label) => P.evaluate((label) => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.trim() === label)?.click(), label)
const set = (P, id, v) => P.$eval(`[data-testid=${id}]`, (el, v) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, v)
const loaded = (P, id) => P.waitForFunction((id) => { const i = document.querySelector(`[data-testid=${id}]`); return i && i.complete && i.naturalWidth > 100 }, { timeout: 45000 }, id).then(() => true, () => false)

run(async ({ P, db, errors, csp }) => {
  const email = `uit14${Date.now()}@ui.test`
  const user = await register(db, { name: 'UI Ekspor', email, ip: '198.19.140.1' })
  await login(P, email)
  const pid = await P.evaluate(async () => {
    const h = { 'content-type': 'application/json' }
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Proyek UI Ekspor' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: h, body: JSON.stringify({ baseRevision: 0, source: '# Naskah UI Ekspor\n\n## Introduction\nIsi untuk Word \\cite{tidakada}.\n' }) })
    return id
  })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-t14-'))
  const file = (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data); return f }
  const overflow = []
  const snap = async (name) => { overflow.push(...(await shoot(P, 'tahap14', name))) }
  const figures = () => db.collection('figures').find({ userId: user._id }).sort({ createdAt: 1 }).toArray()
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')
  await tab(P, 'Gambar'); await P.waitForSelector('[data-testid=chart-toggle]')

  await P.click('[data-testid=chart-toggle]')
  await set(P, 'chart-csv', 'Metode,Akurasi\nA,tinggi')
  rec('CSV berisi bukan angka: pesan menyebut baris dan kolom, pratinjau nonaktif', await waitText(P, 'Baris 2, kolom "Akurasi" bukan angka') && await P.$eval('[data-testid=chart-render]', (e) => e.disabled))
  await set(P, 'chart-csv', CSV); await set(P, 'chart-title', 'Perbandingan akurasi'); await set(P, 'chart-ytitle', 'Akurasi')
  rec('ringkasan data tampil', await waitText(P, '3 baris, 2 seri angka'))
  await click(P, 'chart-render')
  rec('grafik batang digambar', await loaded(P, 'chart-preview'))
  rec('grafik memuat piksel berwarna kedua seri', await P.evaluate(() => { const i = document.querySelector('[data-testid=chart-preview]'); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let a = 0; let b = 0; for (let k = 0; k < d.length; k += 4) { if (Math.abs(d[k] - 31) < 6 && Math.abs(d[k + 1] - 111) < 6) a++; if (Math.abs(d[k] - 224) < 6 && Math.abs(d[k + 1] - 122) < 6) b++ } return a > 2000 && b > 2000 }))
  await P.$eval('[data-testid=chart-preview]', (e) => e.scrollIntoView({ block: 'center' }))
  await snap('grafik-batang')
  await P.select('[data-testid=chart-type]', 'line')
  rec('ganti jenis: pratinjau lama tidak dapat disimpan', await P.$eval('[data-testid=chart-save]', (e) => e.disabled) && await waitText(P, 'tidak selalu bermula dari nol'))
  await click(P, 'chart-render'); rec('grafik garis digambar', await loaded(P, 'chart-preview'))
  await snap('grafik-garis')
  await click(P, 'chart-save')
  rec('grafik disimpan sebagai gambar dengan teks alternatif dari data', await waitText(P, 'Grafik disimpan sebagai gambar') && (await figures())[0]?.altText.startsWith('Grafik garis "Perbandingan akurasi"') && (await figures())[0].width === 1600)

  await P.click('[data-testid=diagram-toggle]')
  await (await P.$('[data-testid=drawio-file]')).uploadFile(file('jahat.drawio', `<!DOCTYPE x>${DRAW}`))
  rec('draw.io ber-DOCTYPE ditolak dengan pesan', await waitText(P, 'deklarasi XML yang tidak diizinkan'))
  await (await P.$('[data-testid=drawio-file]')).uploadFile(file('baik.drawio', DRAW))
  rec('impor draw.io mengisi sumber dan catatan keterbatasan', await P.waitForFunction(() => /n1\[Mulai\]/.test(document.querySelector('[data-testid=diagram-source]').value), { timeout: 15000 }).then(() => true, () => false) && await waitText(P, 'Tata letak, warna, dan gambar tidak dibawa'))
  rec('belum disimpan sampai pengguna menyimpan', (await figures()).length === 1)
  await click(P, 'diagram-render'); rec('hasil impor dapat dirender', await loaded(P, 'diagram-preview'))
  await snap('drawio-impor')
  await click(P, 'diagram-save')
  rec('diagram impor tersimpan', await waitText(P, 'Diagram disimpan sebagai gambar') && (await figures()).length === 2)
  await P.waitForSelector('[data-testid=figure-drawio]')
  await click(P, 'figure-drawio')
  rec('unduh draw.io memberi umpan balik', await waitText(P, 'Diunduh.'))

  await tab(P, 'Ekspor'); await P.waitForSelector('[data-testid=word-export]')
  rec('kartu Word menyebut referensi terverifikasi', (await body(P)).includes('0 referensi terverifikasi'))
  await P.$eval('[data-testid=word-export] details', (d) => { d.open = true })
  rec('catatan konversi menandai sitasi tanpa referensi', (await body(P)).includes('tidakada'))
  await snap('ekspor-word')
  const downloaded = P.waitForRequest((r) => r.url().includes('type=docx') && !r.url().includes('format=json'), { timeout: 15000 }).then(() => true, () => false)
  await click(P, 'word-download'); await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]')
  rec('unduh Word meminta konfirmasi lalu mengunduh', await downloaded)
  const out = await P.evaluate(async (pid) => { const r = await fetch(`/api/projects/${pid}/export?type=docx`); const b = new Uint8Array(await r.arrayBuffer()); return { s: r.status, pk: b[0] === 0x50 && b[1] === 0x4b, n: b.length } }, pid)
  rec('dokumen Word terunduh sebagai ZIP yang sah', out.s === 200 && out.pk && out.n > 2000, JSON.stringify(out))
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal di Ekspor', await noOverflow(P))
  await tab(P, 'Gambar'); await sleep(800)
  rec('mobile 375px: tanpa overflow horizontal di Gambar', await noOverflow(P))
  rec('tidak ada overflow pada tangkapan', overflow.length === 0, overflow.slice(0, 3).join(' | '))
  rec('tidak ada pelanggaran CSP dan pageerror', csp.length === 0 && errors.length === 0, JSON.stringify([...csp, ...errors].slice(0, 3)))
  fs.rmSync(dir, { recursive: true, force: true })
})
