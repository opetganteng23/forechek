'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const { convertDocx, readZip, guardDocx, importDocx, toMarkdown, parseHtml } = require('../index')
const { rawZip, makeDocx, documentXml, para, run, table, TYPES } = require('./fixtures')

const err = async (fn) => { try { await fn(); return null } catch (e) { return e } }
const codeOf = async (fn) => { const e = await err(fn); return e && (e.details?.code || e.code) }

const lorem = (n) => Array.from({ length: n }, (_, i) => `kata${i % 97}`).join(' ')

const body = [
  para('Judul Contoh Penelitian', { style: 'Title' }),
  para('Abstrak', { style: 'Heading1' }),
  para(`Ringkasan penelitian contoh ${lorem(40)}.`),
  para('Kata kunci: satu, dua, tiga'),
  para('Pendahuluan', { style: 'Heading1' }),
  para(null, { raw: `${run('Teks lama ')}<w:ins w:id="1" w:author="x"><w:r><w:t xml:space="preserve">disisipkan </w:t></w:r></w:ins><w:del w:id="2" w:author="x"><w:r><w:delText>DIHAPUS</w:delText></w:r></w:del>${run('akhir kalimat.')}` }),
  para(null, { raw: `${run('Sitasi ')}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ADDIN ZOTERO_ITEM CSL_CITATION {"citationItems":[]} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>(Smith, 2020)</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>` }),
  para(null, { raw: `${run('Persamaan ')}<m:oMath><m:r><m:t>x=1</m:t></m:r></m:oMath>` }),
  para('Metode', { style: 'Heading2' }),
  table([['Variabel', 'Nilai'], ['A', '1']]),
  para(null, { raw: '<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId9"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>' }),
  para('Daftar Pustaka', { style: 'Heading1' }),
  para('[1] Smith, J. (2020). Judul artikel contoh. Jurnal Contoh.'),
  para('[2] Lee, K. (2019). Artikel lain. Jurnal Lain.'),
  '<w:sectPr><w:cols w:num="2"/></w:sectPr>'
].join('')

const withImage = { docRels: '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>', extra: [{ name: 'word/media/image1.png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47]) }] }

test('alur normal: judul, heading bergaya, tabel, versi akhir perubahan terlacak, daftar hal yang tidak terbawa', async () => {
  const r = await convertDocx(makeDocx(body, withImage), { filename: 'contoh.docx' })
  assert.match(r.markdown, /^# Judul Contoh Penelitian\n/)
  assert.match(r.markdown, /^## Abstrak$/m)
  assert.match(r.markdown, /^## Pendahuluan$/m)
  assert.match(r.markdown, /^### Metode$/m)
  assert.match(r.markdown, /\| Variabel \| Nilai \|\n\| --- \| --- \|\n\| A \| 1 \|/)
  assert.match(r.markdown, /disisipkan akhir kalimat/)
  assert.doesNotMatch(r.markdown, /DIHAPUS/)
  assert.match(r.markdown, /\(Smith, 2020\)/)
  const s = r.summary
  assert.equal(s.headingSource, 'style')
  assert.equal(s.tables, 1)
  assert.equal(s.images, 1)
  assert.equal(s.bibliographyEntries, 2)
  assert.deepEqual(s.keywords.map((k) => k.toLowerCase()), ['satu', 'dua', 'tiga'])
  assert.ok(s.abstractWords >= 40)
  const nc = s.notCarried.join(' ')
  for (const re of [/gambar belum disimpan/, /persamaan tidak terbaca/, /berkolom/, /perubahan terlacak.*versi akhir/, /Zotero/]) assert.match(nc, re)
  assert.ok(s.features.citationManagers.includes('Zotero'))
})

test('tanpa gaya Heading: heuristik tebal, penomoran, BAB, dan kata kunci umum', async () => {
  const b = [
    para('Sebuah Judul Singkat Tanpa Gaya'),
    para('Abstrak', { bold: true }),
    para(lorem(30) + '.'),
    para('1. Pendahuluan', { bold: true }),
    para('Teks pendahuluan yang cukup panjang dan diakhiri titik.'),
    para('BAB II METODE PENELITIAN'),
    para('Teks metode.'),
    para('1.1 Data', { bold: true }),
    para('Teks data.'),
    para('Kesimpulan'),
    para('Ini penutup.'),
    para('Paragraf tebal panjang yang bukan judul karena panjangnya jauh melebihi batas baris pendek untuk sebuah judul bagian.', { bold: true })
  ].join('')
  const r = await convertDocx(makeDocx(b), { filename: 'a.docx' })
  assert.equal(r.summary.headingSource, 'heuristic')
  assert.match(r.markdown, /^## 1\. Pendahuluan$/m)
  assert.match(r.markdown, /^## BAB II METODE PENELITIAN$/m)
  assert.match(r.markdown, /^### 1\.1 Data$/m)
  assert.match(r.markdown, /^## Kesimpulan$/m)
  assert.doesNotMatch(r.markdown, /^##.*Paragraf tebal panjang/m)
})

test('penolakan jenis berkas: .doc, .docm, berkas OLE, bukan zip, zip tanpa dokumen, makro', async () => {
  const ok = makeDocx(para('x'))
  assert.equal(await codeOf(() => convertDocx(ok, { filename: 'a.doc' })), 'TYPE_REJECTED')
  assert.equal(await codeOf(() => convertDocx(ok, { filename: 'a.docm' })), 'TYPE_REJECTED')
  assert.equal(await codeOf(() => convertDocx(ok, { filename: 'a.zip' })), 'TYPE_REJECTED')
  const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600)])
  assert.equal(await codeOf(() => convertDocx(ole, { filename: 'a.docx' })), 'TYPE_REJECTED')
  assert.equal(await codeOf(() => convertDocx(Buffer.from('bukan zip sama sekali, hanya teks biasa panjang'), { filename: 'a.docx' })), 'ZIP_INVALID')
  assert.equal(await codeOf(() => convertDocx(rawZip([{ name: 'catatan.txt', data: 'x' }]), { filename: 'a.docx' })), 'NOT_DOCX')
  assert.equal(await codeOf(() => convertDocx(makeDocx(para('x'), { extra: [{ name: 'word/vbaProject.bin', data: 'xx' }] }), { filename: 'a.docx' })), 'MACRO')
  assert.equal(await codeOf(() => convertDocx(makeDocx(para('x'), { contentTypes: TYPES.replace('wordprocessingml.document.main+xml', 'wordprocessingml.document.macroEnabled.main+xml') }), { filename: 'a.docx' })), 'MACRO')
  const truncated = ok.subarray(0, ok.length - 40)
  assert.equal(await codeOf(() => convertDocx(truncated, { filename: 'a.docx' })), 'ZIP_INVALID')
})

test('anti zip bomb: entri terlalu besar, rasio mencurigakan, ukuran dinyatakan palsu, tumpang tindih, terlalu banyak entri, terenkripsi', async () => {
  const big = Buffer.alloc(30 * 1024 * 1024)
  assert.equal(await codeOf(() => readZip(rawZip([{ name: 'a', data: big }]))), 'ZIP_BOMB')
  assert.equal(await codeOf(() => readZip(rawZip([{ name: 'a', data: Buffer.alloc(8 * 1024 * 1024) }]))), 'ZIP_BOMB')
  assert.equal(await codeOf(() => readZip(rawZip([{ name: 'a', data: Buffer.alloc(8 * 1024 * 1024), usize: 100 }]))), 'ZIP_BOMB')
  assert.equal(await codeOf(() => readZip(rawZip([{ name: 'a', data: 'halo halo' }, { name: 'b', data: 'halo halo', sameOffsetAs: 0, localName: 'a' }]))), 'ZIP_INVALID')
  assert.equal(await codeOf(() => readZip(rawZip(Array.from({ length: 2001 }, (_, i) => ({ name: `f${i}`, data: '' }))))), 'ZIP_TOO_MANY_ENTRIES')
  assert.equal(await codeOf(() => readZip(rawZip([{ name: 'a', data: 'x', flags: 1 }]))), 'ZIP_ENCRYPTED')
  assert.equal(await codeOf(() => readZip(rawZip([{ name: 'a', data: 'isi', crc: 123 }]))), 'ZIP_INVALID')
  assert.equal(await codeOf(() => readZip(Buffer.alloc(16 * 1024 * 1024, 0x41))), 'PAYLOAD_TOO_LARGE') // batas 15 MB (D16-05)
  assert.equal(await codeOf(() => readZip(rawZip([{ name: 'a', data: 'x' }, { name: 'A', data: 'y' }]))), 'ZIP_DUPLICATE')
})

test('path traversal dan nama entri tidak aman ditolak', async () => {
  for (const name of ['../evil.xml', 'word/../../evil', '/etc/passwd', 'C:/windows/x', 'a\\b', 'word//x', 'x\u0000y']) {
    assert.equal(await codeOf(() => readZip(rawZip([{ name, data: 'x' }]))), 'ZIP_BAD_NAME', name)
  }
})

test('XXE: DTD/entitas dan pengodean UTF-16 ditolak', async () => {
  const dtd = '<?xml version="1.0"?><!DOCTYPE w [<!ENTITY x SYSTEM "file:///etc/passwd">]>' + documentXml(para('&x;')).replace(/^<\?xml[^>]*>/, '')
  assert.equal(await codeOf(() => convertDocx(makeDocx('', { documentRaw: dtd }), { filename: 'a.docx' })), 'XML_DTD')
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(documentXml(para('x')), 'utf16le')])
  assert.equal(await codeOf(() => convertDocx(makeDocx('', { documentRaw: utf16 }), { filename: 'a.docx' })), 'XML_ENCODING')
  assert.equal(await codeOf(() => convertDocx(makeDocx(para('x'), { extra: [{ name: 'word/footnotes.xml', data: '<!ENTITY a "b">' }] }), { filename: 'a.docx' })), 'XML_DTD')
})

test('relasi eksternal dinetralkan dan tidak pernah diambil (server pengamat tidak menerima permintaan)', async () => {
  let hits = 0
  const srv = http.createServer((q, s) => { hits++; s.end('x') })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${srv.address().port}/gambar.png`
  const rels = `<Relationship Id="rIdX" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${url}" TargetMode="External"/><Relationship Id="rIdY" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="file:///etc/passwd" TargetMode="External"/>`
  const img = (id) => para(null, { raw: `<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:link="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` })
  const doc = makeDocx(para('Judul', { style: 'Title' }) + para('Teks.') + img('rIdX') + img('rIdY'), { docRels: rels })
  const g = guardDocx(doc, { filename: 'a.docx' })
  assert.equal(g.features.externalRelations, 2)
  assert.doesNotMatch(readZip(g.buffer).find((e) => e.name.endsWith('document.xml.rels')).data.toString(), /127\.0\.0\.1|etc\/passwd/)
  const r = await convertDocx(doc, { filename: 'a.docx' })
  await new Promise((res) => setTimeout(res, 300))
  srv.close()
  assert.equal(hits, 0)
  assert.doesNotMatch(r.markdown, /passwd|127\.0\.0\.1/)
})

test('gambar yang menunjuk relasi hilang: gagal terkendali (bukan galat internal)', async () => {
  const img = para(null, { raw: '<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rIdHilang"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>' })
  assert.equal(await codeOf(() => convertDocx(makeDocx(para('x') + img), { filename: 'a.docx' })), 'CONVERT_FAILED')
})

test('dokumen kosong ditolak dengan kode EMPTY', async () => {
  assert.equal(await codeOf(() => convertDocx(makeDocx(para('')), { filename: 'a.docx' })), 'EMPTY')
})

test('worker: hasil sama, batas waktu menghentikan, galat diteruskan, pekerjaan serentak dibatasi', async () => {
  const doc = makeDocx(body, withImage)
  const r = await importDocx(doc, { filename: 'a.docx' })
  assert.match(r.markdown, /Judul Contoh Penelitian/)
  assert.equal((await err(() => importDocx(doc, { filename: 'a.docx', timeoutMs: 1 }))).details.code, 'PARSE_TIMEOUT')
  assert.equal((await err(() => importDocx(doc, { filename: 'a.docm' }))).details.code, 'TYPE_REJECTED')
  const all = await Promise.allSettled([1, 2, 3, 4].map(() => importDocx(doc, { filename: 'a.docx' })))
  assert.equal(all.filter((x) => x.status === 'fulfilled').length, 2)
  assert.ok(all.filter((x) => x.status === 'rejected').every((x) => x.reason.details.code === 'IMPORT_BUSY'))
  assert.match((await importDocx(doc, { filename: 'a.docx' })).markdown, /Pendahuluan/) // slot dilepas kembali
})

test('dokumen besar (setara ~200 halaman) selesai dalam anggaran waktu', { timeout: 60000 }, async () => {
  const paras = []
  for (let i = 0; i < 200; i++) {
    paras.push(para(`Bagian ${i + 1}`, { style: 'Heading2' }))
    for (let j = 0; j < 12; j++) paras.push(para(`Paragraf ${i}-${j} ${lorem(38)}.`))
  }
  const doc = makeDocx(paras.join(''))
  const t = process.hrtime.bigint()
  const r = await importDocx(doc, { filename: 'besar.docx', timeoutMs: 30000 })
  const ms = Number(process.hrtime.bigint() - t) / 1e6
  console.log(`UKUR docx ${Math.round(doc.length / 1024)} KB, ${r.summary.words} kata, ${r.markdown.length} karakter: ${Math.round(ms)} ms`)
  assert.ok(r.summary.words > 80000)
  assert.ok(ms < 20000, `terlalu lambat: ${ms} ms`)
})

test('parseHtml/toMarkdown: daftar, entitas, baris diawali # di-escape', () => {
  const md = toMarkdown(parseHtml('<p>Judul &amp; Hal</p><h1>Pendahuluan</h1><ul><li>satu</li><li>dua</li></ul><p># bukan judul</p>')).markdown
  assert.match(md, /^# Judul & Hal/)
  assert.match(md, /- satu\n- dua/)
  assert.match(md, /\\# bukan judul/)
})
