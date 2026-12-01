# Tinjauan keamanan: Mermaid, impor draw.io, validasi gambar, ekspor Word

Tanggal: 2026-12-01. Cabang: `feature/pengamanan-produksi`. Tinjauan oleh pembuat kode sendiri (bukan pihak independen): baca kode dan uji otomatis. Tidak ada uji penetrasi pihak ketiga.

Angka lulus seluruh uji yang dikutip ada pada [laporan gerbang](QA-QC-Report-Pengaman.md).

## 1. Diagram Mermaid dan SVG

**Alur.** Sumber diagram diketik pemilik. Server hanya menyimpannya sebagai teks dan tidak pernah merender. Peramban merender dengan Mermaid 11.17.2 (`securityLevel: 'strict'`, `htmlLabels: false`, kunci `secure` agar tidak dapat ditimpa dari sumber), menggambar hasilnya ke kanvas, lalu mengunggah **PNG**. Berkas SVG tidak pernah dikirim ke server dan tidak pernah dilayani.

**Koreksi atas klaim lama.** Komentar kode sebelumnya menyatakan SVG "tidak pernah disisipkan ke halaman". Itu tidak tepat: Mermaid memakai elemen sementara di halaman saat mengukur dan merender. Pertahanan pada tahap itu adalah mode ketat Mermaid (DOMPurify 3.5.0), penyaring sumber, dan CSP berbasis nonce. Komentar sudah dibetulkan.

| Pertahanan | Letak | Bukti |
|---|---|---|
| Penyaring sumber: `click`, `href`, skema alamat, `url()`, tag HTML, pengaturan tersemat, `$$`, atribut gambar; maks. 5.000 karakter dan 200 baris; jenis diagram terdaftar | `packages/figures/src/diagram.js`, dipakai peramban dan server | unit "sumber diagram: jenis dikenal diterima ... bentuk berbahaya ditolak" |
| Muatan yang **lolos** penyaring (kode entitas menjadi tag, entitas HTML, markdown di label, gambar relatif protokol, gaya) | peramban | `pengaman-ui.js`, 8 serangan: tidak ada skrip berjalan, tidak ada elemen `onerror`/`onload`/`iframe`/`foreignObject` tersisip, tidak ada sisa SVG, tidak ada dialog, tidak ada permintaan ke luar |
| CSP halaman: `script-src` nonce dan `strict-dynamic`, `object-src 'none'`, `connect-src 'self'` | `apps/web/middleware.js` | pemeriksaan pelanggaran CSP pada skrip UI |
| SVG sebagai unggahan ditolak | `image.js` | unit "format lain ditolak: SVG, GIF, HTML..." |

**Sisa risiko.**
- Sumber diagram hanya dirender di peramban pemiliknya. Bila kelak diagram dibagikan antar pengguna atau dirender di halaman admin, tinjauan ini tidak berlaku lagi.
- `img-src` pada CSP masih mengizinkan `https:`. Penyaring menolak alamat berskema, tetapi alamat relatif protokol (`//host`) lolos penyaring; pada uji tidak ada permintaan keluar. Mengetatkan `img-src` menjadi `'self' data: blob:` disarankan (perlu diperiksa terhadap avatar Google).
- Keamanan bergantung pada Mermaid dan DOMPurify; `npm audit` mencatat 2 temuan rendah (`mermaid` lewat `katex`).

## 2. Impor draw.io

| Pertahanan | Bukti |
|---|---|
| Maks. 1 MB; diproses di worker berbatas waktu 8 detik, memori 128 MB, 2 serentak | unit `PAYLOAD_TOO_LARGE`; e2e "draw.io di atas 1 MB: 413" |
| DTD dan entitas ditolak (termasuk yang disisipi byte nol), UTF-16 ditolak, tanpa entitas kustom, tanpa pengurai XML umum, tidak mengambil apa pun | unit "draw.io berbahaya atau tidak didukung ditolak" (`XML_DTD`, `XML_ENCODING`, `NOT_DRAWIO`, `DRAWIO_COMPRESSED`, `XML_MALFORMED`) |
| Gagal-tertutup bila ada elemen yang tidak terurai utuh; CDATA dan komentar tak tertutup ditolak | unit yang sama |
| Label: tag dan karakter bermakna Mermaid dibuang; hasil wajib lolos penyaring diagram | unit "label jahat tidak menjadi HTML, tautan, atau perintah" |
| Hanya mengembalikan sumber untuk ditinjau; tidak ada yang disimpan | e2e "impor draw.io: sumber diagram untuk ditinjau, tidak ada yang disimpan" |
| 401, 404, Origin asing 403, batas laju 429 | e2e tahap14 |
| Ekspor: nilai di-escape; lampiran dengan `nosniff` dan CSP sandbox | unit "ekspor draw.io dari flowchart ... escape"; e2e "ekspor draw.io: XML lampiran aman" |

**Diperbaiki dalam tinjauan ini:** pola pembaca atribut (kuadratik), pola kepala flowchart (kuadratik), dan pola garis hubungan pada **ekspor** (kubik: sekitar 3,5 detik pada 4.000 karakter, berjalan di proses utama server).

**Sisa risiko.** Berkas draw.io nyata dari berbagai versi tidak diuji. Batas laju ekspor draw.io (30 per menit) tidak punya tes tersendiri.

## 3. Validasi gambar

| Pertahanan | Bukti |
|---|---|
| Hanya PNG dan JPEG berdasarkan isi, bukan nama; maks. 5 MB, 10.000 px per sisi, 25 juta piksel, 80 MB sesudah diurai | unit "PNG berbahaya atau rusak ditolak" (termasuk bom dan dimensi palsu), "format lain ditolak" |
| PNG: CRC, urutan bagian, data piksel harus tepat sesuai dimensi, bagian kritis asing ditolak | unit yang sama |
| Metadata (EXIF, teks, komentar) dan data sesudah akhir berkas dibuang | unit PNG dan JPEG; e2e "metadata dan data tambahan dibuang sebelum disimpan" |
| 2.000 berkas hasil mutasi acak tidak menimbulkan galat tak terduga | unit "mutasi acak..." |
| Disajikan hanya ke pemilik dengan tipe tetap, `nosniff`, `default-src 'none'; sandbox`, tanpa cache | e2e "berkas dilayani dengan tipe, nosniff, CSP sandbox, tanpa cache"; "pengguna lain: 404" |
| **Baru:** wajib email terverifikasi; 25 MB per akun; batas total seluruh akun diatur superadmin (bawaan 500 MB) | `pengaman.js` |

**Sisa risiko.**
- JPEG hanya diperiksa strukturnya, aliran pikselnya tidak diurai (O-32). Data di dalam aliran pindaian tidak dibersihkan.
- Pemeriksaan kuota tidak atomik; unggahan serentak diperiksa ulang sesudah disimpan dan dibatalkan. Uji serentak tidak melampaui batas, tetapi dalam balapan semua unggahan dapat ditolak.
- Penulisan sementara dapat melewati batas total selama sekejap sebelum dibatalkan.

## 4. Ekspor Word

| Pertahanan | Bukti |
|---|---|
| Semua teks di-escape; karakter tidak sah XML dibuang | unit `docx-security.test.js`: masukan jahat di judul, naskah, tabel, kode, referensi, dan gambar; semua bagian XML diperiksa keseimbangan tag |
| Tanpa makro, objek tertanam, bidang aktif (`instrText`, `fldSimple`, `altChunk`) | tes yang sama |
| Relasi hanya internal; tidak ada `TargetMode`, alamat luar, atau jalur naik | tes yang sama |
| Hanya gambar proyek yang disertakan; jalur pada naskah tidak dibaca dari disk | tes yang sama |
| Daftar pustaka hanya dari referensi terverifikasi; sitasi lain ditandai | unit "docx: sitasi hanya dari referensi terverifikasi..." |
| Kepemilikan dan 401 | e2e "Word: tanpa login 401, pengguna lain 404" |

**Sisa risiko.** Hasil belum pernah dibuka di Microsoft Word atau LibreOffice (O-39). Ekspor berjalan di proses utama (O-43); pada naskah jahat 100 KB terlama 0,8 detik. DOI atau judul dari referensi tampil apa adanya sebagai teks.

## 5. Temuan tinjauan

| ID | Tingkat | Status | Isi |
|---|---|---|---|
| O-44 | P2 | **Diperbaiki** | Pola kubik pada ekspor draw.io dan 18 pola kuadratik lain (impor Word, pemandu, usulan edit, ekspor, penyaring diagram, normalisasi literatur). Lihat D18-04. |
| O-45 | P3 | Terbuka | `img-src https:` pada CSP lebih longgar daripada yang dibutuhkan. |
| O-46 | P3 | Dibetulkan (komentar) | Klaim keliru tentang SVG Mermaid. |
| O-32, O-39, O-43 | P2/P3 | Terbuka | Lihat sisa risiko di atas. |
