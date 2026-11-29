'use strict'
// Panel "Langkah berikutnya", papan bagian, dan daftar periksa submit. Fungsi MURNI dan deterministik (tanpa AI, tanpa I/O).
// Teks di sini tampil ke pengguna: jelas, sederhana, tanpa klaim kepatuhan.

const CHECKLIST = Object.freeze([
  { id: 'guidelines', label: 'Baca pedoman penulis dari venue tujuan.' },
  { id: 'template', label: 'Pakai templat resmi dari venue.' },
  { id: 'citations', label: 'Cocokkan sitasi di teks dengan daftar pustaka.' },
  { id: 'anonymize', label: 'Hapus identitas penulis bila venue memakai tinjauan buta ganda.' },
  { id: 'supplements', label: 'Siapkan berkas pendukung dan surat pengantar (cover letter).' },
  { id: 'similarity', label: 'Cek kemiripan lewat layanan institusi atau jurnal. Forechek tidak menggantikannya.' },
  { id: 'final', label: 'Simpan versi final lalu unduh paketnya.' },
  { id: 'portal', label: 'Kirim lewat portal resmi venue.' }
])
const CHECKLIST_IDS = Object.freeze(CHECKLIST.map((c) => c.id))
const BOARD_STATUSES = Object.freeze(['todo', 'fix', 'done'])
const BOARD_KEY_RE = /^[a-z0-9_.\- ]{1,80}$/i

const FROM_GAP = { fail: 'todo', warn: 'fix', ok: 'done', info: 'fix' }

// Papan bagian: status awal dari analisis kesenjangan, ditimpa pilihan pengguna.
function buildBoard(gap, overrides = {}) {
  if (!gap) return []
  return gap.items
    .filter((i) => i.group === 'bagian' && i.id !== 'order')
    .map((i) => {
      const auto = FROM_GAP[i.status] || 'fix'
      const mine = Object.prototype.hasOwnProperty.call(overrides, i.id) && BOARD_STATUSES.includes(overrides[i.id]) ? overrides[i.id] : null
      return { id: i.id, title: i.title, auto, status: mine || auto, manual: Boolean(mine), detail: i.detail }
    })
}

const step = (id, title, reason, tab, button) => ({ id, title, reason, tab, button })

// state: { hasManuscript, hasTarget, board, references: {total, verified}, bibliographyCount, reportCurrent, checklist: {id: true} }
function computeNextStep(state) {
  const { hasManuscript, hasTarget, board = [], references = { total: 0, verified: 0 }, bibliographyCount = 0, reportCurrent, checklist = {} } = state
  if (!hasManuscript) return step('manuscript', 'Tambahkan naskah', 'Paper ini belum punya naskah. Tempel teks atau impor dari Word.', 'naskah', 'Tambah naskah')
  if (!hasTarget) return step('target', 'Tentukan target publikasi', 'Aturan pemeriksaan bergantung pada venue atau pedoman yang Anda pilih.', 'kesiapan', 'Pilih target')
  const missing = board.filter((b) => b.status !== 'done')
  const todo = missing.filter((b) => b.status === 'todo')
  if (todo.length) return step('sections', 'Lengkapi bagian yang kurang', `Belum ada: ${todo.slice(0, 3).map((b) => b.title).join(', ')}.`, 'kesenjangan', 'Lihat kesenjangan')
  const unverified = references.total - references.verified
  if (unverified > 0 || bibliographyCount > references.total) {
    const reason = unverified > 0 ? `${unverified} referensi belum terverifikasi.` : `${bibliographyCount} entri di daftar pustaka, tetapi baru ${references.total} referensi dicek.`
    return step('references', 'Periksa referensi', reason, unverified > 0 ? 'referensi' : 'kesenjangan', 'Periksa referensi')
  }
  if (missing.length) return step('sections', 'Rapikan bagian yang perlu diperbaiki', `Perlu diperbaiki: ${missing.slice(0, 3).map((b) => b.title).join(', ')}.`, 'kesenjangan', 'Lihat kesenjangan')
  if (!reportCurrent) return step('readiness', 'Jalankan pemeriksaan kesiapan', 'Versi naskah terbaru belum diperiksa.', 'kesiapan', 'Periksa kesiapan')
  const open = CHECKLIST.filter((c) => !checklist[c.id])
  if (open.length === CHECKLIST.length) return step('export', 'Siapkan paket ekspor', 'Pemeriksaan sudah dijalankan. Unduh paket lalu lanjutkan daftar periksa.', 'ekspor', 'Buka ekspor')
  if (open.length) return step('checklist', 'Selesaikan daftar periksa submit', `${open.length} butir belum dicentang.`, 'daftar', 'Buka daftar periksa')
  return step('submit', 'Periksa sekali lagi lalu kirim', 'Semua butir daftar periksa sudah Anda centang.', 'daftar', 'Lihat daftar periksa')
}

module.exports = { CHECKLIST, CHECKLIST_IDS, BOARD_STATUSES, BOARD_KEY_RE, buildBoard, computeNextStep }
