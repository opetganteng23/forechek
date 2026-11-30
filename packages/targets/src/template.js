'use strict'
const { AppError } = require('@publication-prepare/core')
const { readZip } = require('@publication-prepare/importer/src/zipread')
const { extractLatex } = require('./latex')

// Template LaTeX adalah data tak tepercaya: satu .tex atau .zip kecil berisi hanya .tex, .cls, .sty, .bst.
// Tidak diekstrak ke disk, tidak dikompilasi, tidak dieksekusi.
const TEMPLATE_LIMITS = Object.freeze({
  maxArchiveBytes: 1024 * 1024,
  maxEntries: 40,
  maxEntryBytes: 300 * 1024,
  maxTotalBytes: 1024 * 1024,
  maxRatio: 100,
  ratioFloorBytes: 256 * 1024
})
const ALLOWED = /\.(tex|cls|sty|bst)$/i
const reject = (code, message) => new AppError('VALIDATION_ERROR', message, { details: { code } })

function decode(name, data) {
  if (data.length > TEMPLATE_LIMITS.maxEntryBytes) throw reject('TEMPLATE_TOO_LARGE', 'Berkas template terlalu besar (maksimal 300 KB per berkas)')
  if (data.includes(0)) throw reject('TEMPLATE_BINARY', 'Template memuat berkas biner. Hanya teks .tex, .cls, .sty, dan .bst yang diterima.')
  return { name, text: data.toString('utf8').replace(/^\uFEFF/, '') }
}

function readTemplate(buffer, { filename = '' } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw reject('EMPTY', 'Berkas kosong')
  if (buffer.length > TEMPLATE_LIMITS.maxArchiveBytes) throw new AppError('PAYLOAD_TOO_LARGE', 'Template maksimal 1 MB')
  if (/\.tex$/i.test(filename)) return [decode(filename, buffer)]
  if (!/\.zip$/i.test(filename)) throw reject('TYPE_REJECTED', 'Hanya berkas .tex atau .zip yang diterima')
  const entries = readZip(buffer, TEMPLATE_LIMITS)
  const bad = entries.find((e) => !ALLOWED.test(e.name))
  if (bad) throw reject('TEMPLATE_FILE_TYPE', 'Arsip template hanya boleh berisi berkas .tex, .cls, .sty, dan .bst')
  if (!entries.some((e) => /\.tex$/i.test(e.name))) throw reject('TEMPLATE_NO_TEX', 'Arsip template harus memuat berkas .tex')
  return entries.map((e) => decode(e.name, e.data))
}

function parseTemplateSync(buffer, options) {
  const files = readTemplate(buffer, options)
  return { files, ...extractLatex(files) }
}

module.exports = { readTemplate, parseTemplateSync, TEMPLATE_LIMITS }
