'use strict'
// Tes deploy/scripts/prune.sh pada folder TIRUAN (tidak menyentuh server atau data nyata). Butuh bash.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const zlib = require('node:zlib')
const { spawnSync } = require('node:child_process')

const SCRIPT = path.join(__dirname, '..', 'scripts', 'prune.sh').replace(/\\/g, '/')
const gitBash = 'C:/Program Files/Git/bin/bash.exe' // di Windows, "bash" di PATH bisa berarti WSL
const BASH = process.platform === 'win32' && fs.existsSync(gitBash) ? gitBash : 'bash'
const DAY = 864e5
const OLD = ['20260101-000000', '20260102-000000']
const PREV = '20260103-000000'
const CUR = '20260104-000000'

function write(file, content = 'x', ageDays = 0) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
  const t = new Date(Date.now() - ageDays * DAY)
  fs.utimesSync(file, t, t)
}
// junction di Windows tidak butuh hak khusus; di Linux menjadi symlink biasa
const link = (target, at) => fs.symlinkSync(target, at, process.platform === 'win32' ? 'junction' : 'dir')

function mock({ releases = [...OLD, PREV, CUR], current = CUR } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-prune-'))
  for (const r of releases) write(path.join(root, 'releases', r, 'apps', 'web', '.next', 'BUILD_ID'))
  write(path.join(root, 'shared', '.env.local'), 'RAHASIA=1')
  if (current) link(path.join(root, 'releases', current), path.join(root, 'current'))
  return root
}
function prune(root, args = [], env = {}) {
  const r = spawnSync(BASH, [SCRIPT, ...args.map((a) => a.replace(/\\/g, '/'))], { encoding: 'utf8', env: { ...process.env, FORECHEK_ROOT: root.replace(/\\/g, '/'), ...env } })
  return { code: r.status, out: `${r.stdout}${r.stderr}` }
}
const ls = (...p) => fs.readdirSync(path.join(...p)).sort()

test('menyisakan tepat aktif dan sebelumnya; env bersama utuh', (t) => {
  const root = mock()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  // seperti rilis asli: rilis yang akan dihapus memuat pranala ke folder bersama; targetnya tidak boleh ikut terhapus
  link(path.join(root, 'shared'), path.join(root, 'releases', OLD[0], 'pranala-shared'))
  const r = prune(root, [path.join(root, 'releases', PREV)])
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(ls(root, 'releases'), [PREV, CUR])
  assert.equal(fs.readFileSync(path.join(root, 'shared', '.env.local'), 'utf8'), 'RAHASIA=1')
  assert.equal(prune(root, [path.join(root, 'releases', PREV)]).code, 0) // aman dijalankan ulang
  assert.deepEqual(ls(root, 'releases'), [PREV, CUR])
})

test('rilis sebelumnya yang dipakai adalah argumen, bukan sekadar yang terbaru', (t) => {
  const root = mock()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  assert.equal(prune(root, [path.join(root, 'releases', OLD[0])]).code, 0)
  assert.deepEqual(ls(root, 'releases'), [OLD[0], CUR])
})

test('tanpa argumen: aktif (walau bukan terbaru) dan rilis ter-build terbaru lainnya; rilis gagal build dihapus', (t) => {
  const root = mock({ current: PREV })
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  write(path.join(root, 'releases', '20260105-000000', 'package.json')) // build gagal: tanpa BUILD_ID
  assert.equal(prune(root).code, 0)
  assert.deepEqual(ls(root, 'releases'), [PREV, CUR])
})

test('argumen di luar releases atau sama dengan aktif diabaikan', (t) => {
  const root = mock()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const arg of [path.join(root, 'shared'), path.join(root, 'releases', CUR), '']) assert.equal(prune(root, [arg]).code, 0)
  assert.deepEqual(ls(root, 'releases'), [PREV, CUR])
  assert.ok(fs.existsSync(path.join(root, 'shared', '.env.local')))
})

test('folder yang namanya bukan cap waktu tidak disentuh', (t) => {
  const root = mock()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  write(path.join(root, 'releases', 'cadangan manual', 'catatan'))
  assert.equal(prune(root).code, 0)
  assert.deepEqual(ls(root, 'releases'), [PREV, CUR, 'cadangan manual'])
})

test('gagal-tertutup: current tidak ada, menunjuk ke luar releases, atau putus berarti tidak ada yang dihapus', (t) => {
  const roots = [mock({ current: null }), mock({ current: null }), mock({ current: null })]
  t.after(() => roots.forEach((r) => fs.rmSync(r, { recursive: true, force: true })))
  link(path.join(roots[1], 'shared'), path.join(roots[1], 'current'))
  link(path.join(roots[2], 'releases', 'tidak-ada'), path.join(roots[2], 'current'))
  for (const root of roots) {
    write(path.join(root, 'logs', 'build-1.log'), 'x', 30)
    const r = prune(root, [], { BUILD_LOG_KEEP: '0' })
    assert.notEqual(r.code, 0, r.out)
    assert.equal(ls(root, 'releases').length, 4)
    assert.deepEqual(ls(root, 'logs'), ['build-1.log'])
  }
})

test('cadangan: hapus yang tua, tetapi selalu simpan 3 terbaru; berkas lain utuh', (t) => {
  const root = mock()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'backups')
  for (const [name, age] of [['pra-a.archive.gz', 1], ['forechek-b.archive.gz', 20], ['pra-c.archive.gz', 30], ['forechek-d.archive.gz', 40], ['pra-e.archive.gz', 50], ['milik-lain.tgz', 90]]) write(path.join(dir, name), 'x', age)
  assert.equal(prune(root).code, 0)
  assert.deepEqual(ls(dir), ['forechek-b.archive.gz', 'milik-lain.tgz', 'pra-a.archive.gz', 'pra-c.archive.gz'])
  // semuanya baru: tidak ada yang dihapus
  for (let i = 0; i < 6; i++) write(path.join(dir, `pra-baru${i}.archive.gz`), 'x', 2)
  const before = ls(dir).filter((n) => n.includes('baru'))
  assert.equal(prune(root).code, 0)
  assert.deepEqual(ls(dir).filter((n) => n.includes('baru')), before)
})

test('log: simpan 5 log build, rotasi log besar tanpa mengganti berkas, batasi arsip 7 per log', (t) => {
  const root = mock()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const dir = path.join(root, 'logs')
  for (let i = 1; i <= 8; i++) write(path.join(dir, `build-${i}.log`), 'x', 20 - i)
  const big = 'baris\n'.repeat(100)
  write(path.join(dir, 'out.log'), big)
  write(path.join(dir, 'error.log'), 'kecil')
  for (let i = 1; i <= 9; i++) write(path.join(dir, `error__2026-01-0${i}_00-00-00.log.gz`), 'x', 20 - i)
  const inode = fs.statSync(path.join(dir, 'out.log')).ino
  const r = prune(root, [], { LOG_MAX_BYTES: '100' })
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(ls(dir).filter((n) => n.startsWith('build')), [4, 5, 6, 7, 8].map((i) => `build-${i}.log`))
  assert.equal(fs.statSync(path.join(dir, 'out.log')).size, 0)
  assert.equal(fs.statSync(path.join(dir, 'out.log')).ino, inode)
  const arc = ls(dir).filter((n) => n.startsWith('out__'))
  assert.equal(arc.length, 1)
  assert.equal(zlib.gunzipSync(fs.readFileSync(path.join(dir, arc[0]))).toString(), big)
  assert.equal(fs.readFileSync(path.join(dir, 'error.log'), 'utf8'), 'kecil')
  assert.deepEqual(ls(dir).filter((n) => n.startsWith('error__')).map((n) => n.slice(7, 17)), [3, 4, 5, 6, 7, 8, 9].map((i) => `2026-01-0${i}`))
})

test('tanpa folder cadangan dan log tetap berhasil', (t) => {
  const root = mock({ releases: [CUR] })
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const r = prune(root)
  assert.equal(r.code, 0, r.out)
  assert.deepEqual(ls(root, 'releases'), [CUR])
})
