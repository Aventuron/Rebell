#!/usr/bin/env bash
# Nachtpruefung des Belegarchivs (Sprint 6). Aufruf durch systemd-Timer:
#   archivpruefung.sh <test|beta>
# Prueft fuer alle Mandanten die Pruefwert-Kette, das Siegel jedes Glieds sowie jedes Glied und jeden Beleg
# gegen den Speicher mit Objektsperre. Schreibt Kennzahlen fuer Prometheus (node-exporter textfile):
# Zeitpunkt des letzten vollstaendigen Laufs und Zahl der Abweichungen. Alarme: ArchivpruefungAbweichung
# (Abweichungen > 0) und ArchivpruefungZuAlt (kein vollstaendiger Lauf seit 26 Stunden).
set -euo pipefail
cd "$(dirname "$0")/.."

UMGEBUNG="${1:?test oder beta}"
METRIKEN=/var/lib/rebell/metrics
AUSGABE="$(docker compose exec -T "api-${UMGEBUNG}" node dist/archivpruefung-cli.js)"
echo "$AUSGABE"

ERGEBNIS="$(echo "$AUSGABE" | grep '^ERGEBNIS ' | tail -n 1)"
read -r _ MANDANTEN GLIEDER BEFUNDE <<<"$ERGEBNIS"
: "${MANDANTEN:?kein Ergebnis}" "${GLIEDER:?kein Ergebnis}" "${BEFUNDE:?kein Ergebnis}"

TMP="$(mktemp "$METRIKEN/.archivpruefung_${UMGEBUNG}.XXXX")"
cat >"$TMP" <<PROM
# HELP rebell_archiv_pruefung_last_run_timestamp_seconds Zeitpunkt der letzten vollstaendigen Nachtpruefung des Belegarchivs
# TYPE rebell_archiv_pruefung_last_run_timestamp_seconds gauge
rebell_archiv_pruefung_last_run_timestamp_seconds{umgebung="${UMGEBUNG}"} $(date +%s)
# HELP rebell_archiv_pruefung_abweichungen Abweichungen in der letzten Nachtpruefung (alle Mandanten)
# TYPE rebell_archiv_pruefung_abweichungen gauge
rebell_archiv_pruefung_abweichungen{umgebung="${UMGEBUNG}"} ${BEFUNDE}
# HELP rebell_archiv_pruefung_glieder Gepruefte Glieder der Pruefwert-Kette (alle Mandanten)
# TYPE rebell_archiv_pruefung_glieder gauge
rebell_archiv_pruefung_glieder{umgebung="${UMGEBUNG}"} ${GLIEDER}
# HELP rebell_archiv_pruefung_mandanten Gepruefte Mandanten
# TYPE rebell_archiv_pruefung_mandanten gauge
rebell_archiv_pruefung_mandanten{umgebung="${UMGEBUNG}"} ${MANDANTEN}
PROM
chmod 644 "$TMP"
mv "$TMP" "$METRIKEN/archivpruefung_${UMGEBUNG}.prom"
# Die Kennzahl des frueheren Tagessiegels gibt es nicht mehr
rm -f "$METRIKEN/siegel_${UMGEBUNG}.prom"
