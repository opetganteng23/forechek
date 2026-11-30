/* eslint-env node, browser */
// UI Tahap 11: pertanyaan pemandu, draf berlabel, kalimat dibuang, pernyataan sudah diperiksa, persetujuan (versi dan usulan).
const { BASE, sleep, rec, body, waitText, noOverflow, shoot, register, login, run } = require('./ui-lib')

const MS = '# Naskah UI Pandu\n\n## Pendahuluan\nIsi lama penulis.\n\n## Daftar Pustaka\n[1] A. Author, "T," 2020.\n'
const FAKE = 'Kami mengumpulkan 120 citra daun. Akurasi mencapai 99 persen.'
const kode = (t) => `[[kode:${[...Buffer.from(t, 'utf8')].map((b) => String.fromCharCode(97 + (b >> 4), 97 + (b & 15))).join('')}]]`
const click = (P, id) => P.evaluate((id) => { const e = document.querySelector(`[data-testid=${id}]`); if (e && !e.disabled) { e.click(); return true } return false }, id)
const tab = (P, label) => P.evaluate((label) => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.trim() === label)?.click(), label)
const confirmOk = async (P) => { await P.waitForSelector('[data-testid=confirm-ok]'); await P.click('[data-testid=confirm-ok]') }
const fill = (P, id, v) => P.$eval(`[data-testid=answer-${id}]`, (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, v)
const disabled = (P, id) => P.$eval(`[data-testid=${id}]`, (e) => e.disabled)

run(async ({ P, db, errors }) => {
  const email = `uit11${Date.now()}@ui.test`
  const user = await register(db, { name: 'UI Pandu', email, ip: '198.19.110.1' })
  await db.collection('users').updateOne({ _id: user._id }, { $set: { 'subscription.plan': 'pro', 'subscription.isActive': true, 'subscription.endDate': new Date(Date.now() + 864e5 * 30) } })
  await login(P, email)
  const pid = await P.evaluate(async (md) => {
    const h = { 'content-type': 'application/json' }
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Proyek UI Pandu' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: h, body: JSON.stringify({ baseRevision: 0, source: md }) })
    return id
  }, MS)
  const overflow = []
  const snap = async (name) => { overflow.push(...(await shoot(P, 'tahap11', name))) }
  const versions = () => db.collection('manuscriptversions').countDocuments({ userId: user._id })
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')
  await tab(P, 'Pandu'); await P.waitForSelector('[data-testid=coach-section]')
  rec('tab Pandu: penjelasan draf hanya dari jawaban dan pertanyaan tampil', (await body(P)).includes('hanya dari jawaban itu') && (await P.$('[data-testid=answer-masalah]')) !== null)
  rec('tombol Susun draf nonaktif sebelum jawaban wajib lengkap', await disabled(P, 'coach-draft'))
  await snap('pandu-kosong')

  await P.select('[data-testid=coach-section]', 'methodology'); await P.waitForSelector('[data-testid=answer-data]')
  await fill(P, 'data', `Kami mengumpulkan 120 citra daun. ${kode(FAKE)}`)
  await fill(P, 'langkah', 'Citra diberi label secara manual.')
  await fill(P, 'ukur', 'Akurasi dihitung pada data uji.')
  await click(P, 'coach-save')
  rec('jawaban disimpan', await waitText(P, 'Jawaban disimpan.'))
  await click(P, 'coach-draft'); await P.waitForSelector('[data-testid=confirm-cancel]')
  rec('susun draf meminta konfirmasi dengan kuota AI', (await body(P)).includes('memakai kuota AI'))
  await P.click('[data-testid=confirm-cancel]'); await sleep(400)
  rec('batal: tidak ada draf', (await P.$('[data-testid=coach-result]')) === null)
  await click(P, 'coach-draft'); await confirmOk(P)
  await P.waitForSelector('[data-testid=coach-result]')
  rec('draf berlabel belum disetujui dan penyedia uji', (await body(P)).includes('Draf AI dari jawaban Anda, belum disetujui') && (await body(P)).includes('bukan Claude'))
  const text = await P.$eval('[data-testid=coach-text]', (e) => e.value)
  await P.$eval('[data-testid=coach-removed]', (d) => { d.open = true })
  rec('kalimat karangan dibuang dan dilaporkan', text === 'Kami mengumpulkan 120 citra daun.' && (await body(P)).includes('99 persen') && (await body(P)).includes('angka yang tidak ada pada jawaban Anda'), text)
  rec('tombol Masukkan nonaktif sebelum menyatakan sudah membaca', await disabled(P, 'coach-apply'))
  await P.$eval('[data-testid=coach-result]', (e) => e.scrollIntoView())
  await snap('pandu-draf')
  await P.click('[data-testid=coach-reviewed]')
  await P.type('[data-testid=coach-text]', ' Data diperiksa.')
  rec('menyunting draf membatalkan pernyataan sudah membaca', !(await P.$eval('[data-testid=coach-reviewed]', (e) => e.checked)) && await disabled(P, 'coach-apply'))
  await P.click('[data-testid=coach-reviewed]'); await click(P, 'coach-apply'); await P.waitForSelector('[data-testid=confirm-cancel]')
  await snap('pandu-konfirmasi')
  await P.click('[data-testid=confirm-cancel]'); await sleep(400)
  rec('batal: naskah tidak berubah', (await versions()) === 1)
  await click(P, 'coach-apply'); await confirmOk(P)
  rec('bagian baru disimpan sebagai versi 2', await waitText(P, 'disimpan sebagai versi 2') && (await versions()) === 2)
  await tab(P, 'Naskah')
  rec('editor naskah memuat bagian baru', await P.waitForFunction(() => document.querySelector('textarea[aria-label="Editor naskah"]')?.value.includes('## Metode'), { timeout: 15000 }).then(() => true, () => false))

  await tab(P, 'Pandu'); await P.waitForSelector('[data-testid=coach-section]')
  await fill(P, 'masalah', 'Penyakit daun sulit dikenali petani.')
  await fill(P, 'penting', 'Petani kehilangan hasil panen.')
  await fill(P, 'tujuan', 'Kami mengenali penyakit daun dari citra.')
  await click(P, 'coach-draft'); await confirmOk(P)
  await P.waitForSelector('[data-testid=coach-result]')
  rec('bagian yang sudah ada menawarkan tambahkan atau ganti', (await body(P)).includes('Tambahkan di akhir bagian') && (await body(P)).includes('Ganti isi bagian'))
  await P.click('[data-testid=coach-reviewed]'); await click(P, 'coach-apply'); await confirmOk(P)
  rec('menjadi usulan edit; naskah belum berubah', await waitText(P, 'Usulan dibuat.') && (await versions()) === 2)
  await P.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Buka tab Edit')?.click())
  rec('tab Edit menampilkan usulan menunggu keputusan', await waitText(P, 'Menunggu keputusan'))
  await tab(P, 'Pandu'); await P.waitForSelector('[data-testid=coach-delete]')
  await click(P, 'coach-delete'); await confirmOk(P)
  rec('hapus jawaban membersihkan formulir', await waitText(P, 'Jawaban dan draf dihapus.') && await P.$eval('[data-testid=answer-masalah]', (e) => e.value === ''))
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
  rec('tidak ada overflow pada tangkapan', overflow.length === 0, overflow.slice(0, 3).join(' | '))
  rec('tidak ada pageerror JS', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})
