import { customFreshness } from '@publication-prepare/targets/src/rules'
import { getVenue } from './venueService'
import { targetService } from './targetService'

// Profil dari aturan TERKONFIRMASI milik paper ini, hanya bila paper memilih target dari berkas pengguna.
export async function customTarget(project, userId) {
  if (project.targetMode !== 'custom') return null
  const t = await (await targetService()).confirmedProfile(userId, String(project._id))
  return t ? { profile: t.profile, freshness: customFreshness(), version: t.version } : null
}

// Sumber aturan pemeriksaan sebuah paper: target dari berkas pengguna, venue bawaan, atau aturan umum.
export async function rulesForProject(project, userId) {
  if (project.targetMode === 'custom') {
    const c = await customTarget(project, userId)
    return c ? { profile: c.profile, key: `custom@${c.version}` } : { profile: null, key: 'general' }
  }
  if (project.venueSlug) {
    const v = await getVenue(project.venueSlug)
    if (v) return { profile: v.profile, key: `venue:${v.profile.slug}@${v.profile.version}` }
  }
  return { profile: null, key: 'general' }
}

export async function hasTarget(project, userId) {
  if (project.targetMode === 'custom') return Boolean(await customTarget(project, userId))
  return Boolean(project.venueSlug)
}
