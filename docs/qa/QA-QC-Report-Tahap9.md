# Laporan QA/QC Tahap 9: Impor Word, kesenjangan, daftar pustaka, langkah berikutnya, daftar periksa

Tanggal: 2026-11-29. Branch: `feature/tahap-9-10`. **Gerbang penuh dijalankan dengan `bash scripts/qa/gate.sh` pada commit `be90da7`, pohon kerja bersih.** Commit sesudahnya hanya mengubah dokumen.

**Keputusan gerbang: LULUS (25 dari 25 tahap, 19 menit)**, dengan butir TIDAK DIVERIFIKASI di bawah. Tidak ada temuan P0 atau P1 baru yang terbuka. Tahap 10 belum dimulai.

Gerbang sebelumnya pada `6d65f5c` (unit 490, e2e 435, UI 28) digantikan oleh hasil ini.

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
| `npm test` | 493 lulus, 0 gagal (naik 3: tes media pada `xxe.test.js`) |
| `npm run build` | keluar 0 |

13 putaran e2e HTTP (11 skrip, ditambah proxy dua kali), server produksi dan MongoDB uji kosong, penyedia AI dan literatur tiruan:

| e2e | Lulus | e2e | Lulus |
|---|---|---|---|
| admin | 52/52 | chat | 45/45 |
| superadmin | 38/38 | indicators | 20/20 |
| trial | 16/16 | webhook | 14/14 |
| hardening | 42/42 | tahap9 | 39/39 |
| edits | 57/57 | proxy (TRUST_PROXY=false) | 1/1 |
| report | 41/41 | proxy (TRUST_PROXY=true) | 2/2 |
| references | 70/70 | **Total** | **437/437** |

| UI (Chrome) | Lulus | UI (Chrome) | Lulus |
|---|---|---|---|
| ui_admin | 32/32 | ui_report | 20/20 |
| ui_main | 27/27 | ui_edits | 17/17 |
| ui_chat | 20/20 | ui_indicators | 11/11 |
| ui_refs | 18/18 | tahap9-ui | 28/28 |
| | | **Total** | **173/173** |

Audit klik (`ui-audit.js`): 29 halaman, 204 tautan (175 diklik), 263 tombol (253 diklik), 0 tanpa efek, 35 dialog, 49 keadaan (96 PNG), 0 masalah.

Gerbang menulis log, ringkasan, dan tangkapan layar ke `.qa-out/` (tidak di-commit). Tangkapan layar di `docs/qa/screenshots/` ([indeks](screenshots/INDEX.md), [Tahap 9](screenshots/tahap9/INDEX.md)) berasal dari putaran sebelumnya; UI tidak diubah sejak itu.

### Kinerja parser (Windows, mesin pengembangan)

| Masukan | Median | Puncak RSS proses |
|---|---|---|
| 20 halaman (38 KB) | 423 ms | 89 MB |
| 200 halaman, 88.400 kata (367 KB) | 552 ms | 175 MB |
| 4,9 MB berisi gambar, 2 serentak | 399 ms | 143 MB |
| 14,7 MB berisi gambar, 2 serentak | 452 ms | 219 MB |

Angka kinerja tidak diukur ulang pada gerbang ini (perubahan sesudahnya hanya mengurangi pemindaian media). Angka halaman diukur dengan `packages/importer/bench.js` sebelum perubahan batas 15 MB; angka berkas besar diukur ulang dengan `bench-big.js` setelah pemindaian DTD pada semua entri.

## 3. Temuan reviewer yang ditutup

| Temuan | Perbaikan | Bukti |
|---|---|---|
| Relasi eksternal lolos bila `>` ada di nilai atribut (juga kutip tunggal, prefiks namespace, entitas pada `TargetMode`) | pencocokan atribut berkutip utuh, gagal-tertutup `XML_MALFORMED` (D16-06) | `review.test.js` |
| Hitungan persamaan membingungkan | satu hitungan `<m:oMath>` | `review.test.js` |
| nginx 3m lebih kecil dari batas impor | location impor 16m (D16-05) | konfigurasi; `nginx -t` tidak diverifikasi |
| Batas 5 MB terlalu kecil | 15 MB dengan penjagaan teruji (D16-05) | `review.test.js`, e2e tahap9 |
| XXE hanya diperiksa pada `.xml` dan `.rels` | semua entri yang diteruskan ke pengurai dipindai; `XML_DTD` dan `XML_ENCODING` | `xxe.test.js` (12 nama entri, 3 bentuk DTD, 5 bentuk UTF-16, UTF-32, tanpa salah tolak) |
| O-20: SVG ber-`DOCTYPE` di media ditolak | `word/media`, `word/embeddings`, `word/fonts` dibuang tanpa dipindai (D16-07) | `xxe.test.js` (6 nama entri, relasi yang menunjuk media), e2e tahap9 (+2) |
| O-17: tujuh skrip UI lama hilang | ditulis ulang di `scripts/qa/` dari riwayat sesi kerja | gerbang ini, 145/145 pada tujuh skrip |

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

### Perubahan sesudah gerbang `6d65f5c`

| Berkas | Perubahan | Alasan | Melonggarkan? |
|---|---|---|---|
| `xxe.test.js` | `word/media/gambar.svg` dan `word/embeddings/objek.BIN` pindah dari daftar "ditolak" ke "diterima, isi dibuang"; diganti `word/medialain.svg` dan `media/gambar.svg` pada daftar ditolak; 3 tes baru | permintaan O-20 | **Ya, disengaja**, hanya untuk entri yang isinya dibuang |
| `test/fixtures.js` | opsi `rootRels` | tes relasi yang menunjuk media | Tidak |
| `scripts/e2e/tahap9.js` | +2 pemeriksaan (SVG di media diterima; DOCTYPE pada bagian yang diurai 400) | cakupan O-20 | Tidak |
| `ui-audit.js`, `tahap9-ui.js` | memakai `puppeteer-core` dari repo, folder keluaran dapat diarahkan, mode tanpa tampilan baru | gerbang tanpa folder sementara | Tidak |
| tujuh `ui_*.js` | keadaan terakhir skrip lama, dengan pembantu bersama | O-17 | Tidak; lihat di bawah |

Beda tujuh skrip dengan versi lama: jumlah pemeriksaan sama (32, 27, 20, 18, 20, 17, 11). Skrip kini keluar non-nol bila ada yang gagal (dulu selalu 0), menunggu teks muncul sebelum memeriksa, dan beberapa asersi diperketat (tab Versi memeriksa v1 dan v2, dulu lolos bila halaman memuat angka "2"; label Referensi mewajibkan keenam input ada; menolak usulan memeriksa versi tetap; menonaktifkan indikator memeriksa nilai tersimpan). `ui_report` memberi akun uji langganan aktif karena memakai dua paper.

## 5. TIDAK DIVERIFIKASI

- Unduhan binari mongod pertama kali pada mesin tanpa cache (percobaan dengan folder unduhan kosong tetap memakai cache yang sudah ada).
- `gate.sh` di Linux atau macOS (memakai `netstat` dan `taskkill`; hanya diuji di Windows dengan Git Bash).
- `nginx -t` untuk `deploy/nginx/forechek.conf`: nginx tidak tersedia.
- `caddy validate` untuk `deploy/shared-host/Caddyfile.forechek`: caddy tidak tersedia; blok baru belum diterapkan di server.
- Memori proses aplikasi yang berjalan di produksi saat melayani impor (yang diukur baru proses terpisah, bagian 7).
- Dokumen Word nyata dari berbagai versi Word, LibreOffice, atau Google Docs; berkas Zotero, Mendeley, dan EndNote nyata (hanya fixture buatan tes).
- Ketepatan heuristik judul dan pengurai daftar pustaka pada naskah nyata.
- Verifikasi referensi dengan penyedia literatur nyata (tes memakai penyedia tiruan).
- Peramban selain Chrome; pembaca layar; Lighthouse.
- Impor Word lewat HTTPS publik dengan akun nyata sesudah deploy (yang diperiksa hanya penolakan tanpa sesi).

## 6. Temuan terbuka dan risiko

O-17 dan O-20 ditutup pada gerbang ini (bagian 3).

| ID | Tingkat | Isi |
|---|---|---|
| O-18 | P2 | **Terbuka.** Konfigurasi proxy (nginx dan Caddy) belum divalidasi; blok Caddy produksi belum menerapkan batas per rute. |
| O-19 | P2 | **Terbuka sebagian.** Di server, proses terpisah terukur (bagian 7); memori aplikasi pm2 saat melayani impor nyata belum diukur. |
| O-21 | P3 | Berkas di dalam objek tertanam (arsip terkompresi) tidak dipindai; objek tertanam kini dibuang utuh sebelum diurai. |
| lama | P1 diterima | `npm audit --omit=dev`: 2 kerentanan lama (next kritis, postcss tinggi), sudah dicatat sebelumnya dengan mitigasi; bukan dari Tahap 9. Termasuk dependensi pengembangan: 11, sama sebelum dan sesudah penambahan alat uji. |

Catatan tingkat: kerentanan lama diterima pemilik pada tahap sebelumnya dan tidak dibuka oleh Tahap 9; sebaiknya dijadwalkan pembaruannya sebelum rilis berikutnya.

## 7. Deploy produksi (2026-11-30)

- Commit `ad22a6e`; gerbang penuh ulang LULUS 25/25 (unit 494, e2e 438, UI 173, audit klik 0 masalah). Putaran pertama pada commit yang sama gagal 2 skrip UI (`Navigating frame was detached`) saat laptop masuk mode siaga; lulus pada putaran ulang dengan mode siaga ditahan.
- Rilis `20261129-213349` aktif; rilis sebelumnya `20261117-201612` disimpan untuk rollback. Database dicadangkan sebelum aktivasi (`backups/` di server).
- Sesudah aktif: `/`, `/login`, `/register`, `/privacy`, `/terms`, `/api/health` 200; `/dashboard` 307; API tanpa sesi (termasuk impor) 401; CSP dan HSTS ada; indeks TTL `importsessions` terbentuk; pm2 stabil.
- Impor di server (proses Node terpisah, `nice`): 20 sampai 200 halaman median 549 sampai 1063 ms; 14,7 MB dua serentak median 700 ms, puncak RSS 179 MB; 14,9 MB satu gambar dua serentak puncak 221 MB.
- Sesudahnya `main` di-fast-forward ke `ce13e03`, di-push, dan di-deploy ulang sebagai rilis `20261130-123409` (kode sama dengan `ad22a6e`, selisihnya hanya dokumen; pemeriksaan publik yang sama lulus).
- Blok Caddy di server tidak diubah (hanya `encode` dan `reverse_proxy`); batas ukuran ditegakkan aplikasi (O-18 tetap terbuka).
