#!/usr/bin/env bash
# Rollt den Stand aus dem Repository auf dem Server aus. Als Betriebsbenutzer in /opt/rebell/infra.
# Erwartet den age-Schluessel in ~/.config/sops/age/keys.txt.
#
# Aufruf: deploy.sh test | beta | alle
#   test  Testumgebung und gemeinsame Dienste (Caddy, Monitoring). Fasst keinen Dienst der Beta-Umgebung an.
#   beta  Nur die Dienste der Beta-Umgebung (Name endet auf «-beta»). Baut nichts: Beta bekommt das Abbild,
#         das zuletzt mit «test» gebaut wurde.
#   alle  Beides, fuer die Erstinstallation.
set -euo pipefail
cd "$(dirname "$0")/.."

ZIEL="${1:-}"
case "$ZIEL" in
  test|beta|alle) ;;
  *)
    echo "Aufruf: $0 test | beta | alle" >&2
    echo "  test  Testumgebung und gemeinsame Dienste; die Beta-Umgebung bleibt unberuehrt" >&2
    echo "  beta  nur die Beta-Umgebung" >&2
    echo "  alle  beides (Erstinstallation)" >&2
    exit 2
    ;;
esac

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

# Dienste je Ziel: Beta-Dienste enden auf «-beta» (Namensregel in compose.yaml), alle anderen gehoeren zu «test».
mapfile -t DIENSTE_BETA < <(docker compose config --services | grep -- '-beta$' | sort)
mapfile -t DIENSTE_TEST < <(docker compose config --services | grep -v -- '-beta$' | sort)
case "$ZIEL" in
  test) DIENSTE=("${DIENSTE_TEST[@]}"); DATENBANKEN=(pg-test) ;;
  beta) DIENSTE=("${DIENSTE_BETA[@]}"); DATENBANKEN=(pg-beta) ;;
  alle) DIENSTE=("${DIENSTE_TEST[@]}" "${DIENSTE_BETA[@]}"); DATENBANKEN=(pg-test pg-beta) ;;
esac
if [ "${#DIENSTE[@]}" -eq 0 ]; then
  echo "Fehler: keine Dienste fuer das Ziel «${ZIEL}» gefunden" >&2
  exit 1
fi
echo "== Ziel «${ZIEL}»: ${DIENSTE[*]}"

# Ohne Herkunftsbescheinigung bauen: sie aendert die Kennung des Abbilds bei jedem Build, auch ohne Aenderung
# am Inhalt, und Compose erstellt dann den Container neu.
export BUILDX_NO_DEFAULT_ATTESTATIONS=1

if [ "$ZIEL" = beta ]; then
  echo "== Abbilder pruefen (Beta baut nichts)"
  if ! docker image inspect rebell/postgres:18 >/dev/null 2>&1; then
    echo "Fehler: Abbild rebell/postgres:18 fehlt. Zuerst «$0 test» ausfuehren." >&2
    exit 1
  fi
else
  echo "== Container bauen"
  docker compose build --pull "${DIENSTE_TEST[@]}"
fi

echo "== Container starten"
if [ "$ZIEL" = alle ]; then
  docker compose up -d --remove-orphans
else
  # Mit Dienstnamen fasst Compose nur diese Dienste an; ohne --remove-orphans, damit nichts anderes entfernt wird.
  docker compose up -d "${DIENSTE[@]}"
fi

echo "== Warten auf die Datenbanken"
for svc in "${DATENBANKEN[@]}"; do
  for _ in $(seq 1 30); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q "$svc")")" = healthy ] && break
    sleep 2
  done
done

echo "== pgBackRest-Stanzas anlegen (idempotent)"
for svc in "${DATENBANKEN[@]}"; do
  docker compose exec -T -u postgres "$svc" pgbackrest stanza-create
done
for svc in "${DATENBANKEN[@]}"; do
  docker compose exec -T -u postgres "$svc" pgbackrest check
done

if [ "$ZIEL" = beta ]; then
  docker compose ps "${DIENSTE[@]}"
  exit 0
fi

echo "== Caddy-Konfiguration neu laden (ohne Unterbruch)"
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile

echo "== Alertmanager-Konfiguration neu laden (Datei kann sich geaendert haben, Container nicht)"
curl -fsS -X POST http://127.0.0.1:9093/-/reload

echo "== Prometheus-Konfiguration neu laden (Abrufziele und Alarmregeln; SIGHUP, ohne Unterbruch)"
docker compose kill -s HUP prometheus

docker compose ps
