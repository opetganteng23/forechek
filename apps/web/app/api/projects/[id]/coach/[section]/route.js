import { withApi, readJson } from '../../../../../../lib/api'
import { coachService } from '../../../../../../lib/coachService'

export const dynamic = 'force-dynamic'

// Simpan jawaban penulis untuk satu bagian.
export const PUT = withApi(
  async ({ request, session, params }) => {
    const { answers } = await readJson(request, 40_000)
    return (await coachService()).saveAnswers(session.user.id, params.id, params.section, answers)
  },
  { rateLimit: { name: 'coach-answers', windowMs: 60_000, max: 60 } }
)

export const DELETE = withApi(async ({ session, params }) => (await coachService()).clear(session.user.id, params.id, params.section))
