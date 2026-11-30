#!/usr/bin/env bash
# Pemangkasan sesudah deploy BERHASIL: sisakan 2 rilis (aktif dan sebelumnya), rotasi cadangan dan log.
#   FORECHEK_ROOT=/var/www/forechek deploy/scripts/prune.sh [direktori-rilis-sebelumnya]
#   BACKUP_DIR (default $ROOT/backups)  BACKUP_KEEP_DAYS (14)  BACKUP_KEEP_MIN (3, selalu disimpan berapa pun umurnya)
#   LOG_DIR (default $ROOT/logs)  LOG_MAX_BYTES (10485760)  LOG_KEEP (7 arsip per log)  BUILD_LOG_KEEP (5)
# Gagal-tertutup: bila symlink current tidak jelas, TIDAK ada yang dihapus.
set -euo pipefail

ROOT="${FORECHEK_ROOT:-/var/www/forechek}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
BACKUP_KEEP_MIN="${BACKUP_KEEP_MIN:-3}"
LOG_DIR="${LOG_DIR:-$ROOT/logs}"
LOG_MAX_BYTES="${LOG_MAX_BYTES:-10485760}"
LOG_KEEP="${LOG_KEEP:-7}"
BUILD_LOG_KEEP="${BUILD_LOG_KEEP:-5}"

say() { echo "[prune] $*"; }
fail() { echo "[prune] BERHENTI: $*" >&2; exit 1; }
remove() { say "hapus $1"; rm -rf -- "$1"; }
# Berkas yang cocok, terbaru lebih dulu, mulai dari urutan ke-($1 + 1)
older_than_newest() { local keep=$1; shift; ls -1t -- "$@" 2>/dev/null | tail -n +"$((keep + 1))" || true; }

# ---- rilis
# Lokasi nyata sebuah direktori (symlink diikuti); gagal bila tidak ada.
real() { (cd "$1" 2>/dev/null && pwd -P); }
[ -L "$ROOT/current" ] || fail "symlink current tidak ada di $ROOT"
RELEASES="$(real "$ROOT/releases")" || fail "folder releases tidak ada di $ROOT"
CUR="$(real "$ROOT/current")" || fail "symlink current putus"
[ "$(dirname "$CUR")" = "$RELEASES" ] || fail "current tidak menunjuk rilis di $RELEASES"

PREV=""
if [ -n "${1:-}" ] && [ -d "$1" ]; then
  PREV="$(real "$1")"
  { [ "$(dirname "$PREV")" = "$RELEASES" ] && [ "$PREV" != "$CUR" ]; } || PREV=""
fi
if [ -z "$PREV" ]; then
  # tanpa argumen yang sah: rilis lain TERBARU yang sudah ter-build (nama rilis adalah cap waktu)
  for d in "$RELEASES"/*/; do
    d="${d%/}"
    [ "$d" != "$CUR" ] && [ -f "$d/apps/web/.next/BUILD_ID" ] && PREV="$d"
  done
fi
say "dipertahankan: aktif $(basename "$CUR"), sebelumnya $([ -n "$PREV" ] && basename "$PREV" || echo '(tidak ada)')"

for d in "$RELEASES"/*; do
  [ -d "$d" ] && [ ! -L "$d" ] || continue
  [[ "$(basename "$d")" =~ ^[0-9]{8}-[0-9]{6}$ ]] || { say "lewati (bukan nama rilis): $d"; continue; }
  [ "$d" = "$CUR" ] || [ "$d" = "$PREV" ] || remove "$d"
done

# ---- cadangan: yang lebih tua dari BACKUP_KEEP_DAYS dihapus, kecuali BACKUP_KEEP_MIN terbaru
if [ -d "$BACKUP_DIR" ]; then
  older_than_newest "$BACKUP_KEEP_MIN" "$BACKUP_DIR"/forechek-*.archive.gz "$BACKUP_DIR"/pra-*.archive.gz | while IFS= read -r f; do
    if [ -n "$(find "$f" -maxdepth 0 -mtime +"$BACKUP_KEEP_DAYS")" ]; then remove "$f"; fi
  done
fi

# ---- log
if [ -d "$LOG_DIR" ]; then
  older_than_newest "$BUILD_LOG_KEEP" "$LOG_DIR"/build*.log | while IFS= read -r f; do remove "$f"; done
  for name in out error; do
    f="$LOG_DIR/$name.log"
    if [ -f "$f" ] && [ "$(wc -c <"$f")" -gt "$LOG_MAX_BYTES" ]; then
      # salin lalu kosongkan di tempat: pm2 tetap menulis ke berkas yang sama tanpa dimulai ulang
      arc="$LOG_DIR/${name}__$(date +%Y-%m-%d_%H-%M-%S).log.gz"
      gzip -c "$f" >"$arc"
      : >"$f"
      say "rotasi $f -> $arc"
    fi
    older_than_newest "$LOG_KEEP" "$LOG_DIR/${name}__"*.log.gz | while IFS= read -r old; do remove "$old"; done
  done
fi
say "selesai"
