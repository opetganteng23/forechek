import { dbConnect, Payment, Setting, User } from '@publication-prepare/db'
import { AppError, createLogger, midtransConfig, createGateway, offersFrom, validTestPrice, effectivePlan, isSuperAdminRole, createCheckout, cancelCheckout, ownOrder, publicOrder } from '@publication-prepare/core'
import { getPlanSettings } from './planSettings'

// Penghubung pembayaran ke database. Peran dan harga SELALU dibaca dari database pada setiap permintaan.
const log = createLogger()
const config = () => midtransConfig(process.env)
export const gateway = () => createGateway(config())

const plain = (doc) => (doc && doc.toObject ? doc.toObject() : doc)
const payments = {
  findOne: async (q) => plain(await Payment.findOne(q).lean()),
  create: async (d) => plain(await Payment.create(d)),
  updateOne: (f, u) => Payment.updateOne(f, u)
}

async function me(userId) {
  await dbConnect()
  const u = await User.findById(userId).select('email name role subscription').lean()
  if (!u) throw new AppError('NOT_FOUND', 'Data tidak ditemukan')
  return { id: String(u._id), email: u.email, name: u.name, role: u.role, subscription: u.subscription }
}

export async function getTestPrice() {
  await dbConnect()
  const doc = await Setting.findById('payment_test').lean()
  return doc && Number.isInteger(doc.value?.priceIdr) ? doc.value.priceIdr : null
}

export async function saveTestPrice(actorId, input = {}) {
  const priceIdr = validTestPrice(input.priceIdr === undefined ? null : input.priceIdr)
  await dbConnect()
  await Setting.findOneAndUpdate({ _id: 'payment_test' }, { $set: { value: { priceIdr }, updatedBy: actorId } }, { upsert: true, new: true })
  log.info('admin_action', { action: 'update_test_price', actor: String(actorId) })
  return { priceIdr }
}

async function offersFor(user) {
  const isSuperAdmin = isSuperAdminRole(user.role)
  return offersFrom(await getPlanSettings({ fresh: true }), { isSuperAdmin, testPrice: isSuperAdmin ? await getTestPrice() : null })
}

// Hanya kunci CLIENT (memang publik) yang dikirim ke peramban.
export async function billingOverview(userId) {
  const user = await me(userId)
  const c = config()
  const superAdmin = isSuperAdminRole(user.role)
  return {
    enabled: c.configured,
    production: c.production,
    clientKey: c.configured ? c.clientKey : null,
    snapJsUrl: c.snapJsUrl,
    plan: effectivePlan(user.subscription),
    endDate: effectivePlan(user.subscription) === 'free' ? null : user.subscription.endDate,
    offers: await offersFor(user),
    ...(superAdmin ? { test: { priceIdr: await getTestPrice() } } : {})
  }
}

export async function listOrders(userId) {
  await dbConnect()
  const rows = await Payment.find({ userId }).sort({ createdAt: -1 }).limit(50).lean()
  return rows.map(publicOrder)
}

export async function startCheckout(userId, input) {
  const user = await me(userId)
  return createCheckout({ user, input, offers: await offersFor(user), Payment: payments, gateway: gateway(), log })
}

export async function getOrder(userId, orderId) {
  await dbConnect()
  return { order: publicOrder(await ownOrder(payments, userId, orderId)) }
}

export async function cancelOrder(userId, orderId) {
  await dbConnect()
  return cancelCheckout({ userId, orderId, Payment: payments, gateway: gateway(), log })
}
