---
art: baustein
kennung: erfassung
titel: Buchung erfassen (Erfassungszeile)
stand: Sprint 4
---

# Buchung erfassen (Erfassungszeile)

In dieser Zeile erfasst du eine Buchung ganz mit der Tastatur: Datum, Text, Soll-Konto, Haben-Konto, Betrag, dann Enter. Mit Tab springst du von Feld zu Feld. Die Buchung wird als Entwurf gespeichert; in der Buchhaltung zählt sie erst, wenn du sie freigibst. Nach dem Erfassen bleibt das Datum stehen und der Cursor springt in den Text, damit du gleich die nächste Buchung tippen kannst.

Für eine Buchung mit mehr als zwei Konten (Sammelbuchung) erfasst du zuerst eine einfache Buchung, öffnest sie im Journal und ergänzt dort weitere Zeilen.

## erfassung.datum

**Datum** (Feld)

Das Buchungsdatum. Es bestimmt, in welche Periode die Buchung fällt. Du kannst es kurz tippen:

- «3» ergibt den 3. des zuletzt verwendeten Monats.
- «3.12.» ergibt den 3. Dezember des zuletzt verwendeten Jahres.
- «3.12.26» oder «3.12.2026» ergibt das ganze Datum.

## erfassung.text

**Text** (Feld)

Der Buchungstext: kurz und so, dass du die Buchung später wiedererkennst, z. B. «Miete Januar» oder «Rechnung 1042 Muster AG». Höchstens 500 Zeichen.

## erfassung.soll

**Soll** (Feld)

Die Nummer des Kontos, das im Soll gebucht wird, z. B. 6000 für den Mietaufwand. Beim Tippen schlägt Rebell passende Konten vor; unter dem Feld steht der Name des gewählten Kontos. Gesperrte Konten lassen sich nicht bebuchen.

## erfassung.haben

**Haben** (Feld)

Die Nummer des Kontos, das im Haben gebucht wird, z. B. 1020 für die Bank. Vorschläge und Kontoname erscheinen wie beim Soll-Konto.

## erfassung.betrag

**Betrag** (Feld)

Der Betrag in Franken, grösser als null. Du kannst «49», «49.5», «12,30» oder «1'234.50» tippen; Rebell macht daraus immer einen Betrag mit zwei Stellen nach dem Punkt. Derselbe Betrag gilt für Soll und Haben.

## erfassung.kostenstelle

**Kostenstelle** (Feld)

Die Nummer der Kostenstelle, z. B. für eine Filiale oder ein Projekt. Das Feld erscheint nur, wenn das Unternehmen die Kostenstellen aktiviert und mindestens eine Kostenstelle hat. Verlangt eines der beiden Konten eine Kostenstelle, musst du sie angeben; sie gilt dann für die Zeile dieses Kontos. Sonst ist das Feld freiwillig und gilt für die Soll-Zeile.

## erfassung.erfassen

**Erfassen (Enter)** (Schaltfläche)

Speichert die Buchung als Entwurf. Die Taste Enter in einem der Felder macht dasselbe. Stimmt etwas nicht, z. B. eine Kontonummer, sagt dir Rebell unter der Zeile, was fehlt, und speichert nichts.
