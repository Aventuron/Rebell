---
art: seite
kennung: stammdaten-geschaeftspartner
titel: Geschäftspartner
adresse: /u/$u/geschaeftspartner
menu: Stammdaten › Geschäftspartner
bausteine: [rahmen]
stand: Sprint 13
---

# Geschäftspartner

Hier pflegst du die Kunden und Lieferanten deines Unternehmens in einer Liste. Ein Geschäftspartner kann Kunde, Lieferant oder beides sein. Pflegen dürfen Inhaber und Buchhalter. Wer nur lesen darf, sieht die Liste und die Angaben, aber keine Schaltflächen.

Ein Klick auf eine Zeile öffnet den Geschäftspartner zum Bearbeiten. Mit dem Kästchen vor der Zeile wählst du Partner aus; «Sperren» und «Aktivieren» über der Tabelle wirken auf alle ausgewählten Partner. Was bei einem Partner nicht geht, überspringt Rebell und nennt dir den Grund.

Diese Regeln gelten immer:

- **Partnernummer:** Rebell vergibt die Nummer beim Anlegen, fortlaufend ab 1001. Du kannst sie weder wählen noch ändern.
- **Sperren statt löschen:** Einen Geschäftspartner kannst du nicht löschen, nur sperren. Ein gesperrter Partner lässt sich nicht ändern und in keiner neuen Buchung verwenden, aber jederzeit wieder aktivieren. Bestehende Buchungen bleiben, wie sie sind.
- **Bebucht:** Sobald eine Buchung einen Partner nennt, auch ein Entwurf oder eine stornierte Buchung, gilt er als bebucht. Dann kannst du ihm die Rolle Kunde bzw. Lieferant nicht mehr wegnehmen.
- **Je Unternehmen:** Jeder Partner gehört zu genau einem Unternehmen. Dieselbe UID kann im Unternehmen nur ein Partner tragen.
- **Bankverbindungen:** Eine erfasste Bankverbindung lässt sich nicht mehr ändern. Eine IBAN erfasst nur eine angemeldete Person, nicht Claude und kein API-Schlüssel.

## stammdaten-geschaeftspartner.suche

**Suche** (Feld)

Tippe eine Nummer oder einen Teil von Name, Ort, UID oder E-Mail. Die Tabelle zeigt nur noch die passenden Geschäftspartner.

## stammdaten-geschaeftspartner.von

**Partner von** (Feld)

Die erste Partnernummer des Bereichs, den du auswählen willst, z. B. «1001». Zusammen mit «bis» und «Bereich auswählen».

## stammdaten-geschaeftspartner.bis

**bis** (Feld)

Die letzte Partnernummer des Bereichs, z. B. «1020». Beide Grenzen gehören dazu.

## stammdaten-geschaeftspartner.bereich-auswaehlen

**Bereich auswählen** (Schaltfläche)

Hakt alle angezeigten Geschäftspartner von «Partner von» bis «bis» an. Was Suche und Filter ausblenden, bleibt unberührt; bereits Angehaktes bleibt angehakt. Danach wählst du «Sperren» oder «Aktivieren».

## stammdaten-geschaeftspartner.rolle-filter

**Rolle** (Auswahl)

Zeigt alle Geschäftspartner, nur die Kunden oder nur die Lieferanten. Wer beides ist, erscheint bei beiden.

## stammdaten-geschaeftspartner.status-filter

**Status** (Auswahl)

Zeigt alle, nur die aktiven oder nur die gesperrten Geschäftspartner.

## stammdaten-geschaeftspartner.anlegen

**Geschäftspartner anlegen** (Schaltfläche)

Öffnet ein Fenster für einen neuen Geschäftspartner. Die Nummer vergibt Rebell beim Anlegen.

## stammdaten-geschaeftspartner.sperren

**Sperren** (Schaltfläche)

Sperrt alle ausgewählten Geschäftspartner sofort. Ein gesperrter Partner lässt sich nicht ändern und in keiner neuen Buchung verwenden. Bereits gesperrte werden übersprungen.

## stammdaten-geschaeftspartner.aktivieren

**Aktivieren** (Schaltfläche)

Hebt die Sperre aller ausgewählten Geschäftspartner auf. Bereits aktive werden übersprungen.

## stammdaten-geschaeftspartner.auswahlstand

**N Geschäftspartner ausgewählt** (Anzeige)

Zeigt, wie viele Geschäftspartner angehakt sind. Ohne Auswahl sind «Sperren» und «Aktivieren» grau.

## stammdaten-geschaeftspartner.meldung

**Ergebnis der Aktion** (Anzeige)

Nach einer Aktion steht hier, was erledigt ist, und darunter je übersprungenen Partner der Grund.

## stammdaten-geschaeftspartner.spalte-wahl

**Kästchen** (Spalte)

Hakt den Geschäftspartner für «Sperren» und «Aktivieren» an. Das Kästchen im Tabellenkopf hakt alle angezeigten Partner an oder ab.

## stammdaten-geschaeftspartner.spalte-nummer

**Nummer** (Spalte)

Die Partnernummer. Rebell vergibt sie fortlaufend; sie ändert sich nie.

## stammdaten-geschaeftspartner.spalte-name

**Name** (Spalte)

Bei Firmen der Firmenname, bei Privatpersonen «Name Vorname».

## stammdaten-geschaeftspartner.spalte-ort

**Ort** (Spalte)

Der Ort aus der Adresse.

## stammdaten-geschaeftspartner.spalte-rolle

**Rolle** (Spalte)

«Kunde», «Lieferant» oder beides.

## stammdaten-geschaeftspartner.spalte-uid

**UID** (Spalte)

Die Unternehmens-Identifikationsnummer, falls erfasst.

## stammdaten-geschaeftspartner.spalte-kennzeichen

**Kennzeichen** (Spalte)

«bebucht»: Eine Buchung nennt diesen Partner. Die Rolle Kunde bzw. Lieferant lässt sich dann nicht mehr wegnehmen.

## stammdaten-geschaeftspartner.spalte-status

**Status** (Spalte)

«Aktiv» oder «Gesperrt».

## stammdaten-geschaeftspartner.nummer

**Nummer** (Feld)

Die Partnernummer. Das Feld ist immer grau: Rebell vergibt die Nummer beim Anlegen.

## stammdaten-geschaeftspartner.art

**Art** (Auswahl)

«Firma» oder «Privatperson». Bei einer Privatperson erscheinen Anrede und Vorname. Die Art lässt sich später ändern.

## stammdaten-geschaeftspartner.anrede

**Anrede** (Auswahl)

Nur bei Privatpersonen: «Frau», «Herr» oder keine. Freiwillig.

## stammdaten-geschaeftspartner.vorname

**Vorname** (Feld)

Nur bei Privatpersonen. Freiwillig.

## stammdaten-geschaeftspartner.name

**Name** (Feld)

Bei einer Firma der Firmenname, bei einer Privatperson der Nachname. Das einzige Pflichtfeld.

## stammdaten-geschaeftspartner.zusatz

**Zusatz** (Feld)

Zweite Adresszeile, z. B. «Abteilung Buchhaltung» oder «c/o».

## stammdaten-geschaeftspartner.sprache

**Sprache** (Auswahl)

Die Sprache, in der der Partner Dokumente erhält: Deutsch, Französisch, Italienisch oder Englisch.

## stammdaten-geschaeftspartner.strasse

**Strasse** (Feld)

Die Strasse ohne Hausnummer.

## stammdaten-geschaeftspartner.hausnummer

**Nr.** (Feld)

Die Hausnummer, z. B. «12a».

## stammdaten-geschaeftspartner.plz

**PLZ** (Feld)

Die Postleitzahl. In der Schweiz und in Liechtenstein vier Ziffern.

## stammdaten-geschaeftspartner.ort

**Ort** (Feld)

Der Ort.

## stammdaten-geschaeftspartner.land

**Land** (Auswahl)

Das Land der Adresse. Vorgegeben ist die Schweiz.

## stammdaten-geschaeftspartner.email

**E-Mail** (Feld)

Die allgemeine E-Mail-Adresse des Partners. Persönliche Adressen gehören zu den Kontaktpersonen.

## stammdaten-geschaeftspartner.telefon

**Telefon** (Feld)

Die allgemeine Telefonnummer des Partners.

## stammdaten-geschaeftspartner.website

**Website** (Feld)

Die Adresse der Website.

## stammdaten-geschaeftspartner.uid

**UID** (Feld)

Die Unternehmens-Identifikationsnummer im Format «CHE-123.456.789». Rebell prüft die Prüfziffer. Dieselbe UID kann im Unternehmen nur ein Partner tragen.

## stammdaten-geschaeftspartner.mwst-nummer

**MWST-Nummer** (Feld)

Die MWST-Nummer des Partners, falls er eine hat.

## stammdaten-geschaeftspartner.kunde

**Kunde** (Kästchen)

Der Partner ist Kunde: Darunter erscheinen Sammelkonto, Zahlungsbedingung und Mahnsperre. Ein Partner ist Kunde, Lieferant oder beides.

## stammdaten-geschaeftspartner.lieferant

**Lieferant** (Kästchen)

Der Partner ist Lieferant: Darunter erscheinen Sammelkonto und Zahlungsbedingung.

## stammdaten-geschaeftspartner.sammelkonto-kunde

**Sammelkonto Debitoren** (Auswahl)

Das Konto, auf dem die Forderungen an diesen Kunden stehen. Vorgegeben ist das Standard-Sammelkonto. Das Feld erscheint nur, wenn das Unternehmen die Debitoren aktiviert hat.

## stammdaten-geschaeftspartner.sammelkonto-lieferant

**Sammelkonto Kreditoren** (Auswahl)

Das Konto, auf dem die Verbindlichkeiten gegenüber diesem Lieferanten stehen. Vorgegeben ist das Standard-Sammelkonto. Das Feld erscheint nur, wenn das Unternehmen die Kreditoren aktiviert hat.

## stammdaten-geschaeftspartner.zahlungsbedingung-kunde

**Zahlungsbedingung als Kunde** (Auswahl)

Die Zahlungsfrist, die du diesem Kunden gewährst. Zur Auswahl stehen die aktiven Zahlungsbedingungen des Unternehmens.

## stammdaten-geschaeftspartner.zahlungsbedingung-lieferant

**Zahlungsbedingung als Lieferant** (Auswahl)

Die Zahlungsfrist, die dieser Lieferant dir gewährt.

## stammdaten-geschaeftspartner.mahnsperre

**Mahnsperre** (Kästchen)

Angehakt: Dieser Kunde wird nicht gemahnt.

## stammdaten-geschaeftspartner.kontaktpersonen

**Kontaktpersonen** (Tabelle)

Die Ansprechpersonen beim Partner mit Funktion, E-Mail und Telefon. Ein Klick auf den Namen öffnet die Kontaktperson zum Bearbeiten. Die Tabelle erscheint, sobald der Partner angelegt ist.

## stammdaten-geschaeftspartner.kontaktperson-hinzufuegen

**Kontaktperson hinzufügen** (Schaltfläche)

Öffnet ein Fenster für eine neue Kontaktperson. Pflicht ist nur der Name.

## stammdaten-geschaeftspartner.kontaktperson-entfernen

**Entfernen** (Schaltfläche)

Entfernt die Kontaktperson sofort. Das Änderungsprotokoll hält es fest.

## stammdaten-geschaeftspartner.bankverbindungen

**Bankverbindungen** (Tabelle)

Alle erfassten IBAN des Partners mit «Gültig ab», der Person, die sie erfasst hat, und dem Stand: «Gültig» ist die aktuelle, «Künftig» gilt erst ab ihrem Datum, «abgelöst» wurde durch eine neuere ersetzt.

## stammdaten-geschaeftspartner.bankverbindung-erfassen

**Bankverbindung erfassen** (Schaltfläche)

Öffnet ein Fenster für eine neue IBAN. Bestehende Bankverbindungen bleiben erhalten; die neue löst sie ab ihrem Datum ab.

## stammdaten-geschaeftspartner.iban

**IBAN** (Feld im Fenster «Bankverbindung erfassen»)

Die IBAN des Partners. Rebell prüft Länge und Prüfziffer. Prüfe eine neue IBAN beim Partner nach, bevor du sie erfasst: Geänderte Bankverbindungen sind ein häufiger Betrugsweg.

## stammdaten-geschaeftspartner.gueltig-ab

**Gültig ab** (Feld im Fenster «Bankverbindung erfassen»)

Der Tag, ab dem die IBAN gilt. Vorgegeben ist heute.

## stammdaten-geschaeftspartner.bemerkung

**Bemerkung** (Feld)

Freier Text zum Partner, nur für dich und dein Team.

## stammdaten-geschaeftspartner.speichern

**Anlegen, Speichern, Aktivieren** (Schaltfläche)

Legt den neuen Geschäftspartner an oder speichert die Änderungen. Nach dem Anlegen bleibt der Partner offen, damit du Kontaktpersonen und eine Bankverbindung ergänzen kannst. Bei einem gesperrten Partner sind die Felder grau, und die Schaltfläche heisst «Aktivieren»: Sie hebt die Sperre auf.

## stammdaten-geschaeftspartner.trotzdem-anlegen

**Trotzdem anlegen** (Schaltfläche in der Rückfrage)

Rebell hat einen Partner mit gleichem Namen und Ort gefunden und zeigt ihn dir. «Trotzdem anlegen» speichert deinen Partner als weiteren; «Abbrechen» bringt dich zurück ins Fenster.
