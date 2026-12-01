import { withApi, readJson, created } from '../../../../lib/api'
import { requireVerifiedEmail } from '../../../../lib/verified'
import { startCheckout } from '../../../../lib/paymentService'

export const dynamic = 'force-dynamic'

// Membuat (atau mengembalikan) pesanan tertunda. Badan hanya {plan}; jumlah dan order_id ditentukan server.
export const POST = withApi(
  async ({ request, session }) => {
    await requireVerifiedEmail(session.user.id)
    const out = await startCheckout(session.user.id, await readJson(request, 1_000))
    return out.reused ? out : created(out)
  },
  { rateLimit: { name: 'payment-create', windowMs: 10 * 60_000, max: 10 } }
)
