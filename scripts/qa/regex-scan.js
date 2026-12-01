'use strict'
// Audit regex: kumpulkan SEMUA regex (literal dan new RegExp berpola tetap) di packages dan apps, lalu serang tiap pola dengan
// masukan yang dipompa sampai 100 KB. Pola yang melewati batas waktu pada ukuran berapa pun dilaporkan.
//   node scripts/qa/regex-scan.js [--json]
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')
const espree = require('espree')

const ROOT = path.resolve(__dirname, '..', '..')
const SKIP_DIR = new Set(['node_modules', '.next', 'test', 'tests', 'fixtures', 'public'])
const SIZES = [28, 400, 4000, 20000, 100000]
const LIMIT_MS = 250

function* files(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) yield* files(p) } else if (/\.(js|jsx|mjs|cjs)$/.test(e.name) && !/\.test\.|\.config\./.test(e.name)) yield p
  }
}

function collect() {
  const found = []
  const dynamic = []
  for (const top of ['packages', 'apps']) {
    for (const file of files(path.join(ROOT, top))) {
      const code = fs.readFileSync(file, 'utf8')
      const ast = espree.parse(code, { ecmaVersion: 'latest', sourceType: /^\s*(import|export)\s/m.test(code) ? 'module' : 'script', ecmaFeatures: { jsx: true, globalReturn: false }, loc: true })
      const rel = path.relative(ROOT, file).replace(/\\/g, '/')
      const walk = (n) => {
        if (!n || typeof n.type !== 'string') return
        if (n.type === 'Literal' && n.regex) found.push({ file: rel, line: n.loc.start.line, source: n.regex.pattern, flags: n.regex.flags })
        if ((n.type === 'NewExpression' || n.type === 'CallExpression') && n.callee.name === 'RegExp') {
          const [a, b] = n.arguments
          if (a && a.type === 'Literal' && typeof a.value === 'string') found.push({ file: rel, line: n.loc.start.line, source: a.value, flags: (b && b.value) || '' })
          else if (a && !a.regex) dynamic.push({ file: rel, line: n.loc.start.line, expr: code.slice(n.range ? n.range[0] : n.start, n.range ? n.range[1] : n.end).slice(0, 120) })
        }
        for (const v of Object.values(n)) {
          if (Array.isArray(v)) v.forEach(walk)
          else if (v && typeof v.type === 'string') walk(v)
        }
      }
      walk(ast)
    }
  }
  return { found, dynamic }
}

// Bahan serangan: karakter yang bermakna bagi pola, ditambah karakter pengganggu umum.
function alphabet(source) {
  const set = new Set([' ', '\t', '\n', 'a', 'A', '1', '.', ',', '-', '_', ':', ';', '/', '\\', '{', '}', '[', ']', '(', ')', '<', '>', '"', "'", '#', '*', '`', '|', '=', '&', '%', '$', '!', '?', '@', '+', '~', '^'])
  for (const m of source.replace(/\\[bBdDsSwW]/g, '').match(/[^\\^$.*+?()[\]{}|]/g) || []) set.add(m)
  return [...set]
}
// Potongan literal berurutan dari pola (mis. "begin", "<!--", "http") sebagai satuan pompa.
function chunks(source) {
  const plain = source.replace(/\\([^bBdDsSwWnrtfv0-9pPuxck])/g, '\u0000$1').replace(/\[(?:\\.|[^\]])*\]|\\[a-zA-Z0-9]|\{\d+,?\d*\}/g, '\u0001').replace(/\u0000/g, '')
  return [...new Set((plain.match(/[^\u0001()^$.*+?|]{2,}/g) || []))].slice(0, 12)
}

function units(source) {
  const a = alphabet(source)
  const c = chunks(source)
  const u = new Set([...a, ...c, ...c.map((x) => x + ' '), ...c.map((x) => x + 'a'), ' a', 'a ', '. ', '- ', ' \t', 'a.', 'a-', '1.', '\\a', '{a', '[a', '(a', '<a', '"a', '10.', '\n ', ' \n', '\r\n'])
  for (const x of a) { u.add(' ' + x); u.add('a' + x) }
  return [...u]
}

// Ambang menyaring kandidat sebelum ukuran dibesarkan: pola kuadratik sudah terlihat jauh di atas ambang ini.
const KEEP_MS = { 28: 0, 400: 0.004, 4000: 0.2, 20000: 5 }

function attack({ source, flags }) {
  const re = new RegExp(source, flags)
  const prefixes = ['', ...chunks(source).slice(0, 3)]
  let worst = { ms: 0 }
  let live = []
  for (const unit of units(source)) for (const prefix of prefixes) for (const tail of ['', '\u0000!x']) live.push({ unit, prefix, tail })
  for (const size of SIZES) {
    const next = []
    for (const c of live) {
      const input = c.prefix + c.unit.repeat(Math.ceil(size / c.unit.length)) + c.tail
      re.lastIndex = 0
      const t = performance.now()
      input.replace(re, '')
      const ms = performance.now() - t
      if (ms > worst.ms) worst = { ms, size, ...c }
      if (ms > LIMIT_MS) return { slow: true, ...worst }
      if (ms >= KEEP_MS[size]) next.push(c)
    }
    live = next
    if (!live.length) break
  }
  return { slow: false, ...worst }
}

function unique() {
  const { found, dynamic } = collect()
  const map = new Map()
  for (const f of found) {
    const key = `/${f.source}/${f.flags}`
    if (!map.has(key)) map.set(key, { key, source: f.source, flags: f.flags, at: [] })
    map.get(key).at.push(`${f.file}:${f.line}`)
  }
  return { total: found.length, patterns: [...map.values()], dynamic }
}

// Serangan dijalankan di beberapa worker. Pola yang tidak selesai dalam HANG_MS (eksponensial) dihentikan paksa dan dicatat lambat.
const HANG_MS = 20000
function scan({ jobs = Math.max(1, Math.min(6, os.cpus().length - 2)) } = {}) {
  const { total, patterns, dynamic } = unique()
  const queue = [...patterns]
  const slow = []
  const run = () => new Promise((resolve, reject) => {
    let worker, current, timer
    const next = () => {
      current = queue.shift()
      if (!current) { if (worker) worker.terminate(); return resolve() }
      if (!worker) {
        worker = new Worker(__filename, { workerData: 'regex-attack' })
        worker.on('message', (res) => { clearTimeout(timer); if (res.slow) slow.push({ ...current, ...res }); next() })
        worker.on('error', reject)
      }
      timer = setTimeout(() => { slow.push({ ...current, slow: true, ms: Infinity, size: 0, unit: '', prefix: '', tail: '' }); const w = worker; worker = null; w.removeAllListeners(); w.terminate(); next() }, HANG_MS)
      worker.postMessage({ source: current.source, flags: current.flags })
    }
    next()
  })
  return Promise.all(Array.from({ length: jobs }, run)).then(() => ({ total, unique: patterns.length, dynamic, slow: slow.sort((a, b) => a.key.localeCompare(b.key)) }))
}

module.exports = { scan, collect, attack, LIMIT_MS, SIZES }

if (!isMainThread && workerData === 'regex-attack') {
  parentPort.on('message', (r) => parentPort.postMessage(attack(r)))
} else if (require.main === module) {
  const started = Date.now()
  scan().then((r) => {
  console.log(`regex: ${r.total} (unik ${r.unique}); new RegExp berpola dinamis: ${r.dynamic.length}; lambat: ${r.slow.length}; ${Math.round((Date.now() - started) / 1000)} detik`)
  for (const d of r.dynamic) console.log(`DINAMIS ${d.file}:${d.line} ${d.expr}`)
  for (const s of r.slow) console.log(`LAMBAT ${s.at.join(' ')}\n  /${s.source.slice(0, 160)}/${s.flags}  ${s.ms === Infinity ? 'tidak selesai,' : Math.round(s.ms)} ms pada ${s.size} (satuan ${JSON.stringify(s.unit)}, awalan ${JSON.stringify(s.prefix)}, ekor ${JSON.stringify(s.tail)})`)
  })
}
