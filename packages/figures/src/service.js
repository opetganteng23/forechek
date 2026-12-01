'use strict'
const { AppError } = require('@publication-prepare/core')
const { checkFigures, snippet, fileName, fileStem } = require('./checks')
const { diagramProblem } = require('./diagram')
const { mermaidToDrawio } = require('./drawio')

const MAX_FIGURES = 30
const MAX_USER_BYTES = 25 * 1024 * 1024 // per akun; sekaligus batas tertinggi satu paper
const LABEL_RE = /^[a-z][a-z0-9:_-]{0,59}$/

const bad = (message, code) => new AppError('VALIDATION_ERROR', message, { details: { code } })
const notFound = () => new AppError('NOT_FOUND', 'Data tidak ditemukan')
const conflict = (message, code) => new AppError('CONFLICT', message, { details: { code } })
const clean = (v, max, field) => {
  if (typeof v !== 'string') throw bad(`${field} tidak valid`, 'FIELD_INVALID')
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (s.length > max) throw bad(`${field} maksimal ${max} karakter`, 'FIELD_INVALID')
  return s
}

// Layanan gambar. store selalu difilter userId + projectId: list (tanpa data), get(…, id, {data}), insert, update, remove,
// usage(userId, projectId) -> {count, userBytes}; totalBytes() -> seluruh akun; totalLimit() -> batas dari admin. insert/update melempar {duplicate:true} bila stem bentrok.
function createFigureService({ store, projects, process: processImage, parseDrawio }) {
  async function owned(userId, projectId, { write = false } = {}) {
    const p = await projects.get(userId, projectId)
    if (write && p.project.status !== 'active') throw conflict('Paper diarsipkan. Pulihkan sebelum mengubah gambar.', 'ARCHIVED')
    return p
  }
  const view = (f, format) => ({ id: String(f.id), name: f.name, label: f.label, caption: f.caption, altText: f.altText, mime: f.mime, width: f.width, height: f.height, bytes: f.bytes, createdAt: f.createdAt, fileName: fileName(f), snippet: snippet(f, format), warnings: f.warnings || [], diagramSource: f.diagramSource || '' })

  async function list(userId, projectId) {
    const { version } = await owned(userId, projectId)
    const figures = await store.list(userId, projectId)
    const format = version ? version.format : 'markdown'
    return { figures: figures.map((f) => view(f, format)), checks: checkFigures(figures.map((f) => ({ ...f, id: String(f.id) })), version ? version.source : ''), limits: { count: MAX_FIGURES, userBytes: MAX_USER_BYTES }, format }
  }

  async function add(userId, projectId, bytes, rawName) {
    const { version } = await owned(userId, projectId, { write: true })
    const name = String(rawName || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120)
    if (!/\.(png|jpe?g)$/i.test(name)) throw bad('Hanya berkas .png, .jpg, atau .jpeg yang diterima', 'TYPE_REJECTED')
    const before = await store.usage(userId, projectId)
    if (before.count >= MAX_FIGURES) throw conflict(`Paling banyak ${MAX_FIGURES} gambar per paper`, 'TOO_MANY_FIGURES')
    const img = await processImage(bytes)
    if (before.userBytes + img.data.length > MAX_USER_BYTES) throw conflict('Total gambar akun Anda melebihi 25 MB. Hapus gambar yang tidak dipakai.', 'USER_QUOTA')
    const limit = await store.totalLimit()
    if ((await store.totalBytes()) + img.data.length > limit) throw conflict('Ruang penyimpanan gambar layanan sedang penuh. Hubungi pengelola.', 'TOTAL_QUOTA')
    for (let n = before.count + 1; n <= before.count + MAX_FIGURES + 1; n++) {
      const label = `fig:gambar-${n}`
      try {
        const f = await store.insert({ userId, projectId, name, label, stem: fileStem(label), caption: '', altText: '', mime: img.mime, width: img.width, height: img.height, bytes: img.data.length, data: img.data, warnings: img.warnings })
        // pemeriksaan ulang sesudah menyimpan: unggahan serentak tidak boleh melewati batas
        const after = await store.usage(userId, projectId)
        const over = after.count > MAX_FIGURES ? 'TOO_MANY_FIGURES' : after.userBytes > MAX_USER_BYTES ? 'USER_QUOTA' : (await store.totalBytes()) > limit ? 'TOTAL_QUOTA' : null
        if (over) {
          await store.remove(userId, projectId, f.id)
          throw conflict('Batas jumlah atau ukuran gambar terlampaui', over)
        }
        return view(f, version ? version.format : 'markdown')
      } catch (err) {
        if (!err || !err.duplicate) throw err
      }
    }
    throw conflict('Label gambar bentrok. Coba lagi.', 'LABEL_TAKEN')
  }

  async function update(userId, projectId, id, input = {}) {
    await owned(userId, projectId, { write: true })
    const patch = {}
    if (input.caption !== undefined) patch.caption = clean(input.caption, 500, 'Keterangan')
    if (input.altText !== undefined) patch.altText = clean(input.altText, 500, 'Teks alternatif')
    if (input.label !== undefined) {
      const label = clean(input.label, 60, 'Label').toLowerCase()
      if (!LABEL_RE.test(label)) throw bad('Label diawali huruf dan hanya memuat huruf, angka, titik dua, garis bawah, atau tanda hubung', 'LABEL_INVALID')
      patch.label = label
      patch.stem = fileStem(label)
    }
    if (input.diagramSource !== undefined) {
      const problem = input.diagramSource === '' ? null : diagramProblem(input.diagramSource)
      if (problem) throw bad(problem, 'DIAGRAM_INVALID')
      patch.diagramSource = input.diagramSource
    }
    if (!Object.keys(patch).length) throw bad('Tidak ada perubahan', 'FIELD_INVALID')
    try {
      if (!(await store.update(userId, projectId, id, patch))) throw notFound()
    } catch (err) {
      if (err && err.duplicate) throw conflict('Label itu sudah dipakai gambar lain', 'LABEL_TAKEN')
      throw err
    }
    return { saved: true }
  }

  async function remove(userId, projectId, id) {
    await owned(userId, projectId, { write: true })
    if (!(await store.remove(userId, projectId, id))) throw notFound()
    return { deleted: true }
  }

  async function file(userId, projectId, id) {
    await owned(userId, projectId)
    const f = await store.get(userId, projectId, id)
    if (!f) throw notFound()
    return { data: f.data, mime: f.mime, fileName: fileName(f) }
  }

  // Impor draw.io: hanya mengembalikan sumber diagram untuk ditinjau; tidak ada yang disimpan.
  async function importDrawio(userId, projectId, bytes) {
    await owned(userId, projectId, { write: true })
    return parseDrawio(bytes)
  }

  async function drawio(userId, projectId, id) {
    await owned(userId, projectId)
    const f = await store.get(userId, projectId, id)
    if (!f) throw notFound()
    if (!f.diagramSource) throw bad('Gambar ini tidak dibuat dari diagram', 'NO_DIAGRAM')
    return { ...mermaidToDrawio(f.diagramSource), fileName: `${fileStem(f.label)}.drawio` }
  }

  return { list, add, update, remove, file, importDrawio, drawio }
}

module.exports = { createFigureService, MAX_FIGURES, MAX_USER_BYTES }
