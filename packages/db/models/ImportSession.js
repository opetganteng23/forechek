const mongoose = require('mongoose')

// Sesi pratinjau impor Word (sementara). Hanya teks hasil konversi dan ringkasan; berkas asli tidak pernah disimpan.
// Dihapus saat konfirmasi/batal, dan otomatis oleh indeks TTL sesudah expiresAt.
const ImportSessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    fileName: { type: String, maxlength: 200, default: '' },
    markdown: { type: String, required: true },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
)
ImportSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
ImportSessionSchema.index({ userId: 1, projectId: 1 })

module.exports = mongoose.models.ImportSession || mongoose.model('ImportSession', ImportSessionSchema)
