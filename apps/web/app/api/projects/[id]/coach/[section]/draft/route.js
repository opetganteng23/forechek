import { withApi, created } from '../../../../../../../lib/api'
import { coachService } from '../../../../../../../lib/coachService'
import { requireVerifiedEmail } from '../../../../../../../lib/verified'

export const dynamic = 'force-dynamic'

// Draf dari jawaban penulis; memakai kuota yang sama dengan Chat. Naskah tidak berubah.
export const POST = withApi(
  async ({ session, params }) => {
    await requireVerifiedEmail(session.user.id)
    return created(await (await coachService()).makeDraft(session.user.id, params.id, params.section))
  },
  { rateLimit: { name: 'coach-draft', windowMs: 10 * 60_000, max: 10 } }
)
