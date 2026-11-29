import { AppError } from '@publication-prepare/core'
import { withApi, readBytes, created } from '../../../../../lib/api'
import { createPreview, safeFileName, MAX_DOCX_BYTES } from '../../../../../lib/importService'

export const dynamic = 'force-dynamic'

// Unggah .docx (badan biner, nama di header x-file-name). Hanya membuat PRATINJAU; naskah tidak berubah sampai dikonfirmasi.
export const POST = withApi(
  async ({ request, session, params, log }) => {
    const bytes = await readBytes(request, MAX_DOCX_BYTES).catch((err) => {
      if (err && err.code === 'PAYLOAD_TOO_LARGE') throw new AppError('PAYLOAD_TOO_LARGE', `Berkas maksimal ${MAX_DOCX_BYTES / 1024 / 1024} MB. Perkecil gambar di dokumen lalu coba lagi.`)
      throw err
    })
    return created({ preview: await createPreview(session.user.id, params.id, bytes, safeFileName(request.headers.get('x-file-name')), log) })
  },
  { rateLimit: { name: 'docx-import', windowMs: 10 * 60_000, max: 10 } }
)
