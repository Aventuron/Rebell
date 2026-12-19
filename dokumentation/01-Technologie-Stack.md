# Technologie-Stack

Stand 19.12.2026 · Beschreibt den gebauten Stand auf `main`. Wird mit jedem Sprint nachgeführt, der am Stack etwas ändert.

Grundsätze: eine Sprache (TypeScript), eine Datenbank (PostgreSQL), alles in Containern, nur Lizenzen, die ein proprietäres SaaS erlauben (kein AGPL, GPL, SSPL im Produkt).

## Leitlinien

1. **Wenige Teile.** Jeder zusätzliche Dienst muss von Agenten betrieben werden. Darum keine eigene Warteschlange (Redis, Kafka), kein Kubernetes, keine zweite Datenbank.
2. **Die API ist die Wahrheit.** Die Schemas der REST-API stehen im Code. Sie prüfen jede Eingabe, und aus ihnen entsteht die OpenAPI-Beschreibung unter `/v1/openapi.json`. Die Weboberfläche spricht ausschliesslich über diese API mit dem System.
3. **Buchhaltungsregeln in der Datenbank absichern**, nicht nur im Code: Soll gleich Haben, gebuchte Zeilen unveränderbar, Mandantentrennung per Row-Level Security. Ein Programmfehler darf diese Regeln nicht brechen können.
4. **Bekannte, verbreitete Bibliotheken**, in denen Agenten zuverlässig schreiben und für die es langfristig Updates gibt.

## Bausteine

Die genauen Versionen stehen in den `package.json`-Dateien, im `Dockerfile` und in `infra/compose.yaml`.

### Grundlage und Server

| Bereich | Gebaut | Lizenz |
| --- | --- | --- |
| Sprache, Laufzeit | TypeScript 7 (strikt), Node.js 26 | Apache 2.0, MIT |
| Aufbau des Codes | Monorepo mit pnpm-Workspaces, fünf Pakete: `domain` (Buchhaltungsregeln ohne Datenbank), `db` (Schema, Migrationen, Abfragen), `api` (REST, Anmeldung, GraphQL, MCP), `gateway` (KI-Modelle), `web` (Oberfläche inklusive Super-Admin) | MIT |
| REST-API | Fastify 5, Eingaben per JSON Schema geprüft, OpenAPI 3.1 daraus erzeugt | MIT |
| GraphQL (nur lesend) | Mercurius, Abfragetiefe auf 7 begrenzt | MIT |
| Datenbank | PostgreSQL 18, Beträge als `numeric(19,2)`, Row-Level Security pro Mandant | PostgreSQL |
| Datenbankzugriff | Kysely, Migrationen als nummerierte SQL-Dateien | MIT |
| Rechnen mit Geld | decimal.js, nie Gleitkomma | MIT |

### Anmeldung, KI, Belege

| Bereich | Gebaut | Lizenz |
| --- | --- | --- |
| Anmeldung | Better Auth 1.7: Passwort (mindestens 12 Zeichen), Zwei-Faktor mit TOTP, Sitzungen, «Passwort vergessen», OAuth 2.1 für MCP. Konten nur für eingeladene oder genehmigte Benutzer. Rollen und API-Schlüssel pro Mandant liegen in der eigenen Datenbank unter Row-Level Security. | MIT |
| MCP-Server | Offizielles MCP TypeScript SDK, Streamable HTTP, im selben Dienst wie die API | MIT |
| Modell-Gateway | Eigenes Paket mit Anthropic SDK, einzige Stelle für KI-Aufrufe; protokolliert Modell, Tokens und Kosten, hält ein Monatslimit ein. Seit Sprint 16 im Einsatz: Der Dienst `api` ruft es auf, um Lieferantenrechnungen zu lesen (PDF als Eingabe, feste Antwortform als JSON-Schema, Zwischenspeicher für das PDF). | MIT |
| Lieferantenrechnungen lesen | Atomic-Agents: je Feld ein eigener Modellaufruf mit Claude Haiku 5.5 (34 je Rechnung), gleichzeitig, im Dienst `api` ohne eigene Warteschlange. Nur wenn das Unternehmen «Rechnungen durch KI auslesen» eingeschaltet hat. | – |
| PDF lesen und anzeigen | pdfjs-dist: im Server zum Prüfen (Seitenzahl, Passwort) und Rendern der Seiten, in der Oberfläche zur Anzeige der Rechnung mit Markierung der Fundstelle (erst geladen, wenn eine Rechnung geöffnet wird) | Apache 2.0 |
| QR-Code der QR-Rechnung | zxing-wasm liest den Swiss-QR-Code aus der gerenderten Seite; @napi-rs/canvas rendert die Seite im Server. Das WebAssembly-Modul liegt im Paket, nichts wird nachgeladen. Der QR-Code wird im eigenen Server gelesen, ohne KI. | MIT |
| E-Mail | nodemailer über SMTP (Brevo): Registrierung, Passwort vergessen, Wechsel der E-Mail-Adresse, Alarme | MIT-0 |
| PDF erzeugen | pdfkit (Berichte) | MIT |
| Berichte exportieren | CSV und PDF | – |
| Belegarchiv | S3-Schnittstelle (AWS SDK v3) auf Hetzner Object Storage mit Objektsperre, SHA-256 pro Beleg, Hash-Kette; jedes Glied sofort mit Ed25519 signiert und im Speicher mit Objektsperre abgelegt | Apache 2.0 |

### Oberfläche, Tests, Build

| Bereich | Gebaut | Lizenz |
| --- | --- | --- |
| Weboberfläche | React 19 mit Vite, TanStack Router und Query, Komponenten auf Basis von Radix; statisch ausgeliefert von Caddy | MIT |
| Erscheinungsbild | Eigenes Stylesheet (`packages/web/src/stil.css`) ohne CSS-Bibliothek. Zwei Ansichten (Hell, Retro) und zwei Dichten (Übersichtlich, Kompakt), gewählt über `data-ansicht` und `data-dichte` am `<html>`-Element. Alle Farben, Schriften, Abstände und Rundungen stehen als Variablen im Abschnitt «Marken» dieser einen Datei | – |
| Schriften | Geist und Geist Mono (Hell), JetBrains Mono und VT323 (Retro), als Fontsource-Pakete eingebaut und vom eigenen Server ausgeliefert; kein Abruf bei Dritten | SIL OFL 1.1 |
| Journal | Eigene Tabelle mit Tastaturbedienung, ohne Raster-Bibliothek | – |
| QR-Code für Zwei-Faktor | qrcode | MIT |
| Tests | Vitest (Einheit, Fachregeln, API gegen echtes PostgreSQL 18), fast-check (Zufallsfälle), Playwright (Oberfläche gegen echte API, je einmal mit hellem und mit dunklem Gerät), axe-core für die Prüfung auf WCAG 2.2 AA (nur in den Tests, nicht im Produkt) | MIT, Apache 2.0, MPL 2.0 |
| Build und Prüfung | GitHub Actions bei jedem PR: Bauen, Tests, Oberflächentests, Infrastruktur prüfen, Stückliste (SBOM), Lizenzprüfung blockiert AGPL, GPL, SSPL | Dienst |
| Abhängigkeits-Updates | Dependabot, wöchentlich, für npm-Bibliotheken, GitHub Actions und Docker-Images | Dienst |

### Betrieb

| Bereich | Gebaut | Lizenz |
| --- | --- | --- |
| Server | Ein Hetzner-Server (Helsinki), Docker Compose, Umgebung «test» läuft, Datenbank für «beta» steht bereit | Apache 2.0 |
| Webserver | Caddy, HTTPS automatisch, öffentlich offen nur 80 und 443 | Apache 2.0 |
| Sicherung | pgBackRest verschlüsselt auf Hetzner Object Storage, täglich um 02:00 (sonntags voll, sonst differenziell), Wiederherstellungstest jeden Sonntag um 05:00, gesteuert über systemd-Timer | MIT |
| Ausrollen | Skript `infra/scripts/deploy.sh` auf dem Server (Ziel `test`, `beta` oder `alle`), baut die Container aus dem Repository | – |
| Monitoring | Prometheus, Alertmanager (Alarme per E-Mail), Grafana, Uptime Kuma, node-exporter, cAdvisor, postgres-exporter; alles nur per SSH-Tunnel erreichbar | Apache 2.0, AGPL (Grafana, nur intern und unverändert), MIT |
| Geheimnisse | SOPS mit age, verschlüsselt im Repository | MPL 2.0, BSD |
