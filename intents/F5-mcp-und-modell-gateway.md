# Intent F5: MCP- und Modell-Gateway-Grundgerüst

- Fundament (Sprint 1, Release R0)
- Status: von Reto bestätigt (6.12.2026); abgenommen am 6.12.2026 (Sprint 1)
- Quelle: feinkonzept/02-Roadmap.md (Sprint 1), sprints/sprint-01.md

**Absicht.** Ein KI-Assistent (z. B. Claude) kann mit den Rechten des Benutzers in Rebell lesen und Entwürfe erfassen; eigene Agenten nutzen die KI über eine einzige, protokollierte Stelle.

**Ergebnis.** MCP-Server (Streamable HTTP, OAuth 2.1) mit den ersten Werkzeugen konto_abfragen, buchung_erfassen (Entwurf) und buchung_stornieren; GraphQL lesend; Modell-Gateway mit Protokoll von Modell, Version der Anweisungen und Kosten pro Aufruf.

**Akzeptanzkriterien**
1. Claude Desktop verbindet sich mit der Testumgebung und erfasst eine Buchung als Entwurf.
2. Ein MCP-Aufruf hat in 100 % der Prüffälle genau die Rechte des angemeldeten Benutzers.
3. Jeder Modellaufruf steht mit Modell, Kosten und Dauer im Protokoll; das Ausgabenlimit wird respektiert.

**Grenzen.** Keine Buchhalter-Agenten in Sprint 1, nur das Gerüst. MCP-Werkzeuge buchen standardmässig nur Entwürfe.

**Fachregeln.** Keine.

**Priorität.** Muss (R0).
