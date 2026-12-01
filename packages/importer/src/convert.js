'use strict'
const mammoth = require('mammoth')
const { AppError } = require('@publication-prepare/core')
const { parseManuscript, MAX_SOURCE_BYTES } = require('@publication-prepare/manuscript/src/parser')
const { guardDocx } = require('./docxGuard')
const { parseHtml, toMarkdown } = require('./htmlToMarkdown')

// Konversi DOCX (sudah dijaga) ke Markdown + ringkasan pratinjau. Dijalankan di worker (lihat worker.js).
// Gambar hanya dihitung (tidak dibaca/disimpan); akses berkas eksternal dimatikan; perubahan terlacak memakai versi akhir
// (mammoth memasukkan sisipan dan mengabaikan hapusan).
const TITLE_MARK = 'doc-title'
// Sintaks peta gaya pustaka mammoth (konfigurasi, tidak pernah tampil ke pengguna).
const STYLE_MAP = ["p[style-name='Title'] => h1.doc-title:fresh", "p[style-name='Judul'] => h1.doc-title:fresh"]

function notCarried(f) {
  const out = []
  if (f.images) out.push(`${f.images} gambar belum disimpan (hanya dihitung).`)
  if (f.equations) out.push(`${f.equations} persamaan tidak terbaca penuh. Periksa dan tulis ulang bila perlu.`)
  if (f.textBoxes) out.push(`${f.textBoxes} kotak teks tidak terbaca penuh.`)
  if (f.multiColumn) out.push('Tata letak berkolom tidak dipertahankan.')
  if (f.comments) out.push('Komentar di Word tidak dibawa.')
  if (f.footnotes) out.push('Catatan kaki dibawa sebagai teks biasa atau dapat hilang. Periksa kembali.')
  if (f.externalRelations) out.push(`${f.externalRelations} tautan ke luar dinetralkan. Teksnya tetap ada, alamatnya tidak dibawa.`)
  if (f.trackedChanges) out.push('Dokumen memuat perubahan terlacak. Yang dibawa adalah versi akhir.')
  if (f.citationManagers.length) out.push(`Sitasi dikelola ${f.citationManagers.join(', ')}: yang dibawa hanya teks tampilan sitasi, bukan data sumbernya. Periksa daftar pustaka.`)
  out.push('Gaya huruf, ukuran, dan tata letak halaman tidak dibawa.')
  return out
}

async function convertDocx(buffer, { filename = '', limits } = {}) {
  const guarded = guardDocx(buffer, { filename, limits })
  let result
  try {
    result = await mammoth.convertToHtml(
      { buffer: guarded.buffer },
      {
        externalFileAccess: false,
        convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
        styleMap: STYLE_MAP
      }
    )
  } catch (err) {
    throw new AppError('VALIDATION_ERROR', 'Dokumen tidak dapat dibaca. Simpan ulang sebagai .docx lalu coba lagi.', { details: { code: 'CONVERT_FAILED' }, cause: err })
  }
  let html = result.value
  if (Buffer.byteLength(html, 'utf8') > MAX_SOURCE_BYTES * 4) throw new AppError('PAYLOAD_TOO_LARGE', 'Isi dokumen terlalu panjang')
  // gaya Title ditandai dengan kelas; teruskan sebagai atribut isTitle
  const titles = []
  html = html.replace(new RegExp(`<h1 class="${TITLE_MARK}">([\\s\\S]*?)</h1>`, 'g'), (m, inner) => { titles.push(inner.replace(/<[^>]*(>|$)/g, (m, end) => (end ? '' : m))); return `<h1>${inner}</h1>` })
  const blocks = parseHtml(html)
  if (titles.length) {
    const i = blocks.findIndex((b) => b.type === 'heading' && b.level === 1)
    if (i >= 0) blocks[i].isTitle = true
  }
  const md = toMarkdown(blocks)
  if (!md.markdown.trim()) throw new AppError('VALIDATION_ERROR', 'Dokumen tidak memuat teks yang dapat dibaca', { details: { code: 'EMPTY' } })
  if (Buffer.byteLength(md.markdown, 'utf8') > MAX_SOURCE_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', `Isi dokumen melebihi batas naskah (${Math.round(MAX_SOURCE_BYTES / 1000)} KB teks)`)
  const parsed = parseManuscript(md.markdown, 'markdown')
  const refs = parsed.sections.find((s) => s.key === 'references')
  const bibliographyEntries = refs ? parsed.source.slice(refs.bodyStart, refs.end).split('\n').filter((l) => l.trim().length > 15).length : 0
  return {
    markdown: parsed.source,
    summary: {
      title: parsed.title,
      headingSource: md.headingSource,
      confidence: parsed.confidence,
      sections: parsed.sections.map((s) => ({ heading: s.heading, key: s.key, level: s.level, words: s.words })).slice(0, 100),
      words: parsed.stats.words,
      abstractWords: parsed.stats.abstractWords,
      keywords: parsed.keywords.slice(0, 30),
      bibliographyEntries,
      tables: guarded.features.tables,
      images: guarded.features.images,
      notCarried: notCarried(guarded.features),
      features: guarded.features,
      parserWarnings: parsed.warnings.slice(0, 20).map((w) => w.message)
    }
  }
}

module.exports = { convertDocx, notCarried }
