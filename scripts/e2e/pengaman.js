// Uji HTTP pengaman produksi: pendaftaran dengan undangan sekali pakai, email wajib terverifikasi, kuota gambar per akun dan total.
// Server uji dijalankan dengan REGISTRATION_MODE kosong (produksi: invite). Lihat scripts/qa/gate.sh.
const bcrypt = require('bcryptjs')
const { BASE, PASSWORD, Client, ObjectId, connectDb, check, finish } = require('./lib')
const { makePng } = require('../../packages/figures/test/fixtures')

const MB = 1024 * 1024
let n = 0
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
const mail = (name) => `${name}${Date.now()}${++n}@e2e.test`.toLowerCase()

;(async () => {
  const { mc, db } = await connectDb()
  const users = db.collection('users')
  // Pengguna dibuat langsung di database karena pendaftaran publik memang tertutup pada server ini.
  async function account(name, extra = {}) {
    const email = mail(name)
    await users.insertOne({ name: 'E2E ' + name, email, password: await bcrypt.hash(PASSWORD, 4), role: 'user', isActive: true, emailVerified: true, subscription: { plan: 'pro', isActive: true, endDate: new Date(Date.now() + 365 * 864e5) }, trialPapersCreated: 0, createdAt: new Date(), ...extra })
    const C = new Client()
    await C.login(email)
    return { C, email, id: (await users.findOne({ email }))._id }
  }
  const register = async (body, headers = {}) => {
    const r = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip(), ...headers }, body: JSON.stringify({ name: 'Daftar Uji', password: PASSWORD, ...body }) })
    return { status: r.status, body: await r.json().catch(() => null) }
  }
  const code = (r) => r.body?.error?.details?.code

  await db.collection('settings').deleteOne({ _id: 'storage' })
  await db.collection('figures').deleteMany({})
  const SA = await account('super', { role: 'superadmin' })
  const AD = await account('admin', { role: 'admin' })
  const U = await account('biasa')

  // ---- undangan
  const e1 = mail('tanpa')
  const none = await register({ email: e1 })
  check('tanpa kode: 403 INVITE_INVALID, akun tidak dibuat (default produksi = invite)', none.status === 403 && code(none) === 'INVITE_INVALID' && !(await users.findOne({ email: e1 })), none.body)
  const wrong = await register({ email: mail('salah'), inviteCode: 'ABCD-EFGH-JKMN-PQRS' })
  const junk = await register({ email: mail('sampah'), inviteCode: { $ne: null } })
  check('kode salah atau bukan teks: 403', wrong.status === 403 && junk.status === 403, [wrong.status, junk.status])
  const page = await (await fetch(BASE + '/register')).text()
  check('halaman daftar meminta kode undangan', page.includes('Kode undangan'))

  const anon = new Client()
  const st = [(await anon.json('GET', '/api/admin/invites')).status, (await anon.json('POST', '/api/admin/invites', {})).status, (await U.C.json('GET', '/api/admin/invites')).status, (await U.C.json('POST', '/api/admin/invites', { count: 1 })).status]
  check('kelola kode: tanpa login 401, pengguna biasa 403', st.join(',') === '401,401,403,403', st)
  const foreign = await AD.C.json('POST', '/api/admin/invites', { count: 1 }, { origin: 'https://jahat.example' })
  check('buat kode dari Origin asing: 403', foreign.status === 403, foreign.status)
  const badCount = [await AD.C.json('POST', '/api/admin/invites', { count: 21 }), await AD.C.json('POST', '/api/admin/invites', { days: 0 }), await AD.C.json('POST', '/api/admin/invites', { note: 'x'.repeat(121) })]
  check('jumlah, masa berlaku, dan catatan di luar batas ditolak', badCount.every((r) => r.status === 400), badCount.map((r) => r.status))

  const made = await AD.C.json('POST', '/api/admin/invites', { count: 4, days: 7, note: 'uji' })
  const codes = made.body?.data?.codes || []
  check('admin membuat 4 kode', made.status === 201 && codes.length === 4 && new Set(codes).size === 4, made.status)
  const stored = await db.collection('invitecodes').find().toArray()
  check('hanya hash yang disimpan', stored.length >= 4 && !JSON.stringify(stored).includes(codes[0]) && !JSON.stringify(stored).includes(codes[0].replace(/-/g, '')))
  const list = await AD.C.json('GET', '/api/admin/invites')
  check('daftar kode tidak memuat kode asli', list.body.data.mode === 'invite' && !JSON.stringify(list.body).includes(codes[0]) && !JSON.stringify(list.body).includes('codeHash'))

  const e2 = mail('undang')
  const ok = await register({ email: e2, inviteCode: codes[0].toLowerCase().replace(/-/g, ' ') })
  const u2 = await users.findOne({ email: e2 })
  check('kode sah (huruf kecil, berspasi): akun dibuat, belum terverifikasi', ok.status === 201 && u2 && u2.emailVerified !== true, ok.body)
  const reuse = await register({ email: mail('ulang'), inviteCode: codes[0] })
  check('kode yang sama tidak dapat dipakai dua kali', reuse.status === 403, reuse.status)
  const race = await Promise.all(Array.from({ length: 6 }, (_, i) => register({ email: mail(`balap${i}`), inviteCode: codes[1] })))
  check('6 pendaftaran serentak dengan satu kode: tepat 1 berhasil', race.filter((r) => r.status === 201).length === 1 && (await users.countDocuments({ email: /^balap/ })) === 1, race.map((r) => r.status))
  const dupe = await register({ email: e2, inviteCode: codes[2] })
  const dupeAgain = await register({ email: mail('sesudah'), inviteCode: codes[2] })
  check('email sudah terdaftar: respons sama dan kode tetap terpakai (tidak membocorkan akun)', dupe.status === 201 && dupe.body.data.message === ok.body.data.message && dupeAgain.status === 403, [dupe.status, dupeAgain.status])

  const active = (await AD.C.json('GET', '/api/admin/invites')).body.data.invites
  const usedRow = active.find((i) => i.usedBy === e2)
  check('daftar menampilkan pemakai kode', usedRow && usedRow.status === 'used', active.map((i) => i.status))
  check('kode terpakai tidak dapat dicabut', (await AD.C.json('DELETE', `/api/admin/invites/${usedRow.id}`)).status === 404)
  const unused = active.find((i) => i.status === 'active')
  check('cabut kode belum terpakai', (await AD.C.json('DELETE', `/api/admin/invites/${unused.id}`)).status === 200 && (await register({ email: mail('cabut'), inviteCode: codes[3] })).status === 403)
  const exp = (await AD.C.json('POST', '/api/admin/invites', {})).body.data.codes[0]
  await db.collection('invitecodes').updateOne({ usedAt: null }, { $set: { expiresAt: new Date(Date.now() - 1000) } })
  check('kode kedaluwarsa ditolak', (await register({ email: mail('basi'), inviteCode: exp })).status === 403)

  // ---- email wajib terverifikasi
  const V = new Client()
  await V.login(e2)
  const pid = (await V.json('POST', '/api/projects', { title: 'Paper belum verifikasi' })).body?.data?.project?._id
  check('akun belum terverifikasi tetap dapat membuat paper', Boolean(pid))
  const up = (C, p, bytes) => C.f(`/api/projects/${p}/figures`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': 'a.png' }, body: bytes })
  const blocked = [
    await (async () => { const r = await up(V, pid, makePng(8, 8)); return { status: r.status, body: await r.json() } })(),
    await V.json('POST', `/api/projects/${pid}/chat`, { clientRequestId: 'verif-uji-0001', content: 'halo' }),
    await V.json('POST', `/api/projects/${pid}/report`),
    await V.json('POST', `/api/projects/${pid}/coach/pendahuluan/draft`),
    await V.json('POST', `/api/projects/${pid}/target/sources/000000000000000000000000/extract`)
  ]
  check('unggah gambar, chat, laporan, draf pemandu, ekstraksi aturan: 403 EMAIL_UNVERIFIED', blocked.every((r) => r.status === 403 && code(r) === 'EMAIL_UNVERIFIED'), blocked.map((r) => [r.status, code(r)]))
  const traces = await Promise.all(['figures', 'messages', 'readinessreports', 'coachdrafts', 'usageledgers'].map((c) => db.collection(c).countDocuments({ userId: u2._id })))
  check('penolakan tidak meninggalkan data atau pemakaian AI', traces.every((c) => c === 0), traces)
  const me = await V.json('GET', '/api/auth/me')
  check('status verifikasi tersedia untuk pemberitahuan', me.body.data.emailVerified === false)
  await users.updateOne({ _id: u2._id }, { $set: { emailVerified: true } })
  const after = await up(V, pid, makePng(8, 8))
  const chat = await V.f(`/api/projects/${pid}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clientRequestId: 'verif-uji-0002', content: 'halo' }) })
  await chat.text()
  check('sesudah terverifikasi (tanpa masuk ulang): unggah 201 dan chat 200', after.status === 201 && chat.status === 200, [after.status, chat.status])

  // ---- kuota gambar
  const Q = await account('kuota')
  const mk = async (C, title) => (await C.json('POST', '/api/projects', { title })).body.data.project._id
  const q1 = await mk(Q.C, 'Kuota satu')
  const q2 = await mk(Q.C, 'Kuota dua')
  const filler = (userId, bytes, tag) => db.collection('figures').insertOne({ userId, projectId: new ObjectId(), name: 'isi.png', label: `fig:${tag}`, stem: `fig-${tag}`, mime: 'image/png', width: 1, height: 1, bytes, data: Buffer.from([0]), createdAt: new Date() })
  const usage = async (userId) => (await db.collection('figures').aggregate([{ $match: userId ? { userId } : {} }, { $group: { _id: null, b: { $sum: '$bytes' } } }]).toArray())[0]?.b || 0
  const send = async (C, p) => { const r = await up(C, p, makePng(8, 8)); return { status: r.status, body: await r.json() } }
  await filler(Q.id, 25 * MB - 20, 'penuh')
  const over = await send(Q.C, q1)
  check('di atas 25 MB per akun (lintas paper): 409 USER_QUOTA', over.status === 409 && code(over) === 'USER_QUOTA' && /25 MB/.test(over.body.error.message), over.body)
  check('paper lain pada akun yang sama juga ditolak', code(await send(Q.C, q2)) === 'USER_QUOTA')
  await db.collection('figures').deleteMany({ userId: Q.id })
  const one = await send(Q.C, q1)
  const size = one.body.data.figure.bytes
  await filler(Q.id, 25 * MB - size * 3, 'hampir')
  const burst = await Promise.all(Array.from({ length: 6 }, (_, i) => send(Q.C, i % 2 ? q1 : q2)))
  check('unggahan serentak tidak pernah melampaui 25 MB', (await usage(Q.id)) <= 25 * MB, [await usage(Q.id), 25 * MB, burst.map((r) => r.status)])

  const sst = [(await anon.json('GET', '/api/admin/storage')).status, (await U.C.json('PUT', '/api/admin/storage', { figureTotalMb: 9 })).status, (await AD.C.json('PUT', '/api/admin/storage', { figureTotalMb: 9 })).status, (await SA.C.json('PUT', '/api/admin/storage', { figureTotalMb: 9 }, { origin: 'https://jahat.example' })).status]
  check('batas total: hanya superadmin (401, 403, 403, Origin asing 403)', sst.join(',') === '401,403,403,403', sst)
  const invalid = []
  for (const v of [-1, 1.5, '10', 100001, null]) invalid.push((await SA.C.json('PUT', '/api/admin/storage', { figureTotalMb: v })).status)
  check('nilai batas tidak sah: 400', invalid.every((s) => s === 400), invalid)
  await db.collection('figures').deleteMany({})
  const def = await SA.C.json('GET', '/api/admin/storage')
  check('batas total bawaan 500 MB', def.body.data.figureTotalMb === 500 && def.body.data.usedBytes === 0, def.body)
  await SA.C.json('PUT', '/api/admin/storage', { figureTotalMb: 1 })
  await filler(new ObjectId(), MB - 10, 'lain')
  const T = await account('total')
  const t1 = await mk(T.C, 'Total')
  const full = await send(T.C, t1)
  check('batas total seluruh akun: 409 TOTAL_QUOTA untuk akun yang masih kosong', full.status === 409 && code(full) === 'TOTAL_QUOTA', full.body)
  await SA.C.json('PUT', '/api/admin/storage', { figureTotalMb: 2 })
  check('menaikkan batas langsung berlaku', (await send(T.C, t1)).status === 201)
  await SA.C.json('PUT', '/api/admin/storage', { figureTotalMb: 0 })
  check('batas 0 menghentikan unggahan baru', code(await send(T.C, t1)) === 'TOTAL_QUOTA')
  await db.collection('settings').deleteOne({ _id: 'storage' })
  await db.collection('figures').deleteMany({})

  // ---- penghapusan akun melepas tautan, kode tetap tidak dapat dipakai
  const del = await V.json('DELETE', '/api/account', { confirmText: 'HAPUS', confirmEmail: e2, password: PASSWORD })
  const links = await db.collection('invitecodes').countDocuments({ usedBy: u2._id })
  check('hapus akun: tautan pada kode dilepas, kode tetap terpakai', del.status === 200 && links === 0 && (await register({ email: mail('bekas'), inviteCode: codes[0] })).status === 403, [del.status, del.body?.error])

  await mc.close()
  finish()
})().catch((e) => {
  console.error('FATAL', e)
  process.exit(1)
})
