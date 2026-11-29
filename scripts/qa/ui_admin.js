/* eslint-env node, browser */
// UI: landing (tema, animasi kertas), logo/favicon, tombol kembali ke beranda, dialog konfirmasi (batal tidak melakukan apa pun),
// logout dengan konfirmasi lalu kembali ke landing, dan halaman admin Kelola pengguna.
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { root, BASE, MONGO, sleep, rec, body, waitText, noOverflow, shot, register, login, run } = require('./ui-lib')

const dialog = (p, ms = 3000) => p.waitForSelector('[role=alertdialog]', { timeout: ms }).then(() => true, () => false)
// Sengaja tanpa menyetujui otomatis: dialog konfirmasi diuji satu per satu.
const btn = (p, text) => p.evaluate((text) => { const el = [...document.querySelectorAll('button')].find((e) => e.innerText.trim().startsWith(text) && !e.disabled); if (el) { el.click(); return true } return false }, text)
const userLogout = async (p) => { await p.click('[data-testid=user-menu]'); await sleep(200); await p.evaluate(() => [...document.querySelectorAll('[role=menuitem]')].find((e) => e.innerText.trim() === 'Keluar')?.click()) }
const arrived = (p, re, ms = 30000) => p.waitForFunction((re) => new RegExp(re).test(location.pathname), { timeout: ms, polling: 200 }, re).then(() => true, () => false)

run(async ({ P, db, errors, csp }) => {
  const stamp = Date.now()
  const adminEmail = `uiadm${stamp}@ui.test`, adminPass = 'AdminUi#12345'
  const seed = spawnSync(process.execPath, [path.join(root, 'scripts', 'seedAdmin.js')], { encoding: 'utf8', env: { ...process.env, MONGODB_URI: MONGO, ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: adminPass } })
  rec('seed admin berhasil', seed.status === 0, seed.stderr.slice(0, 80))
  const userEmail = `uiusr${stamp}@ui.test`
  const user = await register(db, { name: 'Pengguna UI', email: userEmail, ip: '198.19.40.40' })

  // landing
  await P.goto(BASE + '/', { waitUntil: 'networkidle2' })
  const L = await P.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    papers: document.querySelectorAll('.paper-sheet').length,
    paperAnim: [...document.querySelectorAll('.paper-sheet')].every((e) => /fc-paper/.test(getComputedStyle(e).animationName)),
    font: getComputedStyle(document.body).fontFamily,
    logoNav: !!document.querySelector('header img[src="/logo.png"]'),
    icons: [...document.querySelectorAll('link[rel~=icon]')].map((l) => l.getAttribute('href')).length
  }))
  rec('landing: tema cloud white polos (latar abu-putih lembut)', /rgb\((24\d|25\d), (24\d|25\d), (24\d|25\d)\)/.test(L.bg), L.bg)
  rec('landing: lembar kertas beranimasi (transform) dan font Poppins', L.papers >= 4 && L.paperAnim && /poppins/i.test(L.font), JSON.stringify(L))
  rec('logo AILO di navbar; favicon terpasang', L.logoNav && L.icons >= 1, JSON.stringify(L))
  const assets = await Promise.all(['/logo.png', '/icon.png', '/apple-icon.png', '/favicon.ico'].map((u) => fetch(BASE + u).then((r) => [u, r.status, r.headers.get('content-type')])))
  rec('aset logo/favicon dilayani 200 bertipe gambar', assets.every(([, s, t]) => s === 200 && /image/.test(t)), JSON.stringify(assets))
  for (let y = 0; y < 6000; y += 300) { await P.evaluate((y) => window.scrollTo(0, y), y); await sleep(120) }
  await sleep(800)
  await shot(P, 'admin-landing.png', { fullPage: true })

  // login: tombol kembali
  await P.goto(BASE + '/login', { waitUntil: 'networkidle2' })
  rec('login: ada tombol "Kembali ke beranda"', await P.evaluate(() => !!document.querySelector('[data-testid=back-to-landing]')))
  await P.click('[data-testid=back-to-landing]')
  rec('klik kembali -> landing page', await arrived(P, '^/$', 15000))
  await P.goto(BASE + '/register', { waitUntil: 'networkidle2' })
  rec('daftar: ada tombol kembali ke beranda', await P.evaluate(() => !!document.querySelector('[data-testid=back-to-landing]')))

  // login pengguna biasa
  await login(P, userEmail, undefined, 1200)
  rec('pengguna biasa: tautan Admin TIDAK tampil di sidebar', !(await P.$('a[href="/dashboard/admin/users"]')))
  await P.goto(BASE + '/dashboard/admin/users', { waitUntil: 'networkidle2' })
  rec('pengguna biasa membuka /dashboard/admin/users: ditolak ("khusus admin")', await waitText(P, 'khusus admin'))

  // dialog konfirmasi saat buat paper: batal -> tidak membuat; setuju -> membuat
  const made = () => db.collection('projects').countDocuments({ title: 'Paper uji konfirmasi', userId: user._id })
  await P.goto(BASE + '/dashboard/projects', { waitUntil: 'networkidle2' })
  await P.click('[data-testid=toggle-new]'); await P.waitForSelector('#title'); await P.type('#title', 'Paper uji konfirmasi'); await btn(P, 'Buat paper')
  rec('buat paper: dialog konfirmasi muncul lebih dulu', await dialog(P) && (await body(P)).includes('Buat paper baru?'))
  await P.click('[data-testid=confirm-cancel]'); await sleep(500)
  rec('batal: tidak ada paper dibuat (database dan URL tetap)', (await made()) === 0 && P.url().endsWith('/dashboard/projects'))
  await btn(P, 'Buat paper'); await dialog(P)
  await P.keyboard.press('Escape'); await sleep(400)
  rec('tombol Escape juga membatalkan dialog', (await made()) === 0 && await P.evaluate(() => !document.querySelector('[role=alertdialog]')))
  await btn(P, 'Buat paper'); await dialog(P); await P.click('[data-testid=confirm-ok]')
  rec('setuju: paper dibuat dan masuk ke halaman proyek', await arrived(P, '/dashboard/projects/[0-9a-f]{24}') && (await made()) === 1)

  // logout: batal lalu setuju
  await sleep(1500); await userLogout(P)
  rec('logout: dialog konfirmasi muncul ("Keluar dari akun?")', await dialog(P) && (await body(P)).includes('Keluar dari akun?'))
  await P.click('[data-testid=confirm-cancel]'); await sleep(500)
  rec('logout dibatalkan: tetap login di dashboard', P.url().includes('/dashboard') && (await P.evaluate(async () => (await fetch('/api/auth/me')).status)) === 200)
  await sleep(500); await userLogout(P); await dialog(P); await P.click('[data-testid=confirm-ok]')
  rec('logout disetujui: langsung kembali ke landing page ("/")', await arrived(P, '^/$'), P.url())
  rec('sesudah logout: sesi hilang (API 401) dan navbar menampilkan Masuk', (await P.evaluate(async () => (await fetch('/api/auth/me')).status)) === 401 && (await waitText(P, 'Masuk')))
  await P.goto(BASE + '/dashboard', { waitUntil: 'networkidle2' })
  rec('dashboard setelah logout: dialihkan ke login', P.url().includes('/login'))

  // admin
  await login(P, adminEmail, adminPass, 1200)
  rec('admin: tautan Admin tampil di sidebar', await P.waitForSelector('a[href="/dashboard/admin/users"]', { timeout: 15000 }).then(() => true, () => false))
  await P.goto(BASE + '/dashboard/admin/users', { waitUntil: 'networkidle2' })
  rec('admin: halaman Kelola pengguna memuat daftar (memuat pengguna uji)', await waitText(P, userEmail))
  // nonaktifkan: batal -> tidak berubah; setuju -> berubah
  const rowSel = `[data-testid="user-row-${userEmail}"]`
  const rowBtn = (text) => P.evaluate((rowSel, text) => { const b = [...document.querySelector(rowSel).querySelectorAll('button')].find((x) => x.innerText.trim() === text); if (b) { b.click(); return true } return false }, rowSel, text)
  const active = async () => (await db.collection('users').findOne({ email: userEmail })).isActive !== false
  await rowBtn('Nonaktifkan')
  rec('admin: menonaktifkan pengguna meminta konfirmasi', await dialog(P) && (await body(P)).includes(`Nonaktifkan ${userEmail}?`))
  await P.click('[data-testid=confirm-cancel]'); await sleep(500)
  rec('admin: batal -> pengguna tetap aktif', await active())
  await sleep(600); await rowBtn('Nonaktifkan'); await dialog(P, 8000); await P.click('[data-testid=confirm-ok]')
  rec('admin: setuju -> pengguna nonaktif dan status tampil', await waitText(P, 'Pengguna dinonaktifkan') && !(await active()))
  await sleep(1000); await rowBtn('Aktifkan'); await dialog(P); await P.click('[data-testid=confirm-ok]'); await sleep(800)
  // hapus: butuh konfirmasi; batal
  await rowBtn('Hapus')
  rec('admin: hapus akun meminta konfirmasi berbahaya', await dialog(P) && (await body(P)).includes('permanen'))
  await P.click('[data-testid=confirm-cancel]'); await sleep(400)
  rec('admin: hapus dibatalkan -> akun masih ada', !!(await db.collection('users').findOne({ email: userEmail })))
  // buat pengguna via form
  const newEmail = `uinew${stamp}@ui.test`
  await P.click('[data-testid=toggle-create]'); await P.waitForSelector('#nu-name'); await P.type('#nu-name', 'Dibuat Admin'); await P.type('#nu-email', newEmail); await P.type('#nu-pass', 'Rahasia#123456')
  await btn(P, 'Buat pengguna')
  rec('admin: buat pengguna meminta konfirmasi', await dialog(P) && (await body(P)).includes('Buat pengguna baru?'))
  await P.click('[data-testid=confirm-ok]')
  rec('admin: pengguna baru muncul di daftar dan tersimpan', await waitText(P, newEmail) && !!(await db.collection('users').findOne({ email: newEmail })))
  rec('admin: dapat mencari pengguna', await (async () => { await P.type('#q', newEmail); await sleep(900); const t = await body(P); return t.includes(newEmail) && !t.includes(userEmail) })())
  await shot(P, 'admin-users.png')
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: halaman admin tanpa overflow horizontal pada halaman (tabel bergulir sendiri)', await noOverflow(P))
  await P.goto(BASE + '/', { waitUntil: 'networkidle2' }); await sleep(500)
  rec('mobile 375px: landing tanpa overflow horizontal', await noOverflow(P))
  rec('tidak ada pelanggaran CSP dan tidak ada pageerror', csp.length === 0 && errors.length === 0, JSON.stringify([...csp, ...errors].slice(0, 2)))
})
