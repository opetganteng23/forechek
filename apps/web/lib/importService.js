import { dbConnect, ImportSession } from '@publication-prepare/db'
import { AppError, createLogger } from '@publication-prepare/core'
import { importDocx } from '@publication-prepare/importer/src/run'
import { projects } from './projectsService'

// Impor Word dalam mode peninjau: unggah, pratinjau (sesi sementara milik pengguna, 1 jam), konfirmasi, lalu versi baru
// lewat saveVersion (baseRevision, CAS). Berkas asli TIDAK pernah disimpan; hanya teks hasil konversi pada sesi.
export const MAX_DOCX_BYTES = 15 * 1024 * 1024 // D16-05. Selaraskan dengan zipread.maxArchiveBytes, ImportPanel, dan client_max_body_size nginx
export const SESSION_MS = 60 * 60 * 1000
const log = createLogger()
const notFound = () => new AppError('NOT_FOUND', 'Data tidak ditemukan')
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v)

// Nama berkas hanya untuk tampilan dan catatan versi: tanpa komponen path dan karakter kontrol.
export function safeFileName(raw) {
  let s = ''
  try { s = decodeURIComponent(String(raw || '')) } catch { s = '' }
  s = s.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return s.slice(0, 120)
}

async function owned(userId, projectId) {
  const svc = await projects()
  const { project } = await svc.getProject(userId, projectId) // 404 bila bukan milik pengguna
  if (project.status !== 'active') throw new AppError('CONFLICT', 'Paper diarsipkan. Pulihkan sebelum mengimpor naskah.')
  return project
}

const view = (s, project) => ({
  sessionId: String(s._id),
  fileName: s.fileName,
  expiresAt: s.expiresAt,
  summary: s.summary,
  preview: s.markdown.slice(0, 20_000),
  previewTruncated: s.markdown.length > 20_000,
  currentRevision: project.revision,
  currentVersionCount: project.versionCount
})

export async function createPreview(userId, projectId, bytes, fileName, reqLog = log) {
  await dbConnect()
  const project = await owned(userId, projectId)
  if (!fileName) throw new AppError('VALIDATION_ERROR', 'Nama berkas wajib dikirim', { details: { code: 'TYPE_REJECTED' } })
  if (!bytes.length) throw new AppError('VALIDATION_ERROR', 'Berkas kosong', { details: { code: 'EMPTY' } })
  const out = await importDocx(bytes, { filename: fileName }).catch((err) => {
    // nama entri arsip hanya untuk log server (diagnosis penolakan), tidak pernah untuk pengguna
    if (err.logFields) reqLog.warn('docx_import_rejected', { projectId: String(projectId), code: err.details?.code, ...err.logFields })
    throw err
  })
  await ImportSession.deleteMany({ userId, projectId }) // satu pratinjau aktif per paper
  const s = await ImportSession.create({ userId, projectId, fileName, markdown: out.markdown, summary: out.summary, expiresAt: new Date(Date.now() + SESSION_MS) })
  log.info('docx_import_preview', { projectId: String(projectId), bytes: bytes.length, words: out.summary.words })
  return view(s.toObject(), project)
}

const liveFilter = (userId, projectId, sessionId) => ({ _id: sessionId, userId, projectId, expiresAt: { $gt: new Date() } })

export async function getPreview(userId, projectId, sessionId) {
  await dbConnect()
  const project = await owned(userId, projectId)
  if (!isId(sessionId)) throw notFound()
  const s = await ImportSession.findOne(liveFilter(userId, projectId, sessionId)).lean()
  if (!s) throw notFound()
  return view(s, project)
}

export async function cancelPreview(userId, projectId, sessionId) {
  await dbConnect()
  await owned(userId, projectId)
  if (!isId(sessionId)) throw notFound()
  const r = await ImportSession.deleteOne({ _id: sessionId, userId, projectId })
  if (!r.deletedCount) throw notFound()
  return { cancelled: true }
}

export async function confirmImport(userId, projectId, sessionId, baseRevision) {
  await dbConnect()
  await owned(userId, projectId)
  if (!isId(sessionId)) throw notFound()
  // Klaim atomik: dua konfirmasi bersamaan hanya satu yang menang. Bila penyimpanan gagal, sesi dikembalikan (kompensasi).
  const s = await ImportSession.findOneAndDelete(liveFilter(userId, projectId, sessionId)).lean()
  if (!s) throw notFound()
  try {
    const svc = await projects()
    return await svc.saveVersion(userId, projectId, { source: s.markdown, format: 'markdown', origin: 'docx_import', note: `impor Word: ${s.fileName}`.slice(0, 200), baseRevision })
  } catch (err) {
    await ImportSession.create(s).catch(() => {})
    throw err
  }
}
