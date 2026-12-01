'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const zlib = require('node:zlib')
const { AppError } = require('@publication-prepare/core')
const f = require('../index')
const { makePng, makeJpeg, chunk, segment, exifSegment } = require('./fixtures')

const code = async (fn) => { try { await fn(); return null } catch (e) { return e.details?.code || e.code } }

test('PNG: sah diterima; metadata teks, EXIF, dan data sesudah akhir dibuang; hasil tetap sah', () => {
  const dirty = makePng(800, 400, { extra: [chunk('tEXt', Buffer.from('Author\0PENULIS-RAHASIA')), chunk('eXIf', Buffer.from('LOKASI-RAHASIA')), chunk('iCCP', Buffer.from('PROFIL-RAHASIA')), chunk('pHYs', Buffer.alloc(9))], trailer: Buffer.from('<?php TRAILER-RAHASIA ?>') })
  const r = f.sanitizeImage(dirty)
  assert.deepEqual([r.mime, r.width, r.height], ['image/png', 800, 400])
  assert.ok(!r.data.toString('latin1').includes('RAHASIA'))
  assert.ok(r.data.includes(Buffer.from('pHYs')))
  assert.deepEqual(f.sanitizeImage(r.data).data, r.data)
  for (const [depth, color] of [[1, 0], [16, 6], [8, 4]]) assert.equal(f.sanitizeImage(makePng(33, 17, { depth, color })).width, 33)
})

test('PNG berbahaya atau rusak ditolak', async () => {
  const good = makePng(100, 100)
  const flipped = Buffer.from(good); flipped[20] ^= 1
  const cases = [
    ['CRC salah', flipped], ['terpotong', good.subarray(0, good.length - 20)], ['piksel kurang', makePng(100, 100, { raw: Buffer.alloc(10) })],
    ['piksel lebih (bom)', makePng(10, 10, { raw: Buffer.alloc(20 * 1024 * 1024) })], ['dimensi dipalsukan', makePng(100, 100, { headWidth: 101 })],
    ['filter baris tidak sah', makePng(2, 2, { raw: Buffer.from([9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) })],
    ['bagian kritis asing', makePng(4, 4, { extra: [chunk('EVIL', Buffer.alloc(4))] })], ['palet tanpa PLTE', makePng(4, 4, { color: 3 })]
  ]
  for (const [label, buf] of cases) assert.equal(await code(() => f.sanitizeImage(buf)), 'IMAGE_INVALID', label)
  for (const [label, buf] of [['sisi besar', makePng(20000, 1)], ['piksel besar', makePng(6000, 6000, { raw: Buffer.alloc(1) })]]) assert.equal(await code(() => f.sanitizeImage(buf)), 'IMAGE_TOO_LARGE', label)
  assert.equal(await code(() => f.sanitizeImage(makePng(5000, 4900, { depth: 16, color: 6, raw: Buffer.alloc(1) }))), 'IMAGE_TOO_LARGE')
})

test('JPEG: EXIF, komentar, dan data sesudah akhir dibuang; orientasi diperingatkan; rusak dan jenis asing ditolak', async () => {
  const dirty = makeJpeg(640, 480, { extra: [exifSegment(6), segment(0xfe, Buffer.from('KOMENTAR-RAHASIA'))], trailer: Buffer.from('PK\x03\x04 ARSIP-RAHASIA') })
  const r = f.sanitizeImage(dirty)
  assert.deepEqual([r.mime, r.width, r.height], ['image/jpeg', 640, 480])
  assert.ok(!r.data.toString('latin1').includes('RAHASIA') && !r.data.includes(Buffer.from('Exif')))
  assert.match(r.warnings[0], /Orientasi/)
  assert.deepEqual(r.data.subarray(-2), Buffer.from([0xff, 0xd9]))
  assert.deepEqual(f.sanitizeImage(r.data).data, r.data)
  assert.deepEqual(f.sanitizeImage(makeJpeg()).warnings, [])
  assert.equal(await code(() => f.sanitizeImage(makeJpeg(640, 480, { eoi: false }))), 'IMAGE_INVALID')
  assert.equal(await code(() => f.sanitizeImage(makeJpeg(640, 480, { sof: 0xc3 }))), 'IMAGE_UNSUPPORTED')
  assert.equal(await code(() => f.sanitizeImage(makeJpeg(0, 480))), 'IMAGE_INVALID')
  assert.equal(await code(() => f.sanitizeImage(makeJpeg(20000, 20000))), 'IMAGE_TOO_LARGE')
  assert.equal(await code(() => f.sanitizeImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0]))), 'IMAGE_INVALID')
})

test('format lain ditolak: SVG, GIF, HTML, teks, kosong, terlalu besar', async () => {
  for (const s of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '<?xml version="1.0"?><!DOCTYPE svg><svg/>', 'GIF89a......', '<html><script>x</script></html>', 'teks biasa']) assert.equal(await code(() => f.sanitizeImage(Buffer.from(s))), 'TYPE_REJECTED', s)
  assert.equal(await code(() => f.sanitizeImage(Buffer.alloc(0))), 'EMPTY')
  assert.equal(await code(() => f.sanitizeImage(Buffer.alloc(5 * 1024 * 1024 + 1))), 'PAYLOAD_TOO_LARGE')
})

test('mutasi acak tidak pernah melempar galat tak terduga (2000 berkas)', () => {
  const seeds = [makePng(40, 20, { noise: true }), makeJpeg(100, 80, { extra: [exifSegment(3)] })]
  let seed = 3
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n }
  for (let i = 0; i < 2000; i++) {
    let b = Buffer.from(seeds[i % 2])
    for (let k = rnd(8); k >= 0; k--) b[2 + rnd(b.length - 2)] = rnd(256)
    if (rnd(4) === 0) b = b.subarray(0, 10 + rnd(b.length - 10))
    try { f.sanitizeImage(b) } catch (e) { assert.ok(e instanceof AppError, `${i}: ${e.stack}`) }
  }
})

test('worker: hasil sama, galat diteruskan, batas waktu, waktu pada gambar besar', async () => {
  const img = makePng(4000, 3000, { noise: false })
  const start = Date.now()
  const out = await f.processImage(img)
  console.log(`UKUR gambar: PNG 4000x3000 (${Math.round(img.length / 1024)} KB) ${Date.now() - start} ms`)
  assert.deepEqual(out.data, f.sanitizeImage(img).data)
  assert.equal(await code(() => f.processImage(Buffer.from('<svg/>'))), 'TYPE_REJECTED')
  assert.equal(await code(() => f.processImage(img, { timeoutMs: 1 })), 'PARSE_TIMEOUT')
  const noisy = makePng(1400, 1150, { noise: true })
  const t2 = Date.now()
  await f.processImage(noisy)
  console.log(`UKUR gambar: PNG acak ${(noisy.length / 1048576).toFixed(1)} MB ${Date.now() - t2} ms`)
  assert.ok(zlib)
})

const FIG = (over) => ({ id: '1', label: 'fig:alur', mime: 'image/png', width: 800, height: 400, caption: 'Alur', altText: 'Diagram alur', ...over })

test('pemeriksaan dan potongan kode: alt, caption, resolusi, rujukan hilang, LaTeX di-escape', () => {
  assert.deepEqual(f.checkFigures([FIG()], 'Lihat \\ref{fig:alur}.'), [])
  const items = f.checkFigures([FIG({ altText: '', caption: '', width: 300 })], 'Lihat \\ref{fig:hilang} dan \\includegraphics{gambar/lain.png}')
  assert.deepEqual(items.map((i) => i.status), ['fail', 'warn', 'warn', 'warn', 'fail', 'warn'])
  assert.deepEqual(f.checkFigures([FIG()], '![x](figures/fig-alur.png)'), [])
  const tex = f.snippet(FIG({ caption: '50% data & $x_1$ \\input{a}' }), 'latex')
  assert.ok(tex.includes('50\\% data \\& \\$x\\_1\\$ \\textbackslash{}input\\{a\\}') && tex.includes('figures/fig-alur.png'))
  assert.equal(f.snippet(FIG({ altText: 'a [b]\nc' }), 'markdown'), '![a  b  c](figures/fig-alur.png)')
})

test('sumber diagram: jenis dikenal diterima, titik dua berspasi boleh, bentuk berbahaya ditolak', () => {
  for (const ok of ['flowchart TD\n A[Data: latih] --> B', 'graph LR\n A-->B', 'sequenceDiagram\n A->>B: halo', 'classDiagram\n class A\n <<interface>> A\n A <|-- B', '%% komentar\nerDiagram\n A ||--o{ B : punya', 'flowchart TD\n A<-->B']) assert.equal(f.diagramProblem(ok), null, ok)
  for (const bad of ['', 'x', 'flowchart TD\n click A "x"', 'flowchart TD\n %% {init}\n%%{init: {}}%%', '---\nconfig: x\n---\nflowchart TD', 'flowchart TD\n A[<script>]', 'flowchart TD\n A[</b>]', 'flowchart TD\n A[https://x.example]', 'flowchart TD\n A[data:image/png;base64,x]', 'flowchart TD\n A[JavaScript:alert]', 'flowchart TD\n style A fill:url(x)', 'flowchart TD\n A@{ shape: x }', 'flowchart TD\n A[$$x$$]', 'flowchart TD\n linkStyle 0 href', `flowchart TD\n${'a\n'.repeat(201)}`]) assert.ok(f.diagramProblem(bad), bad.slice(0, 40))
  assert.ok(f.diagramProblem(5))
})

function setup() {
  const db = []
  let seq = 0
  const mine = (u, p) => (x) => x.userId === u && x.projectId === p
  const dup = () => Object.assign(new Error('dup'), { duplicate: true })
  const store = {
    list: async (u, p) => db.filter(mine(u, p)),
    get: async (u, p, id) => db.filter(mine(u, p)).find((x) => x.id === id) || null,
    insert: async (d) => { if (db.some((x) => mine(d.userId, d.projectId)(x) && x.stem === d.stem)) throw dup(); const doc = { ...d, id: `f${++seq}` }; db.push(doc); return doc },
    update: async (u, p, id, patch) => { const x = db.filter(mine(u, p)).find((y) => y.id === id); if (!x) return false; if (patch.stem && db.some((y) => y !== x && mine(u, p)(y) && y.stem === patch.stem)) throw dup(); Object.assign(x, patch); return true },
    remove: async (u, p, id) => { const i = db.findIndex((x) => mine(u, p)(x) && x.id === id); if (i < 0) return false; db.splice(i, 1); return true },
    totalBytes: async () => db.reduce((n, x) => n + x.bytes, 0),
    totalLimit: async () => Infinity,
    usage: async (u, p) => ({ count: db.filter(mine(u, p)).length, projectBytes: db.filter(mine(u, p)).reduce((n, x) => n + x.bytes, 0), userBytes: db.filter((x) => x.userId === u).reduce((n, x) => n + x.bytes, 0) })
  }
  const state = { status: 'active' }
  const projects = { get: async (u, p) => { if (u !== 'u1') throw new AppError('NOT_FOUND', 'x'); return { project: state, version: null } } }
  return { db, state, service: f.createFigureService({ store, projects, process: async (b) => f.sanitizeImage(b) }) }
}

test('layanan: unggah, label unik, ubah, hapus, kepemilikan, batas jumlah, arsip', async () => {
  const s = setup()
  const a = await s.service.add('u1', 'p1', makePng(), '../../x/Gambar Satu.PNG')
  assert.deepEqual([a.name, a.label, a.fileName], ['Gambar Satu.PNG', 'fig:gambar-1', 'fig-gambar-1.png'])
  assert.equal(await code(() => s.service.add('u1', 'p1', makePng(), 'x.svg')), 'TYPE_REJECTED')
  const b = await s.service.add('u1', 'p1', makeJpeg(), 'b.jpeg')
  assert.equal(await code(() => s.service.update('u1', 'p1', b.id, { label: 'fig-gambar-1' })), 'LABEL_TAKEN', 'nama berkas ekspor tidak boleh bentrok')
  assert.equal(await code(() => s.service.update('u1', 'p1', b.id, { label: '../x' })), 'LABEL_INVALID')
  assert.equal(await code(() => s.service.update('u1', 'p1', b.id, { caption: 5 })), 'FIELD_INVALID')
  assert.equal(await code(() => s.service.update('u1', 'p1', b.id, {})), 'FIELD_INVALID')
  await s.service.update('u1', 'p1', b.id, { label: 'FIG:Hasil', altText: 'x', caption: 'y' })
  assert.equal((await s.service.list('u1', 'p1')).figures[1].label, 'fig:hasil')
  for (const fn of [() => s.service.list('u2', 'p1'), () => s.service.add('u2', 'p1', makePng(), 'a.png'), () => s.service.update('u2', 'p1', a.id, {}), () => s.service.remove('u2', 'p1', a.id), () => s.service.file('u2', 'p1', a.id)]) assert.equal(await code(fn), 'NOT_FOUND')
  assert.equal(await code(() => s.service.file('u1', 'p2', a.id)), 'NOT_FOUND')
  await s.service.remove('u1', 'p1', a.id)
  const c = await s.service.add('u1', 'p1', makePng(), 'c.png')
  assert.notEqual(c.label, 'fig:hasil')
  for (let i = s.db.length; i < 30; i++) await s.service.add('u1', 'p1', makePng(4, 4), 'x.png')
  assert.equal(await code(() => s.service.add('u1', 'p1', makePng(4, 4), 'x.png')), 'TOO_MANY_FIGURES')
  s.state.status = 'archived'
  assert.equal(await code(() => s.service.remove('u1', 'p1', c.id)), 'ARCHIVED')
  assert.ok((await s.service.file('u1', 'p1', c.id)).data.length)
})
