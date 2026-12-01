import { dbConnect, InviteCode, User } from '@publication-prepare/db'
import { AppError, createLogger, newInviteCode, normalizeInviteCode, hashInviteCode } from '@publication-prepare/core'

const log = createLogger()
const DAY_MS = 24 * 60 * 60 * 1000
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{24}$/i.test(v)
const bad = (message) => new AppError('VALIDATION_ERROR', message)
const invalid = () => new AppError('FORBIDDEN', 'Kode undangan tidak valid, sudah dipakai, atau kedaluwarsa', { details: { code: 'INVITE_INVALID' } })

export async function createInvites(actorId, input = {}) {
  const count = input.count === undefined ? 1 : input.count
  const days = input.days === undefined ? 14 : input.days
  if (!Number.isInteger(count) || count < 1 || count > 20) throw bad('Jumlah kode harus 1 sampai 20')
  if (!Number.isInteger(days) || days < 1 || days > 90) throw bad('Masa berlaku harus 1 sampai 90 hari')
  if (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > 120)) throw bad('Catatan maksimal 120 karakter')
  await dbConnect()
  const codes = Array.from({ length: count }, () => newInviteCode())
  const expiresAt = new Date(Date.now() + days * DAY_MS)
  await InviteCode.insertMany(codes.map((c) => ({ codeHash: hashInviteCode(normalizeInviteCode(c)), note: (input.note || '').trim(), createdBy: actorId, expiresAt })))
  log.info('admin_action', { action: 'create_invites', actor: String(actorId), count }) // kode tidak pernah dicatat
  return { codes, expiresAt }
}

export async function listInvites() {
  await dbConnect()
  const rows = await InviteCode.find().sort({ createdAt: -1 }).limit(200).lean()
  const users = await User.find({ _id: { $in: rows.map((r) => r.usedBy).filter(Boolean) } }).select('email').lean()
  const emails = new Map(users.map((u) => [String(u._id), u.email]))
  const now = new Date()
  return rows.map((r) => ({
    id: String(r._id),
    note: r.note,
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    usedAt: r.usedAt,
    usedBy: r.usedBy ? emails.get(String(r.usedBy)) || null : null,
    status: r.usedAt ? 'used' : r.expiresAt <= now ? 'expired' : 'active'
  }))
}

// Hanya kode yang belum dipakai yang dapat dicabut; kode terpakai tetap sebagai catatan.
export async function revokeInvite(actorId, id) {
  await dbConnect()
  const r = isId(id) ? await InviteCode.deleteOne({ _id: id, usedAt: null }) : { deletedCount: 0 }
  if (r.deletedCount !== 1) throw new AppError('NOT_FOUND', 'Data tidak ditemukan')
  log.info('admin_action', { action: 'revoke_invite', actor: String(actorId) })
  return { deleted: true }
}

// Klaim atomik: dua pendaftaran serentak dengan kode sama hanya satu yang lolos.
export async function claimInvite(input) {
  const code = normalizeInviteCode(input)
  if (!code) throw invalid()
  await dbConnect()
  const doc = await InviteCode.findOneAndUpdate({ codeHash: hashInviteCode(code), usedAt: null, expiresAt: { $gt: new Date() } }, { $set: { usedAt: new Date() } }, { new: true })
  if (!doc) throw invalid()
  return doc._id
}

export const attachInvite = (id, userId) => InviteCode.updateOne({ _id: id }, { $set: { usedBy: userId } })
export const releaseInvite = (id) => InviteCode.updateOne({ _id: id, usedBy: null }, { $set: { usedAt: null } })
