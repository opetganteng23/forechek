# Tugas semalaman: Tahap 10 sampai 14

Cabang: `feature/tahap-10-14` (dari `feature/tahap-9-10` pada `90c1547`). Tanpa deploy, tanpa push, server produksi tidak disentuh.

**Catatan untuk pagi hari:** pada 17.28 laptop berjalan dengan baterai (85%, tidak mengisi). Penjaga anti-tidur (`scripts/qa/keep-awake.ps1`) tidak mencegah baterai habis atau siaga karena layar ditutup.

## Rencana per tahap (ringkas)

| Tahap | Lingkup | Berkas utama | Tes | Risiko |
|---|---|---|---|---|
| 10 | Pedoman teks dan template LaTeX menjadi aturan; konfirmasi per aturan; dipakai kesenjangan, kesiapan, daftar periksa | paket baru `packages/targets`, model `TargetSource` dan `TargetRuleSet`, rute `projects/[id]/target`, tab Target | unit (penyedia tiruan, red-team, arsip berbahaya), e2e `tahap10.js`, UI `tahap10-ui.js` | keluaran AI mengarang aturan (ditahan: kutipan dan angka wajib ada di sumber); injeksi prompt |
| 11 | Pemandu penulisan: bank pertanyaan per bagian, draf dari jawaban pengguna, persetujuan lewat alur usulan edit | `packages/coach`, model `CoachDraft`, rute `coach`, tab Pandu | unit (angka dan sitasi karangan ditolak), e2e, UI | model menambah fakta; kuota |
| 12 | Gambar PNG dan JPEG: validasi struktur, buang metadata, alt text, caption, label, pemeriksaan, ikut ekspor | `packages/figures`, model `Figure`, rute `figures`, tab Gambar | unit (berkas rusak, bom piksel, polyglot), e2e, UI | berkas gambar jahat; ukuran |
| 13 | Diagram Mermaid (dirender di peramban, mode ketat) disimpan sebagai gambar; naskah diisikan ke template LaTeX pengguna | model `Diagram`, rute `diagrams`, ekspor template | unit, e2e, UI | pustaka Mermaid besar; XSS pada SVG |
| 14 | Ekspor Word, impor dan ekspor draw.io, grafik dari CSV | `packages/export` (docx), `packages/figures` (drawio, csv) | unit (XXE, injeksi rumus CSV), e2e, UI | XML tak tepercaya |

Di luar lingkup: pemeriksa kemiripan ala Turnitin, skor deteksi AI.

## Log langkah

| Waktu | Tahap | Langkah | Hasil |
|---|---|---|---|
| 11-30 17:28 | 0 | Cabang baru dibuat, penjaga anti-tidur berjalan (PID 18588, batas 12 jam) | selesai |
| 11-30 17:40 | 0 | Baca addendum dan kode, tulis rencana, D17, STATUS | selesai |
| 11-30 17:44 | 10 | Kode, tes unit 17/17, e2e tahap10 42/42, UI 21/21, build dan lint lulus; commit, gerbang penuh dimulai | menunggu gerbang |
| 11-30 18:10 | 10 | Gerbang 1 pada 9046d99: GAGAL 1 dari 27 (tes waktu parser 1,37 dtk; juga gagal tanpa perubahan Tahap 10) | putaran perbaikan 1 |
| 11-30 18:18 | 10 | Parser dipercepat (D17-06), keluaran identik; manuscript 61/61; gerbang diulang | menunggu gerbang |
| 11-30 18:44 | 10 | Gerbang 2 pada b884f04: LULUS 27 dari 27 (unit 524, e2e 480/480, UI 194/194, audit klik 0 masalah). Laporan QA ditulis; P0 dan P1 tidak ada | **Tahap 10 LULUS** |
| 11-30 18:48 | 11 | Mulai (baterai 63%) | berjalan |
| 11-30 18:59 | 11 | Kode, unit coach 10/10, e2e tahap11 27/27, UI 19/19, build lulus (2 pemeriksaan sempat gagal karena rancangan tes: teks tiruan ikut menjadi bahan jawaban); gerbang penuh dimulai | menunggu gerbang |
| 11-30 19:25 | 11 | Gerbang pada 2474440: LULUS 29 dari 29 (unit 534, e2e 507/507, UI 213/213, audit 0 masalah). Perbaikan kecil sesudah gerbang: daftar kata bilangan (O-26), unit 10/10 | **Tahap 11 LULUS** |
| 11-30 19:25 | 12 | Mulai (listrik tersambung) | berjalan |
| 11-30 19:32 | 12 | Kode, unit figures 9/9, export 18/18, e2e tahap12 24/24, UI 13/13 (1 pemeriksaan sempat gagal: batas laju sama dengan batas 30 gambar, dinaikkan ke 40). Tab dibungkus di layar lebar. Gerbang penuh dimulai | menunggu gerbang |
| 11-30 19:55 | 12 | Gerbang pada 56038e4: LULUS 31 dari 31 (unit 543, e2e 531/531, UI 226/226, audit 0 masalah) | **Tahap 12 LULUS** |
| 11-30 19:55 | 13 | Mulai | berjalan |
| 11-30 20:02 | 13 | Kode, unit export 22/22 dan figures 10/10, e2e tahap13 14/14, UI 18/18 (Mermaid dirender sungguhan di Chrome). Mermaid 11.17.2 (D17-07, perlu ditinjau pemilik). Gerbang penuh dimulai | menunggu gerbang |
| 11-30 20:29 | 13 | Gerbang 1 pada 507a54d: GAGAL 1 dari 33 (pemindai teks: tanda panah pada contoh diagram yang tampil) | putaran perbaikan 1 |
| 11-30 20:31 | 13 | Contoh diagram memakai garis tanpa mata panah; pemindai 0 temuan, unit 548/548, UI 18/18; gerbang diulang | menunggu gerbang |
| 11-30 20:54 | 13 | Gerbang 2 pada 2132a11: LULUS 33 dari 33 (unit 548, e2e 545/545, UI 244/244, audit 0 masalah) | **Tahap 13 LULUS** |
| 11-30 20:55 | 14 | Mulai | berjalan |
| 11-30 21:19 | 14 | Temuan P0 sebelum Tahap 14 selesai: pola teks lambat (kubik) di parser yang juga ada di produksi; diperbaiki terpisah (D17-09, commit eca374b; cabang lokal hotfix/redos-teks dari main) | perlu diterapkan pemilik |
| 11-30 21:19 | 14 | Kode, unit 562/562, e2e tahap14 17/17, UI 21/21. Word asli gagal dipakai memverifikasi (otomasi Word menggantung di mesin ini): TIDAK DIVERIFIKASI. Gerbang penuh dimulai | menunggu gerbang |
| 11-30 21:43 | 14 | Gerbang pada a07cf6a: LULUS 35 dari 35 (unit 562, e2e 562/562, UI 265/265, audit 0 masalah) | **Tahap 14 LULUS** |
| 11-30 21:49 | penutup | Pola kuadratik tambahan (daftar pustaka, sitasi, kata kunci) diperbaiki; unit 563/563; setara pada 3,15 juta perbandingan; cabang hotfix/redos-teks diperbarui (unit 498/498) | selesai |
| 11-30 21:50 | penutup | Gerbang penuh cabang hotfix dimulai; laporan Tahap 14 ditulis | menunggu gerbang |
| 11-30 22:09 | penutup | Gerbang penuh hotfix/redos-teks (1b0d5bf): LULUS 25 dari 25 (unit 498, e2e 438/438, UI 173/173) | siap diterapkan pemilik |
| 11-30 22:09 | penutup | Dokumen di-commit; gerbang akhir pada commit akhir cabang fitur dimulai | menunggu gerbang |
| 11-30 22:35 | penutup | Gerbang akhir cabang fitur (bcf74cc): LULUS 35 dari 35 (unit 563, e2e 562/562, UI 265/265, audit 0 masalah) | hijau |

## git log singkat saat penutupan

Commit di bawah ini ditambah satu commit penutup (dokumen saja).

```
bcf74cc docs: laporan Tahap 14 dan ringkasan Tahap 10-14, status, hasil gerbang hotfix
4c2e929 fix(tahap11-14): pola akhiran linear pada pemandu, ekspor Word, dan draw.io
62bb35c fix(keamanan): pola akhiran tak berjangkar pada daftar pustaka, sitasi, kata kunci, judul, dan usulan edit tidak lagi kuadratik (D17-09)
a07cf6a feat(tahap14): ekspor Word, impor dan ekspor draw.io, grafik dari CSV (D17-10)
17c4b1b docs: D17-09 perbaikan pola lambat
eca374b fix(keamanan): hentikan pola teks polinomial yang dapat membekukan server (parser judul, abstrak, LaTeX, komentar XML) (D17-09)
db96fef docs(tahap13): laporan gerbang LULUS pada 2132a11, status
2132a11 fix(tahap13): contoh diagram tanpa tanda panah (pemindai teks tampil)
507a54d feat(tahap13): diagram Mermaid dirender di peramban dan ekspor naskah ke template LaTeX pengguna (D17-07, D17-08)
9540eea docs(tahap12): laporan gerbang LULUS pada 56038e4, status
56038e4 feat(tahap12): unggah gambar PNG/JPEG yang dibersihkan, alt text, pemeriksaan, dan ekspor figures
1b3f455 fix(coach): kata bilangan seratus, seribu, belasan Inggris, dan dozen ikut diperiksa (O-26)
6e0dcb1 docs(tahap11): laporan gerbang LULUS pada 2474440, status
2474440 feat(tahap11): pemandu penulisan per bagian dengan penjaga anti-karangan dan persetujuan penulis
1807b45 docs(tahap10): laporan gerbang LULUS pada b884f04, status
b884f04 perf(parser): klasifikasi judul sekali jalan dan jalur cepat; keluaran identik (D17-06)
9046d99 docs(overnight): waktu log
21efdbb feat(tahap10): target dari pedoman teks dan template LaTeX dengan bukti, konfirmasi per aturan, dan integrasi pemeriksaan
21a17cb chore(overnight): penjaga anti-tidur, rencana Tahap 10-14, keputusan D17
```

Cabang hotfix/redos-teks (di atas main):

```
1b0d5bf fix(keamanan): pola akhiran tak berjangkar pada daftar pustaka, sitasi, kata kunci, judul, dan usulan edit tidak lagi kuadratik (D17-09)
14f4fe4 fix(importer): pembaca komentar XML tanpa teks yang menyerupai tanda panah (pemindai teks tampil)
b1772fd fix(keamanan): hentikan pola teks polinomial yang dapat membekukan server (parser judul, abstrak, LaTeX, komentar XML) (D17-09)
c5ddccb perf(parser): klasifikasi judul sekali jalan dan jalur cepat; keluaran identik (D17-06)
```
