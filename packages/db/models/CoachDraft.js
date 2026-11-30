const mongoose = require('mongoose')

// Jawaban penulis dan draf pemandu per bagian (Tahap 11). Satu dokumen per (pengguna, paper, bagian).
const CoachDraftSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    section: { type: String, required: true, maxlength: 40 },
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    draft: { type: mongoose.Schema.Types.Mixed, default: null },
    claimedAt: { type: Date, default: null }
  },
  { timestamps: true, minimize: false }
)
CoachDraftSchema.index({ userId: 1, projectId: 1, section: 1 }, { unique: true })

module.exports = mongoose.models.CoachDraft || mongoose.model('CoachDraft', CoachDraftSchema)
