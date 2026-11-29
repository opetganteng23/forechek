import { withApi, created } from '../../../../../lib/api'
import { latestGap, runGap } from '../../../../../lib/gapService'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session, params }) => latestGap(session.user.id, params.id))

export const POST = withApi(
  async ({ session, params }) => created(await runGap(session.user.id, params.id)),
  { rateLimit: { name: 'gap-run', windowMs: 60_000, max: 20 } }
)
