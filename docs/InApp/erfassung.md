---
art: baustein
kennung: erfassung
titel: Buchung erfassen (Erfassungszeile)
stand: Sprint 14
---

# Buchung erfassen (Erfassungszeile)

In dieser Zeile erfasst du eine Buchung ganz mit der Tastatur: Datum, Text, Soll-Konto, Haben-Konto, Betrag, dann Enter. Mit Tab springst du von Feld zu Feld. Die Buchung wird als Entwurf gespeichert; in der Buchhaltung zählt sie erst, wenn du sie freigibst. Nach dem Erfassen bleibt das Datum stehen und der Cursor springt in den Text, damit du gleich die nächste Buchung tippen kannst.

Hat dein Unternehmen MWST-Codes, erscheinen zusätzlich die Felder «MWST-Code» und «Steuer». Sobald ein Code gewählt ist, zeigt Rebell unter der Zeile, wie gebucht wird.

Die Erfassungszeile steht unter «Hauptbuch › Buchung erfassen einfach». Für eine Buchung mit mehr als zwei Konten (Sammelbuchung) nimmst du «Buchung erfassen erweitert». Belege gibst du in der Zeile «Belege» gleich mit; sie werden beim Erfassen mit der Buchung verknüpft.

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

Der Betrag in Franken, grösser als null. Du kannst «49», «49.5», «12,30» oder «1'234.50» tippen; Rebell macht daraus immer einen Betrag mit zwei Stellen nach dem Punkt. Ohne MWST-Code gilt derselbe Betrag für Soll und Haben. Mit MWST-Code sagt die Betragsart des Codes, ob der Betrag die Steuer enthält («Inklusive») oder ob sie dazukommt («Exklusive»).

## erfassung.mwst-code

**MWST-Code** (Feld)

Der Steuercode der Buchung, zum Beispiel «V81» für einen Verkauf mit 8.1% oder «IB81» für Betriebsaufwand mit 8.1% Vorsteuer. Beim Tippen schlägt Rebell die Codes vor, die am Buchungsdatum gültig und nicht gesperrt sind; unter dem Feld steht die Bezeichnung. Ist am Konto ein Code als Vorschlag hinterlegt, füllt Rebell das Feld vor. Leer heisst: Buchung ohne MWST.

Der Code gehört zur Zeile mit dem Aufwand- oder Ertragskonto. Rebell prüft den Code schon beim Erfassen: Erlauben beide Konten keinen MWST-Code (MWST «Nein»), meldet Rebell das und speichert nichts. Verlangt ein Konto einen Code (MWST «Ja»), musst du einen angeben. Verlangen beide Konten einen Code, erfasst du die Buchung unter «Buchung erfassen erweitert», weil dort jede Zeile ihren eigenen Code trägt. Ein Code, der am Buchungsdatum nicht gilt, wird ebenfalls abgelehnt. Die Codes pflegt der Inhaber unter «Stammdaten › Mehrwertsteuer».

## erfassung.steuer

**Steuer** (Feld)

Der Steuerbetrag, den Rebell aus Betrag, Code und Satz rechnet. Du kannst ihn überschreiben, zum Beispiel wenn auf der Rechnung wegen einer Rundung 8.15 statt 8.10 steht. Dann steht unter dem Feld der gerechnete Betrag und die Abweichung; beides bleibt in der Buchung sichtbar. Leerst du das Feld, gilt wieder der gerechnete Betrag.

## erfassung.so-wird-gebucht

**So wird gebucht** (Anzeige)

Zeigt alle Zeilen, die aus deiner Eingabe entstehen: die Zeile mit dem MWST-Code, die Steuerzeile auf dem Steuerkonto und die Gegenzeile. Die Steuerzeile ergänzt Rebell selbst. Bei Bezugsteuer entstehen zwei Steuerzeilen: die geschuldete Steuer und die Vorsteuer.

## erfassung.kostenstelle

**Kostenstelle** (Feld)

Die Nummer der Kostenstelle, z. B. für eine Filiale oder ein Projekt. Das Feld erscheint nur, wenn das Unternehmen die Kostenstellen aktiviert und mindestens eine Kostenstelle hat. Vorgeschlagen werden die aktiven Kostenstellen, die am Buchungsdatum gültig sind; gepflegt werden sie unter «Stammdaten › Kostenstellen». Verlangt eines der beiden Konten eine Kostenstelle, musst du sie angeben; sie gilt dann für die Zeile dieses Kontos. Sonst ist das Feld freiwillig und gilt für die Soll-Zeile.

## erfassung.erfassen

**Erfassen (Enter)** (Schaltfläche)

Speichert die Buchung als Entwurf. Die Taste Enter in einem der Felder macht dasselbe. Stimmt etwas nicht, z. B. eine Kontonummer, sagt dir Rebell unter der Zeile, was fehlt, und speichert nichts.
