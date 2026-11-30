# Laporan QA/QC Tahap 12: gambar

Tanggal: 2026-11-30. Cabang: `feature/tahap-10-14`. **Gerbang penuh `bash scripts/qa/gate.sh` pada commit `56038e4`, pohon kerja bersih: LULUS 31 dari 31 tahap (23 menit).** Gerbang ini juga mencakup perbaikan O-26 dari Tahap 11.

**Keputusan gerbang: LULUS.** Tidak ada temuan P0 atau P1 baru yang terbuka.

## 1. Yang diuji

| Area | Isi |
|---|---|
| Validasi | hanya PNG dan JPEG menurut isi berkas; struktur, CRC, ukuran terurai, dimensi; SVG, GIF, HTML ditolak |
| Pembersihan | metadata teks, EXIF, profil warna, komentar, dan data sesudah akhir berkas dibuang; berkas disusun ulang |
| Isi | teks alternatif, keterangan, label unik, potongan kode LaTeX atau Markdown |
| Pemeriksaan | alt kosong, caption kosong, resolusi rendah, belum dirujuk, rujukan ke gambar yang tidak ada |
| Ekspor | folder `figures/`, `figures.tex`, teks alternatif di `manifest.json` |
| Regresi | seluruh fitur Tahap 1 sampai 11 |

## 2. Angka

| Pemeriksaan | Hasil |
|---|---|
| Lint | 0 error, 10 peringatan (sama) |
| Unit | 543 lulus, 0 gagal (9 tes baru `packages/figures`, termasuk 2.000 berkas bermutasi acak) |
| e2e HTTP | **531/531** (`tahap12` 24/24 baru) |
| UI Chrome | **226/226** (`tahap12-ui` 13/13 baru) |
| Audit klik | 32 halaman, 219 tautan (187 diklik), 401 tombol (363 diklik), 0 tanpa efek, 0 masalah |
| `npm audit` | tidak ada dependensi baru |

Waktu di worker: PNG 4000x3000 95 ms; PNG acak 4,6 MB 76 ms. Tangkapan layar: `docs/qa/screenshots/tahap12/`.

## 3. Pemeriksaan keamanan mandiri

| Butir | Hasil dan bukti |
|---|---|
| Batas ukuran dan tipe | 5 MB (413), 10.000 piksel per sisi, 25 juta piksel, 80 MB sesudah diurai; jenis ditentukan dari isi, bukan nama |
| Bom dan polyglot | data piksel harus tepat sebesar dimensi (`maxOutputLength`); data sesudah IEND atau EOI dibuang; bagian PNG kritis asing ditolak |
| SVG, HTML, XXE | SVG dan XML ditolak seluruhnya, tidak ada pengurai XML |
| Penyajian | rute privat: `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `private, no-store`; tipe dari data tersimpan |
| Privasi | EXIF (lokasi, kamera) dan teks penulis dibuang sebelum disimpan, diperiksa langsung di database |
| SSRF, eksekusi | tidak ada `fetch`, modul jaringan, `child_process`, `fs`, `vm`, `eval` di paket, layanan, dan rute |
| Nama jalur | nama asli hanya tampilan (komponen jalur dibuang); nama berkas ekspor diturunkan dari label berpola ketat |
| Kepemilikan, 401, Origin | 5 rute: 401, 404 (juga lewat paper sendiri), 403 |
| Batas laju dan kuota | 40 unggahan per 10 menit (diuji), 30 gambar dan 40 MB per paper, 200 MB per akun; perubahan 60 per menit (**tidak diuji tersendiri**) |
| Sitasi dan karangan | tahap ini tidak memakai AI |
| Penghapusan | hapus gambar, paper, dan akun diperiksa di database; `Figure` ada di `cascade.js` |
| Log | log server gerbang tidak memuat metadata uji, sandi, atau kunci |

## 4. Perubahan pada tes dan perilaku lama

Tidak ada berkas tes lama yang diubah.

| Berkas | Perubahan | Alasan | Melonggarkan? |
|---|---|---|---|
| `packages/export/src/package.js` (kode) | menyertakan gambar; tanpa gambar keluaran sama; peringatan "tidak disertakan" kini hanya untuk gambar yang belum diunggah | Tahap 12 | Tes ekspor lama 18/18 lulus |
| `Workspace.jsx` (kode) | baris tab membungkus di layar lebar | tab terakhir terpotong | Tidak |
| `gate.sh`, `ui-audit.js` | menambah `tahap12` dan tab Gambar | cakupan | Tidak |
| `nginx` dan `Caddyfile.forechek` | batas badan 6 MB untuk unggah gambar | rute baru | **Tidak diterapkan dan tidak divalidasi** |
| `tahap12.js` (baru) | satu pemeriksaan sempat gagal; batas laju 30 sama dengan batas 30 gambar sehingga pesan salah; batas laju dinaikkan ke 40 dan pemeriksaan disesuaikan | temuan nyata | Tidak |

## 5. TIDAK DIVERIFIKASI

- Gambar nyata dari berbagai kamera dan perangkat lunak (CMYK, progresif, profil warna). JPEG diperiksa strukturnya, tidak didekode.
- Kompilasi `figures.tex` dengan LaTeX.
- Konfigurasi proxy. Peramban selain Chrome. Tahap 12 belum di-deploy.

## 6. Temuan terbuka

| ID | Tingkat | Isi |
|---|---|---|
| O-30 | P2 | Gambar disimpan di MongoDB (maks. 200 MB per akun, tanpa batas total). Disk server produksi 92% terpakai: periksa ruang dan cadangan sebelum deploy. Cadangan harian akan membesar. |
| O-31 | P3 | Data entropi JPEG yang rusak diterima (hanya struktur diperiksa). |
| O-32 | P3 | Orientasi EXIF dan profil warna ICC dibuang; foto dapat tampil miring atau warnanya bergeser. Orientasi diperingatkan. |
| O-18 | P2 | Bertambah: location unggah gambar harus ikut diterapkan di proxy bila batasnya dipasang. |
