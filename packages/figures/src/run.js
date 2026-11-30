'use strict'
const { Worker } = require('node:worker_threads')
const { AppError } = require('@publication-prepare/core')

// Pemeriksaan gambar di worker: anggaran waktu, batas memori, dan batas jumlah worker serentak.
const TIMEOUT_MS = 8000
const MAX_CONCURRENT = 2
let active = 0

function workerFile() {
  const req = typeof __non_webpack_require__ === 'function' ? __non_webpack_require__ : require // eslint-disable-line no-undef
  return req.resolve('@publication-prepare/figures/src/worker.js')
}

function inWorker(kind, buffer, { timeoutMs = TIMEOUT_MS, file = workerFile() } = {}) {
  if (active >= MAX_CONCURRENT) return Promise.reject(new AppError('RATE_LIMITED', 'Server sedang memproses gambar lain. Coba lagi sebentar.', { details: { code: 'IMPORT_BUSY', retryAfterSec: 5 } }))
  active++
  return new Promise((resolve, reject) => {
    let done = false
    let timer = null
    const bytes = Uint8Array.from(buffer)
    const worker = new Worker(file, { workerData: { kind, buffer: bytes }, transferList: [bytes.buffer], resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 } })
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      active--
      worker.terminate().catch(() => {})
      fn(value)
    }
    const fail = (code, message) => finish(reject, new AppError('VALIDATION_ERROR', message, { details: { code } }))
    timer = setTimeout(() => fail('PARSE_TIMEOUT', 'Gambar terlalu rumit untuk diproses dalam batas waktu'), timeoutMs)
    worker.once('message', (m) => {
      if (m.ok) finish(resolve, m.out.data ? { ...m.out, data: Buffer.from(m.out.data.buffer, m.out.data.byteOffset, m.out.data.byteLength) } : m.out)
      else finish(reject, new AppError(m.error.code || 'VALIDATION_ERROR', m.error.message || 'Gambar tidak dapat dibaca', { details: m.error.details }))
    })
    worker.once('error', () => fail('PARSE_FAILED', 'Gambar tidak dapat dibaca'))
    worker.once('exit', () => { if (!done) fail('PARSE_FAILED', 'Pemrosesan gambar berhenti tak terduga') })
  })
}

const processImage = (buffer, options) => inWorker('image', buffer, options)
const parseDrawio = (buffer, options) => inWorker('drawio', buffer, options)

module.exports = { processImage, parseDrawio }
