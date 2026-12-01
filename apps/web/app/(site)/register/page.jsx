import { registrationMode } from '@publication-prepare/core'
import RegisterForm from '../../../components/auth/RegisterForm'

export const metadata = { title: 'Daftar | Forechek' }

export const dynamic = 'force-dynamic' // mode pendaftaran dibaca saat berjalan, bukan saat build

export default function RegisterPage() {
  const inviteRequired = registrationMode(process.env) === 'invite'
  return <RegisterForm inviteRequired={inviteRequired} googleEnabled={!inviteRequired && Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)} />
}
