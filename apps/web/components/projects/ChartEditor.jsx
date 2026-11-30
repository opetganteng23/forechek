'use client'
import { useMemo, useRef, useState } from 'react'
import { parseCsv, layoutChart, describeChart, CHART_LIMITS } from '@publication-prepare/figures/src/chart'
import { inputClass } from '../auth/ui'

const FONT = 'Arial, sans-serif'

function pattern(ctx, color, kind) {
  if (!kind) return color
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const x = c.getContext('2d')
  x.fillStyle = color
  x.fillRect(0, 0, 16, 16)
  x.strokeStyle = x.fillStyle = '#ffffff'
  x.lineWidth = 2
  x.beginPath()
  if (kind === 'diagonal' || kind === 'cross') { x.moveTo(0, 16); x.lineTo(16, 0) }
  if (kind === 'cross') { x.moveTo(0, 0); x.lineTo(16, 16) }
  if (kind === 'horizontal') { x.moveTo(0, 8); x.lineTo(16, 8) }
  if (kind === 'vertical') { x.moveTo(8, 0); x.lineTo(8, 16) }
  x.stroke()
  if (kind === 'dots') { x.beginPath(); x.arc(8, 8, 2.5, 0, 7); x.fill() }
  return ctx.createPattern(c, 'repeat')
}

// Gambar grafik dari susunan yang dihitung deterministik.
function draw(canvas, layout, title, yTitle) {
  const { width, height, plot } = layout
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const text = (t, x, y, { size = 26, align = 'center', max, color = '#222222', bold = false } = {}) => {
    ctx.fillStyle = color
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`
    ctx.textAlign = align
    ctx.fillText(t, x, y, max)
  }
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  if (title) text(title, width / 2, 50, { size: 36, bold: true, max: width - 80 })
  if (yTitle) { ctx.save(); ctx.translate(40, plot.y + plot.h / 2); ctx.rotate(-Math.PI / 2); text(yTitle, 0, 0, { max: plot.h }); ctx.restore() }
  ctx.lineWidth = 1
  for (const t of layout.yTicks) {
    ctx.strokeStyle = t.value === 0 ? '#333333' : '#dddddd'
    ctx.beginPath(); ctx.moveTo(plot.x, t.y); ctx.lineTo(plot.x + plot.w, t.y); ctx.stroke()
    text(t.value.toLocaleString('id-ID', { maximumFractionDigits: 6 }), plot.x - 12, t.y + 8, { size: 22, align: 'right', max: 90 })
  }
  ctx.strokeStyle = '#333333'
  ctx.beginPath(); ctx.moveTo(plot.x, plot.y); ctx.lineTo(plot.x, plot.y + plot.h); ctx.lineTo(plot.x + plot.w, plot.y + plot.h); ctx.stroke()
  for (const b of layout.bars) { ctx.fillStyle = pattern(ctx, b.color, b.pattern); ctx.fillRect(b.x, b.y, b.w, b.h) }
  layout.lines.forEach((l, i) => {
    ctx.strokeStyle = ctx.fillStyle = l.color
    ctx.lineWidth = 4
    ctx.setLineDash(i % 2 ? [14, 8] : [])
    ctx.beginPath()
    let open = false
    for (const p of l.points) { if (!p) { open = false; continue } if (open) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); open = true }
    ctx.stroke()
    ctx.setLineDash([])
    for (const p of l.points) if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, 7); ctx.fill() }
  })
  const slot = plot.w / Math.max(1, layout.xTicks.length)
  for (const t of layout.xTicks) {
    ctx.save(); ctx.translate(t.x, plot.y + plot.h + 30)
    const tilt = t.label.length * 12 > slot
    if (tilt) ctx.rotate(-Math.PI / 6)
    text(t.label.slice(0, 24), 0, 0, { size: 22, align: tilt ? 'right' : 'center' })
    ctx.restore()
  }
  let x = plot.x
  let y = height - 40
  layout.legend.forEach((l, i) => {
    const w = Math.min(360, 60 + l.name.length * 13)
    if (x + w > width - 20) { x = plot.x; y += 30 }
    ctx.fillStyle = layout.type === 'bar' ? pattern(ctx, l.color, layout.bars.find((b) => b.color === l.color)?.pattern) : l.color
    ctx.fillRect(x, y - 18, 28, 18)
    text(l.name, x + 38, y - 2, { size: 22, align: 'left', max: w - 48 })
    x += w
  })
}

export default function ChartEditor({ disabled, onSave }) {
  const [csv, setCsv] = useState('')
  const [type, setType] = useState('bar')
  const [title, setTitle] = useState('')
  const [yTitle, setYTitle] = useState('')
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState('')
  const canvas = useRef(null)
  const data = useMemo(() => (csv.trim() ? parseCsv(csv) : null), [csv])
  const key = JSON.stringify([csv, type, title, yTitle])

  async function readFile(input) {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > CHART_LIMITS.chars) return setError('Berkas CSV terlalu besar (maksimal 100 KB).')
    setError('')
    setCsv(await file.text())
  }

  function render() {
    setError('')
    setPreview(null)
    if (!data || data.error) return setError(data?.error || 'Tempel atau unggah data CSV terlebih dahulu.')
    const el = canvas.current || (canvas.current = document.createElement('canvas'))
    draw(el, layoutChart(data, { type }), title.trim(), yTitle.trim())
    setPreview({ key, url: el.toDataURL('image/png') })
  }

  function save() {
    canvas.current.toBlob(async (blob) => {
      if (!blob) return setError('Grafik tidak dapat dibuat.')
      if (await onSave(new File([blob], 'grafik.png', { type: 'image/png' }), describeChart(data, type, title.trim()))) setPreview(null)
    }, 'image/png')
  }

  const current = preview && preview.key === key
  const field = (id, label, value, set) => (
    <div><label htmlFor={id} className="block text-xs font-medium text-ink">{label}</label><input id={id} className={inputClass} maxLength={120} value={value} disabled={disabled} onChange={(e) => set(e.target.value)} data-testid={id} /></div>
  )
  return (
    <details className="card p-4">
      <summary className="cursor-pointer text-sm font-semibold text-ink" data-testid="chart-toggle">Buat grafik dari CSV</summary>
      <div className="mt-3 space-y-2">
        <p className="text-xs text-ink-faint">Baris pertama berisi judul kolom; kolom pertama menjadi kategori, kolom berikutnya angka. Grafik dibuat hanya dari data Anda, di peramban Anda. Paling banyak {CHART_LIMITS.rows} baris dan {CHART_LIMITS.columns} kolom.</p>
        <label htmlFor="chart-csv" className="sr-only">Data CSV</label>
        <textarea id="chart-csv" className={`${inputClass} min-h-28 font-mono text-xs`} placeholder={'Metode,Akurasi\nA,0.81\nB,0.87'} value={csv} disabled={disabled} onChange={(e) => setCsv(e.target.value)} data-testid="chart-csv" />
        <div><label htmlFor="chart-file" className="block text-xs font-medium text-ink">Atau pilih berkas CSV</label><input id="chart-file" type="file" accept=".csv,.tsv,.txt" className="block w-full text-sm" disabled={disabled} onChange={(e) => readFile(e.target)} data-testid="chart-file" /></div>
        <div className="grid gap-2 sm:grid-cols-3">
          <div><label htmlFor="chart-type" className="block text-xs font-medium text-ink">Jenis</label><select id="chart-type" className={inputClass} value={type} disabled={disabled} onChange={(e) => setType(e.target.value)} data-testid="chart-type"><option value="bar">Batang</option><option value="line">Garis</option></select></div>
          {field('chart-title', 'Judul (opsional)', title, setTitle)}
          {field('chart-ytitle', 'Label sumbu tegak', yTitle, setYTitle)}
        </div>
        {data?.error && <p role="alert" className="text-sm text-red-700">{data.error}</p>}
        {data?.warnings?.map((w) => <p key={w} className="text-xs text-amber-800">{w}</p>)}
        {data && !data.error && <p className="text-xs text-ink-faint">{data.labels.length} baris, {data.series.length} seri angka.{type === 'line' ? ' Sumbu tegak grafik garis tidak selalu bermula dari nol.' : ''}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" disabled={disabled || !data || Boolean(data.error)} onClick={render} data-testid="chart-render">Pratinjau grafik</button>
          <button type="button" className="btn-primary btn-sm" disabled={disabled || !current} onClick={save} data-testid="chart-save">Simpan sebagai gambar</button>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {current && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview.url} alt="Pratinjau grafik" className="w-full rounded-lg border border-base-border bg-white" data-testid="chart-preview" />
        )}
      </div>
    </details>
  )
}
