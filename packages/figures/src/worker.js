'use strict'
const { parentPort, workerData } = require('node:worker_threads')
const { isAppError } = require('@publication-prepare/core')
const { sanitizeImage } = require('./image')

try {
  const u8 = workerData.buffer
  const out = sanitizeImage(Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength))
  const data = Uint8Array.from(out.data)
  parentPort.postMessage({ ok: true, out: { ...out, data } }, [data.buffer])
} catch (err) {
  parentPort.postMessage({ ok: false, error: { code: isAppError(err) ? err.code : null, message: isAppError(err) ? err.message : 'Gambar tidak dapat dibaca', details: err && err.details } })
}
