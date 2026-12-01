# Laporan QA/QC: pengamanan produksi

Tanggal: 2026-12-01. Cabang: `feature/pengamanan-produksi` di atas `6767b65`. Saat gerbang dijalankan belum di-commit; sesudahnya di-commit (`817aa00`), di-push, dan di-deploy (bagian 10). Keputusan: D18 di [decision-log](../decisions/decision-log.md). Tinjauan keamanan: [Security-Review-2026-12-01](Security-Review-2026-12-01.md).

## 1. Gerbang penuh

`bash scripts/qa/gate.sh` pada pohon kerja dengan perubahan belum di-commit, 09.22 sampai 09.53: **LULUS 38 dari 38 tahap** (31 menit).

| Pemeriksaan | Hasil |
|---|---|
| Lint | 0 error, 10 peringatan (sama seperti sebelumnya) |
| Unit | 571 lulus, 0 gagal (sebelumnya 563) |
| Fuzz | 4/4: 602 regex (470 unik), 151 fungsi, 56.625 kasus teks 100 KB; terlambat 1,1 detik |
| Build | lulus, 1 baris peringatan |
| e2e HTTP (termasuk proxy 3/3) | 594/594 (`pengaman` 32 baru) |
| UI Chrome | 290/290 (`pengaman-ui` 25 baru) |
| Audit klik | 33 halaman, 232 tautan (199 diklik), 407 tombol (369 diklik), 0 tanpa efek, 0 masalah |

### Putaran sebelum lulus
| Putaran | Hasil | Penyebab | Perbaikan |
|---|---|---|---|
| 1 (08.40) | 37/38 | `pengaman-ui` (baru) menghitung gambar semua pengguna | dihitung per pengguna uji |
| 2 (09.16) | gagal di fuzz, dihentikan | ambang waktu mutlak 250 ms (baru) gagal palsu pada 4 pola linear di mesin lambat (mulai saat memakai baterai) | ukur laju pertumbuhan; ditambah uji bahwa pola kuadratik tetap tertangkap |
| 3 (09.22) | **38/38** | | |

Saat menghentikan putaran 2, skrip gerbang lama sempat tetap berjalan; seluruh prosesnya dihentikan sebelum putaran 3.

## 2. Hasil per pekerjaan

| # | Pekerjaan | Hasil |
|---|---|---|
| 1 | Rahasia di riwayat git | **Tidak ditemukan rahasia asli** (bagian 3) |
| 2 | Saklar pendaftaran | Selesai: `REGISTRATION_MODE`, bawaan produksi `invite`, menu Undangan, kode sekali pakai |
| 3 | Verifikasi email dan kuota | Selesai: 5 fitur ditolak tanpa verifikasi; 25 MB per akun; batas total diatur superadmin (bawaan 500 MB) |
| 4 | Audit regex dan fuzz | Selesai: 19 pola lambat diperbaiki, 1 pola linear dibiarkan; fuzz masuk gerbang |
| 5 | Batas badan di Caddy | Disiapkan dan diuji, **menunggu persetujuan** (bagian 4) |
| 6 | Disk | Daftar dan usulan di bagian 5, **menunggu persetujuan**; pemeriksaan 85% ada di repo, belum terpasang |
| 7 | Tinjauan keamanan | Selesai, tertulis |

## 3. Pemindaian riwayat git

2.497 objek (1.393 blob, 80 commit) dari 8 ref, termasuk reflog. Alat: skrip pola buatan sendiri; `gitleaks` dan `trufflehog` tidak terpasang. Objek yang sudah tidak terjangkau sama sekali tidak dipindai.

- Berkas sensitif menurut nama: hanya `.env.example`.
- 26 kelompok temuan pola (jenis dan berkas): contoh isian di `.env.example` dan dokumen, serta nilai tiruan di berkas tes dan skrip uji.
- Pembandingan dengan rahasia asli (lewat hash, nilai tidak ditampilkan): 9 nilai dari `.env` lokal dan 7 dari env server. Yang muncul di riwayat hanya `BASE_URL`, `NEXTAUTH_URL`, `MONGODB_URI`; URI server tidak memuat kredensial.
- Bukan rahasia tetapi publik di repo: alamat IP server, nama pengguna server, satu alamat email pribadi pada `docs/decisions/decision-log.md` (D14), email penulis commit, dan catatan bahwa database berjalan tanpa kata sandi.
- Kata sandi akun uji tertulis di skrip uji. Pastikan tidak ada akun produksi memakai salah satunya (tidak saya periksa).

## 4. Caddy (menunggu persetujuan)

Blok aktif saat ini hanya `encode` dan `reverse_proxy`. Usulan: [`Caddyfile.forechek`](../../deploy/shared-host/Caddyfile.forechek).

Diuji di server pada kontainer sekali pakai tanpa jaringan (Caddy 2.11.4), dari salinan sementara yang sudah dihapus:
- `caddy validate` untuk berkas aktif dan calon: **Valid configuration**. Satu baris sertifikat manual milik situs lain diganti `tls internal` pada salinan uji agar berkas sertifikatnya tidak dibaca; jadi baris itu sendiri tidak ikut divalidasi.
- Bagian di luar blok Forechek identik (hash sama).
- Perilaku: impor 15.000 KiB diterima, 16.500 ditolak 413; gambar 5.120 diterima, 6.300 ditolak; draw.io 1.024 diterima, 3.200 ditolak; naskah 2.500 diterima, 3.200 ditolak; chat, konfirmasi impor, dan halaman 3.200 ditolak; HSTS satu header.
- Berkas aktif dan kontainer bersama tidak berubah.

Rencana penerapan bila disetujui: cadangkan Caddyfile; tulis di tempat hanya blok Forechek; `caddy validate` di kontainer aktif; `caddy reload`; periksa `/api/health`; kembalikan cadangan bila gagal. Risiko: reload memengaruhi semua situs bila konfigurasi salah; validasi menolak sebelum dimuat.

## 5. Disk (menunggu persetujuan)

Disk 58 GB, terpakai 93%, sisa 4,6 GB. Folder Forechek 2,0 GB. **Forechek tidak memiliki image, kontainer, atau volume Docker.** Image Docker 31 GB di mesin itu milik aplikasi lain dan tidak diusulkan.

| Milik Forechek (`~/apps/forechek`) | Ukuran | Usulan |
|---|---|---|
| `releases/20261201-055719` (aktif) | 1,2 GB | simpan |
| `releases/20261201-055353` (rollback) | 774 MB | simpan |
| `releases/20261201-055719/apps/web/.next/cache` | 462 MB | **hapus** (cache build) |
| `releases/20261201-055353/apps/web/.next/cache` | 250 MB | **hapus** (cache build) |
| `forechek-src.tgz` sampai `src6.tgz`, `logo-delta.tgz`, `logo.png` | 41 MB | **hapus** (unggahan lama; tidak dirujuk pm2 atau cron) |
| `Caddyfile.forechek`, `ecosystem.config.js` di akar | 5 KB | biarkan |
| `backups`, `logs`, `shared`, `bin` | di bawah 200 KB | simpan |

Total usulan sekitar 753 MB; pemakaian turun ke sekitar 92%. **Ini tidak cukup untuk turun di bawah 85%** (perlu sekitar 4,6 GB lagi dari milik aplikasi lain atau disk diperbesar). Tanpa itu, healthcheck baru akan langsung melapor gagal.

## 6. Perubahan pada tes dan alat lama

| Berkas lama | Perubahan | Melonggarkan? |
|---|---|---|
| `packages/figures/test/figures.test.js` | penyimpanan tiruan diberi `totalBytes` dan `totalLimit` | Tidak: tidak ada pemeriksaan diubah |
| `scripts/dev-srv.sh` | server uji lama memakai `REGISTRATION_MODE=open` | Tidak: mode undangan diuji terpisah pada server dengan bawaan produksi |
| `scripts/qa/gate.sh` | tambah tahap `fuzz`, `e2e-pengaman`, `pengaman-ui` | Tidak |
| `scripts/qa/ui-audit.js` | halaman Undangan ikut diaudit | Tidak |
| `package.json` | tes `healthcheck` masuk `npm test` | Tidak |

## 7. Sebelum deploy

1. **Pastikan email verifikasi benar-benar sampai.** Sesudah rilis, akun baru tidak bisa memakai AI dan unggah gambar sampai terverifikasi, dan **belum ada tombol admin untuk memverifikasi manual** (akun yang dibuat admin otomatis terverifikasi). Satu akun di produksi saat ini sudah terverifikasi.
2. Pendaftaran akan tertutup (bawaan `invite`) tanpa mengubah env. Buat kode di menu Undangan.
3. Putuskan batas total gambar: bawaan 500 MB terhadap sisa disk 4,6 GB.
4. Rilis memakan sekitar 1,2 GB; bersihkan cache lebih dulu.

## 8. TIDAK DIVERIFIKASI

- Pengiriman email nyata; AI nyata; alur Google pada mode undangan (hanya dibaca dari kode).
- Penerapan blok Caddy pada kontainer aktif; HTTPS dan klien nyata melalui blok baru.
- `healthcheck.sh` di Linux server (diuji di Git Bash dengan `df` tiruan).
- Fuzz tidak memanggil pabrik layanan, fungsi di `apps/web`, dan pengubah DOCX di worker; regex di dalamnya hanya diperiksa pemindai regex. 15 `new RegExp` berpola dinamis tidak diserang otomatis.
- Pemindai regex berbasis percobaan: lulus tidak membuktikan tidak ada pola lambat.
- Peramban selain Chrome; pembaca layar.

## 9. Temuan terbuka

| ID | Tingkat | Isi |
|---|---|---|
| O-30 | P2 | Disk server 93%. |
| O-47 | P2 | Belum ada verifikasi manual oleh admin. |
| lama | P1 diterima | Kerentanan Next.js 14 (`npm audit` 13: 1 kritis, 4 tinggi, 6 sedang, 2 rendah). |
| O-48 | P2 | Autentikasi MongoDB belum diterapkan; repo publik memuat catatannya. |
| O-45 | P3 | `img-src https:` pada CSP. |
| O-32, O-39, O-43 | P2/P3 | JPEG hanya struktur; Word belum diuji di Word asli; ekspor di proses utama. |

## 10. Rilis produksi (disetujui pemilik)

Rilis `20261201-103647` dari `817aa00`, cadangan database dibuat lebih dulu. Pangkas rilis lama **dilewati** (penghapusan belum disetujui): tiga rilis tersimpan, disk naik ke 95% (sisa 3,5 GB). Sesudah aktif: health 200; rute admin baru 401 tanpa sesi; halaman daftar meminta kode; pendaftaran tanpa kode ditolak 403 dari luar. Satu akun (superadmin, terverifikasi), belum ada kode undangan. Alur sesudah login, email, dan AI di produksi TIDAK DIVERIFIKASI. Caddyfile tidak diubah.
