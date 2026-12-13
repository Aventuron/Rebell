---
art: seite
kennung: buchung
titel: Einzelne Buchung (Entwurf oder Beleg)
adresse: /u/$u/buchungen/$b
bausteine: [rahmen]
stand: Sprint 11
---

# Einzelne Buchung

Die Seite zeigt eine Buchung mit allen Zeilen, ihren Belegen und dem Änderungsprotokoll. Was du tun kannst, hängt vom Status ab:

- **Entwurf:** ändern, um Zeilen ergänzen (Sammelbuchung), freigeben oder löschen.
- **Gebucht:** nur noch ansehen und stornieren. Gebuchtes wird nie geändert; so verlangt es die ordnungsgemässe Buchführung.
- **Storniert:** ansehen. Ein Link führt zur Gegenbuchung.

## buchung.datum

**Datum** (Feld)

Das Buchungsdatum. Es bestimmt, in welche Periode die Buchung fällt. Kurz tippen geht auch, z. B. «3.12.» oder nur «3».

## buchung.text

**Text** (Feld)

Der Buchungstext für die ganze Buchung, höchstens 500 Zeichen.

## buchung.zeile-konto

**Konto** (Feld)

Die Kontonummer dieser Zeile. Beim Tippen schlägt Rebell passende Konten vor; neben dem Feld steht der Name des Kontos.

## buchung.zeile-soll

**Soll** (Feld)

Der Betrag, wenn die Zeile im Soll steht. Jede Zeile hat genau einen Betrag: entweder im Soll oder im Haben.

## buchung.zeile-haben

**Haben** (Feld)

Der Betrag, wenn die Zeile im Haben steht. Jede Zeile hat genau einen Betrag: entweder im Soll oder im Haben.

## buchung.zeile-mwst-code

**MWST-Code** (Feld, bei Gebuchtem Spalte)

Der Steuercode der Zeile, zum Beispiel «V81». Rebell rechnet daraus die Steuer und ergänzt die Steuerzeile beim Speichern selbst; du erfasst keine eigene Zeile für die Steuer. In einem Entwurf stehen darum nur die erfassten Zeilen mit dem erfassten Betrag. In einer gebuchten Buchung ist die ergänzte Zeile mit «Steuerzeile» gekennzeichnet.

## buchung.zeile-steuer

**Steuer** (Feld)

Der gerechnete Steuerbetrag der Zeile. Du kannst ihn überschreiben, zum Beispiel bei einer Rappendifferenz zum Beleg. In der gebuchten Buchung steht dann bei der Zeile der gebuchte Betrag, der gerechnete Betrag und die Abweichung.

## buchung.so-wird-gebucht

**So wird gebucht** (Anzeige)

Erscheint in einem Entwurf mit MWST-Code: alle Zeilen samt den Steuerzeilen, wie sie nach dem Speichern gebucht werden. Die Summen unter den Zeilen rechnen die Steuerzeilen mit ein.

## buchung.zeile-kostenstelle

**Kostenstelle** (Feld)

Die Nummer der Kostenstelle dieser Zeile. Pflicht, wenn das Konto eine Kostenstelle verlangt; nicht möglich, wenn das Konto keine erlaubt; sonst freiwillig. Das Feld erscheint nur, wenn das Unternehmen die Kostenstellen aktiviert hat oder der Entwurf schon eine Kostenstelle trägt.

## buchung.zeile-text

**Text** (Feld)

Ein eigener Text für diese Zeile, freiwillig. Nützlich bei Sammelbuchungen, wenn jede Zeile etwas anderes betrifft.

## buchung.zeile-entfernen

**Entfernen** (Schaltfläche)

Nimmt die Zeile aus dem Entwurf. Gespeichert ist das erst nach «Änderungen speichern».

## buchung.zeile-hinzufuegen

**Zeile hinzufügen** (Schaltfläche)

Fügt eine leere Zeile an. So machst du aus einer einfachen Buchung eine Sammelbuchung, z. B. eine Rechnung, die auf zwei Aufwandkonten verteilt wird.

## buchung.summen

**Summen Soll und Haben** (Anzeige)

Unter den Zeilen stehen die Summen von Soll und Haben. Sie müssen gleich sein («ausgeglichen»), sonst lässt sich die Buchung nicht freigeben.

## buchung.speichern

**Änderungen speichern** (Schaltfläche)

Speichert den geänderten Entwurf. Die Buchung bleibt ein Entwurf.

## buchung.freigeben

**Freigeben** (Schaltfläche)

Bucht den Entwurf: Er bekommt eine Belegnummer und zählt ab jetzt in den Berichten. Hast du etwas geändert, speicherst du zuerst. Nach dem Freigeben lässt sich die Buchung nur noch stornieren.

## buchung.loeschen

**Entwurf löschen** (Schaltfläche)

Löscht den Entwurf nach einer Rückfrage. Löschen geht nur bei Entwürfen. Das Änderungsprotokoll bleibt erhalten.

## buchung.stornieren

**Stornieren** (Schaltfläche)

Hebt eine gebuchte Buchung auf. Rebell erstellt dazu eine Gegenbuchung mit eigener Belegnummer; die ursprüngliche Buchung bleibt sichtbar und gilt als storniert. Ist nur ein Detail falsch, stornierst du und erfasst die Buchung neu.

## buchung.storno-datum

**Datum des Stornos** (Feld)

Das Buchungsdatum der Gegenbuchung. Vorgeschlagen ist heute. Soll das Storno in derselben Periode wirken wie die ursprüngliche Buchung, gibst du deren Datum an.

## buchung.belege

**Belege** (Bereich)

Die Belege zu dieser Buchung, z. B. die Rechnung als PDF. Ein Klick auf den Dateinamen öffnet den Beleg. Daneben stehen die Grösse und das Datum, bis zu dem der Beleg gesperrt ist: Bis dann lässt er sich weder ändern noch löschen (Aufbewahrungspflicht von 10 Jahren).

## buchung.beleg-hinzufuegen

**Beleg hinzufügen (PDF, JPEG, PNG)** (Feld)

Wähle eine Datei, höchstens 20 MB. Sie wird sofort archiviert und mit dieser Buchung verknüpft. Lädst du denselben Beleg ein zweites Mal hoch, legt Rebell kein zweites Exemplar an. Ein Beleg kann zu mehreren Buchungen gehören.

## buchung.beleg-loesen

**Lösen** (Schaltfläche)

Hebt die Verknüpfung zwischen Beleg und Buchung auf, z. B. wenn du den falschen Beleg gewählt hast. Der Beleg selbst bleibt im Archiv.

## buchung.protokoll

**Änderungsprotokoll** (Bereich)

Zeigt lückenlos, wer die Buchung wann erfasst, geändert, freigegeben oder storniert hat. «Weg» sagt, worüber es geschah: über die Oberfläche oder API, über Claude (MCP) oder durch das System. Das Protokoll lässt sich nicht ändern.
