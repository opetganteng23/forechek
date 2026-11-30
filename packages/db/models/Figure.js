const mongoose = require('mongoose')

// Gambar milik pengguna (Tahap 12): PNG atau JPEG yang sudah dibersihkan, paling besar 5 MB per berkas.
const FigureSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    name: { type: String, required: true, maxlength: 120 },
    label: { type: String, required: true, maxlength: 60 },
    stem: { type: String, required: true, maxlength: 60 }, // nama berkas ekspor, unik per paper
    caption: { type: String, default: '', maxlength: 500 },
    altText: { type: String, default: '', maxlength: 500 },
    mime: { type: String, enum: ['image/png', 'image/jpeg'], required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    bytes: { type: Number, required: true },
    warnings: { type: [String], default: [] },
    diagramSource: { type: String, default: '', maxlength: 5000 }, // sumber Mermaid bila gambar dibuat dari diagram
    data: { type: Buffer, required: true }
  },
  { timestamps: true }
)
FigureSchema.index({ userId: 1, projectId: 1, stem: 1 }, { unique: true })

module.exports = mongoose.models.Figure || mongoose.model('Figure', FigureSchema)
