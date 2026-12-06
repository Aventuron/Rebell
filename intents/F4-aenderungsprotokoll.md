# Intent F4: Änderungsprotokoll

- Fundament (Sprint 1, Release R0)
- Status: von Reto bestätigt (6.12.2026); abgenommen am 6.12.2026 (Sprint 1)
- Quelle: feinkonzept/02-Roadmap.md (Sprint 1), sprints/sprint-01.md

**Absicht.** Reto, ein Revisor oder die Steuerverwaltung können jederzeit nachvollziehen, wer was wann über welchen Weg geändert hat.

**Ergebnis.** Jede schreibende Handlung steht mit Absender (Benutzer, eigener Agent, API-Schlüssel), Zeitpunkt, Weg und Vorher/Nachher im Protokoll.

**Akzeptanzkriterien**
1. 100 % der schreibenden API-Aufrufe der Prüffälle erscheinen im Protokoll.
2. Das Protokoll lässt sich weder ändern noch löschen, auch nicht direkt in der Datenbank.
3. Das Protokoll einer Buchung ist über API und MCP abrufbar.

**Grenzen.** Prüfwert-Kette und tägliche Versiegelung folgen in Sprint 2 mit dem Archiv.

**Fachregeln.** GeBüV (Nachvollziehbarkeit), Aufbewahrung 10 Jahre.

**Priorität.** Muss (R0).
