'use strict'
// Tes deploy/scripts/healthcheck.sh dengan server HTTP dan perintah df TIRUAN. Butuh bash dan curl.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const { spawn } = require('node:child_process')

const SCRIPT = path.join(__dirname, '..', 'scripts', 'healthcheck.sh').replace(/\\/g, '/')
const gitBash = 'C:/Program Files/Git/bin/bash.exe'
const BASH = process.platform === 'win32' && fs.existsSync(gitBash) ? gitBash : 'bash'

function fakeDf(t, line) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-health-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'df')
  fs.writeFileSync(file, `#!/usr/bin/env bash\necho "Filesystem 1024-blocks Used Available Capacity Mounted on"\n${line ? `echo "${line}"` : 'exit 1'}\n`, { mode: 0o755 })
  return file.replace(/\\/g, '/')
}
async function server(t, status = 200, body = '{"data":{"status":"ok"}}') {
  const s = http.createServer((req, res) => { res.writeHead(status); res.end(body) })
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  t.after(() => s.close())
  return `http://127.0.0.1:${s.address().port}/api/health`
}
const run = (env) => new Promise((resolve) => {
  const p = spawn(BASH, [SCRIPT], { env: { ...process.env, ...env } })
  let out = ''
  p.stdout.on('data', (d) => { out += d })
  p.stderr.on('data', (d) => { out += d })
  p.on('close', (code) => resolve({ code, out }))
})
const disk = (pct) => `/dev/sda1 100 ${pct} ${100 - pct} ${pct}% /`

test('sehat dan disk di bawah ambang: 0', async (t) => {
  const r = await run({ HEALTH_URL: await server(t), DF_BIN: fakeDf(t, disk(84)) })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /OK disk: \/ terpakai 84% \(ambang 85%\)/)
})

test('disk tepat di ambang 85% atau di atasnya: 2 dengan pesan', async (t) => {
  const url = await server(t)
  for (const pct of [85, 93, 100]) {
    const r = await run({ HEALTH_URL: url, DF_BIN: fakeDf(t, disk(pct)) })
    assert.equal(r.code, 2, r.out)
    assert.match(r.out, new RegExp(`GAGAL disk: / terpakai ${pct}%`))
  }
})

test('ambang dapat diubah, dan 0 mematikan pemeriksaan (dipakai deploy dan rollback)', async (t) => {
  const url = await server(t)
  const full = fakeDf(t, disk(93))
  assert.equal((await run({ HEALTH_URL: url, DF_BIN: full, DISK_MAX_PCT: '95' })).code, 0)
  const off = await run({ HEALTH_URL: url, DF_BIN: full, DISK_MAX_PCT: '0' })
  assert.equal(off.code, 0, off.out)
  assert.doesNotMatch(off.out, /disk/)
  for (const name of ['deploy.sh', 'rollback.sh']) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', name), 'utf8')
    const calls = src.split('\n').filter((l) => /"\$HERE\/healthcheck\.sh"/.test(l))
    assert.ok(calls.length && calls.every((l) => l.includes('DISK_MAX_PCT=0')), name)
  }
})

test('disk tidak terbaca: 2 (gagal-tertutup)', async (t) => {
  const r = await run({ HEALTH_URL: await server(t), DF_BIN: fakeDf(t, '') })
  assert.equal(r.code, 2, r.out)
  assert.match(r.out, /tidak terbaca/)
})

test('aplikasi tidak sehat: 1, walau disk juga penuh', async (t) => {
  for (const [status, body] of [[503, '{"data":{"status":"degraded"}}'], [200, '{"data":{"status":"degraded"}}']]) {
    const r = await run({ HEALTH_URL: await server(t, status, body), DF_BIN: fakeDf(t, disk(99)) })
    assert.equal(r.code, 1, r.out)
    assert.match(r.out, /GAGAL health/)
    assert.match(r.out, /GAGAL disk/)
  }
})
