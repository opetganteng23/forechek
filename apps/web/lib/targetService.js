import { dbConnect, TargetSource, TargetRuleSet, newObjectId } from '@publication-prepare/db'
import { AppError, checkQuota, effectivePlan } from '@publication-prepare/core'
import { createTargetService } from '@publication-prepare/targets/src/service'
import { parseTemplate } from '@publication-prepare/targets/src/run'
import { recordUsage, loadAiConfig, createProviderFromEnv } from '@publication-prepare/ai'
import { projects } from './projectsService'
import { getQuota } from './planSettings'
import { ledger, usageStore } from './chatService'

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

let provider
function ai() {
  try {
    const cfg = loadAiConfig(process.env)
    const model = cfg.models.report || cfg.models.chat
    if (!model) return null
    provider = provider || createProviderFromEnv(process.env)
    return { provider, model }
  } catch {
    return null
  }
}

// Kuota yang sama dengan Chat; setiap ekstraksi dihitung satu pesan.
const billing = {
  async preflight(userId, estimatedTokens) {
    const u = await usageStore.getUser(userId)
    const q = checkQuota({ plan: effectivePlan(u.subscription), usage: u.usage, limits: await getQuota(), estimatedTokens })
    if (!q.allowed) throw new AppError('QUOTA_EXCEEDED', q.reason === 'messages' ? 'Kuota pesan bulan ini habis' : 'Kuota token bulan ini habis', { details: { reason: q.reason, limit: q.limit, provisional: true } })
  },
  async record({ userId, projectId, runId, status, usage, provider: name, model, errorCode }) {
    await recordUsage({ ledger, usageStore, userId, projectId, messageId: runId, attempt: 1, requestId: String(runId), provider: name, model, status, usage, hasText: status === 'completed', errorCode, task: 'target' })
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
      ai,
      billing,
      parseTemplate,
      newId: newObjectId
    })
  }
  return service
}
