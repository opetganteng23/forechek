import AdminPlans from '../../../../components/admin/AdminPlans'
import StorageCard from '../../../../components/admin/StorageCard'

export const metadata = { title: 'Harga paket | Forechek' }

export default function AdminPlansPage() {
  return (
    <>
      <AdminPlans />
      <StorageCard />
    </>
  )
}
