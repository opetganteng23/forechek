import { withApi, readJson } from '../../../../../../../lib/api'
import { coachService } from '../../../../../../../lib/coachService'

export const dynamic = 'force-dynamic'

// Persetujuan penulis: usulan edit untuk bagian yang sudah ada, atau versi baru untuk bagian yang belum ada.
export const POST = withApi(
  async ({ request, session, params }) => {
    const { text, mode, baseRevision, reviewed } = await readJson(request, 60_000)
    return (await coachService()).apply(session.user.id, params.id, params.section, { text, mode, baseRevision, reviewed })
  },
  { rateLimit: { name: 'coach-apply', windowMs: 60_000, max: 20 } }
)
