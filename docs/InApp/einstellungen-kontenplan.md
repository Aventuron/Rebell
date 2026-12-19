---
art: seite
kennung: einstellungen-kontenplan
titel: Kontenplan
adresse: /u/$u/kontenplan
menu: Stammdaten › Kontenplan
bausteine: [rahmen]
stand: Sprint 15
---

# Kontenplan

Hier siehst du alle Konten deines Unternehmens. Grundlage ist der Schweizer KMU-Kontenrahmen, den du beim Einrichten gewählt hast (vollständig oder schlank). Du passt ihn hier an: eigene Konten anlegen, Konten bearbeiten, sperren, wieder aktivieren und löschen. Die Seite sieht und ändert nur der Inhaber des Unternehmens.

So arbeitest du auf der Seite: Ein Klick auf eine Zeile öffnet das Konto zum Bearbeiten. Mit dem Kästchen vor der Zeile wählst du Konten aus; «Ändern», «Sperren», «Aktivieren» und «Löschen» über der Tabelle wirken auf alle ausgewählten Konten. Was bei einem Konto nicht geht, überspringt Rebell und nennt dir den Grund. Die übrigen Konten werden trotzdem erledigt.

Diese Regeln gelten immer:

- **Bebucht:** Sobald eine Buchung ein Konto nennt, auch ein Entwurf oder eine stornierte Buchung, gilt es als bebucht. Dann bleiben Nummer, Art und das Kennzeichen Sammelkonto fest, und das Konto lässt sich nicht mehr löschen.
- **Gesperrt:** Ein gesperrtes Konto lässt sich nicht bebuchen und nicht ändern, bis du es wieder aktivierst.
- **MWST-Konten:** Die Konten, auf die ein MWST-Code bucht, lassen sich weder sperren noch löschen.
- **Sammelkonten:** Das Standard-Sammelkonto Debitoren und das Standard-Sammelkonto Kreditoren lassen sich weder sperren noch löschen. Ein anderes Sammelkonto lässt sich nur sperren, wenn kein aktiver Kunde oder Lieferant darauf verweist, und nur löschen, wenn gar keiner darauf verweist.

## einstellungen-kontenplan.suche

**Suche** (Feld)

Tippe eine Kontonummer, einen Teil der Bezeichnung oder der Gruppe. Die Tabelle zeigt nur noch die passenden Konten, zum Beispiel «10» für alle Konten, die mit 10 beginnen, oder «bank».

## einstellungen-kontenplan.status-filter

**Status** (Auswahl)

Zeigt alle Konten, nur die aktiven oder nur die gesperrten.

## einstellungen-kontenplan.bereich-von

**Konto von** (Feld)

Erste Kontonummer des Bereichs, 1 bis 6 Ziffern. Zusammen mit «bis» und «Bereich auswählen» hakst du alle angezeigten Konten in diesem Bereich an.

## einstellungen-kontenplan.bereich-bis

**bis** (Feld)

Letzte Kontonummer des Bereichs, 1 bis 6 Ziffern. Rebell vergleicht die Ziffern von links: «6500» bis «65» umfasst alle Konten, die mit 65 beginnen; «1000» bis «1199» umfasst auch 10001.

## einstellungen-kontenplan.bereich-auswaehlen

**Bereich auswählen** (Schaltfläche)

Hakt alle angezeigten Konten im Bereich «Konto von» bis «bis» an, zusätzlich zu den schon angehakten. Suche und Statusfilter gelten mit: Angehakt wird nur, was die Tabelle gerade zeigt.

## einstellungen-kontenplan.anlegen

**Konto anlegen** (Schaltfläche)

Öffnet das Fenster für ein neues, eigenes Konto. Du gibst Nummer, Bezeichnung, Art und Gruppe an. Das Konto ist sofort bebuchbar.

## einstellungen-kontenplan.ergaenzen

**Aus KMU-Kontenrahmen ergänzen** (Schaltfläche)

Zeigt die Konten des vollständigen KMU-Kontenrahmens, die in deinem Kontenplan noch fehlen. Hake an, was du brauchst, und klicke auf «ergänzen». Die Konten kommen mit Bezeichnung, Art und Gruppe des Kontenrahmens.

## einstellungen-kontenplan.aendern

**Ändern** (Schaltfläche)

Öffnet ein Fenster, in dem du MWST und Kostenstelle für alle ausgewählten Konten auf einmal setzt. Gesperrte Konten werden übersprungen.

## einstellungen-kontenplan.sperren

**Sperren** (Schaltfläche)

Sperrt die ausgewählten Konten sofort, ohne Rückfrage. Danach lassen sie sich nicht mehr bebuchen und nicht ändern, und beim Erfassen werden sie nicht mehr vorgeschlagen. In Journal und Berichten bleiben sie sichtbar, auch mit Saldo. Entwürfe, die ein gesperrtes Konto schon nennen, bleiben bestehen; freigeben kannst du sie erst, wenn das Konto wieder aktiv ist oder du im Entwurf ein anderes Konto wählst. Übersprungen werden MWST-Konten, das Standard-Sammelkonto und Sammelkonten, auf die aktive Kunden oder Lieferanten verweisen.

## einstellungen-kontenplan.aktivieren

**Aktivieren** (Schaltfläche)

Hebt die Sperre der ausgewählten Konten sofort auf. Sie lassen sich wieder bebuchen und ändern.

## einstellungen-kontenplan.loeschen

**Löschen** (Schaltfläche)

Entfernt die ausgewählten Konten aus dem Kontenplan. Vorher zeigt dir eine Rückfrage, welche Konten gelöscht und welche übersprungen werden, je mit Grund. Gelöscht wird nur ein Konto, das nie bebucht wurde, nicht gesperrt, kein MWST-Konto und kein Standard-Sammelkonto ist und auf das kein Kunde oder Lieferant verweist. Alle anderen sperrst du stattdessen.

## einstellungen-kontenplan.auswahlstand

**Auswahl** (Anzeige)

Zeigt, wie viele Konten angehakt sind. Solange keines angehakt ist, sind «Ändern», «Sperren», «Aktivieren» und «Löschen» grau.

## einstellungen-kontenplan.ergebnis

**Ergebnis** (Meldung)

Nach jeder Aktion steht hier, wie viele Konten erledigt sind, mit ihren Nummern. Darunter steht jedes übersprungene Konto mit dem Grund in Klammern, zum Beispiel «bebucht», «gesperrt, zuerst aktivieren», «MWST-Konto», «Standard-Sammelkonto» oder «Kunden oder Lieferanten verweisen darauf».

## einstellungen-kontenplan.spalte-auswahl

**Auswahl** (Spalte)

Das Kästchen vor der Zeile hakt das Konto an. Das Kästchen im Tabellenkopf hakt alle angezeigten Konten an oder ab. Wenn du Suche oder Statusfilter änderst, bleiben nur die Konten angehakt, die noch zu sehen sind.

## einstellungen-kontenplan.spalte-nummer

**Nummer** (Spalte)

Die Kontonummer, 3 bis 6 Ziffern. Die Tabelle ist nach Nummer sortiert.

## einstellungen-kontenplan.spalte-bezeichnung

**Bezeichnung** (Spalte)

Der Name des Kontos, wie er im Journal und in den Berichten steht.

## einstellungen-kontenplan.spalte-art

**Art** (Spalte)

Aktiv, Passiv, Aufwand oder Ertrag. Die Art bestimmt, ob das Konto in der Bilanz oder in der Erfolgsrechnung steht.

## einstellungen-kontenplan.spalte-gruppe

**Gruppe** (Spalte)

Die Kontengruppe des KMU-Kontenrahmens, zum Beispiel «100 Flüssige Mittel». Sie bestimmt, unter welcher Position das Konto in Bilanz und Erfolgsrechnung erscheint.

## einstellungen-kontenplan.spalte-mwst

**MWST** (Spalte)

Ja, Nein oder Optional, in Klammern der vorgeschlagene MWST-Code. Was die drei Werte bedeuten, steht beim Feld «MWST».

## einstellungen-kontenplan.spalte-kostenstelle

**Kostenstelle** (Spalte)

Pflicht, Nicht erlaubt oder Optional. Was die drei Werte bedeuten, steht beim Feld «Kostenstelle». Die Spalte erscheint nur, wenn unter «Einstellungen › Unternehmen» die Kostenstellen aktiviert sind.

## einstellungen-kontenplan.spalte-kennzeichen

**Kennzeichen** (Spalte)

- «Sammelkonto Debitoren» oder «Sammelkonto Kreditoren»: ein Konto, auf dem Kunden oder Lieferanten zusammenlaufen. Es kann mehrere je Art geben.
- «Standard»: das Sammelkonto, das neue Kunden oder Lieferanten erhalten, wenn nichts anderes angegeben ist. Genau eines je Art.
- «MWST-Konto»: Ein MWST-Code bucht die Steuer auf dieses Konto.
- «bebucht»: Mindestens eine Buchung nennt das Konto, auch ein Entwurf.

## einstellungen-kontenplan.spalte-status

**Status** (Spalte)

Aktiv oder Gesperrt.

## einstellungen-kontenplan.bearbeiten

**Zeile anklicken** (Tabellenzeile)

Ein Klick auf die Zeile öffnet das Konto zum Ändern; mit der Tastatur gehst du auf die Kontonummer und drückst die Eingabetaste. Ein gesperrtes Konto öffnet sich nur zum Ansehen: aktiviere es zuerst.

## einstellungen-kontenplan.kontoauszug

**Kontoauszug öffnen** (Link)

Steht im Fenster eines bestehenden Kontos. Öffnet den Kontoauszug des Kontos (Berichtswesen › Kontoauszug) für das laufende Geschäftsjahr bis heute.

## einstellungen-kontenplan.nummer

**Nummer** (Feld)

Die Kontonummer, 3 bis 6 Ziffern. Jede Nummer gibt es im Unternehmen nur einmal. Halte dich an den KMU-Kontenrahmen: 1 Aktiven, 2 Passiven, 3 Ertrag, 4 bis 6 Aufwand. Sobald das Konto bebucht ist, lässt sich die Nummer nicht mehr ändern.

## einstellungen-kontenplan.bezeichnung

**Bezeichnung** (Feld)

Der Name des Kontos, höchstens 120 Zeichen. Du kannst ihn jederzeit ändern; er gilt dann überall, auch bei früheren Buchungen.

## einstellungen-kontenplan.art

**Art** (Auswahl)

Aktiv, Passiv, Aufwand oder Ertrag. Beim Anlegen schlägt Rebell die Art aus der ersten Ziffer der Nummer vor. Sobald das Konto bebucht ist, lässt sich die Art nicht mehr ändern.

## einstellungen-kontenplan.gruppe

**Gruppe** (Auswahl)

Die Kontengruppe des KMU-Kontenrahmens. Zur Auswahl stehen die Gruppen, die zur gewählten Art passen. Die Gruppe kannst du auch bei einem bebuchten Konto ändern; das Konto steht dann in den Berichten unter der neuen Gruppe.

## einstellungen-kontenplan.mwst

**MWST** (Auswahl)

- «Ja»: Jede Buchung auf diesem Konto braucht einen MWST-Code. Ohne Code lässt sie sich nicht freigeben.
- «Nein»: Auf diesem Konto ist kein MWST-Code erlaubt. Mit Code lässt sich die Buchung nicht freigeben.
- «Optional»: Beides geht.

Die Einstellung wirkt nur bei Unternehmen, die mit MWST abrechnen, und gilt für Buchungen ab der Änderung.

## einstellungen-kontenplan.mwst-code

**MWST-Code (Vorschlag)** (Auswahl)

Der MWST-Code, der zu diesem Konto üblicherweise gehört. Beim Erfassen einer Buchung füllt Rebell damit das Feld «MWST-Code» vor. Zur Wahl stehen die aktiven Codes aus «Stammdaten › Mehrwertsteuer». Bei MWST «Nein» ist das Feld leer.

## einstellungen-kontenplan.kostenstelle

**Kostenstelle** (Auswahl)

- «Pflicht»: Jede Buchung auf diesem Konto braucht eine Kostenstelle.
- «Nicht erlaubt»: Auf diesem Konto wird eine Kostenstelle abgelehnt.
- «Optional»: Beides geht.

Rebell schlägt den Wert nach der Art vor: «Nicht erlaubt» bei Bilanzkonten (Aktiv, Passiv), «Pflicht» bei Konten der Erfolgsrechnung (Aufwand, Ertrag). Das Feld erscheint nur, wenn unter «Einstellungen › Unternehmen» das Kästchen «Kostenstellen aktivieren» angehakt ist. Die Einstellung gilt für Buchungen ab der Änderung.

## einstellungen-kontenplan.sammelkonto

**Sammelkonto** (Auswahl)

Macht das Konto zum Sammelkonto: «Debitoren» bei einem Aktivkonto, «Kreditoren» bei einem Passivkonto. Auf einem Sammelkonto laufen die Forderungen an Kunden oder die Schulden bei Lieferanten zusammen. Du kannst mehrere je Art führen. Setzen und entfernen kannst du das Kennzeichen nur, solange das Konto nicht bebucht ist und kein Kunde oder Lieferant darauf verweist.

## einstellungen-kontenplan.sammelkonto-standard

**Standard für Debitoren / Standard für Kreditoren** (Kästchen)

Angehakt: Neue Kunden oder Lieferanten erhalten dieses Sammelkonto, wenn nichts anderes angegeben ist. Je Art gibt es genau einen Standard. Hakst du das Kästchen bei einem anderen Sammelkonto an, gibt das bisherige den Standard ab. Beim Standard selbst ist das Kästchen fest; er lässt sich weder sperren noch löschen.

## einstellungen-kontenplan.aendern-mwst

**MWST** (Auswahl im Fenster «Konten ändern»)

Setzt MWST für alle ausgewählten Konten auf «Ja», «Nein» oder «Optional». «Nicht ändern» lässt den Wert je Konto, wie er ist. «Nein» entfernt bei diesen Konten auch den vorgeschlagenen MWST-Code.

## einstellungen-kontenplan.aendern-kostenstelle

**Kostenstelle** (Auswahl im Fenster «Konten ändern»)

Erscheint nur mit aktivierten Kostenstellen. Setzt die Kostenstelle für alle ausgewählten Konten auf «Pflicht», «Nicht erlaubt» oder «Optional». «Nicht ändern» lässt den Wert je Konto, wie er ist.
