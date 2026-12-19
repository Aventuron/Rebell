---
art: seite
kennung: kreditoren-rechnung
titel: Rechnung prüfen
adresse: /u/$u/kreditoren/rechnungen/$r
bausteine: [rahmen]
stand: Sprint 16
---

# Rechnung prüfen

Links steht die Maske mit den gelesenen Werten, rechts die Rechnung als PDF. Du prüfst, ergänzst das Gegenkonto und speicherst. Daraus entstehen die Rechnung und ein Buchungsentwurf: Aufwand und Vorsteuer an das Sammelkonto Kreditoren des Lieferanten, bei einer Gutschrift umgekehrt. Gebucht ist der Entwurf erst, wenn du ihn freigibst.

So arbeitest du auf der Seite: Lies zuerst den Abgleich und die Hinweise oben. Gehe dann die Felder durch. Klickst du in ein Feld, markiert Rebell die Stelle auf der Rechnung, von der der Wert stammt. Neben jedem gelesenen Feld steht die Confidence. Was du in der Maske änderst, überschreibt die gelesenen Werte nicht; sie bleiben unter «Alle gelesenen Werte» sichtbar.

Speichern geht auch mit Warnungen. Abgelehnt wird nur: fehlender Lieferant, fehlende Rechnungsnummer oder fehlendes Datum, unvollständige Zeilen, eine Rechnungsnummer, die bei diesem Lieferanten schon erfasst ist, und Fremdwährung.

## kreditoren-rechnung.abgleich

**Abgleich mit den Stammdaten** (Bereich)

Sagt, ob und woran Rebell den Lieferanten erkannt hat: an UID oder MWST-Nummer, sonst an der IBAN, sonst an Name und PLZ. Passen mehrere Lieferanten, wählst du einen aus. Ist keiner gefunden, legst du ihn mit «Lieferant anlegen …» an. Der Bereich sagt auch, ob die IBAN der Rechnung zu diesem Lieferanten gehört.

## kreditoren-rechnung.hinweise

**Hinweise** (Bereich)

Warnungen, die du prüfen solltest, die das Speichern aber nicht verhindern: UID oder MWST-Nummer weicht von den Stammdaten ab, Zahlungsbedingung weicht ab, der QR-Code widerspricht einem gelesenen Wert (dann gilt der QR-Code), die Rechnung ist nicht an dein Unternehmen adressiert, die MWST-Nummer fehlt, einzelne Felder konnten nicht gelesen werden.

## kreditoren-rechnung.lieferant-anlegen

**Lieferant anlegen …** (Schaltfläche)

Öffnet ein Fenster mit den gelesenen Angaben (Name, Adresse, UID). Du prüfst und bestätigst; erst dann entsteht der Geschäftspartner mit der Rolle Lieferant. Die IBAN der Rechnung wird nur übernommen, wenn du das Kästchen dazu ausdrücklich anhakst. Gibt es schon einen Partner mit gleichem Namen und Ort, zeigt Rebell ihn und legt erst nach «Trotzdem anlegen» an.

## kreditoren-rechnung.bankverbindung

**Neue Bankverbindung erfassen …** (Schaltfläche)

Erscheint, wenn die IBAN der Rechnung beim Lieferanten nicht erfasst ist. Eine geänderte IBAN ist ein häufiges Betrugsmuster: Frage beim Lieferanten über einen Weg nach, den du schon kennst, nicht über die Angaben auf dieser Rechnung. Übernommen wird die IBAN erst mit deinem Haken. Eine bestehende Bankverbindung wird nie überschrieben.

## kreditoren-rechnung.stammdaten

**Stammdaten aktualisieren** (Bereich)

Erscheint, wenn der Lieferant sicher erkannt ist, Name oder Adresse auf der Rechnung aber anders lauten als in den Stammdaten. Je Feld siehst du den Wert der Rechnung und den der Stammdaten und hakst an, was du übernehmen willst. «Stammdaten belassen» lässt alles, wie es ist. Rebell ändert Stammdaten nie von selbst.

## kreditoren-rechnung.confidence

**Tief, Mittel, Hoch, Sehr hoch** (Anzeige)

Wie sicher der gelesene Wert ist. «Hoch» und «Mittel» sind die Einschätzung des Atomic-Agents. «Sehr hoch» vergibt nur Rebell, wenn eine Prüfung den Wert bestätigt: die Prüfziffer von IBAN oder UID, der QR-Code, die Summe (Netto plus MWST gleich Brutto) oder deine Stammdaten. «Tief» heisst, dass eine Prüfung widersprochen hat oder der Agent unsicher war: Sieh dort genau hin.

## kreditoren-rechnung.qr

**QR** (Anzeige)

Der Wert steht im QR-Code der QR-Rechnung. Rebell liest den QR-Code per Programm, ohne KI.

## kreditoren-rechnung.lieferant

**Lieferant (Kreditoren-ID)** (Auswahl)

Der Lieferant mit seiner Partnernummer. Zur Wahl stehen alle aktiven Geschäftspartner mit der Rolle Lieferant. Wählst du einen anderen, gleicht Rebell IBAN, Stammdaten und Zahlungsbedingung neu ab.

## kreditoren-rechnung.typ

**Typ** (Auswahl)

Rechnung oder Gutschrift. Bei einer Gutschrift bucht Rebell umgekehrt: Kreditoren an Aufwand und Vorsteuer. Die Beträge gibst du positiv ein.

## kreditoren-rechnung.rechnungsnummer

**Rechnungsnummer** (Feld)

Die Nummer, die der Lieferant der Rechnung gegeben hat. Dieselbe Nummer nimmt Rebell beim selben Lieferanten kein zweites Mal an; so wird keine Rechnung doppelt erfasst.

## kreditoren-rechnung.rechnungsreferenz

**Rechnungsreferenz** (Feld)

Deine eigene Referenz auf der Rechnung, z. B. Bestellnummer, Projekt oder die bestellende Person.

## kreditoren-rechnung.rechnungsdatum

**Rechnungsdatum** (Feld)

Das Datum der Rechnung, z. B. 01.12.2026. Daraus und aus der Zahlungsbedingung rechnet Rebell «Fällig am».

## kreditoren-rechnung.buchungsdatum

**Buchungsdatum** (Feld)

Das Datum der Buchung. Vorgabe ist heute. Die Periode muss offen sein.

## kreditoren-rechnung.zahlungsbedingung

**Zahlungsbedingung** (Auswahl)

Vorgabe ist die Zahlungsbedingung des Lieferanten aus den Stammdaten. Nennt die Rechnung eine Frist, wählt Rebell die dazu passende Zahlungsbedingung aus deinen Stammdaten. Weicht sie von jener des Lieferanten ab oder gibt es keine passende, warnt Rebell.

## kreditoren-rechnung.faellig

**Fällig am** (Feld)

Rechnungsdatum plus Zahlungsfrist. Nennt die Rechnung ein Datum («Zahlbar bis»), steht dieses hier. Du kannst es überschreiben.

## kreditoren-rechnung.iban

**IBAN** (Feld)

Das Konto, auf das die Rechnung zu zahlen ist. Bei einer QR-Rechnung kommt die IBAN aus dem QR-Code.

## kreditoren-rechnung.iban-referenz

**IBAN-Referenz** (Feld)

Die Zahlungsreferenz: QR-Referenz (27 Ziffern) oder Creditor Reference (beginnt mit RF). Sie wird für die spätere Zahlung gebraucht.

## kreditoren-rechnung.kopftext

**Kopftext** (Feld)

Der Text der Buchung. Rebell schlägt «Lieferant, Rechnung Nummer» vor.

## kreditoren-rechnung.rechnungsinhalt

**Rechnungsinhalt** (Anzeige)

Eine kurze Beschreibung, worum es bei der Rechnung geht. Sie hilft dir bei der Wahl des Gegenkontos.

## kreditoren-rechnung.vorschlag

**Eine Zeile je MWST-Satz / Rechnungspositionen als Zeilen** (Auswahl)

Bestimmt, wie Rebell die Kontierungszeilen vorschlägt. Vorgabe ist eine Zeile je MWST-Satz der Rechnung. Mit «Rechnungspositionen als Zeilen» wird jede gelesene Position eine Zeile, z. B. wenn die Positionen auf verschiedene Konten gehören. Der Wechsel ersetzt die Zeilen; zurück geht es jederzeit.

## kreditoren-rechnung.gegenkonto

**Gegenkonto** (Feld)

Das Aufwand- oder Anlagekonto der Zeile. Tippe Nummer oder Name. Das Gegenkonto wählst du selbst; einen Vorschlag macht Rebell noch nicht. Hat das Konto einen MWST-Code und ist das Feld «MWST-Code» noch leer, übernimmt Rebell ihn.

## kreditoren-rechnung.positionstext

**Positionstext** (Feld)

Text der Zeile. Leer gilt der Kopftext.

## kreditoren-rechnung.netto

**Netto** (Feld)

Betrag ohne MWST. Gibst du Netto ein, rechnet Rebell MWST und Brutto.

## kreditoren-rechnung.mwst-code

**MWST-Code** (Feld)

Der Vorsteuer-Code der Zeile. Rebell schlägt ihn vor, wenn zum Satz der Rechnung genau ein Vorsteuer-Code passt. Passen mehrere, bleibt das Feld leer, bis du das Gegenkonto oder den Code wählst. Ohne Code hat die Zeile keine Steuer.

## kreditoren-rechnung.mwst

**MWST** (Feld)

Der Steuerbetrag der Zeile. Rebell rechnet ihn; du kannst ihn auf den Betrag der Rechnung setzen, wenn er um Rappen abweicht. Brutto folgt.

## kreditoren-rechnung.brutto

**Brutto** (Feld)

Betrag inklusive MWST. Gibst du Brutto ein, rechnet Rebell Netto und MWST.

## kreditoren-rechnung.kostenstelle

**Kostenstelle** (Feld)

Erscheint, wenn dein Unternehmen Kostenstellen führt. Ob sie Pflicht ist, bestimmt das Gegenkonto.

## kreditoren-rechnung.zeile-hinzufuegen

**Zeile hinzufügen** (Schaltfläche)

Fügt eine leere Kontierungszeile an, z. B. um einen Betrag auf zwei Konten zu teilen. «×» entfernt eine Zeile.

## kreditoren-rechnung.summe

**Zeilen brutto · Rechnung brutto** (Anzeige)

Vergleicht die Summe deiner Zeilen mit dem Betrag der Rechnung. «weicht ab» ist eine Warnung: Bei Positionen als Zeilen können Rappen abweichen, weil die Steuer je Zeile gerechnet wird. Passe dann den MWST-Betrag einer Zeile an.

## kreditoren-rechnung.positionen

**Gelesene Rechnungspositionen** (Bereich)

Alle Positionen der Rechnung, wie Rebell sie gelesen hat: Artikelnummer, Bezeichnung, Anzahl, Einheit, Preise, MWST-Satz und Beträge.

## kreditoren-rechnung.alle-werte

**Alle gelesenen Werte** (Schaltfläche)

Zeigt jeden gelesenen Wert mit Quelle (Atomic-Agent, QR-Code oder gerechnet), Confidence, Grund und Fundstelle, auch die Werte, die die Maske nicht braucht (z. B. BIC). Ein Klick auf eine Zeile markiert die Stelle auf der Rechnung.

## kreditoren-rechnung.zwischenspeichern

**Zwischenspeichern** (Schaltfläche)

Speichert die Maske, ohne die Rechnung zu erfassen. Sie bleibt «bereit zur Prüfung».

## kreditoren-rechnung.speichern

**Als Entwurf speichern** (Schaltfläche)

Legt die Rechnung und den Buchungsentwurf an und öffnet ihn. Die Rechnung steht danach als «erfasst» in der Liste und lässt sich hier nicht mehr ändern. Löschst du den Entwurf, ist die Rechnung wieder «bereit zur Prüfung».

## kreditoren-rechnung.nochmals-lesen

**Nochmals lesen** (Schaltfläche)

Liest die Rechnung neu und füllt die Maske neu vor.

## kreditoren-rechnung.verwerfen

**Verwerfen** (Schaltfläche)

Nimmt die Rechnung aus der Eingangsliste, z. B. wenn sie doppelt oder gar keine Rechnung ist. Das PDF bleibt im Belegarchiv.

## kreditoren-rechnung.pdf

**Rechnung als PDF** (Bereich)

Zeigt die Rechnung. Mit «−» und «+» änderst du die Grösse, bei mehreren Seiten blätterst du. Die farbige Markierung zeigt die Fundstelle des gewählten Feldes; darunter steht, welcher Agent den Wert gelesen hat und warum die Confidence so ist. Bei einem gescannten PDF ohne Text kann Rebell die Stelle nicht markieren und nennt Seite und Wortlaut.
