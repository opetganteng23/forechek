'use strict'
const { extractCitations, sanitizeCitations } = require('@publication-prepare/literature')

// Penjaga draf: kalimat buatan model yang memuat hal yang TIDAK ada pada jawaban penulis dibuang dan dilaporkan.
// Diperiksa: angka dan kata bilangan, istilah berhuruf kapital (nama, singkatan), sitasi, dan klaim hasil.
// Batasnya jujur: parafrase yang menambah makna tanpa penanda tersebut tidak terdeteksi, karena itu draf wajib diperiksa penulis.
const NUMBER_WORDS = ['dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas', 'seratus', 'seribu', 'sejuta', 'semiliar', 'lusin', 'puluh', 'puluhan', 'belas', 'ratus', 'ratusan', 'ribu', 'ribuan', 'juta', 'jutaan', 'miliar', 'persen', 'separuh', 'setengah', 'seperempat', 'dwi', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'billion', 'billions', 'dozen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'hundreds', 'thousand', 'thousands', 'million', 'millions', 'percent', 'percentage', 'half', 'twice', 'double', 'triple', 'quarter', 'dozens']
const CLAIMS = ['signifikan', 'significan', 'terbukti', 'membuktikan', 'proves', 'proven', 'outperform', 'mengungguli', 'unggul', 'superior', 'meningkat', 'peningkatan', 'menurun', 'penurunan', 'improv', 'increas', 'decreas', 'reduc', 'mengurangi', 'akurat', 'accura', 'efektif', 'effective', 'efisien', 'efficien', 'terbaik', 'best', 'pertama kali', 'first time', 'novel', 'state of the art', 'state-of-the-art', 'optimal', 'robust']

const lower = (s) => s.toLowerCase()
const norm = (s) => lower(String(s)).replace(/\s+/g, ' ')
const numbersIn = (s) => (s.match(/\d+(?:[.,]\d+)*/g) || []).map((n) => n.replace(/,/g, '.'))
const wordsIn = (s) => lower(s).match(/\p{L}+/gu) || []

// Kalimat dipisah pada tanda akhir yang diikuti huruf kapital, angka, atau pembuka; singkatan umum tidak memotong.
function sentences(paragraph) {
  const parts = paragraph.split(/(?<=[.!?])\s+(?=[\p{Lu}\d"“(\[\\])/u)
  const out = []
  for (const p of parts) {
    if (out.length && /\b(al|dll|dsb|dkk|e\.g|i\.e|vs|Fig|Tab|Dr|Prof|No)\.$/i.test(out[out.length - 1])) out[out.length - 1] += ` ${p}`
    else out.push(p)
  }
  return out.map((s) => s.trim()).filter(Boolean)
}

function reasonToDrop(sentence, src) {
  const citations = extractCitations(sentence)
  for (const c of citations) if (!src.text.includes(norm(c.raw))) return { code: 'CITATION', detail: c.raw }
  // sitasi dikeluarkan dulu agar tahun dan nama di dalamnya tidak dinilai dua kali
  let rest = ''
  let at = 0
  for (const c of citations) { rest += `${sentence.slice(at, c.start)} `; at = c.end }
  rest += sentence.slice(at)
  const number = numbersIn(rest).find((n) => !src.numbers.has(n))
  if (number) return { code: 'NUMBER', detail: number }
  const word = wordsIn(rest).find((w) => NUMBER_WORDS.includes(w) && !src.words.has(w))
  if (word) return { code: 'NUMBER', detail: word }
  // istilah berhuruf kapital: singkatan di mana saja, kata berawalan kapital selain di awal kalimat
  const tokens = [...rest.matchAll(/[\p{L}][\p{L}\p{N}-]*/gu)]
  for (const [i, m] of tokens.entries()) {
    const t = m[0]
    const acronym = /\p{Lu}.*\p{Lu}/u.test(t) || /\p{Ll}\p{Lu}/u.test(t)
    const proper = i > 0 && /^\p{Lu}/u.test(t) && t !== 'I'
    if ((acronym || proper) && !src.words.has(lower(t)) && !t.split('-').every((x) => src.words.has(lower(x)))) return { code: 'TERM', detail: t }
  }
  const s = norm(rest)
  const claim = CLAIMS.find((c) => s.includes(c) && !src.text.includes(c))
  if (claim) return { code: 'CLAIM', detail: claim }
  return null
}

// draft: teks model; material: gabungan jawaban penulis; references: referensi proyek
function guardDraft(draft, material, references = []) {
  const src = { text: norm(material), numbers: new Set(numbersIn(material)), words: new Set(wordsIn(material)) }
  const removed = []
  const paragraphs = []
  const cleaned = String(draft).replace(/\r\n?/g, '\n').split('\n').filter((l) => !/^\s*(#{1,6}\s|```|\\(sub)*section|\\(begin|end)\{document\})/.test(l)).join('\n')
  for (const p of cleaned.split(/\n\s*\n/)) {
    const keep = []
    for (const s of sentences(p.replace(/\s+/g, ' ').trim())) {
      const why = reasonToDrop(s, src)
      if (why) removed.push({ sentence: s.slice(0, 400), ...why })
      else keep.push(s)
    }
    if (keep.length) paragraphs.push(keep.join(' '))
  }
  // penyaring sitasi proyek tetap berlaku: sitasi tanpa referensi terverifikasi diganti penanda
  const safe = sanitizeCitations(paragraphs.join('\n\n'), references)
  return { text: safe.text.trim(), removed: removed.slice(0, 60), citationFlags: safe.flags.map((f) => ({ type: f.type, detail: f.detail })) }
}

module.exports = { guardDraft, sentences }
