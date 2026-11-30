import { withApi } from '../../../../../../../lib/api'
import { targetService } from '../../../../../../../lib/targetService'

export const dynamic = 'force-dynamic'

export const DELETE = withApi(async ({ session, params }) => (await targetService()).removeSource(session.user.id, params.id, params.sourceId))
