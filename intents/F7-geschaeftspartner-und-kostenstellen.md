# Intent F7: Geschäftspartner und Kostenstellen

- Sprint 2 (Release R1)
- Status: Entwurf (6.12.2026), von Reto zu bestätigen
- Quelle: feinkonzept/02-Roadmap.md (Sprint 2), sprints/sprint-02.md

**Absicht.** Buchungen sollen Kunden, Lieferanten und Kostenstellen zugeordnet werden können, als Grundlage für offene Posten und Auswertungen.

**Ergebnis.** Stammdaten Geschäftspartner (Kunde, Lieferant oder beides, Adresse, UID, IBAN) und Kostenstellen; Buchungszeilen können beide tragen; Pflicht-Kostenstelle pro Konto einstellbar.

**Akzeptanzkriterien**
1. UID im Format CHE-123.456.789 mit Prüfziffer, IBAN mit Prüfziffer geprüft.
2. Ein Konto mit Pflicht-Kostenstelle lässt sich ohne Kostenstelle nicht buchen (von der Datenbank erzwungen).
3. Über API, GraphQL und MCP erreichbar.

**Grenzen.** Keine offenen Posten (Sprint 4), keine Dubletten-Erkennung.

**Fachregeln.** UID nach UID-Register; IBAN nach ISO 13616.

**Priorität.** Muss (R1).
