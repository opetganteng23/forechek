import { registrationMode } from '@publication-prepare/core'
import { withApi, readJson, created } from '../../../../lib/api'
import { requireAdmin } from '../../../../lib/adminService'
import { createInvites, listInvites } from '../../../../lib/inviteService'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session }) => {
  await requireAdmin(session)
  return { mode: registrationMode(process.env), invites: await listInvites() }
})

// Kode asli hanya ada di respons ini.
export const POST = withApi(
  async ({ request, session }) => {
    const admin = await requireAdmin(session)
    return created(await createInvites(admin.id, await readJson(request, 2_000)))
  },
  { rateLimit: { name: 'admin-invites', windowMs: 60_000, max: 20 } }
)
