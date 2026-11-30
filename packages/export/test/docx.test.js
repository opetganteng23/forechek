'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { buildDocx, readZip } = require('../index')
const { convertDocx } = require('../../importer/index')
const { makePng } = require('../../figures/test/fixtures')

const ref = (citeKey, status = 'verified') => ({ citeKey, title: `Judul ${citeKey}`, authors: [{ family: 'Sari', given: 'A' }], year: 2020, venueName: 'Jurnal Uji', doi: '10.1000/x', verification: { status } })
const MD = [
  '# Judul & <Naskah>', '', '## Abstract', 'Abstrak **tebal** dan *miring* \\cite{sah2020}.', '', '## Metode', '- butir satu', '- butir dua [@sah2020; @belum2021]', '1. nomor', '',
  '| Model | Akurasi |', '|---|---|', '| A | 0,91 |', '', '![Alur kerja](figures/fig-alur.png)', '![x](figures/hilang.png)', '', '```', 'kode <x>', '```', '', '## References', '[1] REFERENSI KETIKAN PENULIS'
].join('\n')
const FIG = { fileName: 'fig-alur.png', label: 'fig:alur', caption: 'Alur', altText: 'Diagram "alur"', width: 800, height: 400, data: makePng(8, 4) }
const build = (over = {}) => buildDocx({ project: { title: 'P' }, version: { format: 'markdown', source: MD }, references: [ref('sah2020'), ref('belum2021', 'unverified'), ref('lain2019')], figures: [FIG, { ...FIG, fileName: 'fig-b.png', label: 'fig:b' }], ...over })
const part = (out, name) => readZip(out.docx).find((f) => f.name === name)?.data.toString()

test('docx: struktur, escape XML, gambar dengan teks alternatif, tabel, daftar', () => {
  const out = build()
  const names = readZip(out.docx).map((f) => f.name)
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/media/fig-alur.png', 'word/media/fig-b.png']) assert.ok(names.includes(n), n)
  const doc = part(out, 'word/document.xml')
  assert.ok(doc.includes('Judul &amp; &lt;Naskah&gt;') && doc.includes('descr="Diagram &quot;alur&quot;"') && doc.includes('<w:tbl>') && doc.includes('<w:numId w:val="2"/>') && doc.includes('kode &lt;x&gt;'))
  assert.ok(!doc.includes('<Naskah>'))
  assert.equal((doc.match(/<w:drawing>/g) || []).length, 2)
})

test('docx: sitasi hanya dari referensi terverifikasi; daftar ketikan tidak disalin; yang lain ditandai', () => {
  const out = build()
  const doc = part(out, 'word/document.xml')
  assert.ok(doc.includes('miring') && doc.includes('[1]') && doc.includes('[referensi belum terverifikasi]'))
  assert.ok(doc.includes('Judul sah2020') && !doc.includes('Judul belum2021') && !doc.includes('Judul lain2019') && !doc.includes('REFERENSI KETIKAN'))
  assert.equal(out.references, 1)
  const w = out.warnings.join(' | ')
  for (const re of [/belum2021/, /tidak disitasi/, /tidak disalin/, /hilang\.png/, /tidak dirujuk/]) assert.match(w, re)
  const none = build({ references: [] })
  assert.ok(!part(none, 'word/document.xml').includes('Daftar Pustaka'))
})

test('docx dapat dibaca kembali oleh pengimpor Word kami (judul, bagian, tabel)', async () => {
  const back = await convertDocx(build().docx, { filename: 'a.docx' })
  assert.match(back.markdown, /^# Judul & <Naskah>/)
  for (const s of ['## Abstract', '## Metode', 'butir satu', 'Akurasi', 'Daftar Pustaka']) assert.ok(back.markdown.includes(s), s)
  assert.equal(back.summary.images, 2)
})

test('docx dari LaTeX; karakter tidak sah dibuang; masukan besar selesai cepat', () => {
  const tex = '\\documentclass{article}\n\\title{Judul TeX}\n\\begin{document}\n\\maketitle\n\\begin{abstract}Abs 50\\% data\\end{abstract}\n\\section{Hasil}\n% komentar\n\\textbf{kuat} \\cite{sah2020}\n\\begin{itemize}\\item satu\\end{itemize}\n\\bibliography{x}\n\\end{document}'
  const out = build({ version: { format: 'latex', source: tex }, figures: [] })
  const doc = part(out, 'word/document.xml')
  assert.ok(doc.includes('Judul TeX') && doc.includes('Abs 50% data') && doc.includes('>Hasil<') && doc.includes('<w:b/>') && !doc.includes('komentar') && !doc.includes('\\'))
  const dirty = build({ version: { format: 'markdown', source: `# J\u0001\u000b\n\nteks \ud800 akhir` }, figures: [] })
  assert.ok(!/[\u0001\u000b\ud800]/.test(part(dirty, 'word/document.xml')))
  const big = `# J\n\n${'## B\nparagraf **a** *b* \\cite{sah2020} teks.\n\n'.repeat(18000)}`
  const start = Date.now()
  build({ version: { format: 'markdown', source: big.slice(0, 950000) }, figures: [] })
  console.log(`UKUR docx ekspor: ${Math.round(Math.min(big.length, 950000) / 1024)} KB ${Date.now() - start} ms`)
  assert.ok(Date.now() - start < 8000)
})
