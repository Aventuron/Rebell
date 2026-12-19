---
art: baustein
kennung: maske
titel: Buchung erfassen erweitert (Maske)
stand: Sprint 14
---

# Buchung erfassen erweitert (Maske)

In dieser Maske steht ein Beleg mit beliebig vielen Zeilen: oben Datum und Text für die ganze Buchung, darunter je Zeile Konto, Soll oder Haben, Betrag und, je nach Unternehmen, MWST-Code, Steuer und Kostenstelle. So erfasst du eine Sammelbuchung, z. B. eine Rechnung, die auf mehrere Aufwandkonten verteilt wird.

Die Maske erscheint an zwei Orten: unter «Hauptbuch › Buchung erfassen erweitert» für eine neue Buchung und immer, wenn du im Journal eine Buchung öffnest. Ein Entwurf lässt sich darin ändern. Eine gebuchte oder stornierte Buchung zeigt die Maske nur an; alle Felder sind gesperrt.

Speichern geht erst, wenn Soll und Haben gleich sind und jede Zeile stimmt. Was noch fehlt, steht neben der Schaltfläche.

## maske.datum

**Datum** (Feld)

Das Buchungsdatum. Es bestimmt, in welche Periode die Buchung fällt. Kurz tippen geht auch, z. B. «3.12.» oder nur «3».

## maske.text

**Text** (Feld)

Der Buchungstext für die ganze Buchung, höchstens 500 Zeichen.

## maske.zeile-konto

**Konto** (Feld)

Die Kontonummer dieser Zeile. Beim Tippen schlägt Rebell passende Konten vor; unter dem Feld steht der Name des Kontos. Gesperrte Konten lassen sich nicht bebuchen.

## maske.zeile-seite

**Soll/Haben** (Auswahl)

Ob die Zeile im Soll oder im Haben steht. Eine neue Zeile schlägt die Seite vor, auf der noch ein Betrag fehlt.

## maske.zeile-betrag

**Betrag** (Feld)

Der Betrag der Zeile in Franken, grösser als null. Mit MWST-Code sagt die Betragsart des Codes, ob der Betrag die Steuer enthält («Inklusive») oder ob sie dazukommt («Exklusive»).

## maske.zeile-mwst-code

**MWST-Code** (Feld)

Der Steuercode der Zeile, zum Beispiel «V81» oder «IB81». Ist am Konto ein Code als Vorschlag hinterlegt, füllt Rebell das Feld vor. Rebell prüft den Code schon bei der Eingabe: Erlaubt das Konto keinen MWST-Code (MWST «Nein»), ist das Feld gesperrt. Verlangt das Konto einen Code (MWST «Ja»), musst du einen angeben. Der Code muss am Buchungsdatum gültig und darf nicht gesperrt sein. Die Spalte erscheint nur bei Unternehmen mit MWST.

## maske.zeile-steuer

**Steuer** (Feld)

Der Steuerbetrag, den Rebell aus Betrag und Code rechnet. Du kannst ihn überschreiben, zum Beispiel bei einer Rappendifferenz zum Beleg. Dann steht unter dem Feld der gerechnete Betrag und die Abweichung. Leerst du das Feld, gilt wieder der gerechnete Betrag. Die Steuerzeile ergänzt Rebell selbst; du erfasst keine eigene Zeile für die Steuer.

## maske.zeile-kostenstelle

**Kostenstelle** (Feld)

Die Nummer der Kostenstelle dieser Zeile. Pflicht, wenn das Konto eine Kostenstelle verlangt; gesperrt, wenn das Konto keine erlaubt; sonst freiwillig. Die Spalte erscheint nur, wenn das Unternehmen die Kostenstellen aktiviert hat.

## maske.zeile-text

**Text** (Feld)

Ein eigener Text für diese Zeile, freiwillig. Nützlich, wenn jede Zeile etwas anderes betrifft.

## maske.zeile-entfernen

**Entfernen** (Schaltfläche)

Nimmt die Zeile heraus. Eine Buchung hat mindestens zwei Zeilen.

## maske.zeile-hinzufuegen

**Zeile hinzufügen** (Schaltfläche)

Fügt eine leere Zeile an.

## maske.summen

**Summen Soll und Haben** (Anzeige)

Unter den Zeilen stehen die Summen von Soll und Haben, die Steuerzeilen eingerechnet. Sind sie gleich, steht «ausgeglichen». Sonst zeigt Rebell die Differenz und auf welcher Seite sie fehlt.

## maske.so-wird-gebucht

**So wird gebucht / So ist gebucht** (Anzeige)

Alle Zeilen samt den Steuerzeilen, die Rebell ergänzt. Beim Erfassen und im Entwurf heisst der Bereich «So wird gebucht», bei einer gebuchten Buchung «So ist gebucht».

## maske.speichern

**Als Entwurf speichern / Änderungen speichern** (Schaltfläche)

Speichert die Buchung als Entwurf. In der Buchhaltung zählt sie erst, wenn du sie freigibst. Die Schaltfläche ist gesperrt, solange Soll und Haben nicht aufgehen oder eine Zeile nicht stimmt; der Grund steht daneben. Nach dem Speichern einer neuen Buchung ist die Maske wieder leer, das Datum bleibt stehen, und eine Meldung führt zum Entwurf und zum Journal.

## maske.freigeben

**Freigeben** (Schaltfläche)

Erscheint in einem Entwurf. Bucht ihn: Er bekommt eine Belegnummer und zählt ab jetzt in den Berichten. Hast du etwas geändert, speicherst du zuerst. Nach dem Freigeben lässt sich die Buchung nur noch stornieren.

## maske.loeschen

**Entwurf löschen** (Schaltfläche)

Erscheint in einem Entwurf. Löscht ihn nach einer Rückfrage. Das Änderungsprotokoll bleibt erhalten.
