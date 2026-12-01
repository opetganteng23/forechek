import { withApi } from '../../../../../lib/api'
import { requireAdmin } from '../../../../../lib/adminService'
import { revokeInvite } from '../../../../../lib/inviteService'

export const dynamic = 'force-dynamic'

export const DELETE = withApi(
  async ({ session, params }) => {
    const admin = await requireAdmin(session)
    return revokeInvite(admin.id, params.id)
  },
  { rateLimit: { name: 'admin-invites-delete', windowMs: 60_000, max: 60 } }
)
