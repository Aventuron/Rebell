# Technologie-Stack

Stand 6.12.2026 · Entwurf Phase 1, Freigabe an Gate G2

Grundlage ist der Abschnitt "Technik und Betrieb" im Grobkonzept: eine Sprache (TypeScript), eine Datenbank (PostgreSQL), dieselben Container auf Hetzner und flow.swiss, nur Lizenzen, die ein proprietäres SaaS erlauben (kein AGPL, GPL, SSPL im Produkt). Dieses Dokument legt die einzelnen Bausteine fest. Versionen werden vor dem Einbau geprüft und im Repository festgehalten.

## Leitlinien

1. **Wenige Teile.** Jeder zusätzliche Dienst muss von Agenten betrieben werden. Darum keine eigene Warteschlange (Redis, Kafka), kein Kubernetes, keine zweite Datenbank.
2. **Die API ist die Wahrheit.** Die OpenAPI-Beschreibung wird zuerst geschrieben; Typen, Prüfung der Eingaben und das SDK für Weboberfläche und Admin-Panel werden daraus erzeugt.
3. **Buchhaltungsregeln in der Datenbank absichern**, nicht nur im Code: Soll gleich Haben, gebuchte Zeilen unveränderbar, Mandantentrennung per Row-Level Security. Ein Programmfehler darf diese Regeln nicht brechen können.
4. **Bekannte, verbreitete Bibliotheken**, in denen Agenten zuverlässig schreiben und für die es langfristig Updates gibt.

## Bausteine

| Bereich | Wahl | Lizenz | Begründung |
| --- | --- | --- | --- |
| Sprache, Laufzeit | TypeScript (strikt), Node.js 26 LTS | MIT | LTS mit Unterstützung bis 2029; ab 2027 gibt Node.js nur noch eine Hauptversion pro Jahr heraus |
| Aufbau des Codes | Ein Repository (Monorepo) mit pnpm-Workspaces: `api`, `web`, `admin`, `domain` (Buchhaltungsregeln ohne Datenbank), `agents`, `mcp`, `gateway` | MIT | Ein Ort für alles, gemeinsame Typen, eine Build-Pipeline |
| REST-API | Fastify, OpenAPI 3.1 als Quelle, Eingaben per JSON Schema geprüft | MIT | Schnell, stabil, OpenAPI-nah |
| GraphQL (nur lesend) | GraphQL Yoga mit Begrenzung von Tiefe und Grösse (GraphQL Armor) | MIT | Lesender Zugang für MCP und Datenabrufe, wie im Grobkonzept |
| Datenbank | PostgreSQL 18, Beträge als `numeric`, Row-Level Security pro Mandant | PostgreSQL | Wie im Grobkonzept |
| Datenbankzugriff | Kysely (SQL-nahes Abfrage-Werkzeug mit Typen), Migrationen als versionierte Schritte | MIT | Volle Kontrolle über SQL und Transaktionen, nötig für Row-Level Security und Sperren beim Buchen |
| Rechnen mit Geld | decimal.js im Code, `numeric(19,2)` für Beträge, `numeric(18,8)` für Kurse | MIT | Nie Gleitkomma (Fachregel) |
| Hintergrundaufgaben | pg-boss (Warteschlange in PostgreSQL) | MIT | Belege nachts verarbeiten, Webhooks, Versiegelung des Archivs, ohne zusätzlichen Dienst |
| Anmeldung | Better Auth: Passwort plus Zwei-Faktor (TOTP, Passkeys), Sitzungen, API-Schlüssel pro Mandant; OAuth 2.1 für MCP und externe Werkzeuge | MIT | Alles im eigenen Dienst, keine Daten bei Dritten; im Sprint 1 gegen die Anforderungen geprüft, Ersatz wäre Keycloak als eigener Dienst |
| MCP-Server | Offizielles MCP TypeScript SDK, Transport Streamable HTTP, im selben Dienst wie die API | MIT | Wie im Grobkonzept: gleiche Rechte, gleiche Protokolle |
| Modell-Gateway | Eigenes Paket mit Anthropic SDK; bis Beta 2 Anthropic-API, ab Go-Live AWS Bedrock EU über dieselbe Schnittstelle | MIT | Modellwechsel ohne Umbau; Kosten, Protokoll und Warteschlange an einer Stelle |
| Weboberfläche | React mit Vite, TanStack Router und Query, Komponenten auf Basis von Radix | MIT | Weit verbreitet, Agenten schreiben darin zuverlässig |
| Tabellen-Raster (Journal) | AG Grid Community | MIT | Tastaturbedienung wie in einer Tabellenkalkulation; nur die freie Ausgabe, nie die Enterprise-Ausgabe. Alternative: Glide Data Grid (MIT) |
| Mehrsprachigkeit | i18next, alle Texte von Anfang an in Sprachdateien | MIT | Deutsch zum Start, Französisch bald nach Go-Live |
| QR-Rechnung | swissqrbill (erzeugt QR-Teil nach Swiss Payment Standards) | MIT | Verbreitet, gepflegt; Ausgabe wird gegen die Prüfbeispiele von SIX getestet |
| PDF erzeugen | pdf-lib, eigene Dokumente direkt als PDF/A | MIT | Kein iText (AGPL) |
| PDF/A für eingehende Belege | offen, Abklärung im Sprint 1 (Ghostscript nur als separates Programm oder kommerzielle Lizenz) | offen | Siehe Grobkonzept, Fallen |
| Bankdateien | camt.053/054 einlesen, pain.001 erzeugen; Prüfung gegen die XSD-Schemas der Swiss Payment Standards | MIT (fast-xml-parser, libxml2) | Fachregel Zahlungsverkehr |
| MWST an ESTV | XML nach eCH-0217 (E-MWST) | offener Standard | Formular und XML aus derselben Berechnung |
| Excel-Export | ExcelJS | MIT | Berichte als Excel |
| Volltextsuche | PostgreSQL-Volltextsuche; Tesseract nur für Texte aus Bildern | PostgreSQL, Apache 2.0 | Keine Suchmaschine als eigener Dienst |
| Objektspeicher | S3-Schnittstelle (AWS SDK v3), Hetzner Object Storage mit Objektsperre, später flow.swiss | Apache 2.0 | Gleiche Schnittstelle auf beiden Plattformen |
| Tests | Vitest (Einheit, Fachregeln), fast-check (z. B. "jede Buchung ist ausgeglichen" mit Tausenden Zufallsfällen), Playwright (Oberfläche), Prüffälle als Dateien im Repository | MIT, Apache 2.0 | Prüffälle sind die fachliche Abnahme in maschinenlesbarer Form |
| Build und Prüfung | GitHub Actions im privaten Repository: Tests, Prüffälle, Lizenzprüfung, Stückliste der Bibliotheken (SBOM), Container bauen | Dienst | Lizenzprüfung blockiert AGPL, GPL, SSPL |
| Abhängigkeits-Updates | Dependabot | Dienst | In GitHub eingebaut |
| Container und Betrieb | Docker Compose, Caddy (HTTPS automatisch), pgBackRest | Apache 2.0, MIT | Ein Server bis Beta 2, wenige VMs auf flow.swiss |
| Monitoring | Prometheus, Grafana, Uptime Kuma, Alarme an den Betriebs-Agenten | Apache 2.0, AGPL (nur intern, unverändert), MIT | Grafana ist laut Grobkonzept intern erlaubt |
| Geheimnisse | SOPS mit age, verschlüsselt im Repository; Schlüssel pro Mandant für Belege | MPL 2.0, BSD | Keine Passwörter im Klartext |

## KI-Modelle

| Aufgabe | Modellklasse | Bemerkung |
| --- | --- | --- |
| Micro-Agents (Felder lesen, Belegart erkennen) | Haiku | Günstigste Stufe; Kosten im Test mit 200 eigenen Belegen messen |
| Kontierung, Abstimmungen, Kontrolleur | Sonnet | Begründung in Worten wird protokolliert |
| Begleiter (Controller, CFO, Audit, Steuer-Audit) | Sonnet, für schwierige Fragen Opus | Werkzeuge rufen nur die eigene API auf |

Modell und Version der Anweisungen werden pro Handlung protokolliert. Jeder Modellwechsel läuft zuerst durch alle Prüffälle. Für Bedrock EU wird bis G2 geprüft, welche dieser Modelle über das EU-Profil verfügbar sind ([AWS, Inferenzprofile](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-support.html), [AWS-Leitfaden für die Schweiz](https://aws.amazon.com/blogs/alps/unlocking-ai-flexibility-in-switzerland-a-guide-to-cross-region-inference-for-eu-data-processing-and-model-access)).

## Bewusst nicht gewählt

| Was | Warum nicht |
| --- | --- |
| NestJS, Prisma | Mehr Abstraktion, Row-Level Security und Transaktionen schwerer zu kontrollieren |
| Redis, Kafka, eigene Suchmaschine | Zusätzliche Dienste ohne Nutzen bei unter 300 Kunden |
| Kubernetes | Ab CHF 190 pro Monat, zu viel Betrieb für den Start |
| Keycloak (vorerst) | Eigener Java-Dienst; nur falls Better Auth die Anforderungen nicht erfüllt |
| Handsontable, AG Grid Enterprise | Kostenpflichtige Lizenz |
| iText, MinIO | AGPL |

## Offene Punkte bis G2

- PDF/A-Umwandlung eingehender Belege ohne AGPL (Spike Sprint 1 oder Entscheid jetzt)
- ~~Better Auth gegen die Anforderungen prüfen~~ Geprüft im Sprint 1 (6.12.2026): Better Auth 1.7 (MIT) deckt Passwort, Zwei-Faktor (TOTP, Passkeys als Plugin), Sitzungen und OAuth 2.1 mit dynamischer Client-Registrierung für MCP ab; Telemetrie ausgeschaltet. Rollen pro Unternehmen und API-Schlüssel bleiben bewusst in der eigenen Datenbank (Row-Level Security), Better Auth verwaltet nur die Identität. Konten nur für eingeladene Benutzer. Keycloak ist nicht nötig.
- Bedrock EU: verfügbare Modelle
- Anbieter Zahlungen, E-Mail, Zeitstempel (in 06-Abklaerungen.md)

Quellen: [Node.js, neuer Release-Rhythmus](https://nodejs.org/en/blog/announcements/evolving-the-nodejs-release-schedule), [eCH-0217 E-MWST](https://www.ech.ch/sites/default/files/imce/eCH-Dossier/eCH-Dossier_PDF_Publikationen/Hauptdokument/STAN_d_REP_2024_02_09_eCH-0217_V1.0.1_E-MWST.pdf)
