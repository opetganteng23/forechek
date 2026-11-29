import { withApi, readBytes, created } from '../../../../../lib/api'
import { createPreview, safeFileName, MAX_DOCX_BYTES } from '../../../../../lib/importService'

export const dynamic = 'force-dynamic'

// Unggah .docx (badan biner, nama di header x-file-name). Hanya membuat PRATINJAU; naskah tidak berubah sampai dikonfirmasi.
export const POST = withApi(
  async ({ request, session, params }) => {
    const bytes = await readBytes(request, MAX_DOCX_BYTES)
    return created({ preview: await createPreview(session.user.id, params.id, bytes, safeFileName(request.headers.get('x-file-name'))) })
  },
  { rateLimit: { name: 'docx-import', windowMs: 10 * 60_000, max: 10 } }
)
