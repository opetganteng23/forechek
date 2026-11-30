'use strict'
const { parentPort, workerData } = require('node:worker_threads')
const { isAppError } = require('@publication-prepare/core')
const { sanitizeImage } = require('./image')
const { drawioToMermaid } = require('./drawio')

try {
  const u8 = workerData.buffer
  const input = Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength)
  if (workerData.kind === 'drawio') parentPort.postMessage({ ok: true, out: drawioToMermaid(input) })
  else {
    const out = sanitizeImage(input)
    const data = Uint8Array.from(out.data)
    parentPort.postMessage({ ok: true, out: { ...out, data } }, [data.buffer])
  }
} catch (err) {
  parentPort.postMessage({ ok: false, error: { code: isAppError(err) ? err.code : null, message: isAppError(err) ? err.message : 'Berkas tidak dapat dibaca', details: err && err.details } })
}
