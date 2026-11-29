/* eslint-env node, browser */
// UI tab Chat: streaming, tool, hentikan, galat penyedia, koneksi terputus, riwayat, kuota habis, mobile. Penyedia AI palsu.
const { BASE, ObjectId, sleep, rec, body, waitText, clickText, noOverflow, shot, register, login, run } = require('./ui-lib')

async function send(p, text) {
  await p.click('#chat-input')
  await p.keyboard.down('Control'); await p.keyboard.press('KeyA'); await p.keyboard.up('Control'); await p.keyboard.press('Backspace')
  await p.type('#chat-input', text)
  await p.keyboard.press('Enter')
}
const hasButton = (P, re) => P.evaluate((re) => [...document.querySelectorAll('button')].some((b) => new RegExp(re).test(b.innerText.trim())), re)

run(async ({ P, db, errors }) => {
  const email = `uichat${Date.now()}@ui.test`
  const user = await register(db, { name: 'UI Chat', email, ip: '198.19.7.7' })
  await login(P, email)
  const pid = await P.evaluate(async () => (await (await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Proyek UI Chat' }) })).json()).data.project._id)
  const src = '# Judul\n\n## Abstract\nIni abstrak uji chat.\n\n## Introduction\nIsi.\n'
  await P.evaluate(async (id, s) => { await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRevision: 0, source: s }) }) }, pid, src)
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')

  // ---- tab Chat
  rec('tab Chat ada di workspace', await clickText(P, 'button', 'Chat'))
  await P.waitForSelector('#chat-input')
  rec('keadaan kosong tampil', await waitText(P, 'Belum ada percakapan'))
  rec('textarea chat berlabel (sr-only) dan log punya aria-label', await P.evaluate(() => !!document.querySelector('label[for="chat-input"]') && !!document.querySelector('[role=log][aria-label="Percakapan"]')))
  rec('usage tampil dengan penanda batas sementara', await waitText(P, 'batas sementara'))

  // ---- kirim biasa
  await send(P, 'Halo asisten, apa kabar?')
  rec('balasan streaming selesai (label provider palsu)', await waitText(P, 'Anda menulis: Halo asisten'))
  rec('badge "Provider palsu (uji), bukan Claude" tampil', (await body(P)).includes('Provider palsu (uji), bukan Claude'))
  rec('pemakaian bertambah (1/30 pesan)', await waitText(P, '1/30 pesan'))

  // ---- tool
  await send(P, '[[tool:read_section {"section":"abstract"}]] baca')
  rec('tool read_section dipanggil dan tampil di pesan', await waitText(P, 'tool: read_section') && await waitText(P, 'Ini abstrak uji chat'))

  // ---- hentikan
  await send(P, '[[slow]] jawab panjang')
  await waitText(P, 'Hentikan')
  await sleep(700)
  rec('tombol Hentikan tampil saat streaming', await clickText(P, 'button', 'Hentikan'))
  rec('setelah dihentikan: status "dihentikan" + notifikasi', await waitText(P, 'dihentikan') && await waitText(P, 'Dihentikan. Teks yang sudah diterima tetap disimpan.'))
  await sleep(800)

  // ---- galat provider + coba lagi
  await send(P, '[[error:PROVIDER_ERROR]] uji galat')
  rec('galat provider tampil jelas (bukan jawaban sukses)', await waitText(P, 'Penyedia AI sedang mengalami gangguan.'))
  rec('tombol "Coba lagi" muncul setelah gagal', await hasButton(P, '^Coba lagi$'))

  // ---- koneksi terputus + coba lagi tanpa pesan ganda
  const userMessages = () => db.collection('messages').countDocuments({ projectId: new ObjectId(pid), role: 'user' })
  const before = await userMessages()
  await P.setRequestInterception(true)
  let aborted = false
  const handler = (r) => { if (!aborted && r.url().includes('/chat') && r.method() === 'POST') { aborted = true; r.abort('connectionreset') } else r.continue() }
  P.on('request', handler)
  await send(P, 'Pesan saat koneksi terputus')
  rec('koneksi terputus: pesan jelas + tombol Coba lagi', await waitText(P, 'Koneksi terputus sebelum jawaban selesai') && await hasButton(P, '^Coba lagi$'))
  await clickText(P, 'button', 'Coba lagi')
  rec('coba lagi berhasil setelah koneksi pulih', await waitText(P, 'Anda menulis: Pesan saat koneksi terputus'))
  P.off('request', handler); await P.setRequestInterception(false)
  const after = await userMessages()
  rec('tidak ada pesan user ganda akibat retry (tepat +1)', after === before + 1, `${before}->${after}`)

  // ---- pindah tab saat streaming tidak memutus stream
  await send(P, '[[slow]] pindah tab')
  await waitText(P, 'Hentikan'); await sleep(500)
  await clickText(P, 'button', 'Naskah'); await sleep(1500); await clickText(P, 'button', 'Chat')
  rec('pindah tab Naskah-Chat saat streaming: stream tetap hidup (tombol Hentikan masih ada / selesai)', await hasButton(P, 'Hentikan|Kirim'))
  await clickText(P, 'button', 'Hentikan'); await sleep(1000)

  // ---- reload: riwayat bertahan
  await P.reload({ waitUntil: 'networkidle2' }); await P.waitForSelector('textarea[aria-label="Editor naskah"]'); await clickText(P, 'button', 'Chat'); await P.waitForSelector('#chat-input')
  rec('setelah reload riwayat termuat dari server', await waitText(P, 'Anda menulis: Halo asisten') && await waitText(P, 'dihentikan'))

  // ---- kuota habis
  await db.collection('users').updateOne({ _id: user._id }, { $set: { 'usage.periodStart': new Date(), 'usage.messagesUsed': 100000 } })
  await send(P, 'Pesan setelah kuota habis')
  rec('kuota habis: pesan galat jelas dan pesan lokal dibuang', await waitText(P, 'Kuota pemakaian AI bulan ini habis') && !(await body(P)).includes('Pesan setelah kuota habis'))

  // ---- mobile 375
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal di tab Chat', await noOverflow(P))
  await shot(P, 'chat-mobile.png')
  await P.setViewport({ width: 1280, height: 900 }); await shot(P, 'chat-desktop.png')

  rec('tidak ada pageerror JS', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})
