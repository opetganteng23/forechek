import { withApi, readJson } from '../../../../lib/api'
import { requireSuperAdmin } from '../../../../lib/adminService'
import { getStorageSettings, saveStorageSettings, figureTotalBytes } from '../../../../lib/storageSettings'

export const dynamic = 'force-dynamic'

// Batas total penyimpanan gambar: hanya SUPERADMIN.
const view = async (s) => ({ figureTotalMb: s.figureTotalMb, usedBytes: await figureTotalBytes() })

export const GET = withApi(async ({ session }) => {
  await requireSuperAdmin(session)
  return view(await getStorageSettings())
})

export const PUT = withApi(
  async ({ request, session }) => {
    const admin = await requireSuperAdmin(session)
    return view(await saveStorageSettings(admin.id, await readJson(request, 1_000)))
  },
  { rateLimit: { name: 'admin-storage', windowMs: 60_000, max: 30 } }
)
