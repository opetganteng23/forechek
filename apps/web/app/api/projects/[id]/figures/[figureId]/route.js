import { withApi, readJson } from '../../../../../../lib/api'
import { figureService } from '../../../../../../lib/figureService'

export const dynamic = 'force-dynamic'

export const PATCH = withApi(
  async ({ request, session, params }) => {
    const { label, caption, altText } = await readJson(request, 8000)
    return (await figureService()).update(session.user.id, params.id, params.figureId, { label, caption, altText })
  },
  { rateLimit: { name: 'figure-update', windowMs: 60_000, max: 60 } }
)

export const DELETE = withApi(async ({ session, params }) => (await figureService()).remove(session.user.id, params.id, params.figureId))
