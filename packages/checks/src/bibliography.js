'use strict'
// Pengurai daftar pustaka teks biasa (UPAYA TERBAIK, bukan kebenaran): DOI, judul, penulis, tahun. Hasilnya ditampilkan agar
// dapat dikoreksi pengguna sebelum diverifikasi. Semua regex berpagar panjang (tanpa kuantifier bertumpuk pada teks tak terbatas).
const MAX_ENTRIES = 300
const MAX_ENTRY_CHARS = 700

const clean = (s) => s.replace(/\s+/g, ' ').trim()
const DOI_RE = /\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]{1,180}/
const NUM_RE = /^\s*(?:\[(\d{1,3})\]|(\d{1,3})[.)])\s+/
const STARTS_ENTRY = /^\s*(?:\[\d{1,3}\]|\d{1,3}[.)]\s|[-*]\s|[A-ZÀ-ɏ][\p{L}'’-]{1,40},\s|[A-ZÀ-ɏ][\p{L}'’-]{1,40}\s+[A-Z]\.)/u

// Menggabungkan baris yang terbungkus menjadi entri. Baris yang tampak memulai entri baru memisahkan.
function splitEntries(text) {
  const lines = text.split('\n')
  const entries = []
  let cur = ''
  const flush = () => { if (clean(cur).length > 15) entries.push(clean(cur).slice(0, MAX_ENTRY_CHARS)); cur = '' }
  for (const raw of lines) {
    const line = raw.replace(/(?<!\s)\s+$/, '')
    if (!line.trim()) { flush(); continue }
    if (/^#{1,6}\s/.test(line)) { flush(); continue }
    if (cur && (STARTS_ENTRY.test(line) || /[.\]]\s*$/.test(cur) && /^\s*[A-Z\[]/.test(line))) flush()
    cur += `${cur ? ' ' : ''}${line.replace(/^\s*[-*]\s+/, '').trim()}`
    if (entries.length >= MAX_ENTRIES) break
  }
  flush()
  return entries.slice(0, MAX_ENTRIES)
}

function parseEntry(raw) {
  let s = clean(raw)
  const nm = NUM_RE.exec(s)
  const number = nm ? Number(nm[1] || nm[2]) : null
  if (nm) s = s.slice(nm[0].length)
  const doiM = DOI_RE.exec(s)
  const doi = doiM ? doiM[0].replace(/(?<![.,;:)\]])[.,;:)\]]+$/, '') : null
  const noDoi = s.replace(/https?:\/\/\S+/g, ' ').replace(DOI_RE, ' ').replace(/\bdoi:\s*/i, ' ')
  const yp = /\(((?:19|20)\d{2})[a-z]?\)/.exec(noDoi)
  const years = [...noDoi.matchAll(/\b((?:19|20)\d{2})\b/g)]
  const year = yp ? Number(yp[1]) : years.length ? Number(years[years.length - 1][1]) : null
  let authors = ''
  let title = ''
  const quoted = /["“]([^"”]{8,300})["”]/.exec(noDoi)
  if (quoted) {
    title = clean(quoted[1]).replace(/(?<![.,])[.,]+$/, '')
    authors = clean(noDoi.slice(0, quoted.index)).replace(/(?<![,.])[,.]+$/, '')
  } else if (yp) {
    authors = clean(noDoi.slice(0, yp.index)).replace(/(?<![,.])[,.]+$/, '')
    const rest = clean(noDoi.slice(yp.index + yp[0].length)).replace(/^[.,:\s]+/, '')
    title = rest.split(/\.\s+(?=[A-Z])|\.$/)[0].trim()
  } else {
    const parts = noDoi.split(/\.\s+(?=[A-ZÀ-ɏ"“])/).map(clean).filter(Boolean)
    if (parts.length >= 2) { authors = parts[0].replace(/(?<![,.])[,.]+$/, ''); title = parts[1].replace(/(?<![.,])[.,]+$/, '') }
    else title = parts[0] || ''
  }
  return { number, raw: clean(raw).slice(0, MAX_ENTRY_CHARS), doi, title: title.slice(0, 300), authors: authors.slice(0, 300), year, complete: Boolean((doi || title.length >= 10) && year) }
}

// Duplikat: DOI sama, atau judul ternormalisasi sama.
function findDuplicates(entries) {
  const seen = new Map()
  const out = []
  entries.forEach((e, i) => {
    const keys = []
    if (e.doi) keys.push(`d:${e.doi.toLowerCase()}`)
    const t = e.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
    if (t.length >= 20) keys.push(`t:${t}`)
    for (const k of keys) {
      if (seen.has(k)) { out.push({ first: seen.get(k), second: i }); break }
    }
    for (const k of keys) if (!seen.has(k)) seen.set(k, i)
  })
  return out
}

const familyOf = (authors) => (authors.match(/[\p{Lu}][\p{L}'’-]{1,40}/gu) || []).map((x) => x.toLowerCase())

// Pencocokan sitasi dalam teks terhadap entri daftar pustaka.
function matchCitations(citations, entries) {
  const missing = [] // sitasi tanpa entri
  const used = new Set()
  const numbers = new Map(entries.map((e, i) => [e.number ?? i + 1, i]))
  for (const c of citations) {
    if (c.kind === 'numeric') {
      for (const n of c.numbers) {
        const i = numbers.get(n)
        if (i === undefined) missing.push({ citation: c.raw, detail: `nomor ${n} tidak ada di daftar pustaka`, start: c.start })
        else used.add(i)
      }
    } else if (c.kind === 'authoryear') {
      for (const a of c.authorYear || []) {
        const fam = (a.families[0] || '').toLowerCase()
        const found = entries.map((e, i) => ({ e, i })).filter(({ e }) => e.year === a.year && familyOf(e.authors || e.raw).includes(fam))
        if (!found.length) missing.push({ citation: c.raw, detail: `${a.families.join(' dan ')} (${a.year}) tidak ditemukan di daftar pustaka`, start: c.start })
        else found.forEach(({ i }) => used.add(i))
      }
    }
  }
  const unused = entries.map((e, i) => ({ e, i })).filter(({ i }) => !used.has(i)).map(({ e, i }) => ({ index: i, number: e.number, title: e.title || e.raw.slice(0, 80) }))
  return { missing: missing.slice(0, 100), unused: unused.slice(0, 100) }
}

module.exports = { splitEntries, parseEntry, findDuplicates, matchCitations, MAX_ENTRIES }
