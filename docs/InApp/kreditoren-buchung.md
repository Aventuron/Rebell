---
art: seite
kennung: kreditoren-buchung
titel: Buchung erfassen
adresse: /u/$u/kreditoren/rechnungen
menu: Kreditoren › Buchung erfassen
bausteine: [rahmen]
stand: Sprint 16
---

# Buchung erfassen (Kreditoren)

Hier erfasst du die Rechnungen deiner Lieferanten. Du lädst sie als PDF hoch, Rebell liest sie im Hintergrund, und du prüfst jede Rechnung in der Maske, bevor daraus ein Buchungsentwurf wird.

So arbeitest du auf der Seite: Ziehe ein oder mehrere PDF auf das Feld oben oder wähle sie mit «Rechnungen hochladen». Jede Rechnung erscheint sofort in der Liste mit dem Status «wird gelesen». Sobald sie «bereit zur Prüfung» ist, öffnest du sie mit einem Klick auf den Dateinamen. Du musst nicht warten und nicht neu laden.

Wie viel Rebell liest, hängt von der Einstellung «Rechnungen durch KI auslesen» ab (Einstellungen › Unternehmen, nur der Inhaber). Eingeschaltet lesen die Atomic-Agents jede Rechnung aus; dafür geht das PDF an die Anthropic API in den USA. Ausgeschaltet liest Rebell nur den QR-Code der QR-Rechnung, und du erfasst den Rest von Hand. Die Seite sagt oben, was gilt: Ist das Auslesen ausgeschaltet, steht dort ein gelber Hinweis. Nach dem Einschalten liest «Nochmals lesen» eine bereits hochgeladene Rechnung neu. Steht dort «Auf diesem Server ist kein KI-Modell angebunden», fehlt die Anbindung im Betrieb; melde es dem Betreiber.

Jedes hochgeladene PDF liegt unveränderbar im Belegarchiv, auch wenn du die Rechnung später verwirfst.

## kreditoren-buchung.hochladen

**PDF hierher ziehen oder «Rechnungen hochladen»** (Bereich)

Nimmt ein oder mehrere PDF entgegen, je PDF eine Rechnung, höchstens 10 MB und 20 Seiten. Andere Formate (Foto, Word) und PDF mit Passwort lehnt Rebell ab und sagt warum; die übrigen Dateien werden trotzdem aufgenommen. Lädst du dasselbe PDF nochmals hoch, meldet Rebell das und liest es nicht ein zweites Mal.

## kreditoren-buchung.ohne-pdf

**Rechnung ohne PDF erfassen** (Schaltfläche)

Öffnet die leere Maske, wenn du eine Rechnung nicht als PDF hast. Du füllst alle Felder von Hand.

## kreditoren-buchung.hochgeladen

**Hochgeladen** (Spalte)

Datum und Zeit des Hochladens. Die neueste Rechnung steht oben.

## kreditoren-buchung.rechnung

**Rechnung** (Spalte)

Der Dateiname. Ein Klick öffnet die Rechnung zum Prüfen. Während «wird gelesen» lässt sie sich noch nicht öffnen.

## kreditoren-buchung.lieferant

**Lieferant** (Spalte)

Der erkannte Lieferant mit seiner Partnernummer. «Lieferant nicht erkannt» heisst: Rebell hat in den Stammdaten keinen passenden Lieferanten gefunden; du wählst oder legst ihn in der Maske an.

## kreditoren-buchung.rechnungsnummer

**Rechnungsnr.** (Spalte)

Die Rechnungsnummer des Lieferanten, wie gelesen oder in der Maske eingegeben.

## kreditoren-buchung.datum

**Datum** (Spalte)

Das Rechnungsdatum.

## kreditoren-buchung.brutto

**Brutto** (Spalte)

Der Rechnungsbetrag inklusive MWST mit Währung. Rechnungen in Fremdwährung liest Rebell, buchen lassen sie sich noch nicht.

## kreditoren-buchung.status

**Status** (Spalte)

- «wird gelesen»: Rebell liest die Rechnung gerade.
- «bereit zur Prüfung»: Die Maske ist vorabgefüllt, du kannst prüfen und speichern.
- «erfasst»: Rechnung und Buchungsentwurf sind angelegt. Der Link «Buchung» führt zum Entwurf bzw. zur Buchung.
- «Fehler»: Das Lesen ist gescheitert; der Grund steht in der Spalte «Hinweis».

## kreditoren-buchung.hinweis

**Hinweis** (Spalte)

Der Grund eines Fehlers oder ein Hinweis, z. B. «Lieferant nicht erkannt» oder «Fremdwährung».

## kreditoren-buchung.nochmals-lesen

**Nochmals lesen** (Link)

Startet das Lesen neu, z. B. nach einem Fehler oder nachdem der Inhaber «Rechnungen durch KI auslesen» eingeschaltet hat. Was du in der Maske schon eingegeben hast, wird dabei neu vorabgefüllt.
