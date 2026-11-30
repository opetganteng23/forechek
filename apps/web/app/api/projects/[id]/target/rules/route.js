import { withApi, readJson } from '../../../../../../lib/api'
import { targetService } from '../../../../../../lib/targetService'

export const dynamic = 'force-dynamic'

// Konfirmasi, ubah, atau hapus satu aturan; version dari klien wajib (compare-and-swap).
export const PATCH = withApi(
  async ({ request, session, params }) => {
    const { version, ruleId, action, value } = await readJson(request, 8000)
    return (await targetService()).changeRule(session.user.id, params.id, { version, ruleId, action, value })
  },
  { rateLimit: { name: 'target-rules', windowMs: 60_000, max: 120 } }
)
