# Intent F3: Buchen über die API

- Fundament (Sprint 1, Release R0)
- Status: von Reto bestätigt (6.12.2026); abgenommen am 6.12.2026 (Sprint 1)
- Quelle: feinkonzept/02-Roadmap.md (Sprint 1), sprints/sprint-01.md

**Absicht.** Menschen, eigene Agenten und fremde Programme buchen über denselben Weg, ohne Doppelbuchungen und ohne Lücken.

**Ergebnis.** Buchung als Entwurf anlegen, ändern, buchen, stornieren; Sammelbuchungen mit mehreren Zeilen; Geschäftsjahr und Perioden (offen, abgeschlossen).

**Akzeptanzkriterien**
1. Soll gleich Haben wird von der Datenbank erzwungen: in 10 000 Zufallsfällen entsteht keine unausgeglichene gebuchte Buchung.
2. Derselbe Idempotenz-Schlüssel zweimal ergibt in 100 % der Fälle dieselbe Buchung, nie zwei.
3. Belegnummern sind pro Unternehmen lückenlos und werden erst beim Buchen vergeben, auch bei 50 gleichzeitigen Buchungen.
4. Eine gebuchte Buchung lässt sich weder ändern noch löschen, auch nicht direkt in der Datenbank.
5. Storno trägt standardmässig das Datum der Originalbuchung; ist die Periode abgeschlossen, verlangt die API ein Datum in einer offenen Periode.
6. Fehler kommen als Problem Details mit fachlichem Code (z. B. soll_ungleich_haben, periode_abgeschlossen).

**Grenzen.** Keine Buchung in eine abgeschlossene Periode. Fremdwährung, offene Posten und Kostenstellen-Pflicht folgen ab Sprint 2.

**Fachregeln.** OR Art. 957 ff.; Entscheide Reto vom 6.12.2026 zu Belegnummer, Storno-Datum und MWST-Rundung (pro Beleg und Steuersatz).

**Priorität.** Muss (R0).
