/* eslint-env node, browser */
// Uji UI Tahap 9 dengan peramban nyata: alur impor Word lengkap, panel langkah berikutnya di tiap keadaan, kesenjangan, daftar periksa.
// Tangkapan layar 1440x900 dan 390x844 ke docs/qa/screenshots/tahap9/. Butuh server uji (scripts/dev-srv.sh) dan MongoDB uji.
//   PUPPETEER_DIR=... node scripts/qa/tahap9-ui.js
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const root = path.join(__dirname, '..', '..')
const req = (m) => require(require.resolve(m, { paths: [root, process.env.PUPPETEER_DIR || root] }))
const puppeteer = req('puppeteer-core')
const { MongoClient, ObjectId } = req('mongodb')
const { makeDocx, para } = require('../../packages/importer/test/fixtures')

const BASE = process.env.BASE_URL || 'http://localhost:3000'
const MONGO = process.env.MONGODB_URI || 'mongodb://localhost:27017/publikasi_db'
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OUT = path.join(root, 'docs', 'qa', 'screenshots', 'tahap9')
const D = { width: 1440, height: 900 }
const M = { width: 390, height: 844 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const rec = (name, ok, info = '') => { results.push(ok); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : info) }
const shots = []
const problems = []
let seq = 0

const lorem = (n) => Array.from({ length: n }, (_, i) => `kata${i % 83}`).join(' ')
const docx = () => makeDocx([
  para('Prediksi Contoh untuk Uji Impor', { style: 'Title' }),
  para('Abstrak', { style: 'Heading1' }), para(`${lorem(120)}.`), para('Kata kunci: impor, uji, contoh'),
  para('Pendahuluan', { style: 'Heading1' }), para(`${lorem(180)} [1] [2].`),
  para('Metode', { style: 'Heading1' }), para(`${lorem(170)}.`),
  para('Hasil', { style: 'Heading1' }), para(`${lorem(170)}.`),
  para('Kesimpulan', { style: 'Heading1' }), para(`${lorem(60)}.`),
  para(null, { raw: '<w:r><w:t>Persamaan </w:t></w:r><m:oMath><m:r><m:t>y=x</m:t></m:r></m:oMath>' }),
  para('Daftar Pustaka', { style: 'Heading1' }),
  para('[1] Smith, J. (2020). Prediksi data historis untuk uji coba sistem. Jurnal Contoh.'),
  para('[2] Lee, K. (2019). Pengaruh cuaca terhadap uji coba sistem. Jurnal Lain.')
].join(''))

async function shot(P, name, desc) {
  const id = String(++seq).padStart(2, '0')
  const files = []
  for (const [label, size] of [['1440x900', D], ['390x844', M]]) {
    await P.setViewport(size); await sleep(400)
    const f = `${id}-${name}-${label}.png`
    await P.screenshot({ path: path.join(OUT, f) })
    files.push(f)
    const over = await P.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    if (over > 1) problems.push(`${name}@${label}: overflow ${over}px`)
  }
  await P.setViewport(D)
  shots.push({ id, desc, files })
}

const has = (P, t, ms = 20000) => P.waitForFunction((t) => document.body.innerText.includes(t), { timeout: ms, polling: 150 }, t).then(() => true, () => false)
const click = (P, text, sel = 'button') => P.evaluate((sel, text) => { const e = [...document.querySelectorAll(sel)].find((x) => x.innerText.trim() === text && !x.disabled); if (e) { e.click(); return true } return false }, sel, text)
const tab = (P, label) => click(P, label, '[role=tab]')
const nextTitle = (P) => P.waitForSelector('[data-testid=next-step-title]').then((e) => e.evaluate((x) => x.innerText))
const waitNext = (P, title) => P.waitForFunction((t) => document.querySelector('[data-testid=next-step-title]')?.innerText === t, { timeout: 20000, polling: 150 }, title).then(() => true, () => false)

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f))
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-t9-'))
  const file = path.join(tmp, 'naskah-contoh.docx')
  fs.writeFileSync(file, docx())
  const bad = path.join(tmp, 'salah.docm')
  fs.writeFileSync(bad, 'x')
  const mc = await MongoClient.connect(MONGO); const db = mc.db()
  const email = `t9ui${Date.now()}@ui.test`, pass = 'Passw0rd!long1'
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.19.91.1' }, body: JSON.stringify({ name: 'Uji Tahap 9', email, password: pass }) })
  await db.collection('users').updateOne({ email }, { $set: { emailVerified: true, 'subscription.plan': 'pro', 'subscription.isActive': true, 'subscription.endDate': new Date(Date.now() + 864e5 * 30) } })
  const user = await db.collection('users').findOne({ email })

  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] })
  const P = await b.newPage(); P.setDefaultTimeout(30000); await P.setViewport(D)
  await P.setExtraHTTPHeaders({ 'x-forwarded-for': '198.19.91.2' })
  const errors = []
  P.on('pageerror', (e) => errors.push(String(e)))
  P.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 150)) })
  await P.goto(BASE + '/login', { waitUntil: 'networkidle2' }); await sleep(900)
  await P.type('input[type=email]', email); await P.type('input[type=password]', pass); await P.keyboard.press('Enter')
  await P.waitForFunction(() => location.pathname.startsWith('/dashboard'), { timeout: 60000, polling: 150 })

  // Beranda: pintu masuk impor
  await P.goto(BASE + '/dashboard', { waitUntil: 'networkidle2' })
  rec('Beranda: tombol "Sudah punya draf? Impor dari Word"', await P.waitForSelector('[data-testid=home-import]').then(() => true, () => false))
  await shot(P, 'beranda-impor', 'Beranda dengan pintu masuk impor Word')
  await P.click('[data-testid=home-import]')
  rec('menuju formulir paper baru dengan catatan impor', await P.waitForSelector('[data-testid=import-note]').then(() => true, () => false))
  await shot(P, 'paper-baru-impor', 'Formulir paper baru dari pintu impor')
  await P.type('#title', 'Paper Impor UI'); await click(P, 'Buat paper'); await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]')
  rec('workspace terbuka dengan panel impor', await P.waitForSelector('[data-testid=import-panel]').then(() => true, () => false))
  rec('langkah berikutnya paper kosong: Tambahkan naskah', await waitNext(P, 'Tambahkan naskah'), await nextTitle(P))
  await shot(P, 'impor-panel-kosong', 'Panel impor dan langkah "Tambahkan naskah"')

  // berkas salah jenis ditolak di klien
  const input = await P.$('[data-testid=import-file]')
  await input.uploadFile(bad)
  rec('berkas .docm ditolak dengan pesan jelas', await has(P, 'Berkas .doc dan .docm tidak didukung'))
  await shot(P, 'impor-ditolak', 'Berkas yang salah ditolak')

  await (await P.$('[data-testid=import-file]')).uploadFile(file)
  rec('pratinjau tampil: bagian, jumlah, daftar tidak terbawa', await P.waitForSelector('[data-testid=import-preview]').then(async () => { const t = await P.evaluate(() => document.querySelector('[data-testid=import-preview]').innerText); return /Bagian terdeteksi/i.test(t) && /Yang tidak terbawa/i.test(t) && /persamaan tidak terbaca/i.test(t) && /Metode/.test(t) }, () => false))
  rec('naskah belum berubah sebelum konfirmasi', (await db.collection('manuscriptversions').countDocuments({ userId: user._id })) === 0)
  await shot(P, 'impor-pratinjau', 'Pratinjau impor sebelum konfirmasi')
  await P.click('[data-testid=import-confirm]'); await P.waitForSelector('[data-testid=confirm-ok]')
  await shot(P, 'impor-konfirmasi', 'Dialog konfirmasi impor')
  await P.click('[data-testid=confirm-cancel]'); await sleep(300)
  rec('batal di dialog: tidak ada versi', (await db.collection('manuscriptversions').countDocuments({ userId: user._id })) === 0)
  await P.click('[data-testid=import-confirm]'); await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]')
  rec('konfirmasi: versi tersimpan dan editor terisi', await has(P, 'Hasil impor tersimpan sebagai versi baru') && await P.evaluate(() => document.querySelector('textarea[aria-label="Editor naskah"]').value.includes('## Metode')))
  const pid = P.url().match(/projects\/([0-9a-f]{24})/)[1]
  rec('langkah berikutnya: Tentukan target publikasi', await waitNext(P, 'Tentukan target publikasi'), await nextTitle(P))
  await shot(P, 'langkah-target', 'Langkah "Tentukan target publikasi" setelah impor')
  await P.click('[data-testid=board-toggle]')
  rec('papan bagian tampil dan dapat diubah', await P.waitForSelector('[data-testid=section-board] select').then(() => true, () => false))
  await shot(P, 'papan-bagian', 'Papan bagian dengan status yang dapat diubah')
  await P.select('#bd-section\\.conclusion', 'fix'); await sleep(800)
  rec('pilihan papan tersimpan', JSON.stringify((await db.collection('projects').findOne({ _id: new ObjectId(pid) })).sectionBoard).includes('fix'))
  await P.select('#bd-section\\.conclusion', ''); await sleep(800)

  // kesenjangan
  await P.evaluate((p) => fetch(`/api/projects/${p}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ venueSlug: 'ieee-conference-generic' }) }), pid)
  await P.goto(BASE + `/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await tab(P, 'Kesenjangan'); await P.waitForSelector('[data-testid=gap-run]')
  await shot(P, 'kesenjangan-kosong', 'Tab Kesenjangan sebelum diperiksa')
  await P.click('[data-testid=gap-run]')
  rec('hasil kesenjangan dengan label bantuan dan entri pustaka', await has(P, 'Bantuan otomatis, bukan penilaian') && await P.waitForSelector('[data-testid=bib-entry-1]').then(() => true, () => false))
  await shot(P, 'kesenjangan-hasil', 'Hasil kesenjangan')
  await P.evaluate(() => document.querySelector('[data-testid=bib-entry-0]').scrollIntoView({ block: 'center' }))
  await sleep(300)
  await P.evaluate(() => [...document.querySelector('[data-testid=bib-entry-0]').querySelectorAll('button')].find((x) => x.innerText.trim() === 'Verifikasi').click())
  rec('verifikasi satu entri menampilkan status (penyedia uji)', await P.waitForFunction(() => /Terverifikasi|Cocok sebagian|Belum terverifikasi|Ditarik/.test(document.querySelector('[data-testid=bib-entry-0]').innerText), { timeout: 20000 }).then(() => true, () => false))
  rec('tidak ada verifikasi massal: entri lain belum berstatus', await P.evaluate(() => !/Terverifikasi|Cocok sebagian|Belum terverifikasi/.test(document.querySelector('[data-testid=bib-entry-1]').innerText)))
  await shot(P, 'kesenjangan-pustaka', 'Entri pustaka yang dapat dikoreksi dan hasil verifikasi')

  // keadaan lain panel: sections, references, readiness, export, checklist, submit
  const proj = () => db.collection('projects').findOne({ _id: new ObjectId(pid) })
  const reload = async () => { await P.goto(BASE + `/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' }) }
  const ver = await db.collection('manuscriptversions').findOne({ projectId: new ObjectId(pid) })
  await db.collection('projects').updateOne({ _id: new ObjectId(pid) }, { $set: { 'sectionBoard.section~methodology': 'todo' } })
  await reload()
  rec('keadaan "Lengkapi bagian yang kurang"', await waitNext(P, 'Lengkapi bagian yang kurang') || await waitNext(P, 'Periksa referensi'), await nextTitle(P))
  await shot(P, 'langkah-bagian', 'Langkah saat bagian kurang atau referensi belum diperiksa')
  await db.collection('projects').updateOne({ _id: new ObjectId(pid) }, { $unset: { sectionBoard: '' } })
  const board = (await P.evaluate(async (p) => (await (await fetch(`/api/projects/${p}/progress`)).json()).data.board, pid))
  const done = Object.fromEntries(board.map((x) => [x.id.replace(/\./g, '~'), 'done']))
  await db.collection('projects').updateOne({ _id: new ObjectId(pid) }, { $set: { sectionBoard: done } })
  await reload()
  rec('keadaan "Periksa referensi"', await waitNext(P, 'Periksa referensi'), await nextTitle(P))
  await shot(P, 'langkah-referensi', 'Langkah "Periksa referensi"')
  await db.collection('references').insertMany([1, 2].map((n) => ({ userId: user._id, projectId: new ObjectId(pid), citeKey: `uji${n}`, title: `Referensi uji ${n}`, dedupKey: `uji${n}-${pid}`, authors: [], year: 2020, verification: { status: 'verified' }, createdAt: new Date(), updatedAt: new Date() })))
  await reload()
  rec('keadaan "Jalankan pemeriksaan kesiapan"', await waitNext(P, 'Jalankan pemeriksaan kesiapan'), await nextTitle(P))
  await shot(P, 'langkah-kesiapan', 'Langkah "Jalankan pemeriksaan kesiapan"')
  await db.collection('readinessreports').insertOne({ userId: user._id, projectId: new ObjectId(pid), versionId: ver._id, versionNumber: 1, status: 'completed', result: {}, createdAt: new Date(), updatedAt: new Date() })
  await reload()
  rec('keadaan "Siapkan paket ekspor"', await waitNext(P, 'Siapkan paket ekspor'), await nextTitle(P))
  await shot(P, 'langkah-ekspor', 'Langkah "Siapkan paket ekspor"')
  await P.click('[data-testid=next-step-button]')
  rec('tombol langkah membuka tab yang tepat (Ekspor)', await P.waitForSelector('[data-testid=export-download]').then(() => true, () => false))
  await tab(P, 'Daftar periksa'); await P.waitForSelector('[data-testid=check-guidelines]')
  await P.click('[data-testid=check-guidelines]'); await sleep(900)
  rec('daftar periksa: centang tersimpan dan hitungan tampil', (await proj()).submitChecklist.guidelines === true && await has(P, '1 dari 8 butir dicentang'))
  rec('butir cek kemiripan menyatakan Forechek tidak menggantikannya', await has(P, 'Forechek tidak menggantikannya'))
  await shot(P, 'daftar-periksa', 'Tab Daftar periksa')
  await reload()
  rec('keadaan "Selesaikan daftar periksa submit"', await waitNext(P, 'Selesaikan daftar periksa submit'), await nextTitle(P))
  await shot(P, 'langkah-daftar', 'Langkah "Selesaikan daftar periksa submit"')
  await db.collection('projects').updateOne({ _id: new ObjectId(pid) }, { $set: { submitChecklist: Object.fromEntries(['guidelines', 'template', 'citations', 'anonymize', 'supplements', 'similarity', 'final', 'portal'].map((k) => [k, true])) } })
  await reload()
  rec('keadaan "Periksa sekali lagi lalu kirim"', await waitNext(P, 'Periksa sekali lagi lalu kirim'), await nextTitle(P))
  await shot(P, 'langkah-kirim', 'Semua butir dicentang')
  await P.goto(BASE + '/dashboard', { waitUntil: 'networkidle2' })
  rec('Beranda menampilkan langkah berikutnya per paper', await P.waitForSelector(`[data-testid=home-step-${pid}]`).then(() => true, () => false))
  await shot(P, 'beranda-langkah', 'Beranda dengan langkah berikutnya per paper')
  await P.goto(BASE + `/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' }); await P.click('[data-testid=open-import]')
  rec('tab Naskah: tombol Impor dari Word membuka panel pada paper berisi', await P.waitForSelector('[data-testid=import-panel]').then(() => true, () => false))
  await shot(P, 'impor-dari-naskah', 'Panel impor dari tab Naskah')

  rec('tidak ada galat konsol atau halaman', errors.length === 0, errors.slice(0, 3).join(' | '))
  rec('tidak ada overflow horizontal pada tangkapan', problems.length === 0, problems.slice(0, 4).join(' | '))
  const lines = ['# Tangkapan layar Tahap 9', '', `Dibuat oleh \`scripts/qa/tahap9-ui.js\` (${new Date().toISOString().slice(0, 10)}).`, '', '| No | Keadaan | 1440x900 | 390x844 |', '|---|---|---|---|', ...shots.map((s) => `| ${s.id} | ${s.desc} | [${s.files[0]}](${s.files[0]}) | [${s.files[1]}](${s.files[1]}) |`)]
  fs.writeFileSync(path.join(OUT, 'INDEX.md'), lines.join('\n') + '\n')
  console.log(`TOTAL ${results.filter(Boolean).length}/${results.length} PASS, tangkapan ${shots.length}x2`)
  await b.close(); await mc.close()
  fs.rmSync(tmp, { recursive: true, force: true })
  process.exit(results.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error('FATAL', e.message); process.exit(1) })
