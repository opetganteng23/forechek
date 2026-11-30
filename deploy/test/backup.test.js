'use strict'
// Tes skrip cadangan dan unduh pada folder TIRUAN dengan docker, ssh, dan scp PALSU (tidak menyentuh server). Butuh bash.
const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const zlib = require('node:zlib')
const { spawnSync } = require('node:child_process')

const scripts = path.join(__dirname, '..', 'scripts')
const slash = (p) => p.replace(/\\/g, '/')
const gitBash = 'C:/Program Files/Git/bin/bash.exe'
const BASH = process.platform === 'win32' && fs.existsSync(gitBash) ? gitBash : 'bash'
const DAY = 864e5
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-bak-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d }
const withPath = (dir, env) => {
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH')
  return { ...process.env, ...env, [key]: dir + path.delimiter + process.env[key] }
}

// docker palsu: `exec <c> mongodump` menulis arsip; `exec -i <c> mongorestore --dryRun` mendaftar koleksi
function backup(t, { mode = 'ok', old = [] } = {}) {
  const root = tmp(t)
  const bin = path.join(root, 'bin')
  const dir = path.join(root, 'harian')
  fs.mkdirSync(bin)
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(bin, 'docker'), `#!/usr/bin/env bash
if [[ "$*" == *mongodump* ]]; then
  [ "$FAKE_MODE" = dumpfail ] && { printf 'setengah'; exit 7; }
  [ "$FAKE_MODE" = kosong ] && exit 0
  [ "$FAKE_MODE" = rusak ] && { printf 'bukan gzip'; exit 0; }
  printf 'isi cadangan' | gzip -c
else
  cat >/dev/null
  [ "$FAKE_MODE" = tanpakoleksi ] || echo 'found collection \`forechek.users\` bson to restore' >&2
fi
`, { mode: 0o755 })
  for (const [name, age] of old) {
    const f = path.join(dir, name)
    fs.writeFileSync(f, 'lama')
    const when = new Date(Date.now() - age * DAY)
    fs.utimesSync(f, when, when)
  }
  const r = spawnSync(BASH, [slash(path.join(scripts, 'backup-mongo-docker.sh'))], { encoding: 'utf8', env: withPath(bin, { FAKE_MODE: mode, BACKUP_DIR: slash(dir) }) })
  return { code: r.status, out: r.stdout + r.stderr, dir, files: fs.readdirSync(dir).sort() }
}
const OLD = [['forechek-lama-8.archive.gz', 8.1], ['forechek-lama-7.archive.gz', 7.1], ['forechek-lama-5.archive.gz', 5], ['lain-30.archive.gz', 30]]

test('cadangan berhasil: arsip tersimpan, yang berumur 7 hari ke atas dihapus, berkas lain utuh', (t) => {
  const r = backup(t, { old: OLD })
  assert.equal(r.code, 0, r.out)
  const fresh = r.files.filter((f) => /^forechek-\d{8}-\d{6}\.archive\.gz$/.test(f))
  assert.equal(fresh.length, 1, r.files.join())
  assert.equal(zlib.gunzipSync(fs.readFileSync(path.join(r.dir, fresh[0]))).toString(), 'isi cadangan')
  assert.deepEqual(r.files.filter((f) => f !== fresh[0]), ['forechek-lama-5.archive.gz', 'lain-30.archive.gz'])
  assert.match(r.out, /selesai: .*tersimpan 2 cadangan/)
})

test('cadangan gagal: keluar non-nol, tanpa berkas setengah jadi, cadangan lama tidak dihapus', (t) => {
  for (const mode of ['dumpfail', 'kosong', 'rusak', 'tanpakoleksi']) {
    const r = backup(t, { mode, old: OLD })
    assert.notEqual(r.code, 0, `${mode}: ${r.out}`)
    assert.match(r.out, /GAGAL/, mode)
    assert.deepEqual(r.files, OLD.map((x) => x[0]).sort(), mode)
  }
})

// ---- ambil-cadangan.ps1 (hanya Windows)
function download(t, { corrupt = false, inRepo = false } = {}) {
  const root = tmp(t)
  const content = crypto.randomBytes(64)
  const source = path.join(root, 'sumber')
  fs.writeFileSync(source, content)
  const hash = crypto.createHash('sha256').update(content).digest('hex')
  fs.writeFileSync(path.join(root, 'fake.js'), `const fs = require('fs')
const [tool, ...a] = process.argv.slice(2)
const last = a[a.length - 1]
if (tool === 'scp') fs.writeFileSync(last, ${corrupt ? "'rusak'" : `fs.readFileSync(${JSON.stringify(source)})`})
else if (last.startsWith('ls ')) console.log('apps/forechek/backups/harian/forechek-20260101-031500.archive.gz')
else console.log('${hash}  x')
`)
  for (const tool of ['ssh', 'scp']) fs.writeFileSync(path.join(root, `${tool}.cmd`), `@echo off\r\n"${process.execPath}" "${path.join(root, 'fake.js')}" ${tool} %*\r\n`)
  const key = path.join(root, 'kunci.pem')
  fs.writeFileSync(key, 'palsu')
  const dest = inRepo ? path.join(__dirname, 'tidak-boleh-dibuat') : path.join(root, 'tujuan')
  const run = () => spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(scripts, 'ambil-cadangan.ps1'), '-Server', 'u@contoh.invalid', '-Kunci', key, '-Tujuan', dest], { encoding: 'utf8', env: withPath(root, {}) })
  return { run, dest, content }
}
const windows = { skip: process.platform !== 'win32' && 'khusus Windows' }

test('unduh: berkas terverifikasi tersimpan; dijalankan ulang tidak mengunduh lagi', windows, (t) => {
  const d = download(t)
  const first = d.run()
  assert.equal(first.status, 0, first.stdout + first.stderr)
  assert.deepEqual(fs.readdirSync(d.dest), ['forechek-20260101-031500.archive.gz'])
  assert.ok(fs.readFileSync(path.join(d.dest, 'forechek-20260101-031500.archive.gz')).equals(d.content))
  assert.match(d.run().stdout, /Sudah ada dan cocok/)
})

test('unduh: sidik jari tidak cocok ditolak dan dibuang; tujuan di dalam repo ditolak', windows, (t) => {
  const bad = download(t, { corrupt: true })
  const r = bad.run()
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.deepEqual(fs.readdirSync(bad.dest), [])
  const repo = download(t, { inRepo: true })
  const q = repo.run()
  assert.equal(q.status, 1)
  assert.match(q.stdout, /di dalam repo/)
  assert.ok(!fs.existsSync(repo.dest))
})
