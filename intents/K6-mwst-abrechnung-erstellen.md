# Intent K6: MWST-Abrechnung erstellen

- Status: Entwurf, Fachfragen von Reto am 6.12.2026 entschieden, Bestätigung durch Reto bis 10.1.2027
- Quelle: feinkonzept/05-Intent-Katalog.md


**Absicht.** Sandra und Leo wollen die MWST-Abrechnung nicht mehr aus Banana ins ESTV-Formular übertragen. Sie soll in 15 Minuten fertig sein und keine Nachfragen der ESTV auslösen.

**Ergebnis.** Der Hauptbuchbuchhalter stimmt Umsätze und Vorsteuer gegen das Hauptbuch ab, erstellt Formular und XML für die ESTV und listet Auffälligkeiten. Der Benutzer reicht ein.

**Akzeptanzkriterien**
1. Abrechnung in unter 15 Minuten Zeit des Benutzers.
2. Alle Prüffälle aus den Beispielen der ESTV ergeben die richtigen Ziffern, für effektive Methode und Saldosteuersatz, vereinbartes und vereinnahmtes Entgelt, Quartal, Semester und Jahr.
3. Privatanteile und Eigenverbrauch als Standardbuchungen vorhanden und in den Prüffällen richtig abgerechnet.
4. Das XML ist gültig nach eCH-0217 (geltende Version vor Umsetzung prüfen) und wird vom ePortal der ESTV angenommen (Test in Beta 1 mit Retos GmbH).
5. Jede Differenz zwischen Hauptbuch und Abrechnung ist erklärt oder blockiert den Abschluss der Abrechnung.
6. Korrekturen nach dem Einreichen: in der nächsten Abrechnung oder als Korrekturabrechnung aus der Abstimmung zum Jahresende (Entscheid Reto, 6.12.2026).

**Grenzen.** Reicht nie selbst bei der ESTV ein. Keine Margenbesteuerung und keine übrigen Vorsteuerkorrekturen im MVP.

**Fachregeln.** Sätze nach Datum aus der Satztabelle (Satzänderungen sind politisch in Diskussion; vor Umsetzung bei der ESTV prüfen). Saldosteuersätze pro Unternehmen mit Gültigkeit.

**Priorität.** Muss für R1.
