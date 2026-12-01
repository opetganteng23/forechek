import { dbConnect, Setting, Figure } from '@publication-prepare/db'
import { AppError, createLogger } from '@publication-prepare/core'

// Batas total penyimpanan gambar SELURUH akun, diatur superadmin. Selalu dibaca dari database agar perubahan langsung berlaku.
const log = createLogger()
const MB = 1024 * 1024
const DEFAULT_TOTAL_MB = 500
const MAX_TOTAL_MB = 100_000

export async function getStorageSettings() {
  await dbConnect()
  const doc = await Setting.findById('storage').lean()
  const mb = doc && Number.isInteger(doc.value?.figureTotalMb) ? doc.value.figureTotalMb : DEFAULT_TOTAL_MB
  return { figureTotalMb: mb, figureTotalBytes: mb * MB }
}

export async function figureTotalBytes() {
  await dbConnect()
  const [row] = await Figure.aggregate([{ $group: { _id: null, bytes: { $sum: '$bytes' } } }])
  return row ? row.bytes : 0
}

export async function saveStorageSettings(actorId, input = {}) {
  const mb = input.figureTotalMb
  if (!Number.isInteger(mb) || mb < 0 || mb > MAX_TOTAL_MB) throw new AppError('VALIDATION_ERROR', `Batas total harus bilangan bulat 0 sampai ${MAX_TOTAL_MB} MB`)
  await dbConnect()
  await Setting.findOneAndUpdate({ _id: 'storage' }, { $set: { value: { figureTotalMb: mb }, updatedBy: actorId } }, { upsert: true, new: true })
  log.info('admin_action', { action: 'update_storage', actor: String(actorId) })
  return getStorageSettings()
}
