'use strict'
// XXE: DTD/ENTITY dan XML UTF-16 ditolak pada setiap entri yang diteruskan ke pengurai, apa pun nama dan ekstensinya.
// Media, objek tertanam, dan font (word/media, word/embeddings, word/fonts) dibuang sebelum diurai, sehingga tidak dipindai (D16-07).
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { errorBody } = require('@publication-prepare/core')
const { convertDocx, guardDocx, importDocx } = require('../index')
const { makeDocx, para } = require('./fixtures')
const { readZip } = require('../src/zipread')

const codeOf = async (fn) => { try { await fn(); return null } catch (e) { return e.details?.code || e.code } }
const docWith = (name, data) => makeDocx(para('Judul', { style: 'Title' }) + para('Teks.'), { extra: [{ name, data }] })

const NAMES = [
  'word/tambahan.xml', 'word/_rels/tambahan.xml.rels', 'word/gambar.vml', 'word/data.bin', 'word/tanpaekstensi', 'word/Campur.XmL',
  'CustomXml/Item1.XML', 'customXml/_rels/ITEM1.RELS', 'docProps/benda', 'lain/diluar.dat', 'word/medialain.svg', 'media/gambar.svg'
]
const DISCARDED = ['word/media/gambar.svg', 'word/media/sub/dalam.xml', 'word/media/_rels/x.rels', 'Word/Media/BESAR.SVG', 'word/embeddings/objek.BIN', 'word/fonts/huruf.odttf']
const DOCTYPE = '<?xml version="1.0"?><!DOCTYPE r SYSTEM "file:///etc/passwd"><r/>'
const ENTITY = '<?xml version="1.0"?><r><!ENTITY x SYSTEM "http://x.example/a">&x;</r>'
const MIXED = '<?xml version="1.0"?>\n<!DoCtYpE r [<!eNtItY a "b">]><r/>'

const utf16le = (s, bom = true) => Buffer.concat([bom ? Buffer.from([0xff, 0xfe]) : Buffer.alloc(0), Buffer.from(s, 'utf16le')])
const utf16be = (s, bom = true) => { const b = Buffer.from(s, 'utf16le').swap16(); return Buffer.concat([bom ? Buffer.from([0xfe, 0xff]) : Buffer.alloc(0), b]) }
const utf32le = (s) => { const b = Buffer.alloc(4 + s.length * 4); b.writeUInt32LE(0xfeff, 0); for (let i = 0; i < s.length; i++) b.writeUInt32LE(s.charCodeAt(i), 4 + i * 4); return b }

test('DOCTYPE, ENTITY, dan huruf campuran ditolak XML_DTD pada setiap jenis nama entri', async () => {
  for (const name of NAMES) {
    for (const [label, xml] of [['DOCTYPE', DOCTYPE], ['ENTITY', ENTITY], ['campuran', MIXED]]) {
      assert.equal(await codeOf(() => guardDocx(docWith(name, xml), { filename: 'a.docx' })), 'XML_DTD', `${name} ${label}`)
    }
  }
})

test('deklarasi di tengah berkas biner, sesudah spasi panjang, atau berjeda NUL tetap ditolak', async () => {
  const hidden = Buffer.concat([crypto.randomBytes(300000), Buffer.from('<!ENTITY z "q">'), crypto.randomBytes(1000)])
  const padded = Buffer.from(`${' '.repeat(100000)}<!DOCTYPE r>`)
  for (const [label, data] of [['di tengah biner', hidden], ['sesudah spasi', padded], ['UTF-8 dengan BOM', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(DOCTYPE)])]]) {
    assert.equal(await codeOf(() => guardDocx(docWith('word/data.bin', data), { filename: 'a.docx' })), 'XML_DTD', label)
  }
})

test('entri UTF-16 (LE/BE, dengan atau tanpa BOM) ditolak XML_ENCODING; UTF-32 ditolak', async () => {
  for (const name of ['word/tambahan.xml', 'word/tambahan.rels', 'word/gambar.vml', 'word/data.bin', 'word/tanpaekstensi', 'customXml/Item.XML']) {
    for (const [label, data] of [['LE BOM', utf16le(DOCTYPE)], ['BE BOM', utf16be(DOCTYPE)], ['LE tanpa BOM', utf16le(DOCTYPE, false)], ['BE tanpa BOM', utf16be(DOCTYPE, false)], ['LE tanpa DTD', utf16le('<?xml version="1.0"?><r/>')]]) {
      assert.equal(await codeOf(() => guardDocx(docWith(name, data), { filename: 'a.docx' })), 'XML_ENCODING', `${name} ${label}`)
    }
    assert.equal(await codeOf(() => guardDocx(docWith(name, utf32le(DOCTYPE)), { filename: 'a.docx' })), 'XML_DTD', `${name} UTF-32`)
  }
})

test('media, objek tertanam, dan font ber-DOCTYPE atau UTF-16 diterima, dan isinya tidak diteruskan ke pengurai', async () => {
  const svg = '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg/>'
  for (const name of DISCARDED) {
    for (const [label, data] of [['SVG DOCTYPE', Buffer.from(svg)], ['ENTITY', Buffer.from(ENTITY)], ['UTF-16', utf16le(DOCTYPE)]]) {
      const clean = readZip(guardDocx(docWith(name, data), { filename: 'a.docx' }).buffer)
      assert.equal(clean.find((x) => x.name === name).data.length, 0, `${name} ${label}: isi harus dibuang`)
    }
  }
  const r = await importDocx(docWith('word/media/gambar.svg', Buffer.from(svg)), { filename: 'a.docx' })
  assert.match(r.markdown, /Teks\./)
})

test('relasi yang menunjuk bagian utama ke berkas media ber-XXE: isinya tidak pernah diurai', async () => {
  const secret = 'RAHASIA-MEDIA-XXE'
  const evil = `<?xml version="1.0"?><!DOCTYPE w:document [<!ENTITY x "${secret}">]><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${secret}&x;</w:t></w:r></w:p></w:body></w:document>`
  const rootRels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/media/utama.xml"/></Relationships>'
  const doc = makeDocx(para('Teks asli.'), { extra: [{ name: 'word/media/utama.xml', data: evil }], rootRels })
  const out = await importDocx(doc, { filename: 'a.docx' }).then((r) => r.markdown, (e) => `ditolak ${e.details?.code || e.code}`)
  assert.equal(out, 'ditolak CONVERT_FAILED') // pengurai hanya melihat entri kosong
})

test('bagian yang diurai tetap ditolak walau arsip juga memuat media ber-DOCTYPE', async () => {
  const doc = makeDocx(para('Teks.'), { extra: [{ name: 'word/media/gambar.svg', data: DOCTYPE }, { name: 'word/footnotes.xml', data: DOCTYPE }] })
  assert.equal(await codeOf(() => guardDocx(doc, { filename: 'a.docx' })), 'XML_DTD')
})

test('penolakan berlaku lewat jalur worker dengan kode yang sama dan pesan yang jelas', async () => {
  const e = await importDocx(docWith('word/data.bin', DOCTYPE), { filename: 'a.docx' }).catch((x) => x)
  assert.equal(e.details.code, 'XML_DTD')
  assert.match(e.message, /deklarasi XML yang tidak diizinkan/)
  assert.equal(await codeOf(() => importDocx(docWith('word/x.vml', utf16le(DOCTYPE)), { filename: 'a.docx' })), 'XML_ENCODING')
})

test('nama entri terbawa untuk log server (juga lewat worker) tetapi tidak masuk respons API', async () => {
  const name = 'customXml/ENTRI-PENANDA-7f3a.xml'
  for (const [code, data] of [['XML_DTD', DOCTYPE], ['XML_ENCODING', utf16le(DOCTYPE)], ['XML_ENCODING', Buffer.from('<?xml version="1.0"?><r>\u0000</r>')]]) {
    const e = await importDocx(docWith(name, data), { filename: 'a.docx' }).catch((x) => x)
    assert.equal(e.details.code, code)
    assert.deepEqual(e.logFields, { entry: name })
    const response = JSON.stringify(errorBody(e, 'rid'))
    assert.ok(response.includes(code) && !response.includes('ENTRI-PENANDA'), response)
  }
  const long = await importDocx(docWith(`word/${'a'.repeat(250)}.xml`, DOCTYPE), { filename: 'a.docx' }).catch((x) => x)
  assert.equal(long.logFields.entry.length, 200)
})

test('tidak ada salah tolak: media biner acak, teks naskah yang menyebut DOCTYPE, dan BOM UTF-8 tanpa DTD diterima', async () => {
  const extra = [
    { name: 'word/media/acak.png', data: crypto.randomBytes(2 * 1024 * 1024), method: 0 },
    { name: 'word/media/awalan.bin', data: Buffer.concat([Buffer.from([0xff, 0xfe]), crypto.randomBytes(64).fill(0x41)]) },
    { name: 'docProps/app.xml', data: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('<?xml version="1.0"?><Properties/>')]) }
  ]
  const doc = makeDocx(para('Judul', { style: 'Title' }) + para('Dokumen ini membahas <!DOCTYPE html> dan <!ENTITY> sebagai teks biasa.'), { extra })
  const r = await convertDocx(doc, { filename: 'a.docx' })
  assert.match(r.markdown, /DOCTYPE html/)
})
