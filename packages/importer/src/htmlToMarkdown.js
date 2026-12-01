'use strict'
// Pengubah HTML keluaran mammoth (kumpulan tag terbatas) ke blok terstruktur lalu Markdown. Satu lintasan, tanpa regex bertumpuk.

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
const decode = (s) => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (m, k) => {
  if (k[0] === '#') {
    const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
  }
  return ENT[k.toLowerCase()] ?? m
})

// Sama dengan html.split(/(<[^>]*>)/) tetapi linear untuk banyak "<" tanpa penutup.
function splitTags(html) {
  const out = []
  let from = 0
  for (;;) {
    const open = html.indexOf('<', from)
    const close = open < 0 ? -1 : html.indexOf('>', open)
    if (close < 0) break
    out.push(html.slice(from, open), html.slice(open, close + 1))
    from = close + 1
  }
  out.push(html.slice(from))
  return out
}

// HTML -> [{ type: 'heading'|'para'|'list'|'table', level, text, boldOnly, rows }]
function parseHtml(html) {
  const blocks = []
  const tokens = splitTags(html)
  let cur = null
  const lists = []
  let table = null
  let cell = null
  let boldDepth = 0
  const open = (type, extra = {}) => { cur = { type, text: '', plainChars: 0, boldChars: 0, ...extra } }
  const push = () => {
    if (cur && cur.text.trim()) blocks.push({ ...cur, text: cur.text.replace(/[ \t]+/g, ' ').trim(), boldOnly: cur.boldChars > 0 && cur.plainChars === 0 })
    cur = null
  }
  for (const t of tokens) {
    if (!t) continue
    if (t[0] !== '<') {
      const text = decode(t)
      if (cell) cell.text += text
      else {
        if (!cur) open('para')
        cur.text += text
        const n = text.replace(/\s/g, '').length
        if (boldDepth > 0) cur.boldChars += n
        else cur.plainChars += n
      }
      continue
    }
    const m = /^<\s*(\/)?\s*([a-zA-Z0-9]+)/.exec(t)
    if (!m) continue
    const close = Boolean(m[1])
    const tag = m[2].toLowerCase()
    if (/^h[1-6]$/.test(tag)) {
      if (!close) { push(); open('heading', { level: Number(tag[1]) }) } else push()
    } else if (tag === 'p') {
      if (cell) { if (!close && cell.text) cell.text += ' ' }
      else if (!close) { if (!(cur && cur.type === 'list')) { push(); open('para') } }
      else if (!(cur && cur.type === 'list')) push()
    } else if (tag === 'ul' || tag === 'ol') {
      if (!close) { push(); lists.push(tag) } else { push(); lists.pop() }
    } else if (tag === 'li') {
      if (!close) { push(); open('list', { level: lists.length, ordered: lists[lists.length - 1] === 'ol' }) } else push()
    } else if (tag === 'table') {
      if (!close) { push(); table = { rows: [] } } else { if (table && table.rows.length) blocks.push({ type: 'table', rows: table.rows }); table = null }
    } else if (tag === 'tr') {
      if (!close && table) table.rows.push([])
    } else if (tag === 'td' || tag === 'th') {
      if (!close) cell = { text: '' }
      else if (cell && table && table.rows.length) { table.rows[table.rows.length - 1].push(cell.text.replace(/\s+/g, ' ').trim()); cell = null }
    } else if (tag === 'strong' || tag === 'b') {
      boldDepth += close ? -1 : 1
      if (boldDepth < 0) boldDepth = 0
    } else if (tag === 'br') {
      if (cell) cell.text += ' '
      else if (cur) cur.text += '\n'
    }
  }
  push()
  return blocks
}

const KEYWORDS = /^(abstrak|abstract|kata kunci|keywords|pendahuluan|introduction|latar belakang|tinjauan pustaka|kajian pustaka|related work|literature review|metode|metodologi|metode penelitian|methods?|methodology|hasil|results?|hasil dan pembahasan|results? and discussion|pembahasan|discussion|kesimpulan|simpulan|penutup|conclusions?|ucapan terima kasih|acknowledge?ments?|daftar pustaka|referensi|references|bibliography)$/i
const NUMBERED = /^(?:(\d{1,2}(?:\.\d{1,2}){0,3})\.?|([IVX]{1,5})\.|BAB\s+([IVXLC]{1,6}|\d{1,2}))\s+(.{2,90})$/
const CHAPTER = /^BAB\s+([IVXLC]{1,6}|\d{1,2})\b/i

// Heuristik judul bila dokumen tidak memakai gaya Heading: baris pendek tebal, penomoran, "BAB I", atau nama bagian umum.
function headingLevelOf(b) {
  if (b.type !== 'para') return 0
  const t = b.text.trim()
  const words = t.split(/\s+/).length
  if (!t || words > 14 || t.length > 110 || /[.;:,]$/.test(t)) return 0
  if (CHAPTER.test(t)) return 2
  const n = NUMBERED.exec(t)
  if (n && (b.boldOnly || KEYWORDS.test(n[4].trim()))) return n[1] && n[1].includes('.') ? 3 : 2
  if (KEYWORDS.test(t.replace(/^\d+(\.\d+)*\.?\s+/, ''))) return 2
  if (b.boldOnly && words <= 10) return 2
  return 0
}

const escapeLine = (s) => s.replace(/^(\s*)([#>])/, '$1\\$2')

// blocks -> { markdown, headingSource: 'style'|'heuristic'|'none', title }
function toMarkdown(blocks) {
  let list = blocks
  const styled = list.some((b) => b.type === 'heading')
  let source = styled ? 'style' : 'none'
  // Judul: blok "title" (gaya Title) atau paragraf pendek pertama sebelum heading pertama.
  let title = null
  const titleIdx = list.findIndex((b) => b.type === 'heading' && b.isTitle)
  if (titleIdx >= 0) { title = list[titleIdx].text; list = list.filter((_, i) => i !== titleIdx) }
  else {
    const first = list.findIndex((b) => b.type !== 'table')
    const b = list[first]
    if (b && b.type === 'para' && b.text.split(/\s+/).length <= 30 && !headingLevelOf(b)) { title = b.text; list = list.filter((_, i) => i !== first) }
  }
  if (!styled) {
    let found = 0
    list = list.map((b) => {
      const level = headingLevelOf(b)
      if (!level) return b
      found++
      return { ...b, type: 'heading', level }
    })
    if (found) source = 'heuristic'
  }
  const levels = list.filter((b) => b.type === 'heading').map((b) => b.level)
  const shift = levels.length ? 2 - Math.min(...levels) : 0
  const out = []
  if (title) out.push(`# ${title.replace(/\n/g, ' ')}`)
  let prevList = false
  for (const b of list) {
    if (b.type === 'heading') {
      out.push(`${'#'.repeat(Math.min(6, Math.max(2, b.level + shift)))} ${b.text.replace(/\n/g, ' ')}`)
      prevList = false
    } else if (b.type === 'list') {
      const line = `${'  '.repeat(Math.max(0, (b.level || 1) - 1))}${b.ordered ? '1.' : '-'} ${b.text.replace(/\n/g, ' ')}`
      if (prevList) out[out.length - 1] += `\n${line}`
      else out.push(line)
      prevList = true
    } else if (b.type === 'table') {
      const cols = Math.max(...b.rows.map((r) => r.length), 1)
      const row = (r) => `| ${Array.from({ length: cols }, (_, i) => (r[i] || '').replace(/\|/g, '\\|')).join(' | ')} |`
      const [head, ...rest] = b.rows
      out.push([row(head), `|${' --- |'.repeat(cols)}`, ...rest.map(row)].join('\n'))
      prevList = false
    } else {
      out.push(b.text.split('\n').map(escapeLine).join('  \n'))
      prevList = false
    }
  }
  return { markdown: `${out.join('\n\n')}\n`, headingSource: source, title }
}

module.exports = { parseHtml, toMarkdown, headingLevelOf, decode }
