'use strict'
// Pemeriksaan gambar DETERMINISTIK terhadap naskah. Bantuan, bukan penilaian mutu gambar.
const MIN_WIDTH = 600

const fileStem = (label) => label.replace(/[^a-z0-9_-]+/g, '-')
const fileName = (f) => `${fileStem(f.label)}.${f.mime === 'image/png' ? 'png' : 'jpg'}`
const base = (p) => String(p).split(/[\\/]/).pop().toLowerCase()

const TEX_ESC = { '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' }
const texEscape = (s) => String(s).replace(/\s+/g, ' ').replace(/[\\&%$#_{}~^]/g, (c) => TEX_ESC[c])

function snippet(f, format) {
  const path = `figures/${fileName(f)}`
  if (format === 'latex') return `\\begin{figure}[ht]\n\\centering\n\\includegraphics[width=\\linewidth]{${path}}\n\\caption{${texEscape(f.caption || '')}}\n\\label{${f.label}}\n\\end{figure}`
  return `![${String(f.altText || f.caption || f.label).replace(/[[\]\n]/g, ' ').trim()}](${path})`
}

function checkFigures(figures, source = '') {
  const text = String(source)
  const items = []
  const add = (status, title, detail, figureId = null) => items.push({ status, title, detail, figureId })
  for (const f of figures) {
    if (!f.altText) add('fail', f.label, 'Teks alternatif belum diisi. Pembaca layar membutuhkannya.', f.id)
    if (!f.caption) add('warn', f.label, 'Keterangan gambar (caption) belum diisi.', f.id)
    if (f.width < MIN_WIDTH) add('warn', f.label, `Lebar ${f.width} piksel; kemungkinan buram saat dicetak (disarankan minimal ${MIN_WIDTH}).`, f.id)
    if (text && !text.includes(f.label) && !text.toLowerCase().includes(fileName(f))) add('warn', f.label, 'Gambar belum dirujuk di naskah (label atau nama berkas tidak ditemukan).', f.id)
  }
  const labels = new Set(figures.map((f) => f.label))
  for (const m of text.matchAll(/\\(?:auto|c)?ref\*?\s{0,3}\{(fig[:_-][^{}\s]{1,60})\}/gi)) {
    const l = m[1]
    if (!labels.has(l.toLowerCase()) && !text.includes(`\\label{${l}}`)) add('fail', l, 'Naskah merujuk label gambar yang tidak ada.')
  }
  const names = new Set(figures.map(fileName))
  const used = [...text.matchAll(/\\includegraphics\s{0,3}(?:\[[^\]]{0,200}\])?\s{0,3}\{([^{}]{1,200})\}/g), ...text.matchAll(/!\[[^\]\n]{0,300}\]\(([^)\s]{1,300})[^)\n]{0,100}\)/g)]
  for (const m of used) {
    const n = base(m[1])
    if (!names.has(n) && !names.has(`${n}.png`) && !names.has(`${n}.jpg`)) add('warn', n, 'Dirujuk di naskah tetapi belum diunggah ke tab Gambar, sehingga tidak ikut diekspor.')
  }
  return items.slice(0, 100)
}

module.exports = { checkFigures, snippet, fileName, fileStem, texEscape, MIN_WIDTH }
