---
art: seite
kennung: einstellungen-unternehmen
titel: Einstellungen
adresse: /u/$u/einstellungen
menu: Einstellungen › Unternehmen
bausteine: [rahmen]
stand: Sprint 16
---

# Einstellungen des Unternehmens

Hier stehen die Stammdaten des Unternehmens: alle Angaben zum Unternehmen aus der Registrierung (Name, Rechtsform, Adresse), dazu UID, MWST-Nummer und MWST-Methode. Ändern darf sie nur der Inhaber. Deine persönlichen Angaben (Vorname, Name, E-Mail-Adresse) findest du oben rechts unter deinem Namen im «Profil».

## einstellungen-unternehmen.name

**Unternehmen** (Feld)

Der Name des Unternehmens, wie er in der Kopfzeile und auf Berichten erscheint. Höchstens 200 Zeichen.

## einstellungen-unternehmen.rechtsform

**Rechtsform** (Auswahl)

Einzelfirma, GmbH, AG oder Andere. Du kannst die Rechtsform jederzeit ändern, auch wenn schon gebucht ist. An deinem Kontenplan ändert sich dabei nichts; brauchst du andere Konten, passt du den Kontenplan selbst an. Die Bilanz richtet sich nach der gewählten Rechtsform.

## einstellungen-unternehmen.strasse

**Strasse** (Feld)

Strasse der Adresse des Unternehmens, ohne Hausnummer. Höchstens 200 Zeichen.

## einstellungen-unternehmen.strasse-nr

**Strasse Nr.** (Feld)

Hausnummer, zum Beispiel 12a. Höchstens 20 Zeichen.

## einstellungen-unternehmen.plz

**PLZ** (Feld)

Postleitzahl. In der Schweiz vier Ziffern, im Ausland bis zu 12 Zeichen.

## einstellungen-unternehmen.ort

**Ort** (Feld)

Ort der Adresse. Höchstens 100 Zeichen.

## einstellungen-unternehmen.land

**Land** (Auswahl)

Land der Adresse. Die Schweiz und die Nachbarländer stehen zuoberst, die übrigen Länder folgen nach dem Alphabet.

## einstellungen-unternehmen.uid

**UID** (Feld)

Die Unternehmens-Identifikationsnummer in der Form CHE-123.456.789. Du findest sie im Handelsregisterauszug oder im UID-Register des Bundes. Freiwillig.

## einstellungen-unternehmen.mwst-nummer

**MWST-Nummer** (Feld)

Die Mehrwertsteuernummer in der Form CHE-123.456.789 MWST. Sie entspricht der UID mit dem Zusatz «MWST». Nur ausfüllen, wenn das Unternehmen mehrwertsteuerpflichtig ist.

## einstellungen-unternehmen.mwst-methode

**MWST-Methode** (Auswahl)

Wie das Unternehmen die Mehrwertsteuer abrechnet: nicht MWST-pflichtig, effektive Methode (MWST auf dem Umsatz abzüglich Vorsteuer) oder Saldosteuersatz (fester Branchensatz, mit Bewilligung der Eidgenössischen Steuerverwaltung). Die Methode lässt sich nur wechseln, solange nichts mit MWST gebucht ist.

## einstellungen-unternehmen.kostenstellen

**Kostenstellen aktivieren** (Kästchen)

Angehakt: Beim Buchen gilt, was im Kontenplan je Konto unter «Kostenstelle» steht (Pflicht, Nicht erlaubt, Optional). Beim Anhaken setzt Rebell alle Konten der Erfolgsrechnung (Aufwand, Ertrag) auf «Pflicht» und alle Bilanzkonten auf «Nicht erlaubt»; gesperrte Konten bleiben, wie sie sind. Danach passt du einzelne Konten im Kontenplan an. Mit Haken erscheint im Menu «Stammdaten › Kostenstellen»; dort legst du die Kostenstellen an. Hat das Unternehmen noch keine Kostenstelle, zeigt Rebell nach dem Speichern einen Hinweis mit dem Link dorthin. Ohne Haken gibt es keine Kostenstellen: Der Menupunkt, die Spalte «Kostenstelle» im Kontenplan und das Feld beim Erfassen sind ausgeblendet, und eine Buchung mit Kostenstelle ist nicht erlaubt.

## einstellungen-unternehmen.debitoren

**Debitoren aktivieren** (Kästchen)

Angehakt: Im Menu links erscheint der Bereich «Debitoren», und jeder Kunde erhält ein Sammelkonto Debitoren (ohne Angabe das Standard-Sammelkonto). Ohne Haken ist der Bereich ausgeblendet, Kunden brauchen kein Sammelkonto, und eine Buchung auf ein Sammelkonto Debitoren ist nicht erlaubt. Anhaken kannst du erst, wenn im Kontenplan mindestens ein Sammelkonto Debitoren definiert ist.

## einstellungen-unternehmen.kreditoren

**Kreditoren aktivieren** (Kästchen)

Angehakt: Im Menu links erscheint der Bereich «Kreditoren», und jeder Lieferant erhält ein Sammelkonto Kreditoren (ohne Angabe das Standard-Sammelkonto). Ohne Haken ist der Bereich ausgeblendet, Lieferanten brauchen kein Sammelkonto, und eine Buchung auf ein Sammelkonto Kreditoren ist nicht erlaubt. Anhaken kannst du erst, wenn im Kontenplan mindestens ein Sammelkonto Kreditoren definiert ist.

## einstellungen-unternehmen.ki-auslesen

**Rechnungen durch KI auslesen** (Kästchen)

Angehakt: Rebell liest hochgeladene Lieferantenrechnungen mit KI aus (Lieferant, Rechnungsnummer, Beträge, Positionen) und füllt die Maske vor. Dafür geht jedes hochgeladene PDF an die Anthropic API in den USA. Ohne Haken verlässt keine Rechnung Rebell; gelesen wird dann nur der QR-Code der QR-Rechnung, und du erfasst den Rest von Hand. Nur der Inhaber kann das Kästchen ändern. Die Vorgabe ist aus.

## einstellungen-unternehmen.speichern

**Speichern** (Schaltfläche)

Speichert die Änderungen. «Gespeichert.» bestätigt es.
