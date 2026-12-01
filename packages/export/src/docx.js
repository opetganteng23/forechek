'use strict'
const { createZip } = require('./zip')
const { buildBibtex } = require('./bibtex')
const { headingParts } = require('./latex')

// Ekspor Word (.docx) dari naskah tersimpan. Daftar pustaka HANYA dari referensi terverifikasi; sitasi tanpa referensi
// terverifikasi ditandai, bukan dikarang. Gambar proyek disertakan beserta teks alternatifnya. Konversi memakai subset
// yang dapat dipetakan pasti; selebihnya ditulis apa adanya sebagai teks dan dilaporkan.
const UNVERIFIED = '[referensi belum terverifikasi]'
const MAX_PARAGRAPHS = 20000
const REF_HEADING = /^(references?|daftar pustaka|referensi|bibliography|daftar rujukan|daftar acuan|pustaka)$/i

// Karakter yang tidak sah dalam XML dibuang, sisanya di-escape.
const xml = (s) => String(s).replace(/[^\t\n\r -\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ---------- naskah -> blok ----------
function latexToMarkdown(source, warn) {
  const noComments = source.split('\n').map((l) => { for (let i = 0; i < l.length; i++) { if (l[i] === '\\') i++; else if (l[i] === '%') return l.slice(0, i) } return l }).join('\n')
  const title = /\\title\s{0,3}\{([^{}]{1,500})\}/.exec(noComments)
  const begin = noComments.indexOf('\\begin{document}')
  let body = begin < 0 ? noComments : noComments.slice(begin + 16)
  const cut = body.search(/\\(?:bibliographystyle|bibliography\s{0,3}\{|printbibliography|begin\{thebibliography\}|end\{document\})/)
  if (cut >= 0) body = body.slice(0, cut)
  if (/\\begin\{(equation|align|table|tabular|figure)/.test(body)) warn('Persamaan, tabel, dan lingkungan gambar LaTeX ditulis sebagai teks; susun ulang di Word.')
  body = body
    .replace(/\\maketitle/g, '')
    .replace(/\\begin\{abstract\}/g, '\n## Abstract\n').replace(/\\end\{abstract\}/g, '\n')
    .replace(/\\section\*?\s{0,3}\{([^{}]{1,300})\}/g, '\n## $1\n').replace(/\\subsection\*?\s{0,3}\{([^{}]{1,300})\}/g, '\n### $1\n').replace(/\\subsubsection\*?\s{0,3}\{([^{}]{1,300})\}/g, '\n#### $1\n')
    .replace(/\\begin\{(itemize|enumerate)\}|\\end\{(itemize|enumerate)\}/g, '\n').replace(/\\item\s*/g, '\n- ')
    .replace(/\\textbf\{([^{}]{0,500})\}/g, '**$1**').replace(/\\(?:textit|emph)\{([^{}]{0,500})\}/g, '*$1*')
    .replace(/\\cite[a-zA-Z]*\*?(?:\[[^\]]{0,100}\])?\{([^{}]{1,300})\}/g, (_, k) => `\\cite{${k}}`)
    .replace(/\\([%&$#_{}])/g, '$1').replace(/~/g, ' ')
  return `${title ? `# ${title[1]}\n\n` : ''}${body}`
}

function toBlocks(source, warn) {
  const blocks = []
  const lines = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  let para = []
  let code = false
  let skip = false
  let title = false
  const flush = () => { if (para.length) { blocks.push({ type: 'p', text: para.join(' ') }); para = [] } }
  for (let i = 0; i < lines.length && blocks.length < MAX_PARAGRAPHS; i++) {
    const line = lines[i].trimEnd()
    if (/^```/.test(line)) { flush(); code = !code; continue }
    if (code) { if (!skip) blocks.push({ type: 'code', text: line }); continue }
    const h = headingParts(line)
    if (h) {
      flush()
      const text = h[2].replace(/^\d+(\.\d+)*\.?\s*/, '')
      skip = REF_HEADING.test(text)
      if (skip) continue
      if (h[1].length === 1 && !title && !blocks.length) { title = true; blocks.push({ type: 'title', text: h[2] }) } else blocks.push({ type: 'heading', level: Math.min(Math.max(h[1].length - 1, 1), 3), text: h[2] })
      continue
    }
    if (skip) continue
    const img = /^\s*!\[([^\]\n]{0,500})\]\(([^)\s]{1,300})[^)\n]{0,100}\)\s*$/.exec(line)
    if (img) { flush(); blocks.push({ type: 'image', alt: img[1], path: img[2] }); continue }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flush()
      const rows = []
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]) && rows.length < 500; i++) {
        const cells = lines[i].trim().slice(1, -1).split('|').slice(0, 20).map((c) => c.trim())
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells)
      }
      i--
      if (rows.length) blocks.push({ type: 'table', rows })
      continue
    }
    const li = /^\s*(?:([-*+])|(\d{1,3})[.)])\s+(.*)$/.exec(line)
    if (li) { flush(); blocks.push({ type: 'li', ordered: Boolean(li[2]), text: li[3] }); continue }
    if (/^\s*\$\$/.test(line)) warn('Persamaan ditulis sebagai teks; susun ulang di Word.')
    if (!line.trim()) { flush(); continue }
    para.push(line.trim())
  }
  flush()
  if (blocks.length >= MAX_PARAGRAPHS) warn(`Naskah dipotong pada ${MAX_PARAGRAPHS} paragraf.`)
  return blocks
}

// ---------- sitasi ----------
function citer(references) {
  const verified = new Map()
  for (const r of references) if (r.verification && r.verification.status === 'verified') verified.set(String(r.citeKey), r)
  const order = []
  const missing = new Set()
  const number = (k) => {
    if (!verified.has(k)) { missing.add(k); return null }
    if (!order.includes(k)) order.push(k)
    return order.indexOf(k) + 1
  }
  const render = (keys) => {
    const nums = keys.map(number)
    const ok = nums.filter(Boolean)
    return `${ok.length ? `[${ok.join(', ')}]` : ''}${nums.some((n) => !n) ? `${ok.length ? ' ' : ''}${UNVERIFIED}` : ''}`
  }
  const replace = (text) => text
    .replace(/\\cite[a-zA-Z]*\*?\{([^{}\n]{1,300})\}/g, (_, k) => render(k.split(',').map((x) => x.trim()).filter(Boolean)))
    .replace(/\[(@[^\]\n]{1,300})\]/g, (_, k) => render(k.split(/[;,]/).map((x) => x.trim().replace(/^@/, '')).filter(Boolean)))
  return { replace, order, missing, verified }
}

const entry = (r, n) => {
  const authors = (r.authors || []).map((a) => [a.family, a.given].filter(Boolean).join(', ') || a.name).filter(Boolean).join('; ')
  return `[${n}] ${[authors, r.year ? `(${r.year})` : '', r.title, r.venueName].filter(Boolean).map((x) => String(x).replace(/(?<![.\s])[.\s]+$/, '')).join('. ')}.${r.doi ? ` https://doi.org/${r.doi}` : ''}`
}

// ---------- OOXML ----------
function runs(text) {
  const out = []
  const re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`/g
  let at = 0
  const run = (t, props = '') => { if (t) out.push(`<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`) }
  for (const m of text.matchAll(re)) {
    run(text.slice(at, m.index))
    if (m[1]) run(m[1], '<w:b/>')
    else if (m[2]) run(m[2], '<w:i/>')
    else run(m[3], '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>')
    at = m.index + m[0].length
  }
  run(text.slice(at))
  return out.join('')
}
const p = (inner, style, extra = '') => `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>` : ''}${inner}</w:p>`

function drawing(figure, id, rid, alt) {
  const maxW = 5760000 // 6 inci dalam EMU
  let cx = figure.width * 9525
  let cy = figure.height * 9525
  const scale = Math.min(1, maxW / cx, 8200000 / cy)
  cx = Math.round(cx * scale)
  cy = Math.round(cy * scale)
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Gambar ${id}" descr="${xml(alt || '')}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${xml(figure.fileName)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const style = (id, name, size, extra = '', pExtra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${id === 'Normal' ? '' : '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'}<w:qFormat/><w:pPr>${pExtra || '<w:spacing w:after="120"/>'}</w:pPr><w:rPr>${extra}<w:sz w:val="${size}"/></w:rPr></w:style>`
const STYLES = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/></w:rPr></w:rPrDefault></w:docDefaults>${style('Normal', 'Normal', 22)}${style('Title', 'Title', 32, '<w:b/>', '<w:spacing w:after="240"/><w:jc w:val="center"/>')}${style('Heading1', 'heading 1', 28, '<w:b/>', '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/>')}${style('Heading2', 'heading 2', 24, '<w:b/>', '<w:keepNext/><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="1"/>')}${style('Heading3', 'heading 3', 22, '<w:b/><w:i/>', '<w:keepNext/><w:spacing w:before="160" w:after="80"/><w:outlineLvl w:val="2"/>')}${style('Caption', 'caption', 20, '<w:i/>')}${style('ListParagraph', 'List Paragraph', 22, '', '<w:spacing w:after="60"/>')}${style('Code', 'Code', 18, '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>', '<w:spacing w:after="0"/>')}</w:styles>`
const level = (fmt, text) => `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>`
const numbering = `${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0">${level('bullet', '•')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${level('decimal', '%1.')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`

// figures: [{ fileName, label, caption, altText, mime, width, height, data }]
function buildDocx({ project, version, references = [], figures = [], now = new Date() }) {
  const warnings = []
  const warn = (m) => { if (!warnings.includes(m)) warnings.push(m) }
  const source = version.format === 'latex' ? latexToMarkdown(version.source, warn) : version.source
  const blocks = toBlocks(source, warn)
  const cite = citer(references)
  const used = new Map()
  const body = []
  let drawingId = 0
  const addFigure = (f, alt) => {
    if (!used.has(f.fileName)) used.set(f.fileName, `rIdImg${used.size + 1}`)
    body.push(p(drawing(f, ++drawingId, used.get(f.fileName), f.altText || alt), null, '<w:jc w:val="center"/>'))
    if (f.caption) body.push(p(runs(`Gambar ${drawingId}. ${f.caption}`), 'Caption', '<w:jc w:val="center"/>'))
  }
  if (!blocks.some((b) => b.type === 'title')) body.push(p(runs(String(project.title || 'Tanpa judul')), 'Title'))
  for (const b of blocks) {
    if (b.type === 'title') body.push(p(runs(b.text), 'Title'))
    else if (b.type === 'heading') body.push(p(runs(cite.replace(b.text)), `Heading${b.level}`))
    else if (b.type === 'li') body.push(p(runs(cite.replace(b.text)), 'ListParagraph', `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${b.ordered ? 2 : 1}"/></w:numPr>`))
    else if (b.type === 'code') body.push(p(runs(b.text).replace(/<w:rPr>(?:(?!<w:rPr>).)*?<\/w:rPr>/g, ''), 'Code'))
    else if (b.type === 'table') {
      const cols = Math.max(...b.rows.map((r) => r.length))
      const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join('')
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders></w:tblPr><w:tblGrid>${'<w:gridCol/>'.repeat(cols)}</w:tblGrid>${b.rows.map((r) => `<w:tr>${Array.from({ length: cols }, (_, i) => `<w:tc>${p(runs(cite.replace(r[i] || '')))}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`, p(''))
    } else if (b.type === 'image') {
      const name = b.path.split(/[\\/]/).pop().toLowerCase()
      const f = figures.find((x) => x.fileName.toLowerCase() === name)
      if (f) addFigure(f, b.alt)
      else { body.push(p(runs(`[Gambar tidak disertakan: ${b.path}]`))); warn(`Gambar dirujuk tetapi belum diunggah ke tab Gambar: ${b.path}.`) }
    } else body.push(p(runs(cite.replace(b.text))))
  }
  const rest = figures.filter((f) => !used.has(f.fileName))
  if (rest.length) {
    body.push(p(runs('Gambar'), 'Heading1'))
    for (const f of rest) addFigure(f, f.label)
    warn(`${rest.length} gambar yang tidak dirujuk di naskah ditempatkan di bagian akhir.`)
  }
  if (cite.order.length) {
    body.push(p(runs('Daftar Pustaka'), 'Heading1'))
    cite.order.forEach((k, i) => body.push(p(`<w:r><w:t xml:space="preserve">${xml(entry(cite.verified.get(k), i + 1))}</w:t></w:r>`)))
  }
  if (cite.missing.size) warn(`Sitasi tanpa referensi terverifikasi ditandai di dokumen: ${[...cite.missing].slice(0, 10).join(', ')}.`)
  const unused = [...cite.verified.keys()].filter((k) => !cite.order.includes(k))
  if (unused.length) warn(`${unused.length} referensi terverifikasi tidak disitasi dan tidak masuk daftar pustaka.`)
  const excluded = buildBibtex(references).excluded.length
  if (excluded) warn(`${excluded} referensi belum terverifikasi tidak dimasukkan.`)
  if (/^#{1,6}[ \t]+(references?|daftar pustaka|referensi|bibliography)[ \t]*$/im.test(version.source) || /thebibliography/.test(version.source)) warn('Daftar pustaka yang Anda ketik di naskah tidak disalin; daftar pustaka dibuat dari referensi terverifikasi yang disitasi.')
  if (/\((?:[A-Z][^()\n]{1,80}), ?(19|20)\d{2}[a-z]?\)|\[\d{1,3}(\s*[,-]\s*\d{1,3})*\]/.test(version.source.split(/^#{1,6}[ \t]+(?:references?|daftar pustaka|referensi)/im)[0])) warn('Sitasi yang diketik sebagai nomor atau penulis-tahun dibiarkan apa adanya dan tidak dipetakan ke daftar pustaka.')
  warn('Periksa tata letak di Word. Dokumen ini tidak memakai template jurnal.')

  const section = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>'
  const document = `${HEAD}<w:document ${NS}><w:body>${body.join('')}${section}</w:body></w:document>`
  const media = [...used].map(([fileName, rid]) => ({ rid, fileName, figure: figures.find((f) => f.fileName === fileName) }))
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`
  const relsXml = (inner) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`
  const types = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`
  const files = [
    { name: '[Content_Types].xml', data: types },
    { name: '_rels/.rels', data: relsXml(rel('rId1', 'officeDocument', 'word/document.xml')) },
    { name: 'word/document.xml', data: document },
    { name: 'word/styles.xml', data: STYLES },
    { name: 'word/numbering.xml', data: numbering },
    { name: 'word/_rels/document.xml.rels', data: relsXml(rel('rId1', 'styles', 'styles.xml') + rel('rId2', 'numbering', 'numbering.xml') + media.map((m) => rel(m.rid, 'image', `media/${m.fileName}`)).join('')) },
    ...media.map((m) => ({ name: `word/media/${m.fileName}`, data: m.figure.data }))
  ]
  return { docx: createZip(files, now), warnings, references: cite.order.length }
}

module.exports = { buildDocx }
