// Uji HTTP Tahap 12: gambar (validasi, metadata dibuang, kepemilikan, batas, Origin, penyajian aman, pemeriksaan, ekspor, penghapusan).
const { ObjectId } = require('mongodb')
const { connectDb, makeUser, check, finish, Client, PASSWORD, BASE } = require('./lib')
const { readZip } = require('../../packages/export/src/zip')
const { makePng, makeJpeg, exifSegment, chunk } = require('../../packages/figures/test/fixtures')

const upload = (C, pid, buf, name, headers = {}) =>
  C.f(`/api/projects/${pid}/figures`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(name), ...headers }, body: buf }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
const MS = '# Naskah Gambar\n\n## Pendahuluan\nLihat \\ref{fig:alur} dan ![x](gambar/belum-ada.png).\n'

;(async () => {
  const { mc, db } = await connectDb()
  const U = await makeUser(db, 't12a')
  const O = await makeUser(db, 't12b')
  const anon = new Client()
  const mk = async (C, title) => (await C.json('POST', '/api/projects', { title })).body.data.project._id
  const pid = await mk(U.C, 'Gambar satu')
  const oid = new ObjectId(pid)
  const base = `/api/projects/${pid}/figures`
  const count = (q = { projectId: oid }) => db.collection('figures').countDocuments(q)

  check('awal: kosong', (await U.C.json('GET', base)).body.data.figures.length === 0)
  const png = makePng(800, 400, { extra: [chunk('tEXt', Buffer.from('Author\0PENULIS-RAHASIA'))], trailer: Buffer.from('TRAILER-RAHASIA') })
  const up = await upload(U.C, pid, png, '../../etc/diagram.png')
  const fig = up.body?.data?.figure
  check('unggah PNG: 201, nama tanpa jalur, label otomatis, data tidak ada di respons', up.status === 201 && fig.name === 'diagram.png' && fig.label === 'fig:gambar-1' && fig.width === 800 && !('data' in fig), up.body)
  const stored = await db.collection('figures').findOne({ projectId: oid })
  check('metadata dan data tambahan dibuang sebelum disimpan', !Buffer.from(stored.data.buffer).includes(Buffer.from('RAHASIA')) && stored.bytes < png.length)

  const res = await U.C.f(`${base}/${fig.id}/file`)
  const bytes = Buffer.from(await res.arrayBuffer())
  check('berkas dilayani dengan tipe, nosniff, CSP sandbox, tanpa cache', res.status === 200 && res.headers.get('content-type') === 'image/png' && res.headers.get('x-content-type-options') === 'nosniff' && res.headers.get('content-security-policy') === "default-src 'none'; sandbox" && /no-store/.test(res.headers.get('cache-control')) && bytes.equals(Buffer.from(stored.data.buffer)), [res.status, res.headers.get('content-security-policy')])

  const jp = await upload(U.C, pid, makeJpeg(500, 300, { extra: [exifSegment(6)] }), 'foto.jpg')
  check('unggah JPEG: 201 dengan peringatan orientasi, EXIF dibuang', jp.status === 201 && /Orientasi/.test(jp.body.data.figure.warnings[0]) && !Buffer.from((await db.collection('figures').findOne({ _id: new ObjectId(jp.body.data.figure.id) })).data.buffer).includes(Buffer.from('Exif')), jp.body)

  const bad = []
  bad.push(['svg', await upload(U.C, pid, Buffer.from('<svg><script>alert(1)</script></svg>'), 'a.svg')])
  bad.push(['svg bernama png', await upload(U.C, pid, Buffer.from('<svg><script>alert(1)</script></svg>'), 'a.png')])
  bad.push(['html', await upload(U.C, pid, Buffer.from('<html></html>'), 'a.jpg')])
  bad.push(['rusak', await upload(U.C, pid, png.subarray(0, 60), 'a.png')])
  bad.push(['bom piksel', await upload(U.C, pid, makePng(10, 10, { raw: Buffer.alloc(30 * 1024 * 1024) }), 'a.png')])
  bad.push(['dimensi', await upload(U.C, pid, makePng(20000, 2, { raw: Buffer.alloc(1) }), 'a.png')])
  bad.push(['kosong', await upload(U.C, pid, Buffer.alloc(0), 'a.png')])
  check('berkas berbahaya atau salah ditolak 400 tanpa disimpan', bad.every(([, r]) => r.status === 400) && (await count()) === 2, bad.map(([n, r]) => `${n}:${r.status}:${r.body?.error?.details?.code}`))
  const big = await upload(U.C, pid, Buffer.alloc(5 * 1024 * 1024 + 10), 'a.png')
  check('di atas 5 MB: 413 dengan pesan batas', big.status === 413 && /5 MB/.test(big.body?.error?.message || ''), [big.status, big.body?.error])

  const routes = [['GET', base], ['PATCH', `${base}/${fig.id}`], ['DELETE', `${base}/${fig.id}`], ['GET', `${base}/${fig.id}/file`]]
  const un = [(await upload(anon, pid, png, 'a.png')).status]
  const foreign = [(await upload(O.C, pid, png, 'a.png')).status]
  const cross = [(await upload(U.C, pid, png, 'a.png', { origin: 'https://evil.example' })).status]
  for (const [m, u] of routes) {
    const b = m === 'PATCH' ? { caption: 'x' } : undefined
    un.push(m === 'GET' ? (await anon.f(u)).status : (await anon.json(m, u, b)).status)
    foreign.push(m === 'GET' ? (await O.C.f(u)).status : (await O.C.json(m, u, b)).status)
    if (m !== 'GET') cross.push((await U.C.json(m, u, b, { origin: 'https://evil.example' })).status)
  }
  check('tanpa login: 401 di semua rute gambar', un.every((s) => s === 401), un)
  check('pengguna lain: 404 di semua rute gambar', foreign.every((s) => s === 404), foreign)
  check('Origin asing: 403 di rute yang mengubah', cross.every((s) => s === 403), cross)
  const opid = await mk(O.C, 'Milik lain')
  check('gambar orang lain lewat paper sendiri: 404', (await O.C.f(`/api/projects/${opid}/figures/${fig.id}/file`)).status === 404 && (await O.C.json('DELETE', `/api/projects/${opid}/figures/${fig.id}`)).status === 404 && (await count()) === 2)
  check('id tidak sah: 404', (await U.C.f(`${base}/bukan-id/file`)).status === 404)

  await U.C.json('POST', `/api/projects/${pid}/versions`, { baseRevision: 0, source: MS })
  const c0 = (await U.C.json('GET', base)).body.data.checks
  check('pemeriksaan: alt kosong, label dirujuk tidak ada, gambar dirujuk belum diunggah', c0.some((x) => x.status === 'fail' && /alternatif/.test(x.detail)) && c0.some((x) => x.title === 'fig:alur') && c0.some((x) => x.title === 'belum-ada.png'), c0)
  const patch = (id, b) => U.C.json('PATCH', `${base}/${id}`, b)
  check('ubah label, caption, alt: 200', (await patch(fig.id, { label: 'fig:alur', caption: 'Alur 100% data', altText: 'Diagram alur penelitian' })).status === 200)
  check('label bentrok 409, label tidak sah 400', (await patch(jp.body.data.figure.id, { label: 'fig-alur' })).status === 409 && (await patch(jp.body.data.figure.id, { label: '../x' })).status === 400 && (await patch(jp.body.data.figure.id, {})).status === 400)
  const c1 = (await U.C.json('GET', base)).body.data
  check('sesudah diperbaiki: temuan fig:alur hilang', !c1.checks.some((x) => x.title === 'fig:alur'), c1.checks)

  const ex = await U.C.f(`/api/projects/${pid}/export`)
  const files = readZip(Buffer.from(await ex.arrayBuffer()))
  const get = (n) => files.find((f) => f.name === n)
  const manifest = JSON.parse(get('manifest.json').data.toString())
  check('ekspor memuat figures/, figures.tex, dan teks alternatif di manifest', ex.status === 200 && get('figures/fig-alur.png') && get('figures/fig-gambar-2.jpg') && get('figures.tex').data.toString().includes('\\caption{Alur 100\\% data}') && manifest.figures.some((f) => f.altText === 'Diagram alur penelitian') && manifest.warnings.some((w) => /Teks alternatif belum diisi/.test(w)), files.map((f) => f.name))
  const O2 = await O.C.f(`/api/projects/${pid}/export`)
  check('ekspor paper orang lain tetap 404', O2.status === 404, O2.status)

  await U.C.json('DELETE', `${base}/${jp.body.data.figure.id}`)
  check('hapus satu gambar', (await count()) === 1)
  const limited = []
  const U2 = await makeUser(db, 't12c')
  const p2 = await mk(U2.C, 'Batas')
  for (let i = 0; i < 32; i++) limited.push((await upload(U2.C, p2, makePng(4, 4), 'k.png')).status)
  check('paling banyak 30 gambar (409) dan batas laju unggah (429)', limited.filter((s) => s === 201).length === 30 && limited.slice(30).every((s) => s === 409) && (await count({ projectId: new ObjectId(p2) })) === 30, limited.slice(28))
  const more = []
  for (let i = 0; i < 10; i++) more.push((await upload(U2.C, p2, makePng(4, 4), 'k.png')).status)
  check('batas laju unggah: 429 sesudah 40 per 10 menit', more.slice(0, 8).every((s) => s === 409) && more.slice(8).every((s) => s === 429), more)
  await U.C.json('PATCH', `/api/projects/${pid}`, { status: 'archived' })
  check('paper diarsipkan: unggah dan hapus 409, baca tetap bisa', (await upload(U.C, pid, png, 'a.png')).status === 409 && (await U.C.json('DELETE', `${base}/${fig.id}`)).status === 409 && (await U.C.f(`${base}/${fig.id}/file`)).status === 200)
  await U.C.json('DELETE', `/api/projects/${pid}`)
  check('hapus paper menghapus gambarnya', (await count()) === 0)
  const del = await U2.C.json('DELETE', '/api/account', { confirmText: 'HAPUS', confirmEmail: U2.email, password: PASSWORD })
  check('hapus akun menghapus semua gambar', del.status === 200 && (await count({ userId: U2.id })) === 0, [del.status, BASE])

  await mc.close()
  finish()
})().catch((e) => { console.error('FATAL', e); process.exit(1) })
