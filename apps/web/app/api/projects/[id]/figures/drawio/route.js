import { AppError } from '@publication-prepare/core'
import { withApi, readBytes } from '../../../../../../lib/api'
import { figureService } from '../../../../../../lib/figureService'

export const dynamic = 'force-dynamic'

// Impor draw.io (XML tak tepercaya): mengembalikan sumber diagram untuk ditinjau, tidak menyimpan apa pun.
export const POST = withApi(
  async ({ request, session, params }) => {
    const bytes = await readBytes(request, 1024 * 1024).catch((err) => {
      if (err && err.code === 'PAYLOAD_TOO_LARGE') throw new AppError('PAYLOAD_TOO_LARGE', 'Berkas draw.io maksimal 1 MB')
      throw err
    })
    return (await figureService()).importDrawio(session.user.id, params.id, bytes)
  },
  { rateLimit: { name: 'drawio-import', windowMs: 10 * 60_000, max: 20 } }
)
