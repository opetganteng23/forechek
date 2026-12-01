'use strict'
const { AppError } = require('./errors')

// Klien Midtrans minimal (Snap dan status). Kunci server hanya dipakai di header otorisasi; tidak pernah masuk pesan galat atau log.
const HOSTS = {
  production: { api: 'https://api.midtrans.com', snap: 'https://app.midtrans.com' },
  sandbox: { api: 'https://api.sandbox.midtrans.com', snap: 'https://app.sandbox.midtrans.com' }
}
const TIMEOUT_MS = 12_000

// Alamat tiruan untuk uji HANYA berlaku di mode sandbox, dengan izin eksplisit, dan hanya ke mesin sendiri.
function midtransConfig(env = process.env) {
  const production = env.MIDTRANS_IS_PRODUCTION === 'true'
  let { api, snap } = HOSTS[production ? 'production' : 'sandbox']
  const fake = String(env.MIDTRANS_FAKE_URL || '')
  if (!production && env.MIDTRANS_ALLOW_FAKE === 'true' && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(fake)) api = snap = fake
  const serverKey = env.MIDTRANS_SERVER_KEY || ''
  const clientKey = env.MIDTRANS_CLIENT_KEY || ''
  return { configured: Boolean(serverKey && clientKey), production, serverKey, clientKey, apiBase: api, snapBase: snap, snapJsUrl: `${snap}/snap/snap.js` }
}

const failed = (httpStatus) => Object.assign(new AppError('PROVIDER_ERROR', 'Layanan pembayaran sedang bermasalah. Coba lagi beberapa saat lagi.'), { httpStatus })

function createGateway(config, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  async function call(method, url, body) {
    let res
    let data
    try {
      res = await fetchImpl(url, {
        method,
        headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${config.serverKey}:`).toString('base64')}` },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs)
      })
      data = await res.json()
    } catch {
      throw failed(res ? res.status : 0) // pesan asli dibuang: dapat memuat alamat atau rincian permintaan
    }
    return { http: res.status, data: data && typeof data === 'object' ? data : {} }
  }
  const orderPath = (orderId) => `${config.apiBase}/v2/${encodeURIComponent(orderId)}`

  return {
    configured: config.configured,
    async createTransaction({ orderId, amount, customer, expiryHours }) {
      const r = await call('POST', `${config.snapBase}/snap/v1/transactions`, {
        transaction_details: { order_id: orderId, gross_amount: amount },
        customer_details: { email: customer.email, first_name: String(customer.name || '').slice(0, 50) },
        expiry: { unit: 'hours', duration: expiryHours }
      })
      const { token, redirect_url: redirectUrl } = r.data
      if (r.http !== 201 && r.http !== 200) throw failed(r.http)
      if (typeof token !== 'string' || !token || typeof redirectUrl !== 'string' || !redirectUrl.startsWith(`${config.snapBase}/`)) throw failed(r.http)
      return { token, redirectUrl }
    },
    // -> objek status, atau null bila Midtrans tidak mengenal pesanan (belum memilih metode bayar)
    async getStatus(orderId) {
      const r = await call('GET', `${orderPath(orderId)}/status`)
      if (r.http === 404 || String(r.data.status_code) === '404') return null
      if (r.http !== 200 || typeof r.data.transaction_status !== 'string') throw failed(r.http)
      return r.data
    },
    async expire(orderId) {
      const r = await call('POST', `${orderPath(orderId)}/expire`)
      const code = String(r.data.status_code || r.http)
      if (code !== '200' && code !== '407' && code !== '404') throw failed(r.http) // 407: sudah kedaluwarsa
    }
  }
}

module.exports = { midtransConfig, createGateway }
