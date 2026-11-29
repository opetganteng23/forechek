import { withApi, readJson, created } from '../../../../../../../lib/api'
import { confirmImport } from '../../../../../../../lib/importService'

export const dynamic = 'force-dynamic'

export const POST = withApi(
  async ({ request, session, params }) => {
    const body = await readJson(request, 1_000)
    const result = await confirmImport(session.user.id, params.id, params.sessionId, body.baseRevision)
    return result.unchanged ? result : created(result)
  },
  { rateLimit: { name: 'docx-confirm', windowMs: 60_000, max: 30 } }
)
