import { dbConnect, Project, ReadinessReport } from '@publication-prepare/db'
import { AppError } from '@publication-prepare/core'
import { CHECKLIST, CHECKLIST_IDS, BOARD_STATUSES, BOARD_KEY_RE, buildBoard, computeNextStep } from '@publication-prepare/manuscript'
import { projects } from './projectsService'
import { literature } from './literatureService'
import { computeGap } from './gapService'
import { hasTarget, customTarget } from './targetRules'

const MAX_BOARD_KEYS = 60
// Id butir memuat titik ("section.methodology"); titik tidak boleh menjadi nama bidang MongoDB.
const enc = (k) => k.replace(/\./g, '~')
const dec = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k.replace(/~/g, '.'), v]))

export async function getProgress(userId, projectId) {
  await dbConnect()
  const svc = await projects()
  const { project, currentVersion } = await svc.getProject(userId, projectId)
  let board = []
  let bibliographyCount = 0
  let reportCurrent = false
  let refs = []
  if (currentVersion) {
    const { result } = await computeGap(userId, project, currentVersion)
    board = buildBoard(result, dec(project.sectionBoard))
    bibliographyCount = result.bibliography.length
    refs = await (await literature()).listForContext(userId, projectId)
    reportCurrent = Boolean(await ReadinessReport.exists({ userId, projectId, versionId: currentVersion._id, status: 'completed' }))
  }
  const checklist = project.submitChecklist || {}
  const references = { total: refs.length, verified: refs.filter((r) => r.verificationStatus === 'verified').length }
  const target = await hasTarget(project, userId)
  const nextStep = computeNextStep({ hasManuscript: Boolean(currentVersion), hasTarget: target, board, references, bibliographyCount, reportCurrent, checklist })
  const custom = await customTarget(project, userId)
  const targetRules = custom ? custom.profile.confirmedRules : []
  return { nextStep, board, references, targetRules, checklist: CHECKLIST.map((c) => ({ ...c, done: Boolean(checklist[c.id]) })) }
}

// Perubahan hanya pada kunci yang dikenal; penulisan per kunci sehingga dua perubahan tidak saling menimpa.
export async function updateProgress(userId, projectId, patch) {
  await dbConnect()
  const svc = await projects()
  const { project } = await svc.getProject(userId, projectId)
  if (project.status !== 'active') throw new AppError('CONFLICT', 'Paper diarsipkan')
  const set = {}
  const unset = {}
  const bad = () => new AppError('VALIDATION_ERROR', 'Perubahan tidak valid')
  if (patch.checklist !== undefined) {
    if (!patch.checklist || typeof patch.checklist !== 'object' || Array.isArray(patch.checklist)) throw bad()
    for (const [k, v] of Object.entries(patch.checklist)) {
      if (!CHECKLIST_IDS.includes(k) || typeof v !== 'boolean') throw bad()
      set[`submitChecklist.${k}`] = v
    }
  }
  if (patch.board !== undefined) {
    if (!patch.board || typeof patch.board !== 'object' || Array.isArray(patch.board) || Object.keys(patch.board).length > 20) throw bad()
    for (const [k, v] of Object.entries(patch.board)) {
      if (!BOARD_KEY_RE.test(k) || k.includes('~') || (v !== null && !BOARD_STATUSES.includes(v))) throw bad()
      const field = `sectionBoard.${enc(k)}`
      if (v === null) unset[field] = ''
      else set[field] = v
    }
    if (Object.keys(project.sectionBoard || {}).length + Object.keys(patch.board).length > MAX_BOARD_KEYS) throw bad()
  }
  if (!Object.keys(set).length && !Object.keys(unset).length) throw bad()
  await Project.updateOne({ _id: projectId, userId, status: 'active' }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) })
  return getProgress(userId, projectId)
}
