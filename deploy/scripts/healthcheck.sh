#!/usr/bin/env bash
# Healthcheck Forechek: GET /api/health harus 200 dan memuat "status":"ok", dan disk harus di bawah ambang.
# Kode keluar: 0 = sehat, 1 = aplikasi tidak sehat, 2 = aplikasi sehat tetapi disk mencapai ambang (atau tidak terbaca).
# Dipakai oleh deploy.sh/rollback.sh dan layanan pemantau eksternal (cron/uptime). Tidak mencetak detail internal.
#   HEALTH_URL (default http://127.0.0.1:3000/api/health)  RETRIES (default 1)  SLEEP_SEC (default 3)
#   DISK_MAX_PCT (default 85; 0 = disk tidak diperiksa, dipakai deploy.sh dan rollback.sh agar disk penuh tidak memicu rollback)
#   DISK_PATH (default /)  DF_BIN (default df)
set -uo pipefail
URL="${HEALTH_URL:-http://127.0.0.1:3000/api/health}"
RETRIES="${RETRIES:-1}"
SLEEP_SEC="${SLEEP_SEC:-3}"
DISK_MAX_PCT="${DISK_MAX_PCT:-85}"
DISK_PATH="${DISK_PATH:-/}"
DF_BIN="${DF_BIN:-df}"

cek_disk() {
  [ "$DISK_MAX_PCT" = "0" ] && return 0
  local pct
  pct="$("$DF_BIN" -P "$DISK_PATH" 2>/dev/null | awk 'NR==2 { sub(/%$/, "", $5); print $5 }')"
  if ! [[ "$pct" =~ ^[0-9]+$ ]]; then
    echo "GAGAL disk: pemakaian $DISK_PATH tidak terbaca" >&2
    return 1
  fi
  if [ "$pct" -ge "$DISK_MAX_PCT" ]; then
    echo "GAGAL disk: $DISK_PATH terpakai ${pct}% (ambang ${DISK_MAX_PCT}%)" >&2
    return 1
  fi
  echo "OK disk: $DISK_PATH terpakai ${pct}% (ambang ${DISK_MAX_PCT}%)"
}

for i in $(seq 1 "$RETRIES"); do
  code="$(curl -s -o /tmp/forechek-health.$$ -w '%{http_code}' --max-time 8 "$URL" || echo 000)"
  if [ "$code" = "200" ] && grep -q '"status":"ok"' /tmp/forechek-health.$$ 2>/dev/null; then
    rm -f /tmp/forechek-health.$$
    echo "OK health ($URL) percobaan $i"
    cek_disk || exit 2
    exit 0
  fi
  rm -f /tmp/forechek-health.$$
  [ "$i" -lt "$RETRIES" ] && sleep "$SLEEP_SEC"
done
echo "GAGAL health ($URL) kode=$code setelah $RETRIES percobaan" >&2
cek_disk
exit 1
