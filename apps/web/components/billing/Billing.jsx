'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '../../lib/clientApi'
import { useConfirm } from '../providers/ConfirmProvider'
import { Alert, Field, inputClass } from '../auth/ui'
import { Card, ErrorState, PageHeader, Skeleton } from '../ui'

const STATUS = { pending: 'Menunggu pembayaran', paid: 'Lunas', failed: 'Gagal', expired: 'Kedaluwarsa atau dibatalkan', refunded: 'Dana dikembalikan' }
const PLAN = { free: 'Trial (gratis)', pro: 'Pro', institutional: 'Institusi' }
const ORDER_PLAN = { pro_monthly: 'Pro 30 hari', pro_yearly: 'Pro 365 hari', institutional: 'Institusi 365 hari', uji: 'Paket uji 1 hari' }
const rupiah = (n) => `Rp ${Number(n).toLocaleString('id-ID')}`
const when = (d) => (d ? new Date(d).toLocaleString('id-ID') : '-')

// Memuat Snap.js sekali. Kunci client memang publik; paket diaktifkan HANYA oleh server sesudah notifikasi Midtrans.
function loadSnap(src, clientKey) {
  if (window.snap) return Promise.resolve(window.snap)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.setAttribute('data-client-key', clientKey)
    s.onload = () => (window.snap ? resolve(window.snap) : reject(new Error('snap')))
    s.onerror = () => { s.remove(); reject(new Error('snap')) }
    document.body.appendChild(s)
  })
}

export default function Billing() {
  const confirm = useConfirm()
  const [data, setData] = useState(null)
  const [orders, setOrders] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState({ kind: 'error', text: '' })
  const [busy, setBusy] = useState('')
  const [fallback, setFallback] = useState('')
  const [testPrice, setTestPrice] = useState('')
  const alive = useRef(true)

  const load = useCallback(async () => {
    setError('')
    try {
      const [cfg, hist] = await Promise.all([apiFetch('/api/payments/config'), apiFetch('/api/payments/history')])
      if (!alive.current) return
      setData(cfg)
      setOrders(hist.orders)
      if (cfg.test) setTestPrice(cfg.test.priceIdr === null ? '' : String(cfg.test.priceIdr))
    } catch (e) {
      if (alive.current) setError(e.message)
    }
  }, [])
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false } }, [load])

  const say = (text, kind = 'success') => setNotice({ kind, text })

  async function pay(order) {
    setFallback('')
    try {
      const snap = await loadSnap(data.snapJsUrl, data.clientKey)
      const after = (text, kind) => () => { say(text, kind); load() }
      snap.pay(order.token, {
        onSuccess: after('Pembayaran diterima Midtrans. Paket aktif sesudah server menerima konfirmasi, biasanya dalam beberapa menit. Tekan Periksa status.'),
        onPending: after('Pesanan menunggu pembayaran. Selesaikan sesuai petunjuk Midtrans.', 'info'),
        onError: after('Pembayaran gagal di Midtrans. Pesanan dapat dicoba lagi.', 'error'),
        onClose: after('Jendela pembayaran ditutup. Pesanan masih tersimpan.', 'info')
      })
    } catch {
      setFallback(order.redirectUrl)
      say('Jendela pembayaran tidak dapat dimuat. Pakai tautan halaman pembayaran di bawah.', 'error')
    }
  }

  async function run(key, fn) {
    if (busy) return
    setBusy(key)
    setNotice({ kind: 'error', text: '' })
    try { await fn() } catch (e) { say(e.message, 'error'); await load() } finally { setBusy('') }
  }

  const buy = (offer) => run(offer.plan, async () => {
    if (!(await confirm({ title: `Beli ${offer.label}?`, message: `Total ${rupiah(offer.priceIdr)}.${data.production ? ' Pembayaran memakai uang sungguhan.' : ' Mode uji, bukan uang sungguhan.'}`, confirmText: 'Ya, lanjut bayar' }))) return
    const d = await apiFetch('/api/payments/create', { method: 'POST', body: { plan: offer.plan } })
    await load()
    await pay(d.order)
  })

  const check = (id) => run(id, async () => {
    const d = await apiFetch(`/api/payments/orders/${id}`)
    await load()
    say(`Status pesanan: ${STATUS[d.order.status]}.`, 'info')
  })

  const cancel = (id) => run(id, async () => {
    if (!(await confirm({ title: 'Batalkan pesanan?', message: 'Tautan pembayaran pesanan ini dimatikan. Jangan batalkan bila Anda sudah membayar.', confirmText: 'Ya, batalkan', tone: 'danger' }))) return
    await apiFetch(`/api/payments/orders/${id}/cancel`, { method: 'POST' })
    await load()
    say('Pesanan dibatalkan.')
  })

  const saveTest = (e) => {
    e.preventDefault()
    run('harga-uji', async () => {
      await apiFetch('/api/admin/payment-test', { method: 'PUT', body: { priceIdr: testPrice === '' ? null : Number(testPrice) } })
      await load()
      say('Harga paket uji disimpan.')
    })
  }

  if (error) return <div><PageHeader title="Paket dan pembayaran" /><ErrorState message={error} onRetry={load} /></div>
  if (!data) return <div><PageHeader title="Paket dan pembayaran" /><Skeleton className="h-40 w-full" /></div>

  return (
    <div>
      <PageHeader title="Paket dan pembayaran" description="Pembayaran diproses Midtrans. Paket aktif otomatis sesudah pembayaran dikonfirmasi." />
      <p className="mb-4 text-sm text-ink-soft" data-testid="paket-aktif">Paket Anda: <strong>{PLAN[data.plan]}</strong>{data.endDate ? `, berlaku sampai ${when(data.endDate)}` : ''}.</p>
      <div className="mb-4"><Alert kind={notice.kind}>{notice.text}</Alert></div>
      {fallback && <p className="mb-4 text-sm"><a className="font-medium underline" href={fallback} target="_blank" rel="noopener noreferrer" data-testid="tautan-bayar">Buka halaman pembayaran Midtrans</a></p>}

      <div className="space-y-6">
        <Card title="Pilih paket">
          {!data.enabled ? <p className="text-sm text-ink-faint">Pembayaran belum tersedia.</p>
            : data.offers.length === 0 ? <p className="text-sm text-ink-faint">Paket berbayar belum tersedia.</p> : (
              <ul className="grid gap-4 sm:grid-cols-2">
                {data.offers.map((o) => (
                  <li key={o.plan} className="rounded-xl border border-base-border p-4" data-testid={`paket-${o.plan}`}>
                    <p className="font-semibold text-ink">{o.label}</p>
                    {o.test && <p className="text-xs text-amber-800">Hanya terlihat oleh superadmin.</p>}
                    <p className="mt-1 text-lg text-ink">{rupiah(o.priceIdr)}</p>
                    <button type="button" className="btn-primary mt-3" disabled={Boolean(busy)} onClick={() => buy(o)}>{busy === o.plan ? 'Menyiapkan...' : 'Beli paket ini'}</button>
                  </li>
                ))}
              </ul>
            )}
        </Card>

        <Card title="Pesanan Anda">
          {orders.length === 0 ? <p className="text-sm text-ink-faint">Belum ada pesanan.</p> : (
            <ul className="divide-y divide-base-border">
              {orders.map((o) => (
                <li key={o.orderId} className="py-3" data-testid="pesanan">
                  <p className="text-sm font-medium text-ink">{ORDER_PLAN[o.plan] || o.plan}, {rupiah(o.amount)}: <span data-testid="status-pesanan">{STATUS[o.status]}</span></p>
                  <p className="break-all text-xs text-ink-faint">Nomor {o.orderId}, dibuat {when(o.createdAt)}{o.paidAt ? `, lunas ${when(o.paidAt)}` : ''}</p>
                  {o.review && <p className="text-xs text-amber-800">Perlu diperiksa pengelola: {o.review}.</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {o.status === 'pending' && o.token && <button type="button" className="btn-primary btn-sm" disabled={Boolean(busy) || !data.enabled} onClick={() => run(o.orderId, () => pay(o))}>Lanjutkan pembayaran</button>}
                    <button type="button" className="btn-secondary btn-sm" disabled={Boolean(busy)} onClick={() => check(o.orderId)}>Periksa status</button>
                    {o.status === 'pending' && <button type="button" className="btn-secondary btn-sm" disabled={Boolean(busy)} onClick={() => cancel(o.orderId)}>Batalkan pesanan</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {data.test && (
          <Card title="Paket uji (superadmin)" description="Untuk satu pembelian percobaan. Kosongkan untuk menonaktifkan.">
            <form onSubmit={saveTest} className="flex flex-wrap items-end gap-3" aria-label="Harga paket uji">
              <div className="max-w-xs"><Field label="Harga paket uji (Rp, 1000 sampai 100000)" id="uji-harga"><input id="uji-harga" type="number" min={1000} max={100000} className={inputClass} value={testPrice} onChange={(e) => setTestPrice(e.target.value)} /></Field></div>
              <button type="submit" className="btn-secondary" disabled={Boolean(busy)}>Simpan harga uji</button>
            </form>
          </Card>
        )}
      </div>
    </div>
  )
}
