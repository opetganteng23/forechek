// Saklar pendaftaran. 'open': siapa pun boleh mendaftar. 'invite': wajib kode undangan sekali pakai.
// Gagal-tertutup: di produksi, kosong atau tidak dikenal berarti 'invite'.
const crypto = require('node:crypto')

const REGISTRATION_MODES = ['open', 'invite']

function registrationMode(env = process.env) {
  const v = env.REGISTRATION_MODE
  if (REGISTRATION_MODES.includes(v)) return v
  if (v) return 'invite'
  return env.NODE_ENV === 'production' ? 'invite' : 'open'
}

// Tanpa huruf dan angka yang mudah tertukar (0 O 1 I L). 16 karakter dari 31 simbol: sekitar 79 bit.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function newInviteCode() {
  let s = ''
  for (let i = 0; i < 16; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)]
  return s.match(/.{4}/g).join('-')
}

// Bentuk baku untuk pencocokan: huruf besar tanpa tanda hubung dan spasi. null bila bukan bentuk kode.
function normalizeInviteCode(input) {
  if (typeof input !== 'string' || input.length > 64) return null
  const s = input.toUpperCase().replace(/[\s-]+/g, '')
  return s.length === 16 && [...s].every((c) => ALPHABET.includes(c)) ? s : null
}

const hashInviteCode = (normalized) => crypto.createHash('sha256').update(normalized).digest('hex')

module.exports = { REGISTRATION_MODES, registrationMode, newInviteCode, normalizeInviteCode, hashInviteCode }
