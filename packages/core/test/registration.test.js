const test = require('node:test')
const assert = require('node:assert')
const c = require('..')

test('mode pendaftaran: produksi tanpa nilai atau nilai asing berarti invite', () => {
  assert.equal(c.registrationMode({ NODE_ENV: 'production' }), 'invite')
  assert.equal(c.registrationMode({ NODE_ENV: 'production', REGISTRATION_MODE: '' }), 'invite')
  assert.equal(c.registrationMode({ NODE_ENV: 'production', REGISTRATION_MODE: 'Open' }), 'invite')
  assert.equal(c.registrationMode({ REGISTRATION_MODE: 'terbuka' }), 'invite')
  assert.equal(c.registrationMode({ NODE_ENV: 'production', REGISTRATION_MODE: 'open' }), 'open')
  assert.equal(c.registrationMode({}), 'open')
  const base = { NODE_ENV: 'production', MONGODB_URI: 'mongodb://h/db', NEXTAUTH_SECRET: 'a'.repeat(40), NEXTAUTH_URL: 'https://a.id', BASE_URL: 'https://a.id', TRUST_PROXY: 'true' }
  assert.ok(c.bootProblems({ ...base, REGISTRATION_MODE: 'bebas' }).errors.some((e) => /REGISTRATION_MODE/.test(e)))
  assert.ok(c.bootProblems({ ...base, REGISTRATION_MODE: 'open' }).warnings.some((e) => /REGISTRATION_MODE/.test(e)))
  assert.deepEqual(c.bootProblems(base).errors, [])
})

test('kode undangan: acak, berbentuk baku, hanya bentuk sah yang diterima, disimpan sebagai hash', () => {
  const codes = new Set(Array.from({ length: 500 }, () => c.newInviteCode()))
  assert.equal(codes.size, 500)
  for (const k of codes) assert.match(k, /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/)
  const k = [...codes][0]
  assert.equal(c.normalizeInviteCode(` ${k.toLowerCase().replace(/-/g, ' ')} `), k.replace(/-/g, ''))
  for (const bad of [undefined, null, 5, {}, '', 'ABCD', `${k}A`, '0000-0000-0000-0000', 'A'.repeat(100000)]) assert.equal(c.normalizeInviteCode(bad), null)
  assert.match(c.hashInviteCode(c.normalizeInviteCode(k)), /^[0-9a-f]{64}$/)
})
