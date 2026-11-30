import { withApi } from '../../../../../../../lib/api'
import { figureService } from '../../../../../../../lib/figureService'

export const dynamic = 'force-dynamic'

// Isi gambar hanya untuk pemilik. CSP sandbox dan nosniff: berkas tidak pernah diperlakukan sebagai halaman.
export const GET = withApi(async ({ session, params }) => {
  const f = await (await figureService()).file(session.user.id, params.id, params.figureId)
  return new Response(f.data, {
    status: 200,
    headers: { 'content-type': f.mime, 'content-disposition': `inline; filename="${f.fileName}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" }
  })
})
