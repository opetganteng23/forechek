const mongoose = require('mongoose')

// Kode undangan sekali pakai. Hanya hash yang disimpan; kode asli ditampilkan satu kali saat dibuat.
const InviteCodeSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true, unique: true },
    note: { type: String, default: '', maxlength: 120 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    usedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
)

module.exports = mongoose.models.InviteCode || mongoose.model('InviteCode', InviteCodeSchema)
