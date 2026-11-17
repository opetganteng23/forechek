// Ilustrasi ORIGINAL buatan sendiri (SVG/CSS inline, tanpa berkas gambar, tanpa karakter/maskot/logo pihak lain).
// Gaya: garis tipis abu-ink dengan satu aksen tenang (teal logo), selaras dengan lembar kertas di hero.
// Animasi hanya transform dan opacity (lihat .il-* di globals.css); statis bila prefers-reduced-motion. Tanpa tanda panah.
const LINE = '#8A93A5'
const SOFT = '#CBD2DE'
const PAPER = '#FFFFFF'
const INK = '#1D2330'
const ACCENT = '#00809D'

const ICONS = {
  rules: (<><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h5" /></>),
  checklist: (<><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 9l1.6 1.6L12.5 7.7M14 10h3.5M8 15h9" /></>),
  references: (<><path d="M5 4.5h10a3 3 0 013 3V20H8a3 3 0 01-3-3V4.5z" /><path d="M5 17a3 3 0 013-3h10M9 8.5h5" /></>),
  pencil: (<><path d="M4 20l1-4L16.5 4.5a2 2 0 012.8 0l.2.2a2 2 0 010 2.8L8 19l-4 1z" /><path d="M14 7l3 3" /></>),
  package: (<><path d="M12 3l8 4v10l-8 4-8-4V7l8-4z" /><path d="M4 7l8 4 8-4M12 11v10" /></>),
  bars: (<><path d="M5 20V12M10 20V6M15 20V10M20 20V15" /><path d="M3.5 20.5h17" /></>),
  history: (<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>),
  trash: (<><path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7" /><path d="M10 11v5M14 11v5" /></>),
  approve: (<><circle cx="12" cy="12" r="8.5" /><path d="M8.2 12.3l2.5 2.5 5-5.3" /></>)
}

export function Icon({ name, size = 24, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      {ICONS[name]}
    </svg>
  )
}

// Hero: selembar naskah contoh (fiktif) dengan daftar periksa yang tercentang satu per satu dan lencana "Referensi terverifikasi".
export function HeroIllustration() {
  const rows = [['Judul', 0], ['Abstrak', 1], ['Sitasi', 2], ['Format', 3]]
  return (
    <svg viewBox="0 0 460 380" role="img" aria-label="Ilustrasi: naskah contoh dengan daftar periksa judul, abstrak, sitasi, dan format yang tercentang satu per satu, serta lencana referensi terverifikasi" className="h-auto w-full" style={{ ['--c']: '10s' }}>
      <g className="il-float">
        <rect x="52" y="34" width="262" height="332" rx="10" fill="#E6E9EF" />
        <rect x="40" y="22" width="262" height="332" rx="10" fill={PAPER} stroke={SOFT} />
        <text x="62" y="58" fontSize="15" fontWeight="600" fill={INK}>Judul Contoh Naskah</text>
        <text x="62" y="78" fontSize="11" fill={LINE}>Penulis Contoh, 2099 (data fiktif)</text>
        <rect x="62" y="98" width="218" height="6" rx="3" fill={SOFT} />
        <rect x="62" y="114" width="196" height="6" rx="3" fill={SOFT} />
        <rect x="62" y="130" width="208" height="6" rx="3" fill={SOFT} />
        <rect x="62" y="146" width="120" height="6" rx="3" fill={SOFT} />
        <text x="62" y="186" fontSize="12" fontWeight="600" fill={INK}>1. Pendahuluan</text>
        <rect x="62" y="198" width="214" height="6" rx="3" fill={SOFT} />
        <rect x="62" y="214" width="186" height="6" rx="3" fill={SOFT} />
        <text x="62" y="252" fontSize="12" fontWeight="600" fill={INK}>2. Metode</text>
        <rect x="62" y="264" width="204" height="6" rx="3" fill={SOFT} />
        <rect x="62" y="280" width="150" height="6" rx="3" fill={SOFT} />
        <rect x="62" y="306" width="90" height="6" rx="3" fill={SOFT} />
      </g>

      <g className="il-float" style={{ ['--f']: '7s' }}>
        <rect x="236" y="74" width="196" height="212" rx="10" fill={PAPER} stroke={SOFT} />
        <text x="256" y="104" fontSize="14" fontWeight="600" fill={INK}>Daftar periksa</text>
        <path d="M256 116h156" stroke={SOFT} />
        {rows.map(([label, i]) => (
          <g key={label}>
            <circle cx="268" cy={148 + i * 34} r="10" fill="none" stroke={LINE} />
            <path className="il-tick" style={{ ['--d']: `${0.8 + i * 1.1}s` }} d={`M262.5 ${148 + i * 34}l4 4 7-8`} fill="none" stroke={ACCENT} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <text x="288" y={153 + i * 34} fontSize="15" fill={INK}>{label}</text>
          </g>
        ))}
      </g>

      <g className="il-pop" style={{ ['--d']: '5.4s' }}>
        <rect x="190" y="306" width="238" height="40" rx="20" fill={PAPER} stroke={ACCENT} />
        <circle cx="214" cy="326" r="11" fill={ACCENT} />
        <path d="M208.6 326l3.8 3.8 6.6-7.6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="234" y="331" fontSize="14" fontWeight="500" fill={INK}>Referensi terverifikasi</text>
      </g>
    </svg>
  )
}

// Ilustrasi kecil per langkah (viewBox 120x90).
function Frame({ label, children }) {
  return (
    <svg viewBox="0 0 120 90" role="img" aria-label={label} className="h-auto w-full max-w-[150px]">
      {children}
    </svg>
  )
}

export function StepArt({ name }) {
  if (name === 'upload') {
    return (
      <Frame label="Ilustrasi: selembar kertas masuk ke baki">
        <g className="il-slide">
          <rect x="40" y="10" width="40" height="52" rx="4" fill={PAPER} stroke={LINE} />
          <path d="M48 24h24M48 32h24M48 40h16" stroke={SOFT} strokeWidth="3" strokeLinecap="round" />
        </g>
        <path d="M20 54v22a4 4 0 004 4h72a4 4 0 004-4V54" fill={PAPER} stroke={LINE} strokeLinejoin="round" />
        <path d="M30 68h60" stroke={SOFT} strokeWidth="3" strokeLinecap="round" />
      </Frame>
    )
  }
  if (name === 'venue') {
    return (
      <Frame label="Ilustrasi: tiga kartu venue, satu terpilih">
        {[10, 44, 78].map((x, i) => (
          <g key={x}>
            <rect x={x} y="22" width="32" height="48" rx="5" fill={PAPER} stroke={i === 1 ? ACCENT : LINE} strokeWidth={i === 1 ? 2 : 1} />
            <path d={`M${x + 7} 36h18M${x + 7} 44h18M${x + 7} 52h10`} stroke={SOFT} strokeWidth="3" strokeLinecap="round" />
          </g>
        ))}
        <g className="il-pop" style={{ ['--d']: '0s', ['--c']: '5s' }}>
          <circle cx="76" cy="22" r="9" fill={ACCENT} />
          <path d="M71.8 22l3 3 5.2-6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </Frame>
    )
  }
  if (name === 'check') {
    return (
      <Frame label="Ilustrasi: daftar periksa dengan tanda centang">
        <rect x="26" y="8" width="68" height="76" rx="6" fill={PAPER} stroke={LINE} />
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <circle cx="42" cy={28 + i * 22} r="7" fill="none" stroke={LINE} />
            <path className="il-tick" style={{ ['--d']: `${0.4 + i * 0.9}s`, ['--c']: '6s' }} d={`M38.6 ${28 + i * 22}l2.6 2.6 4.6-5.4`} fill="none" stroke={ACCENT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={`M56 ${28 + i * 22}h26`} stroke={SOFT} strokeWidth="3" strokeLinecap="round" />
          </g>
        ))}
      </Frame>
    )
  }
  return (
    <Frame label="Ilustrasi: kotak paket ZIP">
      <g className="il-float" style={{ ['--f']: '4.5s' }}>
        <rect x="30" y="34" width="60" height="42" rx="4" fill={PAPER} stroke={LINE} />
        <rect x="26" y="22" width="68" height="14" rx="3" fill={PAPER} stroke={LINE} />
        <path d="M60 22v54" stroke={ACCENT} strokeWidth="2" strokeDasharray="4 3" />
        <rect x="46" y="48" width="28" height="14" rx="3" fill={PAPER} stroke={ACCENT} />
        <text x="60" y="58.5" fontSize="9" fontWeight="600" textAnchor="middle" fill={ACCENT}>ZIP</text>
      </g>
    </Frame>
  )
}

const STATUS = {
  ok: ['Terpenuhi', 'badge-ok'],
  fix: ['Perlu diperbaiki', 'badge-warn'],
  na: ['Tidak dapat dinilai', 'badge']
}

// Layar aplikasi yang disederhanakan (tampilan Kesiapan). Data CONTOH, diberi label.
export function ReadinessScreen() {
  const rows = [
    ['Jumlah kata abstrak', 'ok'],
    ['Struktur bagian wajib', 'ok'],
    ['Format sitasi', 'fix'],
    ['Pernyataan etika', 'fix'],
    ['Kesesuaian templat', 'na']
  ]
  return (
    <figure aria-label="Contoh tampilan halaman Kesiapan" className="mx-auto w-full max-w-xl">
      <div className="overflow-hidden rounded-xl border border-base-border bg-white shadow-pop">
        <div className="flex items-center justify-between border-b border-base-border bg-base px-4 py-2.5">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-[#CBD2DE]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#CBD2DE]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#CBD2DE]" />
          </div>
          <span className="text-xs font-medium text-ink">Kesiapan</span>
          <span className="badge">Contoh tampilan</span>
        </div>
        <div className="relative">
          <div className="il-scan" aria-hidden="true" />
          <ul className="relative divide-y divide-base-border">
            {rows.map(([label, key]) => (
              <li key={label} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="text-ink">{label}</span>
                <span className={STATUS[key][1]}>{STATUS[key][0]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-ink-faint">Contoh tampilan dengan data fiktif. Hasil nyata bergantung pada naskah dan venue Anda.</figcaption>
    </figure>
  )
}

// Alur persetujuan: usulan AI, Anda setujui, versi baru. Garis penghubung polos (tanpa panah); titik kecil bergerak sebagai penanda alur.
export function ApprovalFlow() {
  const nodes = [
    ['rules', 'Usulan AI', 'Asisten menyarankan perubahan.'],
    ['approve', 'Anda setujui', 'Anda terima atau tolak.'],
    ['history', 'Versi baru', 'Perubahan tersimpan sebagai versi.']
  ]
  return (
    <div role="group" aria-label="Alur: usulan AI, Anda setujui, lalu menjadi versi baru" className="flex flex-col items-stretch gap-0 md:flex-row md:items-center">
      {nodes.map(([icon, title, text], i) => (
        <div key={title} className="flex flex-col items-center md:flex-1 md:flex-row">
          <div className="card w-full p-4 text-center md:flex-1">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-base-border bg-base text-logo-teal"><Icon name={icon} /></span>
            <p className="mt-2 text-sm font-semibold text-ink">{title}</p>
            <p className="mt-1 text-xs text-ink-faint">{text}</p>
          </div>
          {i < nodes.length - 1 && (
            <div className="relative h-8 w-px overflow-hidden bg-base-border md:h-px md:w-10 md:flex-none" aria-hidden="true">
              <span className="il-dot absolute left-0 top-0 block h-2 w-px bg-logo-teal md:h-px md:w-2" />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
