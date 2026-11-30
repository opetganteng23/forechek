const mongoose = require('mongoose')

// Aturan target satu paper beserta status konfirmasinya. version naik di setiap perubahan (compare-and-swap).
const TargetRuleSetSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    version: { type: Number, required: true, min: 1 },
    rules: { type: [mongoose.Schema.Types.Mixed], default: [] }
  },
  { timestamps: true, minimize: false }
)
TargetRuleSetSchema.index({ userId: 1, projectId: 1 }, { unique: true })

module.exports = mongoose.models.TargetRuleSet || mongoose.model('TargetRuleSet', TargetRuleSetSchema)
