---
art: seite
kennung: kontoauszug
titel: Kontoauszug
adresse: /u/$u/berichte/kontoauszug
menu: Berichtswesen › Kontoauszug
bausteine: [rahmen]
stand: Sprint 15
---

# Kontoauszug

Der Kontoauszug zeigt für ein Konto alle Buchungen eines Zeitraums, Zeile für Zeile, mit dem Saldo nach jeder Buchung. Er eignet sich zum Abstimmen, z. B. um die Bank mit dem Auszug der Bank zu vergleichen, und um nachzusehen, woraus sich der Saldo eines Kontos zusammensetzt.

So arbeitest du auf der Seite: Wähle ein Konto und den Zeitraum. Ein Klick auf die Belegnummer öffnet die Buchung mit ihren Belegen; mit «Zurück» im Browser kommst du wieder zum selben Auszug. Aus der Saldenliste, der Bilanz und der Erfolgsrechnung (mit «Detail nach Kontengruppen») gelangst du mit einem Klick auf die Kontonummer hierher, aus dem Kontenplan über «Kontoauszug öffnen» im Fenster des Kontos.

Es zählen nur gebuchte Buchungen, keine Entwürfe. Eine stornierte Buchung und ihre Stornobuchung erscheinen beide; zusammen heben sie sich auf.

Der Saldo ist Soll minus Haben. Bei Konten, die im Haben stehen (Passiven, Ertrag), erscheint er darum mit Minuszeichen, wie in der Saldenliste.

## kontoauszug.konto

**Konto** (Feld)

Tippe die Kontonummer oder einen Teil des Namens und wähle das Konto aus den Vorschlägen. Mit der Eingabetaste übernimmst du eine Nummer oder einen Namen, der nur auf ein Konto passt. Im leeren Feld steht das gewählte Konto. Auch gesperrte Konten lassen sich wählen.

## kontoauszug.vorheriges

**‹ Vorheriges Konto** (Schaltfläche)

Wechselt zum Konto mit der nächstkleineren Nummer im Kontenplan, auch wenn es keine Buchungen hat. Der Zeitraum bleibt. Beim ersten Konto ist die Schaltfläche gesperrt.

## kontoauszug.naechstes

**› Nächstes Konto** (Schaltfläche)

Wechselt zum Konto mit der nächstgrösseren Nummer im Kontenplan, auch wenn es keine Buchungen hat. Der Zeitraum bleibt. Beim letzten Konto ist die Schaltfläche gesperrt.

## kontoauszug.von

**von** (Feld)

Der erste Tag des Zeitraums. Vorgeschlagen ist der Beginn des laufenden Geschäftsjahres.

## kontoauszug.bis

**bis** (Feld)

Der letzte Tag des Zeitraums. Vorgeschlagen ist heute.

## kontoauszug.export

**Export: PDF, CSV** (Link)

Lädt den Kontoauszug herunter, mit Konto, Zeitraum, Anfangssaldo, allen Zeilen, Umsatz und Endsaldo. PDF eignet sich zum Weitergeben und Ablegen, CSV zum Weiterrechnen in Excel.

## kontoauszug.kopf

**Konto, Art, Zeitraum, Anzahl Buchungen** (Anzeige)

Nummer und Name des Kontos, seine Art (Aktiven, Passiven, Aufwand, Ertrag), der gezeigte Zeitraum und die Anzahl Zeilen. Ein gesperrtes Konto trägt die Marke «gesperrt».

## kontoauszug.anfangssaldo

**Saldovortrag / Anfangssaldo** (Zeile)

Der Saldo des Kontos vor dem ersten Tag des Zeitraums. Bei Bilanzkonten (Aktiven, Passiven) zählen alle früheren Buchungen; beginnt der Zeitraum am ersten Tag des Geschäftsjahres, heisst die Zeile «Saldovortrag». Bei Erfolgskonten (Aufwand, Ertrag) zählen nur die Buchungen seit Beginn des Geschäftsjahres: Am ersten Tag des Geschäftsjahres beginnen sie bei 0.00.

## kontoauszug.datum

**Datum** (Spalte)

Das Buchungsdatum. Die Zeilen sind nach Datum geordnet, am selben Tag nach Belegnummer.

## kontoauszug.beleg

**Beleg** (Spalte)

Die Belegnummer der Buchung. Ein Klick öffnet die Buchung mit allen Zeilen, den Belegen und dem Änderungsprotokoll.

## kontoauszug.text

**Text** (Spalte)

Der Text der Buchungszeile; hat die Zeile keinen eigenen Text, der Text der Buchung. Die Marke «storniert» kennzeichnet eine Buchung, die storniert wurde, die Marke «Storno» die Gegenbuchung dazu.

## kontoauszug.gegenkonto

**Gegenkonto** (Spalte)

Das Konto auf der anderen Seite der Buchung. Stehen dort mehrere Konten, zum Beispiel bei einer Sammelbuchung oder wenn Rebell eine Steuerzeile ergänzt hat, steht «diverse»; die Belegnummer führt zur ganzen Buchung.

## kontoauszug.mwst

**MWST** (Spalte)

Der MWST-Code der Zeile. Auf den Steuerkonten steht der Code der Buchung, aus der die Steuer stammt. Die Spalte erscheint nur, wenn das Unternehmen mehrwertsteuerpflichtig ist.

## kontoauszug.kostenstelle

**Kostenstelle** (Spalte)

Nummer und Name der Kostenstelle der Zeile. Die Spalte erscheint nur, wenn die Kostenstellen für das Unternehmen aktiviert sind.

## kontoauszug.soll

**Soll** (Spalte)

Der Betrag, wenn die Zeile im Soll gebucht ist.

## kontoauszug.haben

**Haben** (Spalte)

Der Betrag, wenn die Zeile im Haben gebucht ist.

## kontoauszug.saldo

**Saldo** (Spalte)

Der Saldo des Kontos nach dieser Zeile: Anfangssaldo plus alle Soll-Beträge minus alle Haben-Beträge bis und mit dieser Zeile.

## kontoauszug.umsatz

**Umsatz im Zeitraum** (Zeile)

Die Summe aller Soll-Beträge, die Summe aller Haben-Beträge und ihre Differenz im Zeitraum. Dieselben Zahlen stehen für das Konto in der Saldenliste, wenn du dort denselben Zeitraum wählst.

## kontoauszug.endsaldo

**Endsaldo** (Zeile)

Der Saldo des Kontos am letzten Tag des Zeitraums: Anfangssaldo plus Umsatz.

## kontoauszug.leer

**Keine Buchungen in diesem Zeitraum** (Hinweis)

Das Konto hat im gewählten Zeitraum keine gebuchte Buchung. Anfangssaldo und Endsaldo sind dann gleich.

## kontoauszug.fehler

**«von» liegt nach «bis» / Konto nicht gefunden** (Meldung)

Der erste Tag des Zeitraums liegt nach dem letzten, oder die Kontonummer gibt es im Kontenplan dieses Unternehmens nicht. Passe den Zeitraum an oder wähle ein anderes Konto.
