import { AppError, checkQuota, effectivePlan } from '@publication-prepare/core'
import { recordUsage, loadAiConfig, createProviderFromEnv } from '@publication-prepare/ai'
import { getQuota } from './planSettings'
import { ledger, usageStore } from './chatService'

// Penyedia AI dan penagihan untuk fitur bantu satu-giliran (target, pemandu): kuota yang sama dengan Chat.
let provider
export function assistant() {
  try {
    const cfg = loadAiConfig(process.env)
    const model = cfg.models.report || cfg.models.chat
    if (!model) return null
    provider = provider || createProviderFromEnv(process.env)
    return { provider, model }
  } catch {
    return null
  }
}

export const quotaBilling = (task) => ({
  async preflight(userId, estimatedTokens) {
    const u = await usageStore.getUser(userId)
    const q = checkQuota({ plan: effectivePlan(u.subscription), usage: u.usage, limits: await getQuota(), estimatedTokens })
    if (!q.allowed) throw new AppError('QUOTA_EXCEEDED', q.reason === 'messages' ? 'Kuota pesan bulan ini habis' : 'Kuota token bulan ini habis', { details: { reason: q.reason, limit: q.limit, provisional: true } })
  },
  async record({ userId, projectId, runId, status, usage, provider: name, model, errorCode }) {
    await recordUsage({ ledger, usageStore, userId, projectId, messageId: runId, attempt: 1, requestId: String(runId), provider: name, model, status, usage, hasText: status === 'completed', errorCode, task })
  }
})
