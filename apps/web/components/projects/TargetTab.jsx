'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, apiUpload } from '../../lib/clientApi'
import { Alert, inputClass } from '../auth/ui'
import { useConfirm } from '../providers/ConfirmProvider'
import { ErrorState, ListSkeleton } from '../ui'

const MAX_CHARS = 60000
const CONF = { high: 'keyakinan tinggi', medium: 'keyakinan sedang', low: 'keyakinan rendah' }
const STYLE = [['ieee', 'IEEE'], ['apa', 'APA'], ['vancouver', 'Vancouver'], ['custom', 'Lainnya']]
const POLICY = [['single_blind', 'Single blind'], ['double_blind', 'Double blind'], ['open', 'Terbuka']]
const DECL = [['ethics', 'Etik'], ['data_availability', 'Ketersediaan data'], ['funding', 'Pendanaan'], ['conflict_of_interest', 'Konflik kepentingan'], ['credit', 'Kontribusi penulis'], ['orcid', 'ORCID']]

// Target dari berkas pengguna: tempel pedoman atau unggah template, periksa setiap aturan beserta buktinya, lalu konfirmasi.
export default function TargetTab({ projectId, project, onProjectChange, archived, onChange }) {
  const confirm = useConfirm()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [file, setFile] = useState(null)
  const fileRef = useRef(null)
  const base = `/api/projects/${projectId}/target`

  const load = useCallback(async () => {
    try {
      setData(await apiFetch(`/api/projects/${projectId}/target`))
    } catch (e) {
      setError(e.message)
    }
  }, [projectId])
  useEffect(() => { load() }, [load])

  async function act(key, fn, done) {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      const msg = await fn()
      await load()
      onChange()
      if (msg || done) setNotice(msg || done)
    } catch (e) {
      setError(e.code === 'VERSION_CONFLICT' ? 'Aturan sudah berubah. Daftar dimuat ulang, silakan ulangi.' : e.message)
      await load()
    } finally {
      setBusy('')
    }
  }

  const setMode = (mode) => act('mode', async () => {
    const d = await apiFetch(`/api/projects/${projectId}`, { method: 'PATCH', body: { targetMode: mode } })
    onProjectChange(d.project)
  }, mode === 'custom' ? 'Pemeriksaan kini memakai aturan yang Anda konfirmasi.' : 'Pemeriksaan kini memakai venue bawaan atau aturan umum.')

  const addText = () => act('text', async () => {
    await apiFetch(`${base}/guideline`, { method: 'POST', body: { text, name: name || undefined } })
    setText('')
    setName('')
  }, 'Teks pedoman disimpan. Tekan Ekstrak aturan untuk memprosesnya.')

  const addFile = () => act('file', async () => {
    const d = await apiUpload(`${base}/template`, file)
    setFile(null)
    if (fileRef.current) fileRef.current.value = ''
    return `Template dibaca: ${d.source.proposed} aturan diusulkan. Periksa dan konfirmasi di bawah.`
  })

  async function extract(s) {
    if (!(await confirm({ title: 'Ekstrak aturan dengan AI?', message: 'Teks pedoman ini dikirim ke layanan AI dan memakai kuota AI Anda. Setiap aturan tetap harus Anda periksa.', confirmText: 'Ya, ekstrak' }))) return
    await act(`x-${s.id}`, async () => {
      const d = await apiFetch(`${base}/sources/${s.id}/extract`, { method: 'POST' })
      return `${d.kept} aturan diusulkan. ${d.dropped} usulan dibuang karena tanpa bukti yang cocok atau tidak sah.`
    })
  }

  async function removeSource(s) {
    if (!(await confirm({ title: `Hapus ${s.name}?`, message: 'Berkas atau teks ini beserta semua aturan yang berasal darinya dihapus permanen.', confirmText: 'Ya, hapus', tone: 'danger' }))) return
    await act(`d-${s.id}`, () => apiFetch(`${base}/sources/${s.id}`, { method: 'DELETE' }).then(() => {}), 'Sumber dan aturannya dihapus.')
  }

  const change = (ruleId, action, value) => act(`r-${ruleId}`, () => apiFetch(`${base}/rules`, { method: 'PATCH', body: { version: data.version, ruleId, action, value } }).then(() => {}))

  async function removeRule(r) {
    if (!(await confirm({ title: 'Hapus aturan ini?', message: r.text, confirmText: 'Ya, hapus', tone: 'danger' }))) return
    await change(r.id, 'delete')
  }

  if (!data) return error ? <ErrorState message={error} onRetry={load} /> : <ListSkeleton rows={3} />
  const sourceName = (id) => data.sources.find((s) => s.id === id)?.name || 'sumber'
  const disabled = archived || Boolean(busy)

  return (
    <section className="max-w-3xl space-y-5">
      <p className="text-sm text-ink-soft">Tentukan aturan yang dipakai pemeriksaan kesiapan, kesenjangan, dan daftar periksa. Hanya aturan yang Anda konfirmasi yang dipakai.</p>
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      <fieldset className="card p-4">
        <legend className="sr-only">Sumber aturan</legend>
        <p className="text-sm font-semibold text-ink">Sumber aturan yang dipakai</p>
        {[['venue', 'Venue bawaan', 'Pilih venue di tab Kesiapan, atau pakai aturan umum.'], ['custom', 'Target dari berkas saya', `${data.confirmed} aturan sudah dikonfirmasi.`]].map(([k, label, hint]) => (
          <label key={k} className="mt-2 flex cursor-pointer items-start gap-3 text-sm text-ink">
            <input type="radio" name="target-mode" className="mt-1" checked={data.mode === k} disabled={disabled} onChange={() => setMode(k)} data-testid={`mode-${k}`} />
            <span>{label}<span className="block text-xs text-ink-faint">{hint}</span></span>
          </label>
        ))}
        {(project.targetMode === 'custom' && data.confirmed === 0) && <p className="mt-2 text-sm text-amber-800">Belum ada aturan terkonfirmasi, jadi pemeriksaan belum dapat memakai target ini.</p>}
      </fieldset>

      <div className="card space-y-3 p-4">
        <p className="text-sm font-semibold text-ink">Tempel pedoman penulis</p>
        <label htmlFor="g-name" className="sr-only">Nama pedoman</label>
        <input id="g-name" className={inputClass} placeholder="Nama (opsional), misalnya Pedoman Jurnal A" maxLength={120} value={name} disabled={disabled} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="g-text" className="sr-only">Teks pedoman penulis</label>
        <textarea id="g-text" className={`${inputClass} min-h-32`} placeholder="Salin dan tempel teks pedoman di sini. Alamat web tidak diambil otomatis." maxLength={MAX_CHARS} value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-ink-faint">{text.length.toLocaleString('id-ID')} dari {MAX_CHARS.toLocaleString('id-ID')} karakter</span>
          <button type="button" className="btn-primary btn-sm" disabled={disabled || text.trim().length < 40} onClick={addText} data-testid="add-guideline">{busy === 'text' ? 'Menyimpan...' : 'Simpan teks'}</button>
        </div>
      </div>

      <div className="card space-y-3 p-4">
        <p className="text-sm font-semibold text-ink">Unggah template LaTeX</p>
        <p className="text-xs text-ink-faint">Satu berkas .tex, atau .zip berisi hanya .tex, .cls, .sty, dan .bst (maksimal 1 MB). Berkas hanya dibaca, tidak pernah dijalankan.</p>
        <label htmlFor="g-file" className="sr-only">Berkas template LaTeX</label>
        <input id="g-file" ref={fileRef} type="file" accept=".tex,.zip" className="block w-full text-sm" disabled={disabled} onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="template-file" />
        <button type="button" className="btn-primary btn-sm" disabled={disabled || !file} onClick={addFile} data-testid="add-template">{busy === 'file' ? 'Membaca...' : 'Unggah dan baca'}</button>
      </div>

      {data.sources.length > 0 && (
        <div className="card">
          <p className="border-b border-base-border px-4 py-2.5 text-sm font-semibold text-ink">Berkas dan teks Anda</p>
          <ul className="divide-y divide-base-border">
            {data.sources.map((s) => (
              <li key={s.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid="target-source">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{s.name}</p>
                  <p className="text-xs text-ink-faint">{s.kind === 'latex' ? `Template LaTeX: ${s.files.join(', ')}` : 'Teks pedoman'}, {s.chars.toLocaleString('id-ID')} karakter</p>
                  {s.extraction?.status === 'done' && <p className="text-xs text-ink-faint">Ekstraksi terakhir: {s.extraction.kept} diusulkan, {s.extraction.dropped} dibuang.</p>}
                  {s.extraction?.status === 'failed' && <p className="text-xs text-red-700">Ekstraksi terakhir gagal.</p>}
                  {s.warnings.map((w) => <p key={w} className="text-xs text-amber-800">{w}</p>)}
                </div>
                <div className="flex flex-none gap-2">
                  {s.kind === 'guideline' && <button type="button" className="btn-secondary btn-sm" disabled={disabled || !data.aiAvailable} onClick={() => extract(s)} data-testid="extract">{busy === `x-${s.id}` ? 'Mengekstrak...' : 'Ekstrak aturan'}</button>}
                  <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={() => removeSource(s)} data-testid="delete-source">Hapus</button>
                </div>
              </li>
            ))}
          </ul>
          {!data.aiAvailable && <p className="border-t border-base-border px-4 py-2 text-xs text-ink-faint">Ekstraksi AI belum tersedia di server ini. Template LaTeX tetap dapat dibaca.</p>}
        </div>
      )}

      <div className="card">
        <p className="border-b border-base-border px-4 py-2.5 text-sm font-semibold text-ink">Aturan ({data.confirmed} dari {data.rules.length} dikonfirmasi)</p>
        {data.rules.length === 0 ? <p className="px-4 py-6 text-sm text-ink-faint">Belum ada aturan.</p> : (
          <ul className="divide-y divide-base-border">
            {data.rules.map((r) => <Rule key={`${r.id}-${data.version}`} rule={r} source={sourceName(r.sourceId)} disabled={disabled} onConfirm={() => change(r.id, 'confirm')} onUnconfirm={() => change(r.id, 'unconfirm')} onEdit={(v) => change(r.id, 'edit', v)} onDelete={() => removeRule(r)} />)}
          </ul>
        )}
      </div>
    </section>
  )
}

function Rule({ rule: r, source, disabled, onConfirm, onUnconfirm, onEdit, onDelete }) {
  const [editing, setEditing] = useState(false)
  const ok = r.status === 'confirmed'
  return (
    <li className="space-y-2 px-4 py-3" data-testid="target-rule" data-type={r.type} data-status={r.status}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{r.label}</span>
        <span className={ok ? 'badge-ok' : 'badge-warn'}>{ok ? (r.edited ? 'Dikonfirmasi, Anda ubah' : 'Dikonfirmasi') : 'Dari berkas Anda, belum dikonfirmasi'}</span>
      </div>
      <p className="break-words text-sm font-medium text-ink">{r.text}</p>
      <blockquote className="break-words border-l-2 border-base-border pl-3 text-xs text-ink-soft">
        Bukti dari {source}{r.evidence?.line ? `, baris ${r.evidence.line}` : ''} ({r.origin === 'ai' ? `diusulkan AI, ${CONF[r.confidence]}` : 'dibaca dari template'}): "{r.evidence?.quote}"
      </blockquote>
      {editing ? <Editor rule={r} disabled={disabled} onCancel={() => setEditing(false)} onSave={onEdit} /> : (
        <div className="flex flex-wrap gap-2">
          {ok ? <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={onUnconfirm} data-testid="rule-unconfirm">Batalkan konfirmasi</button>
            : <button type="button" className="btn-primary btn-sm" disabled={disabled} onClick={onConfirm} data-testid="rule-confirm">Benar</button>}
          <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={() => setEditing(true)} data-testid="rule-edit">Ubah</button>
          <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={onDelete} data-testid="rule-delete">Hapus</button>
        </div>
      )}
    </li>
  )
}

function Editor({ rule: r, disabled, onCancel, onSave }) {
  const v = r.value
  const [f, setF] = useState({
    min: v.min ?? '', max: v.max ?? '', name: v.name ?? '', names: (v.names || []).join('\n'), style: v.style ?? 'ieee',
    policy: v.policy ?? 'double_blind', kind: v.kind ?? 'ethics', text: v.text ?? '', options: (v.options || []).join(', ')
  })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const num = (x) => (x === '' ? undefined : Number(x))
  const value = () => {
    switch (r.type) {
      case 'abstract_words': case 'keywords_count': case 'words_total': return { min: num(f.min), max: num(f.max) }
      case 'pages_max': return { max: num(f.max) }
      case 'section_order': return { names: f.names.split('\n').map((x) => x.trim()).filter(Boolean) }
      case 'citation_style': return f.style === 'custom' ? { style: f.style, name: f.name } : { style: f.style }
      case 'review_policy': return { policy: f.policy }
      case 'declaration': return { kind: f.kind }
      case 'abstract_content': case 'ai_policy': return { text: f.text }
      case 'document_class': return { name: f.name, options: f.options.split(',').map((x) => x.trim()).filter(Boolean) }
      default: return { name: f.name }
    }
  }
  const id = (k) => `edit-${r.id}-${k}`
  const field = (k, label, props = {}) => (
    <div><label htmlFor={id(k)} className="block text-xs text-ink-faint">{label}</label><input id={id(k)} className={inputClass} value={f[k]} onChange={set(k)} data-testid={`edit-${k}`} {...props} /></div>
  )
  const select = (k, label, options) => (
    <div><label htmlFor={id(k)} className="block text-xs text-ink-faint">{label}</label><select id={id(k)} className={inputClass} value={f[k]} onChange={set(k)}>{options.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></div>
  )
  const area = (k, label) => (
    <div><label htmlFor={id(k)} className="block text-xs text-ink-faint">{label}</label><textarea id={id(k)} className={`${inputClass} min-h-20`} value={f[k]} onChange={set(k)} /></div>
  )
  const digits = { type: 'number', min: 1 }
  return (
    <div className="space-y-2 rounded-lg border border-base-border bg-base p-3">
      {['abstract_words', 'keywords_count', 'words_total'].includes(r.type) && <div className="grid gap-2 sm:grid-cols-2">{field('min', 'Paling sedikit', digits)}{field('max', 'Paling banyak', digits)}</div>}
      {r.type === 'pages_max' && field('max', 'Halaman paling banyak', digits)}
      {['required_section', 'package', 'bib_style', 'document_class'].includes(r.type) && field('name', 'Nama', { maxLength: 80 })}
      {r.type === 'document_class' && field('options', 'Opsi, pisahkan dengan koma')}
      {r.type === 'section_order' && area('names', 'Nama bagian, satu per baris, sesuai urutan')}
      {r.type === 'citation_style' && <>{select('style', 'Gaya', STYLE)}{f.style === 'custom' && field('name', 'Nama gaya', { maxLength: 60 })}</>}
      {r.type === 'review_policy' && select('policy', 'Kebijakan', POLICY)}
      {r.type === 'declaration' && select('kind', 'Pernyataan', DECL)}
      {['abstract_content', 'ai_policy'].includes(r.type) && area('text', 'Isi aturan')}
      <div className="flex gap-2">
        <button type="button" className="btn-primary btn-sm" disabled={disabled} onClick={() => onSave(value())} data-testid="rule-save">Simpan dan konfirmasi</button>
        <button type="button" className="btn-secondary btn-sm" onClick={onCancel}>Batal</button>
      </div>
    </div>
  )
}
