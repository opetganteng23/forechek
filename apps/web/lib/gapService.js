import { dbConnect, GapReport } from '@publication-prepare/db'
import { AppError } from '@publication-prepare/core'
import { analyzeGaps } from '@publication-prepare/checks'
import { projects } from './projectsService'
import { rulesForProject } from './targetRules'

const KEEP = 10

export async function computeGap(userId, project, version) {
  const rules = await rulesForProject(project, userId)
  const result = analyzeGaps({ source: version.source, parse: version.parse, rules: rules.profile })
  if (rules.profile && rules.profile.custom) result.confirmedRules = rules.profile.confirmedRules
  return { result, rulesKey: rules.key }
}

const view = (r, currentVersionId) => ({ id: String(r._id), versionNumber: r.versionNumber, rulesKey: r.rulesKey, createdAt: r.createdAt, stale: Boolean(currentVersionId) && String(r.versionId) !== String(currentVersionId), result: r.result })

export async function latestGap(userId, projectId) {
  await dbConnect()
  const svc = await projects()
  const { currentVersion } = await svc.getProject(userId, projectId)
  const r = await GapReport.findOne({ userId, projectId }).sort({ createdAt: -1 }).lean()
  return { report: r ? view(r, currentVersion && currentVersion._id) : null }
}

export async function runGap(userId, projectId) {
  await dbConnect()
  const svc = await projects()
  const { project, currentVersion } = await svc.getProject(userId, projectId)
  if (!currentVersion) throw new AppError('CONFLICT', 'Paper belum memiliki naskah tersimpan', { details: { code: 'NO_MANUSCRIPT' } })
  const { result, rulesKey } = await computeGap(userId, project, currentVersion)
  const doc = await GapReport.create({ userId, projectId, versionId: currentVersion._id, versionNumber: currentVersion.number, rulesKey, result })
  const old = await GapReport.find({ userId, projectId }).sort({ createdAt: -1 }).skip(KEEP).select('_id').lean()
  if (old.length) await GapReport.deleteMany({ _id: { $in: old.map((x) => x._id) } })
  return { report: view(doc.toObject(), currentVersion._id) }
}
