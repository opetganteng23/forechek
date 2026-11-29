'use strict'
// Ukur impor berkas besar (media acak) lewat worker, satu dan dua bersamaan: waktu dan puncak RSS proses.
// Pakai: node packages/importer/bench-big.js
const crypto = require('node:crypto')
const { importDocx } = require('./index')
const { makeDocx, para } = require('./test/fixtures')

const MB = 1024 * 1024
const doc = (images, bytes) => {
  const rels = []
  const extra = []
  const body = [para('Judul', { style: 'Title' }), para('Pendahuluan', { style: 'Heading1' }), para('Teks.')]
  for (let i = 0; i < images; i++) {
    rels.push(`<Relationship Id="img${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/i${i}.png"/>`)
    extra.push({ name: `word/media/i${i}.png`, data: crypto.randomBytes(bytes), method: 0 })
    body.push(para(null, { raw: `<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="img${i}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` }))
  }
  return makeDocx(body.join(''), { docRels: rels.join(''), extra })
}

;(async () => {
  for (const [label, images, bytes] of [['5 MB', 5, 0.98 * MB], ['15 MB', 7, 2.1 * MB], ['15 MB satu gambar', 1, 14.9 * MB]]) {
    const d = doc(images, Math.floor(bytes))
    for (const parallel of [1, 2]) {
      let peak = process.memoryUsage().rss
      const base = peak
      const iv = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss) }, 5)
      const times = []
      for (let k = 0; k < 3; k++) {
        const t = process.hrtime.bigint()
        await Promise.all(Array.from({ length: parallel }, () => importDocx(d, { filename: 'x.docx', timeoutMs: 60000 })))
        times.push(Number(process.hrtime.bigint() - t) / 1e6)
      }
      clearInterval(iv)
      times.sort((a, b) => a - b)
      console.log(`${label} (${(d.length / MB).toFixed(2)} MB) x${parallel}: median ${Math.round(times[1])} ms, puncak RSS ${Math.round(peak / MB)} MB (awal ${Math.round(base / MB)} MB)`)
    }
  }
})().catch((e) => { console.error(e.details || e.message); process.exit(1) })
