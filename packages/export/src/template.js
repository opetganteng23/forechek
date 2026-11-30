'use strict'
const { convertMarkdown } = require('./latex')

// Mengisi naskah ke template LaTeX milik pengguna (Tahap 13). Preambul dan bagian depan template dipertahankan; contoh isi
// template (abstrak, bagian, daftar pustaka contoh) DIGANTI. Tidak ada yang dikompilasi atau dijalankan.
const BIB_START = /\\(?:bibliographystyle|bibliography\s{0,3}\{|printbibliography|begin\{thebibliography\})/

// Komentar diganti spasi: panjang dan posisi tetap.
function mask(src) {
  return src.split('\n').map((line) => {
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\') i++
      else if (line[i] === '%') return line.slice(0, i) + ' '.repeat(line.length - i)
    }
    return line
  }).join('\n')
}

// Perintah \nama[..]{isi seimbang} pertama -> {start, end, content}
function command(src, name) {
  const m = new RegExp(`\\\\${name}\\s{0,5}(?:\\[[^\\]]{0,300}\\]\\s{0,5})?\\{`).exec(mask(src))
  if (!m) return null
  let depth = 0
  const open = m.index + m[0].length - 1
  for (let i = open; i < Math.min(src.length, open + 4000); i++) {
    if (src[i] === '\\') i++
    else if (src[i] === '{') depth++
    else if (src[i] === '}' && --depth === 0) return { start: m.index, end: i + 1, content: src.slice(open + 1, i) }
  }
  return null
}

function parts(src) {
  const m = mask(src)
  const begin = m.indexOf('\\begin{document}')
  const end = m.lastIndexOf('\\end{document}')
  return { masked: m, begin, end: end < 0 ? src.length : end, bodyStart: begin < 0 ? 0 : begin + '\\begin{document}'.length }
}

function abstractOf(src, masked, from) {
  const a = masked.indexOf('\\begin{abstract}', from)
  if (a < 0) return null
  const b = masked.indexOf('\\end{abstract}', a)
  return b < 0 ? null : { start: a, end: b + '\\end{abstract}'.length, content: src.slice(a + '\\begin{abstract}'.length, b).trim() }
}

function manuscriptParts(version) {
  const raw = version.source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const warnings = []
  let tex = raw
  if (version.format !== 'latex') {
    const c = convertMarkdown(raw)
    tex = c.tex
    warnings.push(...c.warnings)
  }
  const p = parts(tex)
  const title = command(tex, 'title')
  const abstract = abstractOf(tex, p.masked, p.bodyStart)
  let body = tex.slice(p.bodyStart, p.end)
  let masked = p.masked.slice(p.bodyStart, p.end)
  const bib = BIB_START.exec(masked)
  if (bib) { body = body.slice(0, bib.index); masked = masked.slice(0, bib.index) }
  body = body.replace(/\\begin\{abstract\}[\s\S]*?\\end\{abstract\}/g, '').replace(/\\maketitle/g, '').trim()
  return { title: title && !/\[ISI /.test(title.content) ? title.content : null, abstract: abstract ? abstract.content : null, body, warnings }
}

function findMain(files) {
  return files.find((f) => /\.tex$/i.test(f.name) && /\\begin\{document\}/.test(mask(f.text)) && /\\documentclass/.test(mask(f.text))) || null
}

// -> { tex, main, warnings } atau null bila template tidak memuat dokumen utama
function fillTemplate({ files, version }) {
  const main = findMain(files)
  if (!main) return null
  const tpl = main.text.replace(/\r\n?/g, '\n')
  const t = parts(tpl)
  const ms = manuscriptParts(version)
  const warnings = [...ms.warnings, 'Naskah diisikan ke template Anda secara otomatis. Periksa judul, blok penulis, dan tata letak sebelum mengompilasi.']

  const body = t.masked.slice(t.bodyStart, t.end)
  const tplAbstract = abstractOf(tpl, t.masked, t.bodyStart)
  const section = /\\(?:section|chapter)\*?\s{0,3}[[{]/.exec(body)
  const bib = BIB_START.exec(body)
  const marks = [tplAbstract ? tplAbstract.start : null, section ? t.bodyStart + section.index : null].filter((x) => x !== null)
  let frontEnd
  if (marks.length) frontEnd = Math.min(...marks)
  else {
    const mk = t.masked.indexOf('\\maketitle', t.bodyStart)
    frontEnd = mk < 0 ? t.bodyStart : mk + '\\maketitle'.length
    warnings.push('Template tidak memuat abstrak atau bagian contoh; isi naskah diletakkan sesudah judul.')
  }
  let head = `${tpl.slice(0, frontEnd).trimEnd()}\n\n`
  if (ms.title) {
    const c = command(head, 'title')
    if (c) head = `${head.slice(0, c.start)}\\title{${ms.title}}${head.slice(c.end)}`
    else warnings.push('Template tidak memuat \\title; judul naskah tidak disisipkan.')
  } else warnings.push('Judul naskah tidak terdeteksi; judul contoh pada template dibiarkan. Ganti secara manual.')

  const middle = []
  if (ms.abstract) middle.push(`\\begin{abstract}\n${ms.abstract}\n\\end{abstract}`)
  else warnings.push('Naskah tidak memuat abstrak; abstrak contoh template dibuang.')
  middle.push(ms.body)

  // daftar pustaka: contoh pada template tidak pernah dipertahankan
  let tail = bib ? tpl.slice(t.bodyStart + bib.index, t.end) : ''
  if (/\\begin\{thebibliography\}/.test(t.masked.slice(t.bodyStart))) {
    tail = tail.replace(/\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}/g, '\\bibliographystyle{plain}\n\\bibliography{references}')
    warnings.push('Daftar pustaka contoh pada template diganti dengan references.bib.')
  }
  tail = tail.replace(/\\bibliography\s{0,3}\{[^}]*\}/g, '\\bibliography{references}')
  head = head.replace(/\\addbibresource\s{0,3}\{[^}]*\}/g, '\\addbibresource{references.bib}')
  if (!tail.trim() && /\\cite[a-zA-Z]*\*?[[{]/.test(ms.body)) tail = /\\addbibresource/.test(head) ? '\\printbibliography' : '\\bibliographystyle{plain}\n\\bibliography{references}'

  let tex = `${head}${middle.filter(Boolean).join('\n\n')}\n\n${tail.trim() ? `${tail.trim()}\n\n` : ''}\\end{document}\n`
  if (/\\includegraphics/.test(ms.body) && !/\\usepackage(?:\[[^\]]*\])?\{[^}]*graphicx/.test(mask(tex))) tex = tex.replace('\\begin{document}', '\\usepackage{graphicx}\n\\begin{document}')
  return { tex, main: main.name, warnings }
}

module.exports = { fillTemplate }
