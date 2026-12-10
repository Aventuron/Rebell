# Intent F8: Saldenliste, Bilanz und Erfolgsrechnung

- Sprint 2 (Release R1)
- Status: von Reto bestätigt (6.12.2026)
- Quelle: feinkonzept/02-Roadmap.md (Sprint 2), sprints/sprint-02.md

**Absicht.** Wer bucht, will jederzeit sehen, wo das Unternehmen steht.

**Ergebnis.** Saldenliste, Bilanz und Erfolgsrechnung zu einem Stichtag bzw. Zeitraum, über API, GraphQL, MCP und Oberfläche; Export als PDF und CSV.

**Akzeptanzkriterien**
1. Bilanzsumme Aktiven gleich Passiven in 100 % der Prüffälle (Gewinn oder Verlust als Ausgleich).
2. Die Summe der Saldenliste ist null.
3. Gliederung nach OR Art. 959a und 959b, geprüft gegen Retos Vorgabe.
4. Antwort für ein Jahr mit 10 000 Buchungen in unter 2 Sekunden.

**Grenzen.** Keine Vorjahresspalte (Kann), keine Kostenstellenrechnung.

**Fachregeln.** OR Art. 959a (Bilanz), 959b (Erfolgsrechnung, Gesamtkostenverfahren); Gliederung (Entscheid Reto, 6.12.2026): Mindestgliederung nach OR 959a/959b als Standard, Detailansicht nach Gruppen des KMU-Kontenrahmens umschaltbar.

**Priorität.** Muss (R1).
