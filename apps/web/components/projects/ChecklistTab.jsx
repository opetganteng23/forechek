'use client'
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { ErrorState, ListSkeleton } from '../ui'

// Daftar periksa submit: butir dicentang sendiri oleh pengguna dan tersimpan per paper. Bukan pernyataan kepatuhan.
export default function ChecklistTab({ projectId, archived, onChange }) {
  const [items, setItems] = useState(null)
  const [rules, setRules] = useState([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const d = await apiFetch(`/api/projects/${projectId}/progress`)
      setItems(d.checklist)
      setRules(d.targetRules || [])
    } catch (e) {
      setError(e.message)
    }
  }, [projectId])
  useEffect(() => { load() }, [load])

  async function toggle(id, done) {
    setItems((l) => l.map((x) => (x.id === id ? { ...x, done } : x)))
    try {
      await apiFetch(`/api/projects/${projectId}/progress`, { method: 'PATCH', body: { checklist: { [id]: done } } })
      onChange()
    } catch (e) {
      setError(e.message)
      load()
    }
  }

  if (!items) return error ? <ErrorState message={error} onRetry={load} /> : <ListSkeleton rows={3} />
  const count = items.filter((i) => i.done).length
  return (
    <section className="max-w-2xl space-y-4">
      <p className="text-sm text-ink-soft">Centang sendiri setiap butir yang sudah Anda kerjakan. Daftar ini bantuan, bukan pernyataan bahwa naskah memenuhi aturan venue.</p>
      {error && <ErrorState message={error} onRetry={load} />}
      <p className="text-sm font-medium text-ink" data-testid="checklist-count">{count} dari {items.length} butir dicentang</p>
      <ul className="card divide-y divide-base-border">
        {items.map((i) => (
          <li key={i.id} className="px-4 py-3">
            <label className="flex cursor-pointer items-start gap-3 text-sm text-ink">
              <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none" checked={i.done} disabled={archived} onChange={(e) => toggle(i.id, e.target.checked)} data-testid={`check-${i.id}`} />
              <span>{i.label}</span>
            </label>
          </li>
        ))}
      </ul>
      {rules.length > 0 && (
        <div className="card p-4" data-testid="checklist-rules">
          <p className="text-sm font-semibold text-ink">Periksa juga: aturan yang Anda konfirmasi</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-soft">{rules.map((x) => <li key={x.id} className="break-words">{x.text}</li>)}</ul>
        </div>
      )}
    </section>
  )
}
