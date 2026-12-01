import { withApi } from '../../../../lib/api'
import { listOrders } from '../../../../lib/paymentService'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session }) => ({ orders: await listOrders(session.user.id) }))
