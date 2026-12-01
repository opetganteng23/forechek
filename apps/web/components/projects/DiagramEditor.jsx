'use client'
import { useState } from 'react'
import { diagramProblem, MAX_DIAGRAM_CHARS } from '@publication-prepare/figures/src/diagram'
import { inputClass } from '../auth/ui'
import { apiUpload } from '../../lib/clientApi'

// contoh memakai garis tanpa mata panah: teks yang tampil tidak boleh memuat tanda panah
const SAMPLE = 'flowchart TD\n  A[Kumpulkan data] --- B[Bersihkan data]\n  B --- C[Latih model]\n  C --- D[Evaluasi]'
const MAX_SIDE = 4000

// Diagram Mermaid dirender DI PERAMBAN dengan mode ketat, lalu diubah menjadi PNG. SVG hasil tidak kami sisipkan ke halaman dan
// tidak dikirim ke server; Mermaid sendiri memakai elemen sementara di halaman saat mengukur dan merender.
async function renderPng(source) {
  const mermaid = (await import('mermaid')).default
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', htmlLabels: false, flowchart: { htmlLabels: false }, class: { htmlLabels: false }, fontFamily: 'Arial, sans-serif', maxTextSize: MAX_DIAGRAM_CHARS, secure: ['securityLevel', 'startOnLoad', 'maxTextSize', 'htmlLabels', 'themeCSS', 'fontFamily'] })
  const { svg } = await mermaid.render(`fc-diagram-${Date.now()}`, source)
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  const box = (root.getAttribute('viewBox') || '').split(/\s+/).map(Number)
  const width = box[2] || 800
  const height = box[3] || 600
  const scale = Math.min(3, Math.max(1, 1600 / width), MAX_SIDE / width, MAX_SIDE / height)
  root.setAttribute('width', String(Math.ceil(width * scale)))
  root.setAttribute('height', String(Math.ceil(height * scale)))
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(root))}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('kanvas'))), 'image/png'))
  return { url: canvas.toDataURL('image/png'), blob }
}

export default function DiagramEditor({ projectId, source, onSource, disabled, onSave }) {
  const [preview, setPreview] = useState(null)
  const [notes, setNotes] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const change = (v) => { onSource(v); setPreview(null); setError('') }

  async function render() {
    setError('')
    setPreview(null)
    const problem = diagramProblem(source)
    if (problem) return setError(problem)
    setBusy(true)
    try {
      setPreview({ ...(await renderPng(source)), source })
    } catch {
      setError('Diagram tidak dapat dirender. Periksa penulisan sintaksnya.')
      document.querySelectorAll('[id^="dfc-diagram-"], [id^="fc-diagram-"]').forEach((n) => n.remove())
    } finally {
      setBusy(false)
    }
  }

  async function importFile(input) {
    const file = input.files?.[0]
    if (!file) return
    setBusy(true)
    setNotes([])
    try {
      const d = await apiUpload(`/api/projects/${projectId}/figures/drawio`, file)
      change(d.source)
      setNotes(d.warnings)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
      input.value = ''
    }
  }

  async function save() {
    const file = new File([preview.blob], 'diagram.png', { type: 'image/png' })
    if (file.size > 5 * 1024 * 1024) return setError('Gambar hasil diagram di atas 5 MB. Sederhanakan diagramnya.')
    if (await onSave(file, preview.source)) setPreview(null)
  }

  const current = preview && preview.source === source
  return (
    <details className="card p-4" open={Boolean(source)}>
      <summary className="cursor-pointer text-sm font-semibold text-ink" data-testid="diagram-toggle">Buat diagram (Mermaid)</summary>
      <div className="mt-3 space-y-2">
        <label htmlFor="diagram-source" className="sr-only">Sumber diagram Mermaid</label>
        <textarea id="diagram-source" className={`${inputClass} min-h-32 font-mono text-xs`} maxLength={MAX_DIAGRAM_CHARS} placeholder={SAMPLE} value={source} disabled={disabled} onChange={(e) => change(e.target.value)} data-testid="diagram-source" />
        <p className="text-xs text-ink-faint">Dirender di peramban Anda. Tautan, perintah click, HTML, gambar tersemat, dan pengaturan tersemat tidak diizinkan.</p>
        <div className="flex flex-wrap gap-2">
          {!source && <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={() => change(SAMPLE)} data-testid="diagram-sample">Isi contoh</button>}
          <button type="button" className="btn-secondary btn-sm" disabled={disabled || busy || !source.trim()} onClick={render} data-testid="diagram-render">{busy ? 'Merender...' : 'Pratinjau'}</button>
          <button type="button" className="btn-primary btn-sm" disabled={disabled || busy || !current} onClick={save} data-testid="diagram-save">Simpan sebagai gambar</button>
        </div>
        <div>
          <label htmlFor="drawio-file" className="block text-xs font-medium text-ink">Impor dari draw.io (.drawio, tanpa kompresi, maksimal 1 MB)</label>
          <input id="drawio-file" type="file" accept=".drawio,.xml" className="block w-full text-sm" disabled={disabled || busy} onChange={(e) => importFile(e.target)} data-testid="drawio-file" />
        </div>
        {notes.map((n) => <p key={n} role="status" className="text-xs text-amber-800">{n}</p>)}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {current && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview.url} alt="Pratinjau diagram" className="max-h-96 w-full rounded-lg border border-base-border bg-white object-contain" data-testid="diagram-preview" />
        )}
      </div>
    </details>
  )
}
