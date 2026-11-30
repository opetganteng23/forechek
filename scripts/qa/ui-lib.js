/* eslint-env node, browser */
// Pembantu skrip UI (ui_*.js). Butuh server uji (scripts/dev-srv.sh), MongoDB UJI, dan Chrome atau Chromium terpasang.
//   BASE_URL, MONGODB_URI, CHROME (jalur peramban), SCREENSHOT_DIR (bawaan .qa-out/screenshots).
const fs = require('node:fs')
const path = require('node:path')
const lib = require('puppeteer-core')
const { MongoClient, ObjectId } = require('mongodb')

const puppeteer = lib.default || lib
const root = path.join(__dirname, '..', '..')
const BASE = process.env.BASE_URL || 'http://localhost:3000'
const MONGO = process.env.MONGODB_URI || 'mongodb://localhost:27017/publikasi_db'
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => fs.existsSync(f))
const OUT = path.join(process.env.SCREENSHOT_DIR || path.join(root, '.qa-out', 'screenshots'), 'ui')
const PASSWORD = 'Passw0rd!long1'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
const rec = (name, ok, info = '') => { results.push(Boolean(ok)); console.log(ok ? 'PASS' : 'FAIL', name, info) }

const body = (p) => p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))
const waitText = (p, t, ms = 30000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout: ms, polling: 200 }, t).then(() => true, () => false)
const autoConfirm = (p) => p.waitForSelector('[data-testid=confirm-ok]', { timeout: 900 }).then((el) => el.click(), () => {})
// Klik elemen pertama yang teksnya diawali `text`; tombol aksi (bukan tab) menyetujui dialog konfirmasi bila muncul.
async function clickText(p, sel, text) {
  const ok = await p.evaluate((sel, text) => {
    const el = [...document.querySelectorAll(sel)].find((e) => e.innerText.trim().startsWith(text) && !e.disabled)
    if (el) { el.click(); return true } return false
  }, sel, text)
  if (ok && !/^(Lihat|Tutup|Usulan|Edit|Ekspor|Indikator|Versi|Kesiapan|Referensi|Chat|Naskah|Pengaturan)/.test(text)) await autoConfirm(p)
  return ok
}
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const shot = (p, name, opts = {}) => p.screenshot({ path: path.join(OUT, name), ...opts })

// Tangkapan 1440x900 dan 390x844 ke folder bernama; mengembalikan daftar halaman yang meluap ke samping.
async function shoot(p, folder, name) {
  const dir = path.join(OUT, '..', folder)
  fs.mkdirSync(dir, { recursive: true })
  const over = []
  for (const [label, size] of [['1440x900', { width: 1440, height: 900 }], ['390x844', { width: 390, height: 844 }]]) {
    await p.setViewport(size); await sleep(400)
    await p.screenshot({ path: path.join(dir, `${name}-${label}.png`) })
    const px = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    if (px > 1) over.push(`${name}@${label}: ${px}px`)
  }
  await p.setViewport({ width: 1280, height: 900 })
  return over
}

async function register(db, { name, email, password = PASSWORD, ip }) {
  await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ name, email, password }) })
  await db.collection('users').updateOne({ email }, { $set: { emailVerified: true } })
  return db.collection('users').findOne({ email })
}

async function login(P, email, password = PASSWORD, settle = 2500) {
  await P.goto(BASE + '/login', { waitUntil: 'networkidle2' }); await sleep(settle)
  await P.type('input[type=email]', email); await P.type('input[type=password]', password); await P.keyboard.press('Enter')
  await P.waitForFunction(() => location.pathname.startsWith('/dashboard'), { timeout: 60000, polling: 200 })
}

// Menjalankan satu skrip: menyiapkan MongoDB dan peramban, mencetak TOTAL, keluar non-nol bila ada yang gagal.
function run(main) {
  ;(async () => {
    if (!CHROME) throw new Error('Chrome tidak ditemukan; setel CHROME')
    fs.mkdirSync(OUT, { recursive: true })
    const mc = await MongoClient.connect(MONGO)
    const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] })
    try {
      const P = await browser.newPage(); P.setDefaultTimeout(90000)
      await P.setViewport({ width: 1280, height: 900 })
      const errors = []; const csp = []
      P.on('pageerror', (e) => errors.push(String(e)))
      P.on('console', (m) => { if (/Content Security Policy|Refused to (load|execute|apply)/i.test(m.text())) csp.push(m.text().slice(0, 200)) })
      P.on('dialog', (d) => d.accept())
      await main({ P, db: mc.db(), errors, csp })
    } finally {
      await browser.close(); await mc.close()
    }
    const passed = results.filter(Boolean).length
    console.log(`TOTAL ${passed}/${results.length} PASS`)
    process.exit(passed === results.length && results.length ? 0 : 1)
  })().catch((e) => { console.error('FATAL', e.message); process.exit(1) })
}

module.exports = { root, BASE, MONGO, PASSWORD, ObjectId, sleep, rec, body, waitText, autoConfirm, clickText, noOverflow, shot, shoot, register, login, run }
