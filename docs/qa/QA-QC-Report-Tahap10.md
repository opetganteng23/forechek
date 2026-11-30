# Laporan QA/QC Tahap 10: target dari pedoman teks dan template LaTeX

Tanggal: 2026-11-30. Cabang: `feature/tahap-10-14`. **Gerbang penuh `bash scripts/qa/gate.sh` pada commit `b884f04`, pohon kerja bersih: LULUS 27 dari 27 tahap (31 menit).** Commit sesudahnya hanya dokumen.

**Keputusan gerbang: LULUS.** Tidak ada temuan P0 atau P1 terbuka. Butir TIDAK DIVERIFIKASI ada di bagian 5.

Putaran: gerbang pertama (`9046d99`) gagal 1 dari 27, yaitu tes lama waktu parser (1,37 detik, batas 1 detik; juga gagal tanpa perubahan Tahap 10, mesin memakai baterai). Perbaikan putaran 1: parser dipercepat tanpa mengubah keluaran (D17-06). Tes tidak diubah.

## 1. Yang diuji

| Area | Isi |
|---|---|
| Masukan | tempel pedoman (maks. 60.000 karakter), template `.tex` atau `.zip` (maks. 1 MB, 40 entri, hanya `.tex .cls .sty .bst`), maks. 5 sumber per paper, tanpa pengambilan URL |
| LaTeX deterministik | kelas dan opsi, urutan `\section`, gaya pustaka, paket; komentar diabaikan; `\input` tidak diikuti; berjalan di worker (8 detik, heap 128 MB, 2 serentak) |
| AI | penyedia tiruan dengan keluaran sah, tidak sah, kosong, berbahaya; aturan tanpa bukti atau angka karangan dibuang; isi informatif adalah kutipan sumber |
| Konfirmasi | Benar, Ubah, Hapus, batal konfirmasi; versi aturan (compare-and-swap); hanya aturan terkonfirmasi dipakai |
| Integrasi | kesiapan, kesenjangan, daftar periksa, langkah berikutnya; kalimat "berdasarkan aturan yang Anda konfirmasi"; versi aturan tercatat di laporan; label "Siap" tidak diberikan |
| Regresi | seluruh fitur Tahap 1 sampai 9 |

## 2. Angka

| Pemeriksaan | Hasil |
|---|---|
| Lint | 0 error, 10 peringatan (sama seperti sebelumnya) |
| Unit | 524 lulus, 0 gagal (17 tes baru di `packages/targets`) |
| Build | lulus |
| e2e HTTP | 12 skrip + proxy dua kali: **480/480** (`tahap10` 42/42 baru) |
| UI Chrome | 7 skrip + `tahap9-ui` + `tahap10-ui`: **194/194** (`tahap10-ui` 21/21 baru) |
| Audit klik | 30 halaman, 209 tautan (179 diklik), 329 tombol (295 diklik), 0 tanpa efek, 0 masalah |
| Pemindai teks terlihat | 267 berkas, 0 temuan (juga bagian dari `npm test`) |
| `npm audit` | tidak ada dependensi baru; `--omit=dev` 2 temuan lama (next kritis, postcss tinggi), seluruhnya 11 |

Waktu parser (mesin pengembangan, baterai): template jahat 290 KB ditambah arsip 774 KB 588 ms; pemeriksaan bukti 59.044 karakter dengan 200 usulan 125 ms; parser naskah 200.000 judul 1,45 detik menjadi sekitar 0,55 detik (D17-06).

Tangkapan layar: `docs/qa/screenshots/tahap10/` (7 keadaan, 1440x900 dan 390x844).

## 3. Pemeriksaan keamanan mandiri

| Butir | Hasil dan bukti |
|---|---|
| Batas ukuran dan tipe | teks 413 di atas 60.000; badan rute 400 KB (413); template 413 di atas 1 MB; `.exe`, `.docx`, isi `.png`, biner ditolak (`tahap10.js`, `extract.test.js`) |
| Bom arsip, traversal | pembaca ZIP ketat yang sama dengan impor Word, batas lebih kecil; `ZIP_BOMB`, `ZIP_BAD_NAME`, `ZIP_TOO_MANY_ENTRIES` diuji; tidak pernah diekstrak ke disk |
| XXE, DTD, SVG, HTML | tahap ini tidak mengurai XML, HTML, atau SVG; teks ditampilkan React sebagai teks biasa |
| SSRF, URL eksternal | pencarian di `packages/targets/src`, layanan, dan rute: tidak ada `fetch`, modul jaringan, `child_process`, `fs`, `vm`, atau `eval` |
| Eksekusi LaTeX | berkas hanya dibaca sebagai teks; `\write18` dan `\input` diuji tidak berefek |
| Nama jalur aman | nama sumber dipotong dari komponen jalur dan karakter kontrol (`../../x/Pedoman A` menjadi `Pedoman A`) |
| Kepemilikan, 401, Origin | semua 6 rute: tanpa login 401, pengguna lain 404 (juga lewat paper sendiri), Origin asing 403 pada rute yang mengubah |
| Batas laju | ekstraksi 429 sesudah 5 per 10 menit (diuji); teks 20, template 10 per 10 menit, aturan 120 per menit (dikonfigurasi, **tidak diuji tersendiri**) |
| AI tanpa karangan | kutipan harus ada di sumber; angka dan nama harus ada di kutipan; teks bebas model tidak disimpan; kunci bagian diturunkan server |
| Label dan konfirmasi | "Dari berkas Anda, belum dikonfirmasi"; tanpa konfirmasi laporan 409 dan kesenjangan memakai aturan umum |
| Penyaring sitasi | tidak diubah; e2e `references` 70/70 |
| Injeksi prompt | data di antara pembatas yang tidak dapat ditutup dari data; `tools: []`; kutipan dari baris mirip perintah dibuang; tes red-team |
| Kuota | kuota yang sama dengan Chat; satu ekstraksi satu pesan; kuota habis berarti penyedia tidak dipanggil; galat penyedia tidak ditagih |
| Penghapusan | hapus sumber, hapus paper, hapus akun diperiksa langsung di database; `TargetSource` dan `TargetRuleSet` ada di `cascade.js` |
| Rahasia dan isi pengguna di log atau respons | log server gerbang tidak memuat teks pedoman, isi template, sandi uji, atau kunci uji; teks sumber tidak dikembalikan API (hanya kutipan bukti) |

## 4. Perubahan pada tes dan alat lama

Tidak ada berkas tes unit atau e2e lama yang diubah.

| Berkas | Perubahan | Melonggarkan? |
|---|---|---|
| `scripts/qa/gate.sh` | menambah `tahap10` dan `tahap10-ui` | Tidak |
| `scripts/qa/ui-audit.js` | tab Target ikut diaudit | Tidak |
| `scripts/qa/ui-lib.js` | fungsi `shoot` (tangkapan dua ukuran) | Tidak |
| `scripts/e2e/tahap10.js` (baru) | satu ekspektasi saya salah saat pertama dijalankan: usulan berkutipan karangan yang disisipkan di baris penanda dibuang sebagai "mencurigakan", bukan "tanpa bukti"; jumlah dibuang tetap 2 | Tidak (kasus tanpa bukti diuji di unit) |
| `parser.js` (kode, bukan tes) | percepatan, D17-06 | Keluaran identik |

## 5. TIDAK DIVERIFIKASI

- Ekstraksi dengan AI nyata (semua tes memakai penyedia tiruan). Wajib diuji di staging sebelum dipakai pengguna.
- Mutu ekstraksi pada pedoman nyata berbagai penerbit, termasuk bahasa Indonesia.
- Template LaTeX nyata dari berbagai penerbit.
- Ketahanan terhadap injeksi prompt pada model nyata (yang diuji adalah penyaring sisi server).
- Waktu dan memori di server produksi. Peramban selain Chrome.
- Tahap 10 belum di-deploy.

## 6. Temuan terbuka

| ID | Tingkat | Isi |
|---|---|---|
| O-22 | P3 | Pemeriksaan bukti menjamin kutipan dan angka ada di sumber, bukan bahwa maknanya benar (misalnya batas kata abstrak terbaca sebagai batas kata naskah). Ditahan oleh konfirmasi per aturan. |
| O-23 | P3 | Saringan baris mirip perintah berbasis pola: bentuk baru dapat lolos, dan baris pedoman yang wajar berisi frasa serupa dapat ikut dibuang. |
| O-24 | P3 | Batas 5 sumber dan pra-pemeriksaan kuota tidak atomik terhadap permintaan serentak; dibatasi oleh batas laju. |
| O-25 | P3 | Tombol "Pilih target" pada Langkah berikutnya membuka tab Kesiapan (berisi tautan ke tab Target), bukan tab Target langsung. |
| lama | P1 diterima | Kerentanan Next.js 14 dan postcss (sudah dicatat sebelumnya). |
| lama | P2 | O-18, O-19, O-21 dari tahap sebelumnya. |
