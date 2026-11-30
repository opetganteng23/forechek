# Laporan QA/QC Tahap 13: diagram Mermaid dan isi naskah ke template LaTeX

Tanggal: 2026-11-30. Cabang: `feature/tahap-10-14`. **Gerbang penuh `bash scripts/qa/gate.sh` pada commit `2132a11`, pohon kerja bersih: LULUS 33 dari 33 tahap (23 menit).**

**Keputusan gerbang: LULUS.** Tidak ada temuan P0 atau P1 baru yang terbuka. **Perlu keputusan pemilik: lisensi dependensi (D17-07).**

Putaran: gerbang pertama (`507a54d`) gagal 1 dari 33, pemindai teks menemukan tanda panah pada contoh diagram yang tampil di layar. Perbaikan putaran 1: contoh memakai garis tanpa mata panah. Pemindai tidak diubah.

## 1. Yang diuji

| Area | Isi |
|---|---|
| Diagram | sumber disaring (jenis diagram yang dikenal; tanpa click, tautan, HTML, `%%{}%%`, gambar tersemat, rumus); dirender sungguhan di Chrome dengan mode ketat; flowchart, sequence, class, pie; disimpan sebagai PNG lewat jalur gambar |
| Template | naskah Markdown atau LaTeX mengisi template `.tex` atau `.zip` milik pengguna; contoh isi dan daftar pustaka contoh dibuang; pustaka diarahkan ke `references.bib`; berkas gaya disertakan |
| Regresi | seluruh fitur Tahap 1 sampai 12 |

## 2. Angka

| Pemeriksaan | Hasil |
|---|---|
| Lint | 0 error, 10 peringatan (sama) |
| Unit | 548 lulus, 0 gagal |
| Build | lulus; halaman paper 38,9 kB (First Load 136 kB), Mermaid dimuat terpisah hanya saat dipakai |
| e2e HTTP | **545/545** (`tahap13` 14/14 baru) |
| UI Chrome | **244/244** (`tahap13-ui` 18/18 baru) |
| Audit klik | 32 halaman, 219 tautan, 401 tombol, 0 masalah |
| Pengisian template | masukan jahat 130 KB selesai 18 ms |
| `npm audit` | 13 (2 rendah baru dari `katex` lewat Mermaid); `--omit=dev` 4 |

Tangkapan layar: `docs/qa/screenshots/tahap13/`.

## 3. Pemeriksaan keamanan mandiri

| Butir | Hasil dan bukti |
|---|---|
| SVG dan skrip | SVG Mermaid tidak pernah disisipkan ke halaman: diurai, diubah menjadi PNG lewat kanvas; mode `strict`, label bukan HTML; yang disimpan hanya PNG yang melewati pembersih gambar |
| SSRF, URL eksternal | penyaring menolak alamat, `url()`, gambar tersemat; tes UI memastikan tidak ada permintaan ke alamat luar saat merender; server tidak merender |
| CSP | tidak ada pelanggaran CSP pada alur diagram (tanpa `unsafe-eval`) |
| Batas | sumber 5.000 karakter dan 200 baris; badan permintaan 413; PNG tunduk batas 5 MB |
| LaTeX | template diperlakukan sebagai teks; tidak dikompilasi; perintah berbahaya dilaporkan sebagai peringatan; nama berkas template yang bentrok atau tidak aman dilewati |
| Tanpa karangan | abstrak, isi, dan daftar pustaka contoh template tidak pernah terbawa; tidak memakai AI |
| Kepemilikan | template pengguna lain atau paper lain 404; sumber diagram 401, 404, Origin 403 |
| Penghapusan | sumber diagram ikut gambar; template ikut sumber target (hapus paper dan akun sudah diuji) |
| Log | log server gerbang tidak memuat isi template atau kunci uji |

## 4. Perubahan pada tes dan perilaku lama

Tidak ada berkas tes lama yang dilonggarkan.

| Berkas | Perubahan | Melonggarkan? |
|---|---|---|
| `packages/figures/test/figures.test.js` (Tahap 12) | +1 tes penyaring diagram | Tidak |
| `packages/export/src/package.js` | parameter `template`; tanpa template keluaran sama (tes ekspor lama lulus) | Tidak |
| `gate.sh` | menambah `tahap13`, `tahap13-ui` | Tidak |

## 5. TIDAK DIVERIFIKASI

- Kompilasi hasil pengisian template dengan LaTeX, pada template penerbit mana pun.
- Jenis diagram Mermaid selain empat yang diuji.
- Peramban selain Chrome. Tahap 13 belum di-deploy.

## 6. Temuan terbuka

| ID | Tingkat | Isi |
|---|---|---|
| O-34 | P2 | **Keputusan pemilik:** dependensi Mermaid 11.17.2 memuat paket ISC dan Unlicense di luar daftar "MIT/BSD/Apache" (D17-07). |
| O-35 | P3 | 2 temuan audit rendah (`katex`); perbaikan hanya di Mermaid 12 yang berlisensi tidak diizinkan. Rumus ditolak penyaring. |
| O-36 | P3 | Pengisian template berbasis pola: template dengan struktur tidak lazim (bagian lewat berkas `\input`, kelas dengan perintah sendiri) dapat menghasilkan dokumen yang perlu disunting. |
| O-37 | P3 | Penyaring diagram dapat menolak label sah yang menyerupai tag atau alamat. |
