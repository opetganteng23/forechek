import { withApi } from '../../../../../lib/api'
import { getOrder } from '../../../../../lib/paymentService'

export const dynamic = 'force-dynamic'

// Membaca status pesanan milik sendiri. Tidak mengaktifkan apa pun.
export const GET = withApi(
  async ({ session, params }) => getOrder(session.user.id, params.orderId),
  { rateLimit: { name: 'payment-order', windowMs: 60_000, max: 60 } }
)
