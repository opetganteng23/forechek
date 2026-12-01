'use strict'
// Ekspor Word dengan masukan jahat di SEMUA bidang: tiap bagian XML tetap terbentuk baik, tanpa elemen atau relasi tersisip,
// tanpa makro, tanpa tujuan luar, dan tanpa nama entri yang keluar dari paket.
const test = require('node:test')
const assert = require('node:assert/strict')
const { buildDocx } = require('../src/docx')
const { readZip } = require('../src/zip')

const EVIL = '"/><w:instrText>INCLUDEPICTURE "http://jahat.example/x"</w:instrText><Relationship TargetMode="External" Target="http://jahat.example"/>]]><!DOCTYPE x [<!ENTITY a SYSTEM "file:///etc/passwd">]>&a;\u0000\u0008￾'

// Pemeriksa keseimbangan tag yang ketat: cukup karena keluaran kami tidak memakai komentar, CDATA, atau DTD.
function wellFormed(xml, name) {
  const body = xml.replace(/^<\?xml[^<>]*\?>/, '')
  assert.doesNotMatch(body, /<!|<\?/, `${name}: DTD, komentar, CDATA, atau instruksi`)
  assert.doesNotMatch(body, /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/, `${name}: karakter tidak sah`)
  const stack = []
  let rest = body.replace(/<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+="[^"<]*")*)\s*(\/?)>/g, (m, close, tag, attrs, self) => {
    if (close) assert.equal(stack.pop(), tag, `${name}: penutup ${tag} tidak berpasangan`)
    else if (!self) stack.push(tag)
    return ''
  })
  assert.deepEqual(stack, [], `${name}: tag tidak tertutup`)
  assert.doesNotMatch(rest, /[<>]/, `${name}: sisa kurung sudut`)
  assert.doesNotMatch(rest.replace(/&(amp|lt|gt|quot);/g, ''), /&/, `${name}: entitas tidak dikenal`)
}

test('docx: masukan jahat di judul, naskah, tabel, referensi, dan gambar tetap menjadi teks', () => {
  const source = `# ${EVIL}\n\n## ${EVIL}\n${EVIL} [@ab2020] \\cite{${EVIL.slice(0, 40)}}\n\n- **${EVIL}**\n\n| ${EVIL.replace(/\|/g, '')} | b |\n|---|---|\n\n\`\`\`\n${EVIL}\n\`\`\`\n\n![${EVIL.replace(/[\]\n]/g, '')}](../../../etc/passwd)\n![x](fig-a.png)\n`
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47])
  const { docx } = buildDocx({
    project: { title: EVIL },
    version: { format: 'markdown', source },
    references: [{ citeKey: 'ab2020', title: EVIL, authors: [{ family: EVIL, given: EVIL }], year: 2020, venueName: EVIL, doi: EVIL, verification: { status: 'verified' } }],
    figures: [{ fileName: 'fig-a.png', label: 'fig:a', caption: EVIL, altText: EVIL, mime: 'image/png', width: 10, height: 10, data: png }]
  })
  const entries = readZip(docx)
  const names = entries.map((e) => e.name).sort()
  assert.deepEqual(names, ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/media/fig-a.png', 'word/numbering.xml', 'word/styles.xml'])
  for (const e of entries.filter((x) => /\.(xml|rels)$/.test(x.name))) {
    const text = e.data.toString('utf8')
    wellFormed(text, e.name)
    assert.doesNotMatch(text, /<w:instrText|<w:fldSimple|<w:object|<w:altChunk|vbaProject|macroEnabled/, `${e.name}: elemen aktif`)
  }
  const rels = entries.filter((e) => e.name.endsWith('.rels')).map((e) => e.data.toString('utf8')).join('')
  assert.doesNotMatch(rels, /TargetMode|Target="[a-z]+:|\.\./i, 'tidak ada tujuan luar atau jalur naik')
  const document = entries.find((e) => e.name === 'word/document.xml').data.toString('utf8')
  assert.ok(document.includes('&lt;w:instrText&gt;'), 'teks jahat tampil sebagai teks')
  assert.equal(document.match(/<a:blip /g).length, 1, 'hanya gambar proyek yang disertakan; jalur luar tidak dibaca')
})
