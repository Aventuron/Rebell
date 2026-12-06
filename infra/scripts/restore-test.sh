#!/usr/bin/env bash
# Wiederherstellungstest (Abnahme Gate G3, danach woechentlich per Timer):
# stellt die juengste Sicherung einer Umgebung aus dem Object Storage in einem
# Wegwerf-Container wieder her und prueft, dass das letzte Kennzeichen aus
# ops.restore_marker vorhanden ist. Die laufende Datenbank wird nicht beruehrt.
#   restore-test.sh <test|beta>
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

UMGEBUNG="${1:?test oder beta}"
SVC="pg-${UMGEBUNG}"
NAME="rebell-restore-test-${UMGEBUNG}"
VOL="rebell-restore-test-${UMGEBUNG}"
METRIKEN=/var/lib/rebell/metrics
CIPHER_VAR="PGBACKREST_CIPHER_PASS_${UMGEBUNG^^}"

aufraeumen() { docker rm -f "$NAME" >/dev/null 2>&1 || true; docker volume rm -f "$VOL" >/dev/null 2>&1 || true; }
trap aufraeumen EXIT
aufraeumen

# Erwartetes Kennzeichen: juengste Zeile in der laufenden Datenbank, die vor
# der letzten Sicherung geschrieben wurde. Wir erzwingen dazu ein WAL-Switch,
# damit auch Zeilen nach der letzten Sicherung archiviert sind.
ERWARTET="$(docker compose exec -T -u postgres "$SVC" psql -At -U rebell -d rebell \
  -c "SELECT token FROM ops.restore_marker ORDER BY id DESC LIMIT 1")"
docker compose exec -T -u postgres "$SVC" psql -At -U rebell -d rebell -c "SELECT pg_switch_wal()" >/dev/null
sleep 90   # archive_timeout + asynchrones Hochladen abwarten

START=$(date +%s)
echo "== Wiederherstellen ${UMGEBUNG} in Wegwerf-Container (erwartet: ${ERWARTET})"
docker volume create "$VOL" >/dev/null
# pgBackRest-Umgebung fuer Wiederherstellung und WAL-Abruf beim Hochfahren
PGBR_ENV=(
  -e PGBACKREST_STANZA="$UMGEBUNG"
  -e PGBACKREST_PG1_PATH=/var/lib/postgresql/18/docker
  -e PGBACKREST_REPO1_PATH="/rebell/${UMGEBUNG}"
  -e PGBACKREST_REPO1_S3_BUCKET="$S3_BUCKET"
  -e PGBACKREST_REPO1_S3_ENDPOINT="$S3_ENDPOINT"
  -e PGBACKREST_REPO1_S3_REGION="$S3_REGION"
  -e PGBACKREST_REPO1_S3_KEY="$S3_ACCESS_KEY"
  -e PGBACKREST_REPO1_S3_KEY_SECRET="$S3_SECRET_KEY"
  -e PGBACKREST_REPO1_CIPHER_PASS="${!CIPHER_VAR}"
)
docker run --rm -u postgres -v "$VOL":/var/lib/postgresql "${PGBR_ENV[@]}" \
  --entrypoint bash rebell/postgres:18 -c \
  "mkdir -p /var/lib/postgresql/18/docker && chmod 700 /var/lib/postgresql/18/docker && \
   pgbackrest restore --type=default --target-action=promote --archive-mode=off"

# Wiederhergestellte Instanz ohne Archivierung starten (darf nicht ins Repository schreiben).
# Sie braucht Netz zum Object Storage, um die WAL-Segmente bis zum letzten Stand nachzuladen.
docker run -d --name "$NAME" -v "$VOL":/var/lib/postgresql "${PGBR_ENV[@]}" \
  rebell/postgres:18 postgres -c archive_mode=off >/dev/null

for _ in $(seq 1 60); do
  docker exec "$NAME" pg_isready -U rebell -d rebell >/dev/null 2>&1 && \
  [ "$(docker exec -u postgres "$NAME" psql -At -U rebell -d rebell -c 'SELECT pg_is_in_recovery()')" = f ] && break
  sleep 2
done

GEFUNDEN="$(docker exec -u postgres "$NAME" psql -At -U rebell -d rebell \
  -c "SELECT count(*) FROM ops.restore_marker WHERE token = '${ERWARTET}'")"
TABELLEN="$(docker exec -u postgres "$NAME" psql -At -U rebell -d rebell \
  -c "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')")"
DAUER=$(( $(date +%s) - START ))

if [ "$GEFUNDEN" != 1 ]; then
  echo "FEHLER: Kennzeichen ${ERWARTET} fehlt in der wiederhergestellten Datenbank" >&2
  exit 1
fi

TMP="$(mktemp "$METRIKEN/.restore_${UMGEBUNG}.XXXX")"
cat >"$TMP" <<PROM
# HELP rebell_restore_test_last_success_timestamp_seconds Zeitpunkt des letzten erfolgreichen Wiederherstellungstests
# TYPE rebell_restore_test_last_success_timestamp_seconds gauge
rebell_restore_test_last_success_timestamp_seconds{stanza="${UMGEBUNG}"} $(date +%s)
# HELP rebell_restore_test_duration_seconds Dauer des letzten Wiederherstellungstests
# TYPE rebell_restore_test_duration_seconds gauge
rebell_restore_test_duration_seconds{stanza="${UMGEBUNG}"} ${DAUER}
PROM
chmod 644 "$TMP"; mv "$TMP" "$METRIKEN/restore_${UMGEBUNG}.prom"

echo "OK: ${UMGEBUNG} wiederhergestellt in ${DAUER} s, Kennzeichen gefunden, ${TABELLEN} Tabellen."
