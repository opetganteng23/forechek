# Laporan QA/QC Tahap 14: ekspor Word, draw.io, grafik dari CSV

Tanggal: 2026-11-30. Cabang: `feature/tahap-10-14`. **Gerbang penuh `bash scripts/qa/gate.sh` pada commit `a07cf6a`, pohon kerja bersih: LULUS 35 dari 35 tahap (24 menit).** Sesudahnya dibuat perbaikan pola teks lambat (bagian 6, commit `62bb35c` dan satu commit sesudahnya), yang diverifikasi gerbang akhir pada [laporan ringkasan](QA-QC-Report-Tahap10-14.md).

**Keputusan gerbang: LULUS** untuk kode di repo. **Satu temuan P0 (O-38) sudah diperbaiki di repo tetapi MASIH TERBUKA DI PRODUKSI** karena tugas ini melarang menyentuh server.

## 1. Yang diuji

| Area | Isi |
|---|---|
| Ekspor Word | naskah Markdown atau LaTeX; judul, bagian, daftar, tabel, kode, gambar dengan teks alternatif; sitasi dan daftar pustaka hanya dari referensi terverifikasi; catatan konversi; hasil dapat dibaca pengimpor Word kami |
| draw.io | impor menjadi sumber diagram untuk ditinjau (tidak disimpan otomatis); ekspor flowchart; pulang pergi |
| Grafik CSV | pengurai ketat; nilai bukan angka ditolak dengan nomor baris; nilai kosong dibiarkan kosong; batang selalu dari nol; digambar sungguhan di Chrome |
| Regresi | seluruh fitur Tahap 1 sampai 13 |

## 2. Angka (gerbang `a07cf6a`)

| Pemeriksaan | Hasil |
|---|---|
| Lint | 0 error, 10 peringatan (sama) |
| Unit | 562 lulus, 0 gagal (563 sesudah perbaikan tambahan) |
| e2e HTTP | **562/562** (`tahap14` 17/17 baru) |
| UI Chrome | **265/265** (`tahap14-ui` 21/21 baru) |
| Audit klik | 32 halaman, 219 tautan, 401 tombol, 0 tanpa efek, 0 masalah |
| Waktu | ekspor Word 809 KB 113 ms; 4 berkas draw.io jahat 1 MB 109 ms |
| `npm audit` | tidak ada dependensi baru pada tahap ini |

Tangkapan layar: `docs/qa/screenshots/tahap14/`.

## 3. Pemeriksaan keamanan mandiri

| Butir | Hasil dan bukti |
|---|---|
| draw.io sebagai XML tak tepercaya | DTD dan entitas ditolak (`XML_DTD`), UTF-16 ditolak, isi terkompresi ditolak, tanpa pengurai XML umum dan tanpa entitas kustom, gagal-tertutup pada elemen yang tidak terurai utuh; di worker dengan batas waktu dan memori; maks. 1 MB (413) |
| Label jahat | tag HTML, tautan, `url()`, perintah, dan pengaturan tersemat dibersihkan; hasil wajib lolos penyaring diagram |
| Ekspor | XML di-escape; karakter tidak sah dibuang; berkas draw.io dilayani dengan `nosniff` dan CSP sandbox |
| CSV | diurai di peramban, tidak dikirim ke server sebagai data; rumus (`=...`) ditolak sebagai bukan angka; tidak ada ekspor CSV |
| Tanpa karangan | grafik dan dokumen hanya dari data pengguna; sitasi tanpa referensi terverifikasi ditandai; daftar pustaka ketikan tidak disalin |
| Kepemilikan, 401, Origin, laju | ekspor Word, impor dan ekspor draw.io: 401, 404, 403; impor 429 (diuji); ekspor draw.io 30 per menit (**tidak diuji tersendiri**) |
| Penghapusan | tidak ada koleksi data baru pada tahap ini |
| Log | log server gerbang tidak memuat isi naskah uji, isi diagram, atau kunci uji |

## 4. Perubahan pada tes

Tidak ada berkas tes yang sudah ada sebelum tugas ini yang diubah.

| Berkas (baru di tugas ini) | Perubahan | Alasan |
|---|---|---|
| `drawio-chart.test.js` | batas 200 kotak menjadi "dipotong agar muat dalam batas diagram"; hubungan `--o` menggantikan panah | cacat nyata: impor besar ditolak (`MAX_DIAGRAM_LINES` tidak diekspor) dan aturan tampilan (D17-10) |
| `gate.sh` | menambah `tahap14`, `tahap14-ui` | cakupan |

## 5. TIDAK DIVERIFIKASI

- **Membuka hasil ekspor dengan Microsoft Word.** Dicoba lewat otomasi di mesin ini, tetapi pembuatan instans Word menggantung (dua kali; proses uji dihentikan, tidak ada proses tersisa). Yang diverifikasi: tiap bagian XML terbentuk baik menurut pengurai XML Chrome dan dapat dibaca pengimpor kami. LibreOffice tidak tersedia.
- Membuka berkas ekspor di draw.io; impor berkas draw.io nyata dari berbagai versi.
- Tata letak Word pada naskah nyata. Peramban selain Chrome. Tahap 14 belum di-deploy.

## 6. Temuan

| ID | Tingkat | Status | Isi |
|---|---|---|---|
| O-38 | **P0** | **Diperbaiki di repo, TERBUKA di produksi** | Pola teks yang melambat kuadratik sampai kubik: judul berspasi panjang (parser; 25.000 spasi membekukan proses puluhan menit), abstrak sebaris, konverter LaTeX, daftar pustaka, sitasi, kata kunci, komentar XML. Satu pengguna terdaftar dapat menghentikan layanan. Pada masukan hampir 1 MB kasus terlambat kini sekitar 3 detik. Cabang `hotfix/redos-teks` (dari `main`) siap diterapkan. |
| O-39 | P2 | Terbuka | Dokumen Word hasil ekspor belum diuji di Word asli. |
| O-40 | P2 | **Keputusan pemilik** | Impor draw.io menandai arah dengan ujung lingkaran karena larangan karakter panah (D17-10). |
| O-41 | P3 | Terbuka | Ekspor Word: persamaan, tabel LaTeX, dan sitasi bernomor ketikan tidak dikonversi (dinyatakan di catatan konversi). |
| O-42 | P3 | Terbuka | Ekspor draw.io hanya untuk flowchart; baris yang tidak dikenali dilewati dan dihitung. Tata letak sederhana. |
| O-43 | P3 | Terbuka | Pekerjaan teks berat (parser, ekspor) masih berjalan di proses utama, bukan worker; masukan 1 MB terburuk menahan proses beberapa detik. |
