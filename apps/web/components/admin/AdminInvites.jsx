'use client'
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { useConfirm } from '../providers/ConfirmProvider'
import { Alert, Field, inputClass } from '../auth/ui'
import { Card, ErrorState, PageHeader, Skeleton } from '../ui'

const STATUS = { active: 'Belum dipakai', used: 'Sudah dipakai', expired: 'Kedaluwarsa' }
const date = (d) => new Date(d).toLocaleDateString('id-ID')

// Kode undangan sekali pakai (admin dan superadmin). Kode asli hanya ditampilkan satu kali sesudah dibuat.
export default function AdminInvites() {
  const confirm = useConfirm()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [denied, setDenied] = useState(false)
  const [notice, setNotice] = useState({ kind: 'error', text: '' })
  const [form, setForm] = useState({ count: '1', days: '14', note: '' })
  const [codes, setCodes] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      setData(await apiFetch('/api/admin/invites'))
    } catch (e) {
      if (e.code === 'FORBIDDEN') setDenied(true)
      else setError(e.message)
    }
  }, [])
  useEffect(() => { load() }, [load])

  async function create(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setNotice({ kind: 'error', text: '' })
    try {
      const d = await apiFetch('/api/admin/invites', { method: 'POST', body: { count: Number(form.count), days: Number(form.days), note: form.note } })
      setCodes(d)
      await load()
    } catch (err) {
      setNotice({ kind: 'error', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  async function revoke(id) {
    if (!(await confirm({ title: 'Cabut kode undangan?', message: 'Kode ini tidak dapat dipakai lagi.', confirmText: 'Ya, cabut', tone: 'danger' }))) return
    try {
      await apiFetch(`/api/admin/invites/${id}`, { method: 'DELETE' })
      setNotice({ kind: 'success', text: 'Kode dicabut.' })
    } catch (err) {
      setNotice({ kind: 'error', text: err.message })
    }
    await load()
  }

  if (denied) return <div className="mx-auto max-w-xl py-10"><Alert>Halaman ini khusus admin.</Alert></div>
  if (error) return <div><PageHeader title="Undangan" /><ErrorState message={error} onRetry={load} /></div>
  if (!data) return <div><PageHeader title="Undangan" /><Skeleton className="h-40 w-full" /></div>

  return (
    <div>
      <PageHeader title="Undangan" description="Kode undangan sekali pakai untuk pendaftaran akun baru." />
      <p className="mb-4 text-sm text-ink-soft" data-testid="mode-daftar">{data.mode === 'invite' ? 'Pendaftaran saat ini: hanya dengan undangan.' : 'Pendaftaran saat ini terbuka: kode undangan tidak diminta.'}</p>
      <div className="mb-4"><Alert kind={notice.kind}>{notice.text}</Alert></div>
      <div className="space-y-6">
        <Card title="Buat kode">
          <form onSubmit={create} className="grid gap-4 sm:grid-cols-3" aria-label="Buat kode undangan">
            <Field label="Jumlah kode (1 sampai 20)" id="iv-count"><input id="iv-count" type="number" min={1} max={20} required className={inputClass} value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} /></Field>
            <Field label="Berlaku (hari, 1 sampai 90)" id="iv-days"><input id="iv-days" type="number" min={1} max={90} required className={inputClass} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></Field>
            <Field label="Catatan (opsional)" id="iv-note"><input id="iv-note" maxLength={120} className={inputClass} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
            <div className="sm:col-span-3"><button type="submit" disabled={busy} className="btn-primary">{busy ? 'Membuat...' : 'Buat kode undangan'}</button></div>
          </form>
          {codes && (
            <div className="mt-4 rounded-lg border border-base-border bg-base-muted p-4" data-testid="kode-baru">
              <p className="text-sm font-medium">Salin sekarang. Kode tidak dapat ditampilkan lagi. Berlaku sampai {date(codes.expiresAt)}.</p>
              <ul className="mt-2 space-y-1 font-mono text-sm">{codes.codes.map((c) => <li key={c} className="break-all">{c}</li>)}</ul>
              <button type="button" className="btn-secondary mt-3" onClick={() => setCodes(null)}>Sudah disalin</button>
            </div>
          )}
        </Card>
        <Card title="Daftar kode">
          {data.invites.length === 0 ? <p className="text-sm text-ink-faint">Belum ada kode.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-xs text-ink-faint"><th className="py-2 pr-4">Dibuat</th><th className="py-2 pr-4">Catatan</th><th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Dipakai oleh</th><th className="py-2 pr-4">Berlaku sampai</th><th className="py-2">Aksi</th></tr></thead>
                <tbody>
                  {data.invites.map((i) => (
                    <tr key={i.id} className="border-t border-base-border">
                      <td className="py-2 pr-4">{date(i.createdAt)}</td>
                      <td className="py-2 pr-4">{i.note || '-'}</td>
                      <td className="py-2 pr-4">{STATUS[i.status]}</td>
                      <td className="py-2 pr-4 break-all">{i.usedBy || '-'}</td>
                      <td className="py-2 pr-4">{date(i.expiresAt)}</td>
                      <td className="py-2">{i.status !== 'used' && <button type="button" className="btn-secondary" onClick={() => revoke(i.id)}>Cabut</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
