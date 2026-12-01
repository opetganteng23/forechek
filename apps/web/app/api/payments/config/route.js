import { withApi } from '../../../../lib/api'
import { billingOverview } from '../../../../lib/paymentService'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session }) => billingOverview(session.user.id))
