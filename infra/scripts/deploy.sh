#!/usr/bin/env bash
# Rollt den Stand aus dem Repository auf dem Server aus. Als Betriebsbenutzer in /opt/rebell/infra.
# Erwartet den age-Schluessel in ~/.config/sops/age/keys.txt.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Geheimnisse entschluesseln"
sops --decrypt --input-type dotenv --output-type dotenv secrets/hetzner.env.sops > .env
chmod 600 .env
set -a; . ./.env; set +a

echo "== Alertmanager-Konfiguration erzeugen"
if [ -n "${SMTP_HOST:-}" ] && [ -n "${ALERT_TO:-}" ]; then
  envsubst < monitoring/alertmanager/alertmanager.yml > monitoring/alertmanager/alertmanager.generated.yml
else
  echo "Hinweis: SMTP noch nicht gesetzt, Alertmanager laeuft vorerst ohne Versand"
  printf 'route:\n  receiver: betrieb\nreceivers:\n  - name: betrieb\n' > monitoring/alertmanager/alertmanager.generated.yml
fi
# Lesbar fuer den Alertmanager-Container (Benutzer nobody); auf dem Server gibt es nur den Betriebsbenutzer
chmod 644 monitoring/alertmanager/alertmanager.generated.yml

echo "== Container bauen und starten"
docker compose build --pull
docker compose up -d --remove-orphans

echo "== Warten auf die Datenbanken"
for svc in pg-test pg-beta; do
  for _ in $(seq 1 30); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$(echo "== Prometheus-Konfiguration neu laden (Abrufziele und Alarmregeln; SIGHUP, ohne Unterbruch)"
docker compose kill -s HUP prometheus

docker compose ps -q "$svc")")" = healthy ] && break
    sleep 2
  done
done

echo "== pgBackRest-Stanzas anlegen (idempotent)"
docker compose exec -T -u postgres pg-test pgbackrest stanza-create
docker compose exec -T -u postgres pg-beta pgbackrest stanza-create
docker compose exec -T -u postgres pg-test pgbackrest check
docker compose exec -T -u postgres pg-beta pgbackrest check

echo "== Caddy-Konfiguration neu laden (ohne Unterbruch)"
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile

echo "== Alertmanager-Konfiguration neu laden (Datei kann sich geaendert haben, Container nicht)"
curl -fsS -X POST http://127.0.0.1:9093/-/reload

echo "== Prometheus-Konfiguration neu laden (Abrufziele und Alarmregeln; SIGHUP, ohne Unterbruch)"
docker compose kill -s HUP prometheus

docker compose ps
