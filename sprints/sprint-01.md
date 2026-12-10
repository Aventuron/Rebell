# Sprint 1: Fundament

Stand 6.12.2026 · von Reto freigegeben (6.12.2026) · abgenommen am 6.12.2026 (F2 teilweise), siehe sprint-01-testbericht.md

## Eckdaten

| | |
| --- | --- |
| Zeitraum | Montag 7.12. bis Freitag 18.12.2026 (zwei Wochen). Geplant war 8.2. bis 19.2.2027; Phase 3 startet damit rund acht Wochen früher. Im Projektplan eingetragen (6.12.2026). |
| Sprint-Ziel | Eine Buchung lässt sich über die API und über MCP als Entwurf erfassen, buchen und stornieren: in einem Mandanten mit zwei Unternehmen, mit Kontenplan KMU und MWST-Codes, mit Zwei-Faktor-Anmeldung, Row-Level Security und lückenlosem Änderungsprotokoll. Läuft auf test.rebell.alpaca-consulting.ch. |
| Grundlage | Roadmap Sprint 1 (feinkonzept/02-Roadmap.md), Datenmodell (04), API und MCP (08), KI-Rollen (03) |
| Kernabläufe | Keiner. Sprint 1 legt das Fundament, auf dem K1 bis K8 aufbauen. |
| Daten | Nur Testdaten |
| Retos Aufwand | rund 2 Stunden: Fundament-Intents bestätigen (45 Min.), drei bis vier Fachfragen (30 Min.), Abnahme im Review am 18.12. (45 Min.) |
| Kosten | Anteil am Phasenbudget rund CHF 400 bis 900 (KI-Nutzung Entwicklung, Hosting läuft bereits). Keine neuen Abos. |

## Fundament-Intents (neu, von Reto zu bestätigen)

Die acht Kernabläufe K1 bis K8 brauchen ein Fundament, das bisher nur in der Roadmap als Stichwort steht. Ich schlage fünf Fundament-Intents F1 bis F5 vor. Sie liegen als Dateien in intents/F1 bis F5 und sind von Reto bestätigt (6.12.2026).

### F1 Mandant, Unternehmen, Benutzer und Rollen

- **Absicht.** Sandra und Leo führen mehrere Firmen in einem Zugang und bestimmen, wer was sehen und tun darf.
- **Ergebnis.** Ein Mandant hat mehrere Unternehmen (Einzelfirma, GmbH, AG). Benutzer erhalten pro Unternehmen eine Rolle (Inhaber, Buchhalter, Lesend). Anmeldung mit Passwort und Zwei-Faktor (TOTP), API-Schlüssel pro Mandant mit Schalter "nur Entwürfe" oder "direkt buchen".
- **Akzeptanzkriterien.** (1) Ein Benutzer sieht über API, GraphQL und MCP in 100 % der Prüffälle nur Unternehmen, für die er eine Rolle hat. (2) Ein Zugriff auf einen fremden Mandanten scheitert auch dann, wenn der Programmcode die Prüfung vergisst (Test direkt gegen die Datenbank mit Row-Level Security). (3) Die Rolle "Lesend" kann in 100 % der Prüffälle nichts schreiben. (4) Ein neuer API-Schlüssel erzeugt standardmässig nur Entwürfe.
- **Grenzen.** Kein Benutzer gehört zu zwei Mandanten. Treuhänder- und Revisorenzugang folgt in Sprint 7. Zwei-Faktor ist ab Beta 2 Pflicht, in Sprint 1 einschaltbar.
- **Fachregeln.** Keine buchhalterischen; Datenschutz: Passwörter nur als Hash, Schlüssel nie im Klartext gespeichert.
- **Priorität.** Muss (R0).

### F2 Kontenplan und MWST-Codes

- **Absicht.** Ein neues Unternehmen kann sofort buchen, ohne einen Kontenplan von Hand anzulegen.
- **Ergebnis.** Jedes neue Unternehmen erhält einen Kontenplan nach dem Schweizer KMU-Kontenrahmen und die MWST-Codes für seine Methode (effektiv oder Saldosteuersatz). MWST-Sätze kommen aus einer Satztabelle mit "gültig ab".
- **Akzeptanzkriterien.** (1) Kontenplan und MWST-Codes stehen in unter 5 Sekunden nach dem Anlegen bereit. (2) Für jedes Datum ab 1.1.2018 liefert die Satztabelle den richtigen Satz (Prüffälle 7.7/2.5/3.7 % bis 2023, 8.1/2.6/3.8 % ab 2024). (3) Ein Konto mit Bewegungen lässt sich nicht löschen, nur sperren.
- **Grenzen.** Keine Banana-Vorlagen. Sätze werden nie überschrieben, nur mit neuem "gültig ab" ergänzt (eine allfällige Erhöhung ab 2028 ist politisch noch offen).
- **Fachregeln.** KMU-Kontenrahmen; MWST-Sätze laut ESTV, Stand vor Umsetzung geprüft und im Intent vermerkt.
- **Priorität.** Muss (R0).

### F3 Buchen über die API

- **Absicht.** Menschen, eigene Agenten und fremde Programme buchen über denselben Weg, ohne Doppelbuchungen und ohne Lücken.
- **Ergebnis.** Buchung als Entwurf anlegen, ändern, buchen, stornieren; Sammelbuchungen mit mehreren Zeilen; Geschäftsjahr und Perioden (offen, abgeschlossen).
- **Akzeptanzkriterien.** (1) Soll gleich Haben wird von der Datenbank erzwungen: in 10 000 Zufallsfällen entsteht keine unausgeglichene gebuchte Buchung. (2) Derselbe Idempotenz-Schlüssel zweimal ergibt in 100 % der Fälle dieselbe Buchung, nie zwei. (3) Belegnummern sind pro Unternehmen lückenlos und werden erst beim Buchen vergeben, auch bei 50 gleichzeitigen Buchungen. (4) Eine gebuchte Buchung lässt sich weder ändern noch löschen, auch nicht direkt in der Datenbank. (5) Storno trägt standardmässig das Datum der Originalbuchung; ist die Periode abgeschlossen, verlangt die API ein Datum in einer offenen Periode. (6) Fehler kommen als Problem Details mit fachlichem Code (z. B. soll_ungleich_haben, periode_abgeschlossen).
- **Grenzen.** Keine Buchung in eine abgeschlossene Periode. Fremdwährung, offene Posten und Kostenstellen-Pflicht folgen ab Sprint 2.
- **Fachregeln.** OR Art. 957 ff.; Entscheide Reto vom 6.12.2026 zu Belegnummer, Storno-Datum und MWST-Rundung (pro Beleg und Steuersatz).
- **Priorität.** Muss (R0).

### F4 Änderungsprotokoll

- **Absicht.** Reto, ein Revisor oder die Steuerverwaltung können jederzeit nachvollziehen, wer was wann über welchen Weg geändert hat.
- **Ergebnis.** Jede schreibende Handlung steht mit Absender (Benutzer, eigener Agent, API-Schlüssel), Zeitpunkt, Weg und Vorher/Nachher im Protokoll.
- **Akzeptanzkriterien.** (1) 100 % der schreibenden API-Aufrufe der Prüffälle erscheinen im Protokoll. (2) Das Protokoll lässt sich weder ändern noch löschen, auch nicht direkt in der Datenbank. (3) Das Protokoll einer Buchung ist über API und MCP abrufbar.
- **Grenzen.** Prüfwert-Kette und tägliche Versiegelung folgen in Sprint 2 mit dem Archiv.
- **Fachregeln.** GeBüV (Nachvollziehbarkeit), Aufbewahrung 10 Jahre.
- **Priorität.** Muss (R0).

### F5 MCP- und Modell-Gateway-Grundgerüst

- **Absicht.** Ein KI-Assistent (z. B. Claude) kann mit den Rechten des Benutzers in Rebell lesen und Entwürfe erfassen; eigene Agenten nutzen die KI über eine einzige, protokollierte Stelle.
- **Ergebnis.** MCP-Server (Streamable HTTP, OAuth 2.1) mit den ersten Werkzeugen konto_abfragen, buchung_erfassen (Entwurf) und buchung_stornieren; GraphQL lesend; Modell-Gateway mit Protokoll von Modell, Version der Anweisungen und Kosten pro Aufruf.
- **Akzeptanzkriterien.** (1) Claude Desktop verbindet sich mit der Testumgebung und erfasst eine Buchung als Entwurf. (2) Ein MCP-Aufruf hat in 100 % der Prüffälle genau die Rechte des angemeldeten Benutzers. (3) Jeder Modellaufruf steht mit Modell, Kosten und Dauer im Protokoll; das Ausgabenlimit wird respektiert.
- **Grenzen.** Keine Buchhalter-Agenten in Sprint 1, nur das Gerüst. MCP-Werkzeuge buchen standardmässig nur Entwürfe.
- **Fachregeln.** Keine.
- **Priorität.** Muss (R0).

## Weitere Arbeiten im Sprint

| Arbeit | Inhalt |
| --- | --- |
| Monorepo-Gerüst | pnpm-Workspaces (api, domain, mcp, gateway, web als Hülle), TypeScript strikt, Vitest, fast-check, OpenAPI 3.1 als Quelle |
| Build-Pipeline | CI um Tests, Prüffälle und Lizenzprüfung der Node-Pakete erweitern; Container bauen |
| Testumgebung | API als Container hinter Caddy auf test.rebell.alpaca-consulting.ch, Migrationen beim Einspielen |
| Abklärung Anmeldung | Better Auth gegen die Anforderungen prüfen (Rollen pro Unternehmen, API-Schlüssel, OAuth 2.1 für MCP); Ergebnis in feinkonzept/01 |
| Abklärung PDF/A | Umwandlung eingehender Belege ohne AGPL (für Sprint 3); Vorschlag an Reto |
| Alarmversand (aus Phase 2) | Monitoring meldet Ausfälle an Reto. Der Kanal ist offen (E-Mail-Anbieter zurückgestellt); Frage an Reto folgt. |
| Abnahme | Testbericht pro Intent, kurzes Video der MCP-Buchung, Review am 18.12. |

## Fachfragen an Reto (im Sprint, einzeln im Chat)

1. Kontenplan: vollständiger KMU-Kontenrahmen oder eine schlanke Auswahl für Kleinfirmen (weitere Konten aus dem Rahmen auf Knopfdruck)?
2. Alarmversand: über welchen Kanal (z. B. E-Mail aus einem bestehenden Postfach oder Push-Nachricht aufs Telefon)?
3. Periodenabschluss in Sprint 1: darf ein Benutzer mit Rolle Buchhalter eine Periode abschliessen, oder nur der Inhaber?

## Risiken

| Risiko | Gegenmassnahme |
| --- | --- |
| Better Auth deckt Rollen pro Unternehmen oder OAuth für MCP nicht ab | Abklärung am Sprintanfang; Rollen in der eigenen Datenbank, Better Auth nur für Anmeldung; Keycloak als Ersatz |
| Festtage: Sprint 2 fiele auf 21.12. bis 1.1. | Termin für Sprint 2 schlage ich im Review vor |
| Fünf Intents sind viel für einen Sprint | F5 darf teilweise rutschen (GraphQL lesend nach Sprint 2), F1 bis F4 haben Vorrang |
