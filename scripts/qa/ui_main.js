/* eslint-env node, browser */
// Alur UI utama di build produksi: landing, daftar (UI), login (UI), buat proyek (UI), tempel naskah + simpan versi (UI),
// tab Ekspor (unduh ZIP), jatah trial, halaman Akun, 404, CSP (tanpa pelanggaran konsol), dan sesi yang dicabut -> redirect ke /login.
const { BASE, sleep, rec, body, waitText, clickText, login, run } = require('./ui-lib')

const MD = '# Naskah UI Utama\n\n**Keywords:** uji, antarmuka\n\n## Abstract\nAbstrak naskah uji antarmuka utama yang cukup panjang untuk dibaca parser dengan baik.\n\n## Introduction\nPendahuluan naskah uji.\n\n## Conclusion\nKesimpulan naskah uji.\n\n## References\n[1] A. Author, "Title," 2020.\n'
const EDITOR = 'textarea[aria-label="Editor naskah"]'
const setEditor = (P, text) => P.evaluate((sel, t) => { const el = document.querySelector(sel); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, t); el.dispatchEvent(new Event('input', { bubbles: true })) }, EDITOR, text)

run(async ({ P, db, errors, csp: violations }) => {
  const email = `uimain${Date.now()}@ui.test`, pw = 'Passw0rd!long1'
  await P.setExtraHTTPHeaders({ 'x-forwarded-for': '198.19.50.50' })

  // landing + CSP
  const resp = await P.goto(BASE + '/', { waitUntil: 'networkidle2' })
  const csp = resp.headers()['content-security-policy'] || ''
  rec('landing: merek Forechek, tanpa klaim harga/skor palsu', (await body(P)).includes('Forechek') && !/Rp99|Rekomendasi Jurnal|Kalkulator KUM|grade A/i.test(await body(P)))
  rec('CSP nonce terpasang (script-src nonce + strict-dynamic, frame-ancestors none, object-src none)', /script-src[^;]*'nonce-[^']+'/.test(csp) && /strict-dynamic/.test(csp) && /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp), csp.slice(0, 120))
  rec('nonce berbeda tiap permintaan', ((await P.goto(BASE + '/', { waitUntil: 'domcontentloaded' })).headers()['content-security-policy'] || '') !== csp)
  rec('halaman terhidrasi: tidak ada pelanggaran CSP/pageerror di landing', violations.length === 0 && errors.length === 0, JSON.stringify([...violations, ...errors].slice(0, 2)))
  rec('navbar tanpa tautan mati (journals/kum)', await P.evaluate(() => ![...document.querySelectorAll('a')].some((a) => /\/dashboard\/(journals|kum)/.test(a.getAttribute('href') || ''))))

  // 404
  await P.goto(BASE + '/halaman-yang-tidak-ada', { waitUntil: 'networkidle2' })
  rec('halaman 404 kustom berbahasa Indonesia', (await body(P)).includes('Halaman tidak ditemukan'))
  const fav = await fetch(BASE + '/icon.png')
  rec('ikon situs tersedia (200, gambar png)', fav.status === 200 && (fav.headers.get('content-type') || '').startsWith('image/png'))

  // dashboard tanpa sesi -> login
  await P.goto(BASE + '/dashboard', { waitUntil: 'networkidle2' })
  rec('dashboard tanpa sesi -> redirect ke /login dengan callbackUrl', P.url().includes('/login') && P.url().includes('callbackUrl'))

  // daftar via UI
  await P.goto(BASE + '/register', { waitUntil: 'networkidle2' }); await sleep(1500)
  await P.type('#name', 'Penguji UI'); await P.type('#email', email); await P.type('#password', pw)
  await P.evaluate(() => document.querySelector('form').requestSubmit())
  rec('daftar via UI: pesan "Periksa email" generik', await waitText(P, 'Periksa email Anda') && (await body(P)).includes('Jika '))
  await db.collection('users').updateOne({ email }, { $set: { emailVerified: true } })

  // login via UI
  await login(P, email, pw, 1500).then(() => rec('login via UI -> dashboard', true), (e) => rec('login via UI -> dashboard', false, e.message))

  // proyek via UI
  await P.goto(BASE + '/dashboard/projects', { waitUntil: 'networkidle2' })
  await P.click('[data-testid=toggle-new]'); await P.waitForSelector('#title'); await P.type('#title', 'Proyek UI Utama'); await clickText(P, 'button', 'Buat paper')
  rec('buat proyek via UI -> halaman proyek', await P.waitForFunction(() => /\/dashboard\/projects\/[0-9a-f]{24}/.test(location.pathname), { timeout: 30000, polling: 200 }).then(() => true, () => false))
  const pid = P.url().split('/').pop()
  await P.waitForSelector(EDITOR); await P.click(EDITOR)
  await setEditor(P, MD); await sleep(600)
  await clickText(P, 'button', 'Simpan versi')
  rec('simpan versi via UI', await waitText(P, 'Tersimpan sebagai versi 1'))
  rec('bagian terdeteksi dari naskah (pratinjau struktur)', (await body(P)).includes('Abstract') || (await body(P)).includes('Introduction'))
  // sunting + simpan versi 2
  await setEditor(P, MD + '\nCatatan tambahan.\n'); await sleep(500); await clickText(P, 'button', 'Simpan versi')
  rec('simpan versi 2', await waitText(P, 'Tersimpan sebagai versi 2'))
  await clickText(P, 'button', 'Versi')
  rec('tab Versi memuat 2 versi', await waitText(P, 'v2') && await waitText(P, 'v1'))

  // ekspor
  await clickText(P, 'button', 'Ekspor')
  rec('tab Ekspor: peringatan + tombol unduh (meminta konfirmasi)', await waitText(P, 'Peringatan sebelum submit') && await P.evaluate(() => !!document.querySelector('[data-testid=export-download]')))
  await P.click('[data-testid=export-download]')
  rec('klik Unduh membuka dialog konfirmasi; Batal menutup tanpa mengunduh', await P.waitForSelector('[role=alertdialog]', { timeout: 3000 }).then(() => true, () => false))
  await P.click('[data-testid=confirm-cancel]'); await sleep(300)
  rec('dialog tertutup setelah Batal', await P.evaluate(() => !document.querySelector('[role=alertdialog]')))
  const zip = await P.evaluate(async (pid) => { const r = await fetch(`/api/projects/${pid}/export`); const b = new Uint8Array(await r.arrayBuffer()); return { s: r.status, ct: r.headers.get('content-type'), sig: b[0] === 0x50 && b[1] === 0x4b, n: b.length } }, pid)
  rec('unduhan ZIP dari sesi browser: 200 application/zip, tanda tangan PK', zip.s === 200 && zip.ct === 'application/zip' && zip.sig && zip.n > 300, JSON.stringify(zip))

  // trial: akun gratis hanya 1 paper
  await P.goto(BASE + '/dashboard/projects', { waitUntil: 'networkidle2' })
  await P.click('[data-testid=toggle-new]'); await P.waitForSelector('#title')
  rec('trial: banner jatah paper habis dan tombol Buat paper nonaktif', await waitText(P, 'jatah 1 paper sudah terpakai') && await P.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Buat paper'); return !!b && b.disabled }))
  const second = await P.evaluate(async () => { const r = await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Paper kedua' }) }); const j = await r.json(); return { s: r.status, c: j.error && j.error.details && j.error.details.code } })
  rec('trial: paper kedua ditolak server (403 TRIAL_LIMIT)', second.s === 403 && second.c === 'TRIAL_LIMIT', JSON.stringify(second))

  // akun
  await P.goto(BASE + '/dashboard/account', { waitUntil: 'networkidle2' })
  rec('halaman Akun: bagian hapus akun dengan peringatan permanen', await waitText(P, 'Hapus akun') && (await body(P)).includes('Tidak dapat dibatalkan'))
  rec('tombol hapus akun nonaktif sebelum mengetik HAPUS', await P.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.includes('Hapus akun saya')); return !!b && b.disabled }))

  // sesi dicabut: akun dinonaktifkan -> API 401 -> redirect bersih
  await db.collection('users').updateOne({ email }, { $set: { isActive: false } })
  await P.goto(BASE + `/dashboard/projects/${pid}`, { waitUntil: 'domcontentloaded' })
  const redirected = await P.waitForFunction(() => location.pathname === '/login', { timeout: 30000, polling: 250 }).then(() => true, () => false)
  rec('sesi dicabut (akun dinonaktifkan): redirect bersih ke /login', redirected, P.url())
  rec('login menampilkan pesan sesi berakhir', await waitText(P, 'Sesi Anda telah berakhir'))

  rec('tidak ada pelanggaran CSP di seluruh alur', violations.length === 0, JSON.stringify(violations.slice(0, 2)))
  rec('tidak ada pageerror JS di seluruh alur', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})
