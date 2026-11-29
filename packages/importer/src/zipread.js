'use strict'
const zlib = require('node:zlib')
const { AppError } = require('@publication-prepare/core')

// Pembaca ZIP KETAT untuk berkas tak tepercaya (docx, arsip template). Tidak mengekstrak ke disk, tidak mengeksekusi apa pun.
// Batas: ukuran arsip, jumlah entri, ukuran terurai per entri dan total, rasio kompresi (anti zip bomb), nama entri (tanpa path
// traversal), tanpa enkripsi/ZIP64, metode hanya STORE/DEFLATE, rentang data tidak boleh tumpang tindih, ukuran dan CRC harus cocok.
const DEFAULT_LIMITS = Object.freeze({
  maxArchiveBytes: 15 * 1024 * 1024, // D16-05: draf Word nyata sering memuat gambar; batas terurai/rasio/waktu di bawah tetap menjaga
  maxEntries: 2000,
  maxEntryBytes: 20 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  maxRatio: 120, // rasio terurai/terkompresi
  ratioFloorBytes: 1024 * 1024 // rasio hanya dinilai di atas ukuran ini (berkas XML kecil wajar berasio tinggi)
})

const reject = (code, message) => new AppError('VALIDATION_ERROR', message, { details: { code } })

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function safeName(name) {
  if (!name || name.length > 300 || name.includes('\u0000') || name.includes('\\')) return false
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return false
  const parts = name.split('/')
  if (name.endsWith('/')) parts.pop()
  return parts.every((p) => p !== '' && p !== '.' && p !== '..')
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 65535)
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i
  }
  return -1
}

// Mengembalikan [{ name, data: Buffer }] (entri direktori dilewati). Melempar AppError VALIDATION_ERROR dengan details.code.
function readZip(buf, limits = {}) {
  const L = { ...DEFAULT_LIMITS, ...limits }
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw reject('ZIP_INVALID', 'Berkas bukan arsip yang valid')
  if (buf.length > L.maxArchiveBytes) throw new AppError('PAYLOAD_TOO_LARGE', `Berkas maksimal ${Math.round(L.maxArchiveBytes / 1024 / 1024)} MB`)
  if (buf.readUInt32LE(0) !== 0x04034b50) throw reject('ZIP_INVALID', 'Berkas bukan arsip yang valid')
  const e = findEocd(buf)
  if (e < 0) throw reject('ZIP_INVALID', 'Arsip rusak (penutup tidak ditemukan)')
  const disk = buf.readUInt16LE(e + 4)
  const count = buf.readUInt16LE(e + 10)
  const cdSize = buf.readUInt32LE(e + 12)
  const cdOffset = buf.readUInt32LE(e + 16)
  if (disk !== 0 || count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) throw reject('ZIP_UNSUPPORTED', 'Format arsip tidak didukung (ZIP64 atau multi-disk)')
  if (count > L.maxEntries) throw reject('ZIP_TOO_MANY_ENTRIES', 'Arsip memuat terlalu banyak entri')
  if (cdOffset + cdSize > e) throw reject('ZIP_INVALID', 'Arsip rusak (direktori di luar batas)')

  const entries = []
  const names = new Set()
  let p = cdOffset
  let total = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw reject('ZIP_INVALID', 'Arsip rusak (entri direktori)')
    const flags = buf.readUInt16LE(p + 8)
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const csize = buf.readUInt32LE(p + 20)
    const usize = buf.readUInt32LE(p + 24)
    const nlen = buf.readUInt16LE(p + 28)
    const xlen = buf.readUInt16LE(p + 30)
    const clen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8')
    p += 46 + nlen + xlen + clen
    if (flags & 0x1) throw reject('ZIP_ENCRYPTED', 'Arsip terenkripsi tidak didukung')
    if (!safeName(name)) throw reject('ZIP_BAD_NAME', 'Arsip memuat nama entri yang tidak aman')
    if (names.has(name.toLowerCase())) throw reject('ZIP_DUPLICATE', 'Arsip memuat entri ganda')
    names.add(name.toLowerCase())
    if (csize === 0xffffffff || usize === 0xffffffff || local === 0xffffffff) throw reject('ZIP_UNSUPPORTED', 'Format arsip tidak didukung (ZIP64)')
    if (name.endsWith('/')) continue
    if (method !== 0 && method !== 8) throw reject('ZIP_UNSUPPORTED', 'Metode kompresi tidak didukung')
    if (usize > L.maxEntryBytes) throw reject('ZIP_BOMB', 'Isi arsip terlalu besar setelah diurai')
    total += usize
    if (total > L.maxTotalBytes) throw reject('ZIP_BOMB', 'Isi arsip terlalu besar setelah diurai')
    if (usize > L.ratioFloorBytes && (csize === 0 || usize / csize > L.maxRatio)) throw reject('ZIP_BOMB', 'Rasio kompresi arsip mencurigakan')
    entries.push({ name, method, crc, csize, usize, local })
  }
  if (total > L.ratioFloorBytes && total / Math.max(1, buf.length) > L.maxRatio) throw reject('ZIP_BOMB', 'Rasio kompresi arsip mencurigakan')

  // Lokasi data: header lokal harus konsisten, dan rentang antar entri tidak boleh tumpang tindih (bom berlapis).
  for (const x of entries) {
    if (x.local + 30 > cdOffset || buf.readUInt32LE(x.local) !== 0x04034b50) throw reject('ZIP_INVALID', 'Arsip rusak (header lokal)')
    const nlen = buf.readUInt16LE(x.local + 26)
    const xlen = buf.readUInt16LE(x.local + 28)
    if (buf.subarray(x.local + 30, x.local + 30 + nlen).toString('utf8') !== x.name) throw reject('ZIP_INVALID', 'Arsip rusak (nama entri tidak konsisten)')
    x.start = x.local + 30 + nlen + xlen
    x.end = x.start + x.csize
    if (x.end > cdOffset) throw reject('ZIP_INVALID', 'Arsip rusak (data di luar batas)')
  }
  const sorted = [...entries].sort((a, b) => a.local - b.local)
  for (let i = 1; i < sorted.length; i++) if (sorted[i].local < sorted[i - 1].end) throw reject('ZIP_OVERLAP', 'Arsip memuat data tumpang tindih')

  return entries.map((x) => {
    const raw = buf.subarray(x.start, x.end)
    let data
    if (x.method === 0) data = Buffer.from(raw)
    else {
      try {
        data = zlib.inflateRawSync(raw, { maxOutputLength: x.usize + 1 })
      } catch {
        throw reject('ZIP_BOMB', 'Isi arsip tidak dapat diurai atau melebihi ukuran yang dinyatakan')
      }
    }
    if (data.length !== x.usize || crc32(data) !== x.crc) throw reject('ZIP_INVALID', 'Arsip rusak (ukuran atau checksum tidak cocok)')
    return { name: x.name, data }
  })
}

module.exports = { readZip, safeName, crc32, DEFAULT_LIMITS }
