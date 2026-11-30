'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { fillTemplate, buildExportPackage, readZip } = require('../index')

const TPL = [
  '\\documentclass[conference]{IEEEtran}', '\\usepackage{cite}', '% \\begin{document} komentar', '\\begin{document}', '\\title{Judul Contoh Template}', '\\author{Nama Contoh}', '\\maketitle',
  '\\begin{abstract}', 'CONTOH ABSTRAK TEMPLATE', '\\end{abstract}', '\\section{Contoh}', 'CONTOH ISI TEMPLATE', '\\bibliographystyle{IEEEtran}', '\\bibliography{contohrefs}', '\\end{document}'
].join('\n')
const MD = { format: 'markdown', source: '# Judul Asli & Baru\n\n## Abstract\nAbstrak asli 50% data.\n\n## Introduction\nIsi asli \\cite{kunci2020}.\n\n## References\n[1] x\n' }

test('naskah mengisi template: preambul dipertahankan, contoh dibuang, pustaka diarahkan ke references.bib', () => {
  const r = fillTemplate({ files: [{ name: 'gaya.sty', text: 'x' }, { name: 'utama.tex', text: TPL }], version: MD })
  assert.equal(r.main, 'utama.tex')
  assert.match(r.tex, /^\\documentclass\[conference\]\{IEEEtran\}/)
  assert.ok(r.tex.includes('\\title{Judul Asli \\& Baru}') && r.tex.includes('Abstrak asli 50\\% data.') && r.tex.includes('\\section{Introduction}') && r.tex.includes('\\bibliography{references}') && r.tex.includes('\\bibliographystyle{IEEEtran}'))
  assert.ok(!/CONTOH ABSTRAK|CONTOH ISI|contohrefs|Judul Contoh Template/.test(r.tex), r.tex)
  assert.equal((r.tex.match(/\\begin\{document\}/g) || []).length, 2) // satu di komentar template, satu asli
  assert.equal((r.tex.match(/\\end\{document\}/g) || []).length, 1)
  assert.ok(r.tex.includes('\\author{Nama Contoh}'))
  assert.ok(r.warnings.some((w) => /blok penulis/.test(w)))
})

test('naskah LaTeX, daftar pustaka contoh thebibliography dibuang, graphicx ditambahkan, template tanpa penanda', () => {
  const tpl = '\\documentclass{article}\n\\begin{document}\n\\maketitle\n\\section{X}\nCONTOH\n\\begin{thebibliography}{9}\n\\bibitem{a} REFERENSI KARANGAN\n\\end{thebibliography}\n\\end{document}\n'
  const ms = { format: 'latex', source: '\\documentclass{report}\n\\title{Asli}\n\\begin{document}\n\\maketitle\n\\begin{abstract}A\\end{abstract}\n\\section{Hasil}\n\\includegraphics{figures/a.png}\n\\bibliography{lama}\n\\end{document}\n' }
  const r = fillTemplate({ files: [{ name: 'm.tex', text: tpl }], version: ms })
  assert.ok(!/REFERENSI KARANGAN|CONTOH|lama|documentclass\{report\}/.test(r.tex), r.tex)
  assert.ok(r.tex.includes('\\usepackage{graphicx}\n\\begin{document}') && r.tex.includes('\\bibliography{references}') && r.tex.includes('\\section{Hasil}'))
  const bare = fillTemplate({ files: [{ name: 'm.tex', text: '\\documentclass{article}\n\\begin{document}\nTEKS CONTOH\n\\end{document}' }], version: MD })
  assert.ok(!bare.tex.includes('TEKS CONTOH') && bare.tex.includes('Isi asli') && bare.tex.includes('\\bibliography{references}'))
  assert.equal(fillTemplate({ files: [{ name: 'a.sty', text: 'x' }, { name: 'b.tex', text: 'tanpa dokumen' }], version: MD }), null)
})

test('masukan jahat selesai cepat', () => {
  const tpl = `\\documentclass{article}\n\\begin{document}\n${'\\title{'.repeat(5000)}\n${'{'.repeat(50000)}\n${'\\begin{abstract}'.repeat(3000)}\n\\end{document}`
  const start = Date.now()
  fillTemplate({ files: [{ name: 'a.tex', text: tpl }], version: { format: 'latex', source: tpl } })
  console.log(`UKUR template isi: ${Math.round(tpl.length / 1024)} KB ${Date.now() - start} ms`)
  assert.ok(Date.now() - start < 3000)
})

test('paket ekspor: template dipakai sebagai main.tex, berkas gaya disertakan, nama bentrok dilewati', () => {
  const template = { name: 't.zip', files: [{ name: 'utama.tex', text: TPL }, { name: 'gaya/jurnal.cls', text: 'KELAS' }, { name: 'references.bib', text: 'PALSU' }, { name: 'main.tex', text: 'PALSU' }] }
  const base = { project: { title: 'P' }, version: { number: 1, ...MD }, references: [] }
  const out = buildExportPackage({ ...base, template })
  const files = readZip(out.zip)
  const get = (n) => files.find((f) => f.name === n)?.data.toString()
  assert.ok(get('main.tex').includes('IEEEtran') && get('main.tex').includes('Isi asli'))
  assert.equal(get('gaya/jurnal.cls'), 'KELAS')
  assert.ok(!files.some((f) => f.data.toString() === 'PALSU'))
  assert.equal(files.filter((f) => f.name === 'main.tex').length, 1)
  assert.equal(out.manifest.template, 't.zip')
  assert.ok(out.warnings.some((w) => /dilewati/.test(w)))
  assert.throws(() => buildExportPackage({ ...base, template: { name: 'x', files: [{ name: 'a.sty', text: 'x' }] } }), /TEMPLATE_NO_DOCUMENT/)
  const plain = buildExportPackage(base)
  assert.equal(plain.manifest.template, undefined)
})
