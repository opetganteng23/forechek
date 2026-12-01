'use strict'
const crypto = require('node:crypto')
const { AppError } = require('./errors')

// Pembuatan dan pembatalan pesanan. Model dan gateway DIINJEKSI agar dapat diuji tanpa database atau Midtrans.
// Aturan: jumlah dan order_id hanya dari server; satu pesanan tertunda per pengguna per paket (indeks unik pada openKey);
// semua pencarian pesanan disaring userId; paket TIDAK PERNAH diaktifkan dari sini (hanya webhook, lihat paymentWebhook.js).
const PAYMENT_PLANS = ['pro_monthly', 'pro_yearly', 'institutional', 'uji']
const TEST_PLAN = 'uji'
const EXPIRY_HOURS = 24
const STUCK_MS = 2 * 60 * 1000 // pesanan tanpa token lebih lama dari ini dianggap gagal dibuat
const TEST_PRICE = { min: 1000, max: 100_000 }

const bad = (message) => new AppError('VALIDATION_ERROR', message)
const busy = () => new AppError('REQUEST_IN_PROGRESS', 'Pesanan sedang dibuat. Coba lagi sebentar.')

function validTestPrice(v) {
  if (v === null) return null
  if (!Number.isInteger(v) || v < TEST_PRICE.min || v > TEST_PRICE.max) throw bad(`Harga paket uji harus bilangan bulat ${TEST_PRICE.min} sampai ${TEST_PRICE.max}, atau kosong`)
  return v
}

// Daftar paket yang dapat dibeli dari pengaturan di DATABASE. Harga kosong atau 0 berarti tidak dijual.
function offersFrom(settings, { testPrice = null, isSuperAdmin = false } = {}) {
  const p = settings.plans
  const list = [
    { plan: 'pro_monthly', label: `${p.pro.name}, 30 hari`, priceIdr: p.pro.priceMonthlyIdr, days: 30 },
    { plan: 'pro_yearly', label: `${p.pro.name}, 365 hari`, priceIdr: p.pro.priceYearlyIdr, days: 365 },
    { plan: 'institutional', label: `${p.institutional.name}, 365 hari`, priceIdr: p.institutional.priceYearlyIdr, days: 365 }
  ]
  if (isSuperAdmin) list.push({ plan: TEST_PLAN, label: 'Paket uji, 1 hari', priceIdr: testPrice, days: 1, test: true })
  return list.filter((o) => Number.isInteger(o.priceIdr) && o.priceIdr > 0)
}

const newOrderId = (now) => `FC-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(10).toString('hex')}`

function publicOrder(p) {
  const open = p.status === 'pending'
  return {
    orderId: p.gatewayOrderId,
    plan: p.plan,
    amount: p.amount,
    status: p.status,
    method: p.paymentMethod || null,
    createdAt: p.createdAt || null,
    expiredAt: p.expiredAt || null,
    paidAt: p.paidAt || null,
    review: p.review || null,
    token: open ? p.gatewayTransactionId || null : null,
    redirectUrl: open ? p.redirectUrl || null : null
  }
}

const close = (Payment, payment, status, reason) =>
  Payment.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status, closedReason: reason }, $unset: { openKey: 1 } })

async function createCheckout({ user, input, offers, Payment, gateway, log, now = () => new Date() }) {
  if (!input || typeof input !== 'object' || Object.keys(input).some((k) => k !== 'plan')) throw bad('Hanya pilihan paket yang diterima. Jumlah dan nomor pesanan ditentukan server.')
  const offer = offers.find((o) => o.plan === input.plan)
  if (!offer) throw bad('Paket tidak valid atau harga belum ditetapkan')
  if (!gateway.configured) throw new AppError('PROVIDER_NOT_CONFIGURED', 'Pembayaran belum dikonfigurasi')

  const at = now()
  const openKey = `${user.id}:${offer.plan}`
  const reuse = (p) => {
    if (!p || !p.gatewayTransactionId) throw busy()
    return { order: publicOrder(p), reused: true }
  }
  const existing = await Payment.findOne({ userId: user.id, openKey })
  if (existing) {
    const expired = existing.expiredAt && existing.expiredAt <= at
    const changed = existing.amount !== offer.priceIdr
    const stuck = !existing.gatewayTransactionId && at - new Date(existing.createdAt) > STUCK_MS
    if (!expired && !changed && !stuck) return reuse(existing)
    // harga berubah: tautan lama dimatikan di Midtrans bila bisa; bila tetap dibayar, webhook memakai jumlah pada catatan lama
    if (changed && !expired) await gateway.expire(existing.gatewayOrderId).catch(() => {})
    await close(Payment, existing, expired ? 'expired' : 'failed', expired ? 'kedaluwarsa' : changed ? 'harga berubah' : 'pembuatan tidak selesai')
  }

  const orderId = newOrderId(at)
  let payment
  try {
    payment = await Payment.create({ userId: user.id, plan: offer.plan, amount: offer.priceIdr, status: 'pending', paymentGateway: 'midtrans', gatewayOrderId: orderId, openKey, createdAt: at, expiredAt: new Date(at.getTime() + EXPIRY_HOURS * 3600 * 1000) })
  } catch (err) {
    if (err && err.code === 11000) return reuse(await Payment.findOne({ userId: user.id, openKey })) // permintaan serentak
    throw err
  }

  let tx
  try {
    tx = await gateway.createTransaction({ orderId, amount: offer.priceIdr, customer: user, expiryHours: EXPIRY_HOURS })
  } catch (err) {
    if (log) log.warn('payment_gateway_failed', { orderId, step: 'create', httpStatus: err.httpStatus || 0 })
    await close(Payment, payment, 'failed', 'gagal dibuat di penyedia pembayaran')
    throw new AppError('PROVIDER_ERROR', 'Layanan pembayaran sedang bermasalah. Coba lagi beberapa saat lagi.')
  }
  await Payment.updateOne({ _id: payment._id }, { $set: { gatewayTransactionId: tx.token, redirectUrl: tx.redirectUrl } })
  return { order: publicOrder(await Payment.findOne({ userId: user.id, gatewayOrderId: orderId })), reused: false }
}

async function ownOrder(Payment, userId, orderId) {
  const p = typeof orderId === 'string' && /^[A-Za-z0-9-]{1,60}$/.test(orderId) ? await Payment.findOne({ userId, gatewayOrderId: orderId }) : null
  if (!p) throw new AppError('NOT_FOUND', 'Data tidak ditemukan') // sama untuk pesanan orang lain
  return p
}

async function cancelCheckout({ userId, orderId, Payment, gateway, log }) {
  const p = await ownOrder(Payment, userId, orderId)
  if (p.status !== 'pending') throw new AppError('CONFLICT', 'Pesanan ini tidak lagi menunggu pembayaran', { details: { code: 'NOT_PENDING' } })
  if (!gateway.configured) throw new AppError('PROVIDER_NOT_CONFIGURED', 'Pembayaran belum dikonfigurasi')
  try {
    const status = await gateway.getStatus(orderId)
    if (status && ['settlement', 'capture'].includes(status.transaction_status)) throw new AppError('CONFLICT', 'Pesanan sudah dibayar. Tunggu konfirmasi, jangan membayar ulang.', { details: { code: 'ALREADY_PAID' } })
    if (status) await gateway.expire(orderId)
  } catch (err) {
    if (err.code !== 'CONFLICT' && log) log.warn('payment_gateway_failed', { orderId, step: 'cancel', httpStatus: err.httpStatus || 0 })
    throw err
  }
  await close(Payment, p, 'expired', 'dibatalkan pengguna')
  return { order: publicOrder(await ownOrder(Payment, userId, orderId)) }
}

module.exports = { PAYMENT_PLANS, TEST_PLAN, TEST_PRICE, EXPIRY_HOURS, validTestPrice, offersFrom, newOrderId, publicOrder, createCheckout, ownOrder, cancelCheckout }
