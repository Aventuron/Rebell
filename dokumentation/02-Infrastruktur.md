# Infrastruktur

Stand 19.12.2026 · Beschreibt die Server und Dienste, die heute für Rebell eingerichtet sind: eigene auf Hetzner und externe. Wird mit jedem Sprint nachgeführt, der an der Infrastruktur etwas ändert.

Hier stehen keine Geheimnisse. Schlüssel und Passwörter liegen ausschliesslich verschlüsselt in `infra/secrets/hetzner.env.sops` (siehe «Geheimnisse und Zugänge»). Die Einzelheiten zum Aufbau und zur Einrichtung stehen in `infra/README.md`, die Konfiguration selbst in `infra/`.

## Überblick

| Was | Anbieter | Standort | Zweck |
| --- | --- | --- | --- |
| Server `rebell-dev` | Hetzner Cloud | Helsinki (Finnland) | Alle Container: Anwendung, Datenbanken, Monitoring |
| Firewall `rebell-fw` | Hetzner Cloud | – | Lässt von aussen nur SSH, HTTP und HTTPS zu |
| Hetzner Backups | Hetzner Cloud | – | Tägliches Abbild des ganzen Servers |
| Bucket `rebell-backup` | Hetzner Object Storage | Falkenstein (Deutschland) | Sicherung der Datenbanken |
| Bucket `rebell-belege-test` | Hetzner Object Storage | Falkenstein (Deutschland) | Belegarchiv der Testumgebung |
| Domains `test.` und `beta.rebell.alpaca-consulting.ch` | DNS von Reto verwaltet | – | Adressen der beiden Umgebungen |
| Let's Encrypt | extern | – | HTTPS-Zertifikate |
| Brevo | extern | – | E-Mail-Versand (SMTP) |
| Anthropic API | extern | – | KI-Modelle (Zugang eingerichtet) |
| GitHub | extern | – | Quellcode, automatische Prüfung, Abhängigkeits-Updates |
| Container-Register (Docker Hub, gcr.io) und Paketquellen | extern | – | Images und Pakete beim Bauen und Einrichten |

Alles bei Hetzner liegt im Hetzner-Projekt «Rebell».

## Eigene Infrastruktur auf Hetzner

### Server `rebell-dev`

| Merkmal | Wert |
| --- | --- |
| Typ | Hetzner Cloud CPX32 |
| Standort | Helsinki |
| Betriebssystem | Ubuntu 24.04 LTS |
| Öffentliche Adresse | IPv4 5.222.74.235, dazu IPv6 |
| Betriebsbenutzer | `rebell`, Code in `/opt/rebell` (git-Klon dieses Repositorys) |
| Laufzeit | Docker Engine mit Docker Compose (`infra/compose.yaml`) |

Auf diesem einen Server laufen beide Umgebungen, getrennt nach Containern, Netzen und Datenbanken:

| Umgebung | Adresse | Stand |
| --- | --- | --- |
| Test | `https://test.rebell.alpaca-consulting.ch` | Läuft: API, Anmeldung, MCP und Weboberfläche. Nur Testdaten. |
| Beta | `https://beta.rebell.alpaca-consulting.ch` | Datenbank und Adresse stehen, die Anwendung läuft dort noch nicht. Die Adresse antwortet mit einem Platzhalter. |

Absicherung des Servers (`infra/scripts/bootstrap-server.sh`):

- Hetzner Firewall `rebell-fw`: eingehend nur 22/tcp (SSH), 80/tcp, 443/tcp und 443/udp sowie ICMP.
- Zusätzlich `ufw` auf dem Server mit denselben Ports und `fail2ban` für SSH.
- SSH nur mit Schlüssel, keine Anmeldung mit Passwort.
- Automatische Sicherheits-Updates (`unattended-upgrades`), Neustart bei Bedarf um 04:30.
- Hetzner Backups: tägliches Abbild des ganzen Servers, 7 Stände.

### Container auf dem Server

| Container | Aufgabe | Von aussen erreichbar |
| --- | --- | --- |
| `caddy` | Webserver und Eingang für beide Umgebungen, HTTPS mit Let's Encrypt | Ja, 80 und 443 |
| `api-test` | REST-API, GraphQL, Anmeldung und MCP-Server der Testumgebung | Nur über `caddy` |
| `web-test` | Weboberfläche der Testumgebung (statisch) | Nur über `caddy` |
| `pg-test` | PostgreSQL 18 der Testumgebung, mit pgBackRest | Nein |
| `pg-beta` | PostgreSQL 18 der Beta-Umgebung, mit pgBackRest | Nein |
| `prometheus` | Sammelt Kennzahlen, wertet Alarmregeln aus | Nein, nur SSH-Tunnel |
| `alertmanager` | Verschickt Alarme per E-Mail | Nein, nur SSH-Tunnel |
| `grafana` | Auswertung der Kennzahlen | Nein, nur SSH-Tunnel |
| `uptime-kuma` | Prüft die Erreichbarkeit der Adressen | Nein, nur SSH-Tunnel |
| `node-exporter`, `cadvisor` | Kennzahlen von Server und Containern | Nein |
| `pg-exporter-test`, `pg-exporter-beta` | Kennzahlen der beiden Datenbanken | Nein |

Netze: `edge` (Caddy, öffentlich), `test` und `beta` (abgeschottet, ohne Verbindung nach aussen), `monitoring` (intern) und `ausgang`. Über `ausgang` erreicht `api-test` die externen Dienste (Object Storage, E-Mail); Ports sind dort keine veröffentlicht. `api-test` hängt zusätzlich am Netz `monitoring`: Prometheus liest dort die Kennzahlen zur Versiegelung des Belegarchivs (`/kennzahlen`, von aussen nicht erreichbar).

### Zeitgesteuerte Aufgaben (systemd-Timer)

Alle Zeiten in Zürcher Zeit.

| Aufgabe | Wann | Umgebungen |
| --- | --- | --- |
| Vollsicherung der Datenbank | Sonntag 02:00 | test, beta |
| Differenzsicherung der Datenbank | Montag bis Samstag 02:00 | test, beta |
| Wiederherstellungstest | Sonntag 05:00 | test, beta |
| Nachtprüfung des Belegarchivs (alle Mandanten: Kette, Siegel, Vergleich mit dem gesperrten Speicher) | täglich 00:15 | test |

### Alarme zum Belegarchiv

Jedes Glied der Prüfwert-Kette wird beim Eintrag sofort versiegelt (signiert und im Bucket mit Objektsperre abgelegt). Ein tägliches Siegel gibt es nicht mehr.

| Alarm | Auslöser |
| --- | --- |
| `VersiegelungFehlgeschlagen` | Ein Versiegeln ist in den letzten 10 Minuten fehlgeschlagen; der Vorgang am Archiv wurde abgelehnt |
| `VersiegelungNichtBereit` | API seit 5 Minuten nicht erreichbar, oder Siegelschlüssel bzw. Speicher nicht eingerichtet |
| `ArchivpruefungAbweichung` | Die Nachtprüfung hat eine Abweichung zwischen Datenbank und gesperrtem Speicher gefunden |
| `ArchivpruefungZuAlt`, `ArchivpruefungFehlt` | Seit 26 Stunden keine vollständige Nachtprüfung |

Beim Start des Containers `api-test` werden nach den Migrationen Glieder nachgetragen, die noch kein Siegel haben (einmalig nötig für die Glieder aus der Zeit der täglichen Versiegelung; danach ohne Wirkung).

### Hetzner Object Storage

Der Object Storage liegt in Falkenstein und damit an einem anderen Standort als der Server. Angesprochen wird er über die S3-Schnittstelle (Endpunkt `fsn1.your-objectstorage.com`).

| Bucket | Inhalt | Objektsperre |
| --- | --- | --- |
| `rebell-backup` | Sicherungen von pgBackRest für test und beta: fortlaufend jedes WAL-Segment (spätestens nach 60 Sekunden), dazu Voll- und Differenzsicherungen. Verschlüsselt mit einem eigenen Passwort je Umgebung. Aufbewahrung 4 Vollsicherungen. | 14 Tage |
| `rebell-belege-test` | Belege der Testumgebung und die versiegelten Glieder der Prüfwert-Kette (`<Mandant>/kette/…`), vom Belegarchiv geschrieben | 365 Tage (Testwert) |

Die Objektsperre verhindert, dass gesicherte Daten und Belege vor Ablauf der Frist gelöscht oder überschrieben werden, auch mit gültigem Zugang. Für die Beta-Umgebung gibt es noch keinen Beleg-Bucket.

### Domains

Die Adressen `test.rebell.alpaca-consulting.ch` und `beta.rebell.alpaca-consulting.ch` zeigen auf den Server. Die DNS-Einträge der Domain `alpaca-consulting.ch` verwaltet Reto; im Repository ist dazu nichts hinterlegt.

## Externe Dienste

### Brevo (E-Mail)

Sämtliche E-Mails gehen per SMTP über Brevo (`smtp-relay.brevo.com`, Port 587, mit TLS). Zwei Stellen senden:

| Absender | Was |
| --- | --- |
| `api-test` (nodemailer) | Registrierung (Bestätigung der E-Mail-Adresse, Genehmigung), «Passwort vergessen», Wechsel der E-Mail-Adresse im Profil (Bestätigung, Hinweise) |
| `alertmanager` | Alarme des Monitorings an den Betrieb (Reto) |

Beide nutzen dasselbe SMTP-Konto. Die Absenderadressen liegen unter `alpaca-consulting.ch` und sind bei Brevo freigegeben. Brevo nimmt Einlieferungen für dieses Konto nur von der Adresse des Servers an (IP-Sperre). Ohne hinterlegte SMTP-Werte ist die Registrierung ausgeschaltet, und der Alertmanager läuft ohne Versand.

### Let's Encrypt (Zertifikate)

Caddy bezieht und erneuert die HTTPS-Zertifikate für beide Adressen selbständig bei Let's Encrypt. Dafür müssen die Ports 80 und 443 von aussen erreichbar sein.

### Anthropic API (KI-Modelle)

Bei Anthropic besteht der Workspace «Rebell» mit einem Ausgabenlimit; der Schlüssel dazu liegt verschlüsselt bei den übrigen Geheimnissen. Im Code spricht einzig das Paket `gateway` mit der Anthropic API. Es protokolliert Modell, Tokens und Kosten und hält ein Monatslimit ein. Seit Sprint 16 ruft der Dienst `api` das Gateway auf, um Lieferantenrechnungen zu lesen. Der Container `api-test` erhält dafür zwei Werte aus der SOPS-Datei: `ANTHROPIC_API_KEY` und `KI_MONATSLIMIT_USD_TEST` (im Container `KI_MONATSLIMIT_USD`, Monatslimit in USD). Fehlt einer der beiden, startet der Dienst ohne Modell und liest von Rechnungen nur den QR-Code.

An Anthropic (USA) gehen ausschliesslich Lieferantenrechnungen (das ganze PDF) von Unternehmen, deren Inhaber unter Einstellungen › Unternehmen «Rechnungen durch KI auslesen» eingeschaltet hat. Die Vorgabe ist aus. Jeder Aufruf steht im Protokoll `modell_aufruf` mit Agent, Modell, Tokens und Kosten. Der Weg nach aussen führt über das Netz `ausgang`.

### GitHub

| Teil | Zweck |
| --- | --- |
| Repository `Aventuron/Rebell` (privat) | Quellcode, Dokumentation, Infrastruktur-Konfiguration, verschlüsselte Geheimnisse |
| GitHub Actions | Prüfung bei jedem Pull Request und auf `main`: Bauen, Tests, Oberflächentests, Infrastruktur prüfen, Stückliste (SBOM), Lizenzprüfung |
| Dependabot | Wöchentliche Updates für npm-Bibliotheken, GitHub Actions und Docker-Images |

Der Server holt den Code mit einem Deploy-Schlüssel, der nur lesen darf. Ausgerollt wird von Hand mit `infra/scripts/deploy.sh` auf dem Server; GitHub hat keinen Zugang zum Server. Das Skript verlangt ein Ziel: `test` (Testumgebung und gemeinsame Dienste wie Caddy und Monitoring), `beta` (nur die Dienste der Beta-Umgebung, Name endet auf `-beta`) oder `alle` (Erstinstallation). Ein Ausrollen auf Test fasst die Beta-Datenbank nicht an. Das PostgreSQL-Abbild wird nur einmal gebaut (beim Dienst `pg-test`); Beta übernimmt es beim Ausrollen auf Beta.

### Container-Register und Paketquellen

Beim Bauen und Einrichten werden Images und Pakete von aussen geholt. Im laufenden Betrieb hängt Rebell nicht von ihnen ab.

| Quelle | Was |
| --- | --- |
| Docker Hub | Basis-Images: Node.js, PostgreSQL, Caddy, Prometheus, Alertmanager, Grafana, Uptime Kuma, Exporter |
| gcr.io | Image von cAdvisor |
| npm-Register | Bibliotheken beim Bauen der Anwendung |
| Ubuntu- und Docker-Paketquellen, GitHub Releases | Betriebssystem-Updates, Docker Engine, SOPS |

## Geheimnisse und Zugänge

- Alle Schlüssel und Passwörter stehen in `infra/secrets/hetzner.env.sops`, verschlüsselt mit SOPS und age. Welche Werte es gibt, zeigt die Vorlage `infra/secrets/hetzner.env.example`.
- Der private age-Schlüssel liegt auf dem Server und zusätzlich bei Reto. `deploy.sh` entschlüsselt die Datei beim Ausrollen auf dem Server.
- Zugang zum Server gibt es nur per SSH mit Schlüssel. Monitoring-Oberflächen (Grafana, Prometheus, Uptime Kuma) sind nur über einen SSH-Tunnel erreichbar.
- Die Konsolen von Hetzner, Brevo, Anthropic und GitHub bedient Reto mit seinen eigenen Konten.
