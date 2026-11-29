'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { computeNextStep, buildBoard, CHECKLIST, CHECKLIST_IDS } = require('../index')

const all = Object.fromEntries(CHECKLIST_IDS.map((i) => [i, true]))
const base = { hasManuscript: true, hasTarget: true, board: [{ title: 'Metode', status: 'done' }], references: { total: 2, verified: 2 }, bibliographyCount: 2, reportCurrent: true, checklist: {} }
const id = (o) => computeNextStep({ ...base, ...o }).id

test('urutan langkah mengikuti keadaan proyek', () => {
  assert.equal(id({ hasManuscript: false }), 'manuscript')
  assert.equal(id({ hasTarget: false }), 'target')
  assert.equal(id({ board: [{ title: 'Metode', status: 'todo' }] }), 'sections')
  assert.equal(id({ references: { total: 3, verified: 1 } }), 'references')
  assert.equal(id({ bibliographyCount: 9 }), 'references')
  assert.equal(id({ board: [{ title: 'Hasil', status: 'fix' }] }), 'sections')
  assert.equal(id({ reportCurrent: false }), 'readiness')
  assert.equal(id({}), 'export')
  assert.equal(id({ checklist: { guidelines: true } }), 'checklist')
  assert.equal(id({ checklist: all }), 'submit')
})

test('setiap langkah punya satu tombol dan satu kalimat alasan, tanpa klaim kepatuhan', () => {
  for (const o of [{ hasManuscript: false }, { hasTarget: false }, { reportCurrent: false }, {}, { checklist: all }]) {
    const s = computeNextStep({ ...base, ...o })
    assert.ok(s.button && s.title && s.tab)
    assert.ok(s.reason.length > 10)
    assert.doesNotMatch(`${s.title} ${s.reason}`, /dijamin|pasti diterima|sudah sesuai aturan/i)
  }
  assert.match(CHECKLIST.find((c) => c.id === 'similarity').label, /Forechek tidak menggantikannya/)
})

test('papan bagian: status otomatis dari kesenjangan, pilihan pengguna menimpa, nilai asing diabaikan', () => {
  const gap = { items: [{ id: 'section.methodology', group: 'bagian', title: 'Metode', status: 'fail', detail: '' }, { id: 'section.results', group: 'bagian', title: 'Hasil', status: 'warn', detail: '' }, { id: 'order', group: 'bagian', title: 'Urutan', status: 'ok' }, { id: 'keywords', group: 'abstrak', title: 'K', status: 'ok' }] }
  const b = buildBoard(gap, { 'section.methodology': 'done', 'section.results': 'ngawur' })
  assert.equal(b.length, 2)
  assert.deepEqual(b.map((x) => [x.id, x.auto, x.status, x.manual]), [['section.methodology', 'todo', 'done', true], ['section.results', 'fix', 'fix', false]])
  assert.deepEqual(buildBoard(null), [])
})
