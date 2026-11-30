'use strict'
const { parentPort, workerData } = require('node:worker_threads')
const { isAppError } = require('@publication-prepare/core')
const { parseTemplateSync } = require('./template')

try {
  const u8 = workerData.buffer
  parentPort.postMessage({ ok: true, out: parseTemplateSync(Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength), { filename: workerData.filename }) })
} catch (err) {
  parentPort.postMessage({ ok: false, error: { code: isAppError(err) ? err.code : null, message: isAppError(err) ? err.message : 'Template tidak dapat dibaca', details: err && err.details } })
}
