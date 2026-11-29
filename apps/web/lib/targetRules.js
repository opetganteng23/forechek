import { getVenue } from './venueService'

// Sumber aturan pemeriksaan sebuah paper: venue bawaan, atau aturan umum. (Tahap 10 menambah target dari berkas pengguna.)
export async function rulesForProject(project) {
  if (project.venueSlug) {
    const v = await getVenue(project.venueSlug)
    if (v) return { profile: v.profile, key: `venue:${v.profile.slug}@${v.profile.version}` }
  }
  return { profile: null, key: 'general' }
}

export function hasTarget(project) {
  return Boolean(project.venueSlug)
}
