# Infrastruktur (Phase 2)

Entwicklungs-, Test- und Beta-Umgebung auf Retos Hetzner-Server, bis und mit Beta 2.
Ab Go-Live laufen dieselben Container auf flow.swiss (siehe Skill «rebell-betrieb»).

## Aufbau

| Teil | Wo | Zweck |
| --- | --- | --- |
| Server `rebell-dev` | Hetzner Cloud CPX32, Helsinki, Ubuntu 24.04 | App, PostgreSQL, MCP, Monitoring |
| Hetzner Firewall `rebell-fw` | Console | Eingehend nur 22/tcp, 80/tcp, 443/tcp+udp |
| Hetzner Backups | Console | Tägliches Abbild des ganzen Servers (7 Stände) |
| Object Storage | Hetzner, Falkenstein (anderer Standort), Bucket mit Objektsperre 14 Tage | pgBackRest: fortlaufende WAL-Sicherung, Voll- und Differenzsicherung, verschlüsselt |
| `pg-test`, `pg-beta` | Container, je eigenes Netz und Volume | Test nur mit Testdaten; Beta ab Beta 2 mit Kundendaten |
| Caddy | Container | HTTPS mit Let's Encrypt für `test.` und `beta.` |
| Prometheus, Alertmanager, Grafana, Uptime Kuma | Container, nur über SSH-Tunnel | Monitoring und Alarme |

Interne Oberflächen öffnen: `ssh -L 3000:127.0.0.1:3000 -L 3001:127.0.0.1:3001 -L 9090:127.0.0.1:9090 rebell@<server>`.

## Sicherung und Wiederherstellung

- Jedes WAL-Segment geht spätestens nach 60 Sekunden in den Object Storage (Datenverlust im Fehlerfall höchstens rund eine Minute).
- Vollsicherung sonntags 02:00, Differenzsicherung Montag bis Samstag 02:00 (Zürcher Zeit), Aufbewahrung 4 Vollsicherungen.
- Wiederherstellungstest sonntags 05:00 pro Umgebung in einem Wegwerf-Container ohne Netz: prüft, dass das letzte Kennzeichen aus `ops.restore_marker` vorhanden ist. Ergebnis und Dauer gehen als Kennzahl an Prometheus.
- Objektsperre (14 Tage) ist kürzer als die Aufbewahrung (rund 4 Wochen), damit `pgbackrest expire` alte Sicherungen löschen kann.

## Alarme

`monitoring/prometheus/alerts.yml`: Dienst oder Datenbank nicht erreichbar, WAL-Archivierung fehlerhaft, Sicherung älter als 26 Stunden, Wiederherstellungstest älter als 8 Tage, Speicher oder Arbeitsspeicher knapp. Versand per E-Mail über Alertmanager; später zusätzlich an den Betriebs-Agenten.

## Ausrollen

`scripts/deploy.sh` verlangt ein Ziel:

| Aufruf | Wirkung |
| --- | --- |
| `deploy.sh test` | Baut die Abbilder und startet die Testumgebung und die gemeinsamen Dienste (Caddy, Monitoring). Kein Dienst der Beta-Umgebung wird angefasst. |
| `deploy.sh beta` | Startet nur die Dienste der Beta-Umgebung. Baut nichts: Beta bekommt das Abbild, das zuletzt mit `test` gebaut wurde. |
| `deploy.sh alle` | Beides, für die Erstinstallation. Entfernt auch Container, die es in `compose.yaml` nicht mehr gibt. |

- Zur Beta-Umgebung gehört jeder Dienst, dessen Name auf `-beta` endet. Neue Dienste entsprechend benennen.
- Das PostgreSQL-Abbild `rebell/postgres:18` wird nur beim Dienst `pg-test` gebaut; `pg-beta` nutzt dasselbe Etikett ohne eigenen Build. Ändert sich das Abbild, läuft `pg-beta` bis zum nächsten `deploy.sh beta` mit dem bisherigen weiter.
- Gebaut wird ohne Herkunftsbescheinigung (`BUILDX_NO_DEFAULT_ATTESTATIONS=1`), damit ein unverändertes Abbild seine Kennung behält und Compose den Container nicht neu erstellt.

## Ablauf Einrichtung

1. Server in der Console bestellen (Reto), SSH-Schlüssel `claude-rebell` hinterlegen.
2. Repository nach `/opt/rebell` klonen, `sudo infra/scripts/bootstrap-server.sh rebell`.
3. age-Schlüssel auf dem Server erzeugen (`age-keygen -o ~/.config/sops/age/keys.txt`), öffentlichen Teil in `.sops.yaml` eintragen; privaten Teil zusätzlich bei Reto ablegen (sonst sind die Geheimnisse bei Verlust des Servers weg).
4. `secrets/hetzner.env.sops` aus der Vorlage erstellen.
5. `infra/scripts/deploy.sh alle` (Erstinstallation; danach je Umgebung, siehe «Ausrollen»).
6. Timer einschalten:
   ```
   sudo cp infra/systemd/* /etc/systemd/system/ && sudo systemctl daemon-reload
   for u in test beta; do sudo systemctl enable --now rebell-backup-full@$u.timer rebell-backup-diff@$u.timer rebell-restore-test@$u.timer; done
   sudo systemctl enable --now rebell-archivpruefung@test.timer   # Sprint 6: Nachtpruefung des Belegarchivs (ersetzt rebell-versiegeln@test)
   ```
7. Erste Vollsicherung und Wiederherstellungstest von Hand: `scripts/backup.sh beta full && scripts/restore-test.sh beta`.

## Registrierung und Super-Admin (F11)

- Die API versendet E-Mails über `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` (dieselben Werte wie für die Alarme). Absender ist `MAIL_ABSENDER_TEST`, sonst `ALERT_FROM`. Ohne diese Werte ist die Registrierung ausgeschaltet.
- Super-Admin eintragen (nur hier auf dem Server, nie über die Oberfläche). Das Konto muss schon bestehen und braucht Zwei-Faktor:
  ```
  docker compose exec api-test node node_modules/@rebell/db/dist/superadmin-cli.js <email>
  ```

## Gate G3

Wiederherstellung aus Backup erfolgreich getestet (`restore-test.sh` für test und beta grün, Dauer protokolliert) und Monitoring meldet (Testalarm kommt per E-Mail an).

## Noch offen

- Versionen der Images vor dem Ausrollen fixieren (heute Hauptversionen).
- Externe Erreichbarkeitsprüfung von ausserhalb des Servers (Uptime Kuma auf dem Server merkt einen Ausfall des Servers selbst nicht).
- Ab Beta 2: Belege pro Mandant verschlüsselt, Zwei-Faktor-Login, SSH nur noch über VPN oder feste Adresse.
