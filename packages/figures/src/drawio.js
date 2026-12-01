'use strict'
const { AppError } = require('@publication-prepare/core')
const { stripXmlComments } = require('@publication-prepare/importer/src/xml')
const { diagramProblem, MAX_DIAGRAM_CHARS, MAX_DIAGRAM_LINES } = require('./diagram')

// draw.io adalah XML tak tepercaya: aturan DTD dan entitas sama dengan impor Word; tanpa pengurai XML umum, tanpa entitas
// kustom, tanpa isi terkompresi, tanpa pengambilan apa pun. Hanya kotak, label, dan garis yang diambil.
const LIMITS = Object.freeze({ bytes: 1024 * 1024, nodes: 100, edges: 150, label: 80 })
const reject = (code, message) => new AppError('VALIDATION_ERROR', message, { details: { code } })
const DTD_RE = /<\0*!\0*(?:D\0*O\0*C\0*T\0*Y\0*P\0*E|E\0*N\0*T\0*I\0*T\0*Y)/i

// Satu elemen utuh: nilai atribut berkutip dicocokkan sebagai satu kesatuan (pola linear).
const TAG = /<(mxCell|object|UserObject)((?:\s+[^\s=/<>"']+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g
const OPEN = /<(?:mxCell|object|UserObject)(?=[\s/>])/g
const ATTR = /(?<![^\s=/<>"'])([^\s=/<>"']+)\s*=\s*("[^"]*"|'[^']*')/g

const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|lt|gt|amp|quot|apos|nbsp);/gi, (m, e) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()]
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '
})
// Label draw.io boleh memuat HTML: tag dibuang, lalu karakter yang bermakna bagi Mermaid dibersihkan.
const cleanLabel = (raw) => decode(String(raw || ''))
  .replace(/<br\s*\/?>/gi, ' ').replace(/<[^<>]{0,500}>/g, '')
  .replace(/[\u0000-\u001f\u007f[\]{}()|<>"`;#$%@\\]/g, ' ')
  .replace(/:(?=\S)/g, ': ').replace(/-{2,}|={2,}/g, '-')
  .replace(/\b(href|callback)\b/gi, ' ').replace(/\burl\b/gi, 'URL ')
  .replace(/\s+/g, ' ').trim().slice(0, LIMITS.label)

function drawioToMermaid(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw reject('EMPTY', 'Berkas kosong')
  if (buffer.length > LIMITS.bytes) throw new AppError('PAYLOAD_TOO_LARGE', 'Berkas draw.io maksimal 1 MB')
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '')
  if (text.includes('\u0000') || buffer[0] === 0xff || buffer[0] === 0xfe) throw reject('XML_ENCODING', 'Berkas memuat XML dengan pengodean yang tidak didukung')
  if (DTD_RE.test(buffer.toString('latin1'))) throw reject('XML_DTD', 'Berkas memuat deklarasi XML yang tidak diizinkan')
  const xml = stripXmlComments(text)
  if (xml.includes('<![CDATA[') || xml.includes('<!--')) throw reject('XML_MALFORMED', 'Berkas memuat struktur XML yang tidak dapat diperiksa')
  if (!/<(mxfile|mxGraphModel)[\s>]/.test(xml)) throw reject('NOT_DRAWIO', 'Berkas bukan diagram draw.io')
  if (!/<mxGraphModel[\s>]/.test(xml)) throw reject('DRAWIO_COMPRESSED', 'Isi diagram terkompresi. Di draw.io, simpan ulang tanpa kompresi (File, Properties, matikan Compressed).')
  // hanya halaman pertama
  const end = xml.indexOf('</mxGraphModel>')
  const page = end < 0 ? xml : xml.slice(0, end)

  const cells = []
  let wrapper = null
  let parsed = 0
  for (const m of page.matchAll(TAG)) {
    parsed++
    if (parsed > 5000) throw reject('DRAWIO_TOO_LARGE', 'Diagram terlalu besar')
    const a = Object.create(null)
    for (const x of m[2].matchAll(ATTR)) a[x[1]] = x[2].slice(1, -1)
    if (m[1] !== 'mxCell') { wrapper = a; continue }
    if (wrapper) { a.id = wrapper.id; a.value = wrapper.label; wrapper = null }
    cells.push(a)
  }
  if (parsed !== (page.match(OPEN) || []).length) throw reject('XML_MALFORMED', 'Berkas memuat elemen yang tidak dapat diperiksa')

  const nodes = new Map()
  const warnings = []
  for (const c of cells) {
    if (c.vertex !== '1' || !c.id) continue
    if (/(^|;)edgeLabel(;|$)/.test(c.style || '')) continue
    if (nodes.size >= LIMITS.nodes) { warnings.push(`Hanya ${LIMITS.nodes} kotak pertama yang diambil.`); break }
    const shape = /rhombus/.test(c.style || '') ? 'decision' : /ellipse|rounded=1/.test(c.style || '') ? 'round' : 'box'
    nodes.set(c.id, { name: `n${nodes.size + 1}`, label: cleanLabel(c.value) || `Kotak ${nodes.size + 1}`, shape })
  }
  if (!nodes.size) throw reject('DRAWIO_EMPTY', 'Diagram tidak memuat kotak yang dapat diambil')
  const edges = []
  let dangling = 0
  for (const c of cells) {
    if (c.edge !== '1') continue
    const from = nodes.get(c.source)
    const to = nodes.get(c.target)
    if (!from || !to) { dangling++; continue }
    if (edges.length >= LIMITS.edges) { warnings.push(`Hanya ${LIMITS.edges} garis pertama yang diambil.`); break }
    edges.push({ from: from.name, to: to.name, label: cleanLabel(c.value) })
  }
  if (dangling) warnings.push(`${dangling} garis tanpa ujung yang lengkap dilewati.`)
  warnings.push('Hanya kotak, label, dan hubungan yang diambil. Tata letak, warna, dan gambar tidak dibawa.')
  const draw = (n) => (n.shape === 'decision' ? `{${n.label}}` : n.shape === 'round' ? `(${n.label})` : `[${n.label}]`)
  // Hasil harus muat dalam batas diagram: kotak lebih dulu, lalu garis selama kedua ujungnya masuk.
  const lines = ['flowchart TD']
  let chars = lines[0].length
  const fits = (line) => { if (lines.length >= MAX_DIAGRAM_LINES || chars + 1 + line.length > MAX_DIAGRAM_CHARS) return false; lines.push(line); chars += 1 + line.length; return true }
  const kept = new Set()
  for (const n of nodes.values()) { if (!fits(`  ${n.name}${draw(n)}`)) break; kept.add(n.name) }
  let used = 0
  for (const e of edges) if (kept.has(e.from) && kept.has(e.to) && fits(`  ${e.from} --o${e.label ? `|${e.label}|` : ''} ${e.to}`)) used++
  if (kept.size < nodes.size || used < edges.length) warnings.push(`Diagram terlalu besar: ${kept.size} dari ${nodes.size} kotak dan ${used} dari ${edges.length} garis diambil.`)
  const source = lines.join('\n')
  const problem = diagramProblem(source)
  if (problem) throw reject('DIAGRAM_INVALID', `Diagram hasil impor tidak dapat dipakai. ${problem}`)
  return { source, nodes: kept.size, edges: used, warnings }
}

// Arah hubungan pada hasil impor ditandai ujung lingkaran ("--o"): teks yang tampil tidak memuat tanda panah (D17-10).
// ---------- flowchart Mermaid (subset) ke draw.io ----------
const NODE = /^([A-Za-z0-9_]{1,40})\s*(\(\[[^\]\n]{0,200}\]\)|\[\[[^\]\n]{0,200}\]\]|\(\([^)\n]{0,200}\)\)|\[[^\]\n]{0,200}\]|\([^)\n]{0,200}\)|\{[^}\n]{0,200}\})?/
const LINK = /^\s*(?:(--?>|--o|---|==>|-\.->|-\.-)(?:\s*\|([^|\n]{0,200})\|)?|--\s+([^-\n|\s](?:[^-\n|]{0,198}?[^-\n|\s])?)\s+(-->|--o|---))\s*/
const esc = (s) => String(s).replace(/[\u0000-\u001f]/g, ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function mermaidToDrawio(source) {
  const problem = diagramProblem(source)
  if (problem) throw reject('DIAGRAM_INVALID', problem)
  const lines = source.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('%%'))
  const head = /^(?:flowchart|graph)\b\s*(?:(TD|TB|BT|LR|RL)\s*)?;?$/.exec(lines[0])
  if (!head) throw reject('DRAWIO_UNSUPPORTED', 'Hanya diagram flowchart yang dapat diekspor ke draw.io')
  const horizontal = head[1] === 'LR' || head[1] === 'RL'
  const nodes = new Map()
  const edges = []
  const skipped = []
  const add = (id, shape) => {
    const n = nodes.get(id) || { id, label: id, shape: 'box', order: nodes.size }
    if (shape) {
      n.shape = shape[0] === '{' ? 'decision' : shape[0] === '(' ? 'round' : 'box'
      n.label = shape.replace(/^[[({]+/, '').replace(/(?<![\])}])[\])}]+$/, '').replace(/^"|"$/g, '')
    }
    nodes.set(id, n)
    return n
  }
  for (const raw of lines.slice(1)) {
    let rest = raw.replace(/;$/, '')
    const first = NODE.exec(rest)
    if (!first || /^(subgraph|end|style|classDef|class|linkStyle|direction)\b/.test(rest)) { skipped.push(raw); continue }
    const found = []
    let from = first
    rest = rest.slice(first[0].length)
    let ok = true
    while (rest.trim()) {
      const link = LINK.exec(rest)
      const to = link && NODE.exec(rest.slice(link[0].length))
      if (!to) { ok = false; break }
      found.push({ from, to, label: (link[2] || link[3] || '').trim(), arrow: /[>o]$/.test(link[1] || link[4]) })
      from = to
      rest = rest.slice(link[0].length + to[0].length)
    }
    if (!ok) { skipped.push(raw); continue }
    add(first[1], first[2])
    for (const e of found) { add(e.from[1], e.from[2]); add(e.to[1], e.to[2]); edges.push({ from: e.from[1], to: e.to[1], label: e.label, arrow: e.arrow }) }
    if (nodes.size > LIMITS.nodes || edges.length > LIMITS.edges) throw reject('DRAWIO_TOO_LARGE', 'Diagram terlalu besar')
  }
  if (!nodes.size) throw reject('DRAWIO_EMPTY', 'Tidak ada kotak yang dapat diekspor')
  // tata letak sederhana berlapis: kedalaman dari akar (dibatasi agar siklus tidak berulang)
  const depth = new Map([...nodes.keys()].map((k) => [k, 0]))
  for (let pass = 0; pass < Math.min(nodes.size, 50); pass++) for (const e of edges) if (e.from !== e.to && depth.get(e.to) < depth.get(e.from) + 1 && depth.get(e.from) + 1 < nodes.size) depth.set(e.to, depth.get(e.from) + 1)
  const slot = new Map()
  const cells = [...nodes.values()].map((n) => {
    const d = depth.get(n.id)
    const i = slot.get(d) || 0
    slot.set(d, i + 1)
    const style = n.shape === 'decision' ? 'rhombus;whiteSpace=wrap;' : n.shape === 'round' ? 'rounded=1;whiteSpace=wrap;' : 'rounded=0;whiteSpace=wrap;'
    return `<mxCell id="n_${esc(n.id)}" value="${esc(n.label)}" style="${style}" vertex="1" parent="1"><mxGeometry x="${horizontal ? 40 + d * 220 : 40 + i * 200}" y="${horizontal ? 40 + i * 110 : 40 + d * 120}" width="160" height="60" as="geometry"/></mxCell>`
  })
  const lines2 = edges.map((e, i) => `<mxCell id="e_${i}" value="${esc(e.label)}" style="${e.arrow ? 'endArrow=classic;' : 'endArrow=none;'}" edge="1" parent="1" source="n_${esc(e.from)}" target="n_${esc(e.to)}"><mxGeometry relative="1" as="geometry"/></mxCell>`)
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<mxfile host="Forechek"><diagram name="Halaman 1" id="p1"><mxGraphModel grid="1" gridSize="10"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}${lines2.join('')}</root></mxGraphModel></diagram></mxfile>\n`
  return { xml, nodes: nodes.size, edges: edges.length, skipped: skipped.length }
}

module.exports = { drawioToMermaid, mermaidToDrawio, DRAWIO_LIMITS: LIMITS }
