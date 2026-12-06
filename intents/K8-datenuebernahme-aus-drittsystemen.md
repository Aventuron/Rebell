# Intent K8: Datenübernahme aus Drittsystemen

- Status: Entwurf, Fachfragen von Reto am 6.12.2026 entschieden, Bestätigung durch Reto bis 10.1.2027
- Quelle: feinkonzept/05-Intent-Katalog.md


**Absicht.** Wer von Banana oder Excel wechselt, soll in unter 10 Minuten produktiv sein, ohne neu zu erfassen.

**Ergebnis.** Der Hauptbuchbuchhalter übernimmt Kontenplan, Stammdaten, Saldovorträge und offene Posten aus Banana-Exporten (Excel/CSV) oder Excel und zeigt eine Abstimmung: Salden je Konto vorher und nachher. Erst wenn alles aufgeht, wird das Unternehmen produktiv.

**Akzeptanzkriterien**
1. Übernahme eines Banana-Exports in unter 10 Minuten Zeit des Benutzers.
2. Alle Kontosalden stimmen nach der Übernahme mit dem Quellsystem überein; jede Differenz ist markiert und blockiert den Produktivstart.
3. Konten aus fremden Kontenplänen werden dem KMU-Kontenrahmen zugeordnet; unklare Zuordnungen als Rückfrage.
4. Offene Posten mit Kunde bzw. Lieferant, Fälligkeit und Referenz übernommen.
5. Getestet mit mindestens drei echten Banana-Exporten (Retos GmbH und anonymisierte Testdaten).

**Grenzen.** Kein Direktimport der Banana-Datei (.ac2) bis die Lizenzprüfung vorliegt. Keine Daten aus Retos Treuhandpraxis.

**Fachregeln.** Saldovorträge zum Beginn des Geschäftsjahrs; MWST-Codes werden auf die Codes von Rebell abgebildet.

**Priorität.** Muss für R1.
