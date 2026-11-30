# Mengunduh cadangan Forechek TERBARU dari server ke komputer ini, lalu memeriksa sidik jari SHA-256.
# Tidak ada kredensial di berkas ini: alamat server dan kunci SSH diberikan saat dijalankan, atau lewat variabel lingkungan
# pengguna FORECHEK_SSH_TUJUAN (pengguna@alamat) dan FORECHEK_SSH_KUNCI (jalur berkas kunci).
#   powershell -ExecutionPolicy Bypass -File deploy\scripts\ambil-cadangan.ps1 -Server pengguna@alamat -Kunci C:\jalur\kunci.pem
# Cadangan memuat data pengguna: simpan di folder pribadi (default di luar repo), jangan diunggah ke layanan berbagi.
param(
  [string]$Server = $env:FORECHEK_SSH_TUJUAN,
  [string]$Kunci = $env:FORECHEK_SSH_KUNCI,
  [string]$Tujuan = (Join-Path $env:USERPROFILE 'Backup-Forechek'),
  [string]$FolderServer = 'apps/forechek/backups/harian'
)
$ErrorActionPreference = 'Stop'
function Stop-Gagal($pesan) { Write-Output "GAGAL: $pesan"; exit 1 }

if (-not $Server) { Stop-Gagal 'isi -Server pengguna@alamat atau variabel FORECHEK_SSH_TUJUAN' }
if (-not $Kunci -or -not (Test-Path -LiteralPath $Kunci)) { Stop-Gagal 'berkas kunci SSH tidak ditemukan (-Kunci atau FORECHEK_SSH_KUNCI)' }
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..')).TrimEnd('\') + '\'
$Tujuan = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Tujuan)
if (($Tujuan.TrimEnd('\') + '\').StartsWith($repo, [StringComparison]::OrdinalIgnoreCase)) { Stop-Gagal 'folder tujuan berada di dalam repo; pilih folder di luar repo' }

$opsi = @('-i', $Kunci, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20')
$jauh = & ssh @opsi $Server "ls -1t $FolderServer/forechek-*.archive.gz | head -n 1"
if ($LASTEXITCODE -ne 0 -or -not $jauh) { Stop-Gagal 'tidak ada cadangan di server atau koneksi gagal' }
$jauh = ([string]$jauh).Trim()
if ($jauh -notmatch '^[A-Za-z0-9_./-]+\.archive\.gz$') { Stop-Gagal 'nama berkas dari server tidak wajar' }
$hashJauh = & ssh @opsi $Server "sha256sum $jauh"
if ($LASTEXITCODE -ne 0 -or ([string]$hashJauh) -notmatch '^([0-9a-fA-F]{64})\s') { Stop-Gagal 'sidik jari di server tidak dapat dibaca' }
$hashJauh = $Matches[1].ToLower()

New-Item -ItemType Directory -Force -Path $Tujuan | Out-Null
$lokal = Join-Path $Tujuan (Split-Path $jauh -Leaf)
if ((Test-Path -LiteralPath $lokal) -and (Get-FileHash -LiteralPath $lokal -Algorithm SHA256).Hash.ToLower() -eq $hashJauh) {
  Write-Output "Sudah ada dan cocok: $lokal"
  exit 0
}
$sementara = "$lokal.partial"
& scp @opsi "${Server}:$jauh" $sementara
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $sementara)) { Stop-Gagal 'unduhan gagal' }
if ((Get-FileHash -LiteralPath $sementara -Algorithm SHA256).Hash.ToLower() -ne $hashJauh) {
  Remove-Item -LiteralPath $sementara -Force
  Stop-Gagal 'sidik jari tidak cocok; berkas unduhan dibuang'
}
Move-Item -LiteralPath $sementara -Destination $lokal -Force
Write-Output ("Terunduh dan terverifikasi: {0} ({1} byte)" -f $lokal, (Get-Item -LiteralPath $lokal).Length)
