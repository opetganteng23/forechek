import { withApi } from '../../../../../../lib/api'
import { cancelOrder } from '../../../../../../lib/paymentService'

export const dynamic = 'force-dynamic'

export const POST = withApi(
  async ({ session, params }) => cancelOrder(session.user.id, params.orderId),
  { rateLimit: { name: 'payment-cancel', windowMs: 10 * 60_000, max: 10 } }
)
