'use strict'
// Ukur parser DOCX (di worker, jalur produksi) dengan teks acak. Pakai: node packages/importer/bench.js
const { importDocx } = require('./index')
const { makeDocx, para } = require('./test/fixtures')

const rnd = (n) => Array.from({ length: n }, () => Math.random().toString(36).slice(2, 2 + 3 + Math.floor(Math.random() * 6))).join(' ')

;(async () => {
  for (const pages of [20, 50, 100, 200]) {
    const out = []
    for (let i = 0; i < pages; i++) {
      out.push(para(`Bagian ${i + 1}`, { style: 'Heading2' }))
      for (let j = 0; j < 11; j++) out.push(para(`${rnd(40)}.`))
    }
    const doc = makeDocx(out.join(''))
    const times = []
    let words = 0
    for (let k = 0; k < 3; k++) {
      const t = process.hrtime.bigint()
      const r = await importDocx(doc, { filename: 'x.docx', timeoutMs: 60000 })
      times.push(Number(process.hrtime.bigint() - t) / 1e6)
      words = r.summary.words
    }
    times.sort((a, b) => a - b)
    console.log(`${pages} halaman: berkas ${Math.round(doc.length / 1024)} KB, ${words} kata, median ${Math.round(times[1])} ms (min ${Math.round(times[0])}, maks ${Math.round(times[2])}), RSS proses ${Math.round(process.memoryUsage().rss / 1048576)} MB`)
  }
})().catch((e) => { console.error(e.details || e.message); process.exit(1) })
