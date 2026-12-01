'use client'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'

// Pemberitahuan bagi akun yang emailnya belum terverifikasi: unggah gambar dan fitur AI ditolak server sampai terverifikasi.
export default function VerifyBanner() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState({ busy: false, text: '' })

  useEffect(() => {
    let alive = true
    apiFetch('/api/auth/me').then((me) => { if (alive && me.emailVerified === false) setEmail(me.email) }).catch(() => {})
    return () => { alive = false }
  }, [])

  if (!email) return null

  async function resend() {
    setState({ busy: true, text: '' })
    try {
      await apiFetch('/api/auth/resend-verification', { method: 'POST', body: { email } })
      setState({ busy: false, text: 'Tautan verifikasi dikirim. Periksa kotak masuk dan folder spam.' })
    } catch (e) {
      setState({ busy: false, text: e.message })
    }
  }

  return (
    <div role="status" data-testid="verify-banner" className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p>Email Anda belum terverifikasi. Unggah gambar dan fitur AI (chat, laporan, ekstraksi aturan, pemandu) baru dapat dipakai sesudah verifikasi.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary" disabled={state.busy} onClick={resend}>{state.busy ? 'Mengirim...' : 'Kirim ulang tautan verifikasi'}</button>
        {state.text && <span>{state.text}</span>}
      </div>
    </div>
  )
}
