import { AppError } from '@publication-prepare/core'
import { withApi, readBytes, created } from '../../../../../lib/api'
import { figureService } from '../../../../../lib/figureService'
import { requireVerifiedEmail } from '../../../../../lib/verified'

export const dynamic = 'force-dynamic'

export const GET = withApi(async ({ session, params }) => (await figureService()).list(session.user.id, params.id))

// Unggah satu gambar PNG atau JPEG (badan biner, nama di header x-file-name).
export const POST = withApi(
  async ({ request, session, params }) => {
    await requireVerifiedEmail(session.user.id)
    const bytes = await readBytes(request, 5 * 1024 * 1024).catch((err) => {
      if (err && err.code === 'PAYLOAD_TOO_LARGE') throw new AppError('PAYLOAD_TOO_LARGE', 'Gambar maksimal 5 MB')
      throw err
    })
    let name = ''
    try { name = decodeURIComponent(request.headers.get('x-file-name') || '') } catch { name = '' }
    return created({ figure: await (await figureService()).add(session.user.id, params.id, bytes, name) })
  },
  { rateLimit: { name: 'figure-upload', windowMs: 10 * 60_000, max: 40 } } // di atas batas 30 gambar agar pesan batas jumlah yang muncul lebih dulu
)
