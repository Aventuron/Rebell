---
art: seite
kennung: stammdaten-kostenstellen
titel: Kostenstellen
adresse: /u/$u/kostenstellen
menu: Stammdaten › Kostenstellen
bausteine: [rahmen]
stand: Sprint 12
---

# Kostenstellen

Hier pflegst du die Kostenstellen deines Unternehmens. Eine Kostenstelle sagt, wofür ein Aufwand oder Ertrag angefallen ist, zum Beispiel für eine Filiale, eine Abteilung oder ein Projekt. Beim Erfassen einer Buchung gibst du die Kostenstelle je Zeile an. Die Seite sieht und ändert nur der Inhaber des Unternehmens. Der Menupunkt erscheint nur, wenn unter «Einstellungen › Unternehmen» «Kostenstellen aktivieren» angehakt ist.

Ein Klick auf eine Zeile öffnet die Kostenstelle zum Bearbeiten. Mit dem Kästchen vor der Zeile wählst du Kostenstellen aus; «Ändern», «Sperren», «Aktivieren» und «Löschen» über der Tabelle wirken auf alle ausgewählten Kostenstellen. Was bei einer Kostenstelle nicht geht, überspringt Rebell und nennt dir den Grund.

Diese Regeln gelten immer:

- **Bebucht:** Sobald eine Buchung eine Kostenstelle nennt, auch ein Entwurf oder eine stornierte Buchung, gilt sie als bebucht. Dann bleibt die Nummer fest, und die Kostenstelle lässt sich nicht mehr löschen. Bezeichnung und Gültigkeit kannst du weiterhin ändern.
- **Gesperrt:** Eine gesperrte Kostenstelle lässt sich beim Buchen nicht mehr wählen, nicht ändern und nicht löschen, nur wieder aktivieren. Bestehende Buchungen bleiben, wie sie sind.
- **Gültigkeit:** Eine Kostenstelle lässt sich nur für Buchungen wählen, deren Buchungsdatum zwischen «Gültig von» und «Gültig bis» liegt. Beide Felder sind freiwillig; leer heisst unbefristet.

## stammdaten-kostenstellen.suche

**Suche** (Feld)

Tippe eine Nummer oder einen Teil der Bezeichnung. Die Tabelle zeigt nur noch die passenden Kostenstellen.

## stammdaten-kostenstellen.von

**Kostenstelle von** (Feld)

Die erste Nummer des Bereichs, den du auswählen willst, z. B. «100». Zusammen mit «bis» und «Bereich auswählen».

## stammdaten-kostenstellen.bis

**bis** (Feld)

Die letzte Nummer des Bereichs, z. B. «199». Bestehen die Nummern nur aus Ziffern, vergleicht Rebell sie als Zahlen: 100 bis 199 umfasst auch 150, aber nicht 1500. Nummern mit Buchstaben werden alphabetisch verglichen.

## stammdaten-kostenstellen.bereich-auswaehlen

**Bereich auswählen** (Schaltfläche)

Hakt alle angezeigten Kostenstellen von «Kostenstelle von» bis «bis» an. Was Suche und Filter ausblenden, bleibt unberührt; bereits Angehaktes bleibt angehakt. Danach wählst du «Ändern», «Sperren», «Aktivieren» oder «Löschen».

## stammdaten-kostenstellen.gueltig-am

**Gültig am** (Feld)

Zeigt nur die Kostenstellen, die an diesem Tag gültig sind, z. B. «1.1.2027». Leer zeigt alle, auch abgelaufene und künftige.

## stammdaten-kostenstellen.status-filter

**Status** (Auswahl)

Zeigt alle, nur die aktiven oder nur die gesperrten Kostenstellen.

## stammdaten-kostenstellen.anlegen

**Kostenstelle anlegen** (Schaltfläche)

Öffnet ein Fenster für eine neue Kostenstelle mit Nummer, Bezeichnung und Gültigkeit.

## stammdaten-kostenstellen.aendern

**Ändern** (Schaltfläche)

Öffnet ein Fenster, in dem du «Gültig von» und «Gültig bis» für alle ausgewählten Kostenstellen auf einmal setzt oder leerst. Gesperrte Kostenstellen werden übersprungen.

## stammdaten-kostenstellen.sperren

**Sperren** (Schaltfläche)

Sperrt die ausgewählten Kostenstellen. Sie lassen sich beim Buchen nicht mehr wählen. Sperren geht auch bei bebuchten Kostenstellen.

## stammdaten-kostenstellen.aktivieren

**Aktivieren** (Schaltfläche)

Hebt die Sperre der ausgewählten Kostenstellen auf.

## stammdaten-kostenstellen.loeschen

**Löschen** (Schaltfläche)

Löscht die ausgewählten Kostenstellen nach einer Rückfrage. Die Rückfrage zeigt, welche gelöscht und welche übersprungen werden. Löschen geht nur bei Kostenstellen, die nie bebucht wurden und nicht gesperrt sind.

## stammdaten-kostenstellen.auswahlstand

**N Kostenstellen ausgewählt** (Anzeige)

Zeigt, wie viele Kostenstellen angehakt sind. Ohne Auswahl sind «Ändern», «Sperren», «Aktivieren» und «Löschen» grau.

## stammdaten-kostenstellen.meldung

**Ergebnis der Aktion** (Anzeige)

Nach einer Aktion steht hier, wie viele Kostenstellen geändert, gesperrt, aktiviert oder gelöscht wurden. Übersprungene Kostenstellen stehen darunter mit dem Grund in Klammern, z. B. «bebucht» oder «gesperrt».

## stammdaten-kostenstellen.spalte-wahl

**Kästchen** (Spalte)

Hakt die Kostenstelle für eine Aktion an. Das Kästchen im Tabellenkopf hakt alle angezeigten Kostenstellen an oder ab.

## stammdaten-kostenstellen.spalte-nummer

**Nummer** (Spalte)

Die Nummer der Kostenstelle. Sortiert wird zuerst nach Zahlen, dann alphabetisch.

## stammdaten-kostenstellen.spalte-bezeichnung

**Bezeichnung** (Spalte)

Der Name der Kostenstelle, z. B. «Filiale Bern».

## stammdaten-kostenstellen.spalte-gueltig-von

**Gültig von** (Spalte)

Der erste Tag, an dem auf die Kostenstelle gebucht werden kann. Leer heisst: ohne Anfang.

## stammdaten-kostenstellen.spalte-gueltig-bis

**Gültig bis** (Spalte)

Der letzte Tag, an dem auf die Kostenstelle gebucht werden kann. Leer heisst: ohne Ende.

## stammdaten-kostenstellen.spalte-kennzeichen

**Kennzeichen** (Spalte)

«bebucht» steht bei Kostenstellen, die in einer Buchung vorkommen. Ihre Nummer ist fest, und sie lassen sich nicht löschen.

## stammdaten-kostenstellen.spalte-status

**Status** (Spalte)

«Aktiv» oder «Gesperrt».

## stammdaten-kostenstellen.nummer

**Nummer** (Feld)

1 bis 20 Zeichen aus Buchstaben, Ziffern, Punkt, Bindestrich und Unterstrich, z. B. «100» oder «BERN-1». Jede Nummer gibt es im Unternehmen nur einmal. Bei einer bebuchten Kostenstelle ist das Feld grau.

## stammdaten-kostenstellen.bezeichnung

**Bezeichnung** (Feld)

Der Name der Kostenstelle, höchstens 200 Zeichen.

## stammdaten-kostenstellen.gueltig-von

**Gültig von** (Feld)

Freiwillig. Buchungen mit einem früheren Buchungsdatum lehnt Rebell auf dieser Kostenstelle ab. Eingabe z. B. «1.1.2027».

## stammdaten-kostenstellen.gueltig-bis

**Gültig bis** (Feld)

Freiwillig. Buchungen mit einem späteren Buchungsdatum lehnt Rebell auf dieser Kostenstelle ab. So beendest du ein Projekt, ohne die Kostenstelle zu sperren.

## stammdaten-kostenstellen.speichern

**Anlegen, Speichern, Aktivieren** (Schaltfläche)

Legt die neue Kostenstelle an oder speichert die Änderungen. Bei einer gesperrten Kostenstelle sind die Felder grau, und die Schaltfläche heisst «Aktivieren»: Sie hebt die Sperre auf.

## stammdaten-kostenstellen.aendern-gueltig-von

**Gültig von** (Auswahl im Fenster «Kostenstellen ändern»)

«Nicht ändern» lässt das Feld bei allen ausgewählten Kostenstellen, wie es ist. «Setzen auf» trägt das Datum daneben ein. «Leeren» entfernt den Anfang der Gültigkeit.

## stammdaten-kostenstellen.aendern-gueltig-bis

**Gültig bis** (Auswahl im Fenster «Kostenstellen ändern»)

«Nicht ändern» lässt das Feld bei allen ausgewählten Kostenstellen, wie es ist. «Setzen auf» trägt das Datum daneben ein. «Leeren» entfernt das Ende der Gültigkeit.

## stammdaten-kostenstellen.aendern-ausfuehren

**Ändern** (Schaltfläche im Fenster «Kostenstellen ändern»)

Führt die Änderung für alle ausgewählten Kostenstellen aus. Läge danach bei einer Kostenstelle «Gültig von» nach «Gültig bis», wird sie übersprungen.

## stammdaten-kostenstellen.loeschen-bestaetigen

**Löschen** (Schaltfläche in der Rückfrage)

Löscht die Kostenstellen, die unter «Wird gelöscht» stehen. Die unter «Wird übersprungen» bleiben bestehen.
