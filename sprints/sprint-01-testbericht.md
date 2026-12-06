# Sprint 1 «Fundament»: Testbericht pro Intent

Stand: 6.12.2026, Zweig `claude/project-thread-4n9pl1` (PR 9). **Abnahme durch Reto am 6.12.2026:** F1, F3, F4 und F5 erfüllt; F2 teilweise, bis Reto die Kontenliste und die MWST-Codes fachlich durchgesehen hat.

**Gesamtbild.** 68 automatische Tests grün (Domäne 7, Datenbank 30, Modell-Gateway 4, API/MCP/GraphQL/Anmeldung 27), lokal und in GitHub Actions gegen PostgreSQL 18. Die API läuft auf der Testumgebung https://test.rebell.alpaca-consulting.ch. Reto hat am 6.12.2026 Claude über OAuth mit der Testumgebung verbunden; aus einem Claude-Chat entstand ein Buchungsentwurf (Software-Abo, 6570 an 1020, CHF 49.00, Quelle «mcp», erfasst von Retos Benutzer).

| Intent | Abnahme Reto (6.12.2026) | Offen |
|---|---|---|
| F1 Mandant, Unternehmen, Benutzer, Rollen | erfüllt | – |
| F2 Kontenplan und MWST-Codes | teilweise | Fachliche Durchsicht der Kontenliste und MWST-Codes durch Reto |
| F3 Buchen über die API | erfüllt | – |
| F4 Änderungsprotokoll | erfüllt | – |
| F5 MCP und Modell-Gateway | erfüllt | – |

## F1 Mandant, Unternehmen, Benutzer und Rollen

| AK | Nachweis | Ergebnis |
|---|---|---|
| 1 Nur Unternehmen mit Rolle sichtbar, über API, GraphQL und MCP | Datenbank: «AK1: Ein Benutzer sieht nur Unternehmen …», «Buchungen, Konten und Protokoll anderer Unternehmen bleiben unsichtbar». API: «F1 AK1: ein Schlüssel sieht nur seine Unternehmen». GraphQL: «F1 AK1: ein Zugang sieht über GraphQL nur seine Unternehmen». MCP: «AK2: ein fremder Zugang sieht das Unternehmen nicht». Live: Retos Claude sieht nur die Muster GmbH. | erfüllt |
| 2 Fremder Mandant gesperrt, auch ohne Prüfung im Code | Drei Tests direkt gegen die Datenbank (Lesen, Schreiben, ohne Kontext) mit Row-Level Security (FORCE) | erfüllt |
| 3 Rolle «Lesend» schreibt nie | «AK3: Die Rolle Lesend kann nichts schreiben, weder über die Anwendung noch direkt» | erfüllt |
| 4 Neuer API-Schlüssel nur Entwürfe | Datenbank «AK4 …», API «Entwurfs-Schlüssel kann nicht direkt buchen», MCP `buchen=true` wird abgewiesen | erfüllt |

Grenzen eingehalten: ein Benutzer gehört zu genau einem Mandanten; Zwei-Faktor (TOTP) einschaltbar und getestet. Fachregeln: Passwörter nur als Hash (Better Auth), API-Schlüssel nur als SHA-256-Prüfwert, auch nicht im Protokoll (Test «Protokoll speichert keine Schlüssel-Prüfwerte»).

## F2 Kontenplan und MWST-Codes

| AK | Nachweis | Ergebnis |
|---|---|---|
| 1 Bereit in unter 5 Sekunden | Test misst die Einrichtung (vollständig, effektive MWST) | erfüllt |
| 2 Richtiger Satz für jedes Datum ab 1.1.2018 | Prüffälle 7.7/2.5/3.7 % bis 31.12.2023, 8.1/2.6/3.8 % ab 1.1.2024; Sätze bei der ESTV am 6.12.2026 geprüft | erfüllt |
| 3 Konto mit Bewegungen nur sperren | «AK3: Konto mit Bewegungen lässt sich nicht löschen, nur sperren» | erfüllt |
| 4 Wahl vollständig oder schlank, Ergänzen per Knopfdruck (Entscheid Reto) | Test AK4; REST `POST /konten/ergaenzen` | erfüllt |

Offen für Reto: Die Kontenliste (149 Konten, davon 68 in der schlanken Auswahl) und die MWST-Codes sind ein Entwurf nach KMU-Kontenrahmen und brauchen Retos fachliche Durchsicht (`packages/db/vorlagen/kmu-kontenrahmen.txt`).

## F3 Buchen über die API

| AK | Nachweis | Ergebnis |
|---|---|---|
| 1 Soll = Haben von der Datenbank erzwungen, 10 000 Zufallsfälle | 2 × 10 000 Zufallsfälle (fast-check) für die Prüfung vor dem Buchen; Datenbanktests: unausgeglichene Buchung kann weder gebucht noch direkt als gebucht eingefügt werden | erfüllt |
| 2 Idempotenz | Datenbank (auch gleichzeitige Erstaufrufe), API (201, dann 200), MCP | erfüllt |
| 3 Lückenlose Belegnummern, erst beim Buchen, 50 gleichzeitig | Test mit 50 gleichzeitigen Buchungen | erfüllt |
| 4 Gebuchtes unveränderbar, auch direkt in der DB | Test AK4 (Ändern und Löschen direkt per SQL scheitern) | erfüllt |
| 5 Storno-Datum (Entscheid Reto) | Test AK5 inkl. abgeschlossener Periode | erfüllt |
| 6 Problem Details mit fachlichem Code | API-Test AK6 (`soll_ungleich_haben`, `periode_abgeschlossen` u. a.) | erfüllt |

Grenze eingehalten: keine Buchung in eine abgeschlossene Periode. MWST-Rundung pro Beleg und Steuersatz (Entscheid Reto) als Domänentest. Periodenabschluss in Sprint 1 nur durch den Inhaber (Fachfrage 3 an Reto noch offen).

## F4 Änderungsprotokoll

| AK | Nachweis | Ergebnis |
|---|---|---|
| 1 Alle schreibenden Aufrufe im Protokoll | Test: Absender, Weg und Vorher/Nachher; Schreiben ohne Absender ist unmöglich | erfüllt |
| 2 Unveränderbar, auch direkt in der DB | Test AK2 (Update, Delete, Truncate scheitern) | erfüllt |
| 3 Abrufbar über API und MCP | REST `GET …/buchungen/{id}/protokoll`, MCP-Werkzeug `buchung_protokoll` (Test zeigt Weg «mcp»), zusätzlich GraphQL `buchung { protokoll }` | erfüllt |

## F5 MCP und Modell-Gateway

| AK | Nachweis | Ergebnis |
|---|---|---|
| 1 Claude verbindet sich mit der Testumgebung und erfasst einen Entwurf | Automatisch: OAuth-Ablauf (Registrierung, PKCE, Anmeldung, Zustimmung, Token, Werkzeugaufruf). Live am 6.12.2026 mit Retos Claude-Konto, Entwurf CHF 49.00 | erfüllt |
| 2 MCP-Aufruf mit genau den Rechten des Benutzers | MCP ruft die REST-API mit dem Zugang des Aufrufers auf; Tests mit eigenem und fremdem Zugang; Lese-Token (nur `rebell:lesen`) darf nicht schreiben | erfüllt |
| 3 Modellaufruf mit Modell, Kosten, Dauer im Protokoll, Ausgabenlimit | Gateway-Tests: Protokoll mit Modell, Version der Anweisungen, Tokens, Kosten (ohne Gleitkomma) und Dauer; Monatslimit lehnt ab und protokolliert; Protokoll unveränderbar | erfüllt |

Ergebnis laut Intent ebenfalls vorhanden: GraphQL nur lesend unter `/v1/graphql`. MCP-Werkzeuge: `unternehmen_auflisten`, `konto_abfragen`, `buchungen_auflisten`, `buchung_protokoll`, `buchung_erfassen` (Entwurf), `buchung_stornieren`. Grenze eingehalten: keine Buchhalter-Agenten, Werkzeuge buchen standardmässig nur Entwürfe.

## Definition of Done

| Punkt | Stand |
|---|---|
| Tests und Prüffälle grün | ja, lokal und in GitHub Actions |
| Erreichbar über API und MCP | ja (zusätzlich GraphQL lesend) |
| Mandantentrennung getestet | ja (Row-Level Security, direkt gegen die Datenbank) |
| Lizenzprüfung ohne Befund | CI-Job «Lizenzen und Stückliste» grün (kein AGPL, GPL, SSPL) |
| Auf der Testumgebung installiert | ja; die letzten Ergänzungen (GraphQL, zwei MCP-Werkzeuge) werden mit dem nächsten Ausrollen nachgezogen |
| Dokumentation für Kunden und Support-Agent | ja: `docs/kunden/erste-schritte.md`, `docs/support/wissensbasis.md` |

## Betrieb (ausserhalb der Intents)

- Alarmversand über Brevo eingerichtet, Testalarm am 6.12.2026 bei Reto angekommen.
- Server holt den Code mit einem Deploy-Schlüssel (nur lesen); Geheimnisse nur verschlüsselt (SOPS/age).
