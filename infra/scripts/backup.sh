#!/usr/bin/env bash
# Sicherung einer Umgebung mit pgBackRest. Aufruf durch systemd-Timer:
#   backup.sh <test|beta> <full|diff>
# Schreibt bei Erfolg eine Kennzahl fuer Prometheus (node-exporter textfile).
set -euo pipefail
cd "$(dirname "$0")/.."

UMGEBUNG="${1:?test oder beta}"
TYP="${2:-diff}"
SVC="pg-${UMGEBUNG}"
METRIKEN=/var/lib/rebell/metrics

# Kennzeichen schreiben, damit der Wiederherstellungstest den Stand pruefen kann
TOKEN="$(date -u +%Y%m%dT%H%M%SZ)-$RANDOM"
docker compose exec -T -u postgres "$SVC" psql -v ON_ERROR_STOP=1 -U rebell -d rebell \
  -c "INSERT INTO ops.restore_marker(token) VALUES ('${TOKEN}')"

docker compose exec -T -u postgres "$SVC" pgbackrest backup --type="$TYP"
docker compose exec -T -u postgres "$SVC" pgbackrest expire || \
  echo "Hinweis: expire konnte gesperrte Objekte nicht loeschen (Objektsperre), wird beim naechsten Lauf wiederholt"

TMP="$(mktemp "$METRIKEN/.backup_${UMGEBUNG}.XXXX")"
cat >"$TMP" <<PROM
# HELP rebell_backup_last_success_timestamp_seconds Zeitpunkt der letzten erfolgreichen Sicherung
# TYPE rebell_backup_last_success_timestamp_seconds gauge
rebell_backup_last_success_timestamp_seconds{stanza="${UMGEBUNG}",type="${TYP}"} $(date +%s)
PROM
chmod 644 "$TMP"
mv "$TMP" "$METRIKEN/backup_${UMGEBUNG}_${TYP}.prom"
echo "Sicherung ${UMGEBUNG} (${TYP}) erfolgreich, Kennzeichen ${TOKEN}"
