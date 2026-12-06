# Intent K2: Ausgangsrechnungen erstellen

- Status: Entwurf, Fachfragen von Reto am 6.12.2026 entschieden, Bestätigung durch Reto bis 10.1.2027
- Quelle: feinkonzept/05-Intent-Katalog.md


**Absicht.** Sandra und Leo wollen eine korrekte QR-Rechnung in unter zwei Minuten, ohne Word-Vorlage und ohne Nummern von Hand.

**Ergebnis.** Der Debitorenbuchhalter erstellt aus Kunde, Leistungsstamm und Vorlage eine Rechnung mit QR-Teil als PDF/A. Nach Freigabe wird sie versendet und gleichzeitig verbucht (K3).

**Akzeptanzkriterien**
1. Eine Rechnung mit bis zu 10 Positionen ist in unter 2 Minuten erstellt und freigegeben.
2. Der QR-Teil besteht alle Prüfbeispiele der Swiss Payment Standards (geltende Version der Implementation Guidelines QR-Rechnung, vor Umsetzung prüfen); nur strukturierte Adressen.
3. QR-Teil nur in CHF und EUR; andere Währungen erhalten eine Rechnung ohne QR-Teil mit IBAN.
4. Rechnungsnummern laufen lückenlos pro Unternehmen; die Nummer wird bei der Freigabe vergeben.
5. MWST-Ausweis pro Satz; bei MWST-pflichtigen Unternehmen enthält die Rechnung die nötigen Angaben (MWST-Nummer usw.).
6. Rechnungen in Deutsch; Vorlage mehrsprachig vorbereitet.

**Grenzen.** Versand nur nach Freigabe (ausser der Inhaber schaltet den Versand nach Vorlage frei). Freigegebene Rechnungen werden nie geändert, nur durch Gutschrift korrigiert.

**Fachregeln.** QR-Referenz oder SCOR mit Prüfziffer; QR-IBAN nur mit QR-Referenz. MWST-Satz aus Leistungsstamm und Datum der Leistung.

**Priorität.** Muss für R1.
