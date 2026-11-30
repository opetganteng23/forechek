#!/usr/bin/env bash
# Cadangan harian database Forechek lewat kontainer MongoDB (server tanpa mongodump di host). Hanya MEMBACA database.
#   Cron:  15 3 * * *  bash $HOME/apps/forechek/bin/backup-mongo-docker.sh >> $HOME/apps/forechek/logs/backup.log 2>&1
#   MONGO_CONTAINER (ailabs-deploy-mongo-1)  MONGO_DB (forechek)
#   BACKUP_DIR ($HOME/apps/forechek/backups/harian)  BACKUP_KEEP_DAYS (7)
# Keluar non-nol bila gagal. Rotasi hanya dijalankan sesudah cadangan baru terbukti terbaca, jadi kegagalan tidak menghabiskan cadangan lama.
# Cadangan memuat data pengguna: folder 700, berkas 600.
set -euo pipefail

CONTAINER="${MONGO_CONTAINER:-ailabs-deploy-mongo-1}"
DB="${MONGO_DB:-forechek}"
DIR="${BACKUP_DIR:-$HOME/apps/forechek/backups/harian}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-7}"
log() { echo "$(date '+%F %T') [backup] $*"; }

umask 077
mkdir -p "$DIR"
OUT="$DIR/$DB-$(date +%Y%m%d-%H%M%S).archive.gz"
TMP="$OUT.partial"
trap 'rc=$?; rm -f "$TMP"; [ "$rc" -eq 0 ] || log "GAGAL (kode $rc)"; exit "$rc"' EXIT

log "mulai: database $DB dari kontainer $CONTAINER"
docker exec "$CONTAINER" mongodump --db "$DB" --archive --gzip --quiet >"$TMP"
[ -s "$TMP" ] || { log "arsip kosong"; exit 1; }
gzip -t "$TMP"
# mongodump atas database yang tidak ada tetap "berhasil": pastikan arsip terbaca dan memuat koleksi database ini
listing="$(docker exec -i "$CONTAINER" mongorestore --archive --gzip --dryRun -v <"$TMP" 2>&1)"
grep -qF "found collection \`$DB." <<<"$listing" || { log "arsip tidak memuat koleksi $DB"; exit 1; }
mv "$TMP" "$OUT"

find "$DIR" -maxdepth 1 -name "$DB-*.archive.gz" -mtime +"$((KEEP_DAYS - 1))" -print -delete | while IFS= read -r old; do log "hapus lama: $old"; done
log "selesai: $OUT ($(wc -c <"$OUT") byte); tersimpan $(find "$DIR" -maxdepth 1 -name "$DB-*.archive.gz" | wc -l) cadangan"
