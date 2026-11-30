'use strict'
// Pembuat gambar uji SECARA PROGRAMATIK (tidak ada gambar nyata).
const zlib = require('node:zlib')
const { crc32 } = require('@publication-prepare/export/src/zip')

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}
function ihdr(width, height, depth = 8, color = 2, interlace = 0) {
  const d = Buffer.alloc(13)
  d.writeUInt32BE(width, 0); d.writeUInt32BE(height, 4); d[8] = depth; d[9] = color; d[12] = interlace
  return d
}
// PNG RGB 8 bit; raw dapat diganti untuk membuat berkas tidak konsisten.
function makePng(width = 800, height = 400, { extra = [], raw, depth = 8, color = 2, trailer = Buffer.alloc(0), headWidth, noise = false } = {}) {
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color]
  const row = 1 + Math.ceil((width * channels * depth) / 8)
  const pixels = raw || Buffer.alloc(row * height)
  if (!raw && noise) for (let y = 0; y < height; y++) require('node:crypto').randomFillSync(pixels, y * row + 1, row - 1)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr(headWidth || width, height, depth, color)), ...extra, chunk('IDAT', zlib.deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)), trailer])
}

function segment(marker, data) {
  const head = Buffer.from([0xff, marker, 0, 0])
  head.writeUInt16BE(data.length + 2, 2)
  return Buffer.concat([head, data])
}
// JPEG struktural (tabel dan data entropi tiruan; cukup untuk pemeriksaan struktur, bukan untuk ditampilkan).
function makeJpeg(width = 640, height = 480, { extra = [], trailer = Buffer.alloc(0), sof = 0xc0, eoi = true } = {}) {
  const frame = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0])
  frame.writeUInt16BE(height, 1); frame.writeUInt16BE(width, 3)
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')), ...extra,
    segment(0xdb, Buffer.alloc(65, 1)), segment(sof, frame), segment(0xc4, Buffer.alloc(20)), segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]), eoi ? Buffer.from([0xff, 0xd9]) : Buffer.alloc(0), trailer
  ])
}
function exifSegment(orientation, secret = 'PENULIS-RAHASIA') {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4)
  tiff.write('II', 0, 'latin1'); tiff.writeUInt16LE(42, 2); tiff.writeUInt32LE(8, 4); tiff.writeUInt16LE(1, 8)
  tiff.writeUInt16LE(0x0112, 10); tiff.writeUInt16LE(3, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt16LE(orientation, 18)
  return segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from(secret)]))
}

module.exports = { makePng, makeJpeg, chunk, segment, exifSegment }
