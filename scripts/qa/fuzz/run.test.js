'use strict'
// GERBANG FUZZ: (1) semua regex di packages dan apps diserang dengan masukan terpompa; (2) tiap fungsi teks publik paket
// dipanggil dengan teks jahat 100 KB dan harus selesai dalam batas waktu tanpa galat tak terduga.
//   node --test scripts/qa/fuzz/run.test.js
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')
const { CASES, SKIP, REJECT_OK, expected, load } = require('./cases')

const N = 100000
const LIMIT_MS = 3000 // batas per panggilan (satu kasus dapat memanggil fungsi beberapa kali)
const HANG_MS = 30000
const PACKAGES = path.resolve(__dirname, '..', '..', '..', 'packages')

const UNITS = [' ', '\n', '\t', '\r\n', ' \n', '{', '}', '[', ']', '(', ')', '<', '>', '"', "'", '`', '.', '-', ':', ',', ';', '/', '\\', '#', '*', '_', '|', '%', '$', '&', '=', '!', '?', '@', '+', '~', '^', 'a', 'A', '1', '“', '’', '​', '\u{1D400}',
  '{{', '}}', '[1', '[1,', '[ISI ', '(A, ', '(Ab 2020; ', 'et al. ', 'Ab dan ', '10.1234/', 'doi:', 'http://', 'https://doi.org/', '&#', '&amp;', '<<', '</', '<a ', '<!--', '<![CDATA[', '<w:t>', '<w:instrText>', '<w:cols ', '<w:fldSimple ', '<Relationship ', '<mxCell ', '<h1>', '<p>', ' a="', 'x=', '"a" ',
  '\\cite{', '\\cite[', '\\begin{', '\\end{', '\\section{', '\\title{', '\\usepackage[', '\\includegraphics[', '\\bibitem{', '\\', '{{{', '](', '![', '[a](', '```', '```\n', '-- ', '--> ', '--- ', '---\n', '# ', '\n#', '## ', '\n- ', '\n> ', '\n|', '|-', 'a. ', 'Fig. ', '. A', '1. ', '[1] ', 'Abstract ', '**Abstract', 'Keywords: ', '\n## References\n', 'flowchart ', 'graph ', 'click ', 'TODO ', '(((', '((a ', 'a,', ',"', '" "', '(2020) ', '2020a, ', '= ', ': ', '; ']
const SHAPES = {
  polos: (u) => u.repeat(Math.ceil(N / u.length)),
  diapit: (u) => `a${u.repeat(Math.ceil(N / u.length))}x`,
  naskah: (u) => `## Pendahuluan\n${u.repeat(Math.ceil(N / u.length))}\n`
}

if (!isMainThread && workerData && workerData.fuzz) {
  const { file, name } = workerData.fuzz
  const mod = load(file.replace(/\.js$/, ''))
  const fn = typeof mod === 'function' ? mod : mod[name]
  const adapter = CASES[file][name]
  ;(async () => {
    let calls = 0
    let ran = 0
    const problems = []
    let worst = { ms: 0, label: '' }
    for (const unit of UNITS) {
      for (const [shape, make] of Object.entries(SHAPES)) {
        const label = `${shape} ${JSON.stringify(unit)}`
        parentPort.postMessage({ at: label })
        const input = make(unit)
        const started = performance.now()
        try {
          await adapter(fn, input)
          ran++
        } catch (err) {
          if (!expected(err)) problems.push(`${label}: galat ${err.constructor.name} ${String(err.message).slice(0, 100)}`)
        }
        const ms = performance.now() - started
        calls++
        if (ms > worst.ms) worst = { ms, label }
        if (ms > LIMIT_MS) problems.push(`${label}: ${Math.round(ms)} ms`)
        if (problems.length >= 5) break
      }
      if (problems.length >= 5) break
    }
    parentPort.postMessage({ done: { calls, ran, problems, worst } })
  })()
} else {
  const runCase = (file, name) => new Promise((resolve) => {
    const worker = new Worker(__filename, { workerData: { fuzz: { file, name } }, stdout: true, stderr: true })
    worker.stdout.resume(); worker.stderr.resume()
    let at = 'memuat'
    let timer
    const finish = (r) => { clearTimeout(timer); worker.removeAllListeners(); worker.terminate(); resolve(r) }
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => finish({ calls: 0, ran: 0, problems: [`${at}: tidak selesai dalam ${HANG_MS} ms`], worst: { ms: Infinity, label: at } }), HANG_MS) }
    arm()
    worker.on('message', (m) => { if (m.done) finish(m.done); else { at = m.at; arm() } })
    worker.on('error', (e) => finish({ calls: 0, ran: 0, problems: [`${at}: worker gagal ${e.message}`], worst: { ms: 0, label: at } }))
  })

  const exported = () => {
    const out = []
    for (const p of fs.readdirSync(PACKAGES)) {
      if (p === 'db') continue // model database, bukan pengolah teks
      const dir = path.join(PACKAGES, p)
      const src = path.join(dir, 'src')
      if (!fs.existsSync(src) && !fs.existsSync(path.join(dir, 'index.js'))) continue
      const files = fs.existsSync(src) ? fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.js') && !/worker\.js$/.test(f)).map((f) => `${p}/src/${f.replace(/\\/g, '/')}`) : [`${p}/index.js`]
      for (const file of files) {
        const mod = require(path.join(PACKAGES, file))
        const names = typeof mod === 'function' ? [mod.name] : Object.keys(mod).filter((k) => typeof mod[k] === 'function')
        for (const name of names) out.push({ file, name })
      }
    }
    return out
  }

  test('setiap fungsi yang diekspor terdaftar untuk diuji atau dikecualikan dengan alasan', () => {
    const all = exported()
    const missing = all.filter(({ file, name }) => !(CASES[file] && CASES[file][name]) && !(SKIP[file] && SKIP[file][name])).map((x) => `${x.file}:${x.name}`)
    assert.deepEqual(missing, [])
    const known = new Set(all.map((x) => `${x.file}:${x.name}`))
    const stale = [...Object.entries(CASES), ...Object.entries(SKIP)].flatMap(([file, m]) => Object.keys(m).map((n) => `${file}:${n}`)).filter((k) => !known.has(k))
    assert.deepEqual(stale, [], 'entri daftar yang fungsinya tidak ada')
  })

  // Pola yang melewati batas waktu pemindai diukur ulang pada seperempat ukuran. Linear: sekitar 4 kali; kuadratik: sekitar
  // 16 kali. Yang diterima hanya pola linear dengan konstanta besar (misalnya [^x]{0,600}), terlepas dari kecepatan mesin.
  const MAX_RATIO = 8
  const timeOnce = (source, flags, input) => {
    let best = Infinity
    for (let i = 0; i < 3; i++) {
      const re = new RegExp(source, flags)
      const t = performance.now()
      input.replace(re, '')
      best = Math.min(best, performance.now() - t)
    }
    return best
  }
  const verdict = (r) => {
    if (!Number.isFinite(r.ms)) return 'tidak selesai'
    if (r.size < 4000) return `lambat pada masukan kecil (${r.size})`
    const input = (n) => r.prefix + r.unit.repeat(Math.ceil(n / r.unit.length)) + r.tail
    const big = timeOnce(r.source, r.flags, input(r.size))
    const small = timeOnce(r.source, r.flags, input(r.size / 4))
    const ratio = big / Math.max(small, 0.01)
    if (ratio >= MAX_RATIO) return `tumbuh ${ratio.toFixed(1)} kali untuk masukan 4 kali (${Math.round(big)} ms)`
    if (big * (100000 / r.size) > LIMIT_MS) return `terlalu lambat pada 100 KB (${Math.round(big * (100000 / r.size))} ms)`
    return null
  }

  test('pengukur pertumbuhan mengenali pola kuadratik dan membiarkan pola linear berbatas', () => {
    const quadratic = { source: '\\/+$', flags: '', unit: '/', prefix: '', tail: '!x', size: 20000, ms: 300 }
    const linear = { source: '\\[([^\\]]{0,200})\\]', flags: 'g', unit: '[', prefix: '', tail: '', size: 100000, ms: 300 }
    assert.match(String(verdict(quadratic)), /tumbuh/)
    assert.equal(verdict(linear), null)
  })

  test('regex: tidak ada pola yang tumbuh lebih cepat dari linear', { timeout: 600000 }, async () => {
    const { scan } = require('../regex-scan')
    const r = await scan()
    const bad = []
    for (const s of r.slow) {
      const why = verdict(s)
      if (why) bad.push(`${s.at[0]} ${s.key.slice(0, 100)} ${why}`)
    }
    console.log(`regex: ${r.total} (unik ${r.unique}), dinamis ${r.dynamic.length}, linear di atas ambang pemindai ${r.slow.length - bad.length}`)
    assert.deepEqual(bad, [])
  })

  test('fungsi teks publik tahan teks jahat 100 KB', { timeout: 1800000 }, async () => {
    const queue = Object.entries(CASES).flatMap(([file, m]) => Object.keys(m).map((name) => ({ file, name })))
    const total = queue.length
    let calls = 0
    const failures = []
    const slowest = []
    const jobs = Math.max(1, Math.min(6, os.cpus().length - 2))
    await Promise.all(Array.from({ length: jobs }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const r = await runCase(c.file, c.name)
        calls += r.calls
        const id = `${c.file}:${c.name}`
        slowest.push({ id, ...r.worst })
        for (const p of r.problems) failures.push(`${id} | ${p}`)
        if (!r.problems.length && !r.ran && !REJECT_OK.has(id)) failures.push(`${id} | tidak pernah berjalan tanpa penolakan (adapter salah?)`)
      }
    }))
    console.log(`fungsi diuji: ${total}, panggilan kasus: ${calls}`)
    for (const s of slowest.sort((a, b) => b.ms - a.ms).slice(0, 8)) console.log(`  terlambat ${Math.round(s.ms)} ms  ${s.id}  ${s.label}`)
    assert.deepEqual(failures.sort(), [])
  })
}
