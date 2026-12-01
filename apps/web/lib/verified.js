import { dbConnect, User } from '@publication-prepare/db'
import { AppError } from '@publication-prepare/core'

// Fitur berbiaya (AI, unggah gambar) wajib email terverifikasi. Dibaca dari database, bukan dari sesi.
export async function requireVerifiedEmail(userId) {
  await dbConnect()
  const u = await User.findById(userId).select('emailVerified').lean()
  if (!u || u.emailVerified !== true) {
    throw new AppError('FORBIDDEN', 'Verifikasi email Anda untuk memakai fitur ini. Buka tautan di email, atau kirim ulang dari pemberitahuan di bagian atas halaman.', { details: { code: 'EMAIL_UNVERIFIED' } })
  }
}
