// Uji HTTP Tahap 9: impor Word (pratinjau, konfirmasi, kedaluwarsa, kepemilikan, batas, Origin), kesenjangan, kemajuan, daftar periksa.
const { ObjectId } = require('mongodb')
const { BASE, connectDb, makeUser, check, finish, Client } = require('./lib')
const { makeDocx, rawZip, para } = require('../../packages/importer/test/fixtures')

const lorem = (n) => Array.from({ length: n }, (_, i) => `kata${i % 89}`).join(' ')
const goodDoc = () => makeDocx([
  para('Judul Impor Contoh', { style: 'Title' }),
  para('Abstrak', { style: 'Heading1' }), para(`${lorem(110)}.`), para('Kata kunci: impor, word, uji'),
  para('Pendahuluan', { style: 'Heading1' }), para(`${lorem(180)} [1] [2].`),
  para('Metode', { style: 'Heading1' }), para(`${lorem(170)}.`),
  para('Hasil', { style: 'Heading1' }), para(`${lorem(170)}.`),
  para('Kesimpulan', { style: 'Heading1' }), para(`${lorem(60)}.`),
  para('Daftar Pustaka', { style: 'Heading1' }),
  para('[1] Smith, J. (2020). Prediksi data historis untuk uji coba. Jurnal Contoh.'),
  para('[2] Lee, K. (2019). Pengaruh cuaca terhadap uji coba sistem. Jurnal Lain.')
].join(''))

const upload = (C, pid, buf, name = 'naskah.docx', headers = {}) =>
  C.f(`/api/projects/${pid}/import`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(name), ...headers }, body: buf }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))

;(async () => {
  const { mc, db } = await connectDb()
  const U = await makeUser(db, 't9a')
  const O = await makeUser(db, 't9b')
  const anon = new Client()
  const mk = async (C, title) => (await C.json('POST', '/api/projects', { title })).body.data.project._id
  const pid = await mk(U.C, 'Impor satu')

  const p0 = await U.C.json('GET', `/api/projects/${pid}/progress`)
  check('kemajuan paper kosong: langkah "manuscript" dan 8 butir daftar periksa', p0.status === 200 && p0.body.data.nextStep.id === 'manuscript' && p0.body.data.checklist.length === 8, p0.body)
  check('kesenjangan tanpa naskah: 409 NO_MANUSCRIPT', await U.C.json('POST', `/api/projects/${pid}/gap`).then((r) => r.status === 409 && r.body.error.details?.code === 'NO_MANUSCRIPT'))

  // ---- pratinjau
  const up = await upload(U.C, pid, goodDoc(), '../../etc/naskah saya.docx')
  const pv = up.body?.data?.preview
  check('unggah: 201 pratinjau berisi ringkasan, nama berkas tanpa path', up.status === 201 && pv.fileName === 'naskah saya.docx' && pv.summary.sections.length >= 5 && pv.summary.bibliographyEntries === 2 && pv.summary.keywords.length === 3 && Array.isArray(pv.summary.notCarried), up.body)
  check('pratinjau tidak mengubah naskah', (await db.collection('manuscriptversions').countDocuments({ projectId: new ObjectId(pid) })) === 0)
  const sessions = await db.collection('importsessions').find({ projectId: new ObjectId(pid) }).toArray()
  check('sesi tersimpan: hanya teks dan ringkasan, tanpa byte berkas, kedaluwarsa sekitar 1 jam', sessions.length === 1 && !('file' in sessions[0]) && !('buffer' in sessions[0]) && sessions[0].markdown.startsWith('# Judul') && Math.abs(sessions[0].expiresAt - sessions[0].createdAt - 3600000) < 5000)
  const idx = await db.collection('importsessions').indexes()
  check('indeks TTL pada expiresAt ada', idx.some((i) => i.key.expiresAt === 1 && i.expireAfterSeconds === 0), idx.map((i) => i.key))
  const again = await upload(U.C, pid, goodDoc())
  check('unggah ulang mengganti pratinjau lama (satu sesi per paper)', again.status === 201 && (await db.collection('importsessions').countDocuments({ projectId: new ObjectId(pid) })) === 1)
  const sid = again.body.data.preview.sessionId
  check('sesi lama tidak bisa dibaca lagi', (await U.C.json('GET', `/api/projects/${pid}/import/${pv.sessionId}`)).status === 404)

  // ---- kepemilikan dan akses
  check('pengguna lain: unggah ke paper bukan miliknya 404', (await upload(O.C, pid, goodDoc())).status === 404)
  const r1 = await O.C.json('GET', `/api/projects/${pid}/import/${sid}`)
  const r2 = await O.C.json('POST', `/api/projects/${pid}/import/${sid}/confirm`, { baseRevision: 0 })
  const r3 = await O.C.json('DELETE', `/api/projects/${pid}/import/${sid}`)
  const opid = await mk(O.C, 'Milik lain')
  const r4 = await O.C.json('GET', `/api/projects/${opid}/import/${sid}`)
  check('pengguna lain: baca, konfirmasi, batal sesi orang lain semua 404 (juga lewat paper sendiri)', [r1, r2, r3, r4].every((x) => x.status === 404), [r1.status, r2.status, r3.status, r4.status])
  check('tanpa login: 401', (await upload(anon, pid, goodDoc())).status === 401 && (await anon.json('GET', `/api/projects/${pid}/progress`)).status === 401)
  const evil = await upload(U.C, pid, goodDoc(), 'naskah.docx', { origin: 'https://evil.example' })
  const evil2 = await U.C.json('POST', `/api/projects/${pid}/import/${sid}/confirm`, { baseRevision: 0 }, { origin: 'https://evil.example' })
  check('Origin asing ditolak 403 (unggah dan konfirmasi)', evil.status === 403 && evil2.status === 403, [evil.status, evil2.status])

  // ---- konfirmasi
  const conflict = await U.C.json('POST', `/api/projects/${pid}/import/${sid}/confirm`, { baseRevision: 7 })
  check('baseRevision usang: 409 VERSION_CONFLICT dan sesi dikembalikan', conflict.status === 409 && conflict.body.error.code === 'VERSION_CONFLICT' && (await U.C.json('GET', `/api/projects/${pid}/import/${sid}`)).status === 200, conflict.body)
  const both = await Promise.all([0, 1].map(() => U.C.json('POST', `/api/projects/${pid}/import/${sid}/confirm`, { baseRevision: 0 })))
  check('dua konfirmasi bersamaan: tepat satu berhasil', both.filter((x) => x.status === 201).length === 1 && both.filter((x) => x.status === 404 || x.status === 409).length === 1, both.map((x) => x.status))
  const ver = await db.collection('manuscriptversions').findOne({ projectId: new ObjectId(pid) })
  check('versi 1 tersimpan dengan asal docx_import dan catatan nama berkas', !!ver && ver.number === 1 && ver.origin === 'docx_import' && /impor Word: naskah\.docx/.test(ver.note) && ver.source.includes('## Metode'))
  check('sesi dihapus setelah konfirmasi', (await db.collection('importsessions').countDocuments({ projectId: new ObjectId(pid) })) === 0)
  check('klien tidak dapat memalsukan asal docx_import lewat rute simpan', (await U.C.json('POST', `/api/projects/${pid}/versions`, { baseRevision: 1, source: '# x\n\nteks', origin: 'docx_import' })).status === 400)

  // ---- batal dan kedaluwarsa
  const c = await upload(U.C, pid, goodDoc())
  const cid = c.body.data.preview.sessionId
  check('batal: 200 lalu 404', (await U.C.json('DELETE', `/api/projects/${pid}/import/${cid}`)).status === 200 && (await U.C.json('GET', `/api/projects/${pid}/import/${cid}`)).status === 404)
  const e = await upload(U.C, pid, goodDoc())
  const eid = e.body.data.preview.sessionId
  await db.collection('importsessions').updateOne({ _id: new ObjectId(eid) }, { $set: { expiresAt: new Date(Date.now() - 1000) } })
  const eg = await U.C.json('GET', `/api/projects/${pid}/import/${eid}`)
  const ec = await U.C.json('POST', `/api/projects/${pid}/import/${eid}/confirm`, { baseRevision: 1 })
  check('sesi kedaluwarsa: baca dan konfirmasi 404, versi tidak bertambah', eg.status === 404 && ec.status === 404 && (await db.collection('manuscriptversions').countDocuments({ projectId: new ObjectId(pid) })) === 1, [eg.status, ec.status])

  // ---- berkas ditolak
  const U2 = await makeUser(db, 't9c'); const p2 = await mk(U2.C, 'Berbahaya')
  const bad = []
  bad.push(['docm', await upload(U2.C, p2, goodDoc(), 'x.docm')])
  bad.push(['doc', await upload(U2.C, p2, Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(100)]), 'x.docx')])
  bad.push(['acak', await upload(U2.C, p2, Buffer.from('bukan zip sama sekali panjang sekali'), 'x.docx')])
  bad.push(['bom', await upload(U2.C, p2, rawZip([{ name: '[Content_Types].xml', data: Buffer.alloc(8 * 1024 * 1024) }, { name: 'word/document.xml', data: 'x' }]), 'x.docx')])
  bad.push(['traversal', await upload(U2.C, p2, rawZip([{ name: '../x', data: 'x' }]), 'x.docx')])
  bad.push(['kosong', await upload(U2.C, p2, Buffer.alloc(0), 'x.docx')])
  check('berkas berbahaya atau salah ditolak 400 (docm, doc, acak, zip bomb, path traversal, kosong)', bad.every(([, r]) => r.status === 400), bad.map(([n, r]) => `${n}:${r.status}:${r.body?.error?.details?.code}`))
  const big = await upload(U2.C, p2, Buffer.alloc(15 * 1024 * 1024 + 10, 1), 'x.docx')
  check('ukuran berlebih (di atas 15 MB): 413 dengan pesan batas yang jelas', big.status === 413 && /maksimal 15 MB/i.test(big.body?.error?.message || ''), [big.status, big.body?.error?.message])
  // draf besar berisi gambar (di atas batas lama 5 MB) kini diterima
  const big15 = makeDocx(para('Draf Besar', { style: 'Title' }) + para('Pendahuluan', { style: 'Heading1' }) + para(`${lorem(60)}.`), { extra: [0, 1].map((i) => ({ name: `word/media/g${i}.png`, data: require('node:crypto').randomBytes(5 * 1024 * 1024), method: 0 })) })
  const U4 = await makeUser(db, 't9e'); const p4big = await mk(U4.C, 'Draf besar')
  const okBig = await upload(U4.C, p4big, big15, 'besar.docx')
  check(`draf ${(big15.length / 1048576).toFixed(1)} MB berisi media: 201 pratinjau`, okBig.status === 201 && okBig.body.data.preview.summary.sections.length >= 1, [okBig.status, okBig.body?.error])
  // DTD: media dibuang tanpa diurai (diterima); bagian yang diurai tetap ditolak
  const xxe = '<?xml version="1.0"?><!DOCTYPE svg SYSTEM "file:///etc/passwd"><svg/>'
  const withEntry = (name) => makeDocx(para('Draf Vektor', { style: 'Title' }) + para('Pendahuluan', { style: 'Heading1' }) + para(`${lorem(60)}.`), { extra: [{ name, data: xxe }] })
  const U5 = await makeUser(db, 't9f'); const p5x = await mk(U5.C, 'Vektor')
  const svgOk = await upload(U5.C, p5x, withEntry('word/media/gambar.svg'), 'vektor.docx')
  check('SVG ber-DOCTYPE di word/media: diterima 201', svgOk.status === 201 && svgOk.body.data.preview.summary.sections.length >= 1, [svgOk.status, svgOk.body?.error])
  const parsed = []
  for (const name of ['word/footnotes.xml', 'customXml/item1.xml', 'word/data.bin']) parsed.push([name, await upload(U5.C, p5x, withEntry(name), 'x.docx')])
  check('DOCTYPE pada bagian yang diurai: 400 XML_DTD', parsed.every(([, r]) => r.status === 400 && r.body?.error?.details?.code === 'XML_DTD'), parsed.map(([n, r]) => `${n}:${r.status}:${r.body?.error?.details?.code}`))
  // nama entri arsip hanya untuk log server, tidak boleh muncul di respons API
  const marked = 'customXml/ENTRI-PENANDA-7f3a.xml'
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xxe, 'utf16le')])
  const leak = []
  for (const data of [xxe, utf16]) leak.push(await upload(U5.C, p5x, makeDocx(para('Teks.'), { extra: [{ name: marked, data }] }), 'x.docx'))
  check('respons penolakan XML_DTD dan XML_ENCODING tidak memuat nama entri arsip', leak.map((r) => r.body?.error?.details?.code).join() === 'XML_DTD,XML_ENCODING' && leak.every((r) => r.status === 400 && !/ENTRI-PENANDA|customXml/.test(JSON.stringify(r.body))), leak.map((r) => r.body))
  check('server tetap sehat setelah penolakan', (await upload(U2.C, p2, goodDoc())).status === 201)
  const limited = []
  for (let i = 0; i < 4; i++) limited.push((await upload(U2.C, p2, goodDoc())).status)
  check('batas laju impor per pengguna: 429 setelah 10 permintaan dalam jendela', limited.includes(429), limited)
  await U2.C.json('PATCH', `/api/projects/${p2}`, { status: 'archived' })
  const U3 = await makeUser(db, 't9d'); const p3 = await mk(U3.C, 'Arsip')
  await U3.C.json('PATCH', `/api/projects/${p3}`, { status: 'archived' })
  check('paper diarsipkan: impor 409', (await upload(U3.C, p3, goodDoc())).status === 409)

  // ---- kesenjangan
  const g = await U.C.json('POST', `/api/projects/${pid}/gap`)
  const rep = g.body?.data?.report
  check('jalankan kesenjangan: 201, versi 1, aturan umum, label bantuan, pustaka terurai', g.status === 201 && rep.versionNumber === 1 && rep.rulesKey === 'general' && /bukan penilaian/.test(rep.result.label) && rep.result.bibliography.length === 2 && rep.result.bibliography[0].year === 2020, g.body)
  check('GET kesenjangan terakhir: sama dan tidak usang', (await U.C.json('GET', `/api/projects/${pid}/gap`)).body.data.report.id === rep.id)
  check('pengguna lain: kesenjangan 404', (await O.C.json('GET', `/api/projects/${pid}/gap`)).status === 404 && (await O.C.json('POST', `/api/projects/${pid}/gap`)).status === 404)
  await U.C.json('POST', `/api/projects/${pid}/versions`, { baseRevision: 1, source: `${ver.source}\nTambahan paragraf.\n` })
  check('setelah versi baru, laporan lama ditandai usang', (await U.C.json('GET', `/api/projects/${pid}/gap`)).body.data.report.stale === true)

  // ---- langkah berikutnya, papan, daftar periksa
  const p1 = (await U.C.json('GET', `/api/projects/${pid}/progress`)).body.data
  check('setelah ada naskah tanpa target: langkah "target"', p1.nextStep.id === 'target' && p1.board.map((b) => b.id).join() === 'section.abstract,section.introduction,section.conclusion,section.references', [p1.nextStep.id, p1.board.map((b) => b.id)])
  await U.C.json('PATCH', `/api/projects/${pid}`, { venueSlug: 'ieee-conference-generic' })
  const p4 = (await U.C.json('GET', `/api/projects/${pid}/progress`)).body.data
  check('setelah memilih venue: langkah maju (bukan target)', p4.nextStep.id !== 'target' && p4.nextStep.id !== 'manuscript', p4.nextStep)
  const key = p4.board[0].id
  const ov = await U.C.json('PATCH', `/api/projects/${pid}/progress`, { board: { [key]: 'todo' } })
  check('papan bagian: pilihan pengguna tersimpan', ov.status === 200 && ov.body.data.board.find((b) => b.id === key).status === 'todo' && ov.body.data.board.find((b) => b.id === key).manual === true, ov.body)
  const back = await U.C.json('PATCH', `/api/projects/${pid}/progress`, { board: { [key]: null } })
  check('papan bagian: kembali ke otomatis', back.body.data.board.find((b) => b.id === key).manual === false)
  const cl = await U.C.json('PATCH', `/api/projects/${pid}/progress`, { checklist: { guidelines: true, similarity: true } })
  check('daftar periksa tersimpan per paper', cl.status === 200 && cl.body.data.checklist.filter((x) => x.done).length === 2)
  const inval = []
  for (const body of [{}, { checklist: { palsu: true } }, { checklist: { guidelines: 'ya' } }, { board: { [key]: 'ngawur' } }, { board: { '$where': 'done' } }, { board: { 'a~b': 'done' } }, { checklist: [] }]) inval.push((await U.C.json('PATCH', `/api/projects/${pid}/progress`, body)).status)
  check('perubahan tidak valid ditolak 400', inval.every((s) => s === 400), inval)
  check('pengguna lain: kemajuan 404', (await O.C.json('GET', `/api/projects/${pid}/progress`)).status === 404 && (await O.C.json('PATCH', `/api/projects/${pid}/progress`, { checklist: { guidelines: true } })).status === 404)

  // ---- penghapusan ikut membersihkan
  await upload(U.C, pid, goodDoc())
  await U.C.json('DELETE', `/api/projects/${pid}`, undefined)
  check('hapus paper: sesi impor dan laporan kesenjangan ikut terhapus', (await db.collection('importsessions').countDocuments({ projectId: new ObjectId(pid) })) === 0 && (await db.collection('gapreports').countDocuments({ projectId: new ObjectId(pid) })) === 0)
  await mc.close()
  finish()
})().catch((e) => { console.error('FATAL', e); process.exit(1) })
