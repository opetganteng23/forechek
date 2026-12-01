import { withApi, created } from '../../../../../../../../lib/api'
import { targetService } from '../../../../../../../../lib/targetService'
import { requireVerifiedEmail } from '../../../../../../../../lib/verified'

export const dynamic = 'force-dynamic'

// Ekstraksi aturan dengan AI atas permintaan; memakai kuota yang sama dengan Chat.
export const POST = withApi(
  async ({ session, params }) => {
    await requireVerifiedEmail(session.user.id)
    return created(await (await targetService()).extract(session.user.id, params.id, params.sourceId))
  },
  { rateLimit: { name: 'target-extract', windowMs: 10 * 60_000, max: 5 } }
)
