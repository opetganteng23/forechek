'use client'
import { useRef, useState } from 'react'
import { apiFetch, apiUpload } from '../../lib/clientApi'
import { Alert } from '../auth/ui'
import { useConfirm } from '../providers/ConfirmProvider'

const MAX = 15 * 1024 * 1024

// Impor Word mode peninjau: pilih berkas, lihat pratinjau dan daftar hal yang tidak terbawa, lalu konfirmasi menjadi versi baru.
export default function ImportPanel({ projectId, dirty, archived, onImported, onClose }) {
  const confirm = useConfirm()
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const input = useRef(null)

  async function pick(e) {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    setError('')
    if (!/\.docx$/i.test(file.name)) return setError('Pilih berkas Word dengan akhiran .docx. Berkas .doc dan .docm tidak didukung.')
    if (file.size > MAX) return setError('Berkas maksimal 15 MB. Perkecil gambar di dokumen lalu coba lagi.')
    setBusy('upload')
    setPreview(null)
    try {
      const d = await apiUpload(`/api/projects/${projectId}/import`, file)
      setPreview(d.preview)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function apply() {
    const ask = dirty ? 'Perubahan di editor yang belum disimpan akan hilang. ' : ''
    if (!(await confirm({ title: 'Simpan hasil impor sebagai versi baru?', message: `${ask}Teks dari Word disimpan sebagai versi baru. Versi sebelumnya tetap tersimpan.`, confirmText: 'Ya, simpan versi' }))) return
    setBusy('confirm')
    setError('')
    try {
      await apiFetch(`/api/projects/${projectId}/import/${preview.sessionId}/confirm`, { method: 'POST', body: { baseRevision: preview.currentRevision } })
      setPreview(null)
      await onImported()
    } catch (err) {
      setError(err.code === 'VERSION_CONFLICT' ? 'Naskah berubah dari tempat lain. Unggah ulang berkas agar pratinjau memakai versi terbaru.' : err.message)
    } finally {
      setBusy('')
    }
  }

  async function cancel() {
    if (preview) await apiFetch(`/api/projects/${projectId}/import/${preview.sessionId}`, { method: 'DELETE' }).catch(() => {})
    setPreview(null)
    onClose()
  }

  const s = preview && preview.summary

  return (
    <section className="card mb-4 p-5" aria-labelledby="impor-judul" data-testid="import-panel">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="impor-judul" className="text-sm font-semibold text-ink">Impor dari Word</h2>
          <p className="mt-1 text-sm text-ink-faint">Pratinjau dulu, naskah baru berubah setelah Anda konfirmasi. Berkas asli tidak disimpan.</p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={cancel}>Tutup</button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={archived || busy !== ''} onClick={() => input.current?.click()}>{busy === 'upload' ? 'Membaca berkas...' : preview ? 'Pilih berkas lain' : 'Pilih berkas .docx'}</button>
        <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={pick} data-testid="import-file" />
        <span className="text-xs text-ink-faint">Maksimal 15 MB.</span>
      </div>
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}

      {s && (
        <div className="mt-5 space-y-4" data-testid="import-preview">
          <p className="text-sm text-ink">Pratinjau: <strong>{preview.fileName}</strong></p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Kata', s.words], ['Abstrak (kata)', s.abstractWords], ['Entri pustaka', s.bibliographyEntries], ['Tabel / gambar', `${s.tables} / ${s.images}`]].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-base-border bg-base p-3">
                <dt className="text-xs text-ink-faint">{k}</dt>
                <dd className="mt-1 text-lg font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {s.title && <p className="text-sm text-ink-soft">Judul: {s.title}</p>}
          {s.keywords.length > 0 && <p className="text-sm text-ink-soft">Kata kunci: {s.keywords.join(', ')}</p>}
          <div>
            <h3 className="text-sm font-semibold text-ink">Bagian terdeteksi</h3>
            {s.headingSource === 'heuristic' && <p className="mt-1 text-xs text-amber-800">Dokumen tidak memakai gaya judul Word, jadi judul bagian ditebak. Periksa hasilnya.</p>}
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-base-border p-3 text-sm">
              {s.sections.map((x, i) => <li key={i} className="flex justify-between gap-3" style={{ paddingLeft: Math.max(0, x.level - 2) * 12 }}><span className="min-w-0 truncate text-ink">{x.heading}</span><span className="flex-none text-xs text-ink-faint">{x.words} kata</span></li>)}
              {!s.sections.length && <li className="text-ink-faint">Tidak ada bagian yang dikenali.</li>}
            </ul>
          </div>
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
            <h3 className="text-sm font-semibold text-amber-900">Yang tidak terbawa</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">{s.notCarried.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
          <details>
            <summary className="cursor-pointer text-sm font-medium text-ink">Lihat teks hasil impor</summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-base-border bg-base p-3 text-xs text-ink">{preview.preview}{preview.previewTruncated ? '\n(dipotong untuk pratinjau)' : ''}</pre>
          </details>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={busy !== '' || archived} onClick={apply} data-testid="import-confirm">{busy === 'confirm' ? 'Menyimpan...' : 'Simpan sebagai versi baru'}</button>
            <button type="button" className="btn-secondary" disabled={busy !== ''} onClick={cancel}>Batalkan impor</button>
          </div>
        </div>
      )}
    </section>
  )
}
