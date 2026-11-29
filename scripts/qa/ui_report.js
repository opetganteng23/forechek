/* eslint-env node, browser */
// UI tab Kesiapan: pemilih venue, provenance, laporan, critical blocker, riwayat, tanpa naskah, mobile. Penilai palsu.
const { BASE, sleep, rec, body, waitText, autoConfirm, clickText, noOverflow, shot, register, login, run } = require('./ui-lib')

const MD = `# Deteksi Anomali Jaringan

**Keywords:** anomaly detection, autoencoder, IoT

## Abstract
${'This paper proposes a lightweight autoencoder for network anomaly detection on constrained IoT gateways and evaluates it. '.repeat(8)}

## Introduction
${'Network anomalies threaten constrained IoT deployments and prior detectors require heavy hardware. '.repeat(4)} Lihat \\cite{karangan2025x}.

## Methodology
${'We train a three layer autoencoder on benign traffic windows and threshold the reconstruction error. '.repeat(4)}

## Results
${'The detector reaches an F1 score of 0.94 on the test traces and outperforms the baseline. '.repeat(4)}

## Conclusion
${'A lightweight autoencoder is sufficient for gateway level anomaly detection in practice. '.repeat(3)}

## References
[1] A. Author, "Title," IEEE Access, 2020.
`
const EDITOR = 'textarea[aria-label="Editor naskah"]'
const newProject = (P, title) => P.evaluate(async (title) => (await (await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }) })).json()).data?.project?._id, title)

run(async ({ P, db, errors }) => {
  const email = `uirep${Date.now()}@ui.test`
  await register(db, { name: 'UI Report', email, ip: '198.19.10.10' })
  // langganan aktif: skrip ini memakai dua paper (jatah trial hanya satu)
  await db.collection('users').updateOne({ email }, { $set: { 'subscription.plan': 'pro', 'subscription.isActive': true, 'subscription.endDate': new Date(Date.now() + 365 * 864e5) } })
  await login(P, email)
  const select = async (sel, val) => { await P.select(sel, val); await autoConfirm(P) }
  const open = async (id) => { await P.goto(`${BASE}/dashboard/projects/${id}`, { waitUntil: 'networkidle2' }); await P.waitForSelector(EDITOR) }

  const pid = await newProject(P, 'Proyek UI Laporan')
  await P.evaluate(async (id, md) => { await fetch(`/api/projects/${id}/versions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRevision: 0, source: md }) }) }, pid, MD)
  await open(pid)

  rec('tab Kesiapan ada', await clickText(P, 'button', 'Kesiapan'))
  await P.waitForSelector('#venue-select')
  rec('penjelasan: bantuan, bukan prediksi; provisional', await waitText(P, 'bukan prediksi') && (await body(P)).includes('provisional'))
  rec('pemilih venue berlabel dan memuat 4 venue + tanpa venue', await P.waitForFunction(() => !!document.querySelector('label[for="venue-select"]') && document.querySelectorAll('#venue-select option').length === 5, { timeout: 15000, polling: 200 }).then(() => true, () => false))

  await select('#venue-select', 'ieee-conference-generic')
  rec('memilih venue menampilkan peringatan aturan BELUM dapat dipercaya', await waitText(P, 'Aturan venue ini belum dapat dipercaya') && (await body(P)).includes('Label "siap" tidak akan diberikan'))
  rec('sumber aturan dan provenance ditampilkan; tautan aman (rel noopener)', (await body(P)).includes('IEEE Conference Author Center') && await P.evaluate(() => [...document.querySelectorAll('a[target=_blank]')].every((a) => /noopener/.test(a.rel))))
  const saved = await P.evaluate(async (id) => (await (await fetch(`/api/projects/${id}`)).json()).data.project.venueSlug, pid)
  rec('pilihan venue tersimpan di proyek', saved === 'ieee-conference-generic', saved)

  await clickText(P, 'button', 'Jalankan pemeriksaan kesiapan')
  rec('status proses tampil', await waitText(P, 'Memeriksa...') || await waitText(P, 'Ringkasan kesiapan'))
  rec('hasil laporan muncul: Ringkasan kesiapan + PROVISIONAL', await waitText(P, 'Ringkasan kesiapan') && await waitText(P, 'PROVISIONAL'))
  const t = await body(P)
  rec('catatan formula + persetujuan belum ada ditampilkan', t.includes('Belum disetujui Product Owner'))
  rec('label bukan "Siap" (venue belum diverifikasi + blocker)', !/Siap\s+\d/.test(t) && (t.includes('Revisi') || t.includes('Belum siap') || t.includes('Tidak dapat dinilai')))
  rec('critical blocker sitasi yatim tampil', t.includes('Critical blocker') && t.includes('Sitasi tanpa referensi terdaftar'))
  rec('pemeriksaan deterministik dikelompokkan, ada status dan bukti baris', t.includes('Pemeriksaan deterministik') && /baris \d+:/.test(t) && t.includes('Gagal'))
  rec('kriteria rubrik: skor atau alasan tidak dinilai; bukti kutipan dengan baris', t.includes('Kriteria rubrik') && /"[^"]{20,}" \(\w+, baris \d+\)/.test(t))
  rec('penilai palsu ditandai jelas', t.includes('Penilai palsu (uji), bukan Claude'))
  rec('keterbatasan dan keterlacakan versi tampil', t.includes('Keterbatasan') && t.includes('rubric-provisional') && t.includes('ieee-conference-generic v1'))
  rec('riwayat laporan menampilkan laporan ini', await waitText(P, 'naskah v1') && (await body(P)).includes('ieee-conference-generic'))

  // venue Scopus -> deklarasi wajib
  await select('#venue-select', 'scopus-generic'); await sleep(800)
  await clickText(P, 'button', 'Jalankan pemeriksaan kesiapan')
  rec('venue Scopus: deklarasi wajib belum ada ditandai critical', await waitText(P, 'Deklarasi wajib venue belum ditemukan') || await waitText(P, 'Deklarasi wajib belum ditemukan'))

  // tanpa naskah -> pesan jelas
  await open(await newProject(P, 'Kosong'))
  await clickText(P, 'button', 'Kesiapan'); await P.waitForSelector('#venue-select')
  await clickText(P, 'button', 'Jalankan pemeriksaan kesiapan')
  rec('proyek tanpa naskah: pesan jelas (bukan galat umum)', await waitText(P, 'Proyek belum memiliki naskah tersimpan'))

  // mobile
  await open(pid)
  await clickText(P, 'button', 'Kesiapan'); await P.waitForSelector('#venue-select'); await sleep(800)
  await P.click('ul button').catch(() => {}); await sleep(800)
  await P.setViewport({ width: 375, height: 812 }); await sleep(600)
  rec('mobile 375px: tanpa overflow horizontal di tab Kesiapan', await noOverflow(P))
  await shot(P, 'report-mobile.png')
  await P.setViewport({ width: 1280, height: 900 }); await shot(P, 'report-desktop.png')
  rec('tidak ada pageerror JS', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
})
