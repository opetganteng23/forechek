import { withApi } from '../../../../../../lib/api'
import { getPreview, cancelPreview } from '../../../../../../lib/importService'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session, params }) => ({ preview: await getPreview(session.user.id, params.id, params.sessionId) }))

export const DELETE = withApi(async ({ session, params }) => cancelPreview(session.user.id, params.id, params.sessionId))
