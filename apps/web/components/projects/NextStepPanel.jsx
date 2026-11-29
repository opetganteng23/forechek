'use client'
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { Skeleton } from '../ui'

const STATUS = [['todo', 'Belum'], ['fix', 'Perlu diperbaiki'], ['done', 'Selesai']]
const CLS = { todo: 'badge-bad', fix: 'badge-warn', done: 'badge-ok' }

// Langkah berikutnya (dihitung dari keadaan paper, tanpa AI) dan papan bagian yang dapat diubah pengguna.
export default function NextStepPanel({ projectId, refreshKey, onGo, archived }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      setData(await apiFetch(`/api/projects/${projectId}/progress`))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [projectId])
  useEffect(() => { load() }, [load, refreshKey])

  async function setStatus(id, value) {
    try {
      setData(await apiFetch(`/api/projects/${projectId}/progress`, { method: 'PATCH', body: { board: { [id]: value || null } } }))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }

  if (error && !data) return <div className="mb-5 rounded-xl border border-base-border bg-white p-4 text-sm text-ink-faint">Langkah berikutnya belum dapat dimuat. <button type="button" className="underline" onClick={load}>Coba lagi</button></div>
  if (!data) return <div className="card mb-5 p-4"><Skeleton className="h-10 w-full" /></div>

  const { nextStep, board } = data
  const done = board.filter((b) => b.status === 'done').length
  return (
    <section className="card mb-5 p-4" aria-label="Langkah berikutnya" data-testid="next-step">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">Langkah berikutnya</p>
          <p className="mt-1 text-sm font-semibold text-ink" data-testid="next-step-title">{nextStep.title}</p>
          <p className="mt-0.5 text-sm text-ink-soft">{nextStep.reason}</p>
        </div>
        <button type="button" className="btn-primary flex-none" onClick={() => onGo(nextStep.tab)} data-testid="next-step-button">{nextStep.button}</button>
      </div>
      {board.length > 0 && (
        <div className="mt-3 border-t border-base-border pt-3">
          <button type="button" className="text-sm font-medium text-ink-soft underline" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="board-toggle">
            {open ? 'Sembunyikan papan bagian' : `Papan bagian: ${done} dari ${board.length} selesai`}
          </button>
          {open && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="section-board">
              {board.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 rounded-lg border border-base-border bg-base px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">{b.title}</p>
                    <span className={CLS[b.status]}>{STATUS.find((s) => s[0] === b.status)[1]}</span>
                    {b.manual && <span className="ml-1 text-xs text-ink-faint">pilihan Anda</span>}
                  </div>
                  <label className="sr-only" htmlFor={`bd-${b.id}`}>Status {b.title}</label>
                  <select id={`bd-${b.id}`} className="field w-auto flex-none py-1 text-xs" disabled={archived} value={b.manual ? b.status : ''} onChange={(e) => setStatus(b.id, e.target.value)}>
                    <option value="">Otomatis</option>
                    {STATUS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {error && data && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  )
}
