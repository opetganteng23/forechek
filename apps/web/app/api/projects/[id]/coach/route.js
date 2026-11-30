import { withApi } from '../../../../../lib/api'
import { coachService } from '../../../../../lib/coachService'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session, params }) => (await coachService()).overview(session.user.id, params.id))
