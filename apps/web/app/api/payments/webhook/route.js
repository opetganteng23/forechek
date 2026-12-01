import { NextResponse } from 'next/server'
import { dbConnect, Payment, User } from '@publication-prepare/db'
import { AppError, midtransConfig, verifyMidtransSignature, processMidtransNotification } from '@publication-prepare/core'
import { sendPaymentConfirmationEmail } from '@publication-prepare/mailer'
import { withApi, readJson } from '../../../../lib/api'
import { gateway } from '../../../../lib/paymentService'

export const dynamic = 'force-dynamic'

// Satu-satunya jalan paket diaktifkan. Tanpa sesi (dipanggil server Midtrans): keaslian dari tanda tangan, lalu status
// dicek ulang ke API Midtrans. Badan notifikasi tidak pernah dicatat.
export const POST = withApi(
  async ({ request, log }) => {
    // Tanpa kunci server, signature tidak dapat diverifikasi: tolak (jangan pernah menerima payload tanpa verifikasi).
    const { serverKey } = midtransConfig(process.env)
    if (!serverKey) throw new AppError('PROVIDER_NOT_CONFIGURED', 'Pembayaran belum dikonfigurasi')
    const body = await readJson(request, 20_000)
    if (!verifyMidtransSignature(body, serverKey)) throw new AppError('UNAUTHENTICATED', 'Signature tidak valid')

    await dbConnect()
    const r = await processMidtransNotification({ body, Payment: leanPayment, User, fetchStatus: (orderId) => gateway().getStatus(orderId), log })
    if (r.activated && r.activated.user) {
      const label = r.activated.plan === 'institutional' ? 'Institusi' : r.activated.plan === 'uji' ? 'Uji' : 'Pro'
      sendPaymentConfirmationEmail(r.activated.user.email, r.activated.user.name, label, r.activated.endDate).catch((err) => log.warn('payment_email_failed', { err }))
    }
    return NextResponse.json(r.body, { status: r.status })
  },
  { auth: false }
)

const leanPayment = {
  findOne: (q) => Payment.findOne(q).lean(),
  findOneAndUpdate: (f, u, o) => Payment.findOneAndUpdate(f, u, o).lean()
}
