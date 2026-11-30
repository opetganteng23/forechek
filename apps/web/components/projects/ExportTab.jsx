'use client'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { useConfirm } from '../providers/ConfirmProvider'
import { Alert } from '../auth/ui'

const ERR = {
  NO_MANUSCRIPT: 'Proyek belum memiliki naskah tersimpan. Simpan naskah di tab Naskah dulu.',
  RATE_LIMITED: 'Terlalu banyak permintaan. Tunggu sebentar.'
}
const errText = (e) => ERR[e.details?.code] || ERR[e.code] || e.message

// Ekspor Word: catatan konversi ditampilkan sebelum unduh.
function WordExport({ projectId, revision }) {
  const confirm = useConfirm()
  const [info, setInfo] = useState(null)
  useEffect(() => {
    let alive = true
    setInfo(null)
    apiFetch(`/api/projects/${projectId}/export?format=json&type=docx`).then((d) => alive && setInfo(d)).catch(() => {})
    return () => { alive = false }
  }, [projectId, revision])
  if (!info) return null
  return (
    <div className="card space-y-2 p-4" data-testid="word-export">
      <h3 className="text-sm font-semibold text-ink">Dokumen Word (.docx)</h3>
      <p className="text-xs text-ink-soft">Berisi naskah versi {info.versionNumber}, gambar proyek, dan daftar pustaka dari {info.references} referensi terverifikasi yang disitasi.</p>
      <details className="text-xs text-ink-soft">
        <summary className="cursor-pointer font-medium text-ink">Catatan konversi ({info.warnings.length})</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">{info.warnings.map((w, i) => <li key={i} className="break-words">{w}</li>)}</ul>
      </details>
      <button type="button" className="btn-secondary btn-sm" data-testid="word-download" onClick={async () => { if (await confirm({ title: 'Unduh dokumen Word?', message: 'Dokumen dibuat dari naskah tersimpan. Periksa tata letak dan catatan konversi.', confirmText: 'Ya, unduh' })) window.location.assign(`/api/projects/${projectId}/export?type=docx`) }}>Unduh Word</button>
    </div>
  )
}

export default function ExportTab({ projectId, revision }) {
  const confirm = useConfirm()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [templates, setTemplates] = useState([])
  const [template, setTemplate] = useState('')
  const query = template ? `template=${template}` : ''

  useEffect(() => {
    let alive = true
    apiFetch(`/api/projects/${projectId}/target`)
      .then((d) => alive && setTemplates(d.sources.filter((s) => s.kind === 'latex')))
      .catch(() => {})
    return () => { alive = false }
  }, [projectId])

  useEffect(() => {
    let alive = true
    setInfo(null)
    setError('')
    apiFetch(`/api/projects/${projectId}/export?format=json&${query}`)
      .then((d) => alive && setInfo(d))
      .catch((e) => alive && setError(errText(e)))
    return () => { alive = false }
  }, [projectId, revision, query])

  return (
    <section className="mt-5 max-w-3xl space-y-5">
      <p className="text-sm text-ink-soft">
        Paket ZIP berisi <code>main.tex</code>, <code>references.bib</code> (hanya referensi <strong>terverifikasi</strong>), README, dan manifest versi/venue. Paket dibuat saat Anda mengunduh dan tidak disimpan di server. Hanya naskah yang sudah DISIMPAN (versi tersimpan) yang diekspor; teks editor yang belum disimpan tidak ikut.
      </p>
      {templates.length > 0 && (
        <div>
          <label htmlFor="export-template" className="block text-sm font-semibold text-ink">Template LaTeX</label>
          <select id="export-template" className="field mt-1" value={template} onChange={(e) => setTemplate(e.target.value)} data-testid="export-template">
            <option value="">Template generik</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} (template Anda)</option>)}
          </select>
          <p className="mt-1 text-xs text-ink-faint">Naskah diisikan ke template yang Anda unggah di tab Target. Contoh isi dan daftar pustaka contoh pada template diganti. Periksa hasilnya sebelum mengompilasi.</p>
        </div>
      )}
      <Alert kind="error">{error}</Alert>
      <WordExport projectId={projectId} revision={revision} />
      {!info && !error && <p className="text-sm text-ink-faint">Memeriksa paket...</p>}
      {info && (
        <>
          <div className="rounded-xl border border-base-border p-4">
            <h3 className="text-sm font-semibold text-ink">Peringatan sebelum submit ({info.warnings.length})</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink-soft">
              {info.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
            <p className="mt-3 text-xs text-ink-faint">
              Versi naskah {info.manifest.manuscriptVersion.number}, {info.manifest.references.exported} referensi terverifikasi diekspor
              {info.manifest.references.excluded ? `, ${info.manifest.references.excluded} dikecualikan` : ''}.
            </p>
          </div>
          <button
            type="button"
            data-testid="export-download"
            onClick={async () => {
              if (await confirm({ title: 'Unduh paket ZIP?', message: 'Paket dibuat dari naskah tersimpan (versi aktif) dan referensi terverifikasi. Teks editor yang belum disimpan tidak ikut.', confirmText: 'Ya, unduh' })) window.location.assign(`/api/projects/${projectId}/export${query ? `?${query}` : ''}`)
            }}
            className="inline-block rounded-xl bg-sky-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-sky-700"
          >
            Unduh paket ZIP
          </button>
          <div className="rounded-xl border border-base-border p-4">
            <h3 className="text-sm font-semibold text-ink">Overleaf</h3>
            <p className="mt-1 text-xs text-ink-soft">Impor satu klik belum tersedia. Gunakan unggah manual:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-ink-soft">
              {info.overleaf.steps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
            <p className="mt-2 text-xs text-ink-faint">{info.overleaf.note}</p>
          </div>
        </>
      )}
    </section>
  )
}
