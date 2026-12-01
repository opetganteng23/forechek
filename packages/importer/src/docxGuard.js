'use strict'
const { AppError } = require('@publication-prepare/core')
const { createZip } = require('@publication-prepare/export')
const { readZip } = require('./zipread')
const { decode } = require('./htmlToMarkdown')
const { stripXmlComments } = require('./xml')
// Media dan objek tertanam tidak pernah dibaca saat konversi (gambar hanya dihitung). Isinya DIBUANG: arsip rakitan ulang memuat
// entri kosong, sehingga pengurai tidak pernah melihat isinya (sekalipun sebuah relasi menunjuk ke sana). Karena itu entri ini
// tidak dipindai DTD/UTF-16 (D16-07). Setiap entri lain diteruskan ke pengurai dan WAJIB dipindai.
const UNUSED_BINARY = /^word\/(media|embeddings|fonts)\//i

// Pemeriksaan keamanan DOCX (data tak tepercaya) sebelum konversi:
//   hanya .docx (struktur OOXML nyata); tolak .doc/OLE, .docm/makro; XML non-UTF-8 dan DTD/entitas (XXE) ditolak;
//   semua relasi eksternal dinetralkan (tidak pernah diambil); arsip dirakit ulang (STORE) hanya dari entri yang lolos.
const reject = (code, message) => new AppError('VALIDATION_ERROR', message, { details: { code } })
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])

// Deklarasi DTD/entitas pada byte mentah, tanpa bergantung pada nama atau ekstensi entri. Byte NUL di antara huruf diabaikan,
// sehingga bentuk UTF-16 dan UTF-32 juga tertangkap. Pola linear (satu lintasan).
const DTD_RE = /<\0*!\0*(?:D\0*O\0*C\0*T\0*Y\0*P\0*E|E\0*N\0*T\0*I\0*T\0*Y)/i
const XML_START = new Set([0x3c, 0x20, 0x09, 0x0a, 0x0d])

// Teks XML berpengodean UTF-16: BOM diikuti "<" atau spasi, atau pola "<\0" / "\0<" di awal.
function isUtf16Xml(d) {
  if (d.length < 2) return false
  if (d[0] === 0xff && d[1] === 0xfe) return d.length >= 4 && d[3] === 0 && XML_START.has(d[2])
  if (d[0] === 0xfe && d[1] === 0xff) return d.length >= 4 && d[2] === 0 && XML_START.has(d[3])
  return (d[0] === 0x3c && d[1] === 0) || (d[0] === 0 && d[1] === 0x3c)
}

// Nama entri hanya untuk log server: logFields tidak ikut ke respons API (errorBody hanya mengirim code, message, details).
const rejectEntry = (code, message, entry) => Object.assign(reject(code, message), { logFields: { entry: entry.name.slice(0, 200) } })
const badEncoding = (entry) => rejectEntry('XML_ENCODING', 'Berkas memuat XML dengan pengodean yang tidak didukung', entry)

// Diterapkan pada semua entri yang isinya diteruskan ke pengurai (mammoth mengikuti target relasi apa pun ekstensinya).
function assertNoXmlThreat(entry) {
  if (isUtf16Xml(entry.data)) throw badEncoding(entry)
  if (DTD_RE.test(entry.data.toString('latin1'))) throw rejectEntry('XML_DTD', 'Berkas memuat deklarasi XML yang tidak diizinkan', entry)
}

function decodeXml(entry) {
  assertNoXmlThreat(entry)
  const text = entry.data.toString('utf8')
  if (text.includes('\u0000')) throw badEncoding(entry)
  return text
}

// Satu elemen Relationship UTUH (boleh berprefiks namespace). Nilai atribut berkutip dicocokkan sebagai satu kesatuan, sehingga
// karakter ">" atau kutip jenis lain di dalam nilai tidak memotong tag. Pola linear: tiap ulangan diawali spasi lalu nama atribut.
const REL_TAG = /<(?:[A-Za-z_][\w.-]*:)?Relationship(?:\s+[^\s=/<>"']+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?>/g
const REL_OPEN = /<(?:[A-Za-z_][\w.-]*:)?Relationship(?=[\s/>])/g
const ATTR = /(?<![^\s=/<>"'])([^\s=/<>"']+)(\s*=\s*)("[^"]*"|'[^']*')/g

// Relasi eksternal: Target diganti "about:blank" (teks tautan tetap ada; tidak ada yang diambil). Gagal-tertutup: bila ada
// elemen Relationship yang tidak dapat diurai utuh, berkas ditolak (tidak ada relasi yang boleh lolos tanpa diperiksa).
function neutralizeRels(xml) {
  const text = stripXmlComments(xml) // komentar tidak memuat relasi; dibuang agar tidak mengacaukan hitungan
  if (text.includes('<![CDATA[') || text.includes('<!--')) throw reject('XML_MALFORMED', 'Berkas memuat struktur XML yang tidak dapat diperiksa')
  let external = 0
  let parsed = 0
  const out = text.replace(REL_TAG, (tag) => {
    parsed++
    const attrs = [...tag.matchAll(ATTR)]
    // nilai didekode dulu: "Ex&#116;ernal" dibaca pengurai XML sebagai "External"
    const isExternal = attrs.some((a) => a[1] === 'TargetMode' && decode(a[3].slice(1, -1)).trim().toLowerCase() === 'external')
    if (!isExternal) return tag
    external++
    return tag.replace(ATTR, (full, name, eq) => (name === 'Target' ? `Target${eq}"about:blank"` : full))
  })
  if (parsed !== (text.match(REL_OPEN) || []).length) throw reject('XML_MALFORMED', 'Berkas memuat relasi yang tidak dapat diperiksa')
  return { xml: out, external }
}

const count = (s, re) => (s.match(re) || []).length

function analyzeDocument(xml, settings) {
  const instr = [...xml.matchAll(/<w:instrText\b[^<>]*>([^<]*)<\/w:instrText>/g)].map((m) => m[1]).join('') + [...xml.matchAll(/<w:fldSimple\b[^<>]*w:instr="([^"]*)"/g)].map((m) => m[1]).join(' ')
  const managers = []
  if (/ADDIN\s+ZOTERO_ITEM|ADDIN\s+ZOTERO_BIBL/i.test(instr)) managers.push('Zotero')
  if (/ADDIN\s+CSL_CITATION|Mendeley/i.test(instr) || /MENDELEY_CITATION/i.test(xml)) managers.push(/MENDELEY/i.test(instr + xml) ? 'Mendeley' : 'Mendeley atau pengelola CSL')
  if (/ADDIN\s+EN\.CITE|ADDIN\s+EN\.REFLIST/i.test(instr)) managers.push('EndNote')
  return {
    images: count(xml, /<a:blip\b|<v:imagedata\b/g),
    // jumlah elemen <m:oMath>, baik sebaris maupun di dalam blok <m:oMathPara> (pembungkus blok sendiri tidak dihitung)
    equations: count(xml, /<m:oMath(?=[\s/>])/g),
    textBoxes: count(xml, /<w:txbxContent\b/g),
    multiColumn: /<w:cols\b[^<>]*w:num="([2-9]|\d{2,})"/.test(xml),
    tables: count(xml, /<w:tbl>|<w:tbl\s/g),
    trackedChanges: /<w:ins\b|<w:del\b|<w:moveFrom\b|<w:moveTo\b/.test(xml),
    comments: /<w:commentReference\b/.test(xml),
    footnotes: /<w:footnoteReference\b/.test(xml),
    citationManagers: [...new Set(managers)],
    hasSettings: Boolean(settings)
  }
}

// buffer -> { buffer: arsip bersih, features }
function guardDocx(buffer, { filename = '', limits } = {}) {
  if (/\.(docm|dotm|dot|doc)$/i.test(filename)) throw reject('TYPE_REJECTED', 'Hanya berkas .docx yang didukung (bukan .doc, .docm, atau templat bermakro)')
  if (filename && !/\.docx$/i.test(filename)) throw reject('TYPE_REJECTED', 'Hanya berkas .docx yang didukung')
  if (Buffer.isBuffer(buffer) && buffer.length >= 8 && buffer.subarray(0, 8).equals(OLE)) throw reject('TYPE_REJECTED', 'Berkas ini format Word lama (.doc) atau terenkripsi. Simpan ulang sebagai .docx tanpa kata sandi.')
  const entries = readZip(buffer, limits)
  for (const x of entries) if (!UNUSED_BINARY.test(x.name)) assertNoXmlThreat(x)
  const byName = new Map(entries.map((x) => [x.name, x]))
  if (!byName.has('[Content_Types].xml') || !byName.has('word/document.xml')) throw reject('NOT_DOCX', 'Berkas bukan dokumen Word (.docx) yang valid')
  if (entries.some((x) => /(^|\/)(vbaProject\.bin|vbaData\.xml)$/i.test(x.name) || /\.(exe|dll|bat|cmd|vbs|js|jar)$/i.test(x.name))) throw reject('MACRO', 'Dokumen memuat makro atau berkas yang dapat dieksekusi. Simpan ulang tanpa makro.')
  const types = decodeXml(byName.get('[Content_Types].xml'))
  if (/macroEnabled|vnd\.ms-office\.vbaProject/i.test(types)) throw reject('MACRO', 'Dokumen berjenis bermakro tidak didukung. Simpan ulang sebagai .docx.')

  let externalRelations = 0
  const clean = []
  for (const x of entries) {
    if (UNUSED_BINARY.test(x.name)) clean.push({ name: x.name, data: Buffer.alloc(0) })
    else if (/\.(xml|rels)$/i.test(x.name)) {
      let text = decodeXml(x)
      if (/\.rels$/i.test(x.name)) {
        const r = neutralizeRels(text)
        text = r.xml
        externalRelations += r.external
      }
      clean.push({ name: x.name, data: Buffer.from(text, 'utf8') })
    } else clean.push({ name: x.name, data: x.data })
  }
  const doc = decodeXml(byName.get('word/document.xml'))
  const features = { ...analyzeDocument(doc, byName.get('word/settings.xml')), externalRelations }
  delete features.hasSettings
  return { buffer: createZip(clean), features }
}

module.exports = { guardDocx, neutralizeRels, analyzeDocument }
