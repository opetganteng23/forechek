import { withApi, readJson, created } from '../../../../../../lib/api'
import { targetService } from '../../../../../../lib/targetService'

export const dynamic = 'force-dynamic'

// Teks pedoman ditempel pengguna (tidak ada pengambilan lewat URL).
export const POST = withApi(
  async ({ request, session, params }) => {
    const body = await readJson(request, 400_000)
    return created({ source: await (await targetService()).addGuideline(session.user.id, params.id, { text: body.text, name: body.name }) })
  },
  { rateLimit: { name: 'target-source', windowMs: 10 * 60_000, max: 20 } }
)
