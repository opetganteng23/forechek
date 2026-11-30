'use strict'
// Membuang komentar XML secara LINEAR. Pola /<!--[\s\S]*?-->/g melambat secara kuadratik pada banyak "<!--" tanpa penutup.
// Hasil sama: komentar yang tertutup dibuang berurutan; pembuka tanpa penutup dibiarkan (pemanggil menolaknya).
function stripXmlComments(xml) {
  let out = ''
  let at = 0
  for (;;) {
    const open = xml.indexOf('<!--', at)
    if (open < 0) break
    const close = xml.indexOf('-->', open + 4)
    if (close < 0) break
    out += xml.slice(at, open)
    at = close + 3
  }
  return out + xml.slice(at)
}

module.exports = { stripXmlComments }
