// Isi teks landing page. Aturan (ditegakkan tes apps/web/test/landingContent.test.js):
//   kartu/butir: judul 3 sampai 6 kata, satu kalimat maksimal 18 kata; butir batasan: satu kalimat pendek; jawaban FAQ maksimal 30 kata.
//   tanpa em dash, tanda panah, statistik atau testimoni karangan.

export const PROBLEMS = [
  { icon: 'rules', title: 'Aturan venue sulit dilacak', text: 'Tiap jurnal punya aturan sendiri, dan sering berubah.' },
  { icon: 'references', title: 'Referensi yang bermasalah', text: 'DOI keliru atau sitasi tak cocok membuat naskah mudah ditolak.' },
  { icon: 'history', title: 'Revisi tanpa jejak jelas', text: 'Naskah berpindah-pindah dokumen, sehingga sulit tahu apa yang berubah.' }
]

export const STEPS = [
  { art: 'upload', title: 'Unggah naskah Anda', text: 'Tempel teks atau unggah berkas, lalu strukturnya dikenali.' },
  { art: 'venue', title: 'Pilih target publikasi', text: 'Pilih jurnal atau konferensi tujuan beserta aturannya.' },
  { art: 'check', title: 'Periksa kesiapan naskah', text: 'Lihat aturan mana yang sudah terpenuhi dan mana yang belum.' },
  { art: 'zip', title: 'Perbaiki lalu ekspor', text: 'Setujui usulan edit, lalu unduh paket siap Overleaf.' }
]

export const FEATURES = [
  { icon: 'checklist', title: 'Cek kesiapan per venue', text: 'Naskah dicocokkan dengan aturan venue yang Anda pilih.' },
  { icon: 'references', title: 'Referensi dicek ke sumber', text: 'Sitasi dicocokkan dengan OpenAlex dan Crossref, bukan ditebak.' },
  { icon: 'pencil', title: 'Usulan edit tetap Anda setujui', text: 'Asisten hanya mengusulkan, perubahan masuk setelah Anda terima.' },
  { icon: 'package', title: 'Ekspor LaTeX dan BibTeX', text: 'Unduh paket ZIP yang siap diunggah ke Overleaf.' },
  { icon: 'bars', title: 'Indikator tanpa vonis', text: 'Kemiripan dan gaya tampil sebagai angka, bukan tuduhan.' },
  { icon: 'history', title: 'Riwayat versi lengkap', text: 'Setiap perubahan tersimpan dan bisa dipulihkan kapan saja.' }
]

export const PILLARS = [
  { icon: 'references', title: 'Referensi dari sumber nyata', text: 'Kalau sumbernya tidak ditemukan, kami bilang apa adanya.' },
  { icon: 'approve', title: 'Anda yang memutuskan', text: 'Tidak ada perubahan masuk tanpa persetujuan Anda.' },
  { icon: 'trash', title: 'Data bisa dihapus', text: 'Hapus paper atau seluruh akun kapan saja dari halaman Akun.' }
]

export const LIMITS = [
  'Tidak menjamin naskah diterima.',
  'Tidak menggantikan penelaah, pembimbing, atau editor.',
  'Bukan alat deteksi plagiarisme resmi.',
  'Aturan venue masih diverifikasi, jadi ada peringatan.',
  'Hasil AI bisa keliru, jadi periksa sebelum menerima.'
]

export const FAQ = [
  { q: 'Apa itu Forechek?', a: 'Aplikasi untuk menyiapkan naskah ilmiah sebelum submit: cek aturan venue, verifikasi referensi, kelola versi, dan ekspor LaTeX.' },
  { q: 'Siapa yang cocok memakainya?', a: 'Dosen, peneliti, dan mahasiswa pascasarjana yang menyiapkan naskah untuk jurnal atau konferensi.' },
  { q: 'Apakah naskah saya aman?', a: 'Hanya akun Anda yang dapat membukanya. Bagian relevan dikirim ke penyedia AI hanya untuk menjawab permintaan Anda, dan dapat dihapus kapan saja.' },
  { q: 'Apakah naskah dijamin diterima?', a: 'Tidak. Forechek menunjukkan hal yang bisa diperbaiki sebelum submit. Keputusan penerimaan ada pada venue.' },
  { q: 'Venue apa saja yang didukung?', a: 'Beberapa profil awal, termasuk IEEE serta profil Scopus dan SINTA umum. Aturannya masih diverifikasi dan diberi peringatan.' },
  { q: 'Berapa biayanya?', a: 'Akun gratis punya jatah paper trial. Lihat bagian Harga untuk jatah, kuota, dan harga yang berlaku.' }
]
