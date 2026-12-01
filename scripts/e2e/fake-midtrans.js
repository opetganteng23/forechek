'use strict'
// Midtrans TIRUAN untuk uji (hanya di mesin sendiri): Snap, status, kedaluwarsa, dan snap.js pengganti.
// Server uji diarahkan ke sini lewat MIDTRANS_ALLOW_FAKE dan MIDTRANS_FAKE_URL (scripts/dev-srv.sh).
const http = require('node:http')
const crypto = require('node:crypto')

const KEY = process.env.E2E_MIDTRANS_KEY || 'dummy-e2e-key'

const SNAP_JS = `window.snap = { pay: function (token, cb) { window.__snapTokens = (window.__snapTokens || []).concat(token); window.__snapKey = (document.querySelector('script[data-client-key]') || {}).getAttribute ? document.querySelector('script[data-client-key]').getAttribute('data-client-key') : null; setTimeout(function () { cb.onPending({}) }, 50) } }`

function startFakeMidtrans({ port = Number(process.env.FAKE_MIDTRANS_PORT || 3199) } = {}) {
  const statuses = new Map()
  const log = []
  const faults = { create: 0, status: 0, snapJs: 0 }
  const base = `http://127.0.0.1:${port}`
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => { raw += d })
    req.on('end', () => {
      const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data) }
      if (req.url === '/snap/snap.js') return faults.snapJs ? send(500, 'x', 'text/plain') : send(200, SNAP_JS, 'application/javascript')
      const authorised = req.headers.authorization === `Basic ${Buffer.from(`${KEY}:`).toString('base64')}`
      log.push({ method: req.method, url: req.url, authorised, body: raw })
      if (!authorised) return send(401, { status_code: '401', status_message: 'Access denied, rahasia-internal-midtrans' })
      if (req.method === 'POST' && req.url === '/snap/v1/transactions') {
        if (faults.create) return send(faults.create, { error_messages: ['rahasia-internal-midtrans: merchant tidak aktif'] })
        const token = crypto.randomUUID()
        return send(201, { token, redirect_url: `${base}/snap/v2/vtweb/${token}` })
      }
      const m = req.url.match(/^\/v2\/([^/]+)\/(status|expire)$/)
      if (!m) return send(404, { status_code: '404' })
      const orderId = decodeURIComponent(m[1])
      if (m[2] === 'status') {
        if (faults.status) return send(faults.status, { status_message: 'rahasia-internal-midtrans' })
        const s = statuses.get(orderId)
        return send(200, s ? { ...s, order_id: s.order_id } : { status_code: '404', status_message: "Transaction doesn't exist." })
      }
      const s = statuses.get(orderId)
      if (s) statuses.set(orderId, { ...s, transaction_status: 'expire' })
      return send(200, { status_code: s ? '200' : '404' })
    })
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve({
      base, log, faults,
      set: (orderId, status) => statuses.set(orderId, { ...status }),
      close: () => new Promise((r) => { server.closeAllConnections(); server.close(r) })
    }))
  })
}

const sign = (b, key = KEY) => crypto.createHash('sha512').update(`${b.order_id}${b.status_code}${b.gross_amount}${key}`).digest('hex')

module.exports = { startFakeMidtrans, sign, KEY }
