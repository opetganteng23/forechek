'use strict'
// Sumber diagram Mermaid adalah data tak tepercaya. Dipakai peramban (sebelum dirender) dan server (sebelum disimpan);
// tanpa dependensi Node. Dirender hanya di peramban pemiliknya dengan mode ketat (D17-05).
const MAX_DIAGRAM_CHARS = 5000
const MAX_DIAGRAM_LINES = 200
const TYPES = ['flowchart', 'graph', 'sequenceDiagram', 'classDiagram', 'stateDiagram-v2', 'stateDiagram', 'erDiagram', 'gantt', 'pie', 'mindmap', 'timeline']

const FORBIDDEN = [
  [/%%\s*\{/, 'pengaturan tersemat (%%{ ... }%%)'],
  [/^[^\S\r\n\u2028\u2029]*---[^\S\r\n\u2028\u2029]*$/m, 'blok konfigurasi (---)'],
  [/^[^\S\r\n\u2028\u2029]*click\s/im, 'perintah click'],
  [/\b(href|callback)\b/i, 'tautan atau panggilan balik'],
  [/(javascript|vbscript|data|file|ftp|https?):(?=\S)/i, 'alamat atau skrip'], // "data: latih" (ada spasi) tetap boleh
  [/url\s*\(/i, 'url()'],
  [/@\{|\bimg\s*:/i, 'gambar atau atribut tersemat'],
  [/\$\$/, 'rumus ($$)'],
  [/<\s*[a-z/!?]/i, 'tag HTML']
]

// -> null bila aman, atau pesan alasan penolakan
function diagramProblem(source) {
  if (typeof source !== 'string' || !source.trim()) return 'Tulis sumber diagram terlebih dahulu.'
  if (source.length > MAX_DIAGRAM_CHARS || source.split('\n').length > MAX_DIAGRAM_LINES) return `Diagram maksimal ${MAX_DIAGRAM_CHARS} karakter dan ${MAX_DIAGRAM_LINES} baris.`
  const first = source.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('%%')) || ''
  if (!TYPES.includes(first.split(/[\s;]/)[0])) return `Baris pertama harus jenis diagram: ${TYPES.join(', ')}.`
  const text = source.replace(/<<\s*[A-Za-z]+\s*>>/g, '') // anotasi class diagram, mis. <<interface>>
  const hit = FORBIDDEN.find(([re]) => re.test(text))
  return hit ? `Tidak diizinkan: ${hit[1]}.` : null
}

module.exports = { diagramProblem, MAX_DIAGRAM_CHARS, MAX_DIAGRAM_LINES, DIAGRAM_TYPES: TYPES }
