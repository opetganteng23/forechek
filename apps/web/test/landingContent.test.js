'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { problems } = require('../../../scripts/scanVisibleText')

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length
// "satu kalimat": tepat satu tanda akhir kalimat di akhir teks
const oneSentence = (s) => (s.match(/[.!?](\s|$)/g) || []).length === 1 && /[.!?]$/.test(s.trim())

async function load() {
  return import(pathToFileURL(path.join(__dirname, '..', 'components', 'landing', 'content.mjs')).href)
}

test('kartu landing: judul 3 sampai 6 kata, satu kalimat maksimal 18 kata', async () => {
  const c = await load()
  for (const [name, list] of Object.entries({ PROBLEMS: c.PROBLEMS, STEPS: c.STEPS, FEATURES: c.FEATURES, PILLARS: c.PILLARS })) {
    assert.ok(list.length >= 3, `${name} terlalu sedikit`)
    for (const it of list) {
      const w = words(it.title)
      assert.ok(w >= 3 && w <= 6, `${name}: judul "${it.title}" ${w} kata (harus 3 sampai 6)`)
      assert.ok(oneSentence(it.text), `${name}: "${it.text}" harus satu kalimat`)
      assert.ok(words(it.text) <= 18, `${name}: "${it.text}" ${words(it.text)} kata (maks 18)`)
    }
  }
  assert.equal(c.STEPS.length, 4)
  assert.equal(c.FEATURES.length, 6)
  assert.equal(c.PILLARS.length, 3)
})

test('batasan: tepat 5 butir pendek satu kalimat', async () => {
  const { LIMITS } = await load()
  assert.equal(LIMITS.length, 5)
  for (const l of LIMITS) {
    assert.ok(oneSentence(l) && words(l) <= 12, `butir batasan terlalu panjang: "${l}"`)
  }
})

test('FAQ: tepat 6 pertanyaan, jawaban maksimal 30 kata', async () => {
  const { FAQ } = await load()
  assert.equal(FAQ.length, 6)
  for (const f of FAQ) {
    assert.ok(f.q.endsWith('?'))
    assert.ok(words(f.a) <= 30, `jawaban "${f.q}" ${words(f.a)} kata (maks 30)`)
  }
})

test('isi landing tanpa em dash/tanda panah', async () => {
  const c = await load()
  const all = JSON.stringify(c)
  assert.deepEqual(problems(all), [])
})
