'use strict'
// Tes untuk temuan reviewer Tahap 9: relasi eksternal (atribut berkutip), hitungan persamaan, dan batas berkas 15 MB.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { convertDocx, readZip, guardDocx, neutralizeRels, analyzeDocument, importDocx, DEFAULT_LIMITS } = require('../index')
const { rawZip, makeDocx, para, run } = require('./fixtures')

const codeOf = async (fn) => { try { await fn(); return null } catch (e) { return e.details?.code || e.code } }
const T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink'
const wrap = (s) => `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${s}</Relationships>`

test('relasi eksternal: karakter ">" di Target, urutan atribut, spasi di sekitar "=", kutip tunggal, prefiks namespace', () => {
  const cases = {
    'lebih-dari di Target': `<Relationship Id="a" Type="${T}" Target="http://x.example/?>y" TargetMode="External"/>`,
    'TargetMode lebih dulu': `<Relationship TargetMode="External" Target="http://x.example/a>b" Id="a" Type="${T}"/>`,
    'spasi di sekitar =': `<Relationship Id = "a" Type = "${T}" Target = "http://x.example/>" TargetMode = "External" />`,
    'kutip tunggal': `<Relationship Id='a' Type='${T}' Target='http://x.example/?q="1">2' TargetMode='External'/>`,
    'baris baru antar atribut': `<Relationship\n Id="a"\n Type="${T}"\n Target="http://x.example/>"\n TargetMode="External"\n/>`,
    'prefiks namespace': `<pr:Relationship xmlns:pr="urn:x" Id="a" Type="${T}" Target="http://x.example/>" TargetMode="External"/>`,
    'entitas pada TargetMode': `<Relationship Id="a" Type="${T}" Target="http://x.example/>" TargetMode="Ex&#116;ernal"/>`,
    'tag tidak ditutup sendiri': `<Relationship Id="a" Type="${T}" Target="http://x.example/>" TargetMode="External"></Relationship>`
  }
  for (const [name, tag] of Object.entries(cases)) {
    const r = neutralizeRels(wrap(tag))
    assert.equal(r.external, 1, name)
    assert.doesNotMatch(r.xml, /x\.example/, name)
    assert.match(r.xml, /Target\s*=\s*"about:blank"/, name)
  }
})

test('banyak Relationship dalam satu berkas: hanya yang eksternal diubah dan dihitung tepat; TargetMode internal utuh', () => {
  const xml = wrap([
    '<Relationship Id="r1" Type="t" Target="styles.xml"/>',
    `<Relationship Id="r2" Type="${T}" Target="http://a.example/>1" TargetMode="External"/>`,
    '<Relationship Id="r3" Type="t" Target="media/gambar>.png" TargetMode="Internal"/>',
    `<Relationship Id="r4" Type="${T}" TargetMode='External' Target='file:///etc/passwd'/>`,
    '<!-- <Relationship Id="komentar" Target="http://k.example" TargetMode="External"/> -->',
    '<Relationship Id="r5" Type="t" Target="numbering.xml" />',
    `<Relationship Id="r6" Type="${T}" Target="//b.example/x" TargetMode="External"/>`
  ].join(''))
  const r = neutralizeRels(xml)
  assert.equal(r.external, 3)
  assert.doesNotMatch(r.xml, /a\.example|b\.example|passwd|k\.example/)
  assert.match(r.xml, /Target="styles\.xml"/)
  assert.match(r.xml, /Target="media\/gambar>\.png"/)
  assert.match(r.xml, /Target="numbering\.xml"/)
  assert.equal((r.xml.match(/about:blank/g) || []).length, 3)
})

test('relasi yang tidak dapat diurai utuh ditolak (gagal-tertutup)', async () => {
  for (const bad of [
    '<Relationship Id="a" Target=http://x.example TargetMode="External"/>',
    '<Relationship Id="a" Target="http://x.example" TargetMode="External"',
    '<Relationship Id="a" Target="a<b" TargetMode="External"/>',
    '<![CDATA[x]]><Relationship Id="a" Target="b"/>'
  ]) assert.equal(await codeOf(() => neutralizeRels(wrap(bad))), 'XML_MALFORMED', bad)
})

test('probe reviewer lewat jalur penuh: Target berisi ">" dinetralkan, dihitung, dan pesan "N tautan" akurat', async () => {
  const docRels = [1, 2].map((n) => `<Relationship Id="x${n}" Type="${T}" Target="http://x.example/?>y${n}" TargetMode="External"/>`).join('')
  const doc = makeDocx(para('Judul', { style: 'Title' }) + para('Teks biasa.'), { docRels })
  const g = guardDocx(doc, { filename: 'a.docx' })
  assert.equal(g.features.externalRelations, 2)
  assert.doesNotMatch(readZip(g.buffer).find((e) => e.name === 'word/_rels/document.xml.rels').data.toString(), /x\.example/)
  const r = await convertDocx(doc, { filename: 'a.docx' })
  assert.ok(r.summary.notCarried.some((n) => n.startsWith('2 tautan ke luar dinetralkan.')), r.summary.notCarried.join(' | '))
})

test('persamaan: <m:oMath> sebaris dan di dalam blok dihitung; pembungkus <m:oMathPara> tidak dihitung', async () => {
  const eq = '<m:oMath><m:r><m:t>x</m:t></m:r></m:oMath>'
  assert.equal(analyzeDocument(`<w:p>${eq}</w:p>`).equations, 1)
  assert.equal(analyzeDocument(`<m:oMathPara>${eq}${eq}</m:oMathPara>`).equations, 2)
  assert.equal(analyzeDocument(`<m:oMathPara><m:oMathParaPr/></m:oMathPara>`).equations, 0)
  assert.equal(analyzeDocument('<w:p><m:oMath/></w:p>').equations, 1)
  const doc = makeDocx(para(null, { raw: `${run('A ')}${eq}` }) + `<w:p><m:oMathPara>${eq}${eq}</m:oMathPara></w:p>`)
  const r = await convertDocx(doc, { filename: 'a.docx' })
  assert.ok(r.summary.notCarried.some((n) => n.startsWith('3 persamaan')), r.summary.notCarried.join(' | '))
})

// ---- batas 15 MB
const MB = 1024 * 1024
const bigDocx = (images, eachBytes) => {
  const rels = []
  const extra = []
  const body = [para('Judul Besar', { style: 'Title' }), para('Pendahuluan', { style: 'Heading1' }), para('Teks pendahuluan.')]
  for (let i = 0; i < images; i++) {
    rels.push(`<Relationship Id="img${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i}.png"/>`)
    extra.push({ name: `word/media/image${i}.png`, data: crypto.randomBytes(eachBytes), method: 0 })
    body.push(para(null, { raw: `<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="img${i}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` }))
  }
  return makeDocx(body.join(''), { docRels: rels.join(''), extra })
}

test('berkas mendekati 15 MB berisi media acak diterima dalam anggaran waktu; media tidak ikut diteruskan', { timeout: 90000 }, async () => {
  assert.equal(DEFAULT_LIMITS.maxArchiveBytes, 15 * MB)
  const doc = bigDocx(7, 2 * MB + 100_000)
  assert.ok(doc.length > 14.5 * MB && doc.length <= 15 * MB, `${doc.length}`)
  const g = guardDocx(doc, { filename: 'a.docx' })
  assert.ok(g.buffer.length < MB, `arsip rakitan ulang masih ${g.buffer.length} byte`)
  const t = process.hrtime.bigint()
  const r = await importDocx(doc, { filename: 'a.docx' })
  const ms = Number(process.hrtime.bigint() - t) / 1e6
  console.log(`UKUR 15MB: berkas ${(doc.length / MB).toFixed(2)} MB, 7 gambar, ${Math.round(ms)} ms (anggaran 20000 ms)`)
  assert.equal(r.summary.images, 7)
  assert.match(r.markdown, /## Pendahuluan/)
  assert.ok(ms < 10000, `${ms} ms`)
})

test('di atas 15 MB ditolak 413; zip bomb tetap ditolak pada batas baru', { timeout: 90000 }, async () => {
  assert.equal(await codeOf(() => importDocx(bigDocx(8, 2 * MB), { filename: 'a.docx' })), 'PAYLOAD_TOO_LARGE')
  const base = (extra) => rawZip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: '<w/>' }, ...extra])
  const bombs = {
    'satu entri 40 MB nol': base([{ name: 'word/media/a.bin', data: Buffer.alloc(40 * MB) }]),
    'entri 19 MB nol (rasio)': base([{ name: 'word/media/a.bin', data: Buffer.alloc(19 * MB) }]),
    'total melebihi 50 MB': base([0, 1, 2].map((i) => ({ name: `word/media/${i}.bin`, data: Buffer.alloc(18 * MB) }))),
    'ukuran dinyatakan palsu': base([{ name: 'word/media/a.bin', data: Buffer.alloc(30 * MB), usize: 1000 }])
  }
  for (const [name, zip] of Object.entries(bombs)) {
    assert.ok(zip.length <= 15 * MB, `${name} harus lolos batas ukuran agar diuji oleh batas terurai`)
    assert.equal(await codeOf(() => readZip(zip)), 'ZIP_BOMB', name)
    assert.equal(await codeOf(() => importDocx(zip, { filename: 'a.docx' })), 'ZIP_BOMB', `${name} (worker)`)
  }
})
