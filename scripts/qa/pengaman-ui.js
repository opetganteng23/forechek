/* eslint-env node, browser */
// UI pengaman produksi: daftar dengan undangan, halaman Undangan, batas penyimpanan, pemberitahuan verifikasi,
// dan serangan lewat sumber diagram Mermaid yang lolos penyaring. Server uji: REGISTRATION_MODE kosong (invite).
const bcrypt = require('bcryptjs')
const { BASE, PASSWORD, sleep, rec, body, waitText, noOverflow, shoot, login, run } = require('./ui-lib')

const click = (P, id) => P.evaluate((id) => { const e = document.querySelector(`[data-testid=${id}]`); if (e && !e.disabled) { e.click(); return true } return false }, id)
const clickButton = (P, text) => P.evaluate((text) => { const e = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === text && !b.disabled); if (e) { e.click(); return true } return false }, text)
const setSource = (P, v) => P.$eval('[data-testid=diagram-source]', (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, v)

// Semua muatan ini LOLOS penyaring teks; keamanannya bergantung pada mode ketat Mermaid dan cara hasil dipakai.
const ATTACKS = [
  ['kode entitas menjadi tag', 'flowchart TD\n  A["#60;img src=x onerror=window.__pwn=1#62;"] --- B'],
  ['entitas HTML', 'flowchart TD\n  A["&lt;img src=x onerror=window.__pwn=1&gt;"] --- B'],
  ['entitas pada urutan', 'sequenceDiagram\n  participant A as #60;script#62;window.__pwn=1#60;/script#62;\n  A->>A: #60;iframe srcdoc=x#62;'],
  ['entitas pada kelas', 'classDiagram\n  class A["#60;svg onload=window.__pwn=1#62;"]'],
  ['gaya dan kelas', 'flowchart TD\n  A --- B\n  classDef x fill:#f00,stroke:expression(window.__pwn=1)\n  class A x'],
  ['markdown di label', 'flowchart TD\n  A["`**tebal** [x](//evil.example/a)`"] --- B'],
  ['gambar relatif protokol', 'flowchart TD\n  A["![x](//evil.example/p.png)"] --- B'],
  ['pie berlabel entitas', 'pie title #60;img src=x onerror=window.__pwn=1#62;\n  "a" : 1']
]

run(async ({ P, db, errors, csp }) => {
  const users = db.collection('users')
  const account = async (name, extra = {}) => {
    const email = `uip${name}${Date.now()}@ui.test`
    await users.insertOne({ name: 'UI ' + name, email, password: await bcrypt.hash(PASSWORD, 4), role: 'user', isActive: true, emailVerified: true, subscription: { plan: 'pro', isActive: true, endDate: new Date(Date.now() + 365 * 864e5) }, createdAt: new Date(), ...extra })
    return email
  }
  const overflow = []
  const snap = async (name) => { overflow.push(...(await shoot(P, 'pengaman', name))) }
  const external = []
  P.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) external.push(r.url()) })
  const dialogs = []
  P.on('dialog', (d) => dialogs.push(d.message()))
  const logout = async () => { const c = await P.createCDPSession(); await c.send('Network.clearBrowserCookies'); await c.detach() }

  // ---- superadmin membuat kode
  await login(P, await account('super', { role: 'superadmin' }))
  await P.goto(`${BASE}/dashboard/admin/invites`, { waitUntil: 'networkidle2' })
  rec('menu Undangan tampil dan mode undangan dinyatakan', Boolean(await P.$('a[href="/dashboard/admin/invites"]')) && await waitText(P, 'hanya dengan undangan'))
  await clickButton(P, 'Buat kode undangan')
  await P.waitForSelector('[data-testid=kode-baru] li')
  const code = await P.$eval('[data-testid=kode-baru] li', (e) => e.innerText.trim())
  rec('kode baru tampil sekali', /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/.test(code) && await waitText(P, 'Belum dipakai'))
  await snap('undangan')
  await clickButton(P, 'Sudah disalin')
  await P.reload({ waitUntil: 'networkidle2' }); await waitText(P, 'Daftar kode')
  rec('sesudah dimuat ulang kode asli tidak tampil', !(await body(P)).includes(code))

  await P.goto(`${BASE}/dashboard/admin/plans`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('#st-total'); await P.waitForSelector('[data-testid=storage-used]')
  await P.click('#st-total', { count: 3 }); await P.type('#st-total', '321')
  await clickButton(P, 'Simpan batas penyimpanan')
  rec('batas penyimpanan disimpan', await waitText(P, 'Batas penyimpanan disimpan') && (await db.collection('settings').findOne({ _id: 'storage' }))?.value.figureTotalMb === 321)
  await P.$eval('#st-total', (e) => e.scrollIntoView({ block: 'center' }))
  await snap('penyimpanan')
  await db.collection('settings').deleteOne({ _id: 'storage' })

  // ---- pendaftaran dengan kode
  await logout()
  await P.goto(`${BASE}/register`, { waitUntil: 'networkidle2' }); await sleep(1500)
  rec('halaman daftar meminta kode undangan', Boolean(await P.$('#inviteCode')))
  const email = `uipbaru${Date.now()}@ui.test`
  await P.type('#name', 'Pengguna Undangan'); await P.type('#email', email); await P.type('#password', PASSWORD)
  await clickButton(P, 'Daftar')
  rec('tanpa kode: pesan jelas', await waitText(P, 'Masukkan kode undangan'))
  await P.type('#inviteCode', 'ABCD-EFGH-JKMN-PQRS'); await clickButton(P, 'Daftar')
  rec('kode salah: ditolak dengan alasan', await waitText(P, 'Kode undangan tidak valid'))
  await snap('daftar-kode-salah')
  await P.click('#inviteCode', { count: 3 }); await P.type('#inviteCode', code); await clickButton(P, 'Daftar')
  rec('kode sah: akun dibuat', await waitText(P, 'Periksa email Anda') && Boolean(await users.findOne({ email })))

  // ---- akun belum terverifikasi
  await login(P, email)
  rec('pemberitahuan verifikasi tampil', await P.waitForSelector('[data-testid=verify-banner]', { timeout: 15000 }).then(() => true, () => false))
  await clickButton(P, 'Kirim ulang tautan verifikasi')
  rec('kirim ulang memberi tanggapan', await waitText(P, 'Tautan verifikasi dikirim'))
  await snap('belum-verifikasi')
  const pid = await P.evaluate(async () => {
    const h = { 'content-type': 'application/json' }
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Proyek UI Pengaman' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: h, body: JSON.stringify({ baseRevision: 0, source: '# Naskah\n\n## Introduction\nIsi.\n' }) })
    return id
  })
  const openFigures = async () => {
    await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
    await P.waitForSelector('textarea[aria-label="Editor naskah"]')
    await P.evaluate(() => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.trim() === 'Gambar')?.click())
    await P.waitForSelector('[data-testid=diagram-toggle]')
  }
  await openFigures()
  await P.click('[data-testid=diagram-toggle]'); await click(P, 'diagram-sample'); await click(P, 'diagram-render')
  await P.waitForSelector('[data-testid=diagram-preview]', { timeout: 45000 })
  await click(P, 'diagram-save')
  const baru = await users.findOne({ email })
  rec('unggah gambar ditolak dengan alasan verifikasi', await waitText(P, 'Verifikasi email Anda untuk memakai fitur ini') && (await db.collection('figures').countDocuments({ userId: baru._id })) === 0)
  await snap('unggah-ditolak')
  await users.updateOne({ email }, { $set: { emailVerified: true } })
  await openFigures()
  rec('sesudah terverifikasi pemberitahuan hilang', (await P.$('[data-testid=verify-banner]')) === null)

  // ---- serangan lewat diagram
  await P.click('[data-testid=diagram-toggle]')
  for (const [name, source] of ATTACKS) {
    await setSource(P, source); await click(P, 'diagram-render')
    // selesai bila pratinjau muncul atau pesan galat tampil
    const outcome = await P.waitForFunction(() => (document.querySelector('[data-testid=diagram-preview]') ? 'dirender' : document.querySelector('[role=alert]')?.innerText || false), { timeout: 45000, polling: 200 }).then((h) => h.jsonValue(), () => 'tidak selesai')
    await sleep(700)
    const state = await P.evaluate(() => ({
      pwn: window.__pwn !== undefined,
      injected: document.querySelectorAll('[onerror], [onload], iframe, foreignObject, img[src="x"], a[href*="evil"], script[src*="evil"]').length,
      leftover: document.querySelectorAll('svg[id^="fc-diagram-"], [id^="dfc-diagram-"]').length
    }))
    rec(`diagram jahat (${name}): tidak ada skrip, elemen tersisip, atau sisa SVG`, outcome !== 'tidak selesai' && !state.pwn && state.injected === 0 && state.leftover === 0, JSON.stringify({ outcome: outcome.slice(0, 40), ...state }))
  }
  rec('tidak ada dialog dari diagram', dialogs.length === 0, dialogs.join(' ').slice(0, 100))
  rec('tidak ada permintaan ke alamat luar', external.length === 0, external.slice(0, 3).join(' '))
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
  rec('tidak ada overflow pada tangkapan', overflow.length === 0, overflow.slice(0, 3).join(' | '))
  // penolakan 403 yang disengaja boleh tercatat di konsol; yang diperiksa pelanggaran CSP dan galat halaman
  rec('tidak ada pageerror', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
  console.log(`catatan: pesan CSP di konsol = ${csp.length}${csp.length ? ` ${csp[0].slice(0, 160)}` : ''}`)
})
