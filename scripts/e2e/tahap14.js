// Uji HTTP Tahap 14: ekspor Word, impor dan ekspor draw.io (XML tak tepercaya), kepemilikan, batas, Origin, dan ketahanan
// terhadap naskah yang dirancang untuk memperlambat server.
const { connectDb, makeUser, check, finish, Client, BASE } = require('./lib')
const { readZip } = require('../../packages/export/src/zip')
const { convertDocx } = require('../../packages/importer')
const { makePng } = require('../../packages/figures/test/fixtures')

const MS = '# Naskah Word\n\n## Abstract\nAbstrak naskah uji.\n\n## Introduction\nLihat \\cite{palsu2020}.\n\n![Alur](figures/fig-gambar-1.png)\n\n## References\n[1] Ketikan penulis.\n'
const DRAW = '<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="a" value="Mulai" vertex="1"/><mxCell id="b" value="Selesai" vertex="1"/><mxCell id="e" edge="1" source="a" target="b"/></root></mxGraphModel></diagram></mxfile>'

const binary = (C, url, buf, name, headers = {}) => C.f(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': name, ...headers }, body: buf }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))

;(async () => {
  const { mc, db } = await connectDb()
  const U = await makeUser(db, 't14a')
  const O = await makeUser(db, 't14b')
  const anon = new Client()
  const mk = async (C, title) => (await C.json('POST', '/api/projects', { title })).body.data.project._id
  const pid = await mk(U.C, 'Word satu')
  const word = `/api/projects/${pid}/export?type=docx`
  check('ekspor Word tanpa naskah: 409', (await U.C.f(word)).status === 409)
  await U.C.json('POST', `/api/projects/${pid}/versions`, { baseRevision: 0, source: MS })
  const fig = (await binary(U.C, `/api/projects/${pid}/figures`, makePng(600, 300), 'a.png')).body.data.figure

  const res = await U.C.f(word)
  const buf = Buffer.from(await res.arrayBuffer())
  const files = res.status === 200 ? readZip(buf) : []
  const doc = files.find((f) => f.name === 'word/document.xml')?.data.toString() || ''
  check('ekspor Word: 200, tipe dan lampiran benar, tanpa cache', res.status === 200 && /wordprocessingml\.document/.test(res.headers.get('content-type')) && /attachment; filename="naskah-v1\.docx"/.test(res.headers.get('content-disposition')) && res.headers.get('cache-control') === 'no-store' && res.headers.get('x-content-type-options') === 'nosniff', [res.status, res.headers.get('content-type')])
  check('dokumen memuat naskah dan gambar; sitasi karangan ditandai; daftar ketikan tidak disalin', doc.includes('Abstrak naskah uji.') && files.some((f) => f.name === `word/media/${fig.fileName}`) && doc.includes('[referensi belum terverifikasi]') && !doc.includes('palsu2020') && !doc.includes('Ketikan penulis') && !doc.includes('Daftar Pustaka'))
  const back = await convertDocx(buf, { filename: 'x.docx' })
  check('hasil ekspor dapat diimpor kembali', back.markdown.startsWith('# Naskah Word') && back.summary.images === 1, back.summary)
  const pv = await U.C.json('GET', `${word}&format=json`)
  check('pratinjau catatan konversi', pv.status === 200 && pv.body.data.warnings.some((w) => /palsu2020/.test(w)) && pv.body.data.references === 0, pv.body)
  check('Word: tanpa login 401, pengguna lain 404', (await anon.f(word)).status === 401 && (await O.C.f(word)).status === 404)

  // ---- draw.io
  const imp = `/api/projects/${pid}/figures/drawio`
  const ok = await binary(U.C, imp, Buffer.from(DRAW), 'a.drawio')
  check('impor draw.io: sumber diagram untuk ditinjau, tidak ada yang disimpan', ok.status === 200 && ok.body.data.nodes === 2 && /^flowchart TD/.test(ok.body.data.source) && (await db.collection('figures').countDocuments({ userId: U.id })) === 1, ok.body)
  const bad = []
  bad.push(['dtd', await binary(U.C, imp, Buffer.from(`<!DOCTYPE x SYSTEM "file:///etc/passwd">${DRAW}`), 'a.drawio')])
  bad.push(['entitas', await binary(U.C, imp, Buffer.from(DRAW.replace('<root>', '<!ENTITY x "y"><root>')), 'a.drawio')])
  bad.push(['utf16', await binary(U.C, imp, Buffer.from(DRAW, 'utf16le'), 'a.drawio')])
  bad.push(['kompres', await binary(U.C, imp, Buffer.from('<mxfile><diagram>abc</diagram></mxfile>'), 'a.drawio')])
  bad.push(['bukan', await binary(U.C, imp, Buffer.from('<html></html>'), 'a.drawio')])
  bad.push(['kosong', await binary(U.C, imp, Buffer.alloc(0), 'a.drawio')])
  check('draw.io berbahaya atau salah ditolak 400', bad.every(([, r]) => r.status === 400), bad.map(([n, r]) => `${n}:${r.status}:${r.body?.error?.details?.code}`))
  check('draw.io di atas 1 MB: 413', (await binary(U.C, imp, Buffer.alloc(1024 * 1024 + 10, 0x61), 'a.drawio')).status === 413)
  check('impor draw.io: tanpa login 401, pengguna lain 404, Origin asing 403', (await binary(anon, imp, Buffer.from(DRAW), 'a.drawio')).status === 401 && (await binary(O.C, imp, Buffer.from(DRAW), 'a.drawio')).status === 404 && (await binary(U.C, imp, Buffer.from(DRAW), 'a.drawio', { origin: 'https://evil.example' })).status === 403)

  const exp = `/api/projects/${pid}/figures/${fig.id}/drawio`
  check('ekspor draw.io gambar biasa: 400 NO_DIAGRAM', (await U.C.json('GET', exp)).body.error.details.code === 'NO_DIAGRAM')
  await U.C.json('PATCH', `/api/projects/${pid}/figures/${fig.id}`, { diagramSource: `${ok.body.data.source}\n  style n1 fill:#fff` })
  const x = await U.C.f(exp)
  const xml = await x.text()
  check('ekspor draw.io: XML lampiran aman, baris tak didukung dihitung', x.status === 200 && /attachment; filename="fig-gambar-1\.drawio"/.test(x.headers.get('content-disposition')) && x.headers.get('content-security-policy') === "default-src 'none'; sandbox" && x.headers.get('x-skipped-lines') === '1' && xml.includes('<mxGraphModel') && xml.includes('Mulai') && !/DOCTYPE|ENTITY/.test(xml), [x.status, x.headers.get('x-skipped-lines')])
  const again = await binary(U.C, imp, Buffer.from(xml), 'b.drawio')
  check('pulang pergi draw.io mempertahankan kotak dan hubungan', again.status === 200 && again.body.data.nodes === 2 && again.body.data.edges === 1, again.body)
  check('ekspor draw.io: tanpa login 401, pengguna lain 404', (await anon.f(exp)).status === 401 && (await O.C.f(exp)).status === 404)
  const limited = []
  for (let i = 0; i < 14; i++) limited.push((await binary(U.C, imp, Buffer.from(DRAW), 'a.drawio')).status)
  check('batas laju impor draw.io: 429', limited.includes(429), limited)

  // ---- naskah yang dirancang memperlambat server (D17-09)
  const U3 = await makeUser(db, 't14c')
  const slow = [`# a${' '.repeat(100000)}x\n`, `# J\n\n**Abstract${' '.repeat(100000)}`, `# J\n\n${'\\cite['.repeat(30000)}\n`]
  const times = []
  for (const source of slow) {
    const p = await mk(U3.C, 'Lambat')
    const t = Date.now()
    const save = await U3.C.json('POST', `/api/projects/${p}/versions`, { baseRevision: 0, source })
    const gap = await U3.C.json('POST', `/api/projects/${p}/gap`)
    const w = await U3.C.f(`/api/projects/${p}/export?type=docx`)
    const z = await U3.C.f(`/api/projects/${p}/export`)
    times.push({ ms: Date.now() - t, s: [save.status, gap.status, w.status, z.status] })
  }
  check('simpan, kesenjangan, dan ekspor naskah jahat selesai dalam hitungan detik', times.every((r) => r.ms < 15000 && r.s.every((s) => s < 500)), times)
  const t = Date.now()
  const health = await fetch(`${BASE}/api/health`)
  check('server tetap menjawab', health.status === 200 && Date.now() - t < 3000)

  await mc.close()
  finish()
})().catch((e) => { console.error('FATAL', e); process.exit(1) })
