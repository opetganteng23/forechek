# Laporan QA/QC ringkasan: Tahap 10 sampai 14

Tanggal: 2026-11-30. Cabang: `feature/tahap-10-14` (dari `feature/tahap-9-10` pada `90c1547`). Tidak ada push, tidak ada deploy, server produksi tidak disentuh.

## 0. Yang perlu diputuskan atau dikerjakan pemilik

1. **SEGERA: produksi rentan (O-38, P0).** Satu pengguna terdaftar dapat membekukan server dengan naskah berisi judul penuh spasi. Perbaikan siap di cabang lokal `hotfix/redos-teks` (dari `main`).
2. Lisensi dependensi Mermaid (D17-07, O-34).
3. Penanda arah hubungan pada impor draw.io (D17-10, O-40).
4. Uji AI nyata di staging sebelum fitur ekstraksi aturan dan pemandu dipakai pengguna.

## 1. Hasil per tahap

| Tahap | Isi | Gerbang | Commit | Unit | e2e | UI | Audit klik |
|---|---|---|---|---|---|---|---|
| 10 | Target dari pedoman dan template | LULUS 27/27 (putaran 2) | `b884f04` | 524 | 480/480 | 194/194 | 0 masalah |
| 11 | Pemandu penulisan | LULUS 29/29 | `2474440` | 534 | 507/507 | 213/213 | 0 masalah |
| 12 | Gambar | LULUS 31/31 | `56038e4` | 543 | 531/531 | 226/226 | 0 masalah |
| 13 | Diagram Mermaid dan isi template | LULUS 33/33 (putaran 2) | `2132a11` | 548 | 545/545 | 244/244 | 0 masalah |
| 14 | Word, draw.io, grafik CSV | LULUS 35/35 | `a07cf6a` | 562 | 562/562 | 265/265 | 0 masalah |

Rincian per tahap: [10](QA-QC-Report-Tahap10.md), [11](QA-QC-Report-Tahap11.md), [12](QA-QC-Report-Tahap12.md), [13](QA-QC-Report-Tahap13.md), [14](QA-QC-Report-Tahap14.md).

Putaran perbaikan gerbang: Tahap 10 (tes waktu parser gagal; parser dipercepat, tes tidak diubah) dan Tahap 13 (pemindai teks menemukan tanda panah pada contoh diagram; contoh diganti). Tidak ada tahap yang BLOCKED.

## 2. Gerbang akhir pada commit akhir

`bash scripts/qa/gate.sh` pada commit `bcf74cc`, pohon kerja bersih, 2026-11-30 22:11 sampai 22:35: **LULUS 35 dari 35 tahap** (24 menit). Commit sesudahnya hanya mengubah dokumen di `docs/`.

| Pemeriksaan | Hasil |
|---|---|
| Lint | 0 error, 10 peringatan |
| Unit | 563 lulus, 0 gagal |
| Build | lulus, 1 baris peringatan |
| e2e HTTP (termasuk proxy 3/3) | 562/562 |
| UI Chrome | 265/265 |
| Audit klik | 32 halaman, 219 tautan (187 diklik), 401 tombol (363 diklik), 0 tanpa efek, 0 masalah |

## 3. Gerbang cabang hotfix

`bash scripts/qa/gate.sh` pada `hotfix/redos-teks` commit `1b0d5bf`, pohon kerja bersih: **LULUS 25 dari 25 tahap** (19 menit). Lint 0 error; unit 498; e2e 438/438; UI 173/173; audit klik 29 halaman, 204 tautan, 263 tombol, 0 masalah. Pada kode cabang ini 532 kombinasi masukan jahat berukuran 100 KB selesai di bawah 0,7 detik masing-masing.

## 4. Dependensi

| Perubahan | Catatan |
|---|---|
| `mermaid@11.17.2` (MIT), versi dipin | hanya dimuat di peramban; pohonnya memuat ISC dan Unlicense (D17-07) |
| paket internal baru | `targets`, `coach`, `figures` |
| `npm audit` | 11 menjadi 13 (2 rendah baru, `katex`); `--omit=dev` 2 menjadi 4. Kerentanan `next` dan `postcss` lama tetap |

## 5. Perubahan pada tes dan alat lama

Tidak ada berkas tes unit, e2e, atau UI yang sudah ada sebelum tugas ini yang diubah, dihapus, atau dinonaktifkan. Pemindai teks terlihat tidak diubah.

| Berkas lama | Perubahan | Melonggarkan? |
|---|---|---|
| `scripts/qa/gate.sh` | menambah 5 skrip e2e dan 5 skrip UI | Tidak |
| `scripts/qa/ui-audit.js` | tab Target, Pandu, Gambar ikut diaudit | Tidak |
| `scripts/qa/ui-lib.js` | fungsi tangkapan dua ukuran | Tidak |
| `packages/ai/src/providers/demo.js` (penyedia uji) | cabang untuk pemandu | Tidak |

Tes baru yang saya koreksi sendiri sesudah ditulis dicatat di laporan tiap tahap (kesalahan rancangan tes pada Tahap 10, 11, 12; perubahan perilaku pada Tahap 14).

## 6. TIDAK DIVERIFIKASI

- AI nyata: ekstraksi aturan, draf pemandu, kepatuhan model terhadap larangan mengarang, ketahanan injeksi pada model nyata.
- Berkas nyata: pedoman dan template penerbit, foto dari kamera, diagram draw.io dari berbagai versi, naskah panjang pengguna.
- Hasil ekspor di Microsoft Word (otomasi menggantung), LibreOffice, draw.io, dan kompilasi LaTeX.
- Konfigurasi nginx dan Caddy (diubah di repo, tidak divalidasi, tidak diterapkan).
- Kinerja dan memori di server produksi; peramban selain Chrome; pembaca layar; Lighthouse.
- `gate.sh` di Linux atau macOS.

## 7. Temuan terbuka

| ID | Tingkat | Tahap | Isi |
|---|---|---|---|
| O-38 | **P0 di produksi** | lama | Pola teks lambat membekukan server. Diperbaiki di repo. |
| lama | P1 diterima | lama | Kerentanan Next.js 14 dan postcss. |
| O-27 | P2 | 11 | Penjaga draf tidak mendeteksi karangan tanpa penanda (angka asli salah pasang, sebab akibat). |
| O-30 | P2 | 12 | Gambar disimpan di database (maks. 200 MB per akun, tanpa batas total) sementara disk server 92% terpakai: periksa sebelum deploy. |
| O-34 | P2 | 13 | Keputusan lisensi Mermaid. |
| O-39 | P2 | 14 | Ekspor Word belum diuji di Word asli. |
| O-40 | P2 | 14 | Keputusan penanda arah draw.io. |
| O-18, O-19 | P2 | 9 | Proxy belum divalidasi; memori impor aplikasi di produksi belum diukur. |
| O-22 sampai O-25 | P3 | 10 | Makna aturan, saringan injeksi berbasis pola, batas tidak atomik, tombol langkah berikutnya. |
| O-28, O-29 | P3 | 11 | Salah buang kalimat; ditagih walau draf kosong. |
| O-31 sampai O-33 | P3 | 12 | JPEG hanya diperiksa struktur; orientasi dan profil warna; kuota tidak atomik. |
| O-35 sampai O-37 | P3 | 13 | Audit `katex`; pengisian template berbasis pola; penyaring diagram ketat. |
| O-41 sampai O-43 | P3 | 14 | Batas konversi Word dan draw.io; pekerjaan teks berat di proses utama. |

## 8. Cara menerapkan perbaikan produksi (dijalankan pemilik atau atas perintahnya)

Cabang `hotfix/redos-teks` berisi 4 commit di atas `main` dan hanya mengubah pengolah teks (tanpa perubahan skema, dependensi, atau konfigurasi).

1. `git checkout main`, `git merge --ff-only hotfix/redos-teks`, `git push origin main`.
2. Rilis seperti [DEPLOY.md](../DEPLOY.md) bagian 3A: unggah `git archive`, build di folder rilis baru, cadangkan database, pindahkan `current`, periksa `/api/health`, kembalikan bila gagal.
3. Sesudahnya gabungkan `main` ke `feature/tahap-10-14` (konflik kecil mungkin muncul pada `parser.js`, `checks.js`, dan `latex.js`; versi cabang fitur sudah memuat perbaikan yang sama).

## 9. Sebelum menggabungkan `feature/tahap-10-14` ke `main`

- Terapkan hotfix lebih dulu.
- Setujui D17-07 dan D17-10.
- Pasang batas badan proxy untuk unggah gambar (`deploy/shared-host/Caddyfile.forechek`).
- Periksa ruang disk server (O-30).
- Uji AI nyata di staging.
