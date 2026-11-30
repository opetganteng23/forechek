'use strict'
// Membuang komentar XML secara LINEAR. Satu pola "pembuka sampai penutup" melambat secara kuadratik pada banyak pembuka tanpa
// penutup, karena itu penutup dicari terpisah. Komentar tertutup dibuang berurutan; pembuka tanpa penutup dibiarkan (pemanggil
// menolaknya).
const CLOSE = /-->/g
function stripXmlComments(xml) {
  let out = ''
  let at = 0
  for (;;) {
    const open = xml.indexOf('<!--', at)
    if (open < 0) break
    CLOSE.lastIndex = open + 4
    if (!CLOSE.exec(xml)) break
    out += xml.slice(at, open)
    at = CLOSE.lastIndex
  }
  return out + xml.slice(at)
}

module.exports = { stripXmlComments }
