/* eslint-env node, browser */
// UI pembayaran dengan Midtrans dan Snap TIRUAN: paket dari harga superadmin, paket uji, tombol, status pesanan, dan CSP.
const bcrypt = require('bcryptjs')
const { BASE, PASSWORD, sleep, rec, body, waitText, noOverflow, shoot, login, run } = require('./ui-lib')
const { startFakeMidtrans, sign, KEY } = require('../e2e/fake-midtrans')

const clickIn = (P, testid, text) => P.evaluate((testid, text) => { const root = testid ? document.querySelector(`[data-testid=${testid}]`) : document; const b = root && [...root.querySelectorAll('button')].find((x) => x.innerText.trim() === text && !x.disabled); if (b) { b.click(); return true } return false }, testid, text)
const ok = async (P) => { await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]') }

run(async ({ P, db, errors, csp }) => {
  const gw = await startFakeMidtrans()
  try {
    await db.collection('settings').deleteMany({ _id: { $in: ['plans', 'payment_test'] } })
    await db.collection('payments').deleteMany({})
    const account = async (name, role) => {
      const email = `uib${name}${Date.now()}@ui.test`
      await db.collection('users').insertOne({ name: 'UI ' + name, email, password: await bcrypt.hash(PASSWORD, 4), role, isActive: true, emailVerified: true, subscription: { plan: 'free', isActive: false }, createdAt: new Date() })
      return email
    }
    const overflow = []
    const snap = async (name) => { overflow.push(...(await shoot(P, 'pembayaran', name))) }
    const logout = async () => { const c = await P.createCDPSession(); await c.send('Network.clearBrowserCookies'); await c.detach() }
    const user = await account('biasa', 'user')
    const superEmail = await account('super', 'superadmin')

    await login(P, user)
    rec('menu Paket tampil', Boolean(await P.$('a[href="/dashboard/billing"]')))
    await P.goto(`${BASE}/dashboard/billing`, { waitUntil: 'networkidle2' })
    rec('tanpa harga: paket berbayar belum tersedia, tanpa kartu paket uji', await waitText(P, 'Paket berbayar belum tersedia') && !(await body(P)).includes('Paket uji (superadmin)'))
    await snap('belum-ada-paket')

    await logout(); await login(P, superEmail)
    await P.goto(`${BASE}/dashboard/billing`, { waitUntil: 'networkidle2' }); await P.waitForSelector('#uji-harga')
    await P.type('#uji-harga', '5000'); await clickIn(P, null, 'Simpan harga uji')
    rec('superadmin menyimpan harga uji dan paketnya tampil', await waitText(P, 'Harga paket uji disimpan') && await P.waitForSelector('[data-testid=paket-uji]').then(() => true, () => false) && await waitText(P, 'Rp 5.000'))
    await clickIn(P, 'paket-uji', 'Beli paket ini')
    rec('konfirmasi menyebut jumlah dan mode uji', await waitText(P, 'Total Rp 5.000') && await waitText(P, 'bukan uang sungguhan'))
    await ok(P)
    const opened = await P.waitForFunction(() => window.__snapTokens && window.__snapTokens.length === 1, { timeout: 20000 }).then(() => true, () => false)
    const order = await db.collection('payments').findOne({ plan: 'uji' })
    rec('Snap dimuat (lolos CSP) dan dibuka dengan token pesanan dari server', opened && order && (await P.evaluate(() => window.__snapTokens[0])) === order.gatewayTransactionId)
    rec('Snap memakai kunci client, kunci server tidak ada di halaman', (await P.evaluate(() => window.__snapKey)) === 'SB-Mid-client-dummy-e2e' && !(await P.content()).includes(KEY))
    rec('status pesanan menunggu pembayaran', await waitText(P, 'Menunggu pembayaran'))
    await snap('menunggu')
    rec('paket belum aktif sebelum webhook', await waitText(P, 'Paket Anda: Trial'))
    await clickIn(P, 'pesanan', 'Lanjutkan pembayaran')
    rec('Lanjutkan pembayaran memakai token yang sama', await P.waitForFunction(() => window.__snapTokens.length === 2 && window.__snapTokens[0] === window.__snapTokens[1], { timeout: 15000 }).then(() => true, () => false))

    const n = { order_id: order.gatewayOrderId, status_code: '200', gross_amount: '5000.00', transaction_status: 'settlement', payment_type: 'qris' }
    gw.set(order.gatewayOrderId, n)
    const r = await fetch(`${BASE}/api/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...n, signature_key: sign(n) }) })
    await clickIn(P, 'pesanan', 'Periksa status')
    rec('sesudah webhook: pesanan lunas dan paket aktif', r.status === 200 && await waitText(P, 'Lunas') && await waitText(P, 'Paket Anda: Pro'))
    await snap('lunas')

    await clickIn(P, 'paket-uji', 'Beli paket ini'); await ok(P)
    await P.waitForFunction(() => window.__snapTokens.length === 3, { timeout: 15000 }).catch(() => {})
    await clickIn(P, 'pesanan', 'Batalkan pesanan'); await ok(P)
    rec('batalkan pesanan: status dan pesan jelas', await waitText(P, 'Pesanan dibatalkan') && await waitText(P, 'Kedaluwarsa atau dibatalkan'))

    gw.faults.create = 500
    await clickIn(P, 'paket-uji', 'Beli paket ini'); await ok(P)
    rec('Midtrans gagal: pesan umum tanpa rincian', await waitText(P, 'Layanan pembayaran sedang bermasalah') && !(await body(P)).includes('rahasia-internal'))
    gw.faults.create = 0

    gw.faults.snapJs = 1
    await P.reload({ waitUntil: 'networkidle2' }); await P.waitForSelector('[data-testid=paket-uji]')
    await clickIn(P, 'paket-uji', 'Beli paket ini'); await ok(P)
    rec('Snap gagal dimuat: tautan halaman pembayaran ditampilkan', await P.waitForSelector('[data-testid=tautan-bayar]', { timeout: 15000 }).then(() => true, () => false))
    await snap('tautan-cadangan')
    gw.faults.snapJs = 0

    await P.setViewport({ width: 375, height: 812 }); await sleep(500)
    rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
    rec('tidak ada overflow pada tangkapan', overflow.length === 0, overflow.slice(0, 3).join(' | '))
    rec('tidak ada pelanggaran CSP dan pageerror', csp.length === 0 && errors.length === 0, JSON.stringify([...csp, ...errors].slice(0, 3)))
  } finally {
    await db.collection('settings').deleteMany({ _id: { $in: ['plans', 'payment_test'] } })
    await db.collection('payments').deleteMany({})
    await gw.close()
  }
})
