---
art: seite
kennung: journal
titel: Journal
adresse: /u/$u/journal
menu: Hauptbuch › Journal
bausteine: [rahmen]
stand: Sprint 14
---

# Journal

Das Journal zeigt alle Buchungen des Unternehmens, die neusten zuoberst. Hier gibst du Entwürfe frei und öffnest einzelne Buchungen. Erfasst wird unter «Hauptbuch › Buchung erfassen einfach» und «Buchung erfassen erweitert».

Eine Buchung ist zuerst ein **Entwurf**: Du kannst sie noch ändern oder löschen, und in Bilanz und Erfolgsrechnung zählt sie nicht. Mit dem Freigeben wird sie **gebucht** und bekommt eine Belegnummer. Gebuchtes lässt sich nicht mehr ändern, nur noch stornieren.

## journal.anzeigen

**Anzeigen** (Auswahl)

Schränkt die Liste ein: alle Buchungen, nur Entwürfe, nur gebuchte oder nur stornierte. Mit «Entwürfe» siehst du auf einen Blick, was noch freizugeben ist. Angezeigt werden höchstens die ersten 200 Buchungen.

## journal.datum

**Datum** (Spalte)

Das Buchungsdatum. Es bestimmt, in welche Periode die Buchung fällt.

## journal.beleg

**Beleg** (Spalte)

Die Belegnummer. Rebell vergibt sie fortlaufend beim Freigeben. Entwürfe haben noch keine Nummer und zeigen einen Strich.

## journal.text

**Text** (Spalte)

Der Buchungstext. Ein Klick darauf öffnet die Buchung in der Maske «Buchung erfassen erweitert», mit allen Zeilen, Belegen und dem Änderungsprotokoll. Einen Entwurf änderst du dort; Gebuchtes ist nur lesbar. Die Marke «aus Claude» zeigt, dass die Buchung über Claude erfasst wurde.

## journal.soll

**Soll** (Spalte)

Die Nummer des Kontos im Soll. Bei einer Sammelbuchung mit mehreren Soll-Konten steht hier deren Anzahl, z. B. «2 Konten».

## journal.haben

**Haben** (Spalte)

Die Nummer des Kontos im Haben. Bei einer Sammelbuchung mit mehreren Haben-Konten steht hier deren Anzahl. Steuerzeilen, die Rebell zu einem MWST-Code ergänzt hat, zählen in «Soll» und «Haben» nicht mit.

## journal.mwst

**MWST** (Spalte)

Die MWST-Codes der Buchung, zum Beispiel «V81». Leer bei Buchungen ohne MWST.

## journal.betrag

**Betrag** (Spalte)

Der Betrag der Buchung in Franken. Bei einer Sammelbuchung ist es die Summe aller Soll-Zeilen.

## journal.status

**Status** (Spalte)

- **Entwurf:** noch nicht gebucht, änderbar und löschbar.
- **gebucht:** freigegeben, mit Belegnummer, nicht mehr änderbar.
- **storniert:** durch eine Gegenbuchung aufgehoben. Beide Buchungen bleiben im Journal sichtbar.

## journal.freigeben

**Freigeben** (Schaltfläche)

Bucht den Entwurf: Er bekommt eine Belegnummer und zählt ab jetzt in den Berichten. Prüfe vorher Datum, Konten und Betrag, denn nach dem Freigeben lässt sich die Buchung nur noch stornieren. Fehlt etwas, z. B. eine verlangte Kostenstelle, sagt dir Rebell neben der Schaltfläche, was.
