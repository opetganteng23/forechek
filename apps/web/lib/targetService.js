import { dbConnect, TargetSource, TargetRuleSet, newObjectId } from '@publication-prepare/db'
import { createTargetService } from '@publication-prepare/targets/src/service'
import { parseTemplate } from '@publication-prepare/targets/src/run'
import { projects } from './projectsService'
import { assistant, quotaBilling } from './assistantAi'

// Penyimpanan Mongoose untuk target dari berkas pengguna. Semua kueri difilter userId + projectId (kepemilikan).
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v)
const view = (d) => (d ? { ...d, id: String(d._id) } : null)

const sources = {
  async insert(doc) {
    return view((await TargetSource.create(doc)).toObject())
  },
  async list(userId, projectId) {
    return (await TargetSource.find({ userId, projectId }).select('-text -files').sort({ createdAt: 1 }).lean()).map(view)
  },
  count: (userId, projectId) => TargetSource.countDocuments({ userId, projectId }),
  async get(userId, projectId, id) {
    return isId(id) ? view(await TargetSource.findOne({ _id: id, userId, projectId }).lean()) : null
  },
  async remove(userId, projectId, id) {
    return isId(id) ? (await TargetSource.deleteOne({ _id: id, userId, projectId })).deletedCount === 1 : false
  },
  async update(userId, projectId, id, patch) {
    if (isId(id)) await TargetSource.updateOne({ _id: id, userId, projectId }, { $set: patch })
  },
  // klaim atomik: satu ekstraksi per sumber; klaim usang boleh diambil alih
  async claim(userId, projectId, id, staleBefore) {
    if (!isId(id)) return false
    const r = await TargetSource.updateOne({ _id: id, userId, projectId, $or: [{ claimedAt: null }, { claimedAt: { $lt: staleBefore } }] }, { $set: { claimedAt: new Date() } })
    return r.modifiedCount === 1
  }
}

const ruleSets = {
  async get(userId, projectId) {
    const d = await TargetRuleSet.findOne({ userId, projectId }).lean()
    return d ? { version: d.version, rules: d.rules } : null
  },
  async save(userId, projectId, expected, rules) {
    if (expected === 0) {
      try {
        await TargetRuleSet.create({ userId, projectId, version: 1, rules })
        return true
      } catch (err) {
        if (err && err.code === 11000) return false
        throw err
      }
    }
    return (await TargetRuleSet.updateOne({ userId, projectId, version: expected }, { $set: { rules, version: expected + 1 } })).modifiedCount === 1
  }
}

let service
export async function targetService() {
  await dbConnect()
  if (!service) {
    const svc = await projects()
    service = createTargetService({
      sources,
      ruleSets,
      projects: { get: async (userId, projectId) => (await svc.getProject(userId, projectId)).project },
      ai: assistant,
      billing: quotaBilling('target'),
      parseTemplate,
      newId: newObjectId
    })
  }
  return service
}
