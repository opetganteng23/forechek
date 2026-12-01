'use strict'

// Pemrosesan notifikasi Midtrans yang idempoten dan tahan balapan (audit C). Model (Payment, User) dan fetchStatus DIINJEKSI
// sehingga logika dapat diuji tanpa database. Aturan:
//  - signature diverifikasi oleh pemanggil SEBELUM fungsi ini dipanggil;
//  - pesanan dicari dari order_id di catatan server; pemilik paket SELALU userId pada catatan, bukan isi notifikasi;
//  - gross_amount harus cocok dengan Payment.amount untuk status apa pun; bila tidak, ditolak tanpa mengubah apa pun;
//  - sebelum mengaktifkan, status dicek ulang ke API Midtrans (fetchStatus); bila tidak terkonfirmasi: 503 agar dikirim ulang;
//  - "paid" diklaim secara ATOMIK; pembaruan langganan idempoten per order (appliedOrders), dan notifikasi ulang menuntaskan
//    aktivasi yang terputus;
//  - expire/deny/cancel hanya mengubah pembayaran yang MASIH pending (tidak pernah menurunkan "paid"); pembatalan atau
//    pengembalian dana sesudah lunas ditandai untuk ditindaklanjuti superadmin.
const PLAN_DURATIONS_DAYS = { pro_monthly: 30, pro_yearly: 365, institutional: 365, uji: 1 }
const DAY_MS = 24 * 60 * 60 * 1000

const sameAmount = (given, amount) => {
  const n = Number(given)
  return Number.isFinite(n) && Math.abs(n - amount) <= 0.5
}

// 'paid' | 'review' | 'pending' | 'failed' | 'expired' | 'refunded' | 'partial_refund' | 'ignore'
function outcomeOf(n) {
  const ts = n.transaction_status
  const fraud = n.fraud_status
  if (fraud === 'deny' && (ts === 'capture' || ts === 'settlement')) return 'failed'
  // capture (kartu) hanya sah bila fraud_status accept; settlement tidak boleh membawa fraud_status selain accept
  if (ts === 'capture') return fraud === 'accept' ? 'paid' : 'review'
  if (ts === 'settlement') return !fraud || fraud === 'accept' ? 'paid' : 'review'
  if (ts === 'pending' || ts === 'authorize') return 'pending'
  if (ts === 'deny' || ts === 'cancel' || ts === 'failure') return 'failed'
  if (ts === 'expire') return 'expired'
  if (ts === 'refund' || ts === 'chargeback') return 'refunded'
  if (ts === 'partial_refund' || ts === 'partial_chargeback') return 'partial_refund'
  return 'ignore'
}

const received = (extra = {}) => ({ status: 200, body: { received: true }, ...extra })

async function activate({ payment, Payment, User, paidAt }) {
  const days = PLAN_DURATIONS_DAYS[payment.plan] || 30
  const orderId = payment.gatewayOrderId
  const plan = payment.plan === 'institutional'
    ? 'institutional'
    : payment.plan === 'uji'
      ? { $cond: [{ $and: [{ $eq: ['$subscription.plan', 'institutional'] }, { $gt: ['$subscription.endDate', paidAt] }] }, 'institutional', 'pro'] } // paket uji tidak menurunkan paket
      : 'pro'
  await User.updateOne({ _id: payment.userId, 'subscription.appliedOrders': { $ne: orderId } }, [
    {
      $set: {
        'subscription.endDate': {
          $dateAdd: {
            startDate: { $cond: [{ $gt: [{ $ifNull: ['$subscription.endDate', paidAt] }, paidAt] }, '$subscription.endDate', paidAt] },
            unit: 'day',
            amount: days
          }
        },
        'subscription.startDate': { $ifNull: ['$subscription.startDate', paidAt] },
        'subscription.plan': plan,
        'subscription.isActive': true,
        'subscription.appliedOrders': { $concatArrays: [{ $ifNull: ['$subscription.appliedOrders', []] }, [orderId]] }
      }
    }
  ])
  await Payment.findOneAndUpdate({ _id: payment._id }, { $set: { needsActivation: false } })
  return User.findById(payment.userId)
}

async function processMidtransNotification({ body, Payment, User, fetchStatus, now = () => new Date(), log }) {
  if (typeof fetchStatus !== 'function') throw new Error('fetchStatus wajib') // gagal-tertutup: tanpa cek ulang tidak ada aktivasi
  const payment = await Payment.findOne({ gatewayOrderId: String(body.order_id) })
  if (!payment) return { status: 404, body: { error: 'Transaksi tidak ditemukan' } }
  if (!sameAmount(body.gross_amount, payment.amount) || (body.currency && body.currency !== 'IDR')) {
    return { status: 409, body: { error: 'Jumlah pembayaran tidak cocok' }, amountMismatch: true }
  }

  const outcome = outcomeOf(body)
  const note = (event) => { if (log) log.warn(event, { orderId: payment.gatewayOrderId, transactionStatus: String(body.transaction_status).slice(0, 40) }) }
  // hasil cek ulang ke Midtrans untuk pesanan yang sama dan jumlah yang sama; null bila tidak dapat dipastikan
  const confirmed = async () => {
    let s
    try { s = await fetchStatus(payment.gatewayOrderId) } catch { return null }
    return s && s.order_id === payment.gatewayOrderId && sameAmount(s.gross_amount, payment.amount) ? outcomeOf(s) : null
  }

  if (outcome === 'paid') {
    if (payment.status === 'refunded') return received({ ignored: true })
    if (payment.status === 'paid' && !payment.needsActivation) return received({ duplicate: true })
    if ((await confirmed()) !== 'paid') {
      note('payment_unconfirmed')
      return { status: 503, body: { error: 'Status pembayaran belum dapat dikonfirmasi' }, unconfirmed: true }
    }
    const paidAt = now()
    const claimed = await Payment.findOneAndUpdate(
      { _id: payment._id, status: { $ne: 'paid' }, revokedAt: null },
      { $set: { status: 'paid', paidAt, paymentMethod: body.payment_type, needsActivation: true }, $unset: { openKey: 1 } },
      { new: true }
    )
    if (!claimed) {
      // sudah diproses; bila aktivasi sebelumnya terputus sesudah klaim, tuntaskan (aman diulang)
      if (payment.status === 'paid' && payment.needsActivation) await activate({ payment, Payment, User, paidAt: payment.paidAt || paidAt })
      return received({ duplicate: true })
    }
    const user = await activate({ payment: { ...payment, paidAt }, Payment, User, paidAt })
    return received({ activated: { user, plan: payment.plan, endDate: user && user.subscription && user.subscription.endDate } })
  }

  if (outcome === 'failed' || outcome === 'expired') {
    const changed = await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: { status: outcome }, $unset: { openKey: 1 } })
    if (!changed && payment.status === 'paid' && body.transaction_status === 'cancel') {
      await Payment.findOneAndUpdate({ _id: payment._id }, { $set: { review: 'dibatalkan sesudah lunas' } })
      note('payment_needs_review')
    }
    return received()
  }
  if (outcome === 'refunded' || outcome === 'partial_refund') {
    if ((await confirmed()) !== outcome) return { status: 503, body: { error: 'Status pembayaran belum dapat dikonfirmasi' }, unconfirmed: true }
    const set = outcome === 'refunded'
      ? { status: 'refunded', revokedAt: now(), review: 'dana dikembalikan, periksa paket pengguna' }
      : { review: 'dana dikembalikan sebagian' }
    await Payment.findOneAndUpdate({ _id: payment._id }, { $set: set, $unset: { openKey: 1 } })
    note('payment_needs_review')
    return received()
  }
  if (outcome === 'review') {
    await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: { review: 'menunggu pemeriksaan penipuan' } })
    return received()
  }
  if (outcome === 'pending') await Payment.findOneAndUpdate({ _id: payment._id, status: 'pending' }, { $set: { paymentMethod: body.payment_type } })
  return received()
}

module.exports = { processMidtransNotification, outcomeOf, PLAN_DURATIONS_DAYS, DAY_MS }
