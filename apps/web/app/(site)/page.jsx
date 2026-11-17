import Link from 'next/link'
import { getPlanSettings } from '../../lib/planSettings'
import PaperBackdrop from '../../components/layout/PaperBackdrop'
import { HeroIllustration, StepArt, ReadinessScreen, ApprovalFlow, Icon } from '../../components/landing/Illustrations'
import { PROBLEMS, STEPS, FEATURES, PILLARS, LIMITS, FAQ } from '../../components/landing/content.mjs'

export const metadata = {
  title: 'Forechek | Persiapan naskah ilmiah sebelum submit',
  description: 'Periksa kesiapan naskah terhadap aturan venue, verifikasi referensi, dan siapkan paket LaTeX untuk Overleaf. Anda yang memutuskan setiap perubahan.'
}

const fmt = (n) => Number(n).toLocaleString('id-ID')

function SectionTitle({ id, kicker, title, children }) {
  return (
    <div id={id} className="mx-auto max-w-2xl scroll-mt-20 text-center">
      {kicker && <p className="text-xs font-semibold uppercase tracking-widest text-ink-faint">{kicker}</p>}
      <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h2>
      {children && <p className="mt-3 text-sm leading-6 text-ink-soft sm:text-[1rem]">{children}</p>}
    </div>
  )
}

export default async function Landing() {
  const cfg = await getPlanSettings() // harga, kuota, dan jatah trial diatur superadmin (default dari konfigurasi)
  const payOn = Boolean(process.env.MIDTRANS_SERVER_KEY)
  const priceLine = (p) => (p.priceMonthlyIdr === 0 ? 'Gratis' : p.priceMonthlyIdr === null ? 'Harga belum ditetapkan' : `Rp ${fmt(p.priceMonthlyIdr)} per bulan`)
  const plans = ['free', 'pro', 'institutional'].map((k) => {
    const p = cfg.plans[k]
    return {
      key: k,
      name: p.name,
      price: priceLine(p),
      note: p.note,
      lines: [
        ...(k === 'free' ? [`${cfg.trialPapers} paper per akun, seumur akun`] : []),
        ...(p.priceYearlyIdr ? [`Rp ${fmt(p.priceYearlyIdr)} per tahun`] : []),
        `${fmt(p.tokensPerMonth)} token AI per bulan`,
        `${fmt(p.messagesPerMonth)} pesan chat per bulan`,
        ...p.features
      ],
      cta: k === 'free' ? { href: '/register', label: 'Daftar gratis' } : payOn && p.priceMonthlyIdr ? { href: '/register', label: 'Daftar untuk berlangganan' } : null
    }
  })

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-base-border">
        <PaperBackdrop only={[1, 3]} />
        <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-2 lg:gap-12 lg:px-8 lg:py-24">
          <div className="text-center lg:text-left">
            <p className="inline-block rounded-md border border-base-border bg-white px-3 py-1 text-xs text-ink-soft">Akses awal (beta)</p>
            <h1 className="mt-5 text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">Siapkan naskah ilmiah dengan teliti sebelum submit</h1>
            <p className="mx-auto mt-5 max-w-xl text-[1rem] leading-7 text-ink-soft lg:mx-0">
              Periksa kesiapan naskah, verifikasi referensi, lalu ekspor ke Overleaf. Anda yang memutuskan setiap perubahan.
            </p>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <Link href="/register" className="btn-primary px-6 py-3 text-[1rem]">Coba gratis: {cfg.trialPapers} paper</Link>
              <Link href="/#cara-kerja" className="btn-secondary px-6 py-3 text-[1rem]">Lihat cara kerja</Link>
            </div>
            <p className="mt-4 text-xs text-ink-faint">Tanpa kartu kredit.</p>
          </div>
          <div className="mx-auto w-full max-w-md lg:max-w-none">
            <HeroIllustration />
          </div>
        </div>
      </section>

      {/* Masalah */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8" aria-labelledby="masalah">
        <h2 id="masalah" className="sr-only">Masalah yang diselesaikan</h2>
        <ul className="grid gap-6 md:grid-cols-3">
          {PROBLEMS.map((p) => (
            <li key={p.title} className="flex items-start gap-4">
              <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-base-border bg-white text-ink-soft"><Icon name={p.icon} /></span>
              <div>
                <h3 className="text-[1rem] font-semibold text-ink">{p.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-soft">{p.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Cara kerja */}
      <section className="border-y border-base-border bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <SectionTitle id="cara-kerja" kicker="Cara kerja" title="Empat langkah ke paket siap unggah" />
          <div className="relative mt-12">
            <div className="absolute left-[12.5%] right-[12.5%] top-7 hidden h-px bg-base-border lg:block" aria-hidden="true" />
            <ol className="relative grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex flex-col items-center text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full border border-base-border bg-white text-2xl font-semibold text-logo-teal">{i + 1}</span>
                  <div className="mt-5 flex h-24 w-full items-center justify-center"><StepArt name={s.art} /></div>
                  <h3 className="mt-3 text-[1rem] font-semibold text-ink">{s.title}</h3>
                  <p className="mt-1 max-w-[16rem] text-sm leading-6 text-ink-soft">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Fitur */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <SectionTitle id="fitur" kicker="Fitur" title="Yang tersedia saat ini" />
        <div className="mt-12 grid items-center gap-10 lg:grid-cols-2">
          <ul className="grid gap-4 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <li key={f.title} className="card p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-base text-logo-teal"><Icon name={f.icon} /></span>
                <h3 className="mt-3 text-[1rem] font-semibold text-ink">{f.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-soft">{f.text}</p>
              </li>
            ))}
          </ul>
          <ReadinessScreen />
        </div>
      </section>

      {/* Integritas */}
      <section className="border-y border-base-border bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <SectionTitle kicker="Prinsip integritas" title="Naskah Anda tetap jujur" />
          <ul className="mt-12 grid gap-6 md:grid-cols-3">
            {PILLARS.map((p) => (
              <li key={p.title} className="text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-base-border bg-base text-logo-teal"><Icon name={p.icon} size={26} /></span>
                <h3 className="mt-4 text-[1rem] font-semibold text-ink">{p.title}</h3>
                <p className="mx-auto mt-1 max-w-xs text-sm leading-6 text-ink-soft">{p.text}</p>
              </li>
            ))}
          </ul>
          <div className="mx-auto mt-12 max-w-3xl"><ApprovalFlow /></div>
          <div className="mx-auto mt-14 max-w-xl rounded-xl border border-base-border bg-base p-6">
            <h3 className="text-sm font-semibold text-ink">Yang tidak dilakukan Forechek</h3>
            <ul className="mt-3 space-y-2 text-sm text-ink-soft">
              {LIMITS.map((l) => (
                <li key={l} className="flex gap-3">
                  <span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-ink-faint" aria-hidden="true" />
                  <span>{l}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Harga */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <SectionTitle id="harga" kicker="Harga" title="Paket dan kuota">
          {cfg.customized ? 'Harga dan kuota ditetapkan pengelola dan dapat berubah.' : 'Kuota di bawah masih sementara (provisional). Harga paket berbayar belum ditetapkan.'}
        </SectionTitle>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {plans.map((p) => (
            <div key={p.key} className="card flex flex-col p-6">
              <h3 className="text-lg font-semibold text-ink">{p.name}</h3>
              <p className="mt-2 text-xl font-semibold text-ink">{p.price}</p>
              {p.note && <p className="mt-1 text-sm text-ink-faint">{p.note}</p>}
              <ul className="mt-5 flex-1 space-y-2 text-sm text-ink-soft">
                {p.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              {p.cta ? <Link href={p.cta.href} className="btn-primary mt-6">{p.cta.label}</Link> : <p className="mt-6 text-xs text-ink-faint">Belum tersedia untuk dibeli.</p>}
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-base-border bg-white">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
          <SectionTitle id="faq" kicker="FAQ" title="Pertanyaan yang sering diajukan" />
          <div className="mt-10 divide-y divide-base-border rounded-xl border border-base-border">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="cursor-pointer list-none text-sm font-medium text-ink">
                  <span className="flex items-start justify-between gap-4">
                    <span>{f.q}</span>
                    <span className="text-ink-faint group-open:hidden" aria-hidden="true">+</span>
                    <span className="hidden text-ink-faint group-open:inline" aria-hidden="true">-</span>
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-6 text-ink-soft">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA penutup */}
      <section className="relative overflow-hidden border-t border-base-border">
        <PaperBackdrop count={4} />
        <div className="relative z-10 mx-auto max-w-2xl px-4 py-16 text-center sm:px-6 sm:py-20">
          <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Mulai dengan satu paper</h2>
          <p className="mt-3 text-sm leading-6 text-ink-soft sm:text-[1rem]">Buat akun gratis, unggah naskah, dan lihat apa yang masih perlu diperbaiki.</p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/register" className="btn-primary px-6 py-3 text-[1rem]">Daftar gratis</Link>
            <Link href="/login" className="btn-secondary px-6 py-3 text-[1rem]">Sudah punya akun? Masuk</Link>
          </div>
        </div>
      </section>
    </main>
  )
}
