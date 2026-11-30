'use strict'
// Bank pertanyaan TETAP per bagian (D17-03). Pelatih bertanya; isi naskah hanya berasal dari jawaban penulis.
const q = (id, text, hint, required = true) => ({ id, text, hint, required })

const SECTIONS = [
  { key: 'introduction', label: 'Pendahuluan', heading: { indonesia: 'Pendahuluan', english: 'Introduction' }, questions: [
    q('masalah', 'Masalah apa yang Anda teliti?', 'Jelaskan keadaan nyata yang menimbulkan masalah itu.'),
    q('penting', 'Mengapa masalah itu penting, dan bagi siapa?', 'Sebutkan dampaknya menurut pengetahuan Anda.'),
    q('celah', 'Apa yang belum dikerjakan penelitian sebelumnya?', 'Tulis sitasi hanya bila referensinya sudah ada di tab Referensi, misalnya [@kunci].', false),
    q('tujuan', 'Apa tujuan dan kontribusi penelitian Anda?', 'Satu atau beberapa kalimat.')
  ] },
  { key: 'related_work', label: 'Tinjauan pustaka', heading: { indonesia: 'Tinjauan Pustaka', english: 'Related Work' }, questions: [
    q('kelompok', 'Kelompok pendekatan apa saja yang sudah ada?', 'Sebutkan menurut bacaan Anda.'),
    q('temuan', 'Apa temuan penting tiap kelompok, beserta sitasinya?', 'Gunakan kunci sitasi dari tab Referensi, misalnya [@kunci].'),
    q('beda', 'Apa bedanya penelitian Anda?', '')
  ] },
  { key: 'methodology', label: 'Metode', heading: { indonesia: 'Metode', english: 'Methodology' }, questions: [
    q('data', 'Data atau objek apa yang dipakai, dan bagaimana diperoleh?', 'Tulis jumlah dan ukuran persis seperti yang Anda punya.'),
    q('langkah', 'Langkah apa saja yang Anda lakukan, berurutan?', ''),
    q('alat', 'Alat, perangkat lunak, atau model apa yang dipakai?', '', false),
    q('ukur', 'Bagaimana hasilnya diukur atau diuji?', 'Sebutkan ukuran evaluasinya.')
  ] },
  { key: 'results', label: 'Hasil', heading: { indonesia: 'Hasil', english: 'Results' }, questions: [
    q('angka', 'Hasil apa yang Anda peroleh? Tulis angkanya.', 'Hanya angka yang benar-benar Anda ukur. Angka lain akan dibuang dari draf.'),
    q('banding', 'Dibandingkan dengan apa, dan berapa nilainya?', '', false),
    q('kejutan', 'Adakah hasil yang tidak sesuai harapan?', '', false)
  ] },
  { key: 'discussion', label: 'Pembahasan', heading: { indonesia: 'Pembahasan', english: 'Discussion' }, questions: [
    q('arti', 'Menurut Anda, apa arti hasil tersebut?', ''),
    q('sebab', 'Apa yang mungkin menyebabkannya?', 'Tandai bila itu masih dugaan.', false),
    q('batas', 'Apa keterbatasan penelitian ini?', '')
  ] },
  { key: 'conclusion', label: 'Kesimpulan', heading: { indonesia: 'Kesimpulan', english: 'Conclusion' }, questions: [
    q('jawab', 'Apa jawaban atas tujuan penelitian?', ''),
    q('manfaat', 'Siapa yang dapat memakai hasil ini dan untuk apa?', '', false),
    q('lanjut', 'Apa pekerjaan lanjutan yang Anda sarankan?', '', false)
  ] },
  { key: 'abstract', label: 'Abstrak', heading: { indonesia: 'Abstrak', english: 'Abstract' }, questions: [
    q('latar', 'Satu kalimat latar belakang dan masalah.', ''),
    q('metode', 'Ringkas metode Anda.', ''),
    q('hasil', 'Hasil utama beserta angkanya.', 'Hanya angka yang benar-benar Anda ukur.'),
    q('simpul', 'Simpulan utama.', '')
  ] }
]
const SECTION_BY_KEY = Object.fromEntries(SECTIONS.map((s) => [s.key, s]))

module.exports = { SECTIONS, SECTION_BY_KEY }
