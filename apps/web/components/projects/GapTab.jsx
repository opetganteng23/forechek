'use client'
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { Alert, inputClass } from '../auth/ui'
import { useConfirm } from '../providers/ConfirmProvider'
import { EmptyState, ErrorState, ListSkeleton } from '../ui'

const TONE = { ok: ['badge-ok', 'Sesuai'], warn: ['badge-warn', 'Perlu diperiksa'], fail: ['badge-bad', 'Belum terpenuhi'], info: ['badge', 'Catatan'] }
const GROUPS = [['bagian', 'Bagian naskah'], ['abstrak', 'Abstrak dan kata kunci'], ['panjang', 'Panjang'], ['pustaka', 'Daftar pustaka'], ['sitasi', 'Sitasi']]
const STATUS_REF = { verified: ['badge-ok', 'Terverifikasi'], partial: ['badge-warn', 'Cocok sebagian'], unverified: ['badge-warn', 'Belum terverifikasi'], retracted: ['badge-bad', 'Ditarik'] }

// Analisis kesenjangan (tanpa AI) dan daftar pustaka hasil urai yang dapat dikoreksi lalu diverifikasi SATU PER SATU atas permintaan.
export default function GapTab({ projectId, revision, onGo }) {
  const [report, setReport] = useState(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const d = await apiFetch(`/api/projects/${projectId}/gap`)
      setReport(d.report)
    } catch (e) {
      setError(e.message)
      setReport(null)
    }
  }, [projectId])
  useEffect(() => { load() }, [load, revision])

  async function run() {
    setBusy(true)
    setError('')
    try {
      const d = await apiFetch(`/api/projects/${projectId}/gap`, { method: 'POST' })
      setReport(d.report)
    } catch (e) {
      setError(e.code === 'CONFLICT' ? 'Simpan naskah terlebih dahulu.' : e.message)
    } finally {
      setBusy(false)
    }
  }

  if (report === undefined) return <ListSkeleton rows={3} />
  const r = report && report.result

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-sm text-ink-soft">Bandingkan naskah tersimpan dengan aturan target: bagian, abstrak, kata kunci, urutan, dan sitasi. Tanpa AI.</p>
        <button type="button" className="btn-primary flex-none" disabled={busy} onClick={run} data-testid="gap-run">{busy ? 'Memeriksa...' : report ? 'Periksa ulang' : 'Periksa kesenjangan'}</button>
      </div>
      {error && <ErrorState message={error} onRetry={load} />}
      {!report && !error && <EmptyState title="Belum ada hasil">Tekan Periksa kesenjangan untuk melihat apa yang kurang.</EmptyState>}
      {r && (
        <>
          <Alert kind="info">{r.label} Aturan yang dipakai: {r.rulesLabel}. Versi naskah {report.versionNumber}.{report.stale ? ' Naskah sudah berubah, periksa ulang.' : ''}</Alert>
          {r.confirmedRules && (
            <div className="card p-4 text-sm" data-testid="gap-rules">
              <p className="font-semibold text-ink">Berdasarkan aturan yang Anda konfirmasi</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">{r.confirmedRules.map((x) => <li key={x.id} className="break-words">{x.text}</li>)}</ul>
              <p className="mt-2 text-xs text-ink-faint">Aturan di luar bagian, abstrak, kata kunci, dan jumlah kata diperiksa di tab Kesiapan atau perlu Anda periksa sendiri.</p>
            </div>
          )}
          {GROUPS.map(([g, title]) => {
            const items = r.items.filter((i) => i.group === g)
            if (!items.length) return null
            return (
              <div key={g} className="card">
                <h3 className="border-b border-base-border px-4 py-2.5 text-sm font-semibold text-ink">{title}</h3>
                <ul className="divide-y divide-base-border">
                  {items.map((i) => (
                    <li key={i.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4" data-testid={`gap-${i.id}`}>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{i.title}</p>
                        <p className="break-words text-sm text-ink-soft">{i.detail}</p>
                      </div>
                      <span className={`${TONE[i.status][0]} flex-none self-start`}>{TONE[i.status][1]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          {r.bibliography.length > 0 && <Bibliography key={report.id} projectId={projectId} entries={r.bibliography} onGo={onGo} />}
        </>
      )}
    </section>
  )
}

function Bibliography({ projectId, entries, onGo }) {
  const [show, setShow] = useState(10)
  return (
    <div className="card">
      <div className="border-b border-base-border px-4 py-3">
        <h3 className="text-sm font-semibold text-ink">Entri daftar pustaka ({entries.length})</h3>
        <p className="mt-1 text-xs text-ink-faint">Hasil urai bersifat tebakan. Koreksi bila perlu, lalu verifikasi satu per satu. Tidak ada verifikasi massal otomatis.</p>
      </div>
      <ul className="divide-y divide-base-border">
        {entries.slice(0, show).map((e, i) => <Entry key={i} index={i} projectId={projectId} entry={e} onGo={onGo} />)}
      </ul>
      {entries.length > show && <div className="p-3"><button type="button" className="btn-secondary btn-sm" onClick={() => setShow((n) => n + 20)}>Tampilkan lebih banyak</button></div>}
    </div>
  )
}

function Entry({ index, projectId, entry, onGo }) {
  const confirm = useConfirm()
  const [f, setF] = useState({ title: entry.title || '', doi: entry.doi || '', authors: entry.authors || '', year: entry.year ? String(entry.year) : '' })
  const [state, setState] = useState({ busy: '', status: '', error: '', added: false })
  const input = () => ({ title: f.title.trim() || undefined, doi: f.doi.trim() || undefined, year: f.year ? Number(f.year) : undefined, authors: f.authors.trim() ? f.authors.split(/;|\band\b|\bdan\b|&/i).map((x) => x.trim()).filter(Boolean).slice(0, 20) : undefined })
  const call = async (add) => {
    if (add && !(await confirm({ title: 'Simpan ke daftar referensi?', message: 'Referensi disimpan dengan status hasil verifikasi apa adanya.', confirmText: 'Ya, simpan' }))) return
    setState((s) => ({ ...s, busy: add ? 'add' : 'check', error: '' }))
    try {
      const d = await apiFetch(`/api/projects/${projectId}/references/verify`, { method: 'POST', body: { ...input(), add } })
      setState({ busy: '', status: d.verification.status, error: '', added: add })
    } catch (e) {
      setState((s) => ({ ...s, busy: '', error: e.message }))
    }
  }
  const id = (n) => `bib-${index}-${n}`
  return (
    <li className="space-y-2 px-4 py-3" data-testid={`bib-entry-${index}`}>
      <p className="break-words text-xs text-ink-faint">{entry.raw}</p>
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr_5rem]">
        <div><label htmlFor={id('t')} className="sr-only">Judul</label><input id={id('t')} className={inputClass} placeholder="Judul" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
        <div><label htmlFor={id('d')} className="sr-only">DOI</label><input id={id('d')} className={inputClass} placeholder="DOI" value={f.doi} onChange={(e) => setF({ ...f, doi: e.target.value })} /></div>
        <div><label htmlFor={id('y')} className="sr-only">Tahun</label><input id={id('y')} className={inputClass} placeholder="Tahun" inputMode="numeric" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></div>
      </div>
      <div><label htmlFor={id('a')} className="sr-only">Penulis</label><input id={id('a')} className={inputClass} placeholder="Penulis, pisahkan dengan titik koma" value={f.authors} onChange={(e) => setF({ ...f, authors: e.target.value })} /></div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary btn-sm" disabled={Boolean(state.busy) || (!f.doi.trim() && !f.title.trim())} onClick={() => call(false)}>{state.busy === 'check' ? 'Memeriksa...' : 'Verifikasi'}</button>
        {state.status && !state.added && <button type="button" className="btn-secondary btn-sm" disabled={Boolean(state.busy)} onClick={() => call(true)}>Simpan ke referensi</button>}
        {state.status && <span className={STATUS_REF[state.status]?.[0] || 'badge'}>{STATUS_REF[state.status]?.[1] || state.status}</span>}
        {state.added && <button type="button" className="text-xs underline" onClick={() => onGo('referensi')}>Tersimpan, buka tab Referensi</button>}
        {state.error && <span role="alert" className="text-xs text-red-700">{state.error}</span>}
      </div>
    </li>
  )
}
