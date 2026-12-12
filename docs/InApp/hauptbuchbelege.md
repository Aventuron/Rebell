---
art: seite
kennung: hauptbuchbelege
titel: Belegarchiv
adresse: /u/$u/archiv
menu: Dokumentenarchiv › Hauptbuchbelege
bausteine: [rahmen]
stand: Sprint 4
---

# Belegarchiv

Das Archiv zeigt alle Belege des Unternehmens. Belege sind unveränderbar abgelegt: Sie lassen sich weder ändern noch löschen, bis die gesetzliche Aufbewahrungsfrist abgelaufen ist (10 Jahre ab Ende des Geschäftsjahres, OR Art. 958f). Jeder Abruf und jede Verknüpfung mit einer Buchung wird festgehalten.

Neue Belege fügst du in einer Buchung unter «Belege» hinzu.

## hauptbuchbelege.archiv-pruefen

**Archiv prüfen** (Schaltfläche)

Rechnet nach, ob am Archiv etwas verändert wurde: Jeder Beleg wird mit seinem Prüfwert verglichen. Dazu wird die Kette aller Einträge (Eingang, Abruf, Verknüpfen, Lösen) nachgerechnet und Eintrag für Eintrag mit der versiegelten Kopie im gesperrten Speicher verglichen. Jeder Eintrag wird sofort beim Entstehen versiegelt. «Archiv unverändert» ist dein Nachweis, z. B. gegenüber der Revision. Bei «Abweichungen gefunden» melde dich beim Support.

## hauptbuchbelege.eingang

**Eingang** (Spalte)

Datum und Zeit, zu der der Beleg archiviert wurde.

## hauptbuchbelege.beleg

**Beleg** (Spalte)

Der Dateiname. Ein Klick öffnet den Beleg in einem neuen Fenster.

## hauptbuchbelege.kanal

**Kanal** (Spalte)

Der Weg, über den der Beleg ins Archiv kam: über die Oberfläche oder API, über Claude (MCP) oder über einen Import.

## hauptbuchbelege.groesse

**Grösse** (Spalte)

Die Grösse der Datei.

## hauptbuchbelege.gesperrt-bis

**Gesperrt bis** (Spalte)

Bis zu diesem Datum lässt sich der Beleg weder ändern noch löschen. Es ist das Ende der Aufbewahrungsfrist.

## hauptbuchbelege.buchungen

**Buchungen** (Spalte)

Die Anzahl Buchungen, mit denen der Beleg verknüpft ist. Bei 0 gehört der Beleg noch zu keiner Buchung.

## hauptbuchbelege.pruefwert

**Prüfwert (SHA-256)** (Spalte)

Der digitale Fingerabdruck der Datei. Ändert sich an der Datei auch nur ein Zeichen, ändert sich der Prüfwert. Damit lässt sich beweisen, dass ein Beleg seit dem Eingang unverändert ist. Der ganze Wert erscheint, wenn du mit der Maus darauf zeigst.
