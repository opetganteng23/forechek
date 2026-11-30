import { withApi } from '../../../../../../../lib/api'
import { figureService } from '../../../../../../../lib/figureService'

export const dynamic = 'force-dynamic'

export const GET = withApi(
  async ({ session, params }) => {
    const out = await (await figureService()).drawio(session.user.id, params.id, params.figureId)
    return new Response(out.xml, {
      status: 200,
      headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${out.fileName}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'x-skipped-lines': String(out.skipped) }
    })
  },
  { rateLimit: { name: 'drawio-export', windowMs: 60_000, max: 30 } }
)
