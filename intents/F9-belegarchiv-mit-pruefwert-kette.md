# Intent F9: Belegarchiv mit Prüfwert-Kette

- Sprint 2 (Release R1)
- Status: Entwurf (6.12.2026), von Reto zu bestätigen
- Quelle: feinkonzept/02-Roadmap.md (Sprint 2), sprints/sprint-02.md

**Absicht.** Belege sollen zehn Jahre unverändert und nachweisbar aufbewahrt werden, ohne dass sich jemand darum kümmern muss.

**Ergebnis.** Belege (PDF, Bild) hochladen, mit einer oder mehreren Buchungen verknüpfen; SHA-256 pro Beleg, Prüfwert-Kette pro Mandant inklusive Zugriffs- und Verknüpfungsprotokoll, tägliche Versiegelung; Ablage im Objektspeicher mit Objektsperre.

**Akzeptanzkriterien**
1. Jede Veränderung eines Belegs oder eines Kettenglieds wird von der Prüfung erkannt (Prüffälle mit absichtlicher Manipulation).
2. Jeder Zugriff und jede Verknüpfungsänderung steht im Protokoll und ist Teil der Kette.
3. Ein Beleg lässt sich während der Sperrfrist auch mit Administratorrechten nicht löschen.
4. Täglich versiegelt, Ausfall der Versiegelung löst einen Alarm aus.

**Grenzen.** PDF/A-Umwandlung erst nach der Abklärung (siehe unten); qualifizierter Zeitstempel erst nach Wahl des Anbieters, bis dahin interne Versiegelung mit dem Server-Schlüssel.

**Fachregeln.** GeBüV (Integrität, Nachvollziehbarkeit, Verfügbarkeit), OR Art. 958f (10 Jahre).

**Priorität.** Muss (R1).
