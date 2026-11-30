import { dbConnect, TargetSource } from '@publication-prepare/db'
import { AppError } from '@publication-prepare/core'
import { buildExportPackage, buildDocx, getOverleafProvider } from '@publication-prepare/export'
import { evaluateFreshness } from '@publication-prepare/venues'
import { projects } from './projectsService'
import { literature } from './literatureService'
import { getVenue } from './venueService'
import { figuresForExport } from './figureService'
import { fileName, snippet } from '@publication-prepare/figures/src/checks'

// Ekspor paket (MTS 41.2 D). Kepemilikan diperiksa lewat getProject (filter userId). Hanya referensi terverifikasi yang diekspor.
export async function exportsService() {
  await dbConnect()
  return {
    // Dokumen Word dari versi tersimpan; kepemilikan diperiksa getProject, hanya referensi terverifikasi.
    async word({ userId, projectId }) {
      const svc = await projects()
      const ctx = await svc.getProject(userId, projectId)
      const v = ctx.currentVersion
      if (!v) throw new AppError('CONFLICT', 'Proyek belum memiliki naskah tersimpan', { details: { code: 'NO_MANUSCRIPT' } })
      const out = buildDocx({
        project: { title: ctx.project.title },
        version: { number: v.number, format: v.format, source: v.source },
        references: await (await literature()).listForExport(userId, projectId),
        figures: (await figuresForExport(userId, projectId)).map((f) => ({ ...f, fileName: fileName(f) }))
      })
      return { ...out, versionNumber: v.number }
    },
    async build({ userId, projectId, templateId = null }) {
      const svc = await projects()
      const ctx = await svc.getProject(userId, projectId)
      const v = ctx.currentVersion
      if (!v) throw new AppError('CONFLICT', 'Proyek belum memiliki naskah tersimpan', { details: { code: 'NO_MANUSCRIPT' } })
      const refs = await (await literature()).listForExport(userId, projectId)
      const slug = ctx.project.venueSlug || null
      const venue = slug ? await getVenue(slug) : null
      // template LaTeX milik pengguna pada paper ini (tab Target)
      let template = null
      if (templateId) {
        const t = /^[0-9a-f]{24}$/i.test(templateId) ? await TargetSource.findOne({ _id: templateId, userId, projectId, kind: 'latex' }).lean() : null
        if (!t) throw new AppError('NOT_FOUND', 'Data tidak ditemukan')
        template = { name: t.name, files: t.files }
      }
      const figures = (await figuresForExport(userId, projectId)).map((f) => ({ ...f, fileName: fileName(f), snippet: snippet(f, 'latex') }))
      let pkg
      try {
        pkg = buildExportPackage({
        figures,
        template,
        project: { title: ctx.project.title },
        version: { number: v.number, format: v.format, source: v.source, checksum: v.checksum },
        references: refs,
        venue: venue ? venue.profile : null,
        freshness: venue ? venue.freshness || evaluateFreshness(venue.profile) : null
      })
      } catch (err) {
        if (err.code === 'TEMPLATE_NO_DOCUMENT') throw new AppError('VALIDATION_ERROR', 'Template itu tidak memuat dokumen utama (documentclass dan begin document).', { details: { code: err.code } })
        throw err
      }
      return { ...pkg, overleaf: getOverleafProvider().describe() }
    }
  }
}
