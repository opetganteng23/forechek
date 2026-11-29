/* eslint-env node, browser */
// UI tab Indikator: default mati, penjelasan bukan penilaian, hasil deskriptif tanpa vonis, mobile. Literatur fixture.
const { BASE, sleep, rec, body, waitText, autoConfirm, clickText, noOverflow, shot, register, login, run } = require('./ui-lib')
const { CORPUS } = require('../../packages/literature')

const A1 = CORPUS.find((c) => c.doi && c.doi.includes('fx.2021.001'))
const OWN = 'Pengujian dilakukan pada tiga dataset berbeda dengan validasi silang lima lipatan yang dijelaskan secara rinci pada bagian metode penelitian ini. '.repeat(9)
const MD = `# Naskah UI\n\n## Abstract\n${OWN}\n\n## Introduction\nMenurut penelitian terdahulu, ${A1.abstract} Demikian.\n\n${OWN}\n\n## References\n[1] A.\n`
const hasCompute = (P) => P.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.innerText.includes('Hitung indikator')))

run(async ({ P, db, errors }) => {
  const email = `uiind${Date.now()}@ui.test`
  await register(db, { name: 'UI Ind', email, ip: '198.19.30.30' })
  await login(P, email)
  const pid = await P.evaluate(async (md, a1) => {
    const h = { 'content-type': 'application/json' }
    const id = (await (await fetch('/api/projects', { method: 'POST', headers: h, body: JSON.stringify({ title: 'Proyek UI Indikator' }) })).json()).data.project._id
    await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: h, body: JSON.stringify({ baseRevision: 0, source: md }) })
    await fetch(`/api/projects/${id}/references/verify`, { method: 'POST', headers: h, body: JSON.stringify({ doi: a1.doi, title: a1.title, authors: a1.authors.map((a) => `${a.given} ${a.family}`), year: a1.year, add: true }) })
    return id
  }, MD, A1)
  const enabled = () => P.evaluate(async (pid) => (await (await fetch(`/api/projects/${pid}`)).json()).data.project.indicatorsEnabled, pid)
  await P.goto(`${BASE}/dashboard/projects/${pid}`, { waitUntil: 'networkidle2' })
  await P.waitForSelector('textarea[aria-label="Editor naskah"]')

  rec('tab Indikator ada', await clickText(P, 'button', 'Indikator'))
  rec('banner: indikator bukan penilaian, tanpa vonis, tidak masuk skor/ekspor', await waitText(P, 'Indikator, bukan penilaian') && (await body(P)).includes('tidak masuk skor kesiapan') && (await body(P)).includes('tidak ikut diekspor'))
  await P.waitForSelector('input[type=checkbox]')
  rec('default mati: kotak centang tidak dicentang dan tombol hitung tidak ada', !(await P.$eval('input[type=checkbox]', (c) => c.checked)) && !(await hasCompute(P)))
  await P.click('input[type=checkbox]'); await autoConfirm(P)
  rec('mengaktifkan: tombol Hitung indikator muncul dan tersimpan di proyek', await waitText(P, 'Hitung indikator') && (await enabled()) === true)
  await clickText(P, 'button', 'Hitung indikator')
  rec('hasil: ringkasan kecocokan literal ditampilkan dengan angka deskriptif', await waitText(P, 'Ditemukan') && (await body(P)).includes('Bagian yang cocok') && (await body(P)).includes('Variasi panjang kalimat (CV)'))
  rec('keterbatasan ditampilkan; tanpa kata vonis', (await body(P)).includes('Tidak mendeteksi parafrase') && !/plagiat|pasti ditulis|terbukti/i.test(await body(P)))
  rec('tanpa lencana berwarna atau skor gabungan pada hasil', await P.evaluate(() => { const s = document.querySelector('[aria-live="polite"]'); return !!s && !s.querySelector('[class*="bg-green"],[class*="bg-red"],[class*="bg-amber"],[class*="bg-orange"]') && !/skor|score/i.test(s.innerText) }))
  rec('hasil tidak disimpan dinyatakan', (await body(P)).includes('Hasil tidak disimpan'))
  await shot(P, 'indicators-desktop.png')
  await P.setViewport({ width: 375, height: 812 }); await sleep(500)
  rec('mobile 375px: tanpa overflow horizontal', await noOverflow(P))
  await P.setViewport({ width: 1280, height: 900 })
  await P.click('input[type=checkbox]'); await autoConfirm(P); await sleep(800)
  rec('menonaktifkan: hasil hilang dan tombol hitung hilang', !(await hasCompute(P)) && !(await body(P)).includes('Ditemukan') && (await enabled()) === false)
  rec('tidak ada pageerror JS', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})
