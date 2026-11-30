const mongoose = require('mongoose')

// Berkas atau teks sumber target milik pengguna (Tahap 10). Hanya untuk paper ini; terhapus bersama paper atau akun.
const TargetSourceSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    kind: { type: String, enum: ['guideline', 'latex'], required: true },
    name: { type: String, required: true, maxlength: 120 },
    text: { type: String, maxlength: 60000 }, // pedoman teks
    files: { type: [{ _id: false, name: String, text: String }], default: undefined }, // template LaTeX (total paling banyak 1 MB)
    fileNames: { type: [String], default: undefined },
    chars: { type: Number, default: 0 },
    warnings: { type: [String], default: [] },
    extraction: { type: mongoose.Schema.Types.Mixed, default: null },
    claimedAt: { type: Date, default: null }
  },
  { timestamps: true }
)
TargetSourceSchema.index({ userId: 1, projectId: 1, createdAt: -1 })

module.exports = mongoose.models.TargetSource || mongoose.model('TargetSource', TargetSourceSchema)
