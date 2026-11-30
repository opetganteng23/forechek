'use strict'
const { classifyHeading } = require('@publication-prepare/manuscript')
const { SECTION_KEYS, DECLARATIONS } = require('@publication-prepare/venues')

// Aturan target dari berkas pengguna: himpunan jenis TERTUTUP dengan skema ketat (D17-02).
const STYLES = ['ieee', 'apa', 'vancouver', 'custom']
const POLICIES = ['single_blind', 'double_blind', 'open']
const MAX_TEXT = 300

const str = (v, max = MAX_TEXT) => {
  if (typeof v !== 'string') return null
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s && s.length <= max ? s : null
}
const int = (v, max) => (Number.isInteger(v) && v >= 1 && v <= max ? v : null)
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const only = (v, keys) => Object.keys(v).every((k) => keys.includes(k))

function range(v, maxValue) {
  if (!only(v, ['min', 'max'])) return null
  const out = {}
  for (const k of ['min', 'max']) {
    if (v[k] === undefined || v[k] === null) continue
    const n = int(v[k], maxValue)
    if (n === null) return null
    out[k] = n
  }
  if (out.min === undefined && out.max === undefined) return null
  if (out.min !== undefined && out.max !== undefined && out.min > out.max) return null
  return out
}

// Kunci bagian SELALU diturunkan server dari nama (tidak pernah dipercaya dari masukan).
function sectionKey(name) {
  const key = classifyHeading(name)
  return key && SECTION_KEYS.includes(key) ? key : null
}

const TYPES = {
  required_section: { label: 'Bagian wajib', clean: (v) => { const name = only(v, ['name', 'key']) && str(v.name, 80); return name ? { name, key: sectionKey(name) } : null } },
  section_order: { label: 'Urutan bagian', clean: (v) => { if (!only(v, ['names', 'order']) || !Array.isArray(v.names) || v.names.length < 2 || v.names.length > 20) return null; const names = v.names.map((n) => str(n, 80)); if (names.some((n) => !n)) return null; const order = [...new Set(names.map(sectionKey).filter(Boolean))]; return order.length >= 2 ? { names, order } : null } },
  abstract_words: { label: 'Panjang abstrak', clean: (v) => range(v, 2000) },
  keywords_count: { label: 'Jumlah kata kunci', clean: (v) => range(v, 30) },
  words_total: { label: 'Jumlah kata naskah', clean: (v) => range(v, 200000) },
  pages_max: { label: 'Batas halaman', clean: (v) => { const max = only(v, ['max']) && int(v.max, 500); return max ? { max } : null } },
  citation_style: { label: 'Gaya sitasi', clean: (v) => { if (!only(v, ['style', 'name']) || !STYLES.includes(v.style)) return null; if (v.style !== 'custom') return { style: v.style }; const name = str(v.name, 60); return name ? { style: 'custom', name } : null } },
  review_policy: { label: 'Kebijakan penelaahan', clean: (v) => (only(v, ['policy']) && POLICIES.includes(v.policy) ? { policy: v.policy } : null) },
  declaration: { label: 'Pernyataan wajib', clean: (v) => (only(v, ['kind']) && DECLARATIONS.includes(v.kind) ? { kind: v.kind } : null) },
  abstract_content: { label: 'Isi abstrak', clean: (v) => { const text = only(v, ['text']) && str(v.text); return text ? { text } : null } },
  ai_policy: { label: 'Kebijakan pemakaian AI', clean: (v) => { const text = only(v, ['text']) && str(v.text); return text ? { text } : null } },
  document_class: { label: 'Kelas dokumen LaTeX', clean: (v) => { const name = only(v, ['name', 'options']) && str(v.name, 60); const options = Array.isArray(v.options) ? v.options.map((o) => str(o, 60)) : []; return name && options.length <= 15 && options.every(Boolean) ? { name, options } : null } },
  package: { label: 'Paket LaTeX', clean: (v) => { const name = only(v, ['name']) && str(v.name, 60); return name ? { name } : null } },
  bib_style: { label: 'Gaya daftar pustaka LaTeX', clean: (v) => { const name = only(v, ['name']) && str(v.name, 60); return name ? { name } : null } }
}
const RULE_TYPES = Object.keys(TYPES)
const SINGLETON = ['section_order', 'abstract_words', 'keywords_count', 'words_total', 'pages_max', 'citation_style', 'review_policy', 'document_class', 'bib_style']

// type, value mentah -> value bersih atau null
function validateValue(type, value) {
  if (!Object.prototype.hasOwnProperty.call(TYPES, type) || !isObj(value)) return null
  return TYPES[type].clean(value)
}

const span = (v, unit) => (v.min !== undefined && v.max !== undefined ? `${v.min} sampai ${v.max} ${unit}` : v.max !== undefined ? `paling banyak ${v.max} ${unit}` : `paling sedikit ${v.min} ${unit}`)
const DECL = { ethics: 'etik', data_availability: 'ketersediaan data', funding: 'pendanaan', conflict_of_interest: 'konflik kepentingan', credit: 'kontribusi penulis', orcid: 'ORCID' }
const POLICY = { single_blind: 'penelaah anonim (single blind)', double_blind: 'penulis dan penelaah anonim (double blind)', open: 'penelaahan terbuka' }

// Kalimat bahasa biasa untuk tampilan dan laporan.
function describeRule({ type, value: v }) {
  switch (type) {
    case 'required_section': return `Wajib ada bagian "${v.name}"`
    case 'section_order': return `Urutan bagian: ${v.names.join(', ')}`
    case 'abstract_words': return `Abstrak ${span(v, 'kata')}`
    case 'keywords_count': return `Kata kunci ${span(v, 'buah')}`
    case 'words_total': return `Naskah ${span(v, 'kata')}`
    case 'pages_max': return `Naskah paling banyak ${v.max} halaman`
    case 'citation_style': return `Gaya sitasi ${v.style === 'custom' ? v.name : v.style.toUpperCase()}`
    case 'review_policy': return `Penelaahan: ${POLICY[v.policy]}`
    case 'declaration': return `Wajib memuat pernyataan ${DECL[v.kind]}`
    case 'abstract_content': return `Isi abstrak: ${v.text}`
    case 'ai_policy': return `Pemakaian AI: ${v.text}`
    case 'document_class': return `Kelas dokumen ${v.name}${v.options.length ? ` dengan opsi ${v.options.join(', ')}` : ''}`
    case 'package': return `Memakai paket ${v.name}`
    case 'bib_style': return `Gaya daftar pustaka ${v.name}`
    default: return ''
  }
}

const sameRule = (a, b) => a.type === b.type && JSON.stringify(a.value) === JSON.stringify(b.value)

// Aturan TERKONFIRMASI -> profil berbentuk venue untuk kesenjangan dan kesiapan. Aturan belum dikonfirmasi tidak pernah masuk.
function toProfile(rules, version) {
  const ok = rules.filter((r) => r.status === 'confirmed' && validateValue(r.type, r.value))
  const all = (t) => ok.filter((r) => r.type === t).map((r) => r.value)
  const one = (t) => all(t)[all(t).length - 1] || null
  const sections = all('required_section')
  const style = one('citation_style')
  const policy = one('review_policy')
  const ai = all('ai_policy')
  const pages = one('pages_max')
  return {
    slug: 'custom-target',
    name: 'Target dari berkas Anda',
    custom: true,
    version,
    kind: 'journal',
    publisher: 'berkas pengguna',
    status: 'active',
    verification: 'user_confirmed',
    checkedAt: null,
    rulesLabel: `aturan yang Anda konfirmasi (versi ${version})${sections.length ? '' : '; bagian wajib memakai aturan umum karena belum ada aturan bagian yang dikonfirmasi'}`,
    format: {
      requiredSections: [...new Set(sections.map((s) => s.key).filter(Boolean))],
      recommendedSections: [],
      abstractWords: one('abstract_words'),
      keywords: one('keywords_count'),
      words: one('words_total'),
      pages: pages ? { max: pages.max } : null
    },
    sectionNames: sections.filter((s) => !s.key).map((s) => s.name),
    sectionOrder: one('section_order')?.order || [],
    references: { style: style ? style.style : 'custom' },
    requiredDeclarations: [...new Set(all('declaration').map((d) => d.kind))],
    reviewPolicy: policy ? policy.policy : 'unknown',
    aiPolicy: { summary: ai.map((a) => a.text).join(' ') || 'Tidak ada aturan pemakaian AI yang dikonfirmasi.' },
    rubric: { weights: {} },
    confirmedRules: ok.map((r) => ({ id: r.id, type: r.type, text: describeRule(r), edited: Boolean(r.edited) }))
  }
}

const customFreshness = () => ({ state: 'user_confirmed', trustworthy: false, reasons: ['Target berasal dari berkas Anda; Forechek tidak memverifikasi aturannya terhadap sumber resmi.'] })

module.exports = { RULE_TYPES, SINGLETON, TYPE_LABELS: Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, t.label])), validateValue, describeRule, sameRule, toProfile, customFreshness, sectionKey }
