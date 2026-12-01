#!/bin/bash
# GERBANG PENUH: lint, unit, build, semua e2e HTTP, uji proxy, semua skrip UI, dan audit klik.
#   bash scripts/qa/gate.sh
# Prasyarat: Windows dengan Git Bash, Node >= 22.12, `npm install`, Google Chrome (atau setel CHROME).
# MongoDB UJI dijalankan sendiri (basis data kosong tiap kali, lihat scripts/qa/mongo.js); server uji memakai env palsu (scripts/dev-srv.sh).
# Keluaran di .qa-out/gate/<waktu>/ : satu log per tahap, log server, tangkapan layar, dan summary.txt. Berkas terlacak tidak diubah.
# Env opsional: GATE_PORT (3100), GATE_PORT2 (3101), GATE_DB_PORT (27099), GATE_LIMIT (menimpa batas waktu semua tahap, detik).
# Keluar 0 hanya bila SEMUA tahap lulus.
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT" || exit 2

PORT=${GATE_PORT:-3100}
PORT2=${GATE_PORT2:-3101}
DBPORT=${GATE_DB_PORT:-27099}
export FAKE_MIDTRANS_PORT=${FAKE_MIDTRANS_PORT:-3199} # Midtrans tiruan untuk uji pembayaran
E2E="admin superadmin trial hardening edits report references chat indicators webhook pembayaran tahap9 tahap10 tahap11 tahap12 tahap13 tahap14"
UI="ui_admin ui_main ui_chat ui_refs ui_report ui_edits ui_indicators tahap9-ui tahap10-ui tahap11-ui tahap12-ui tahap13-ui tahap14-ui pembayaran-ui"

RUN="$ROOT/.qa-out/gate/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RUN" || exit 2
SUMMARY="$RUN/summary.txt"
FAILED=0
N=0

export MONGODB_URI="mongodb://127.0.0.1:$DBPORT/publikasi_db"
export SCREENSHOT_DIR="$RUN/screenshots"
mkdir -p "$SCREENSHOT_DIR"

say() { echo "$@" | tee -a "$SUMMARY"; }
listening() { netstat -ano | grep -E ":$1[[:space:]].*LISTENING" >/dev/null; }
stop_port() { for p in $(netstat -ano | grep -E ":$1[[:space:]].*LISTENING" | awk '{print $5}' | sort -u); do taskkill //PID "$p" //F >/dev/null 2>&1; done; }
# Menghentikan proses tahap beserta seluruh turunannya (timeout biasa meninggalkan proses anak di Windows).
kill_tree() {
  [ -r "/proc/$1/winpid" ] && taskkill //T //F //PID "$(cat "/proc/$1/winpid")" >/dev/null 2>&1
  kill -9 "$1" 2>/dev/null
}

# run_limited <detik> <log> <perintah...>  : keluar 124 bila melewati batas waktu
run_limited() {
  local limit=${GATE_LIMIT:-$1} log=$2 start=$SECONDS pid
  shift 2
  "$@" >"$log" 2>&1 </dev/null &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    if ((SECONDS - start >= limit)); then
      kill_tree "$pid"
      echo "BATAS WAKTU ${limit} detik terlampaui" >>"$log"
      return 124
    fi
    sleep 1
  done
  wait "$pid"
}

# Ringkasan satu baris dari log tahap
digest() {
  case $1 in
    lint) grep -E "problems|✖" "$2" | tail -1 ;;
    unit) awk '/^ℹ pass /{p+=$3} /^ℹ fail /{f+=$3} END{printf "%d lulus, %d gagal", p, f}' "$2" ;;
    build) grep -cE "warn" "$2" | sed 's/$/ baris peringatan/' ;;
    audit) grep -A2 "RINGKASAN" "$2" | tail -2 | tr '\n' ' ' ;;
    *) grep -E "^TOTAL|FATAL|BATAS WAKTU" "$2" | tail -1 ;;
  esac
}

# stage <nama> <jenis> <batas detik> <perintah...>
stage() {
  local name=$1 kind=$2 limit=$3 start=$SECONDS code result log
  shift 3
  N=$((N + 1))
  log="$RUN/$(printf '%02d' $N)-$name.log"
  run_limited "$limit" "$log" "$@"
  code=$?
  case $code in 0) result=LULUS ;; 124) result="WAKTU HABIS" ;; *) result="GAGAL($code)" ;; esac
  [ $code -ne 0 ] && FAILED=$((FAILED + 1))
  say "$(printf '%02d  %-20s %-12s %5ss  %s' $N "$name" "$result" $((SECONDS - start)) "$(digest "$kind" "$log")")"
  if [ $code -ne 0 ]; then grep -E "^FAIL|^MASALAH|^not ok|✖|FATAL" "$log" | head -8 | cut -c1-220 | sed 's/^/      /' | tee -a "$SUMMARY"; fi
  return $code
}

# server <port> <nama-log> [TRUST_PROXY] : memulai server uji baru (batas laju di memori ikut kosong) dan menunggu siap
server() {
  stop_port "$1"
  TRUST_PROXY=${3:-true} SRV_LOG="$RUN/server-$2.log" bash scripts/dev-srv.sh "$1" >/dev/null 2>&1
  for _ in $(seq 1 60); do
    curl -s -o /dev/null -m 5 "http://localhost:$1/" && return 0
    sleep 1
  done
  say "      server port $1 tidak siap; lihat $RUN/server-$2.log"
  return 1
}

MONGO_PID=''
cleanup() {
  stop_port "$PORT"
  stop_port "$PORT2"
  if [ -n "$MONGO_PID" ]; then
    touch "$RUN/mongo.stop"
    for _ in $(seq 1 20); do kill -0 "$MONGO_PID" 2>/dev/null || break; sleep 1; done
    kill_tree "$MONGO_PID" 2>/dev/null
  fi
}

# ---- prasyarat: gagal lebih awal, dan jangan pernah menghentikan proses milik pihak lain
for p in "$PORT" "$PORT2" "$DBPORT" "$FAKE_MIDTRANS_PORT"; do
  if listening "$p"; then say "Port $p sedang dipakai. Hentikan prosesnya atau pilih port lain."; exit 2; fi
done
if ls apps/web/.env.local apps/web/.env.production apps/web/.env.production.local apps/web/.env >/dev/null 2>&1; then
  say "Ada berkas env di apps/web. Server uji tidak boleh membaca kredensial nyata; pindahkan dulu."
  exit 2
fi
trap cleanup EXIT
trap 'exit 130' INT TERM

say "GERBANG $(date '+%Y-%m-%d %H:%M')  commit $(git rev-parse --short HEAD) ($(git branch --show-current))"
say "Pohon kerja: $([ -z "$(git status --porcelain)" ] && echo bersih || echo "ADA PERUBAHAN BELUM DI-COMMIT")"
say "Node $(node --version)  log: $RUN"
say ""

node scripts/qa/mongo.js "$DBPORT" "$RUN/mongo.stop" >"$RUN/mongo.log" 2>&1 &
MONGO_PID=$!
for _ in $(seq 1 600); do
  grep -qE "^(SIAP|GAGAL)" "$RUN/mongo.log" && break
  sleep 1
done
if ! grep -q "^SIAP" "$RUN/mongo.log"; then say "MongoDB uji tidak siap: $(tail -1 "$RUN/mongo.log")"; exit 2; fi

stage lint lint 300 npm run lint
stage unit unit 900 npm test
stage fuzz unit 900 node --test scripts/qa/fuzz/run.test.js
if ! stage build build 900 npm run build; then
  say "Build gagal: e2e, proxy, UI, dan audit DILEWATI."
else
  for s in $E2E; do
    server "$PORT" "e2e-$s" || { FAILED=$((FAILED + 1)); continue; }
    stage "e2e-$s" test 600 env BASE_URL="http://localhost:$PORT" node "scripts/e2e/$s.js"
  done

  # REGISTRATION_MODE kosong: server memakai default produksi (invite)
  if REGISTRATION_MODE= server "$PORT" e2e-pengaman; then
    stage e2e-pengaman test 600 env BASE_URL="http://localhost:$PORT" node scripts/e2e/pengaman.js
  else
    FAILED=$((FAILED + 1))
  fi

  if server "$PORT2" proxy-false false && server "$PORT" proxy-true true; then
    stage proxy-false test 300 env BASE_URL="http://localhost:$PORT2" EXPECT_TRUST=false node scripts/e2e/proxy.js
    stage proxy-true test 300 env BASE_URL="http://localhost:$PORT" EXPECT_TRUST=true node scripts/e2e/proxy.js
  else
    FAILED=$((FAILED + 1))
  fi
  stop_port "$PORT2"

  for s in $UI; do
    server "$PORT" "$s" || { FAILED=$((FAILED + 1)); continue; }
    stage "$s" test 600 env BASE_URL="http://localhost:$PORT" node "scripts/qa/$s.js"
  done

  if REGISTRATION_MODE= server "$PORT" pengaman-ui; then
    stage pengaman-ui test 600 env BASE_URL="http://localhost:$PORT" node scripts/qa/pengaman-ui.js
  else
    FAILED=$((FAILED + 1))
  fi

  if server "$PORT" audit; then
    stage ui-audit audit 1800 env BASE_URL="http://localhost:$PORT" node scripts/qa/ui-audit.js
    [ -f .audit-result.json ] && mv .audit-result.json "$RUN/audit-result.json"
  else
    FAILED=$((FAILED + 1))
  fi
fi

say ""
if [ $FAILED -eq 0 ]; then say "GERBANG LULUS: $N tahap."; else say "GERBANG GAGAL: $FAILED dari $N tahap bermasalah."; fi
say "Selesai $(date '+%H:%M'), lama $((SECONDS / 60)) menit."
[ $FAILED -eq 0 ]
