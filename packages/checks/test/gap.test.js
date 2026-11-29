'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { parseManuscript } = require('@publication-prepare/manuscript')
const { analyzeGaps, splitEntries, parseEntry, findDuplicates } = require('../index')

const lorem = (n) => Array.from({ length: n }, (_, i) => `kata${i % 71}`).join(' ')
const doc = (extra = {}) => `# Judul Contoh

## Abstrak
${extra.abstract ?? lorem(120)}

Kata kunci: satu, dua, tiga

## Pendahuluan
${extra.intro ?? lorem(200)} Studi terdahulu [1] dan [3] menyatakan hal ini (Smith, 2020).

## Metode
${lorem(180)}

## Hasil
${lorem(180)}

## Kesimpulan
${lorem(60)}

## Daftar Pustaka
[1] Smith, J. (2020). Prediksi keterlambatan dengan data historis. Jurnal Contoh, 3(1). https://doi.org/10.1234/abc.2020.1
[2] Lee, K. (2019). Pengaruh cuaca terhadap penerbangan domestik. Jurnal Lain.
[4] Smith, J. (2020). Prediksi keterlambatan dengan data historis. Jurnal Contoh.
`
const run = (s, rules) => analyzeGaps({ source: s, parse: parseManuscript(s, 'markdown'), rules })
const by = (r, id) => r.items.find((i) => i.id === id)

test('pengurai pustaka: DOI, tahun, judul, penulis; format IEEE berkutip; baris terbungkus digabung', () => {
  const e = parseEntry('[3] A. Wijaya and B. Putra, "Model prediksi sederhana untuk data kecil," J. Contoh, vol. 2, 2021, doi: 10.5555/xyz.99.')
  assert.equal(e.number, 3)
  assert.equal(e.year, 2021)
  assert.equal(e.doi, '10.5555/xyz.99')
  assert.match(e.title, /^Model prediksi sederhana/)
  assert.match(e.authors, /Wijaya/)
  const a = parseEntry('Lee, K., & Park, H. (2019). Weather and delays. Transport Letters, 4, 1-9.')
  assert.equal(a.year, 2019)
  assert.match(a.title, /^Weather and delays/)
  const lines = splitEntries('[1] Smith, J. (2020). Judul panjang yang\n    terbungkus dua baris. Jurnal.\n[2] Lee, K. (2019). Artikel kedua. Jurnal.')
  assert.equal(lines.length, 2)
  assert.match(lines[0], /terbungkus dua baris/)
  assert.equal(findDuplicates([parseEntry('Ani. (2020). Judul yang sama persis untuk diuji. J.'), parseEntry('Budi. (2021). Judul yang sama persis untuk diuji. K.')]).length, 1)
})

test('kesenjangan tanpa venue: bagian ada, sitasi tanpa entri, entri tak disitasi, duplikat', () => {
  const r = run(doc())
  assert.equal(r.rulesSource, 'general')
  assert.match(r.label, /bukan penilaian/)
  assert.equal(by(r, 'section.introduction').status, 'ok')
  const miss = by(r, 'citations.missing')
  assert.equal(miss.status, 'fail')
  assert.match(miss.detail, /nomor 3/)
  assert.equal(by(r, 'citations.unused').status, 'warn')
  assert.equal(by(r, 'bibliography.duplicates').status, 'warn')
  assert.equal(r.bibliography.length, 3)
})

test('bagian hilang dan tipis, urutan salah, panjang abstrak terhadap aturan venue', () => {
  const s = `# J\n\n## Kesimpulan\n${lorem(10)}\n\n## Pendahuluan\n${lorem(30)}\n\n## Abstrak\n${lorem(40)}\n`
  const r = run(s, { name: 'Venue Uji', format: { requiredSections: ['abstract', 'introduction', 'methodology', 'references'], abstractWords: { min: 100, max: 250 }, keywords: { min: 3, max: 5 } } })
  assert.equal(r.rulesSource, 'venue')
  assert.match(r.rulesLabel, /Venue Uji/)
  assert.equal(by(r, 'section.methodology').status, 'fail')
  assert.equal(by(r, 'section.introduction').status, 'warn')
  assert.equal(by(r, 'order').status, 'warn')
  assert.equal(by(r, 'abstract.length').status, 'fail')
  assert.equal(by(r, 'keywords').status, 'fail')
  assert.equal(by(r, 'bibliography').status, 'fail')
})

test('nama bagian khusus dari aturan pengguna dicocokkan lewat judul', () => {
  const s = doc()
  const r = run(s, { rulesSource: 'custom', rulesLabel: 'aturan yang Anda konfirmasi', sectionNames: ['Metode', 'Etika Penelitian'], format: {} })
  assert.equal(r.rulesSource, 'custom')
  assert.equal(by(r, 'section.metode').status, 'ok')
  assert.equal(by(r, 'section.etika penelitian').status, 'fail')
})

test('naskah sangat panjang tidak menggantung (di bawah 3 detik)', () => {
  const big = doc({ intro: lorem(60000) })
  const t = Date.now()
  run(big)
  assert.ok(Date.now() - t < 3000, `${Date.now() - t} ms`)
})
