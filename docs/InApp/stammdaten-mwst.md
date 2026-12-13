---
art: seite
kennung: stammdaten-mwst
titel: Mehrwertsteuer
adresse: /u/$u/mehrwertsteuer
menu: Stammdaten › Mehrwertsteuer
bausteine: [rahmen]
stand: Sprint 12
---

# Mehrwertsteuer

Hier siehst du die MWST-Codes (Steuercodes) deines Unternehmens. Ein MWST-Code sagt Rebell, wie eine Buchung besteuert wird: mit welchem Satz, auf welches Steuerkonto und in welche Ziffer der MWST-Abrechnung. Beim Erfassen einer Buchung wählst du nur den Code; Rebell rechnet die Steuer und bucht sie selbst. Die Seite sieht und ändert nur der Inhaber des Unternehmens. Der Menupunkt erscheint nur, wenn das Unternehmen MWST-pflichtig ist (MWST-Methode «Effektiv» oder «Saldosteuersatz» unter «Einstellungen › Unternehmen»).

Rebell liefert eine Vorgabe mit den üblichen Codes. Du passt sie hier an: eigene Codes anlegen, Codes bearbeiten, sperren, wieder aktivieren und löschen. Ein Klick auf eine Zeile öffnet den Code zum Bearbeiten. Mit dem Kästchen vor der Zeile wählst du Codes aus; «Sperren», «Aktivieren» und «Löschen» über der Tabelle wirken auf alle ausgewählten Codes. Was bei einem Code nicht geht, überspringt Rebell und nennt dir den Grund.

Diese Regeln gelten immer:

- **Fester Satz:** Der Satz steht fest am Code. Ändert der Bund einen Steuersatz, legst du neue Codes an und beendest die alten mit «Gültig bis» oder sperrst sie.
- **Verwendet:** Sobald eine Buchung einen Code nennt, auch ein Entwurf oder eine stornierte Buchung, gilt er als verwendet. Dann bleiben Code, Satz, Typ und Betragsart fest, und der Code lässt sich nicht mehr löschen. Bezeichnung, Konten, Ziffern und Gültigkeit kannst du weiterhin ändern.
- **Gesperrt:** Ein gesperrter Code lässt sich beim Buchen nicht mehr wählen. Bestehende Buchungen bleiben, wie sie sind.
- **Gültigkeit:** Ein Code lässt sich nur für Buchungen wählen, deren Steuerdatum zwischen «Gültig von» und «Gültig bis» liegt. Das Steuerdatum ist gleich dem Buchungsdatum, solange nichts anderes angegeben ist.

## stammdaten-mwst.suche

**Suche** (Feld)

Tippe einen Code, einen Teil der Bezeichnung, eine Kontonummer oder eine Ziffer. Die Tabelle zeigt nur noch die passenden Codes, zum Beispiel «skonto» oder «303».

## stammdaten-mwst.typ-filter

**Typ** (Auswahl)

Zeigt alle Codes oder nur jene eines Typs: Umsatzsteuer, Vorsteuer, Bezugsteuer oder Andere.

## stammdaten-mwst.gueltig-am

**Gültig am** (Feld)

Zeigt nur die Codes, die an diesem Tag gültig sind. Vorgabe ist heute. Leere das Feld, um auch abgelaufene und künftige Codes zu sehen.

## stammdaten-mwst.status-filter

**Status** (Auswahl)

Zeigt alle Codes, nur die aktiven oder nur die gesperrten.

## stammdaten-mwst.anlegen

**Code anlegen** (Schaltfläche)

Öffnet ein Fenster für einen neuen MWST-Code.

## stammdaten-mwst.ergaenzen

**Aus Vorgabe ergänzen** (Schaltfläche)

Legt die Codes der Vorgabe an, die in deinem Unternehmen fehlen, zum Beispiel weil du sie gelöscht hast. Bestehende Codes bleiben unverändert. Ein Code, dessen Steuerkonto es in deinem Kontenplan nicht gibt, wird ausgelassen.

## stammdaten-mwst.sperren

**Sperren** (Schaltfläche)

Sperrt die ausgewählten Codes sofort, ohne Rückfrage. Danach lassen sie sich beim Buchen nicht mehr wählen.

## stammdaten-mwst.aktivieren

**Aktivieren** (Schaltfläche)

Hebt die Sperre der ausgewählten Codes auf. Ein Code des Saldosteuersatzes lässt sich erst aktivieren, wenn sein Satz eingetragen ist.

## stammdaten-mwst.loeschen

**Löschen** (Schaltfläche)

Entfernt die ausgewählten Codes. Vorher zeigt dir eine Rückfrage, welche Codes gelöscht und welche übersprungen werden, je mit Grund. Gelöscht wird nur ein Code, den keine Buchung nennt und der an keinem Konto als Vorschlag hinterlegt ist. Alle anderen sperrst du.

## stammdaten-mwst.auswahlstand

**Auswahl** (Anzeige)

Zeigt, wie viele Codes angehakt sind. Ohne Auswahl sind «Sperren», «Aktivieren» und «Löschen» grau.

## stammdaten-mwst.meldung

**Meldung** (Anzeige)

Nach jeder Aktion steht hier, wie viele Codes erledigt sind. Darunter steht jeder übersprungene Code mit dem Grund in Klammern, zum Beispiel «verwendet» oder «bereits gesperrt».

## stammdaten-mwst.spalte-wahl

**Kästchen** (Spalte)

Wählt den Code für «Sperren», «Aktivieren» und «Löschen» aus. Das Kästchen im Tabellenkopf wählt alle angezeigten Codes.

## stammdaten-mwst.spalte-code

**Code** (Spalte)

Das Kürzel, das du beim Buchen wählst, zum Beispiel «V81». Ein Klick öffnet den Code zum Bearbeiten.

## stammdaten-mwst.spalte-bezeichnung

**Bezeichnung** (Spalte)

Der Name des Codes. Er erscheint beim Buchen unter dem Feld «MWST-Code».

## stammdaten-mwst.spalte-satz

**Satz** (Spalte)

Der Steuersatz in Prozent, den Rebell beim Buchen anwendet.

## stammdaten-mwst.spalte-typ

**Typ** (Spalte)

Umsatzsteuer, Vorsteuer, Bezugsteuer oder Andere. Was die Typen bedeuten, steht beim Feld «Typ».

## stammdaten-mwst.spalte-betragsart

**Betragsart** (Spalte)

Wie Rebell den erfassten Betrag versteht: Inklusive, Exklusive, Steuerbetrag oder Ohne Steuerbuchung. Die Erklärung steht beim Feld «Betragsart».

## stammdaten-mwst.spalte-umsatzsteuerkonto

**Umsatzsteuerkonto** (Spalte)

Das Konto, auf das die geschuldete Steuer gebucht wird, in der Regel 2200.

## stammdaten-mwst.spalte-vorsteuerkonto

**Vorsteuerkonto** (Spalte)

Das Konto, auf das die abziehbare Vorsteuer gebucht wird, in der Regel 1170 oder 1171.

## stammdaten-mwst.spalte-ziffer-1

**Ziffer 1** (Spalte)

Die erste Ziffer des MWST-Abrechnungsformulars, zu der die Buchungen mit diesem Code gehören.

## stammdaten-mwst.spalte-ziffer-2

**Ziffer 2** (Spalte)

Die zweite Ziffer des Formulars, falls der Code zwei Felder betrifft.

## stammdaten-mwst.spalte-gueltig-von

**Gültig von** (Spalte)

Erster Tag, an dem der Code gilt. Leer heisst: ohne Anfang.

## stammdaten-mwst.spalte-gueltig-bis

**Gültig bis** (Spalte)

Letzter Tag, an dem der Code gilt. Leer heisst: ohne Ende.

## stammdaten-mwst.spalte-kennzeichen

**Kennzeichen** (Spalte)

«verwendet»: Mindestens eine Buchung nennt den Code. Code, Satz, Typ und Betragsart sind fest, Löschen geht nicht.

## stammdaten-mwst.spalte-status

**Status** (Spalte)

«Aktiv» oder «Gesperrt».

## stammdaten-mwst.code

**Code** (Feld)

1 bis 10 Zeichen aus Grossbuchstaben, Ziffern und Bindestrich, zum Beispiel «V81» oder «K81-A». Jeden Code gibt es im Unternehmen nur einmal. Nach der ersten Buchung mit dem Code bleibt er fest.

## stammdaten-mwst.bezeichnung

**Bezeichnung** (Feld)

Der Name des Codes, höchstens 120 Zeichen. Schreibe ihn so, dass du beim Buchen den richtigen Code erkennst, zum Beispiel «Verkauf und Dienstleistungen 8.1%».

## stammdaten-mwst.satz

**Satz in %** (Feld)

Der Steuersatz, 0 bis 100 mit höchstens zwei Nachkommastellen, zum Beispiel «8.1». Nach der ersten Buchung mit dem Code bleibt er fest; für einen neuen Satz legst du einen neuen Code an.

## stammdaten-mwst.typ

**Typ** (Auswahl)

- «Umsatzsteuer»: Steuer, die du auf deinem Umsatz schuldest. Der Code braucht ein Umsatzsteuerkonto.
- «Vorsteuer»: Steuer auf deinen Einkäufen, die du abziehen kannst. Der Code braucht ein Vorsteuerkonto.
- «Bezugsteuer»: Steuer auf Leistungen, die du aus dem Ausland beziehst. Du schuldest sie wie Umsatzsteuer und kannst sie zugleich als Vorsteuer abziehen. Rebell bucht darum beides: die geschuldete Steuer auf das Umsatzsteuerkonto und die Vorsteuer auf das Vorsteuerkonto.
- «Andere»: alles Übrige, zum Beispiel die Einfuhrsteuer laut Veranlagung des Zolls. Der Code braucht genau eines der beiden Konten.

## stammdaten-mwst.betragsart

**Betragsart** (Auswahl)

Sagt, wie Rebell den Betrag versteht, den du beim Buchen erfasst. Die Betragsart gilt für jede Buchung mit dem Code und lässt sich beim Buchen nicht ändern.

- «Inklusive»: Der erfasste Betrag enthält die Steuer. Aus 108.10 mit 8.1% werden 100.00 auf dem Konto und 8.10 Steuer.
- «Exklusive»: Die Steuer kommt zum erfassten Betrag dazu. Bei Bezugsteuer gilt immer «Exklusive».
- «Steuerbetrag»: Der ganze Betrag ist Steuer. Die Buchung lautet direkt auf das Steuerkonto des Codes.
- «Ohne Steuerbuchung»: Rebell rechnet keine Steuer. Das gilt für die Codes des Saldosteuersatzes und für Codes aus der Zeit vor dieser Seite.

## stammdaten-mwst.umsatzsteuerkonto

**Umsatzsteuerkonto** (Auswahl)

Das Konto für die geschuldete Steuer. Pflicht bei «Umsatzsteuer» und «Bezugsteuer», nicht wählbar bei «Vorsteuer». Bei «Andere» wählst du entweder dieses oder das Vorsteuerkonto.

## stammdaten-mwst.vorsteuerkonto

**Vorsteuerkonto** (Auswahl)

Das Konto für die abziehbare Vorsteuer. Pflicht bei «Vorsteuer», nicht wählbar bei «Umsatzsteuer». Bei «Bezugsteuer» ist es freiwillig: Ohne Vorsteuerkonto bucht Rebell die Bezugsteuer zusätzlich auf das Konto der Buchungszeile, also als Aufwand, weil du sie nicht abziehen kannst.

## stammdaten-mwst.ziffer-1

**Ziffer 1** (Feld)

Die Ziffer des MWST-Abrechnungsformulars der ESTV, drei Ziffern, zum Beispiel «200» für den Umsatz oder «400» für die Vorsteuer auf Material und Dienstleistungen. Bei Bezugsteuer steht hier die geschuldete Steuer («383»). Das Feld ist freiwillig; Rebell prüft die Ziffer nicht gegen das Formular.

## stammdaten-mwst.ziffer-2

**Ziffer 2** (Feld)

Die zweite Ziffer des Formulars, wenn der Code zwei Felder betrifft, zum Beispiel «303» für die Steuer zum Satz 8.1% oder «220» für einen Abzug. Bei Bezugsteuer steht hier die Vorsteuer («405»).

## stammdaten-mwst.gueltig-von

**Gültig von** (Feld)

Erster Tag, an dem der Code gilt, zum Beispiel «1.1.2024». Leer heisst: ohne Anfang.

## stammdaten-mwst.gueltig-bis

**Gültig bis** (Feld)

Letzter Tag, an dem der Code gilt. Leer heisst: ohne Ende. Trage hier das Ende ein, wenn ein Steuersatz abgelöst wird.

## stammdaten-mwst.speichern

**Anlegen** oder **Speichern** (Schaltfläche)

Legt den Code an oder speichert die Änderungen. Stimmt etwas nicht, sagt dir Rebell im Fenster, was fehlt, und speichert nichts.
