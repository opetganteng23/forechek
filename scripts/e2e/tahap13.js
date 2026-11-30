// Uji HTTP Tahap 13: sumber diagram (validasi, kepemilikan) dan ekspor naskah ke template LaTeX milik pengguna.
const { ObjectId } = require('mongodb')
const { connectDb, makeUser, check, finish, Client } = require('./lib')
const { readZip } = require('../../packages/export/src/zip')
const { rawZip } = require('../../packages/importer/test/fixtures')
const { makePng } = require('../../packages/figures/test/fixtures')

const TPL = '\\documentclass[conference]{IEEEtran}\n\\begin{document}\n\\title{Judul Contoh}\n\\maketitle\n\\begin{abstract}CONTOH ABSTRAK\\end{abstract}\n\\section{Contoh}\nCONTOH ISI\n\\bibliography{lama}\n\\end{document}\n'
const MS = '# Judul Naskah Uji\n\n## Abstract\nAbstrak naskah asli.\n\n## Introduction\nIsi pendahuluan asli.\n'

const binary = (C, url, buf, name) => C.f(url, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': name }, body: buf }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
const zipOf = async (C, url) => { const r = await C.f(url); return { status: r.status, files: r.status === 200 ? readZip(Buffer.from(await r.arrayBuffer())) : [] } }

;(async () => {
  const { mc, db } = await connectDb()
  const U = await makeUser(db, 't13a')
  const O = await makeUser(db, 't13b')
  const anon = new Client()
  const mk = async (C, title) => (await C.json('POST', '/api/projects', { title })).body.data.project._id
  const pid = await mk(U.C, 'Template satu')
  await U.C.json('POST', `/api/projects/${pid}/versions`, { baseRevision: 0, source: MS })

  // ---- sumber diagram
  const fig = (await binary(U.C, `/api/projects/${pid}/figures`, makePng(700, 300), 'diagram.png')).body.data.figure
  const patch = (C, b) => C.json('PATCH', `/api/projects/${pid}/figures/${fig.id}`, b)
  const good = 'flowchart TD\n  A[Data: latih] --> B[Model]'
  const ok = await patch(U.C, { diagramSource: good })
  const listed = (await U.C.json('GET', `/api/projects/${pid}/figures`)).body.data.figures[0]
  check('sumber diagram sah tersimpan dan dikembalikan ke pemilik', ok.status === 200 && listed.diagramSource === good, [ok.body, listed.diagramSource])
  const bad = [
    'flowchart TD\n  A --> B\n  click A "https://evil.example"', '%%{init: {"securityLevel":"loose"}}%%\nflowchart TD\n  A-->B', 'flowchart TD\n  A["<img src=x onerror=alert(1)>"]',
    'flowchart TD\n  A@{ img: "https://evil.example/x.png" }', 'flowchart TD\n  A[x]\n  style A fill:url(//evil)', 'bukan diagram', 'a'.repeat(6000)
  ]
  const codes = []
  for (const s of bad) codes.push((await patch(U.C, { diagramSource: s })).body.error?.details?.code)
  check('sumber diagram berbahaya atau salah ditolak, sumber lama utuh', codes.every((c) => c === 'DIAGRAM_INVALID') && (await db.collection('figures').findOne({ _id: new ObjectId(fig.id) })).diagramSource === good, codes)
  check('tanpa login 401, pengguna lain 404, Origin asing 403', (await patch(anon, { diagramSource: good })).status === 401 && (await patch(O.C, { diagramSource: good })).status === 404 && (await U.C.json('PATCH', `/api/projects/${pid}/figures/${fig.id}`, { diagramSource: good }, { origin: 'https://evil.example' })).status === 403)
  check('badan di atas batas: 413', (await patch(U.C, { diagramSource: 'a'.repeat(30000) })).status === 413)

  // ---- template
  const add = await binary(U.C, `/api/projects/${pid}/target/template`, rawZip([{ name: 'utama.tex', data: TPL }, { name: 'gaya/jurnal.cls', data: 'KELAS JURNAL' }]), 'templat.zip')
  const tid = add.body?.data?.source?.id
  check('template .zip diunggah', add.status === 201 && Boolean(tid), add.body)
  const url = `/api/projects/${pid}/export`
  const filled = await zipOf(U.C, `${url}?template=${tid}`)
  const get = (list, n) => list.find((f) => f.name === n)?.data.toString()
  const main = get(filled.files, 'main.tex') || ''
  check('ekspor dengan template: naskah mengisi template, contoh dibuang, pustaka diarahkan', filled.status === 200 && main.includes('IEEEtran') && main.includes('\\title{Judul Naskah Uji}') && main.includes('Abstrak naskah asli.') && main.includes('Isi pendahuluan asli.') && !/CONTOH ABSTRAK|CONTOH ISI|\{lama\}/.test(main), main)
  check('berkas gaya template dan gambar disertakan', get(filled.files, 'gaya/jurnal.cls') === 'KELAS JURNAL' && filled.files.some((f) => f.name.startsWith('figures/')) && JSON.parse(get(filled.files, 'manifest.json')).template === 'templat.zip', filled.files.map((f) => f.name))
  const pv = await U.C.json('GET', `${url}?format=json&template=${tid}`)
  check('pratinjau memuat peringatan untuk memeriksa hasil', pv.status === 200 && pv.body.data.warnings.some((w) => /diisikan ke template/.test(w)), pv.body)
  const plain = await zipOf(U.C, url)
  check('tanpa template: ekspor generik seperti sebelumnya', plain.status === 200 && get(plain.files, 'main.tex').includes('{article}') && !plain.files.some((f) => f.name === 'gaya/jurnal.cls'))
  const opid = await mk(O.C, 'Milik lain')
  await O.C.json('POST', `/api/projects/${opid}/versions`, { baseRevision: 0, source: MS })
  const steal = await O.C.json('GET', `/api/projects/${opid}/export?format=json&template=${tid}`)
  check('template orang lain tidak dapat dipakai: 404', steal.status === 404, steal.status)
  const p2 = await mk(U.C, 'Paper kedua')
  await U.C.json('POST', `/api/projects/${p2}/versions`, { baseRevision: 0, source: MS })
  check('template paper lain milik sendiri tidak dapat dipakai: 404', (await U.C.json('GET', `/api/projects/${p2}/export?format=json&template=${tid}`)).status === 404)
  check('id template tidak sah: 404', (await U.C.json('GET', `${url}?format=json&template=bukan-id`)).status === 404)
  const sty = await binary(U.C, `/api/projects/${p2}/target/template`, Buffer.from('hanya teks tanpa dokumen'), 'kosong.tex')
  const nod = await U.C.json('GET', `/api/projects/${p2}/export?format=json&template=${sty.body.data.source.id}`)
  check('template tanpa dokumen utama: 400 dengan pesan jelas', nod.status === 400 && nod.body.error.details.code === 'TEMPLATE_NO_DOCUMENT', nod.body)
  await U.C.json('DELETE', `/api/projects/${pid}/target/sources/${tid}`)
  check('sesudah template dihapus: 404', (await U.C.json('GET', `${url}?format=json&template=${tid}`)).status === 404)

  await mc.close()
  finish()
})().catch((e) => { console.error('FATAL', e); process.exit(1) })
