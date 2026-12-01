'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import DiagramEditor from './DiagramEditor'
import ChartEditor from './ChartEditor'
import { apiFetch, apiUpload } from '../../lib/clientApi'
import { Alert, inputClass } from '../auth/ui'
import { useConfirm } from '../providers/ConfirmProvider'
import { EmptyState, ErrorState, ListSkeleton } from '../ui'

const TONE = { fail: ['badge-bad', 'Belum terpenuhi'], warn: ['badge-warn', 'Perlu diperiksa'] }

// Gambar paper: unggah PNG atau JPEG, lengkapi keterangan, teks alternatif, dan label, periksa terhadap naskah.
export default function FiguresTab({ projectId, revision, archived }) {
  const confirm = useConfirm()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [diagram, setDiagram] = useState('')
  const input = useRef(null)
  const base = `/api/projects/${projectId}/figures`

  const load = useCallback(async () => {
    try {
      setData(await apiFetch(`/api/projects/${projectId}/figures`))
    } catch (e) {
      setError(e.message)
    }
  }, [projectId])
  useEffect(() => { load() }, [load, revision])

  async function act(fn, done) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await fn()
      await load()
      setNotice(done)
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function upload(file) {
    if (!file) return
    await act(() => apiUpload(base, file), 'Gambar diunggah. Lengkapi teks alternatif dan keterangannya.')
    if (input.current) input.current.value = ''
  }

  async function remove(f) {
    if (!(await confirm({ title: `Hapus ${f.label}?`, message: 'Berkas gambar dihapus permanen. Rujukan di naskah tidak diubah.', confirmText: 'Ya, hapus', tone: 'danger' }))) return
    await act(() => apiFetch(`${base}/${f.id}`, { method: 'DELETE' }), 'Gambar dihapus.')
  }

  if (!data) return error ? <ErrorState message={error} onRetry={load} /> : <ListSkeleton rows={3} />
  return (
    <section className="max-w-3xl space-y-4">
      <p className="text-sm text-ink-soft">Simpan gambar paper di sini. Gambar ikut dalam paket ekspor beserta potongan kode untuk memasukkannya ke naskah.</p>
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}
      <div className="card space-y-2 p-4">
        <label htmlFor="figure-file" className="block text-sm font-semibold text-ink">Unggah gambar</label>
        <input id="figure-file" ref={input} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" className="block w-full text-sm" disabled={busy || archived} onChange={(e) => upload(e.target.files?.[0])} data-testid="figure-file" />
        <p className="text-xs text-ink-faint">PNG atau JPEG, maksimal 5 MB, paling banyak {data.limits.count} gambar per paper dan total {Math.round(data.limits.userBytes / 1048576)} MB per akun. Data kamera dan metadata lain dibuang saat diunggah. SVG tidak diterima.</p>
      </div>

      <ChartEditor disabled={busy || archived} onSave={(file, altText) => act(async () => {
        const d = await apiUpload(base, file)
        await apiFetch(`${base}/${d.figure.id}`, { method: 'PATCH', body: { altText } })
      }, 'Grafik disimpan sebagai gambar. Periksa teks alternatif dan lengkapi keterangannya.')} />

      <DiagramEditor projectId={projectId} source={diagram} onSource={setDiagram} disabled={busy || archived} onSave={(file, source) => act(async () => {
        const d = await apiUpload(base, file)
        await apiFetch(`${base}/${d.figure.id}`, { method: 'PATCH', body: { diagramSource: source } })
      }, 'Diagram disimpan sebagai gambar. Lengkapi teks alternatif dan keterangannya.')} />

      {data.checks.length > 0 && (
        <div className="card" data-testid="figure-checks">
          <p className="border-b border-base-border px-4 py-2.5 text-sm font-semibold text-ink">Pemeriksaan gambar</p>
          <ul className="divide-y divide-base-border">
            {data.checks.map((c, i) => (
              <li key={i} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <p className="min-w-0 break-words text-sm text-ink-soft"><span className="font-medium text-ink">{c.title}</span>: {c.detail}</p>
                <span className={`${TONE[c.status][0]} flex-none self-start`}>{TONE[c.status][1]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.figures.length === 0 ? <EmptyState title="Belum ada gambar">Unggah gambar pertama Anda.</EmptyState> : (
        <ul className="space-y-4">
          {data.figures.map((f) => <Figure key={`${f.id}-${f.label}-${f.caption}-${f.altText}`} projectId={projectId} figure={f} busy={busy} archived={archived} onSave={(patch) => act(() => apiFetch(`${base}/${f.id}`, { method: 'PATCH', body: patch }), 'Perubahan disimpan.')} onRemove={() => remove(f)} onDiagram={() => { setDiagram(f.diagramSource); document.getElementById('diagram-source')?.scrollIntoView({ block: 'center' }) }} />)}
        </ul>
      )}
    </section>
  )
}

function Figure({ projectId, figure: f, busy, archived, onSave, onRemove, onDiagram }) {
  const [v, setV] = useState({ label: f.label, caption: f.caption, altText: f.altText })
  const [copied, setCopied] = useState('')
  const changed = v.label !== f.label || v.caption !== f.caption || v.altText !== f.altText
  const src = `/api/projects/${projectId}/figures/${f.id}/file`
  async function downloadDrawio() {
    setCopied('')
    const res = await fetch(`/api/projects/${projectId}/figures/${f.id}/drawio`)
    if (!res.ok) return setCopied((await res.json().catch(() => null))?.error?.message || 'Ekspor draw.io gagal.')
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = f.fileName.replace(/\.(png|jpg)$/, '.drawio')
    a.click()
    URL.revokeObjectURL(url)
    const skipped = Number(res.headers.get('x-skipped-lines') || 0)
    setCopied(skipped ? `Diunduh. ${skipped} baris diagram tidak dapat diubah ke draw.io.` : 'Diunduh.')
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(f.snippet)
      setCopied('Disalin.')
    } catch {
      setCopied('Salin manual dari kotak di atas.')
    }
  }
  const field = (key, label, hint, max) => (
    <div>
      <label htmlFor={`fg-${f.id}-${key}`} className="block text-xs font-medium text-ink">{label}</label>
      <input id={`fg-${f.id}-${key}`} className={inputClass} value={v[key]} maxLength={max} placeholder={hint} disabled={busy || archived} onChange={(e) => setV({ ...v, [key]: e.target.value })} data-testid={`figure-${key}`} />
    </div>
  )
  return (
    <li className="card space-y-3 p-4" data-testid="figure-item">
      <div className="flex flex-col gap-3 sm:flex-row">
        {/* gambar milik pengguna dilayani rute privat, tidak memakai pengoptimal gambar Next */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={f.altText || `Pratinjau ${f.label}`} className="h-32 w-full flex-none rounded-lg border border-base-border bg-white object-contain sm:w-40" />
        <div className="min-w-0 flex-1 space-y-2">
          {field('altText', 'Teks alternatif', 'Jelaskan isi gambar untuk pembaca layar', 500)}
          {field('caption', 'Keterangan (caption)', 'Judul gambar di naskah', 500)}
          {field('label', 'Label', 'fig:nama', 60)}
        </div>
      </div>
      <p className="break-words text-xs text-ink-faint">{f.name}, {f.width} x {f.height} piksel, {Math.max(1, Math.round(f.bytes / 1024)).toLocaleString('id-ID')} KB. Nama berkas ekspor: figures/{f.fileName}</p>
      {f.warnings.map((w) => <p key={w} className="text-xs text-amber-800">{w}</p>)}
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-base-border bg-base p-2 text-xs" aria-label="Potongan kode untuk naskah">{f.snippet}</pre>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-primary btn-sm" disabled={busy || archived || !changed} onClick={() => onSave(v)} data-testid="figure-save">Simpan</button>
        <button type="button" className="btn-secondary btn-sm" onClick={copy} data-testid="figure-copy">Salin kode</button>
        <a className="btn-secondary btn-sm" href={src} download={f.fileName}>Unduh</a>
        <button type="button" className="btn-secondary btn-sm" disabled={busy || archived} onClick={onRemove} data-testid="figure-delete">Hapus</button>
        {f.diagramSource && <button type="button" className="btn-secondary btn-sm" onClick={onDiagram} data-testid="figure-diagram">Buka sumber diagram</button>}
        {/^[^\S\r\n\u2028\u2029]*(flowchart|graph)\b/m.test(f.diagramSource) && <button type="button" className="btn-secondary btn-sm" onClick={downloadDrawio} data-testid="figure-drawio">Unduh draw.io</button>}
        {copied && <span role="status" className="text-xs text-ink-faint">{copied}</span>}
      </div>
    </li>
  )
}
