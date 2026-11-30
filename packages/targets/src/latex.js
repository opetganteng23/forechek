'use strict'
const { validateValue, sameRule } = require('./rules')

// Ekstraksi DETERMINISTIK dari template LaTeX. Berkas hanya DIBACA sebagai teks: tidak ada kompilasi, tidak ada perintah
// yang dijalankan, \input dan \include tidak diikuti. Semua pola linear (tanpa kuantor bersarang).
const STYLE_OF = [[/ieee/i, 'ieee'], [/^apa|apalike|apacite/i, 'apa'], [/vancouver/i, 'vancouver']]
const NOTABLE = new Set(['biblatex', 'natbib', 'cite', 'apacite', 'geometry', 'graphicx', 'amsmath', 'hyperref', 'times', 'mathptmx', 'multicol', 'lineno', 'setspace', 'babel', 'inputenc', 'authblk', 'subcaption', 'booktabs', 'algorithm', 'listings', 'url', 'xcolor', 'caption', 'float'])
const MAX_RULES = 60

// Komentar dibuang per baris (persen yang tidak di-escape); nomor baris tetap.
function stripComments(text) {
  return String(text).replace(/\r\n?/g, '\n').split('\n').map((line) => {
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\') i++
      else if (line[i] === '%') return line.slice(0, i)
    }
    return line
  }).join('\n')
}

const plain = (s) => s.replace(/\\[a-zA-Z]+\*?/g, ' ').replace(/[{}$~\\]/g, ' ').replace(/\s+/g, ' ').trim()
const splitList = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean)

function extractLatex(files) {
  const rules = []
  const warnings = []
  const add = (type, value, file, text, index) => {
    const clean = validateValue(type, value)
    if (!clean || rules.length >= MAX_RULES || rules.some((r) => sameRule(r, { type, value: clean }))) return
    const start = text.lastIndexOf('\n', index) + 1
    const end = text.indexOf('\n', index)
    const quote = text.slice(start, end < 0 ? text.length : end).trim().slice(0, 300)
    rules.push({ type, value: clean, confidence: 'high', origin: 'latex', evidence: { quote, file: file.name, line: text.slice(0, index).split('\n').length } })
  }
  const parsed = files.map((f) => ({ ...f, body: stripComments(f.text) }))
  const main = parsed.find((f) => /\.tex$/i.test(f.name) && /\\documentclass/.test(f.body)) || parsed.find((f) => /\.tex$/i.test(f.name))
  if (!main) return { rules, warnings: ['Tidak ada berkas .tex pada unggahan: hanya berkas kelas atau gaya yang diterima, tanpa aturan.'] }
  const body = main.body

  const cls = /\\documentclass\s{0,5}(?:\[([^\]]{0,300})\])?\s{0,5}\{([^{}]{1,60})\}/.exec(body)
  if (cls) add('document_class', { name: cls[2].trim(), options: splitList(cls[1]).slice(0, 15) }, main, body, cls.index)
  else warnings.push('Perintah documentclass tidak ditemukan.')

  for (const m of body.matchAll(/\\usepackage\s{0,5}(?:\[([^\]]{0,300})\])?\s{0,5}\{([^{}]{1,300})\}/g)) {
    for (const name of splitList(m[2])) {
      if (NOTABLE.has(name.toLowerCase())) add('package', { name }, main, body, m.index)
      if (name === 'biblatex') {
        const style = /(?:^|,)\s*(?:bib)?style\s*=\s*([\w-]+)/.exec(m[1] || '')
        if (style) styleRules(style[1], m.index)
      }
    }
  }
  function styleRules(name, index) {
    add('bib_style', { name }, main, body, index)
    const hit = STYLE_OF.find(([re]) => re.test(name))
    if (hit) add('citation_style', { style: hit[1] }, main, body, index)
  }
  const bib = /\\bibliographystyle\s{0,5}\{([^{}]{1,60})\}/.exec(body)
  if (bib) styleRules(bib[1].trim(), bib.index)

  const abstract = /\\begin\{abstract\}/.exec(body)
  if (abstract) add('required_section', { name: 'Abstract' }, main, body, abstract.index)
  const names = []
  let first = -1
  for (const m of body.matchAll(/\\section\*?\s{0,5}(?:\[[^\]]{0,200}\])?\s{0,5}\{((?:[^{}]|\{[^{}]{0,100}\}){1,200})\}/g)) {
    const name = plain(m[1]).slice(0, 80)
    if (!name) continue
    if (first < 0) first = m.index
    names.push(name)
    add('required_section', { name }, main, body, m.index)
    if (names.length >= 20) break
  }
  const bibliography = /\\(?:bibliography\s{0,5}\{|printbibliography|begin\{thebibliography\})/.exec(body)
  if (bibliography) add('required_section', { name: 'References' }, main, body, bibliography.index)
  if (names.length >= 2) add('section_order', { names }, main, body, first)
  if (/\\(?:input|include|subfile)\s{0,5}\{/.test(body)) warnings.push('Template memanggil berkas lain (input atau include). Isi berkas itu tidak diikuti otomatis.')
  return { rules, warnings }
}

module.exports = { extractLatex, stripComments }
