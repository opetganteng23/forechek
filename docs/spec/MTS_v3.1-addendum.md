# MTS v3.1 Addendum: Tahap 9 sampai 14

Dokumen tambahan atas `MTS_v3.0.md`. Prinsip v3.0 tetap berlaku penuh: sitasi hanya dari referensi terverifikasi; AI hanya mengusulkan dan pengguna menyetujui; hasil adalah bantuan, bukan vonis; data penelitian tidak pernah dikarang; berkas unggahan adalah data tak tepercaya.

Cara kerja: tahap demi tahap dengan gerbang QC. Gerbang lulus hanya bila lint, tes, dan build hijau, bukti dicatat, tidak ada temuan P0 atau P1 yang terbuka, dan hal yang tidak teruji ditulis "TIDAK DIVERIFIKASI".

## Tahap 9: Impor Word, kesenjangan, daftar pustaka, langkah berikutnya, daftar periksa

Isi:
- Impor `.docx` dalam mode peninjau: unggah, pratinjau (sesi sementara 1 jam), konfirmasi, lalu menjadi versi baru lewat jalur simpan yang ada. Berkas asli tidak disimpan.
- Analisis kesenjangan deterministik terhadap aturan venue atau aturan umum.
- Urai daftar pustaka teks menjadi DOI, judul, penulis, tahun (upaya terbaik) yang dapat dikoreksi, lalu verifikasi satu per satu atas permintaan.
- Panel "Langkah berikutnya", papan bagian, dan daftar periksa submit.

Kriteria lulus gerbang:
- Berkas berbahaya (zip bomb, path traversal, relasi eksternal, XXE, `.docm`, `.doc`, arsip rusak) ditolak atau dinetralkan, dibuktikan tes dengan fixture buatan sendiri.
- Parser berjalan di worker dengan batas waktu dan memori; waktu pada dokumen besar diukur.
- Kepemilikan, batas laju, batas badan, dan Origin diuji lewat HTTP.
- Alur UI diuji dengan peramban dan tangkapan layar disimpan.

## Tahap 10: Target dari pedoman teks dan template LaTeX

Isi:
- Pengguna menempel pedoman penulis (maks. 60.000 karakter) dan/atau mengunggah template LaTeX (`.tex` atau `.zip` kecil; hanya `.tex`, `.cls`, `.sty`, `.bst`).
- Ekstraksi aturan: deterministik untuk LaTeX; AI dengan keluaran JSON tervalidasi dan kutipan bukti untuk pedoman teks.
- Pengguna mengonfirmasi, mengubah, atau menghapus tiap aturan. Hanya aturan terkonfirmasi yang dipakai.
- Laporan memakai kalimat "berdasarkan aturan yang Anda konfirmasi".

Kriteria lulus gerbang:
- Aturan tanpa bukti dibuang; keluaran AI tidak valid atau berbahaya tidak pernah masuk sebagai aturan terkonfirmasi.
- Tes red-team injeksi prompt pada teks pedoman.
- Arsip template berbahaya ditolak; berkas tidak pernah dieksekusi.
- Penghapusan oleh pengguna, hapus paper, dan hapus akun menghapus sumber dan aturan.
- Ekstraksi dengan AI nyata dicatat TIDAK DIVERIFIKASI sampai diuji di staging.

## Tahap 11: Pemandu penulisan per bagian (BELUM)
Pelatih dan penyusun draf yang hanya memakai masukan pengguna. Tidak mengarang data atau sitasi. Belum dikerjakan.

## Tahap 12: Gambar (BELUM)
Unggah gambar, caption, label, ekspor, dan pemeriksaan. Belum dikerjakan.

## Tahap 13: Diagram Mermaid dan isi naskah ke template LaTeX (BELUM)
Belum dikerjakan.

## Tahap 14: Ekspor Word, draw.io, grafik dari CSV (BELUM)
Menunggu permintaan pengguna nyata.

## Sengaja DITUNDA

| Hal | Alasan |
|---|---|
| Cek kemiripan berlisensi | Butuh lisensi dan korpus pihak ketiga. Forechek hanya mengarahkan ke layanan institusi atau jurnal. |
| Pengambilan pedoman lewat URL | Risiko SSRF dan konten yang berubah. Pengguna menempel teks. |
| Detektor "teks AI" | Tidak andal dan berisiko menuduh penulis. Tidak dibuat. |
| Editor Word penuh | Mode peninjau lebih dulu: nilai tertinggi dengan risiko lebih rendah. |
