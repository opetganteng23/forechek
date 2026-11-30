# Laporan QA/QC Tahap 11: pemandu penulisan per bagian

Tanggal: 2026-11-30. Cabang: `feature/tahap-10-14`. **Gerbang penuh `bash scripts/qa/gate.sh` pada commit `2474440`, pohon kerja bersih: LULUS 29 dari 29 tahap (25 menit).**

**Keputusan gerbang: LULUS.** Tidak ada temuan P0 atau P1 terbuka. Satu perbaikan kecil dibuat SESUDAH gerbang (O-26, daftar kata bilangan): diverifikasi tes unit `packages/coach` 10/10, dan ikut gerbang penuh Tahap 12.

## 1. Yang diuji

| Area | Isi |
|---|---|
| Pertanyaan | bank tetap untuk 7 bagian; jawaban maks. 2.000 karakter; pertanyaan wajib harus terjawab sebelum draf |
| Draf | AI tiruan; hanya kalimat yang angkanya, istilah berhuruf kapitalnya, sitasinya, dan klaimnya ada pada jawaban; kalimat dibuang dilaporkan beserta alasannya |
| Persetujuan | wajib mencentang "sudah membaca"; bagian yang sudah ada menjadi usulan edit (alur terima yang ada); bagian baru menjadi versi baru sebelum daftar pustaka; compare-and-swap |
| Kuota | kuota yang sama dengan Chat, tugas `coach` di buku besar |
| Regresi | seluruh fitur Tahap 1 sampai 10 |

## 2. Angka (gerbang `2474440`)

| Pemeriksaan | Hasil |
|---|---|
| Lint | 0 error, 10 peringatan (sama) |
| Unit | 534 lulus, 0 gagal (10 tes baru `packages/coach`) |
| Build | lulus |
| e2e HTTP | **507/507** (`tahap11` 27/27 baru) |
| UI Chrome | **213/213** (`tahap11-ui` 19/19 baru) |
| Audit klik | 31 halaman, 214 tautan (183 diklik), 364 tombol (328 diklik), 0 tanpa efek, 0 masalah |
| `npm audit` | tidak ada dependensi baru |

Waktu penjaga draf: 11.970 karakter 13 ms. Tangkapan layar: `docs/qa/screenshots/tahap11/`.

## 3. Pemeriksaan keamanan mandiri

| Butir | Hasil dan bukti |
|---|---|
| Berkas tak tepercaya, XXE, SVG | tahap ini tidak menerima berkas |
| SSRF, eksekusi | tidak ada `fetch`, modul jaringan, `child_process`, `fs`, `vm`, `eval` di paket, layanan, dan rute pemandu |
| Kepemilikan, 401, Origin | 5 rute: 401 tanpa login, 404 untuk pengguna lain, 403 Origin asing pada rute pengubah; kunci bagian asing (termasuk `__proto__`) 404 |
| Batas laju, 413 | draf 429 (diuji); jawaban 60 per menit dan persetujuan 20 per menit dikonfigurasi, **tidak diuji tersendiri**; jawaban dan badan berlebih 413 |
| Tidak ada data atau sitasi karangan | penjaga draf (angka, kata bilangan, istilah, sitasi, klaim) ditambah penyaring sitasi proyek; persetujuan menolak sitasi tanpa referensi terverifikasi |
| Label dan konfirmasi | "Draf AI dari jawaban Anda, belum disetujui"; menyunting draf membatalkan centang; naskah tidak berubah sebelum persetujuan |
| Injeksi prompt | jawaban di antara pembatas yang tidak dapat ditutup dari data; `tools: []` |
| Kuota | habis berarti penyedia tidak dipanggil; galat penyedia tidak ditagih |
| Penghapusan | hapus jawaban, hapus paper, hapus akun diperiksa di database; `CoachDraft` ada di `cascade.js`; jawaban yang dihapus saat model bekerja tidak hidup kembali |
| Rahasia dan isi pengguna di log | log server gerbang tidak memuat jawaban penulis, sandi uji, atau kunci uji; galat penyedia tidak diteruskan ke respons |

## 4. Perubahan pada tes dan alat

Tidak ada berkas tes lama yang diubah.

| Berkas | Perubahan | Alasan | Melonggarkan? |
|---|---|---|---|
| `scripts/qa/gate.sh`, `ui-audit.js` | menambah `tahap11`, `tahap11-ui`, tab Pandu | cakupan baru | Tidak |
| `packages/ai/src/providers/demo.js` (penyedia uji) | cabang untuk pemandu dengan penanda `[[kode:...]]` | menguji penjaga draf | Tidak |
| `tahap11.js`, `tahap11-ui.js` (baru) | putaran pertama 2 pemeriksaan gagal: teks tiruan saya taruh di dalam jawaban sehingga sah dianggap bahan; penanda diganti sandi huruf | kesalahan rancangan tes | Tidak |
| `targetService.js` (kode Tahap 10) | memakai pembantu AI bersama `assistantAi.js` | menghapus salinan; e2e `tahap10` tetap 42/42 | Tidak |

## 5. TIDAK DIVERIFIKASI

- Mutu draf dan kepatuhan model AI nyata terhadap larangan menambah fakta.
- Seberapa sering penjaga membuang kalimat yang sah pada tulisan nyata (salah buang).
- Bahasa Inggris pada alur penuh; naskah LaTeX pada alur HTTP (diuji di unit).
- Tahap 11 belum di-deploy.

## 6. Temuan terbuka

| ID | Tingkat | Isi |
|---|---|---|
| O-26 | P2, diperbaiki | Kata bilangan "seratus", "seribu", "sejuta", "lusin", belasan bahasa Inggris, dan "dozen" tidak dikenali penjaga. Diperbaiki sesudah gerbang. "satu" dan "one" sengaja tidak diperiksa. |
| O-27 | P2 | Penjaga tidak mendeteksi penambahan makna tanpa penanda: angka asli yang dipasangkan dengan benda yang salah, nama di AWAL kalimat berhuruf biasa, atau sebab akibat karangan. Ditahan oleh label, peringatan di layar, dan persetujuan wajib. |
| O-28 | P3 | Pencocokan klaim berbasis potongan kata dapat membuang kalimat sah. |
| O-29 | P3 | Pemakaian tetap ditagih bila seluruh kalimat dibuang (token sudah terpakai). |
