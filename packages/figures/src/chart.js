'use strict'
// Grafik dari CSV: DETERMINISTIK, hanya dari angka di berkas (tanpa AI). Nilai kosong tidak diisi; tidak ada angka yang
// dibuat. Tanpa dependensi Node (dipakai di peramban). Grafik batang selalu bermula dari nol.
const LIMITS = Object.freeze({ chars: 100_000, rows: 200, columns: 8, cell: 200 })
const fail = (message) => ({ error: message })

function splitCsv(text, sep) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
    if (cell.length > LIMITS.cell || rows.length > LIMITS.rows + 1 || row.length > LIMITS.columns) return null
  }
  if (quoted) return null
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim() !== ''))
}

// "1.234,5" hanya bila pemisah kolom titik koma; selain itu titik desimal. Mengembalikan number, null (kosong), atau NaN.
function toNumber(raw, sep) {
  let s = String(raw).trim()
  if (!s) return null
  if (sep === ';' && /^-?\d{1,3}(\.\d{3})*,\d+$|^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  return /^-?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d{1,3})?$/.test(s) ? Number(s) : NaN
}

// -> { headers, labels, series: [{name, values}], warnings } atau { error }
function parseCsv(input) {
  const text = String(input || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!text.trim()) return fail('Tempel atau unggah data CSV terlebih dahulu.')
  if (text.length > LIMITS.chars) return fail('CSV terlalu besar (maksimal 100.000 karakter).')
  const first = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n'))
  const sep = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows = splitCsv(text, sep)
  if (!rows) return fail(`CSV tidak dapat dibaca. Batasnya ${LIMITS.rows} baris, ${LIMITS.columns} kolom, dan tanda kutip harus tertutup.`)
  if (rows.length < 2) return fail('CSV butuh baris judul dan minimal satu baris data.')
  const headers = rows[0].map((h) => h.trim())
  if (headers.length < 2 || headers.length > LIMITS.columns) return fail(`CSV butuh 2 sampai ${LIMITS.columns} kolom.`)
  if (rows.length - 1 > LIMITS.rows) return fail(`Paling banyak ${LIMITS.rows} baris data.`)
  const bad = rows.findIndex((r) => r.length !== headers.length)
  if (bad >= 0) return fail(`Baris ${bad + 1} memiliki jumlah kolom yang berbeda dari judul.`)
  const series = []
  const warnings = []
  for (let c = 1; c < headers.length; c++) {
    const values = rows.slice(1).map((r) => toNumber(r[c], sep))
    const wrong = values.findIndex((v) => Number.isNaN(v) || (v !== null && !Number.isFinite(v)))
    if (wrong >= 0) return fail(`Baris ${wrong + 2}, kolom "${headers[c]}" bukan angka: "${rows[wrong + 1][c].slice(0, 30)}".`)
    if (values.every((v) => v === null)) return fail(`Kolom "${headers[c]}" kosong.`)
    const empty = values.filter((v) => v === null).length
    if (empty) warnings.push(`${empty} nilai kosong pada "${headers[c]}" dibiarkan kosong pada grafik.`)
    series.push({ name: headers[c] || `Kolom ${c + 1}`, values })
  }
  return { headers, labels: rows.slice(1).map((r) => r[0].trim()), series, warnings }
}

// Skala dengan langkah "bulat" yang mencakup seluruh data.
function niceScale(min, max, ticks = 5) {
  if (min === max) { max = min === 0 ? 1 : min + Math.abs(min) * 0.5; min = min > 0 ? 0 : min - Math.abs(min) * 0.5 }
  const raw = (max - min) / ticks
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const values = []
  for (let v = lo; v <= hi + step / 2; v += step) values.push(Number(v.toPrecision(12)))
  return { min: lo, max: hi, ticks: values }
}

const COLORS = ['#1f6f8b', '#e07a2f', '#4c4c9d', '#2f8f4e', '#b23a48', '#7a6a2f', '#5b5b5b']
const STYLES = ['', 'diagonal', 'dots', 'horizontal', 'vertical', 'cross', '']

// Susunan grafik dalam koordinat piksel; penggambaran dilakukan terpisah.
function layoutChart(data, { type = 'bar', width = 1600, height = 1000 } = {}) {
  const all = data.series.flatMap((s) => s.values).filter((v) => v !== null)
  const scale = type === 'bar' ? niceScale(Math.min(0, ...all), Math.max(0, ...all)) : niceScale(Math.min(...all), Math.max(...all))
  const plot = { x: 150, y: 130, w: width - 190, h: height - 300 }
  const y = (v) => plot.y + plot.h - ((v - scale.min) / (scale.max - scale.min)) * plot.h
  const band = plot.w / data.labels.length
  const bars = []
  const lines = []
  data.series.forEach((s, si) => {
    if (type === 'bar') {
      const w = (band * 0.75) / data.series.length
      s.values.forEach((v, i) => { if (v !== null) bars.push({ x: plot.x + band * i + band * 0.125 + w * si, y: Math.min(y(v), y(0)), w, h: Math.abs(y(v) - y(0)), color: COLORS[si % COLORS.length], pattern: STYLES[si % STYLES.length], value: v }) })
    } else lines.push({ color: COLORS[si % COLORS.length], points: s.values.map((v, i) => (v === null ? null : { x: plot.x + band * (i + 0.5), y: y(v), value: v })) })
  })
  const every = Math.max(1, Math.ceil(data.labels.length / 16))
  return {
    type, width, height, plot, scale,
    yTicks: scale.ticks.map((v) => ({ value: v, y: y(v) })),
    xTicks: data.labels.map((label, i) => ({ label, x: plot.x + band * (i + 0.5) })).filter((_, i) => i % every === 0),
    bars, lines,
    legend: data.series.map((s, i) => ({ name: s.name, color: COLORS[i % COLORS.length] }))
  }
}

// Teks alternatif deskriptif dari data (dapat disunting pengguna).
const describeChart = (data, type, title) => `Grafik ${type === 'bar' ? 'batang' : 'garis'}${title ? ` "${title}"` : ''}: ${data.series.map((s) => s.name).join(', ')} menurut ${data.headers[0] || 'kategori'}, ${data.labels.length} kategori.`.slice(0, 500)

module.exports = { parseCsv, niceScale, layoutChart, describeChart, CHART_LIMITS: LIMITS }
