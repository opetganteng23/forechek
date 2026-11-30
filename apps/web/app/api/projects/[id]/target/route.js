import { withApi } from '../../../../../lib/api'
import { targetService } from '../../../../../lib/targetService'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session, params }) => (await targetService()).overview(session.user.id, params.id))
