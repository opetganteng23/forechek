/* eslint-env node, browser */
// UI Tahap 10 dengan peramban nyata: tempel pedoman, ekstraksi (AI palsu), konfirmasi/ubah/hapus aturan beserta bukti,
// unggah template, pilih target, lalu kesiapan, kesenjangan, dan daftar periksa memakai aturan terkonfirmasi.
// Tangkapan 1440x900 dan 390x844 ke SCREENSHOT_DIR/tahap10 (bawaan .qa-out/screenshots).
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { BASE, sleep, rec, body, waitText, noOverflow, shoot, register, login, run } = require('./ui-lib')

const SENTENCES = ['The abstract must contain 150 to 250 words.', 'Each paper must include a Limitations section.']
const MODEL = { rules: [{ type: 'abstract_words', value: { min: 150, max: 250 }, quote: SENTENCES[0], confidence: 'high' }, { type: 'required_section', value: { name: 'Limitations' }, quote: SENTENCES[1], confidence: 'medium' }] }
const GUIDE = `${SENTENCES.join('\n')}\n[[say:${JSON.stringify(MODEL)}]]`
const MS = '# Naskah UI Target\n\n## Abstract\nAbstrak pendek.\n\n## Introduction\nPendahuluan.\n\n## Conclusion\nSimpulan.\n\n## References\n[1] A. Author, "T," 2020.\n'
const TEX = '\\documentclass{article}\n\\begin{document}\n\\section{Introduction}\n\\section{Method}\n\\end{document}\n'

const click = (P, testid, i = 0) => P.evaluate((testid, i) => { const e = document.querySelectorAll(`[data-testid=${testid}]`)[i]; if (e && !e.disabled) { e.click(); return true } return false }, testid, i)
const tab = (P, label) => P.evaluate((label) => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.trim() === label)?.click(), label)
const confirmOk = async (P) => { await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]') }
const statuses = (P) => P.$$eval('[data-testid=target-rule]', (l) => l.map((x) => `${x.dataset.type}:${x.dataset.status}`))
const until = (P, fn, arg) => P.waitForFunction(fn, { timeout: 20000, polling: 150 }, arg).then(() => true, () => false)
const confirmedCount = (P, n) => until(P, (n) => document.querySelectorAll('[data-testid=target-rule][data-status=confirmed]').length === n, n)

run(async ({ P, db, errors }) => {
  const email = `uit10${Date.now()}@ui.test`
  const user = await register(db, { name: 'UI Target', email, ip: '198.19.100.1' })
  await db.collection('users').updateOne({ _id: user._id }, { $set: { 'subscription.plan': 'pro', 'subscription.isActive': true, 'subscription.endDate': new Date(Date.now() + 864e5 * 30) } })
  await login(P, email)
  const pid = await P.evaluate(async (md) => {
    const h = { 'content-type': 'application/json' }
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Proyek UI Target' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: h, body: JSON.stringify({ baseRevision: 0, source: md }) })
    return id
  }, MS)
  const overflow = []
  const snap = async (name) => { overflow.push(...(await shoot(P, 'tahap10', name))) }
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')
  await tab(P, 'Target'); await P.waitForSelector('#g-text')
  rec('tab Target: sumber venue terpilih dan penjelasan tanpa pengambilan alamat web', await P.$eval('[data-testid=mode-venue]', (e) => e.checked) && await P.$eval('#g-text', (e) => /Alamat web tidak diambil/.test(e.placeholder)))
  rec('keadaan kosong: belum ada aturan; tombol simpan nonaktif', (await body(P)).includes('Belum ada aturan.') && await P.$eval('[data-testid=add-guideline]', (e) => e.disabled))
  await snap('target-kosong')

  await P.$eval('#g-text', (el, t) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, t); el.dispatchEvent(new Event('input', { bubbles: true })) }, GUIDE)
  await P.type('#g-name', 'Pedoman Jurnal Uji')
  await click(P, 'add-guideline')
  rec('teks disimpan dan muncul di daftar sumber', await waitText(P, 'Teks pedoman disimpan') && await P.$('[data-testid=target-source]') !== null)
  await click(P, 'extract'); await P.waitForSelector('[data-testid=confirm-cancel]')
  rec('ekstraksi meminta konfirmasi yang menyebut kuota AI', (await body(P)).includes('memakai kuota AI'))
  await P.click('[data-testid=confirm-cancel]'); await sleep(400)
  rec('batal: tidak ada aturan', (await statuses(P)).length === 0)
  await click(P, 'extract'); await confirmOk(P)
  rec('ekstraksi: dua aturan tampil berlabel belum dikonfirmasi', await until(P, () => document.querySelectorAll('[data-testid=target-rule]').length === 2) && (await body(P)).includes('Dari berkas Anda, belum dikonfirmasi'))
  rec('bukti kutipan dari sumber ditampilkan', (await body(P)).includes(`"${SENTENCES[0]}"`) && (await body(P)).includes('Bukti dari Pedoman Jurnal Uji'))
  await snap('target-belum-dikonfirmasi')

  await click(P, 'rule-confirm', 0)
  rec('Benar: aturan menjadi dikonfirmasi', await confirmedCount(P, 1))
  await click(P, 'rule-edit', 1); await P.waitForSelector('[data-testid=edit-name]')
  await P.click('[data-testid=edit-name]', { count: 3 }); await P.keyboard.down('Control'); await P.keyboard.press('KeyA'); await P.keyboard.up('Control'); await P.keyboard.type('Keterbatasan')
  await snap('target-ubah')
  await click(P, 'rule-save')
  rec('Ubah: tersimpan, dikonfirmasi, ditandai diubah', await confirmedCount(P, 2) && await waitText(P, 'Dikonfirmasi, Anda ubah') && (await body(P)).includes('Keterbatasan'))
  await (await P.$('[data-testid=template-file]')).uploadFile(tmpTex())
  await sleep(300); await click(P, 'add-template')
  rec('unggah template: aturan baru diusulkan, belum dikonfirmasi', await waitText(P, 'aturan diusulkan') && await until(P, () => document.querySelectorAll('[data-testid=target-rule][data-status=unconfirmed]').length >= 3))
  const total = (await statuses(P)).length
  await click(P, 'rule-delete', total - 1); await confirmOk(P)
  rec('Hapus: meminta konfirmasi dan aturan hilang', await until(P, (n) => document.querySelectorAll('[data-testid=target-rule]').length === n, total - 1))
  await click(P, 'mode-custom')
  rec('pilih "Target dari berkas saya" tersimpan', await waitText(P, 'memakai aturan yang Anda konfirmasi') && (await db.collection('projects').findOne({ userId: user._id })).targetMode === 'custom')
  await snap('target-dikonfirmasi')

  await tab(P, 'Kesiapan'); await P.waitForSelector('[data-testid=report-custom-target]')
  rec('kesiapan: target berkas Anda, pemilih venue disembunyikan', (await P.$('#venue-select')) === null)
  await P.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Jalankan pemeriksaan kesiapan').click()); await confirmOk(P)
  rec('laporan menyebut aturan yang Anda konfirmasi dan versinya', await waitText(P, 'Ringkasan kesiapan', 60000) && await waitText(P, 'berdasarkan aturan yang Anda konfirmasi'))
  rec('laporan tidak memuat "sesuai aturan jurnal"', !/sesuai aturan jurnal/i.test(await body(P)))
  await P.evaluate(() => { const d = document.querySelector('[data-testid=report-rules]'); d.open = true; d.scrollIntoView() })
  await snap('kesiapan-target')
  await tab(P, 'Kesenjangan'); await P.waitForSelector('[data-testid=gap-run]'); await P.click('[data-testid=gap-run]')
  rec('kesenjangan memakai aturan terkonfirmasi', await P.waitForSelector('[data-testid=gap-rules]').then(() => true, () => false) && (await body(P)).includes('Keterbatasan'))
  await snap('kesenjangan-target')
  await tab(P, 'Daftar periksa')
  rec('daftar periksa memuat aturan terkonfirmasi', await P.waitForSelector('[data-testid=checklist-rules]').then(() => true, () => false))
  await snap('daftar-periksa-target')

  await tab(P, 'Target'); await P.waitForSelector('[data-testid=delete-source]')
  await click(P, 'delete-source', 0); await confirmOk(P)
  rec('hapus sumber menghapus aturannya', await waitText(P, 'Sumber dan aturannya dihapus') && !(await statuses(P)).some((s) => s.startsWith('abstract_words')))
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
  rec('tidak ada overflow pada tangkapan', overflow.length === 0, overflow.slice(0, 3).join(' | '))
  rec('tidak ada pageerror JS', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})

function tmpTex() {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-t10-')), 'templat.tex')
  fs.writeFileSync(f, TEX)
  return f
}
