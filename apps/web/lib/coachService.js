import { dbConnect, CoachDraft, newObjectId } from '@publication-prepare/db'
import { createCoachService } from '@publication-prepare/coach'
import { projects } from './projectsService'
import { literature } from './literatureService'
import { editsService } from './editService'
import { assistant, quotaBilling } from './assistantAi'

// Penyimpanan Mongoose untuk pemandu penulisan. Semua kueri difilter userId + projectId (kepemilikan).
const drafts = {
  list: (userId, projectId) => CoachDraft.find({ userId, projectId }).lean(),
  get: (userId, projectId, section) => CoachDraft.findOne({ userId, projectId, section }).lean(),
  async upsert(userId, projectId, section, patch, { create = true } = {}) {
    try {
      await CoachDraft.updateOne({ userId, projectId, section }, { $set: patch }, { upsert: create })
    } catch (err) {
      if (!err || err.code !== 11000) throw err // dua penyisipan serentak: ulangi sebagai pembaruan
      await CoachDraft.updateOne({ userId, projectId, section }, { $set: patch })
    }
  },
  remove: (userId, projectId, section) => CoachDraft.deleteOne({ userId, projectId, section }),
  async claim(userId, projectId, section, staleBefore) {
    const r = await CoachDraft.updateOne({ userId, projectId, section, $or: [{ claimedAt: null }, { claimedAt: { $lt: staleBefore } }] }, { $set: { claimedAt: new Date() } })
    return r.modifiedCount === 1
  }
}

let service
export async function coachService() {
  await dbConnect()
  if (!service) {
    const svc = await projects()
    const lit = await literature()
    service = createCoachService({
      drafts,
      projects: {
        async get(userId, projectId) {
          const { project, currentVersion } = await svc.getProject(userId, projectId)
          return { project, version: currentVersion ? { id: String(currentVersion._id), number: currentVersion.number, format: currentVersion.format, source: currentVersion.source, parse: currentVersion.parse } : null }
        }
      },
      refs: { listForContext: (u, p) => lit.listForContext(u, p) },
      ai: assistant,
      billing: quotaBilling('coach'),
      edits: { propose: async (input) => (await editsService()).propose(input) },
      versions: { save: ({ userId, projectId, source, format, baseRevision, note }) => svc.saveVersion(userId, projectId, { source, format, baseRevision, note, origin: 'ai_edit_accepted' }) },
      newId: newObjectId
    })
  }
  return service
}
