# Phase 1 Feinkonzept: Arbeitsplan

Stand 6.12.2026 · Entwurf zur Durchsicht durch Reto

Phase 1 startet auf Retos Wunsch am 6.12.2026 statt am 14.12.2026. Das Ende bleibt beim 22.1.2027 (Gate G2), der Vorsprung von acht Tagen ist Reserve für die Festtage und für Retos Fachfragen. Budget: CHF 200 bis 400 (KI-Nutzung der Agenten).

## Ergebnisse laut Projektplan

| # | Ergebnis | Dokument | Entwurf bis | Reto |
| --- | --- | --- | --- | --- |
| 1 | Technologie-Stack | 01-Technologie-Stack.md | 6.12.2026 (liegt vor) | Freigabe an G2 |
| 2 | Roadmap: Funktionen auf Sprints und Releases verteilt | 02-Roadmap.md | 6.12.2026 (liegt vor) | Prioritäten bestätigt (6.12.2026) |
| 3 | KI-Rollen mit Autonomie-Regeln (Firma und Produkt) | 03-KI-Rollen.md | 6.12.2026 (liegt vor) | Freigabe an G2 |
| 4 | Datenmodell (Kern: Mandant, Unternehmen, Konto, Buchung, Beleg, offene Posten, MWST) | 04-Datenmodell.md (liegt vor, Fachfragen entschieden) | 20.12.2026 | Fachliche Durchsicht |
| 5 | Intent-Katalog: die acht Kernabläufe mit Akzeptanzkriterien, Grenzen, Fachregeln | 05-Intent-Katalog.md (liegt vor, Fachfragen entschieden), nach G2 intents/ im Repository | 10.1.2027 | Jeden Intent bestätigen, Fachfragen beantworten |
| 6 | API-Beschreibung (OpenAPI, GraphQL-Schema lesend) und Liste der MCP-Werkzeuge | 08-API-und-MCP.md, nach G2 api/ im Repository | 15.1.2027 | Kenntnisnahme |
| 7 | Admin-Panel: Funktionen und Rechte | 06-Admin-Panel.md (liegt vor) | 15.1.2027 | Freigabe |
| 8 | Offene Punkte aus Phase 0 (Befundliste Teil D) | 07-Abklaerungen.md (Entwurf liegt vor) | 15.1.2027 | Anbieterwahl entscheiden |
| 9 | Vollständige Betriebskostenrechnung nach Go-Live | in 07-Abklaerungen.md (Entwurf liegt vor) | 15.1.2027 | Kenntnisnahme, ggf. Preise |
| 10 | Gate-Vorlage G2 | Entscheidungskarte | 18.1.2027 | Go / No-Go / Nacharbeit |

## Teil D aus Phase 0, wird in Ergebnis 8 und 9 abgearbeitet

- Betriebskosten nach Go-Live vollständig (Firmen-Agenten, E-Mail, Zeitstempel, Versicherung, Marke)
- Anbieter für Zahlungen (Abo, Kreditkarte, TWINT), E-Mail-Versand und -Empfang, qualifizierten Zeitstempel
- flow.swiss: Object Lock anfragen; fachliche Beurteilung GeBüV Art. 9 durch Reto
- Anthropic-API in den USA für Beta 2: Bekanntgabe ins Ausland (DSG), Zero Data Retention
- AWS Bedrock EU: welche Claude-Modelle mit EU-Verarbeitung verfügbar sind
- Banana-Lizenz für den .ac2-Direktimport

## Gate G2

Kriterium laut Projektplan: Roadmap, Stack und Rollen von Reto freigegeben. Zusätzlich vorgelegt werden die Ergebnisse 4 bis 9, damit Phase 2 (Infrastruktur, ab 25.1.2027) und Sprint 1 (ab 8.2.2027) ohne offene Grundsatzfragen starten.

## Wo die Dokumente liegen

Entwürfe liegen im Projektordner unter phase1/, damit Reto sie einfach lesen kann. Intents, Datenmodell und API-Beschreibung gehören laut Projektplan versioniert ins Repository Aventuron/Rebell; nach Retos Freigabe an G2 wird das Repository die massgebende Ablage für alles Technische und Fachliche.
