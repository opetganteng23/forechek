'use strict'
// Pengunci regresi waktu: teks pengguna yang jahat tidak boleh membekukan server (ditemukan 2026-11-30: kuadratik sampai kubik).
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseManuscript } = require('@publication-prepare/manuscript')
const { runChecks } = require('../src/checks')
const { convertMarkdown, findPlaceholders, inspectLatex, citeKeysOf, imagesOf, validateTexStructure } = require('../../export/src/latex')
const { neutralizeRels } = require('../../importer/src/docxGuard')

const N = 100000
const rep = (s) => s.repeat(Math.ceil(N / s.length))
const within = (label, limit, fn) => {
  const start = Date.now()
  fn()
  const ms = Date.now() - start
  assert.ok(ms < limit, `${label}: ${ms} ms`)
}

test('judul dan abstrak berspasi panjang selesai cepat (parser, pemeriksaan, ekspor)', () => {
  for (const source of [`# a${' '.repeat(N)}x\n`, `## ${rep('# \t')}x\n`, `**Abstract${' '.repeat(N)}`, `Abstract ${rep('- ')}`]) {
    within(`parse ${source.slice(0, 12)}`, 3000, () => runChecks({ source, parse: parseManuscript(source, 'markdown') }))
    within(`ekspor ${source.slice(0, 12)}`, 3000, () => convertMarkdown(source))
  }
  within('baris isi berspasi', 3000, () => convertMarkdown(`a${' '.repeat(N)}x\n`))
})

test('perintah LaTeX tanpa penutup selesai cepat', () => {
  for (const unit of ['{', '\\cite[', '\\cite{', '\\begin{', '\\includegraphics[', '![', '\\usepackage[', '{{']) {
    const source = `## T\n${rep(unit)}\n`
    within(`parse latex ${unit}`, 3000, () => parseManuscript(source, 'latex'))
    within(`alat ekspor ${unit}`, 5000, () => { findPlaceholders(source); inspectLatex(source); citeKeysOf(source); imagesOf(source); validateTexStructure(source) })
  }
})

test('komentar XML tanpa penutup tidak melambat', () => {
  within('komentar', 2000, () => assert.throws(() => neutralizeRels('<!--'.repeat(N))))
})
