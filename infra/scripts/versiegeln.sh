#!/usr/bin/env bash
# Taegliche Versiegelung des Belegarchivs (F9 AK4). Aufruf durch systemd-Timer:
#   versiegeln.sh <test|beta>
# Schreibt bei Erfolg eine Kennzahl fuer Prometheus (node-exporter textfile); fehlt sie laenger als
# 26 Stunden, loest Alertmanager den Alarm VersiegelungZuAlt aus.
set -euo pipefail
cd "$(dirname "$0")/.."

UMGEBUNG="${1:?test oder beta}"
METRIKEN=/var/lib/rebell/metrics
AUSGABE="$(docker compose exec -T -e UMGEBUNG="$UMGEBUNG" "api-${UMGEBUNG}" node node_modules/@rebell/db/dist/versiegeln-cli.js)"
echo "$AUSGABE"

TMP="$(mktemp "$METRIKEN/.siegel_${UMGEBUNG}.XXXX")"
cat >"$TMP" <<PROM
# HELP rebell_archiv_siegel_last_success_timestamp_seconds Zeitpunkt der letzten erfolgreichen Versiegelung
# TYPE rebell_archiv_siegel_last_success_timestamp_seconds gauge
rebell_archiv_siegel_last_success_timestamp_seconds{umgebung="${UMGEBUNG}"} $(date +%s)
PROM
chmod 644 "$TMP"
mv "$TMP" "$METRIKEN/siegel_${UMGEBUNG}.prom"
