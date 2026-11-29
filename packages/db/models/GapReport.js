const mongoose = require('mongoose')

// Laporan kesenjangan deterministik, terikat versi naskah dan versi aturan yang dipakai. Bantuan, bukan vonis.
const GapReportSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    versionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    versionNumber: { type: Number, required: true },
    rulesKey: { type: String, required: true, maxlength: 120 },
    result: { type: mongoose.Schema.Types.Mixed, required: true }
  },
  { timestamps: true }
)
GapReportSchema.index({ userId: 1, projectId: 1, createdAt: -1 })

module.exports = mongoose.models.GapReport || mongoose.model('GapReport', GapReportSchema)
