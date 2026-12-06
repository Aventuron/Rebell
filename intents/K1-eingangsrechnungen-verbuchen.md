# Intent K1: Eingangsrechnungen verbuchen

- Status: Entwurf, Fachfragen von Reto am 6.12.2026 entschieden, Bestätigung durch Reto bis 10.1.2027
- Quelle: feinkonzept/05-Intent-Katalog.md


**Absicht.** Sandra und Leo wollen Lieferantenrechnungen nicht mehr abtippen. Sie fotografieren den Beleg, laden ihn hoch oder leiten die Mail weiter, und Rebell erledigt den Rest bis zur Bestätigung.

**Ergebnis.** Der Beleg liegt unveränderbar im Archiv. Daraus ist ein Buchungsentwurf mit Kreditor, Beträgen, MWST, Konto, Kostenstelle und offenem Posten entstanden. Unsichere Felder sind markiert und begründet. Sandra bestätigt in einer Liste, bei Freigabe "direkt buchen" bucht der Agent selbst, wenn alle Felder grün sind.

**Akzeptanzkriterien**
1. 20 Belege sind in unter 10 Minuten erfasst und bestätigt (vom Upload bis zur Buchung, gemessen mit Retos Testbelegen).
2. Als sicher markierte Felder sind in mindestens 98 % korrekt (Test mit 200 eigenen Belegen von Retos GmbH).
3. Mindestens 90 % der Buchungsvorschläge (Konto, MWST-Code, Kostenstelle) werden ohne Korrektur übernommen, sobald für den Lieferanten mindestens drei frühere Buchungen bestehen (Entscheid Reto, 6.12.2026).
4. Doppelt eingereichte Rechnungen (gleicher Lieferant, Nummer und Betrag) werden in 100 % der Prüffälle erkannt und nicht doppelt gebucht.
5. QR-Referenz, IBAN und QR-IBAN werden mit Prüfziffer validiert; eine IBAN, die vom Lieferantenstamm abweicht, erzeugt immer eine Rückfrage.
6. Belege in Deutsch, Französisch, Italienisch und Englisch werden gelesen.
7. Jede Handlung steht mit Begründung, Fundstelle, Modell und Freigabe im Protokoll.

**Grenzen.** Löst nie eine Zahlung aus. Überschreibt keine bestehenden Lieferanten-Stammdaten und ändert nie eine IBAN; neue Lieferanten nur als Vorschlag. Bucht nie in eine abgeschlossene Periode.

**Fachregeln.** MWST-Satz aus dem Beleg, sonst Vorschlag aus dem Lieferantenstamm; Vorsteuer nur bei Belegen, die die Anforderungen an Rechnungen nach MWSTG erfüllen (Merkmale vor Umsetzung bei der ESTV prüfen, fehlende Merkmale markieren). Rundung MWST pro Beleg und Steuersatz. Fremdwährung nach Kursart des Unternehmens. Bei vereinnahmtem Entgelt wird die Vorsteuer erst mit der Zahlung wirksam.

**Priorität.** Muss für R1.
