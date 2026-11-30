#!/usr/bin/env bash
# Uji pulih: pulihkan satu cadangan ke database SEMENTARA bernama lain, bandingkan jumlah dokumen tiap koleksi dengan sumber,
# lalu hapus database sementara itu. Database sumber hanya dibaca.
#   bash restore-test.sh [berkas-cadangan]        default: cadangan terbaru di BACKUP_DIR
#   MONGO_CONTAINER, MONGO_DB, BACKUP_DIR seperti backup-mongo-docker.sh
# Jumlah dibandingkan dengan keadaan sumber SAAT INI: jalankan segera sesudah cadangan agar selisih tidak berasal dari data baru.
set -euo pipefail

CONTAINER="${MONGO_CONTAINER:-ailabs-deploy-mongo-1}"
DB="${MONGO_DB:-forechek}"
DIR="${BACKUP_DIR:-$HOME/apps/forechek/backups/harian}"
FILE="${1:-$(ls -1t "$DIR/$DB"-*.archive.gz 2>/dev/null | head -n 1)}"
[ -n "$FILE" ] && [ -f "$FILE" ] || { echo "[uji-pulih] tidak ada berkas cadangan" >&2; exit 1; }
TEST_DB="${DB}_ujipulih_$(date +%Y%m%d%H%M%S)"
sh_eval() { docker exec "$CONTAINER" mongosh --quiet --eval "$1"; }

exists="$(sh_eval "print(db.adminCommand({listDatabases:1}).databases.some(d=>d.name==='$TEST_DB'))")"
[ "$exists" = "false" ] || { echo "[uji-pulih] database $TEST_DB sudah ada atau tidak dapat diperiksa" >&2; exit 1; }
# hanya database sementara buatan skrip ini yang pernah dihapus
trap 'sh_eval "db.getSiblingDB(\"$TEST_DB\").dropDatabase()" >/dev/null && echo "[uji-pulih] database sementara $TEST_DB dihapus"' EXIT

echo "[uji-pulih] cadangan: $FILE ($(wc -c <"$FILE") byte) -> $TEST_DB"
start=$SECONDS
docker exec -i "$CONTAINER" mongorestore --archive --gzip --quiet --nsInclude="$DB.*" --nsFrom="$DB.*" --nsTo="$TEST_DB.*" <"$FILE"
echo "[uji-pulih] pulih dalam $((SECONDS - start)) detik"

sh_eval "
const a = db.getSiblingDB('$DB'), b = db.getSiblingDB('$TEST_DB')
const names = [...new Set([...a.getCollectionNames(), ...b.getCollectionNames()])].sort()
let bad = 0, ta = 0, tb = 0
print('koleksi | sumber | pulihan | cocok')
for (const n of names) {
  const x = a.getCollection(n).countDocuments(), y = b.getCollection(n).countDocuments()
  const ok = x === y && a.getCollectionNames().includes(n) && b.getCollectionNames().includes(n)
  if (!ok) bad++
  ta += x; tb += y
  print(n + ' | ' + x + ' | ' + y + ' | ' + (ok ? 'ya' : 'TIDAK'))
}
print('TOTAL ' + names.length + ' koleksi | ' + ta + ' | ' + tb + ' | tidak cocok: ' + bad)
if (bad || names.length === 0) quit(1)
"
