'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { AppError } = require('@publication-prepare/core')
const { createFakeProvider } = require('@publication-prepare/ai')
const { runChecks, buildReport, analyzeGaps } = require('@publication-prepare/checks')
const { parseManuscript } = require('@publication-prepare/manuscript')
const t = require('../index')

const code = async (fn) => { try { await fn(); return null } catch (e) { return e.details?.code || e.code } }
const GUIDE = 'The abstract must contain 150 to 250 words.\nEach paper must include a Limitations section.'
const OUTPUT = JSON.stringify({ rules: [{ type: 'abstract_words', value: { min: 150, max: 250 }, quote: 'The abstract must contain 150 to 250 words.', confidence: 'high' }, { type: 'required_section', value: { name: 'Limitations' }, quote: 'must include a Limitations section', confidence: 'medium' }] })

function setup({ output = OUTPUT, provider, quota = true, aiOff = false, onStream } = {}) {
  const db = { sources: [], sets: [], records: [] }
  let seq = 0
  const mine = (u, p) => (x) => x.userId === u && x.projectId === p
  const sources = {
    insert: async (d) => { const s = { ...d, id: `s${++seq}`, createdAt: new Date() }; db.sources.push(s); return s },
    list: async (u, p) => db.sources.filter(mine(u, p)),
    count: async (u, p) => db.sources.filter(mine(u, p)).length,
    get: async (u, p, id) => db.sources.filter(mine(u, p)).find((s) => s.id === id) || null,
    remove: async (u, p, id) => { const i = db.sources.findIndex((s) => mine(u, p)(s) && s.id === id); if (i < 0) return false; db.sources.splice(i, 1); return true },
    update: async (u, p, id, patch) => { const s = await sources.get(u, p, id); if (s) Object.assign(s, patch) },
    claim: async (u, p, id, stale) => { const s = await sources.get(u, p, id); if (!s || (s.claimedAt && s.claimedAt >= stale)) return false; s.claimedAt = new Date(); return true }
  }
  const ruleSets = {
    get: async (u, p) => { const s = db.sets.find(mine(u, p)); return s ? { version: s.version, rules: JSON.parse(JSON.stringify(s.rules)) } : null },
    save: async (u, p, expected, rules) => { const s = db.sets.find(mine(u, p)); if ((s ? s.version : 0) !== expected) return false; if (s) Object.assign(s, { rules, version: expected + 1 }); else db.sets.push({ userId: u, projectId: p, version: 1, rules }); return true }
  }
  const projectState = { status: 'active', targetMode: 'custom' }
  const projects = { get: async (u, p) => { if (u !== 'u1' || p !== 'p1') throw new AppError('NOT_FOUND', 'x'); return projectState } }
  const fake = provider || createFakeProvider({ script: () => ({ text: output }) })
  const wrapped = onStream ? { name: 'fake', stream: async function* (r) { await onStream(); yield* fake.stream(r) } } : fake
  const billing = { preflight: async () => { if (!quota) throw new AppError('QUOTA_EXCEEDED', 'habis') }, record: async (r) => db.records.push(r) }
  const service = t.createTargetService({ sources, ruleSets, projects, ai: () => (aiOff ? null : { provider: wrapped, model: 'm' }), billing, parseTemplate: async (b, o) => t.parseTemplateSync(b, o), newId: () => `r${++seq}` })
  return { service, db, projectState, fake }
}
const add = async (s) => (await s.service.addGuideline('u1', 'p1', { text: GUIDE, name: '../../etc/pedoman' })).id

test('ekstraksi: aturan belum dikonfirmasi, tidak dipakai sampai dikonfirmasi; nama berkas dibersihkan; kuota tercatat', async () => {
  const s = setup()
  const id = await add(s)
  assert.equal(s.db.sources[0].name, 'pedoman')
  const r = await s.service.extract('u1', 'p1', id)
  assert.equal(r.kept, 2)
  const o = await s.service.overview('u1', 'p1')
  assert.deepEqual(o.rules.map((x) => x.status), ['unconfirmed', 'unconfirmed'])
  assert.equal(await s.service.confirmedProfile('u1', 'p1'), null)
  assert.equal(s.db.records.length, 1)
  assert.equal(s.db.records[0].status, 'completed')
  assert.ok(s.db.records[0].usage.inputTokens > 0)
  const done = await s.service.changeRule('u1', 'p1', { version: o.version, ruleId: o.rules[0].id, action: 'confirm' })
  const p = await s.service.confirmedProfile('u1', 'p1')
  assert.equal(p.version, done.version)
  assert.deepEqual(p.profile.format.abstractWords, { min: 150, max: 250 })
  assert.deepEqual(p.profile.sectionNames, [], 'aturan yang belum dikonfirmasi tidak masuk profil')
})

test('konfirmasi: ubah, batalkan, hapus; versi usang ditolak; nilai tidak sah ditolak; jenis tunggal hanya satu berlaku', async () => {
  const s = setup()
  await s.service.extract('u1', 'p1', await add(s))
  let o = await s.service.overview('u1', 'p1')
  const [a, b] = o.rules
  assert.equal(await code(() => s.service.changeRule('u1', 'p1', { version: o.version, ruleId: a.id, action: 'edit', value: { min: 400, max: 100 } })), 'RULE_INVALID')
  o = await s.service.changeRule('u1', 'p1', { version: o.version, ruleId: a.id, action: 'edit', value: { max: 200 } })
  assert.ok(o.rules[0].edited && o.rules[0].status === 'confirmed' && o.rules[0].evidence.quote)
  assert.equal(await code(() => s.service.changeRule('u1', 'p1', { version: o.version - 1, ruleId: a.id, action: 'delete' })), 'VERSION_CONFLICT')
  assert.equal(await code(() => s.service.changeRule('u1', 'p1', { version: o.version, ruleId: 'tidak-ada', action: 'delete' })), 'NOT_FOUND')
  assert.equal(await code(() => s.service.changeRule('u1', 'p1', { version: o.version, ruleId: a.id, action: 'setujui' })), 'VALIDATION_ERROR')
  // aturan abstrak kedua dari template tidak ada; tambahkan sumber kedua dengan jenis sama
  await s.service.extract('u1', 'p1', await add(s))
  s.db.sets[0].rules.push({ ...s.db.sets[0].rules[0], id: 'kembar', value: { max: 300 }, status: 'unconfirmed' })
  o = await s.service.overview('u1', 'p1')
  o = await s.service.changeRule('u1', 'p1', { version: o.version, ruleId: 'kembar', action: 'confirm' })
  assert.deepEqual(o.rules.filter((r) => r.type === 'abstract_words' && r.status === 'confirmed').map((r) => r.id), ['kembar'])
  o = await s.service.changeRule('u1', 'p1', { version: o.version, ruleId: 'kembar', action: 'unconfirm' })
  o = await s.service.changeRule('u1', 'p1', { version: o.version, ruleId: b.id, action: 'delete' })
  assert.ok(!o.rules.some((r) => r.id === b.id))
})

test('kepemilikan: pengguna lain mendapat NOT_FOUND di semua operasi; paper diarsipkan tidak dapat diubah', async () => {
  const s = setup()
  const id = await add(s)
  for (const fn of [() => s.service.overview('u2', 'p1'), () => s.service.addGuideline('u2', 'p1', { text: GUIDE }), () => s.service.addTemplate('u2', 'p1', Buffer.from('x'), 'a.tex'), () => s.service.extract('u2', 'p1', id), () => s.service.removeSource('u2', 'p1', id), () => s.service.changeRule('u2', 'p1', { version: 1, ruleId: 'x', action: 'confirm' })]) assert.equal(await code(fn), 'NOT_FOUND')
  s.projectState.status = 'archived'
  assert.equal(await code(() => s.service.addGuideline('u1', 'p1', { text: GUIDE })), 'CONFLICT')
  assert.equal((await s.service.overview('u1', 'p1')).sources.length, 1)
  await s.service.removeSource('u1', 'p1', id) // pengguna tetap dapat menghapus berkasnya
  assert.equal(s.db.sources.length, 0)
})

test('batas masukan: teks pendek, teks di atas 60.000, lebih dari 5 sumber', async () => {
  const s = setup()
  assert.equal(await code(() => s.service.addGuideline('u1', 'p1', { text: 'pendek' })), 'EMPTY')
  assert.equal(await code(() => s.service.addGuideline('u1', 'p1', { text: 'a'.repeat(60001) })), 'PAYLOAD_TOO_LARGE')
  assert.equal(await code(() => s.service.addGuideline('u1', 'p1', { text: 12 })), 'VALIDATION_ERROR')
  for (let i = 0; i < 5; i++) await add(s)
  assert.equal(await code(() => add(s)), 'TOO_MANY_SOURCES')
})

test('AI: tanpa penyedia, kuota habis, galat penyedia, keluaran tidak sah, dan klaim ganda', async () => {
  const off = setup({ aiOff: true })
  assert.equal(await code(async () => off.service.extract('u1', 'p1', await add(off))), 'PROVIDER_NOT_CONFIGURED')
  const q = setup({ quota: false })
  const qid = await add(q)
  assert.equal(await code(() => q.service.extract('u1', 'p1', qid)), 'QUOTA_EXCEEDED')
  assert.equal(q.fake.calls.length, 0, 'penyedia tidak dipanggil saat kuota habis')
  assert.equal(q.db.records.length, 0)
  assert.equal(q.db.sources[0].claimedAt, null, 'klaim dilepas')
  const err = setup({ provider: createFakeProvider({ script: () => ({ error: { code: 'PROVIDER_TIMEOUT', message: 'rahasia-internal' } }) }) })
  const e = await err.service.extract('u1', 'p1', await add(err)).catch((x) => x)
  assert.equal(e.code, 'PROVIDER_ERROR')
  assert.ok(!JSON.stringify([e.message, e.details]).includes('rahasia-internal'))
  assert.equal(err.db.records[0].status, 'failed')
  const junk = setup({ output: 'bukan json' })
  const jid = await add(junk)
  assert.equal(await code(() => junk.service.extract('u1', 'p1', jid)), 'TARGET_OUTPUT_INVALID')
  assert.equal(junk.db.sets.length, 0)
  assert.equal(junk.db.records[0].status, 'completed', 'token terpakai tetap dicatat')
  const busy = setup()
  const bid = await add(busy)
  busy.db.sources[0].claimedAt = new Date()
  assert.equal(await code(() => busy.service.extract('u1', 'p1', bid)), 'REQUEST_IN_PROGRESS')
})

test('sumber dihapus saat AI bekerja: aturannya tidak muncul kembali; hapus sumber menghapus aturannya saja', async () => {
  let s
  s = setup({ onStream: async () => { await s.service.removeSource('u1', 'p1', s.db.sources[0].id) } })
  await s.service.extract('u1', 'p1', await add(s))
  assert.deepEqual((await s.service.overview('u1', 'p1')).rules, [])
  const two = setup()
  const first = await add(two)
  await two.service.extract('u1', 'p1', first)
  const tpl = await two.service.addTemplate('u1', 'p1', Buffer.from('\\documentclass{article}\n\\section{Introduction}\n\\section{Results}\n'), 't.tex')
  assert.ok(tpl.proposed >= 3)
  await two.service.removeSource('u1', 'p1', first)
  const o = await two.service.overview('u1', 'p1')
  assert.ok(o.rules.length >= 3 && o.rules.every((r) => r.sourceId === tpl.id && r.status === 'unconfirmed'))
})

const MS = '# Judul\n\n## Abstract\nAbstrak pendek saja.\n\n## Introduction\nIsi.\n\n## Conclusion\nSelesai.\n\n## References\n[1] A.\n'
const profileOf = (rules) => t.toProfile(rules.map((r, i) => ({ id: `r${i}`, status: 'confirmed', ...r })), 3)

test('integrasi: kesiapan memakai aturan terkonfirmasi, menyebut versi, tanpa kata venue, tidak pernah label siap', async () => {
  const parse = parseManuscript(MS, 'markdown')
  const profile = profileOf([{ type: 'abstract_words', value: { min: 150, max: 250 } }, { type: 'required_section', value: { name: 'Limitations' } }, { type: 'declaration', value: { kind: 'funding' } }])
  const checks = runChecks({ source: MS, parse, references: [], venue: profile })
  const get = (id) => checks.find((c) => c.checkId === id)
  assert.equal(get('abstract.word_count').status, 'fail')
  assert.match(get('structure.required_sections').detail, /Limitations/)
  assert.equal(get('declarations.required').status, 'fail')
  assert.ok(!checks.filter((c) => c.checkId !== 'structure.title').some((c) => /\bvenue\b/i.test(`${c.label} ${c.detail}`)), JSON.stringify(checks.filter((c) => /venue/i.test(c.label + c.detail))))
  const report = await buildReport({ source: MS, parse, venue: profile, freshness: t.customFreshness() })
  assert.equal(report.venue.version, 3)
  assert.equal(report.venue.rules.length, 3)
  assert.notEqual(report.overall.band, 'siap')
  const all = JSON.stringify(report)
  assert.match(all, /berdasarkan aturan yang Anda konfirmasi/)
  assert.ok(!/sesuai aturan jurnal/i.test(all))
  const gap = analyzeGaps({ source: MS, parse, rules: profile })
  assert.match(gap.rulesLabel, /aturan yang Anda konfirmasi \(versi 3\)/)
  assert.ok(gap.items.some((i) => i.title === 'Limitations' && i.status === 'fail'))
})

test('integrasi: tanpa aturan bagian terkonfirmasi memakai aturan umum, dinyatakan, dan tidak menjadi blocker', () => {
  const parse = parseManuscript('# J\n\n## Introduction\nIsi.\n', 'markdown')
  const profile = profileOf([{ type: 'keywords_count', value: { max: 5 } }])
  const c = runChecks({ source: '# J\n\n## Introduction\nIsi.\n', parse, venue: profile }).find((x) => x.checkId === 'structure.required_sections')
  assert.equal(c.critical, false)
  assert.match(c.detail, /aturan umum: belum ada aturan bagian yang dikonfirmasi/)
  assert.match(profile.rulesLabel, /memakai aturan umum/)
})
