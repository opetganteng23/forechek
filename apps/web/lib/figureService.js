import mongoose from 'mongoose'
import { dbConnect, Figure } from '@publication-prepare/db'
import { createFigureService } from '@publication-prepare/figures/src/service'
import { processImage, parseDrawio } from '@publication-prepare/figures/src/run'
import { projects } from './projectsService'
import { getStorageSettings, figureTotalBytes } from './storageSettings'

// Penyimpanan Mongoose untuk gambar. Semua kueri difilter userId + projectId (kepemilikan).
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v)
const view = (d) => (d ? { ...d, id: String(d._id) } : null)
const duplicate = (err) => (err && err.code === 11000 ? Object.assign(new Error('duplicate'), { duplicate: true }) : err)
const oid = (v) => new mongoose.Types.ObjectId(String(v))
// .lean() mengembalikan Binary BSON, bukan Buffer
const bytesOf = (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v.buffer))

const store = {
  async list(userId, projectId) {
    return (await Figure.find({ userId, projectId }).select('-data').sort({ createdAt: 1 }).lean()).map(view)
  },
  async get(userId, projectId, id) {
    const d = isId(id) ? await Figure.findOne({ _id: id, userId, projectId }).lean() : null
    return d ? { ...view(d), data: bytesOf(d.data) } : null
  },
  async insert(doc) {
    try {
      const d = (await Figure.create(doc)).toObject()
      delete d.data
      return view(d)
    } catch (err) {
      throw duplicate(err)
    }
  },
  async update(userId, projectId, id, patch) {
    if (!isId(id)) return false
    try {
      return (await Figure.updateOne({ _id: id, userId, projectId }, { $set: patch })).matchedCount === 1
    } catch (err) {
      throw duplicate(err)
    }
  },
  async remove(userId, projectId, id) {
    return isId(id) ? (await Figure.deleteOne({ _id: id, userId, projectId })).deletedCount === 1 : false
  },
  async usage(userId, projectId) {
    const rows = await Figure.aggregate([{ $match: { userId: oid(userId) } }, { $group: { _id: '$projectId', count: { $sum: 1 }, bytes: { $sum: '$bytes' } } }])
    const mine = rows.find((r) => String(r._id) === String(projectId))
    return { count: mine ? mine.count : 0, userBytes: rows.reduce((n, r) => n + r.bytes, 0) }
  },
  totalBytes: figureTotalBytes,
  totalLimit: async () => (await getStorageSettings()).figureTotalBytes
}

// Gambar lengkap beserta datanya untuk paket ekspor.
export async function figuresForExport(userId, projectId) {
  await dbConnect()
  return (await Figure.find({ userId, projectId }).sort({ createdAt: 1 }).lean()).map((d) => ({ ...view(d), data: bytesOf(d.data) }))
}

let service
export async function figureService() {
  await dbConnect()
  if (!service) {
    const svc = await projects()
    service = createFigureService({
      store,
      projects: {
        async get(userId, projectId) {
          const { project, currentVersion } = await svc.getProject(userId, projectId)
          return { project, version: currentVersion ? { format: currentVersion.format, source: currentVersion.source } : null }
        }
      },
      process: processImage,
      parseDrawio
    })
  }
  return service
}
