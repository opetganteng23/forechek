import { withApi, enforceLimit } from '../../../../../lib/api'
import { exportsService } from '../../../../../lib/exportService'

export const dynamic = 'force-dynamic'

// ?format=json -> pratinjau (peringatan, manifest, panduan Overleaf) tanpa berkas. Tanpa parameter -> unduh ZIP privat.
// Paket dibangun saat diminta dan tidak disimpan di server; akses hanya untuk pemilik proyek (sesi).
// Batas laju terpisah: pratinjau tidak menghabiskan kuota unduhan.
export const GET = withApi(async ({ request, session, params }) => {
  const query = new URL(request.url).searchParams
  const preview = query.get('format') === 'json'
  await enforceLimit(preview ? { name: 'export-preview', key: session.user.id, windowMs: 60_000, max: 30 } : { name: 'export', key: session.user.id, windowMs: 60_000, max: 10 })
  const svc = await exportsService()
  if (query.get('type') === 'docx') {
    const word = await svc.word({ userId: session.user.id, projectId: params.id })
    if (preview) return { warnings: word.warnings, references: word.references, versionNumber: word.versionNumber }
    return new Response(word.docx, {
      status: 200,
      headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'content-disposition': `attachment; filename="naskah-v${word.versionNumber}.docx"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
    })
  }
  const pkg = await svc.build({ userId: session.user.id, projectId: params.id, templateId: query.get('template') })
  if (preview) return { manifest: pkg.manifest, warnings: pkg.warnings, overleaf: pkg.overleaf }
  const name = `naskah-v${pkg.manifest.manuscriptVersion.number}.zip`
  return new Response(pkg.zip, {
    status: 200,
    headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
  })
})
