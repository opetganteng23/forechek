'use strict'
const zlib = require('node:zlib')
const { AppError } = require('@publication-prepare/core')
const { crc32 } = require('@publication-prepare/export/src/zip')

// Gambar adalah data tak tepercaya. Hanya PNG dan JPEG (D17-04): struktur diperiksa, metadata (EXIF, teks, komentar) dan data
// sesudah akhir berkas DIBUANG, berkas disusun ulang hanya dari bagian yang diizinkan. SVG, GIF, dan format lain ditolak.
const LIMITS = Object.freeze({ maxBytes: 5 * 1024 * 1024, maxSide: 10000, maxPixels: 25_000_000, maxRawBytes: 80 * 1024 * 1024, maxParts: 2000 })
const reject = (code, message) => new AppError('VALIDATION_ERROR', message, { details: { code } })
const broken = () => reject('IMAGE_INVALID', 'Berkas gambar rusak atau tidak lengkap')

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'sBIT', 'pHYs'])
const CHANNELS = { 0: [1, [1, 2, 4, 8, 16]], 2: [3, [8, 16]], 3: [1, [1, 2, 4, 8]], 4: [2, [8, 16]], 6: [4, [8, 16]] }
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]

function checkSize(width, height) {
  if (!width || !height) throw broken()
  if (width > LIMITS.maxSide || height > LIMITS.maxSide || width * height > LIMITS.maxPixels) throw reject('IMAGE_TOO_LARGE', `Dimensi gambar terlalu besar (maksimal ${LIMITS.maxSide} piksel per sisi dan 25 juta piksel)`)
}

function png(buf) {
  const keep = [PNG_SIG]
  const idat = []
  let pos = 8
  let head = null
  let palette = false
  let ended = false
  let lastType = ''
  for (let n = 0; !ended; n++) {
    if (n > LIMITS.maxParts || pos + 12 > buf.length) throw broken()
    const len = buf.readUInt32BE(pos)
    if (len > buf.length - pos - 12) throw broken()
    const type = buf.toString('latin1', pos + 4, pos + 8)
    if (!/^[A-Za-z]{4}$/.test(type) || crc32(buf.subarray(pos + 4, pos + 8 + len)) !== buf.readUInt32BE(pos + 8 + len)) throw broken()
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (n === 0) {
      if (type !== 'IHDR' || len !== 13) throw broken()
      head = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] }
      if (!CHANNELS[head.color] || !CHANNELS[head.color][1].includes(head.depth) || data[10] !== 0 || data[11] !== 0 || head.interlace > 1) throw broken()
      checkSize(head.width, head.height)
    } else if (type === 'IHDR') throw broken()
    if (type === 'PLTE') { if (idat.length || len === 0 || len > 768 || len % 3) throw broken(); palette = true }
    if (type === 'IDAT') { if (idat.length && lastType !== 'IDAT') throw broken(); idat.push(data) }
    if (type === 'IEND') ended = true
    // bagian kritis yang tidak dikenal (huruf pertama kapital) tidak boleh diabaikan
    if (!PNG_KEEP.has(type) && type[0] === type[0].toUpperCase()) throw broken()
    if (PNG_KEEP.has(type)) keep.push(buf.subarray(pos, pos + 12 + len))
    lastType = type
    pos += 12 + len
  }
  if (!idat.length || (head.color === 3 && !palette)) throw broken()

  // data piksel harus terurai tepat sebesar yang dinyatakan dimensi (anti bom dan berkas palsu)
  const bits = CHANNELS[head.color][0] * head.depth
  const passes = head.interlace ? ADAM7.map(([x, y, dx, dy]) => [Math.ceil((head.width - x) / dx), Math.ceil((head.height - y) / dy)]).filter(([w, h]) => w > 0 && h > 0) : [[head.width, head.height]]
  const rows = passes.map(([w, h]) => [1 + Math.ceil((w * bits) / 8), h])
  const expected = rows.reduce((s, [r, h]) => s + r * h, 0)
  if (expected > LIMITS.maxRawBytes) throw reject('IMAGE_TOO_LARGE', 'Gambar terlalu besar setelah diurai. Kurangi dimensi atau kedalaman warna.')
  let raw
  try {
    raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: expected + 1 })
  } catch {
    throw broken()
  }
  if (raw.length !== expected) throw broken()
  let at = 0
  for (const [r, h] of rows) for (let i = 0; i < h; i++, at += r) if (raw[at] > 4) throw broken()
  return { mime: 'image/png', ext: 'png', width: head.width, height: head.height, data: Buffer.concat(keep), warnings: [] }
}

const SOF = new Set([0xc0, 0xc1, 0xc2])
const KEEP_SEGMENT = new Set([0xdb, 0xc4, 0xdd, 0xda, 0xc0, 0xc1, 0xc2])

function exifOrientation(seg) {
  const t = seg.subarray(4)
  if (t.length < 20 || t.toString('latin1', 0, 6) !== 'Exif\0\0') return null
  const tiff = t.subarray(6)
  const le = tiff.toString('latin1', 0, 2) === 'II'
  const u16 = (o) => (o + 2 <= tiff.length ? (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o)) : 0)
  const u32 = (o) => (o + 4 <= tiff.length ? (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o)) : 0)
  const ifd = u32(4)
  for (let i = 0; i < Math.min(u16(ifd), 200); i++) if (u16(ifd + 2 + i * 12) === 0x0112) return u16(ifd + 2 + i * 12 + 8)
  return null
}

function jpeg(buf) {
  const keep = [Buffer.from([0xff, 0xd8])]
  const warnings = []
  let pos = 2
  let size = null
  let scans = 0
  for (let n = 0; ; n++) {
    if (n > LIMITS.maxParts || pos + 2 > buf.length || buf[pos] !== 0xff) throw broken()
    while (buf[pos + 1] === 0xff) pos++
    const marker = buf[pos + 1]
    if (marker === 0xd9) break
    if (marker === undefined || marker < 0xc0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || pos + 4 > buf.length) throw broken()
    const len = buf.readUInt16BE(pos + 2)
    if (len < 2 || pos + 2 + len > buf.length) throw broken()
    const seg = buf.subarray(pos, pos + 2 + len)
    pos += 2 + len
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && !SOF.has(marker)) throw reject('IMAGE_UNSUPPORTED', 'Jenis JPEG ini tidak didukung. Simpan ulang sebagai JPEG biasa atau PNG.')
    if (SOF.has(marker)) {
      if (size || len < 8) throw broken()
      const components = seg[9]
      if (![1, 3, 4].includes(components) || len !== 8 + 3 * components) throw broken()
      size = { height: seg.readUInt16BE(5), width: seg.readUInt16BE(7) }
      checkSize(size.width, size.height)
    }
    const jfif = marker === 0xe0 && seg.toString('latin1', 4, 9) === 'JFIF\0' && len === 16 // tanpa gambar mini tertanam
    const adobe = marker === 0xee && seg.toString('latin1', 4, 9) === 'Adobe' && len === 14
    if (marker === 0xe1) { const o = exifOrientation(seg); if (o && o !== 1) warnings.push('Orientasi dari data kamera dibuang. Periksa apakah gambar tampil tegak.') }
    if (KEEP_SEGMENT.has(marker) || jfif || adobe) keep.push(seg)
    if (marker === 0xda) {
      if (!size) throw broken()
      scans++
      let i = pos
      for (;;) {
        i = buf.indexOf(0xff, i)
        if (i < 0 || i + 1 >= buf.length) throw broken()
        const next = buf[i + 1]
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) i += 2
        else if (next === 0xff) i += 1
        else break
      }
      if (i === pos) throw broken()
      keep.push(buf.subarray(pos, i))
      pos = i
    }
  }
  if (!size || !scans) throw broken()
  keep.push(Buffer.from([0xff, 0xd9]))
  return { mime: 'image/jpeg', ext: 'jpg', width: size.width, height: size.height, data: Buffer.concat(keep), warnings: [...new Set(warnings)] }
}

function sanitizeImage(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw reject('EMPTY', 'Berkas kosong')
  if (buffer.length > LIMITS.maxBytes) throw new AppError('PAYLOAD_TOO_LARGE', 'Gambar maksimal 5 MB')
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(PNG_SIG)) return png(buffer)
  if (buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return jpeg(buffer)
  throw reject('TYPE_REJECTED', 'Hanya gambar PNG dan JPEG yang diterima (bukan SVG, GIF, atau format lain)')
}

module.exports = { sanitizeImage, IMAGE_LIMITS: LIMITS }
