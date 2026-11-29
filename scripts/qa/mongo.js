/* eslint-env node */
// MongoDB UJI sekali pakai untuk gerbang: basis data selalu kosong, hanya di 127.0.0.1, dikelola mongodb-memory-server-core.
//   node scripts/qa/mongo.js <port> <berkas-henti>
// Berhenti saat <berkas-henti> muncul. Binari mongod diambil dari cache mongodb-memory-server dan diunduh otomatis bila belum ada
// (perlu jaringan sekali). Untuk memakai binari yang sudah terpasang, setel MONGOMS_SYSTEM_BINARY.
const fs = require('node:fs')
const { MongoMemoryServer } = require('mongodb-memory-server-core')

const [port, stopFile] = process.argv.slice(2)
if (!port || !stopFile) {
  console.error('Pakai: node scripts/qa/mongo.js <port> <berkas-henti>')
  process.exit(2)
}

;(async () => {
  const server = await MongoMemoryServer.create({
    instance: { port: Number(port), ip: '127.0.0.1', storageEngine: 'wiredTiger' },
    binary: { version: process.env.MONGOMS_VERSION || '7.0.24' }
  })
  const actual = new URL(server.getUri()).port
  if (actual !== String(port)) throw new Error(`port ${port} tidak tersedia (mendapat ${actual})`)
  console.log('SIAP', server.getUri())
  const timer = setInterval(async () => {
    if (!fs.existsSync(stopFile)) return
    clearInterval(timer)
    await server.stop()
    process.exit(0)
  }, 500)
})().catch((e) => {
  console.error('GAGAL', e.message)
  process.exit(1)
})
