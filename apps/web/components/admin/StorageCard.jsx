'use client'
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { Alert, Field, inputClass } from '../auth/ui'
import { Card } from '../ui'

// Batas total penyimpanan gambar seluruh akun (superadmin).
export default function StorageCard() {
  const [data, setData] = useState(null)
  const [value, setValue] = useState('')
  const [notice, setNotice] = useState({ kind: 'error', text: '' })
  const [busy, setBusy] = useState(false)

  const apply = (d) => { setData(d); setValue(String(d.figureTotalMb)) }
  const load = useCallback(async () => {
    try { apply(await apiFetch('/api/admin/storage')) } catch (e) { setNotice({ kind: 'error', text: e.message }) }
  }, [])
  useEffect(() => { load() }, [load])

  async function save(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setNotice({ kind: 'error', text: '' })
    try {
      apply(await apiFetch('/api/admin/storage', { method: 'PUT', body: { figureTotalMb: Number(value) } }))
      setNotice({ kind: 'success', text: 'Batas penyimpanan disimpan.' })
    } catch (err) {
      setNotice({ kind: 'error', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-8">
      <Card title="Penyimpanan gambar" description="Batas total seluruh akun. Tiap akun dibatasi 25 MB. Isi 0 untuk menghentikan unggahan baru.">
        <div className="mb-3"><Alert kind={notice.kind}>{notice.text}</Alert></div>
        {data && <p className="mb-3 text-sm text-ink-soft" data-testid="storage-used">Terpakai {(data.usedBytes / 1048576).toFixed(1)} MB dari {data.figureTotalMb} MB.</p>}
        <form onSubmit={save} className="flex flex-wrap items-end gap-3" aria-label="Batas penyimpanan gambar">
          <div className="max-w-xs"><Field label="Batas total (MB)" id="st-total"><input id="st-total" type="number" min={0} max={100000} required className={inputClass} value={value} onChange={(e) => setValue(e.target.value)} /></Field></div>
          <button type="submit" disabled={busy || !data} className="btn-primary">{busy ? 'Menyimpan...' : 'Simpan batas penyimpanan'}</button>
        </form>
      </Card>
    </div>
  )
}
