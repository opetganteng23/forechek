'use strict'
const { extractCitations } = require('@publication-prepare/literature')
const { splitEntries, parseEntry, findDuplicates, matchCitations } = require('./bibliography')
const { BASE_REQUIRED } = require('./checks')

// Analisis kesenjangan DETERMINISTIK (tanpa AI). Bantuan, bukan vonis. rules (opsional) berbentuk profil venue
// (format.requiredSections, abstractWords, keywords, words) atau hasil target dari berkas pengguna yang sudah dikonfirmasi.
const SECTION_LABEL = { abstract: 'Abstrak', introduction: 'Pendahuluan', related_work: 'Tinjauan pustaka', methodology: 'Metode', results: 'Hasil', discussion: 'Pembahasan', results_discussion: 'Hasil dan pembahasan', conclusion: 'Kesimpulan', acknowledgements: 'Ucapan terima kasih', declarations: 'Pernyataan', references: 'Daftar pustaka' }
const THIN = { abstract: 60, introduction: 150, methodology: 150, results: 150, results_discussion: 200, discussion: 100, conclusion: 50 }
const ORDER = ['abstract', 'introduction', 'related_work', 'methodology', 'results', 'results_discussion', 'discussion', 'conclusion', 'acknowledgements', 'declarations', 'references']
const ALIAS = { results: ['results', 'results_discussion'], discussion: ['discussion', 'results_discussion'], conclusion: ['conclusion'] }

const label = (k) => SECTION_LABEL[k] || k
const norm = (s) => String(s || '').toLowerCase().replace(/^\d+(\.\d+)*\.?\s*/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

function findSection(sections, key, name) {
  if (key) {
    const keys = ALIAS[key] || [key]
    const s = sections.find((x) => keys.includes(x.key))
    if (s) return s
    if (key === 'conclusion') return sections.find((x) => /conclu|kesimpulan|simpulan|penutup/i.test(x.heading))
  }
  if (name) return sections.find((x) => norm(x.heading) === norm(name) || norm(x.heading).includes(norm(name)))
  return null
}

const item = (id, group, title, status, detail, extra = {}) => ({ id, group, title, status, detail, ...extra })

function analyzeGaps({ source, parse, rules = null }) {
  const src = String(source).replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  const sections = parse.sections || []
  const items = []
  const fmt = (rules && rules.format) || {}
  const required = (fmt.requiredSections && fmt.requiredSections.length ? fmt.requiredSections : BASE_REQUIRED).map((k) => ({ key: k }))
  for (const n of (rules && rules.sectionNames) || []) required.push({ name: n })
  const rulesLabel = rules ? rules.rulesLabel || `aturan venue ${rules.name || rules.slug}` : 'aturan umum'

  // bagian wajib: hilang atau tipis
  for (const r of required) {
    const s = findSection(sections, r.key, r.name)
    const title = r.name || label(r.key)
    if (!s) items.push(item(`section.${r.key || norm(r.name)}`, 'bagian', title, 'fail', `Bagian "${title}" belum ditemukan.`, { section: r.key || null }))
    else {
      const min = r.key ? THIN[s.key] ?? THIN[r.key] : 80
      if (min && s.words < min && s.key !== 'references') items.push(item(`section.${r.key || norm(r.name)}`, 'bagian', title, 'warn', `Bagian "${s.heading}" masih tipis (${s.words} kata).`, { section: s.key, start: s.start }))
      else items.push(item(`section.${r.key || norm(r.name)}`, 'bagian', title, 'ok', `Ada (${s.words} kata).`, { section: s.key, start: s.start }))
    }
  }

  // urutan bagian
  const known = sections.filter((s) => s.key && ORDER.includes(s.key))
  const expected = rules && rules.sectionOrder && rules.sectionOrder.length ? rules.sectionOrder : ORDER
  const seq = known.map((s) => expected.indexOf(s.key)).filter((i) => i >= 0)
  const outOfOrder = seq.some((v, i) => i > 0 && v < seq[i - 1])
  items.push(item('order', 'bagian', 'Urutan bagian', outOfOrder ? 'warn' : 'ok', outOfOrder ? `Urutan bagian berbeda dari yang lazim: ${known.map((s) => s.heading).join(', ')}.` : 'Urutan bagian wajar.'))

  // abstrak dan kata kunci
  const aw = parse.stats ? parse.stats.abstractWords : 0
  const ar = fmt.abstractWords
  if (!aw) items.push(item('abstract.length', 'abstrak', 'Panjang abstrak', 'fail', 'Abstrak tidak terdeteksi.'))
  else if (ar) {
    const bad = (ar.min !== undefined && aw < ar.min) || (ar.max !== undefined && aw > ar.max)
    items.push(item('abstract.length', 'abstrak', 'Panjang abstrak', bad ? 'fail' : 'ok', `${aw} kata; batas ${ar.min ?? '-'} sampai ${ar.max ?? '-'}.`))
  } else items.push(item('abstract.length', 'abstrak', 'Panjang abstrak', aw < 100 || aw > 350 ? 'warn' : 'ok', `${aw} kata. Kisaran lazim 150 sampai 250.`))
  const kw = (parse.keywords || []).length
  const kr = fmt.keywords
  if (!kw) items.push(item('keywords', 'abstrak', 'Kata kunci', kr ? 'fail' : 'warn', 'Kata kunci tidak terdeteksi.'))
  else if (kr) items.push(item('keywords', 'abstrak', 'Kata kunci', (kr.min !== undefined && kw < kr.min) || (kr.max !== undefined && kw > kr.max) ? 'fail' : 'ok', `${kw} kata kunci; batas ${kr.min ?? '-'} sampai ${kr.max ?? '-'}.`))
  else items.push(item('keywords', 'abstrak', 'Kata kunci', kw < 3 || kw > 8 ? 'warn' : 'ok', `${kw} kata kunci. Lazim 3 sampai 6.`))
  if (fmt.words) {
    const w = parse.stats.words
    items.push(item('words', 'panjang', 'Jumlah kata naskah', (fmt.words.min !== undefined && w < fmt.words.min) || (fmt.words.max !== undefined && w > fmt.words.max) ? 'fail' : 'ok', `${w} kata; batas ${fmt.words.min ?? '-'} sampai ${fmt.words.max ?? '-'}.`))
  }

  // daftar pustaka dan sitasi
  const refSec = sections.find((s) => s.key === 'references')
  const refText = refSec ? src.slice(refSec.bodyStart, refSec.end) : ''
  const entries = splitEntries(refText).map(parseEntry)
  const body = refSec ? src.slice(0, refSec.start) + ' '.repeat(refSec.end - refSec.start) + src.slice(refSec.end) : src
  let cites = []
  let citeError = null
  try {
    cites = extractCitations(body).filter((c) => !(c.kind === 'numeric' && /[\w\])]/.test(body[c.start - 1] || '')))
  } catch (err) {
    citeError = err && err.message === 'TEXT_TOO_LONG' ? 'Naskah terlalu panjang untuk pemindaian sitasi otomatis.' : 'Pemindaian sitasi otomatis gagal.'
  }
  if (!refSec) items.push(item('bibliography', 'pustaka', 'Daftar pustaka', 'fail', 'Bagian daftar pustaka tidak ditemukan.'))
  else if (!entries.length) items.push(item('bibliography', 'pustaka', 'Daftar pustaka', 'warn', 'Entri daftar pustaka tidak terbaca (mungkin berkas .bib terpisah).'))
  else items.push(item('bibliography', 'pustaka', 'Daftar pustaka', entries.some((e) => !e.complete) ? 'warn' : 'ok', `${entries.length} entri terbaca; ${entries.filter((e) => !e.complete).length} kurang lengkap (DOI/judul/tahun).`))
  const dups = findDuplicates(entries)
  if (entries.length) items.push(item('bibliography.duplicates', 'pustaka', 'Entri ganda', dups.length ? 'warn' : 'ok', dups.length ? `${dups.length} entri tampak ganda: ${dups.slice(0, 5).map((d) => `nomor ${d.first + 1} dan ${d.second + 1}`).join(', ')}.` : 'Tidak ada entri ganda.'))
  let match = { missing: [], unused: [] }
  if (citeError) items.push(item('citations', 'sitasi', 'Sitasi dalam teks', 'info', citeError))
  else if (!cites.length) items.push(item('citations', 'sitasi', 'Sitasi dalam teks', 'warn', 'Tidak ada sitasi terdeteksi di teks.'))
  else if (entries.length) {
    match = matchCitations(cites, entries)
    items.push(item('citations.missing', 'sitasi', 'Sitasi tanpa entri pustaka', match.missing.length ? 'fail' : 'ok', match.missing.length ? `${match.missing.length} sitasi tidak punya padanan: ${[...new Set(match.missing.map((m) => m.detail))].slice(0, 6).join('; ')}.` : 'Semua sitasi punya padanan di daftar pustaka.'))
    items.push(item('citations.unused', 'sitasi', 'Pustaka yang tidak disitasi', match.unused.length ? 'warn' : 'ok', match.unused.length ? `${match.unused.length} entri tidak disitasi: ${match.unused.slice(0, 5).map((u) => u.title).join('; ')}.` : 'Semua entri disitasi.'))
  }

  const counts = { ok: 0, warn: 0, fail: 0, info: 0 }
  for (const i of items) counts[i.status]++
  return {
    label: 'Bantuan otomatis, bukan penilaian atau jaminan. Periksa sendiri sebelum memutuskan.',
    rulesLabel,
    rulesSource: rules ? rules.rulesSource || 'venue' : 'general',
    items,
    counts,
    bibliography: entries,
    missingCitations: match.missing,
    unusedEntries: match.unused
  }
}

module.exports = { analyzeGaps, SECTION_LABEL }
