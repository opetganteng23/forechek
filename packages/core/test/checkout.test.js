'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const c = require('../index')

const NOW = new Date('2026-12-01T00:00:00Z')
const KEY = 'SB-Mid-server-dummy-key-for-tests'
const SECRET_DETAIL = 'rahasia-internal-midtrans'
const settings = (over = {}) => {
  const s = c.defaultPlanSettings({})
  s.plans.pro.priceMonthlyIdr = 99000; s.plans.pro.priceYearlyIdr = 990000; s.plans.institutional.priceMonthlyIdr = 500000; s.plans.institutional.priceYearlyIdr = 4000000
  return Object.assign(s, over)
}
const code = async (fn) => { try { await fn(); return null } catch (e) { return e.code } }

function fakePayments() {
  const rows = []
  let n = 0
  const match = (r, q) => Object.entries(q).every(([k, v]) => r[k] === v)
  return {
    rows,
    findOne: async (q) => { const r = rows.find((x) => match(x, q)); return r ? { ...r } : null },
    create: async (d) => { if (d.openKey && rows.some((x) => x.openKey === d.openKey)) throw Object.assign(new Error('dup'), { code: 11000 }); const r = { _id: `p${++n}`, ...d }; rows.push(r); return { ...r } },
    updateOne: async (f, u) => { const r = rows.find((x) => match(x, f)); if (!r) return; Object.assign(r, u.$set); for (const k of Object.keys(u.$unset || {})) delete r[k] }
  }
}
function fakeGateway(over = {}) {
  const calls = { create: [], expire: [] }
  return {
    calls, configured: true,
    createTransaction: async (x) => { calls.create.push(x); await new Promise((r) => setImmediate(r)); return { token: `tok-${calls.create.length}`, redirectUrl: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/x' } },
    getStatus: async () => null,
    expire: async (id) => { calls.expire.push(id) },
    ...over
  }
}
const user = { id: 'u1', email: 'a@b.id', name: 'A', role: 'user' }
const setup = (over = {}) => {
  const Payment = fakePayments()
  const gateway = fakeGateway(over)
  const logs = []
  const base = { user, Payment, gateway, log: { warn: (...a) => logs.push(a) }, now: () => NOW, offers: c.offersFrom(settings()) }
  return { Payment, gateway, logs, buy: (plan = 'pro_monthly', extra = {}) => c.createCheckout({ ...base, input: { plan }, ...extra }) }
}

test('daftar paket: harga dari pengaturan; kosong atau 0 tidak dijual; paket uji hanya superadmin', () => {
  assert.deepEqual(c.offersFrom(c.defaultPlanSettings({})), [])
  const list = c.offersFrom(settings(), { testPrice: 10000 })
  assert.deepEqual(list.map((o) => [o.plan, o.priceIdr, o.days]), [['pro_monthly', 99000, 30], ['pro_yearly', 990000, 365], ['institutional', 4000000, 365]], 'institusi 365 hari memakai harga TAHUNAN')
  assert.ok(c.offersFrom(settings(), { testPrice: 10000, isSuperAdmin: true }).some((o) => o.plan === 'uji' && o.priceIdr === 10000))
  assert.ok(!c.offersFrom(settings(), { testPrice: null, isSuperAdmin: true }).some((o) => o.plan === 'uji'))
  for (const bad of [999, 100001, 1.5, '1000', 0, -1]) assert.throws(() => c.validTestPrice(bad))
  assert.equal(c.validTestPrice(null), null)
})

test('pesanan: jumlah dan order_id dari server; masukan lain dari klien ditolak', async () => {
  const s = setup()
  for (const input of [{ plan: 'pro_monthly', amount: 1 }, { plan: 'pro_monthly', gross_amount: 1 }, { plan: 'pro_monthly', orderId: 'x' }, { plan: 'pro_monthly', userId: 'u2' }, null]) assert.equal(await code(() => s.buy('pro_monthly', { input })), 'VALIDATION_ERROR', JSON.stringify(input))
  for (const plan of ['uji', 'free', '__proto__', { $ne: null }]) assert.equal(await code(() => s.buy(plan)), 'VALIDATION_ERROR', JSON.stringify(plan))
  assert.equal(s.Payment.rows.length, 0)
  const { order, reused } = await s.buy()
  assert.equal(reused, false)
  assert.equal(order.amount, 99000)
  assert.match(order.orderId, /^FC-20261201-[0-9a-f]{20}$/)
  assert.equal(s.gateway.calls.create[0].amount, 99000)
  assert.equal(s.Payment.rows[0].userId, 'u1')
})

test('satu pesanan tertunda per pengguna per paket: permintaan ulang dan serentak memakai pesanan yang sama', async () => {
  const s = setup()
  const rs = await Promise.allSettled(Array.from({ length: 8 }, () => s.buy()))
  assert.equal(s.Payment.rows.filter((r) => r.status === 'pending').length, 1)
  assert.equal(s.gateway.calls.create.length, 1)
  assert.ok(rs.every((r) => r.status === 'fulfilled' || r.reason.code === 'REQUEST_IN_PROGRESS'))
  const again = await s.buy()
  assert.equal(again.reused, true)
  assert.equal(s.gateway.calls.create.length, 1)
  await s.buy('pro_yearly')
  assert.equal(s.Payment.rows.filter((r) => r.status === 'pending').length, 2, 'paket lain boleh punya pesanan sendiri')
})

test('pesanan lama ditutup bila kedaluwarsa, harga berubah, atau pembuatannya macet', async () => {
  const s = setup()
  const a = await s.buy()
  const b = await s.buy('pro_monthly', { now: () => new Date(+NOW + 25 * 3600 * 1000) })
  assert.notEqual(a.order.orderId, b.order.orderId)
  assert.equal(s.Payment.rows[0].status, 'expired')
  const cheaper = settings(); cheaper.plans.pro.priceMonthlyIdr = 50000
  const d = await s.buy('pro_monthly', { offers: c.offersFrom(cheaper), now: () => new Date(+NOW + 25 * 3600 * 1000) })
  assert.equal(d.order.amount, 50000)
  assert.deepEqual(s.gateway.calls.expire, [b.order.orderId])
  assert.equal(s.Payment.rows[1].amount, 99000, 'catatan lama tidak diubah jumlahnya')
  delete s.Payment.rows[2].gatewayTransactionId
  const e = await s.buy('pro_monthly', { offers: c.offersFrom(cheaper), now: () => new Date(+NOW + 25 * 3600 * 1000 + 3 * 60 * 1000) })
  assert.notEqual(e.order.orderId, d.order.orderId)
})

test('gagal di Midtrans: galat umum tanpa rincian, pesanan ditutup, log tanpa rahasia, dapat dicoba lagi', async () => {
  let fail = true
  const s = setup({ createTransaction: async () => { if (fail) throw Object.assign(new Error(`${SECRET_DETAIL} ${KEY}`), { httpStatus: 401 }); return { token: 't', redirectUrl: 'u' } } })
  let error
  try { await s.buy() } catch (e) { error = e }
  assert.equal(error.code, 'PROVIDER_ERROR')
  assert.ok(!JSON.stringify([error.message, error.details, s.logs]).includes(SECRET_DETAIL))
  assert.ok(!JSON.stringify(s.logs).includes(KEY))
  assert.equal(s.Payment.rows[0].status, 'failed')
  assert.equal(s.Payment.rows[0].openKey, undefined)
  fail = false
  assert.equal((await s.buy()).order.status, 'pending')
})

test('belum dikonfigurasi atau tanpa harga: tidak membuat apa pun', async () => {
  const s = setup({ configured: false })
  assert.equal(await code(() => s.buy()), 'PROVIDER_NOT_CONFIGURED')
  const t = setup()
  assert.equal(await code(() => t.buy('pro_monthly', { offers: [] })), 'VALIDATION_ERROR')
  assert.equal(s.Payment.rows.length + t.Payment.rows.length, 0)
})

test('pesanan milik pengguna lain: tidak ditemukan untuk dibaca maupun dibatalkan', async () => {
  const s = setup()
  const { order } = await s.buy()
  for (const orderId of [order.orderId, 'tidak-ada', '../x', { $ne: null }]) assert.equal(await code(() => c.cancelCheckout({ userId: 'u2', orderId, Payment: s.Payment, gateway: s.gateway })), 'NOT_FOUND')
  assert.equal(await code(() => c.ownOrder(s.Payment, 'u2', order.orderId)), 'NOT_FOUND')
  assert.equal(s.Payment.rows[0].status, 'pending')
  assert.equal(s.gateway.calls.expire.length, 0)
})

test('batalkan: ditolak bila sudah dibayar atau penyedia gagal; berhasil menutup pesanan', async () => {
  const s = setup({ getStatus: async () => ({ transaction_status: 'settlement' }) })
  const { order } = await s.buy()
  const args = { userId: 'u1', orderId: order.orderId, Payment: s.Payment, gateway: s.gateway }
  assert.equal(await code(() => c.cancelCheckout(args)), 'CONFLICT')
  s.gateway.getStatus = async () => { throw Object.assign(new c.AppError('PROVIDER_ERROR', 'x'), { httpStatus: 500 }) }
  assert.equal(await code(() => c.cancelCheckout(args)), 'PROVIDER_ERROR')
  assert.equal(s.Payment.rows[0].status, 'pending')
  s.gateway.getStatus = async () => ({ transaction_status: 'pending' })
  assert.equal((await c.cancelCheckout(args)).order.status, 'expired')
  assert.equal(s.gateway.calls.expire.length, 1)
  assert.equal(await code(() => c.cancelCheckout(args)), 'CONFLICT')
})

test('klien Midtrans: alamat tiruan hanya di sandbox dengan izin dan ke mesin sendiri', () => {
  const fake = { MIDTRANS_ALLOW_FAKE: 'true', MIDTRANS_FAKE_URL: 'http://127.0.0.1:3199' }
  assert.equal(c.midtransConfig(fake).apiBase, 'http://127.0.0.1:3199')
  assert.equal(c.midtransConfig({ ...fake, MIDTRANS_IS_PRODUCTION: 'true' }).apiBase, 'https://api.midtrans.com')
  assert.equal(c.midtransConfig({ ...fake, MIDTRANS_ALLOW_FAKE: '' }).apiBase, 'https://api.sandbox.midtrans.com')
  for (const url of ['https://jahat.example', 'http://127.0.0.1.jahat.example:80', 'http://10.0.0.1:80', 'http://127.0.0.1:3199/x']) assert.equal(c.midtransConfig({ ...fake, MIDTRANS_FAKE_URL: url }).apiBase, 'https://api.sandbox.midtrans.com', url)
  assert.equal(c.midtransConfig({ MIDTRANS_SERVER_KEY: 'a' }).configured, false)
  assert.equal(c.midtransConfig({ MIDTRANS_IS_PRODUCTION: 'true' }).snapJsUrl, 'https://app.midtrans.com/snap/snap.js')
})

test('klien Midtrans: kunci hanya di header; galat tidak memuat kunci atau pesan Midtrans', async () => {
  const seen = []
  const config = c.midtransConfig({ MIDTRANS_SERVER_KEY: KEY, MIDTRANS_CLIENT_KEY: 'SB-Mid-client-x' })
  const respond = (status, data) => async (url, opts) => { seen.push({ url, opts }); return { status, json: async () => data } }
  const errorOf = async (fn) => { try { await fn() } catch (e) { return e } return null }
  for (const impl of [respond(401, { status_message: SECRET_DETAIL }), async () => { throw new Error(`gagal ${KEY}`) }, respond(201, { token: 't', redirect_url: 'https://jahat.example/bayar' })]) {
    const e = await errorOf(() => c.createGateway(config, { fetchImpl: impl }).createTransaction({ orderId: 'o', amount: 1000, customer: { email: 'a@b.id', name: 'A' }, expiryHours: 24 }))
    assert.equal(e.code, 'PROVIDER_ERROR')
    assert.ok(!`${e.message} ${JSON.stringify(e)} ${e.stack}`.includes(KEY))
    assert.ok(!`${e.message} ${JSON.stringify(e)}`.includes(SECRET_DETAIL))
  }
  assert.ok(seen.every((s) => !s.url.includes(KEY) && !String(s.opts.body || '').includes(KEY) && s.opts.redirect === 'error'))
  assert.equal(await c.createGateway(config, { fetchImpl: respond(200, { status_code: '404' }) }).getStatus('o'), null)
  assert.equal((await errorOf(() => c.createGateway(config, { fetchImpl: respond(500, {}) }).getStatus('o'))).code, 'PROVIDER_ERROR')
})

test('status campuran: hanya settlement bersih atau capture accept yang berarti lunas', () => {
  const o = (transaction_status, fraud_status) => c.outcomeOf({ transaction_status, fraud_status })
  assert.deepEqual([o('settlement'), o('settlement', 'accept'), o('capture', 'accept')], ['paid', 'paid', 'paid'])
  assert.deepEqual([o('capture'), o('capture', 'challenge'), o('settlement', 'challenge')], ['review', 'review', 'review'])
  assert.deepEqual([o('capture', 'deny'), o('settlement', 'deny'), o('deny'), o('cancel'), o('failure')], ['failed', 'failed', 'failed', 'failed', 'failed'])
  assert.deepEqual([o('pending'), o('authorize'), o('expire'), o('refund'), o('partial_refund'), o('aneh'), o(undefined)], ['pending', 'pending', 'expired', 'refunded', 'partial_refund', 'ignore', 'ignore'])
})

test('webhook: tanpa konfirmasi Midtrans tidak ada aktivasi', async () => {
  const base = { _id: 'p1', userId: 'u1', plan: 'pro_monthly', amount: 99000, status: 'pending', gatewayOrderId: 'o1' }
  const body = { order_id: 'o1', gross_amount: '99000.00', transaction_status: 'settlement', payment_type: 'qris' }
  let writes = 0
  const Payment = { findOne: async () => ({ ...base }), findOneAndUpdate: async () => { writes++; return base } }
  const User = { updateOne: async () => { writes++ }, findById: async () => null }
  const answers = [async () => { throw new Error('jaringan') }, async () => null, async () => ({ ...body, transaction_status: 'pending' }), async () => ({ ...body, transaction_status: 'expire' }), async () => ({ ...body, gross_amount: '1000.00' }), async () => ({ ...body, order_id: 'lain' }), async () => ({ ...body, transaction_status: 'capture', fraud_status: 'challenge' })]
  for (const fetchStatus of answers) {
    const r = await c.processMidtransNotification({ body, Payment, User, fetchStatus })
    assert.equal(r.status, 503)
  }
  assert.equal(writes, 0)
  await assert.rejects(() => c.processMidtransNotification({ body, Payment, User }), /fetchStatus wajib/)
  assert.equal((await c.processMidtransNotification({ body: { ...body, currency: 'USD' }, Payment, User, fetchStatus: async () => body })).status, 409)
})
