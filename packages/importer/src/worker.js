'use strict'
// Titik masuk worker_threads: konversi DOCX terisolasi (batas memori dan waktu diatur oleh pemanggil).
const { parentPort, workerData } = require('node:worker_threads')
const { isAppError } = require('@publication-prepare/core')
const { convertDocx } = require('./convert')

;(async () => {
  try {
    const u8 = workerData.buffer
    const out = await convertDocx(Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength), { filename: workerData.filename, limits: workerData.limits })
    parentPort.postMessage({ ok: true, out })
  } catch (err) {
    parentPort.postMessage({ ok: false, error: { code: isAppError(err) ? err.code : null, message: isAppError(err) ? err.message : 'Dokumen tidak dapat dibaca', details: err && err.details, logFields: err && err.logFields } })
  }
})()
