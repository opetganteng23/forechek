# Laporan QA/QC Tahap 9: Impor Word, kesenjangan, daftar pustaka, langkah berikutnya, daftar periksa

Tanggal: 2026-11-29. Branch: `feature/tahap-9-10`. **Gerbang penuh dijalankan pada commit `6d65f5c`.** Commit sesudahnya hanya menambah dokumen, blok Caddy (konfigurasi, tidak dieksekusi tes), laporan ini, dan tangkapan layar.

**Keputusan gerbang: LULUS**, dengan butir TIDAK DIVERIFIKASI di bawah. Tidak ada temuan P0 atau P1 yang terbuka. Tahap 10 belum dimulai.

## 1. Yang diuji

| Area | Isi |
|---|---|
| Parser DOCX | judul bergaya dan heuristik, tabel, perubahan terlacak (versi akhir), bidang sitasi Zotero, persamaan, gambar (dihitung), dokumen besar |
| Keamanan berkas | `.doc`, `.docm`, makro, bukan ZIP, ZIP rusak, zip bomb (ukuran, rasio, ukuran palsu, tumpang tindih, jumlah entri, enkripsi), path traversal, XXE pada SEMUA entri, XML UTF-16/32, relasi eksternal (server pengamat menerima 0 permintaan), worker (batas waktu, serentak) |
| API | pratinjau, konfirmasi menjadi versi, konfirmasi ganda, `baseRevision` usang, kedaluwarsa dan TTL, kepemilikan, 401, Origin asing, batas laju, 413, paper diarsipkan, penghapusan paper |
| Kesenjangan dan kemajuan | bagian hilang atau tipis, urutan, abstrak, kata kunci, pustaka (urai, duplikat, pencocokan sitasi), 8 keadaan langkah berikutnya, papan bagian, daftar periksa |
| UI | alur impor lengkap, setiap keadaan panel, audit klik seluruh situs, tangkapan 1440x900 dan 390x844 |
| Regresi | seluruh fitur sebelumnya (admin, superadmin, trial, pengerasan, edit, laporan, referensi, chat, indikator, webhook, proxy) |

## 2. Hasil (angka nyata)

| Perintah | Hasil |
|---|---|
| `npm run lint` | keluar 0; 0 error, 10 peringatan |
| `npm test` | 490 lulus, 0 gagal (web 6, ai 65, checks 67, core 63, db 4, edits 22, export 18, importer 25, indicators 11, literature 137, mailer 4, manuscript 61, venues 7) |
| `npm run build` | keluar 0 (ada peringatan webpack, termasuk `require` dinamis pada `importer/src/run.js`; jalur worker diuji lewat e2e) |

13 putaran e2e HTTP (11 skrip, ditambah proxy dua kali), server produksi dan MongoDB uji, penyedia AI dan literatur tiruan:

| e2e | Lulus | e2e | Lulus |
|---|---|---|---|
| admin | 52/52 | chat | 45/45 |
| superadmin | 38/38 | indicators | 20/20 |
| trial | 16/16 | webhook | 14/14 |
| hardening | 42/42 | tahap9 | 37/37 |
| edits | 57/57 | proxy (TRUST_PROXY=false) | 1/1 |
| report | 41/41 | proxy (TRUST_PROXY=true) | 2/2 |
| references | 70/70 | **Total** | **435/435** |

| UI | Hasil |
|---|---|
| `scripts/qa/tahap9-ui.js` | 28/28; 20 keadaan x 2 ukuran ([indeks](screenshots/tahap9/INDEX.md)) |
| `scripts/qa/ui-audit.js` | 29 halaman, 204 tautan (175 diklik), 262 tombol (252 diklik), 0 tanpa efek, 34 dialog, 0 masalah; 49 keadaan ([indeks](screenshots/INDEX.md)) |

### Kinerja parser (Windows, mesin pengembangan)

| Masukan | Median | Puncak RSS proses |
|---|---|---|
| 20 halaman (38 KB) | 423 ms | 89 MB |
| 200 halaman, 88.400 kata (367 KB) | 552 ms | 175 MB |
| 4,9 MB berisi gambar, 2 serentak | 399 ms | 143 MB |
| 14,7 MB berisi gambar, 2 serentak | 452 ms | 219 MB |

Angka halaman diukur dengan `packages/importer/bench.js` sebelum perubahan batas 15 MB; angka berkas besar diukur ulang dengan `bench-big.js` setelah pemindaian DTD pada semua entri.

## 3. Temuan reviewer yang ditutup

| Temuan | Perbaikan | Bukti |
|---|---|---|
| Relasi eksternal lolos bila `>` ada di nilai atribut (juga kutip tunggal, prefiks namespace, entitas pada `TargetMode`) | pencocokan atribut berkutip utuh, gagal-tertutup `XML_MALFORMED` (D16-06) | `review.test.js` |
| Hitungan persamaan membingungkan | satu hitungan `<m:oMath>` | `review.test.js` |
| nginx 3m lebih kecil dari batas impor | location impor 16m (D16-05) | konfigurasi; `nginx -t` tidak diverifikasi |
| Batas 5 MB terlalu kecil | 15 MB dengan penjagaan teruji (D16-05) | `review.test.js`, e2e tahap9 |
| XXE hanya diperiksa pada `.xml` dan `.rels` | semua entri dipindai; `XML_DTD` dan `XML_ENCODING` | `xxe.test.js` (12 nama entri, 3 bentuk DTD, 5 bentuk UTF-16, UTF-32, tanpa salah tolak) |

## 4. Perubahan pada tes dan pemindai

Dibanding `main`, tidak ada berkas tes unit atau e2e lama yang diubah. Dua berkas lama berubah, dan beberapa tes baru Tahap 9 dikoreksi setelah ditulis:

| Berkas | Perubahan | Alasan | Melonggarkan? |
|---|---|---|---|
| `scripts/scanVisibleText.js` (lama) | satu pengecualian untuk baris peta gaya `mammoth` yang utuh | sintaks pustaka memakai `=>` dan tidak pernah tampil | Ya, sempit: hanya string yang seluruhnya berbentuk itu; teks lain dengan panah tetap ditandai (diperiksa) |
| `scripts/qa/ui-audit.js` (lama) | tab Kesenjangan dan Daftar periksa ditambahkan; tautan folder di INDEX | cakupan baru | Tidak |
| `importer.test.js` | contoh "terlalu besar" 6 MB menjadi 16 MB | batas sengaja naik ke 15 MB | Tidak (batas baru tetap diuji) |
| `importer.test.js` | fixture gambar dilengkapi relasi dan berkas; ditambah tes relasi hilang | fixture saya salah: relasi gambar tidak ada | Tidak |
| `scripts/e2e/tahap9.js` | papan bagian aturan umum diharapkan tepat 4 bagian, bukan "minimal 5" | ekspektasi saya salah: aturan umum hanya mewajibkan 4 | Tidak (kini memeriksa isi persis) |
| `scripts/e2e/tahap9.js` | batas ukuran 5 MB menjadi 15 MB, memeriksa pesan; tambah draf 10 MB diterima | batas baru | Tidak |

## 5. TIDAK DIVERIFIKASI

- `nginx -t` untuk `deploy/nginx/forechek.conf`: nginx tidak tersedia.
- `caddy validate` untuk `deploy/shared-host/Caddyfile.forechek`: caddy tidak tersedia; blok baru belum diterapkan di server.
- Kinerja dan memori impor di server produksi (server bersama dengan memori ketat; pm2 `max_memory_restart` 600M).
- Dokumen Word nyata dari berbagai versi Word, LibreOffice, atau Google Docs; berkas Zotero, Mendeley, dan EndNote nyata (hanya fixture buatan tes).
- Ketepatan heuristik judul dan pengurai daftar pustaka pada naskah nyata.
- Verifikasi referensi dengan penyedia literatur nyata (tes memakai penyedia tiruan).
- Peramban selain Chrome; pembaca layar; Lighthouse.
- Tahap 9 belum di-deploy ke produksi.

## 6. Temuan terbuka dan risiko

| ID | Tingkat | Isi |
|---|---|---|
| O-17 | P2 | Tujuh skrip UI lama (`ui_admin`, `ui_main`, `ui_chat`, `ui_refs`, `ui_report`, `ui_edits`, `ui_indicators`) disimpan di folder sementara di luar repo dan terhapus. Tidak dijalankan pada gerbang ini. Alur chat, referensi, laporan, edit, dan indikator tetap diuji lewat e2e HTTP dan audit klik, tetapi asersi UI rincinya hilang. Disarankan ditulis ulang di `scripts/qa/`. |
| O-18 | P2 | Konfigurasi proxy (nginx dan Caddy) belum divalidasi; blok Caddy produksi belum menerapkan batas per rute. |
| O-19 | P2 | Memori impor di server produksi belum diukur. |
| O-20 | P3 | Dokumen dengan SVG tertanam yang memuat `<!DOCTYPE>` kini ditolak (akibat pemindaian semua entri). Pesan galat menyebut deklarasi XML; pengguna perlu mengganti gambar. |
| O-21 | P3 | Berkas di dalam objek tertanam (arsip terkompresi) tidak dipindai karena tidak pernah diurai. |
| lama | P1 diterima | `npm audit --omit=dev`: 2 kerentanan lama (next kritis, postcss tinggi), sudah dicatat sebelumnya dengan mitigasi; bukan dari Tahap 9. |

Catatan tingkat: kerentanan lama diterima pemilik pada tahap sebelumnya dan tidak dibuka oleh Tahap 9; sebaiknya dijadwalkan pembaruannya sebelum rilis berikutnya.
