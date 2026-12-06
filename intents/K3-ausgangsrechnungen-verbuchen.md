# Intent K3: Ausgangsrechnungen verbuchen

- Status: Entwurf, Fachfragen von Reto am 6.12.2026 entschieden, Bestätigung durch Reto bis 10.1.2027
- Quelle: feinkonzept/05-Intent-Katalog.md


**Absicht.** Jede Rechnung soll ohne Handarbeit als offener Posten in der Buchhaltung stehen, auch Rechnungen aus anderen Programmen.

**Ergebnis.** Eigene Rechnungen werden bei der Freigabe gebucht (Debitor an Ertrag und MWST). Rechnungen aus anderen Programmen kommen per CSV-Import oder API und werden gleich verbucht.

**Akzeptanzkriterien**
1. 100 % der in Rebell erstellten Rechnungen stehen sofort als offener Posten mit Buchung.
2. Ein CSV-Import mit 500 Rechnungen läuft in unter einer Minute; fehlerhafte Zeilen werden einzeln mit Grund gemeldet, der Rest wird übernommen.
3. Der gleiche Import zweimal erzeugt keine Doppelbuchungen (Idempotenz).
4. Gutschriften reduzieren den offenen Posten und die MWST korrekt.

**Grenzen.** Importierte Rechnungen werden nicht versendet. Keine Abschreibung von Forderungen durch den Agenten.

**Fachregeln.** Vereinbartes Entgelt: Umsatzsteuer mit der Rechnung; vereinnahmtes Entgelt: mit der Zahlung. Mehrwährung nach Kursart des Unternehmens.

**Priorität.** Muss für R1.
