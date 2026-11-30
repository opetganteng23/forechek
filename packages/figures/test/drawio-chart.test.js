'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const f = require('../index')

const code = async (fn) => { try { await fn(); return null } catch (e) { return e.details?.code || e.code } }
const cell = (attrs) => `<mxCell ${attrs}/>`
const wrap = (cells) => `<mxfile><diagram name="a"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`
const GOOD = wrap([
  cell('id="a" value="Kumpulkan &lt;b&gt;data&lt;/b&gt;&#10;uji" vertex="1" parent="1"'),
  '<mxCell id="b" value="Cukup? (ya)" style="rhombus;" vertex="1" parent="1"><mxGeometry width="1" as="geometry"/></mxCell>',
  '<object id="c" label="Latih: model"><mxCell style="rounded=1;" vertex="1" parent="1"/></object>',
  cell('id="e1" edge="1" source="a" target="b" value="lalu"'), cell('id="e2" edge="1" source="b" target="c"'), cell('id="e3" edge="1" source="b" target="zz"')
].join(''))

test('impor draw.io: kotak, bentuk, label dibersihkan, garis; hasil lolos penyaring diagram', () => {
  const r = f.drawioToMermaid(Buffer.from(GOOD))
  assert.deepEqual([r.nodes, r.edges], [3, 2])
  assert.equal(r.source, 'flowchart TD\n  n1[Kumpulkan data uji]\n  n2{Cukup? ya}\n  n3(Latih: model)\n  n1 --o|lalu| n2\n  n2 --o n3')
  assert.equal(f.diagramProblem(r.source), null)
  assert.ok(r.warnings.some((w) => /dilewati/.test(w)))
})

test('label jahat tidak menjadi HTML, tautan, atau perintah', () => {
  const evil = ['&lt;img src=x onerror=alert(1)&gt;halo', 'https://evil.example', 'javascript:alert(1)', 'url(//x) href callback', 'x] --&gt; y[z', '%%{init}%%', 'a&#x22;b`c', '$$x$$', 'click A', '&lt;&lt;script&gt;&gt;', '@{img}']
  const r = f.drawioToMermaid(Buffer.from(wrap(evil.map((v, i) => cell(`id="n${i}" value="${v}" vertex="1"`)).join(''))))
  assert.equal(f.diagramProblem(r.source), null, r.source)
  assert.ok(!/<|>(?!\s)|onerror|%%|`|\$|@/.test(r.source), r.source)
})

test('draw.io berbahaya atau tidak didukung ditolak', async () => {
  const cases = [
    ['XML_DTD', '<?xml version="1.0"?><!DOCTYPE mxfile SYSTEM "file:///etc/passwd"><mxfile/>'], ['XML_DTD', wrap('<!ENTITY x "y">')],
    ['XML_ENCODING', Buffer.from(GOOD, 'utf16le')], ['XML_ENCODING', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(GOOD, 'utf16le')])],
    ['NOT_DRAWIO', '<svg/>'], ['DRAWIO_COMPRESSED', '<mxfile><diagram>7VpZc9s2EP41</diagram></mxfile>'], ['DRAWIO_EMPTY', wrap('')],
    ['XML_MALFORMED', wrap('<mxCell id="a" value="<x>" vertex="1"/>')], ['XML_MALFORMED', wrap('<![CDATA[x]]>')], ['XML_MALFORMED', wrap('<!-- tanpa tutup')]
  ]
  for (const [want, data] of cases) assert.equal(await code(() => f.drawioToMermaid(Buffer.from(data))), want, String(data).slice(0, 60))
  assert.equal(await code(() => f.drawioToMermaid(Buffer.alloc(0))), 'EMPTY')
  assert.equal(await code(() => f.drawioToMermaid(Buffer.alloc(1024 * 1024 + 1, 0x61))), 'PAYLOAD_TOO_LARGE')
})

test('diagram besar dipotong agar muat dalam batas diagram; waktu pada masukan jahat 1 MB', async () => {
  const many = f.drawioToMermaid(Buffer.from(wrap(Array.from({ length: 300 }, (_, i) => cell(`id="n${i}" value="k" vertex="1"`)).join('') + Array.from({ length: 300 }, (_, i) => cell(`id="e${i}" edge="1" source="n${i}" target="n${(i + 1) % 90}"`)).join(''))))
  assert.equal(many.nodes, 100)
  assert.ok(many.edges > 0 && many.warnings.some((w) => /Hanya 100 kotak|terlalu besar/.test(w)))
  assert.equal(f.diagramProblem(many.source), null)
  const long = f.drawioToMermaid(Buffer.from(wrap(Array.from({ length: 100 }, (_, i) => cell(`id="n${i}" value="${'panjang '.repeat(20)}" vertex="1"`)).join(''))))
  assert.ok(long.nodes < 100 && f.diagramProblem(long.source) === null && long.warnings.some((w) => /terlalu besar/.test(w)))
  const hostile = [`<mxfile><mxGraphModel>${'<!--'.repeat(250000)}`, `<mxfile><mxGraphModel>${'<mxCell a="'.repeat(90000)}`, wrap(`<mxCell id="a" vertex="1" value="${'&lt;'.repeat(200000)}"/>`), wrap(`<mxCell${' a="1"'.repeat(150000)}`)]
  const start = Date.now()
  for (const x of hostile) await code(() => f.drawioToMermaid(Buffer.from(x.slice(0, 1024 * 1024 - 1))))
  console.log(`UKUR drawio: 4 masukan jahat 1 MB ${Date.now() - start} ms`)
  assert.ok(Date.now() - start < 8000)
  const viaWorker = await f.parseDrawio(Buffer.from(GOOD))
  assert.equal(viaWorker.nodes, 3)
  assert.equal(await code(() => f.parseDrawio(Buffer.from('<svg/>'))), 'NOT_DRAWIO')
})

test('ekspor draw.io dari flowchart: pulang pergi, escape, baris yang tidak didukung dihitung', () => {
  const src = 'flowchart LR\n  A[Data "mentah" & bersih] -->|saring| B{Cukup}\n  B --> C(Selesai) --> D\n  B -- tidak --> A\n  subgraph x\n  end\n  style A fill:#fff'
  const out = f.mermaidToDrawio(src)
  assert.deepEqual([out.nodes, out.edges, out.skipped], [4, 4, 3])
  assert.ok(out.xml.includes('value="Data &quot;mentah&quot; &amp; bersih"') && out.xml.includes('rhombus') && !/<!DOCTYPE|<!ENTITY/.test(out.xml))
  const back = f.drawioToMermaid(Buffer.from(out.xml))
  assert.deepEqual([back.nodes, back.edges], [4, 4])
  assert.match(back.source, /--o\|saring\|/)
  assert.ok(!/-->|=>/.test(back.source))
  assert.deepEqual(f.mermaidToDrawio(back.source).edges, 4, 'sumber hasil impor dapat diekspor lagi dengan arah yang sama')
  assert.equal((f.mermaidToDrawio(back.source).xml.match(/endArrow=classic/g) || []).length, 4)
  return Promise.all([code(() => f.mermaidToDrawio('sequenceDiagram\n A->>B: x')), code(() => f.mermaidToDrawio('flowchart TD\n click A "x"')), code(() => f.mermaidToDrawio('flowchart TD'))]).then((c) => assert.deepEqual(c, ['DRAWIO_UNSUPPORTED', 'DIAGRAM_INVALID', 'DRAWIO_EMPTY']))
})

test('CSV: pemisah, kutip, desimal koma, nilai kosong dibiarkan, bukan angka ditolak dengan baris', () => {
  const a = f.parseCsv('Metode,Akurasi,"Waktu, detik"\n"A, baru",0.81,12\nB,,9.5\n')
  assert.deepEqual(a.labels, ['A, baru', 'B'])
  assert.deepEqual(a.series.map((s) => s.values), [[0.81, null], [12, 9.5]])
  assert.match(a.warnings[0], /dibiarkan kosong/)
  assert.deepEqual(f.parseCsv('K;N\nx;1.234,5\ny;-0,5').series[0].values, [1234.5, -0.5])
  assert.deepEqual(f.parseCsv('K\tN\nx\t2e3').series[0].values, [2000])
  for (const [bad, re] of [['', /Tempel/], ['K,N', /minimal satu/], ['K\na', /2 sampai/], ['K,N\na,satu', /Baris 2, kolom "N" bukan angka/], ['K,N\na,1,2', /Baris 2/], ['K,N\na,"1', /tidak dapat dibaca/], ['K,N\na,=1+1', /bukan angka/], ['K,N\na,Infinity', /bukan angka/], ['K,N\na,', /kosong/], [`K,N\n${'a,1\n'.repeat(201)}`, /200 baris|tidak dapat dibaca/], ['a'.repeat(100001), /terlalu besar/]]) assert.match(f.parseCsv(bad).error, re, bad.slice(0, 20))
})

test('grafik: skala memuat data, batang bermula dari nol, tidak ada nilai buatan', () => {
  const data = f.parseCsv('K,N,M\na,5,-2\nb,,8')
  const bar = f.layoutChart(data, { type: 'bar' })
  assert.ok(bar.scale.min <= -2 && bar.scale.max >= 8 && bar.scale.ticks.includes(0))
  assert.deepEqual(bar.bars.map((b) => b.value), [5, -2, 8])
  const pos = f.layoutChart(f.parseCsv('K,N\na,90\nb,95'), { type: 'bar' })
  assert.equal(pos.scale.min, 0, 'grafik batang selalu dari nol')
  const line = f.layoutChart(data, { type: 'line' })
  assert.equal(line.lines[0].points[1], null)
  for (const [lo, hi] of [[0, 0], [5, 5], [-3, -3], [0.0001, 0.0009], [1e9, 5e9]]) { const s = f.niceScale(lo, hi); assert.ok(s.min <= lo && s.max >= hi && s.ticks.length >= 2 && s.ticks.length <= 12, `${lo} ${hi} ${s.ticks}`) }
  assert.match(f.describeChart(data, 'bar', 'T'), /Grafik batang "T": N, M menurut K, 2 kategori\./)
})
