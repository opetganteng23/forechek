import { withApi, readJson } from '../../../../../lib/api'
import { getProgress, updateProgress } from '../../../../../lib/progressService'

export const dynamic = 'force-dynamic'

export const GET = withApi(
  async ({ session, params }) => getProgress(session.user.id, params.id),
  { rateLimit: { name: 'progress-read', windowMs: 60_000, max: 120 } }
)

export const PATCH = withApi(
  async ({ request, session, params }) => updateProgress(session.user.id, params.id, await readJson(request, 5_000)),
  { rateLimit: { name: 'progress-write', windowMs: 60_000, max: 60 } }
)
