# Menahan komputer agar tidak siaga selama pekerjaan panjang. Setelan daya Windows tidak diubah: hanya status eksekusi proses ini.
#   powershell -ExecutionPolicy Bypass -File scripts\qa\keep-awake.ps1
# Berhenti bila berkas .qa-out\DONE ada, atau sesudah batas waktu (default 12 jam), lalu melepas penahan. PID: .qa-out\keepawake.pid
# Menutup layar laptop atau menekan tombol daya tetap membuat komputer siaga.
param([double]$BatasJam = 12, [int]$JedaDetik = 30)
$ErrorActionPreference = 'Stop'
$keluaran = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) '.qa-out'
New-Item -ItemType Directory -Force -Path $keluaran | Out-Null
$selesai = Join-Path $keluaran 'DONE'
$pidFile = Join-Path $keluaran 'keepawake.pid'
Set-Content -LiteralPath $pidFile -Value $PID -Encoding ascii

Add-Type -Namespace Fc -Name Power -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
# ES_CONTINUOUS 0x80000000, ES_SYSTEM_REQUIRED 0x1, ES_DISPLAY_REQUIRED 0x2
$tahan = [Convert]::ToUInt32('80000003', 16)
$lepas = [Convert]::ToUInt32('80000000', 16)
$akhir = (Get-Date).AddHours($BatasJam)
Write-Output "mulai PID $PID, paling lama sampai $($akhir.ToString('yyyy-MM-dd HH:mm'))"
try {
  while ((Get-Date) -lt $akhir -and -not (Test-Path -LiteralPath $selesai)) {
    if ([Fc.Power]::SetThreadExecutionState($tahan) -eq 0) { Write-Output 'GAGAL menahan mode siaga'; exit 1 }
    Start-Sleep -Seconds $JedaDetik
  }
} finally {
  [Fc.Power]::SetThreadExecutionState($lepas) | Out-Null
  Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
  Write-Output "dilepas $((Get-Date).ToString('yyyy-MM-dd HH:mm'))"
}
