// Uji HTTP Tahap 11: pemandu penulisan (kepemilikan, batas, Origin, penjaga draf, persetujuan, kuota, penghapusan). AI palsu.
const { ObjectId } = require('mongodb')
const { connectDb, makeUser, check, finish, Client, PASSWORD } = require('./lib')

const MS = '# Naskah Pandu\n\n## Pendahuluan\nIsi lama buatan penulis.\n\n## Daftar Pustaka\n[1] A. Author, "T," 2020.\n'
const FAKE = 'Kami mengumpulkan 120 citra daun. Citra diberi label secara manual. Akurasi mencapai 99 persen. Model ResNet dipakai. Penelitian lain mendukung hal ini [@palsu2020].'
const kode = (t) => `[[kode:${[...Buffer.from(t, 'utf8')].map((b) => String.fromCharCode(97 + (b >> 4), 97 + (b & 15))).join('')}]]`
const ANSWERS = { data: `Kami mengumpulkan 120 citra daun. ${kode(FAKE)}`, langkah: 'Citra diberi label secara manual.', ukur: 'Akurasi dihitung pada data uji.' }

;(async () => {
  const { mc, db } = await connectDb()
  const U = await makeUser(db, 't11a')
  const O = await makeUser(db, 't11b')
  const anon = new Client()
  const mk = async (C, title) => (await C.json('POST', '/api/projects', { title })).body.data.project._id
  const pid = await mk(U.C, 'Pandu satu')
  const oid = new ObjectId(pid)
  const base = `/api/projects/${pid}/coach`
  const count = (q = { projectId: oid }) => db.collection('coachdrafts').countDocuments(q)
  const versions = () => db.collection('manuscriptversions').countDocuments({ projectId: oid })

  const o0 = await U.C.json('GET', base)
  check('awal: 7 bagian dengan pertanyaan tetap, belum ada draf', o0.status === 200 && o0.body.data.sections.length === 7 && o0.body.data.sections.every((s) => s.questions.length >= 3 && !s.draft) && o0.body.data.hasManuscript === false, o0.body)

  const routes = [['GET', base], ['PUT', `${base}/methodology`], ['DELETE', `${base}/methodology`], ['POST', `${base}/methodology/draft`], ['POST', `${base}/methodology/apply`]]
  const un = []
  const foreign = []
  const cross = []
  for (const [m, u] of routes) {
    const b = m === 'GET' ? undefined : { answers: {}, text: 'x', mode: 'append', baseRevision: 0, reviewed: true }
    un.push((await anon.json(m, u, b)).status)
    foreign.push((await O.C.json(m, u, b)).status)
    if (m !== 'GET') cross.push((await U.C.json(m, u, b, { origin: 'https://evil.example' })).status)
  }
  check('tanpa login: 401 di semua rute pemandu', un.every((s) => s === 401), un)
  check('pengguna lain: 404 di semua rute pemandu', foreign.every((s) => s === 404), foreign)
  check('Origin asing: 403 di semua rute yang mengubah', cross.every((s) => s === 403), cross)
  check('bagian tidak dikenal: 404', (await U.C.json('PUT', `${base}/references`, { answers: {} })).status === 404)
  check('pertanyaan asing atau tipe salah: 400', (await U.C.json('PUT', `${base}/methodology`, { answers: { asing: 'x' } })).status === 400 && (await U.C.json('PUT', `${base}/methodology`, { answers: { data: 1 } })).status === 400)
  check('jawaban terlalu panjang dan badan berlebih: 413', (await U.C.json('PUT', `${base}/methodology`, { answers: { data: 'a'.repeat(2001) } })).status === 413 && (await U.C.json('PUT', `${base}/methodology`, { answers: { data: 'a'.repeat(50000) } })).status === 413)

  await U.C.json('PUT', `${base}/methodology`, { answers: { data: ANSWERS.data } })
  const inc = await U.C.json('POST', `${base}/methodology/draft`)
  check('pertanyaan wajib belum lengkap: 400 ANSWERS_INCOMPLETE tanpa pemakaian', inc.status === 400 && inc.body.error.details.code === 'ANSWERS_INCOMPLETE' && (await db.collection('usageledgers').countDocuments({ userId: U.id })) === 0, inc.body)

  await U.C.json('POST', `/api/projects/${pid}/versions`, { baseRevision: 0, source: MS })
  await U.C.json('PUT', `${base}/methodology`, { answers: ANSWERS })
  const d = await U.C.json('POST', `${base}/methodology/draft`)
  const draft = d.body?.data?.draft
  check('draf: hanya kalimat dari jawaban; 3 kalimat karangan dibuang dengan alasan', d.status === 201 && draft.text === 'Kami mengumpulkan 120 citra daun. Citra diberi label secara manual.' && draft.removed.length === 3 && draft.removed.map((r) => r.code).sort().join() === 'CITATION,NUMBER,TERM' && draft.provider === 'fake', d.body)
  check('draf tidak mengubah naskah', (await versions()) === 1)
  const ledger = await db.collection('usageledgers').find({ userId: U.id, task: 'coach' }).toArray()
  check('kuota: satu baris buku besar tugas coach, satu pesan', ledger.length === 1 && ledger[0].billedMessages === 1 && ledger[0].billedTokens > 0, ledger)

  const apply = (key, body) => U.C.json('POST', `${base}/${key}/apply`, body)
  const good = { text: draft.text, mode: 'append', baseRevision: 1, reviewed: true }
  const nr = await apply('methodology', { ...good, reviewed: false })
  const cit = await apply('methodology', { ...good, text: 'Lihat [@palsu2020].' })
  const head = await apply('methodology', { ...good, text: '## Judul sisipan' })
  check('tanpa pernyataan sudah diperiksa, sitasi palsu, atau judul sisipan: 400', [nr, cit, head].map((r) => r.body.error.details?.code).join() === 'NOT_REVIEWED,CITATION_NOT_VERIFIED,STRUCTURE_CHANGED', [nr.body, cit.body, head.body])
  check('revisi usang: 409', (await apply('methodology', { ...good, baseRevision: 0 })).status === 409)
  check('belum ada draf untuk bagian lain: 409 NO_DRAFT', (await apply('results', good)).body.error.details?.code === 'NO_DRAFT')
  check('semua penolakan tidak mengubah naskah', (await versions()) === 1)
  const ok = await apply('methodology', good)
  const after = (await U.C.json('GET', `/api/projects/${pid}`)).body.data.currentVersion
  check('bagian baru: versi 2, disisipkan sebelum daftar pustaka, asal tercatat', ok.status === 200 && ok.body.data.versionNumber === 2 && after.source.indexOf('## Metode') > 0 && after.source.indexOf('## Metode') < after.source.indexOf('## Daftar Pustaka') && after.origin === 'ai_edit_accepted' && /pemandu/.test(after.note), [ok.body, after])

  // bagian yang sudah ada: usulan edit
  await U.C.json('PUT', `${base}/introduction`, { answers: { masalah: 'Penyakit daun sulit dikenali petani.', penting: 'Petani kehilangan hasil panen.', tujuan: 'Kami mengenali penyakit daun dari citra.' } })
  const d2 = (await U.C.json('POST', `${base}/introduction/draft`)).body.data.draft
  const p = await apply('introduction', { text: d2.text, mode: 'append', reviewed: true })
  check('bagian lama: menjadi usulan edit, naskah belum berubah', p.status === 200 && p.body.data.applied === 'proposal' && (await versions()) === 2, p.body)
  const acc = await U.C.json('POST', `/api/projects/${pid}/edits/${p.body.data.editId}/accept`, { baseRevision: 2 })
  const v3 = (await U.C.json('GET', `/api/projects/${pid}`)).body.data.currentVersion
  check('usulan diterima di alur Edit: versi 3 memuat isi lama dan draf', acc.status === 200 && v3.number === 3 && v3.source.includes('Isi lama buatan penulis.') && v3.source.includes('Penyakit daun sulit dikenali'), acc.body)

  await U.C.json('PUT', `${base}/methodology`, { answers: { ...ANSWERS, alat: 'Kamera ponsel.' } })
  check('jawaban baru menghapus draf lama', !(await U.C.json('GET', base)).body.data.sections.find((s) => s.key === 'methodology').draft)

  // galat, draf kosong, kuota, batas laju
  const put = (a) => U.C.json('PUT', `${base}/results`, { answers: { angka: a } })
  await put(`Akurasi 0,91 pada data uji. ${kode('Akurasi mencapai 99 persen.')}`)
  const empty = await U.C.json('POST', `${base}/results/draft`)
  check('semua kalimat karangan: 409 DRAFT_EMPTY, tanpa draf', empty.status === 409 && empty.body.error.details.code === 'DRAFT_EMPTY', empty.body)
  await put('Akurasi 0,91 pada data uji. [[error:PROVIDER_ERROR]]')
  const er = await U.C.json('POST', `${base}/results/draft`)
  check('galat penyedia: 502 tanpa rincian internal', er.status === 502 && !/galat uji/.test(JSON.stringify(er.body)), er.body)
  await db.collection('users').updateOne({ _id: U.id }, { $set: { 'usage.periodStart': new Date(), 'usage.messagesUsed': 100000 } })
  await put('Akurasi 0,91 pada data uji.')
  check('kuota habis: 403 QUOTA_EXCEEDED', (await U.C.json('POST', `${base}/results/draft`)).body.error.code === 'QUOTA_EXCEEDED')
  const limited = []
  for (let i = 0; i < 8; i++) limited.push((await U.C.json('POST', `${base}/results/draft`)).status)
  check('batas laju draf: 429', limited.includes(429), limited)

  // penghapusan
  const n = await count()
  await U.C.json('DELETE', `${base}/results`)
  check('hapus jawaban satu bagian', (await count()) === n - 1)
  await U.C.json('PATCH', `/api/projects/${pid}`, { status: 'archived' })
  check('paper diarsipkan: simpan jawaban 409', (await put('x')).status === 409)
  await U.C.json('DELETE', `/api/projects/${pid}`)
  check('hapus paper menghapus semua data pemandu', (await count()) === 0)
  const U3 = await makeUser(db, 't11c')
  const p3 = await mk(U3.C, 'Akun')
  await U3.C.json('PUT', `/api/projects/${p3}/coach/results`, { answers: { angka: 'data uji akun' } })
  const del = await U3.C.json('DELETE', '/api/account', { confirmText: 'HAPUS', confirmEmail: U3.email, password: PASSWORD })
  check('hapus akun menghapus data pemandu', del.status === 200 && (await count({ userId: U3.id })) === 0, del.status)

  await mc.close()
  finish()
})().catch((e) => { console.error('FATAL', e); process.exit(1) })
