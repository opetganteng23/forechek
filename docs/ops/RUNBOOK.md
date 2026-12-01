# RUNBOOK operasional

STATUS PENGUJIAN: **BELUM DIUJI** pada infrastruktur nyata (tidak ada staging, MongoDB terkelola, atau alerting di lingkungan pengembangan ini).
Setiap prosedur di bawah adalah rencana yang harus dijalankan dan dicatat hasilnya sebelum Gate 7 (MTS 42.4). Catat tanggal dan hasil di tabel akhir.

## 1. Backup dan restore database

- **Backup**: MongoDB Atlas -> Cloud Backup (snapshot terjadwal, retensi sesuai kebijakan) ATAU `mongodump --uri "$MONGODB_URI" --gzip --archive=backup-YYYYMMDD.gz` dari penjadwal. Simpan di penyimpanan terenkripsi terpisah dari server aplikasi. Backup berisi naskah pengguna: perlakukan sebagai data sensitif dan terapkan retensi yang sama dengan kebijakan privasi.
- **Uji restore (wajib sebelum rilis)**:
  1. Restore ke database KOSONG terpisah (`mongorestore --uri "$RESTORE_URI" --gzip --archive=backup.gz --nsInclude 'publikasi_db.*'`).
  2. Bandingkan jumlah dokumen per koleksi dengan sumber: `users`, `projects`, `manuscriptversions`, `references`, `readinessreports`, `editproposals`, `usageledgers`.
  3. Jalankan aplikasi terhadap hasil restore dan masuk dengan akun uji; buka satu proyek dan versi naskah; jalankan `GET /api/health`.
  4. Catat selisih dan durasi (RTO) serta usia data (RPO) di tabel hasil.
- **Penghapusan pengguna vs backup**: data yang dihapus pengguna tetap ada di backup sampai backup itu kedaluwarsa; kebijakan privasi wajib menyatakannya. Setelah restore, jalankan ulang daftar permintaan penghapusan yang tercatat.

## 2. Rollback

- Rilis diberi tag git (`vX.Y.Z`). Rollback = deploy ulang tag sebelumnya. Perubahan skema bersifat aditif (bidang/indeks baru); sebelum menurunkan versi, pastikan kode lama mengabaikan bidang baru (Mongoose mode strict).
- Indeks unik baru yang gagal terbentuk (data lama duplikat) muncul sebagai galat saat boot; perbaiki data, jangan menghapus indeks keamanan.
- Uji rollback pada staging sebelum rilis: deploy tag N, deploy tag N-1, jalankan `scripts/e2e/*.js`.

## 3. Pemantauan dan alert

- Health: `GET /api/health` (200 `ok` / 503 `degraded`). Pantau dari layanan eksternal tiap 1 menit; alert bila 3 kali berturut-turut gagal.
- Log berstruktur JSON per permintaan (`requestId`, status, ms). Log TIDAK memuat isi naskah, prompt, atau rahasia. Alihkan stdout ke agregator; alert pada `level:"error"` dan lonjakan status 5xx.
- Pantau pemakaian token (`usageledgers`) terhadap anggaran bulanan; alert pada 80% anggaran.
- Pekerja retensi: `npm run retention` dijadwalkan harian; alert bila kode keluar bukan 0 (gagal hapus).

## 4. Insiden

- Kontak insiden dan dukungan: **[ISI - belum ditetapkan]**. Penanggung jawab keamanan: **[ISI]**.
- Kebocoran data: nonaktifkan akses (`NEXTAUTH_SECRET` diputar membatalkan semua sesi), bekukan deploy, kumpulkan `requestId`, ikuti kewajiban pemberitahuan pelanggaran data yang berlaku (perlu penasihat hukum).
- Rahasia terbuka: putar kunci terkait (Anthropic, Midtrans, Gmail, Google, MongoDB) lalu deploy ulang.
- Penyedia AI/literatur gagal: aplikasi mengembalikan `PROVIDER_*` terstruktur dan tetap melayani fitur lain; tidak ada tindakan data.

## 5. Permintaan penghapusan data

Pengguna dapat menghapus akun sendiri (`DELETE /api/account`). Untuk permintaan lewat kanal dukungan: verifikasi identitas, lalu hapus lewat `deleteAccountCompletely(userId)` (packages/db/cascade.js) dan catat tanggal. `usageledgers` dan `payments` dipertahankan (catatan teknis/keuangan tanpa isi naskah).

## 6. Hasil uji (isi saat dijalankan)

| Prosedur | Tanggal | Hasil | Catatan |
|---|---|---|---|
| Restore dari backup | 2026-11-30 | LULUS sebagian | `restore-test.sh` di server produksi: 19 koleksi, 1 dokumen sumber = 1 dokumen pulihan, 0 tidak cocok, pulih 2 detik, arsip 2.398 byte. Langkah 3 (menjalankan aplikasi terhadap hasil pulih) tidak dilakukan; volume data hampir kosong sehingga waktu pulih belum bermakna |
| Rollback tag N-1 | - | BELUM DIUJI | - |
| Rilis manual server bersama | 2026-12-01 | LULUS | Rilis 20261201-055353 (perbaikan O-38) lalu 20261201-055719 (Tahap 10 sampai 14). Cadangan dibuat sebelum tiap rilis. Rilis kedua: koneksi SSH terputus sesudah build selesai, aktivasi dilanjutkan terpisah; produksi tetap melayani rilis lama selama jeda. Sesudahnya health 200, rute baru 401 tanpa sesi, 2 rilis disimpan, disk 93% (sisa 4,6 GB) |
| Alert health/5xx | - | BELUM DIUJI | - |
| Rilis manual server bersama | 2026-12-01 | LULUS | Rilis 20261201-103647 (pengamanan produksi). Tanpa pangkas rilis lama; disk 95%, sisa 3,5 GB. Rollback: 20261201-055719 (pendaftaran kembali terbuka dan syarat verifikasi hilang) |
| Pembersihan disk server | 2026-12-01 | LULUS | Disetujui pemilik: rilis 20261201-055353, cache build dua rilis, dan unggahan lama (.tgz, logo.png) dihapus. Disk 95% menjadi 92% (sisa 5,2 GB). Rilis aktif 20261201-103647, rollback 20261201-055719; health 200 sesudahnya |
| Pemasangan kunci Midtrans produksi | 2026-12-01 | LULUS sebagian | Atas perintah pemilik: 4 variabel MIDTRANS dipasang di env server (cadangan env disimpan, izin 600), aplikasi dimuat ulang, health 200, webhook tanpa tanda tangan 401, kunci server diterima API produksi (status pesanan tak dikenal: 404). Harga belum ditetapkan, belum ada tombol beli, alur pembayaran nyata BELUM DIUJI |

## 7. Pembayaran: satu pembelian uji di produksi

Status: **BELUM PERNAH dijalankan.** Halaman **Paket** (`/dashboard/billing`) sudah di-deploy pada rilis 20261201-130010 (2026-12-01): sesudah aktif, health 200, rute pembayaran 401 tanpa sesi, webhook bertanda tangan salah 401, bertanda tangan sah untuk pesanan tak ada 404, indeks unik terbentuk, 0 pembayaran, harga publik kosong. Jangan isi harga publik di menu Harga paket sebelum prosedur ini lulus.

### 7.1 Persiapan
1. Rilis aktif memuat halaman Paket; `/api/health` 200.
2. Env server: 4 variabel `MIDTRANS_*` terisi, `MIDTRANS_IS_PRODUCTION=true`; `MIDTRANS_ALLOW_FAKE` dan `MIDTRANS_FAKE_URL` **tidak ada**. Jangan pernah menampilkan nilainya.
3. Dashboard Midtrans mode **Production**: menu Settings, Payment, bagian Notification URL, isi *Payment Notification URL* dengan `https://forechek.ailo.ai.id/api/payments/webhook`. Nama menu dapat berubah ([dokumentasi](https://docs.midtrans.com/docs/https-notification-webhooks)). Sebagian metode (misalnya GoPay) dapat memakai URL lain; karena itu uji memakai metode yang akan dijual.
4. Pastikan metode yang dipakai untuk uji sudah aktif di akun Midtrans.
5. Cadangkan database: `bash ~/apps/forechek/bin/backup-mongo-docker.sh`.

### 7.2 Metode yang dapat dikembalikan dananya
Menurut dokumentasi Midtrans yang dibaca 2026-12-01, pengembalian dana lewat Midtrans tersedia untuk **kartu kredit** (hanya acquirer tertentu), **GoPay, ShopeePay, QRIS**, Akulaku, dan Kredivo; halaman dokumentasinya tidak sepenuhnya seragam. **Transfer bank / virtual account tidak dapat dikembalikan lewat Midtrans** (harus ditransfer manual). Periksa lagi [daftar resmi](https://docs.midtrans.com/docs/what-payment-method-that-have-refund-feature) dan syarat akun Anda sebelum membayar.
**Saran: pakai QRIS atau GoPay dari akun Anda sendiri.** Biaya transaksi mungkin tidak kembali.

### 7.3 Pembelian uji
1. Masuk sebagai superadmin, buka **Paket**. Pada kartu **Paket uji (superadmin)** isi harga kecil (misalnya 10000), simpan. Paket ini hanya terlihat superadmin.
2. Tekan **Beli paket ini**, setujui, bayar dengan metode dari 7.2.
3. Tunggu 1 sampai 2 menit, tekan **Periksa status**.
4. Lulus bila: pesanan **Lunas**; paket Pro berlaku 1 hari (atau bertambah 1 hari); email konfirmasi diterima; di dashboard Midtrans notifikasi dijawab 200.
5. Kembalikan dana (7.4), lalu kosongkan harga paket uji.
6. Catat nomor pesanan, metode, waktu, dan hasil di tabel bagian 6. Jangan catat kunci atau data kartu.

### 7.4 Mengembalikan dana
1. Dashboard Midtrans Production, buka transaksi menurut nomor pesanan (`FC-...`), pilih Refund ([panduan](https://docs.midtrans.com/docs/how-can-i-refund-transaction)). Sebagian transaksi kartu yang belum *settlement* hanya dapat di-*cancel*.
2. Aplikasi menandai pesanan **Dana dikembalikan** (atau, untuk cancel sesudah lunas, tetap Lunas dengan catatan "perlu diperiksa").
3. **Paket TIDAK dicabut otomatis.** Cabut lewat menu **Pengguna**: pilih pengguna, ubah paket menjadi Trial.
4. Daftar pesanan yang perlu diperiksa (tanpa data rahasia):
```bash
docker exec ailabs-deploy-mongo-1 mongosh --quiet --eval 'db.getSiblingDB("forechek").payments.find({review:{$exists:true}},{_id:0,gatewayOrderId:1,status:1,review:1}).toArray()'
```

### 7.5 Dibayar tetapi paket tidak aktif
1. Di dashboard Midtrans, pastikan statusnya *settlement* (atau *capture* dengan fraud *accept*) dan jumlahnya sama.
2. Periksa jawaban notifikasi di dashboard dan log: `grep -E "payment_|/api/payments/webhook" ~/apps/forechek/logs/out.log | tail -n 30`.

| Jawaban webhook | Arti | Tindakan |
|---|---|---|
| tidak ada notifikasi | URL belum diisi atau tidak terjangkau | perbaiki 7.1 langkah 3, kirim ulang notifikasi |
| 401 | tanda tangan tidak cocok: server key atau mode salah | samakan kunci dan mode, `pm2 reload forechek --update-env`, kirim ulang |
| 404 | nomor pesanan tidak ada di aplikasi | pesanan dibuat di luar aplikasi ini; kembalikan dana |
| 409 | jumlah berbeda dari catatan server | jangan aktifkan; kembalikan dana dan selidiki |
| 503 | status belum terkonfirmasi lewat API Midtrans | Midtrans mengirim ulang; periksa koneksi keluar server |

3. Kirim ulang notifikasi dari dashboard Midtrans. Aman diulang: paket tidak bertambah dua kali, dan aktivasi yang terputus dituntaskan.
4. Bila tetap gagal, pilih satu: **(a)** kembalikan dana (7.4), atau **(b)** superadmin mengaktifkan paket manual lewat menu **Pengguna**. Sesudah (b), jangan kirim ulang notifikasi, agar paket tidak ditambahkan lagi.

### 7.6 Membatalkan pesanan yang belum dibayar
Pengguna menekan **Batalkan pesanan** di halaman Paket (ditolak bila Midtrans menyatakan sudah dibayar), atau pengelola memilih *expire* di dashboard. Pesanan yang tidak dibayar kedaluwarsa dalam 24 jam.

### 7.7 Menghentikan penjualan
Kosongkan semua harga (Harga paket) dan harga paket uji: pesanan baru tidak bisa dibuat. **Jangan** mengosongkan `MIDTRANS_SERVER_KEY` selagi ada pesanan tertunda, karena notifikasinya akan ditolak.
**Awas rollback:** rilis sebelum halaman Paket tidak mengenal paket uji dan akan memberinya 30 hari sebagai Institusi, serta tidak mengecek ulang status ke Midtrans. Sebelum rollback, kosongkan harga dan pastikan tidak ada pesanan tertunda.

### 7.8 TIDAK DIVERIFIKASI
- Midtrans asli (sandbox maupun produksi): pembuatan transaksi, bentuk notifikasi, jawaban cek status, `expire`, dan refund. Semua uji memakai Midtrans tiruan.
- Snap.js asli di bawah Content-Security-Policy aplikasi, termasuk 3-D Secure dan pengalihan ke aplikasi e-wallet.
- Jumlah minimum per metode, biaya, dan syarat refund akun ini.
- Pengiriman email konfirmasi; pembentukan indeks unik baru pada database produksi (koleksi pembayaran kosong saat diperiksa 2026-12-01).
