// Uji HTTP pembayaran dengan Midtrans TIRUAN dan webhook bertanda tangan buatan skrip: pembuatan pesanan, kepemilikan,
// paket uji superadmin, pemutaran ulang, jumlah tidak cocok, order milik orang lain, status campuran, dan pembatalan.
const { BASE, connectDb, makeUser, check, finish, Client } = require('./lib')
const { startFakeMidtrans, sign, KEY } = require('./fake-midtrans')

const DAY = 864e5
const SECRET_DETAIL = 'rahasia-internal-midtrans'

;(async () => {
  const { mc, db } = await connectDb()
  const gw = await startFakeMidtrans()
  await db.collection('settings').deleteMany({ _id: { $in: ['plans', 'payment_test'] } })
  const SA = await makeUser(db, 'bayarsuper', { trial: true })
  await db.collection('users').updateOne({ _id: SA.id }, { $set: { role: 'superadmin' } })
  const SAC = new Client(); await SAC.login(SA.email)
  const AD = await makeUser(db, 'bayaradmin', { trial: true })
  await db.collection('users').updateOne({ _id: AD.id }, { $set: { role: 'admin' } })
  const ADC = new Client(); await ADC.login(AD.email)
  const U = await makeUser(db, 'pembeli', { trial: true })
  const O = await makeUser(db, 'lain', { trial: true })
  const V = await makeUser(db, 'tolak', { trial: true }) // untuk uji penolakan agar batas laju pembeli tidak terpakai
  const anon = new Client()

  const payments = (q) => db.collection('payments').find(q).toArray()
  const sub = async (id) => (await db.collection('users').findOne({ _id: id })).subscription
  const responses = []
  const create = async (C, body, headers) => { const r = await C.json('POST', '/api/payments/create', body, headers); responses.push(r.body); return r }
  const notify = async (fields, { key = KEY, tamper } = {}) => {
    const b = { status_code: '200', payment_type: 'bank_transfer', ...fields }
    b.signature_key = sign(b, key)
    const res = await fetch(BASE + '/api/payments/webhook', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...b, ...tamper }) })
    const body = await res.json().catch(() => null)
    responses.push(body)
    return { status: res.status, body }
  }
  // notifikasi yang cocok dengan status di Midtrans tiruan
  const settle = async (order, over = {}) => { const f = { order_id: order.orderId, gross_amount: `${order.amount}.00`, transaction_status: 'settlement', ...over }; gw.set(order.orderId, f); return notify(f) }

  // ---- tanpa harga, tanpa login
  check('belum ada harga: daftar paket kosong dan pembuatan 400', (await U.C.json('GET', '/api/payments/config')).body.data.offers.length === 0 && (await create(V.C, { plan: 'pro_monthly' })).status === 400)
  const un = [(await create(anon, { plan: 'pro_monthly' })).status, (await anon.json('GET', '/api/payments/config')).status, (await anon.json('GET', '/api/payments/history')).status, (await anon.json('GET', '/api/payments/orders/x')).status, (await anon.json('POST', '/api/payments/orders/x/cancel')).status, (await anon.json('PUT', '/api/admin/payment-test', { priceIdr: 5000 })).status]
  check('tanpa login: 401 di semua rute pembayaran', un.every((s) => s === 401), un)

  // ---- harga paket uji hanya superadmin
  const st = [(await U.C.json('PUT', '/api/admin/payment-test', { priceIdr: 5000 })).status, (await ADC.json('PUT', '/api/admin/payment-test', { priceIdr: 5000 })).status, (await SAC.json('PUT', '/api/admin/payment-test', { priceIdr: 5000 }, { origin: 'https://jahat.example' })).status]
  check('harga uji: pengguna, admin, dan Origin asing ditolak 403', st.join() === '403,403,403', st)
  check('harga uji di luar batas ditolak', (await SAC.json('PUT', '/api/admin/payment-test', { priceIdr: 500 })).status === 400 && (await SAC.json('PUT', '/api/admin/payment-test', { priceIdr: 200000 })).status === 400)
  check('superadmin menyimpan harga uji', (await SAC.json('PUT', '/api/admin/payment-test', { priceIdr: 5000 })).status === 200)
  const cu = (await U.C.json('GET', '/api/payments/config')).body.data
  const ca = (await ADC.json('GET', '/api/payments/config')).body.data
  const cs = (await SAC.json('GET', '/api/payments/config')).body.data
  check('paket uji hanya terlihat superadmin', !cu.offers.length && !ca.offers.length && !('test' in cu) && !('test' in ca) && cs.offers.map((o) => o.plan).join() === 'uji' && cs.test.priceIdr === 5000)
  check('paket uji tidak tampil di daftar harga publik', !JSON.stringify((await anon.json('GET', '/api/plans')).body).includes('uji'))
  check('pengguna biasa dan admin tidak dapat membeli paket uji', (await create(V.C, { plan: 'uji' })).status === 400 && (await create(ADC, { plan: 'uji' })).status === 400 && (await payments({ plan: 'uji' })).length === 0)
  check('kunci server tidak pernah dikirim ke peramban', cs.clientKey && !JSON.stringify([cu, cs]).includes(KEY))

  // ---- harga selalu dari database
  const plans = (await SAC.json('GET', '/api/admin/plans')).body.data.settings.plans
  plans.pro.priceMonthlyIdr = 99000
  await SAC.json('PUT', '/api/admin/plans', { trialPapers: 1, plans })
  const tamper = [await create(V.C, { plan: 'pro_monthly', amount: 1 }), await create(V.C, { plan: 'pro_monthly', gross_amount: 1 }), await create(V.C, { plan: 'pro_monthly', orderId: 'MILIKKU' }), await create(V.C, { plan: 'pro_monthly', userId: String(O.id) })]
  check('jumlah, nomor pesanan, atau userId dari klien ditolak 400', tamper.every((r) => r.status === 400) && (await payments({ userId: V.id })).length === 0, tamper.map((r) => r.status))
  check('Origin asing ditolak 403', (await create(V.C, { plan: 'pro_monthly' }, { origin: 'https://jahat.example' })).status === 403)
  await db.collection('users').updateOne({ _id: V.id }, { $set: { emailVerified: false } })
  check('email belum terverifikasi ditolak 403', (await create(V.C, { plan: 'pro_monthly' })).body.error?.details?.code === 'EMAIL_UNVERIFIED')

  // ---- gagal di Midtrans
  gw.faults.create = 500
  const broken = await create(U.C, { plan: 'pro_monthly' })
  gw.faults.create = 0
  const failedRow = (await payments({ userId: U.id }))[0]
  check('Midtrans gagal: 502 umum tanpa rincian, pesanan ditandai gagal', broken.status === 502 && broken.body.error.code === 'PROVIDER_ERROR' && !JSON.stringify(broken.body).includes(SECRET_DETAIL) && failedRow.status === 'failed' && !failedRow.openKey, broken.body)

  // ---- satu pesanan tertunda
  const burst = await Promise.all(Array.from({ length: 5 }, () => create(U.C, { plan: 'pro_monthly' })))
  const open = await payments({ userId: U.id, status: 'pending' })
  check('5 permintaan serentak: tepat satu pesanan tertunda', open.length === 1 && burst.every((r) => [200, 201, 409].includes(r.status)) && burst.some((r) => r.status === 201), burst.map((r) => r.status))
  const again = await create(U.C, { plan: 'pro_monthly' })
  const order = again.body.data.order
  check('permintaan ulang mengembalikan pesanan yang sama (200)', again.status === 200 && again.body.data.reused === true && order.orderId === open[0].gatewayOrderId)
  const sent = JSON.parse(gw.log.filter((l) => l.url === '/snap/v1/transactions' && l.body.includes(order.orderId))[0].body)
  check('Midtrans menerima jumlah dan order_id dari server', sent.transaction_details.gross_amount === 99000 && /^FC-\d{8}-[0-9a-f]{20}$/.test(order.orderId))

  // ---- kepemilikan
  const foreign = [(await O.C.json('GET', `/api/payments/orders/${order.orderId}`)).status, (await O.C.json('POST', `/api/payments/orders/${order.orderId}/cancel`)).status]
  const otherHistory = (await O.C.json('GET', '/api/payments/history')).body.data.orders
  check('pesanan milik pengguna lain: 404, tidak muncul di riwayatnya', foreign.join() === '404,404' && otherHistory.length === 0, foreign)
  check('pemilik dapat membaca pesanannya', (await U.C.json('GET', `/api/payments/orders/${order.orderId}`)).body.data.order.status === 'pending')

  // ---- webhook: penolakan
  const f = { order_id: order.orderId, gross_amount: '99000.00', transaction_status: 'settlement' }
  gw.set(order.orderId, f)
  check('tanda tangan kunci lain: 401', (await notify(f, { key: 'SB-Mid-server-penyerang' })).status === 401)
  check('isi diubah sesudah ditandatangani: 401', (await notify(f, { tamper: { gross_amount: '1.00' } })).status === 401)
  check('order tak dikenal: 404', (await notify({ ...f, order_id: 'FC-20260101-00000000000000000000' })).status === 404)
  const wrong = await notify({ ...f, gross_amount: '1000.00' })
  check('jumlah tidak cocok: 409', wrong.status === 409, wrong.status)
  for (const [label, fields] of [['pending', { transaction_status: 'pending' }], ['capture challenge', { transaction_status: 'capture', fraud_status: 'challenge', payment_type: 'credit_card' }]]) {
    gw.set(order.orderId, { ...f, ...fields })
    const r = await notify({ ...f, ...fields })
    check(`${label}: 200 tanpa aktivasi, tetap menunggu`, r.status === 200 && (await payments({ gatewayOrderId: order.orderId }))[0].status === 'pending' && (await sub(U.id)).plan === 'free')
  }
  // notifikasi mengaku lunas tetapi Midtrans berkata lain
  gw.set(order.orderId, { ...f, transaction_status: 'pending' })
  const lie = await notify(f)
  gw.set(order.orderId, { ...f, gross_amount: '1000.00' })
  const lieAmount = await notify(f)
  gw.faults.status = 500
  const down = await notify(f)
  gw.faults.status = 0
  check('cek ulang ke Midtrans tidak cocok atau gagal: 503, paket tetap free', [lie, lieAmount, down].every((r) => r.status === 503) && (await sub(U.id)).plan === 'free' && !JSON.stringify(down.body).includes(SECRET_DETAIL), [lie.status, lieAmount.status, down.status])
  // isi notifikasi menunjuk pengguna lain
  gw.set(order.orderId, f)
  const redirect = await notify({ ...f, user_id: String(O.id), custom_field1: String(O.id), customer_details: { email: O.email } })
  check('paket diberikan hanya kepada pemilik pesanan, bukan pengguna yang disebut notifikasi', redirect.status === 200 && (await sub(U.id)).plan === 'pro' && (await sub(O.id)).plan === 'free')
  const end1 = +(await sub(U.id)).endDate
  check('aktif 30 hari; pesanan lunas dan tidak lagi terbuka', Math.abs(end1 - Date.now() - 30 * DAY) < 60_000 && (await payments({ gatewayOrderId: order.orderId }))[0].status === 'paid' && !(await payments({ gatewayOrderId: order.orderId }))[0].openKey)

  // ---- pemutaran ulang
  const replay = await Promise.all(Array.from({ length: 10 }, () => notify(f)))
  check('10 pemutaran ulang: 200 dan masa aktif tidak bertambah', replay.every((r) => r.status === 200) && +(await sub(U.id)).endDate === end1)
  for (const t of ['expire', 'deny', 'pending']) await notify({ ...f, transaction_status: t })
  check('expire, deny, atau pending sesudah lunas tidak menurunkan status', (await payments({ gatewayOrderId: order.orderId }))[0].status === 'paid' && +(await sub(U.id)).endDate === end1)
  await notify({ ...f, transaction_status: 'cancel' })
  const flagged = (await payments({ gatewayOrderId: order.orderId }))[0]
  check('cancel sesudah lunas: tetap lunas tetapi ditandai untuk diperiksa', flagged.status === 'paid' && Boolean(flagged.review))
  // aktivasi terputus sesudah klaim, dituntaskan oleh pemutaran ulang
  await db.collection('users').updateOne({ _id: U.id }, { $set: { subscription: { plan: 'free', isActive: false } } })
  await db.collection('payments').updateOne({ gatewayOrderId: order.orderId }, { $set: { needsActivation: true } })
  await notify(f)
  const healed = await sub(U.id)
  await notify(f)
  check('aktivasi terputus dituntaskan sekali oleh pengiriman ulang', healed.plan === 'pro' && +(await sub(U.id)).endDate === +healed.endDate && (await payments({ gatewayOrderId: order.orderId }))[0].needsActivation === false)
  // refund
  gw.set(order.orderId, f)
  check('refund yang tidak dikonfirmasi Midtrans: 503', (await notify({ ...f, transaction_status: 'refund' })).status === 503)
  gw.set(order.orderId, { ...f, transaction_status: 'refund' })
  await notify({ ...f, transaction_status: 'refund' })
  gw.set(order.orderId, f)
  const after = await notify(f)
  const refunded = (await payments({ gatewayOrderId: order.orderId }))[0]
  check('refund terkonfirmasi: ditandai; notifikasi lunas lama tidak menghidupkan kembali', refunded.status === 'refunded' && after.status === 200 && Boolean(refunded.review))

  // ---- status campuran pada pesanan lain
  const mk = async () => (await create(O.C, { plan: 'pro_monthly' })).body.data.order
  const o1 = await mk()
  await settle(o1, { transaction_status: 'deny' })
  check('deny: gagal, tanpa paket', (await payments({ gatewayOrderId: o1.orderId }))[0].status === 'failed' && (await sub(O.id)).plan === 'free')
  await settle(o1, { transaction_status: 'capture', fraud_status: 'accept', payment_type: 'credit_card' })
  check('percobaan ulang yang berhasil pada order yang sama (capture accept) mengaktifkan sekali', (await payments({ gatewayOrderId: o1.orderId }))[0].status === 'paid' && (await sub(O.id)).plan === 'pro')
  const endO = +(await sub(O.id)).endDate
  const o2 = await mk()
  await settle(o2, { transaction_status: 'expire' })
  const o3 = await mk()
  await settle(o3, { transaction_status: 'cancel' })
  const o4 = await mk()
  await settle(o4, { transaction_status: 'settlement', fraud_status: 'deny' })
  const states = await Promise.all([o2, o3, o4].map(async (x) => (await payments({ gatewayOrderId: x.orderId }))[0].status))
  check('expire, cancel, dan fraud_status deny: tidak menambah masa aktif', states.join() === 'expired,failed,failed' && +(await sub(O.id)).endDate === endO && o2.orderId !== o3.orderId, states)

  // ---- batalkan
  const o5 = await mk()
  gw.set(o5.orderId, { order_id: o5.orderId, gross_amount: '99000.00', transaction_status: 'settlement' })
  check('batalkan pesanan yang sudah dibayar: 409', (await O.C.json('POST', `/api/payments/orders/${o5.orderId}/cancel`)).status === 409)
  gw.set(o5.orderId, { order_id: o5.orderId, gross_amount: '99000.00', transaction_status: 'pending' })
  const cancelled = await O.C.json('POST', `/api/payments/orders/${o5.orderId}/cancel`)
  check('batalkan pesanan tertunda: 200, dimatikan di Midtrans, pesanan baru bisa dibuat', cancelled.status === 200 && cancelled.body.data.order.status === 'expired' && gw.log.some((l) => l.url === `/v2/${o5.orderId}/expire`) && (await mk()).orderId !== o5.orderId)

  // ---- pembelian paket uji oleh superadmin
  const t = (await create(SAC, { plan: 'uji' })).body.data.order
  await settle(t)
  const s = await sub(SA.id)
  check('paket uji: Rp 5000, aktif 1 hari', t.amount === 5000 && s.plan === 'pro' && Math.abs(+s.endDate - Date.now() - DAY) < 60_000)
  await db.collection('users').updateOne({ _id: SA.id }, { $set: { subscription: { plan: 'institutional', isActive: true, endDate: new Date(Date.now() + 10 * DAY) } } })
  await SAC.json('PUT', '/api/admin/payment-test', { priceIdr: 6000 })
  const t2 = (await create(SAC, { plan: 'uji' })).body.data.order
  await settle(t2)
  check('paket uji tidak menurunkan paket institusi yang aktif', t2.amount === 6000 && (await sub(SA.id)).plan === 'institutional')
  await SAC.json('PUT', '/api/admin/payment-test', { priceIdr: null })
  check('harga uji dikosongkan: paket uji hilang', (await SAC.json('GET', '/api/payments/config')).body.data.offers.every((o) => o.plan !== 'uji'))

  // ---- batas laju dan kebocoran
  const R = await makeUser(db, 'laju', { trial: true })
  const lim = []
  for (let i = 0; i < 12; i++) lim.push((await create(R.C, { plan: 'pro_monthly' })).status)
  check('batas laju pembuatan pesanan: 429 sesudah 10 per 10 menit', lim.slice(0, 10).every((x) => x < 400) && lim.slice(10).every((x) => x === 429), lim)
  const all = JSON.stringify(responses)
  check('tidak ada kunci atau pesan internal Midtrans pada respons mana pun', !all.includes(KEY) && !all.includes(SECRET_DETAIL) && !all.includes('signature_key'))

  await db.collection('settings').deleteMany({ _id: { $in: ['plans', 'payment_test'] } })
  await db.collection('payments').deleteMany({})
  await gw.close()
  await mc.close()
  finish()
})().catch((e) => {
  console.error('FATAL', e)
  process.exit(1)
})
