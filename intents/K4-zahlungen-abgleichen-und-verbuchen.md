# Intent K4: Zahlungen abgleichen und verbuchen

- Status: Entwurf, Fachfragen von Reto am 6.12.2026 entschieden, Bestätigung durch Reto bis 10.1.2027
- Quelle: feinkonzept/05-Intent-Katalog.md


**Absicht.** Sandra will Zahlungen nicht mehr von Hand ausbuchen und den Kontoauszug abhaken.

**Ergebnis.** Der Bankbuchhalter liest camt.053/054 ein, ordnet ein- und ausgehende Zahlungen den offenen Posten zu, erkennt Skonto, Teilzahlungen, Gebühren und Kursdifferenzen und gibt den Rest an den Hauptbuchbuchhalter oder als Rückfrage weiter.

**Akzeptanzkriterien**
1. Mindestens 95 % der Zahlungen mit QR-Referenz oder SCOR werden automatisch richtig zugeordnet; insgesamt mindestens 85 % aller Bewegungen (in Beta 1 messen und Ziel bestätigen; Entscheid Reto, 6.12.2026).
2. Eine doppelt eingelesene Datei erzeugt keine doppelten Bewegungen.
3. Anfangssaldo jedes Auszugs stimmt mit dem Endsaldo des Vorauszugs; sonst Rückfrage.
4. Nach dem Abgleich stimmt der Saldo des Bankkontos in Rebell mit dem Endsaldo des Auszugs überein.
5. Differenzen über der Schwelle des Kunden werden nie automatisch ausgebucht.

**Grenzen.** Löst keine Zahlung aus. Ein Zahlungslauf (pain.001) braucht immer die Freigabe eines Menschen.

**Fachregeln.** Skonto mit MWST-Korrektur auf Umsatz bzw. Vorsteuer. Vereinnahmtes Entgelt: MWST entsteht mit der Zahlung. Kursdifferenzen bei Zahlungen in Fremdwährung.

**Priorität.** Muss für R1 (Zahlungslauf Soll).
