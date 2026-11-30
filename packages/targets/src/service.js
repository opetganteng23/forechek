'use strict'
const { AppError } = require('@publication-prepare/core')
const { validateValue, describeRule, sameRule, toProfile, SINGLETON, TYPE_LABELS } = require('./rules')
const { extractWithAi, estimateTokens, MAX_GUIDELINE_CHARS } = require('./ai')

const MAX_SOURCES = 5
const MAX_RULES = 120
const CLAIM_MS = 5 * 60 * 1000
const ACTIONS = ['confirm', 'unconfirm', 'edit', 'delete']

const bad = (message, code) => new AppError('VALIDATION_ERROR', message, code ? { details: { code } } : {})
const notFound = () => new AppError('NOT_FOUND', 'Data tidak ditemukan')

// Nama hanya untuk tampilan: tanpa komponen jalur dan karakter kontrol.
const safeName = (raw, fallback) => String(raw || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) || fallback

// Layanan target dari berkas pengguna. Semua penyimpanan diinjeksi dan SELALU difilter userId + projectId.
//   sources  : insert, list, count, get, remove, update, claim(userId, projectId, id, staleBefore) -> boolean
//   ruleSets : get -> {version, rules}|null, save(userId, projectId, expectedVersion, rules) -> boolean (CAS)
//   projects : get(userId, projectId) -> {status, targetMode}  (melempar NOT_FOUND bila bukan milik pengguna)
//   ai       : () -> {provider, model}|null    billing : {preflight, record}
//   parseTemplate(buffer, {filename}) -> {files, rules, warnings}
function createTargetService({ sources, ruleSets, projects, ai, billing, parseTemplate, newId, now = () => new Date() }) {
  async function owned(userId, projectId, { write = false } = {}) {
    const p = await projects.get(userId, projectId)
    if (write && p.status !== 'active') throw new AppError('CONFLICT', 'Paper diarsipkan. Pulihkan sebelum mengubah target.')
    return p
  }
  const current = async (userId, projectId) => (await ruleSets.get(userId, projectId)) || { version: 0, rules: [] }

  // Perubahan optimistik: ulang bila versi berubah di antara baca dan tulis.
  async function mutate(userId, projectId, fn) {
    for (let i = 0; i < 6; i++) {
      const cur = await current(userId, projectId)
      const next = await fn(cur.rules)
      if (next === null) return cur
      if (await ruleSets.save(userId, projectId, cur.version, next)) return { version: cur.version + 1, rules: next }
    }
    throw new AppError('VERSION_CONFLICT', 'Aturan sedang diubah. Muat ulang lalu coba lagi.')
  }

  // Aturan baru selalu belum dikonfirmasi. Usulan lama yang belum dikonfirmasi dari sumber yang sama diganti.
  function merge(existing, incoming, sourceId) {
    const keep = existing.filter((r) => r.sourceId !== sourceId || r.status === 'confirmed')
    for (const r of incoming) {
      if (keep.length >= MAX_RULES) break
      if (keep.some((k) => sameRule(k, r))) continue
      keep.push({ id: String(newId()), type: r.type, value: r.value, evidence: r.evidence, confidence: r.confidence, origin: r.origin, sourceId, status: 'unconfirmed', edited: false })
    }
    return keep
  }

  const sourceView = (s) => ({ id: String(s.id), kind: s.kind, name: s.name, chars: s.chars, createdAt: s.createdAt, warnings: s.warnings || [], extraction: s.extraction || null, files: (s.fileNames || []) })
  const ruleView = (r) => ({ ...r, label: TYPE_LABELS[r.type], text: describeRule(r) })

  async function overview(userId, projectId) {
    const p = await owned(userId, projectId)
    const [list, set] = await Promise.all([sources.list(userId, projectId), current(userId, projectId)])
    return { mode: p.targetMode === 'custom' ? 'custom' : 'venue', version: set.version, rules: set.rules.map(ruleView), sources: list.map(sourceView), aiAvailable: Boolean(ai && ai()), confirmed: set.rules.filter((r) => r.status === 'confirmed').length }
  }

  async function room(userId, projectId) {
    if ((await sources.count(userId, projectId)) >= MAX_SOURCES) throw new AppError('CONFLICT', `Paling banyak ${MAX_SOURCES} berkas atau teks per paper. Hapus salah satu.`, { details: { code: 'TOO_MANY_SOURCES' } })
  }

  async function addGuideline(userId, projectId, { text, name } = {}) {
    await owned(userId, projectId, { write: true })
    if (typeof text !== 'string') throw bad('Teks pedoman wajib diisi')
    const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    if (clean.trim().length < 40) throw bad('Teks pedoman terlalu pendek (minimal 40 karakter)', 'EMPTY')
    if (clean.length > MAX_GUIDELINE_CHARS) throw new AppError('PAYLOAD_TOO_LARGE', `Teks pedoman maksimal ${MAX_GUIDELINE_CHARS.toLocaleString('id-ID')} karakter`)
    await room(userId, projectId)
    const s = await sources.insert({ userId, projectId, kind: 'guideline', name: safeName(name, 'Pedoman penulis'), text: clean, chars: clean.length })
    return sourceView(s)
  }

  async function addTemplate(userId, projectId, buffer, filename) {
    await owned(userId, projectId, { write: true })
    await room(userId, projectId)
    const name = safeName(filename, '')
    if (!name) throw bad('Nama berkas wajib dikirim', 'TYPE_REJECTED')
    const out = await parseTemplate(buffer, { filename: name })
    const chars = out.files.reduce((n, f) => n + f.text.length, 0)
    const s = await sources.insert({ userId, projectId, kind: 'latex', name, files: out.files, fileNames: out.files.map((f) => f.name), chars, warnings: out.warnings })
    const id = String(s.id)
    await mutate(userId, projectId, async (rules) => ((await sources.get(userId, projectId, id)) ? merge(rules, out.rules, id) : null))
    return { ...sourceView(s), proposed: out.rules.length }
  }

  async function extract(userId, projectId, sourceId) {
    await owned(userId, projectId, { write: true })
    const source = await sources.get(userId, projectId, sourceId)
    if (!source) throw notFound()
    if (source.kind !== 'guideline') throw bad('Ekstraksi AI hanya untuk teks pedoman')
    const model = ai ? ai() : null
    if (!model) throw new AppError('PROVIDER_NOT_CONFIGURED', 'Layanan AI belum dikonfigurasi. Anda tetap dapat memakai template LaTeX atau venue bawaan.')
    if (!(await sources.claim(userId, projectId, sourceId, new Date(now() - CLAIM_MS)))) throw new AppError('REQUEST_IN_PROGRESS', 'Teks ini sedang diproses. Tunggu sebentar.')
    const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
    const runId = newId()
    const record = (status, errorCode) => billing && billing.record({ userId, projectId, runId, status, usage, provider: model.provider.name, model: model.model, errorCode })
    try {
      if (billing) await billing.preflight(userId, estimateTokens(source.text))
      let out
      try {
        out = await extractWithAi({ provider: model.provider, model: model.model, text: source.text, usageSink: usage })
      } catch (err) {
        await record('failed', 'PROVIDER_ERROR')
        throw new AppError('PROVIDER_ERROR', 'Penyedia AI sedang mengalami gangguan. Coba lagi nanti.', { details: { code: err && err.code ? String(err.code) : 'PROVIDER_ERROR' } })
      }
      await record('completed')
      if (!out.ok) {
        await sources.update(userId, projectId, sourceId, { extraction: { status: 'failed', at: now(), kept: 0, dropped: 0 } })
        throw new AppError('PROVIDER_ERROR', 'Keluaran AI tidak dapat dibaca. Tidak ada aturan yang ditambahkan.', { details: { code: 'TARGET_OUTPUT_INVALID' } })
      }
      const dropped = Object.values(out.dropped).reduce((a, b) => a + b, 0)
      await owned(userId, projectId, { write: true })
      // sumber yang dihapus saat AI bekerja tidak boleh menghidupkan kembali aturannya
      await mutate(userId, projectId, async (rules) => ((await sources.get(userId, projectId, sourceId)) ? merge(rules, out.rules, sourceId) : null))
      await sources.update(userId, projectId, sourceId, { extraction: { status: 'done', at: now(), kept: out.rules.length, dropped } })
      return { kept: out.rules.length, dropped, reasons: out.dropped }
    } finally {
      await sources.update(userId, projectId, sourceId, { claimedAt: null })
    }
  }

  async function removeSource(userId, projectId, sourceId) {
    await owned(userId, projectId)
    if (!(await sources.remove(userId, projectId, sourceId))) throw notFound()
    await mutate(userId, projectId, (rules) => rules.filter((r) => r.sourceId !== sourceId)) // versi selalu naik
    return { deleted: true }
  }

  async function changeRule(userId, projectId, { version, ruleId, action, value } = {}) {
    await owned(userId, projectId, { write: true })
    if (!Number.isInteger(version) || typeof ruleId !== 'string' || !ACTIONS.includes(action)) throw bad('Perubahan aturan tidak valid')
    const cur = await current(userId, projectId)
    if (cur.version !== version) throw new AppError('VERSION_CONFLICT', 'Aturan sudah berubah. Muat ulang lalu coba lagi.')
    const rule = cur.rules.find((r) => r.id === ruleId)
    if (!rule) throw notFound()
    let next
    if (action === 'delete') next = cur.rules.filter((r) => r.id !== ruleId)
    else {
      let patch = { status: action === 'unconfirm' ? 'unconfirmed' : 'confirmed' }
      if (action === 'edit') {
        const clean = validateValue(rule.type, value)
        if (!clean) throw bad('Nilai aturan tidak valid', 'RULE_INVALID')
        patch = { ...patch, value: clean, edited: true }
      }
      // jenis tunggal: hanya satu yang berlaku pada satu waktu
      const exclusive = patch.status === 'confirmed' && SINGLETON.includes(rule.type)
      next = cur.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : exclusive && r.type === rule.type ? { ...r, status: 'unconfirmed' } : r))
    }
    if (!(await ruleSets.save(userId, projectId, version, next))) throw new AppError('VERSION_CONFLICT', 'Aturan sudah berubah. Muat ulang lalu coba lagi.')
    return overview(userId, projectId)
  }

  // Profil dari aturan TERKONFIRMASI saja; null bila belum ada satu pun.
  async function confirmedProfile(userId, projectId) {
    const set = await current(userId, projectId)
    if (!set.rules.some((r) => r.status === 'confirmed')) return null
    return { profile: toProfile(set.rules, set.version), version: set.version }
  }

  return { overview, addGuideline, addTemplate, extract, removeSource, changeRule, confirmedProfile }
}

module.exports = { createTargetService, MAX_SOURCES, MAX_RULES }
