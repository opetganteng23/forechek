const mongoose = require('mongoose')

const PaymentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: String, enum: ['pro_monthly', 'pro_yearly', 'institutional', 'uji'], required: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: 'IDR' },
    status: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'refunded', 'expired'],
      default: 'pending'
    },
    paymentGateway: { type: String, enum: ['midtrans', 'xendit'], default: 'midtrans' },
    gatewayTransactionId: String,
    gatewayOrderId: String,
    paymentMethod: String, // 'bank_transfer', 'gopay', 'qris', dll
    paidAt: Date,
    expiredAt: Date,
    // Terisi hanya selagi pesanan tertunda: indeks uniknya menjamin satu pesanan tertunda per pengguna per paket.
    openKey: String,
    redirectUrl: String,
    needsActivation: Boolean,
    revokedAt: Date,
    review: String,
    closedReason: String,
    metadata: mongoose.Schema.Types.Mixed
  },
  { timestamps: true }
)

PaymentSchema.index({ openKey: 1 }, { unique: true, partialFilterExpression: { openKey: { $type: 'string' } } })
PaymentSchema.index({ gatewayOrderId: 1 }, { unique: true, partialFilterExpression: { gatewayOrderId: { $type: 'string' } } })
PaymentSchema.index({ userId: 1, createdAt: -1 })

module.exports = mongoose.models.Payment || mongoose.model('Payment', PaymentSchema)
