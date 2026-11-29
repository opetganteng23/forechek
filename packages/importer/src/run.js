'use strict'
const { Worker } = require('node:worker_threads')
const { AppError } = require('@publication-prepare/core')

// Menjalankan konversi di worker dengan anggaran waktu, batas memori, dan batas jumlah worker serentak (melindungi CPU/RAM).
const TIMEOUT_MS = 20_000
const MAX_CONCURRENT = 2
let active = 0

function workerFile() {
  // Di bundel server Next, require diganti webpack: pakai __non_webpack_require__ agar berkas asli ditemukan di node_modules.
  const req = typeof __non_webpack_require__ === 'function' ? __non_webpack_require__ : require // eslint-disable-line no-undef
  return req.resolve('@publication-prepare/importer/src/worker.js')
}

function importDocx(buffer, { filename = '', timeoutMs = TIMEOUT_MS, limits, memoryMb = 256, file = workerFile() } = {}) {
  if (active >= MAX_CONCURRENT) return Promise.reject(new AppError('RATE_LIMITED', 'Server sedang memproses impor lain. Coba lagi sebentar.', { details: { code: 'IMPORT_BUSY', retryAfterSec: 5 } }))
  active++
  return new Promise((resolve, reject) => {
    let done = false
    let timer = null
    const bytes = Uint8Array.from(buffer) // satu salinan lalu DIPINDAHKAN ke worker (bukan disalin lagi)
    const worker = new Worker(file, { workerData: { buffer: bytes, filename, limits }, transferList: [bytes.buffer], resourceLimits: { maxOldGenerationSizeMb: memoryMb, maxYoungGenerationSizeMb: 64, stackSizeMb: 4 } })
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      active--
      worker.terminate().catch(() => {})
      fn(value)
    }
    timer = setTimeout(() => finish(reject, new AppError('VALIDATION_ERROR', 'Dokumen terlalu rumit untuk diproses dalam batas waktu', { details: { code: 'PARSE_TIMEOUT' } })), timeoutMs)
    worker.once('message', (m) => {
      if (m.ok) finish(resolve, m.out)
      else finish(reject, Object.assign(new AppError(m.error.code || 'VALIDATION_ERROR', m.error.message || 'Dokumen tidak dapat dibaca', { details: m.error.details }), { logFields: m.error.logFields }))
    })
    worker.once('error', (err) => finish(reject, new AppError('VALIDATION_ERROR', 'Dokumen terlalu besar atau rusak untuk diproses', { details: { code: err && err.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'PARSE_MEMORY' : 'PARSE_FAILED' } })))
    worker.once('exit', (code) => { if (!done) finish(reject, new AppError('VALIDATION_ERROR', 'Pemrosesan dokumen berhenti tak terduga', { details: { code: 'PARSE_FAILED', exit: code } })) })
  })
}

module.exports = { importDocx, TIMEOUT_MS, MAX_CONCURRENT }
