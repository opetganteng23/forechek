import { withApi, readBytes, created } from '../../../../../../lib/api'
import { targetService } from '../../../../../../lib/targetService'

export const dynamic = 'force-dynamic'

// Unggah template LaTeX (.tex atau .zip, badan biner, nama di header x-file-name). Hanya dibaca, tidak pernah dijalankan.
export const POST = withApi(
  async ({ request, session, params }) => {
    const bytes = await readBytes(request, 1024 * 1024)
    let name = ''
    try { name = decodeURIComponent(request.headers.get('x-file-name') || '') } catch { name = '' }
    return created({ source: await (await targetService()).addTemplate(session.user.id, params.id, bytes, name) })
  },
  { rateLimit: { name: 'target-template', windowMs: 10 * 60_000, max: 10 } }
)
