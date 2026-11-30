'use client'
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { Alert, inputClass } from '../auth/ui'
import { useConfirm } from '../providers/ConfirmProvider'
import { ErrorState, ListSkeleton } from '../ui'

const REASON = { NUMBER: 'angka yang tidak ada pada jawaban Anda', TERM: 'nama atau istilah yang tidak ada pada jawaban Anda', CITATION: 'sitasi yang tidak ada pada jawaban Anda', CLAIM: 'klaim hasil yang tidak ada pada jawaban Anda' }

// Pemandu penulisan: pertanyaan tetap per bagian, draf hanya dari jawaban penulis, dan persetujuan sebelum masuk naskah.
export default function CoachTab({ projectId, revision, dirty, archived, onApplied, onGo }) {
  const [data, setData] = useState(null)
  const [key, setKey] = useState('introduction')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setData(await apiFetch(`/api/projects/${projectId}/coach`))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [projectId])
  useEffect(() => { load() }, [load, revision])

  if (!data) return error ? <ErrorState message={error} onRetry={load} /> : <ListSkeleton rows={3} />
  const section = data.sections.find((s) => s.key === key)
  return (
    <section className="max-w-3xl space-y-4">
      <p className="text-sm text-ink-soft">Jawab pertanyaannya dengan pengetahuan dan data Anda sendiri. Draf disusun hanya dari jawaban itu, dan baru masuk naskah bila Anda setujui.</p>
      {error && <ErrorState message={error} onRetry={load} />}
      <div>
        <label htmlFor="coach-section" className="block text-sm font-semibold text-ink">Bagian yang dikerjakan</label>
        <select id="coach-section" className={`${inputClass} mt-1`} value={key} onChange={(e) => setKey(e.target.value)} data-testid="coach-section">
          {data.sections.map((s) => <option key={s.key} value={s.key}>{s.label}{s.existing ? ` (sudah ada, ${s.existing.words} kata)` : ''}{s.draft ? ', ada draf' : ''}</option>)}
        </select>
      </div>
      <Section key={section.key} projectId={projectId} section={section} aiAvailable={data.aiAvailable} hasManuscript={data.hasManuscript} revision={revision} dirty={dirty} archived={archived} reload={load} onApplied={onApplied} onGo={onGo} />
    </section>
  )
}

function Section({ projectId, section: s, aiAvailable, hasManuscript, revision, dirty, archived, reload, onApplied, onGo }) {
  const confirm = useConfirm()
  const [answers, setAnswers] = useState(s.answers)
  const [text, setText] = useState(s.draft?.text || '')
  const [mode, setMode] = useState('append')
  const [reviewed, setReviewed] = useState(false)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState({ kind: 'error', text: '' })
  const base = `/api/projects/${projectId}/coach/${s.key}`
  const changed = s.questions.some((q) => (answers[q.id] || '').trim() !== (s.answers[q.id] || ''))
  const ready = s.questions.filter((q) => q.required).every((q) => (answers[q.id] || '').trim().length >= 10)
  useEffect(() => { setText(s.draft?.text || ''); setReviewed(false) }, [s.draft?.createdAt, s.draft?.text])

  async function act(name, fn) {
    setBusy(name)
    setNotice({ kind: 'error', text: '' })
    try {
      const msg = await fn()
      await reload()
      if (msg) setNotice({ kind: 'success', text: msg })
    } catch (e) {
      setNotice({ kind: 'error', text: e.code === 'VERSION_CONFLICT' ? 'Naskah diubah dari tempat lain. Muat ulang halaman lalu coba lagi.' : e.message })
      await reload()
    } finally {
      setBusy('')
    }
  }
  const save = () => apiFetch(base, { method: 'PUT', body: { answers } })

  async function draft() {
    if (!(await confirm({ title: 'Susun draf dengan AI?', message: 'Jawaban Anda dikirim ke layanan AI dan memakai kuota AI Anda. Hasilnya draf yang wajib Anda periksa.', confirmText: 'Ya, susun' }))) return
    await act('draft', async () => {
      await save()
      await apiFetch(`${base}/draft`, { method: 'POST' })
      return 'Draf dibuat. Periksa sebelum memasukkannya ke naskah.'
    })
  }

  async function apply() {
    const message = s.existing ? 'Draf menjadi usulan edit. Naskah baru berubah setelah Anda menerimanya di tab Edit.' : 'Draf disisipkan sebagai bagian baru dan disimpan sebagai versi baru naskah.'
    if (!(await confirm({ title: 'Masukkan draf ke naskah?', message, confirmText: 'Ya, masukkan' }))) return
    await act('apply', async () => {
      const r = await apiFetch(`${base}/apply`, { method: 'POST', body: { text, mode, baseRevision: revision, reviewed } })
      setReviewed(false)
      if (r.applied === 'version') {
        await onApplied()
        return `Bagian disimpan sebagai versi ${r.versionNumber}.`
      }
      return 'Usulan dibuat. Buka tab Edit untuk membandingkan lalu menerimanya.'
    })
  }

  async function remove() {
    if (!(await confirm({ title: 'Hapus jawaban dan draf bagian ini?', message: 'Jawaban dan draf dihapus permanen. Naskah tidak berubah.', confirmText: 'Ya, hapus', tone: 'danger' }))) return
    await act('delete', async () => {
      await apiFetch(base, { method: 'DELETE' })
      setAnswers({})
      return 'Jawaban dan draf dihapus.'
    })
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-4">
        {s.questions.map((q) => (
          <div key={q.id}>
            <label htmlFor={`cq-${q.id}`} className="block text-sm font-medium text-ink">{q.text}{!q.required && <span className="font-normal text-ink-faint"> (opsional)</span>}</label>
            {q.hint && <p className="text-xs text-ink-faint">{q.hint}</p>}
            <textarea id={`cq-${q.id}`} className={`${inputClass} mt-1 min-h-20`} maxLength={2000} disabled={archived || Boolean(busy)} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} data-testid={`answer-${q.id}`} />
          </div>
        ))}
        {changed && s.draft && <p className="text-xs text-amber-800">Menyimpan jawaban baru akan menghapus draf lama.</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" disabled={archived || Boolean(busy) || !changed} onClick={() => act('save', async () => { await save(); return 'Jawaban disimpan.' })} data-testid="coach-save">{busy === 'save' ? 'Menyimpan...' : 'Simpan jawaban'}</button>
          <button type="button" className="btn-primary btn-sm" disabled={archived || Boolean(busy) || !ready || !aiAvailable} onClick={draft} data-testid="coach-draft">{busy === 'draft' ? 'Menyusun...' : 'Susun draf'}</button>
          {(Object.keys(s.answers).length > 0) && <button type="button" className="btn-secondary btn-sm" disabled={Boolean(busy)} onClick={remove} data-testid="coach-delete">Hapus jawaban</button>}
        </div>
        {!ready && <p className="text-xs text-ink-faint">Jawab semua pertanyaan wajib (minimal 10 karakter) untuk menyusun draf.</p>}
        {!aiAvailable && <p className="text-xs text-ink-faint">Penyusunan draf belum tersedia di server ini. Jawaban tetap dapat disimpan.</p>}
      </div>

      <Alert kind={notice.kind}>{notice.text}</Alert>

      {s.draft && (
        <div className="card space-y-3 p-4" data-testid="coach-result">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-ink">Draf</p>
            <span className="badge-warn">Draf AI dari jawaban Anda, belum disetujui</span>
            {s.draft.provider === 'fake' && <span className="badge">Penyedia uji (palsu), bukan Claude</span>}
            {s.draft.appliedAt && <span className="badge-ok">Sudah dimasukkan</span>}
          </div>
          <label htmlFor="coach-text" className="sr-only">Teks draf</label>
          <textarea id="coach-text" className={`${inputClass} min-h-40`} value={text} disabled={archived || Boolean(busy)} onChange={(e) => { setText(e.target.value); setReviewed(false) }} data-testid="coach-text" />
          {s.draft.removed.length > 0 && (
            <details className="rounded-lg border border-base-border p-3 text-xs text-ink-soft" data-testid="coach-removed">
              <summary className="cursor-pointer font-medium text-ink">{s.draft.removed.length} kalimat dibuang karena tidak berasal dari jawaban Anda</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{s.draft.removed.map((r, i) => <li key={i} className="break-words">"{r.sentence}" ({REASON[r.code]}: {r.detail})</li>)}</ul>
            </details>
          )}
          <p className="text-xs text-ink-faint">Pemeriksaan otomatis terbatas: kalimat yang mengubah makna tanpa angka, nama, atau klaim yang dikenali tidak terdeteksi. Baca seluruh draf.</p>
          {s.existing && (
            <fieldset className="text-sm text-ink">
              <legend className="text-xs font-semibold text-ink-faint">Bagian "{s.existing.heading}" sudah ada</legend>
              {[['append', 'Tambahkan di akhir bagian'], ['replace', 'Ganti isi bagian']].map(([k, label]) => (
                <label key={k} className="mr-4 inline-flex items-center gap-2"><input type="radio" name="coach-mode" checked={mode === k} onChange={() => setMode(k)} />{label}</label>
              ))}
            </fieldset>
          )}
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-0.5 h-4 w-4 flex-none" checked={reviewed} disabled={archived} onChange={(e) => setReviewed(e.target.checked)} data-testid="coach-reviewed" />
            <span>Saya sudah membaca draf ini dan isinya sesuai dengan penelitian saya.</span>
          </label>
          {dirty && <p className="text-xs text-amber-800">Ada perubahan di tab Naskah yang belum disimpan. Simpan dulu.</p>}
          {!hasManuscript && <p className="text-xs text-amber-800">Simpan naskah (minimal judul) di tab Naskah sebelum memasukkan draf.</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary btn-sm" disabled={archived || Boolean(busy) || !reviewed || !text.trim() || dirty || !hasManuscript} onClick={apply} data-testid="coach-apply">{busy === 'apply' ? 'Memasukkan...' : 'Masukkan ke naskah'}</button>
            {s.draft.appliedAt && s.existing && <button type="button" className="text-xs underline" onClick={() => onGo('usulan')}>Buka tab Edit</button>}
          </div>
        </div>
      )}
    </div>
  )
}
