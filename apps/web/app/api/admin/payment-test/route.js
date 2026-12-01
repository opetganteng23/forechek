import { withApi, readJson } from '../../../../lib/api'
import { requireSuperAdmin } from '../../../../lib/adminService'
import { saveTestPrice } from '../../../../lib/paymentService'

export const dynamic = 'force-dynamic'

// Harga paket uji (hanya superadmin yang melihat dan membelinya).
export const PUT = withApi(
  async ({ request, session }) => {
    const admin = await requireSuperAdmin(session)
    return saveTestPrice(admin.id, await readJson(request, 1_000))
  },
  { rateLimit: { name: 'admin-payment-test', windowMs: 60_000, max: 30 } }
)
