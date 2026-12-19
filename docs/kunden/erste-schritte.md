# Rebell: Erste Schritte

Stand Sprint 3 (Dezember 2026). Rebell ist eine Schweizer Buchhaltung, die du über Claude (oder andere KI-Assistenten), über die API oder über die Web-Oberfläche bedienst. Diese Anleitung beschreibt, was heute schon geht.

## 1. Registrieren

1. Öffne die Web-Oberfläche deiner Umgebung, z. B. `https://test.rebell.alpaca-consulting.ch`, und klicke auf «Registrieren».
2. Gib Vorname, Name, E-Mail-Adresse, ein Passwort mit mindestens 12 Zeichen und dein Unternehmen mit Rechtsform und Adresse ein.
3. Du bekommst eine E-Mail mit einem Link. Öffne ihn innert 24 Stunden; damit ist deine E-Mail-Adresse bestätigt. Keine E-Mail erhalten? Schau im Spam-Ordner nach oder lass sie dir auf der Seite nochmals senden.
4. Wir prüfen deine Registrierung. Sobald sie genehmigt ist, bekommst du eine E-Mail und kannst dich anmelden. Vorher sagt dir die Anmeldeseite, was noch fehlt («E-Mail noch nicht bestätigt» oder «Wartet auf Genehmigung»).
5. Beim ersten Anmelden wählst du den Kontenplan (schlank oder vollständig), die Mehrwertsteuer-Methode und den Beginn des ersten Geschäftsjahrs.

Abgelehnte und nie bestätigte Registrierungen löschen wir nach 30 Tagen.

### Passwort vergessen

Klicke auf der Anmeldeseite auf «Passwort vergessen?» und gib deine E-Mail-Adresse an. Du bekommst einen Link, der eine Stunde und nur einmal gilt. Dort setzt du ein neues Passwort mit mindestens 12 Zeichen. Danach bist du auf allen Geräten abgemeldet und meldest dich mit dem neuen Passwort an. Die Zwei-Faktor-Anmeldung bleibt eingeschaltet.

### Angaben zum Unternehmen und zu dir ändern

Alles, was du bei der Registrierung angegeben hast, kannst du später ändern:

- **Unternehmen:** Im Menu links unter «Einstellungen › Unternehmen» stehen Name, Rechtsform und Adresse des Unternehmens, dazu UID, MWST-Nummer und MWST-Methode. Ändern kann sie der Inhaber des Unternehmens. Mit drei Kästchen schaltest du ein, was du brauchst: «Kostenstellen aktivieren», «Debitoren aktivieren» und «Kreditoren aktivieren». Ein neues Unternehmen startet ohne. Die Bereiche «Debitoren» und «Kreditoren» erscheinen im Menu links erst, wenn sie aktiviert sind; vorher kannst du auch nicht auf ihre Sammelkonten buchen. Aktivieren kannst du ein Nebenbuch, sobald im Kontenplan mindestens ein Sammelkonto der Art definiert ist. Ohne aktivierte Kostenstellen gibt es beim Buchen keine Kostenstelle, und die Spalte «Kostenstelle» im Kontenplan ist ausgeblendet. Beim Aktivieren setzt Rebell Aufwand und Ertrag auf «Pflicht» und die Bilanzkonten auf «Nicht erlaubt». Wenn du aus Banana übernimmst und Salden auf Debitoren oder Kreditoren hast, aktiviere die Nebenbücher vorher. Die Rechtsform kannst du jederzeit wechseln; an deinem Kontenplan ändert sich dabei nichts. Die MWST-Methode lässt sich nur wechseln, solange nichts mit MWST gebucht ist.
- **Vorname und Name:** Oben rechts unter deinem Namen im «Profil».
- **E-Mail-Adresse:** Ebenfalls im «Profil». Gib die neue Adresse und dein aktuelles Passwort ein. Wir senden einen Link an die neue Adresse; er gilt 24 Stunden und nur einmal. Erst wenn du ihn öffnest, gilt die neue Adresse, auch für die Anmeldung. Bis dahin meldest du dich mit der bisherigen Adresse an. Jede Adresse gibt es bei Rebell nur einmal; ist sie schon vergeben, meldet die Seite das.

### Ansicht und Dichte wählen

Rebell gibt es in zwei Ansichten: «Hell» und «Retro» (weisse Schrift auf blauem Grund, wie an einem alten Bildschirm). Dazu wählst du die Dichte: «Übersichtlich» mit mehr Luft oder «Kompakt» mit mehr Zeilen auf dem Bildschirm. Beides stellst du oben rechts unter deinem Namen ein oder auf der Seite «Profil». Ohne eigene Wahl richtet sich Rebell nach deinem Gerät: Ein Gerät im hellen Modus zeigt Hell, eines im dunklen Modus zeigt Retro. Deine Wahl gilt nur für dich, auf jedem Gerät und in allen deinen Unternehmen.

In der Ansicht Retro steht unten eine Leiste mit Kurzbefehlen: F2 Buchen, F4 Journal, F8 Bilanz und, für den Inhaber, F9 Kontenplan. Du kannst die Taste drücken oder darauf klicken.

Auf dem Tablet ist das Menu links eingeklappt. Du öffnest es mit dem Knopf «Menu» oben links.

Eine Sitzung gilt 12 Stunden. Zwei-Faktor mit einer Authenticator-App schaltest du in der Web-Oberfläche unter «Sicherheit» ein (Passwort bestätigen, QR-Code scannen, Code eingeben). Bewahre die Ersatzcodes sicher auf.

## 2. Claude mit Rebell verbinden

1. In Claude unter Einstellungen → Konnektoren → «Benutzerdefinierten Konnektor hinzufügen».
2. Name z. B. «Rebell», URL `https://<deine Umgebung>/mcp`. Anmeldemethode OAuth; Client-ID und Secret leer lassen.
3. Claude öffnet die Rebell-Anmeldung. Melde dich an und erlaube den Zugriff.
4. In einem Chat den Konnektor einschalten und loslegen, z. B. «Zeig mir den Saldo der Bank» oder «Erfasse eine Buchung: Software-Abo 49 CHF, bezahlt über die Bank».

Claude arbeitet immer mit deinen Rechten: es sieht nur die Unternehmen, für die du eine Rolle hast, und kann nur, was deine Rolle erlaubt. Erlaubst du nur «lesen», kann Claude nichts erfassen.

### Was Claude heute kann

| Werkzeug | Zweck |
|---|---|
| Unternehmen auflisten | Deine Unternehmen mit ID |
| Konto abfragen | Saldo eines Kontos (Soll, Haben, Saldo) oder der ganze Kontenplan |
| Buchungen auflisten | Buchungen nach Status und Zeitraum |
| Protokoll einer Buchung | Wer hat wann was geändert |
| Buchung erfassen | Neue Buchung, immer als **Entwurf** |
| Buchung stornieren | Gegenbuchung zu einer gebuchten Buchung (nur auf deinen ausdrücklichen Wunsch) |
| Kostenstellen auflisten, anlegen, ändern, sperren, aktivieren, löschen, mehrere auf einmal | Kostenstellen des Unternehmens mit Gültigkeit (Pflege nur als Inhaber) |
| Zahlungsbedingungen auflisten, Zahlungsbedingung anlegen | Zahlungsfrist, Skonto (bis zwei Stufen) und Raten |
| Geschäftspartner suchen, anlegen, ändern, mehrere auf einmal ändern | Kunden und Lieferanten mit Partnernummer, Adresse, Kontaktangaben, Kontaktpersonen und UID (sperren, aktivieren und eine IBAN erfassen kann nur ein Mensch in Rebell) |
| Lieferantenrechnung hochladen, auflisten, abrufen, erfassen, verwerfen | Rechnungen von Lieferanten als PDF einlesen und als Buchungsentwurf erfassen, z. B. «Lies diese Rechnung ein und zeig mir, was du gefunden hast» |
| Belege auflisten, Beleg archivieren, Beleg verknüpfen | Belege (PDF, Foto) unveränderbar archivieren und mit Buchungen verknüpfen |
| Archiv prüfen | Prüft, ob am Archiv etwas verändert wurde |
| Bericht abrufen | Bilanz, Erfolgsrechnung, Saldenliste oder Kontoauszug, z. B. «Wie sieht die Bilanz per 31.12. aus?» oder «Zeig mir alle Buchungen auf dem Bankkonto im März» |
| Banana-Export prüfen, Kontenplan und Saldovorträge übernehmen | Wechsel von Banana: Claude zeigt dir die Rückfragen; übernommen wird erst nach deiner Bestätigung |

## 3. Web-Oberfläche

Öffne die Adresse deiner Umgebung (z. B. `https://test.rebell.alpaca-consulting.ch`) und melde dich mit demselben Konto an wie in Claude.

- **Buchung erfassen einfach** (Menu «Hauptbuch», nur mit der Tastatur): Datum, Tab, Text, Tab, Soll-Konto, Tab, Haben-Konto, Tab, Betrag, Enter. Es entsteht ein Entwurf. Das Datum bleibt für die nächste Buchung stehen, der Cursor springt zurück in den Text. Datum kurz tippen geht auch: «3.12.» oder nur «3».
- **Buchung erfassen erweitert** (Menu «Hauptbuch»): eine Buchung mit beliebig vielen Zeilen, z. B. eine Rechnung mit mehreren Aufwandkonten. Oben Datum und Text, je Zeile Konto, Soll oder Haben, Betrag, MWST-Code, Steuer, Kostenstelle und ein freiwilliger Text. Rebell zeigt laufend die Summen und die Differenz. «Als Entwurf speichern» geht erst, wenn Soll und Haben gleich sind; was noch fehlt, steht neben der Schaltfläche.
- **Journal**: zeigt die Buchungen. Erfasst wird im Journal nicht mehr, sondern über die beiden Menupunkte oben.
- **Freigeben**: Entwürfe (auch die aus Claude, markiert mit «aus Claude») gibst du in der Liste mit einem Klick auf «Freigeben» frei. Danach haben sie eine Belegnummer.
- **Ändern**: Klick auf den Text öffnet die Buchung, immer in der Maske «Buchung erfassen erweitert». Entwürfe kannst du dort ändern, um Zeilen ergänzen, freigeben oder löschen. Gebuchtes und Storniertes zeigt die Maske nur an.
- **Kostenstelle**: Im Kontenplan stellst du je Konto ein, ob eine Kostenstelle «Pflicht», «Nicht erlaubt» oder «Optional» ist. Rebell schlägt «Nicht erlaubt» für Bilanzkonten und «Pflicht» für Aufwand und Ertrag vor. Das gilt, sobald du unter «Einstellungen › Unternehmen» die Kostenstellen aktiviert hast: Verlangt ein Konto eine Kostenstelle (z. B. Mietaufwand), gib sie im Feld «Kostenstelle» an. Ohne sie lässt sich die Buchung nicht freigeben.
- **Belegdatum und Steuerdatum**: Neben dem Buchungsdatum hat jede Buchung ein Belegdatum (z. B. das Rechnungsdatum) und ein Steuerdatum. Beide sind gleich dem Buchungsdatum, solange du nichts anderes angibst (heute über die API und Claude). Die Periode richtet sich nach dem Buchungsdatum; das Steuerdatum bestimmt bei vereinbartem Entgelt, in welche MWST-Abrechnung die Buchung gehört.
- **MWST je Konto**: Im Kontenplan stellst du je Konto ein, ob MWST «Ja», «Nein» oder «Optional» gilt. Bei «Ja» lässt sich eine Buchung auf dem Konto nur mit MWST-Code freigeben, bei «Nein» nur ohne (nur bei Unternehmen mit MWST). Beide Erfassungsmasken prüfen das schon bei der Eingabe und sagen, was nicht passt.
- **Buchen mit MWST**: Im Feld «MWST-Code» wählst du den Steuercode, zum Beispiel «V81» für einen Verkauf mit 8.1% oder «IB81» für Betriebsaufwand mit Vorsteuer. Rebell rechnet die Steuer, zeigt unter der Zeile «So wird gebucht» und bucht die Steuer selbst auf das Steuerkonto. Den gerechneten Betrag im Feld «Steuer» kannst du überschreiben, wenn der Beleg um Rappen abweicht; die Abweichung bleibt in der Buchung sichtbar.
- **Stornieren**: Gebuchtes öffnen, «Stornieren», Datum wählen. Es entsteht eine Gegenbuchung mit eigener Belegnummer.
- **Belege**: In einer Buchung unter «Belege» eine Datei (PDF, JPEG, PNG, höchstens 20 MB) hochladen. Sie wird archiviert und mit der Buchung verknüpft. Mit «Bestehenden Beleg verknüpfen» wählst du einen Beleg, der schon im Archiv liegt (Belege ohne Buchung stehen zuoberst). Beides geht auch schon beim Erfassen, in beiden Masken: Die gewählten Belege hängen nach dem Speichern an der Buchung. «Lösen» fragt zuerst nach; der Beleg bleibt im Archiv. Ein Beleg kann zu mehreren Buchungen gehören. Archivierte Belege lassen sich weder ändern noch löschen, bis die Aufbewahrungsfrist abgelaufen ist (10 Jahre ab Ende des Geschäftsjahres, OR Art. 958f); lädst du denselben Beleg nochmals hoch, gibt es kein zweites Exemplar. Jeder Abruf und jede Verknüpfung wird festgehalten und sofort versiegelt. Meldet Rebell «Das Belegarchiv ist im Moment nicht verfügbar», versuche es etwas später nochmals: Rebell nimmt dann vorübergehend keine Belege an und zeigt keine an, damit nichts ohne Siegel bleibt. Unter «Archiv» siehst du alle Belege und kannst mit «Archiv prüfen» nachweisen, dass nichts verändert wurde.
- **Berichte**: Bilanz (per Stichtag), Erfolgsrechnung (Zeitraum) und Saldenliste. Standard ist die Mindestgliederung nach OR Art. 959a und 959b; mit «Detail nach Kontengruppen» siehst du zusätzlich die Gruppen des KMU-Kontenrahmens und die einzelnen Konten. Export als PDF oder CSV (öffnet in Excel). Es zählen nur gebuchte Buchungen, keine Entwürfe. Solange das Geschäftsjahr nicht abgeschlossen ist, steht der Gewinn oder Verlust in der Bilanz im Eigenkapital als «Ergebnis (Erfolgskonten noch nicht abgeschlossen)».
- **Kontoauszug** (Berichtswesen › Kontoauszug): Wähle ein Konto über Nummer oder Name und den Zeitraum; vorgeschlagen ist das laufende Geschäftsjahr bis heute. Du siehst den Anfangssaldo, jede Buchung des Kontos mit Datum, Belegnummer, Text, Gegenkonto, MWST-Code und Kostenstelle, den Saldo nach jeder Buchung und den Endsaldo. Steht beim Gegenkonto «diverse», nennt die Buchung auf der Gegenseite mehrere Konten. Der Saldo ist Soll minus Haben; bei Passiven und Ertrag steht er mit Minuszeichen. Stornierte Buchungen und ihre Gegenbuchung bleiben sichtbar und sind gekennzeichnet, Entwürfe erscheinen nicht. Ein Klick auf die Belegnummer öffnet die Buchung mit ihren Belegen. Mit den Pfeilen wechselst du zum vorherigen oder nächsten Konto. Zum Kontoauszug kommst du auch mit einem Klick auf eine Kontonummer in der Saldenliste, in der Bilanz und der Erfolgsrechnung (mit «Detail nach Kontengruppen») und im Kontenplan über «Kontoauszug öffnen» im Fenster des Kontos. Export als PDF oder CSV.

- **Übernahme aus Banana**: Exportiere in Banana die Buchhaltung als Excel-Datei (oder als Text) und wähle sie unter «Übernahme». Rebell liest die Konten und die Eröffnungssalden. Konten mit gleicher Nummer wie im KMU-Kontenrahmen werden übernommen, fehlende Konten in der passenden Gruppe angelegt, Debitoren und Kreditoren (Einzelkonten wie D1, K1) auf die Sammelkonten 1100 und 2000 summiert. Wo die Zuordnung unklar ist, steht eine Rückfrage: anlegen in einer Gruppe, einem bestehenden Konto zuordnen oder (ohne Saldo) weglassen. Mit «Übernehmen» bucht Rebell die Eröffnungssalden als Saldovortrag am ersten Tag des Geschäftsjahrs und vergleicht jedes Konto mit Banana. Weicht etwas ab, wird nichts übernommen. Die Übernahme geht nur in ein Geschäftsjahr ohne Buchungen. Die Banana-Datei (.ac2) selbst kann Rebell nicht lesen; Kostenstellen und offene Posten je Kunde folgen später.

## 4. Entwurf, gebucht, storniert

- **Entwurf**: darf geändert und gelöscht werden. Alles, was ein KI-Assistent erfasst, ist zuerst ein Entwurf.
- **Gebucht**: erhält eine lückenlose Belegnummer und ist danach unveränderbar (OR Art. 957 ff.). Korrekturen nur per Storno.
- **Storniert**: durch eine Gegenbuchung aufgehoben. Das Storno trägt standardmässig das Datum der Originalbuchung; ist diese Periode abgeschlossen, braucht es ein Datum in einer offenen Periode.

Einen Entwurf freigeben (buchen) kannst du heute über die API (`POST …/buchungen/{id}/buchen`); in der Web-Oberfläche folgt ein Knopf dafür.

## 4. Kontenplan

Beim Anlegen eines Unternehmens wählst du zwischen dem vollständigen KMU-Kontenrahmen und einer schlanken Auswahl. Danach passt du den Kontenplan selbst an: im Menu links unter «Stammdaten › Kontenplan». Den Bereich sieht nur der Inhaber des Unternehmens.

- **Tabelle:** Alle Konten mit Nummer, Bezeichnung, Art, Gruppe, MWST, Kostenstelle und Status. Du suchst nach Nummer, Bezeichnung oder Gruppe und filterst nach «Aktiv» oder «Gesperrt».
- **Auswählen:** Vor jeder Zeile steht ein Kästchen. Du hakst einzelne Konten an, mit dem Kästchen im Tabellenkopf alle angezeigten, oder du gibst bei «Konto von» und «bis» einen Bereich an und klickst auf «Bereich auswählen». Die Schaltflächen «Ändern», «Sperren», «Aktivieren» und «Löschen» wirken auf alle angehakten Konten. Was bei einem Konto nicht geht, überspringt Rebell und nennt dir den Grund.
- **Konto anlegen:** Nummer (3 bis 6 Ziffern), Bezeichnung, Art und Gruppe. Die Gruppe bestimmt, wo das Konto in Bilanz und Erfolgsrechnung steht.
- **Aus KMU-Kontenrahmen ergänzen:** Zeigt die Konten des vollständigen Kontenrahmens, die dir noch fehlen. Du hakst an, was du brauchst.
- **Bearbeiten:** Ein Klick auf die Zeile öffnet das Konto. Solange ein Konto nicht bebucht ist, kannst du alles ändern. Sobald eine Buchung das Konto nennt (auch ein Entwurf), bleiben Nummer und Art fest. Bezeichnung, Gruppe, MWST, MWST-Code und Kostenstelle kannst du weiterhin ändern.
- **Sperren und Aktivieren:** Ein gesperrtes Konto lässt sich nicht mehr bebuchen und nicht ändern, bis du es wieder aktivierst. In den Berichten bleibt es sichtbar. MWST-Konten und das Standard-Sammelkonto lassen sich nicht sperren, ein Sammelkonto mit aktiven Kunden oder Lieferanten auch nicht.
- **Löschen:** Nur Konten, die nie bebucht wurden. Alle anderen sperrst du. Vor dem Löschen zeigt dir Rebell, welche der angehakten Konten gelöscht und welche übersprungen werden.
- **Mehrere Konten ändern:** Hake die Konten an oder wähle einen Bereich und klicke auf «Ändern». Du setzt MWST und Kostenstelle für alle angehakten Konten auf einmal; ein Feld auf «Nicht ändern» bleibt je Konto, wie es ist.
- **Sammelkonten:** Beim Bearbeiten machst du ein Aktivkonto zum Sammelkonto Debitoren oder ein Passivkonto zum Sammelkonto Kreditoren, solange es nicht bebucht ist. Du kannst mehrere je Art führen, zum Beispiel für Forderungen im Inland und im Ausland. Eines je Art ist der Standard: Neue Kunden und Lieferanten erhalten es, wenn nichts anderes angegeben ist und das Nebenbuch unter «Einstellungen › Unternehmen» aktiviert ist. Mit dem Kästchen «Standard für Debitoren» oder «Standard für Kreditoren» machst du ein anderes Sammelkonto zum Standard; das bisherige gibt ihn damit ab.

Dasselbe geht mit Claude: «Konto anlegen», «Konto ändern, sperren oder aktivieren», «Konto löschen», und für mehrere Konten auf einmal zum Beispiel «Sperre die Konten 6800 bis 6899» oder «Setze MWST bei allen Konten von 4000 bis 4999 auf Ja». Beim Anlegen eines Kunden oder Lieferanten kannst du Claude ein anderes Sammelkonto als den Standard nennen.

## 4a. Mehrwertsteuer-Codes

Im Menu links unter «Stammdaten › Mehrwertsteuer» pflegt der Inhaber die MWST-Codes des Unternehmens. Rebell liefert eine Vorgabe mit den üblichen Codes der effektiven Methode (Umsatz, Skonto, Vorsteuer auf Material und Dienstleistungen, Vorsteuer auf Investitionen und Betriebsaufwand, Bezugsteuer, Korrekturen); bei Saldosteuersatz eine kleine Vorgabe mit S1 und S2, deren Satz du selbst einträgst.

- **Tabelle:** Je Code siehst du Code, Bezeichnung, Satz, Typ, Betragsart, Umsatzsteuerkonto, Vorsteuerkonto, Ziffer 1 und Ziffer 2 des MWST-Abrechnungsformulars, Gültig von und Gültig bis. Du suchst und filterst nach Typ, Stichtag («Gültig am») und Status.
- **Fester Satz:** Der Satz steht fest am Code. Ändert der Bund einen Satz, legst du neue Codes an und beendest die alten mit «Gültig bis».
- **Typ:** Umsatzsteuer bucht auf das Umsatzsteuerkonto, Vorsteuer auf das Vorsteuerkonto. Bezugsteuer (Leistungen aus dem Ausland) bucht beides: die geschuldete Steuer und die Vorsteuer.
- **Betragsart:** «Inklusive» heisst, der erfasste Betrag enthält die Steuer; bei «Exklusive» kommt sie dazu; bei «Steuerbetrag» ist der ganze Betrag Steuer.
- **Verwendet:** Sobald eine Buchung einen Code nennt, bleiben Code, Satz, Typ und Betragsart fest, und der Code lässt sich nicht mehr löschen, nur sperren.
- **Sperren, Aktivieren, Löschen:** Codes anhaken und die Schaltfläche über der Tabelle wählen. Gesperrte Codes und Codes ausserhalb ihrer Gültigkeit lassen sich beim Buchen nicht wählen.

Dasselbe geht mit Claude: «Zeige die MWST-Codes», «Lege den Code V85 mit 8.5% an», «Sperre den Code V81». Beim Buchen nennst du Claude den Code; die Steuerzeile ergänzt Rebell.

## 4b. Kostenstellen

Im Menu links unter «Stammdaten › Kostenstellen» pflegt der Inhaber die Kostenstellen des Unternehmens, zum Beispiel je Filiale, Abteilung oder Projekt. Der Menupunkt erscheint, sobald unter «Einstellungen › Unternehmen» «Kostenstellen aktivieren» angehakt ist.

- **Tabelle:** Je Kostenstelle siehst du Nummer, Bezeichnung, Gültig von, Gültig bis und Status. Du suchst nach Nummer oder Bezeichnung und filterst nach Stichtag («Gültig am») und Status.
- **Anlegen und bearbeiten:** «Kostenstelle anlegen» öffnet ein Fenster mit Nummer (1 bis 20 Zeichen, z. B. «100» oder «BERN-1»), Bezeichnung und Gültigkeit. Ein Klick auf eine Zeile öffnet die Kostenstelle zum Bearbeiten.
- **Gültigkeit:** «Gültig von» und «Gültig bis» sind freiwillig. Liegt das Buchungsdatum ausserhalb, lehnt Rebell die Buchung auf dieser Kostenstelle ab. So beendest du ein Projekt auf einen Stichtag.
- **Bebucht:** Sobald eine Buchung die Kostenstelle nennt (auch ein Entwurf), bleibt die Nummer fest, und die Kostenstelle lässt sich nicht mehr löschen, nur sperren.
- **Mehrere auf einmal:** Hake Kostenstellen an oder wähle mit «Kostenstelle von» und «bis» einen Bereich. «Ändern» setzt oder leert die Gültigkeit für alle angehakten; «Sperren», «Aktivieren» und «Löschen» wirken ebenfalls auf alle. Was bei einer Kostenstelle nicht geht, überspringt Rebell und nennt den Grund.
- **Beim Erfassen:** Das Feld «Kostenstelle» schlägt nur aktive Kostenstellen vor, die am Buchungsdatum gültig sind.

Dasselbe geht mit Claude: «Zeige die Kostenstellen», «Lege die Kostenstelle 300 Projekt Umbau an, gültig bis 30.6.2027», «Sperre die Kostenstellen 100 bis 199».

## 4c. Geschäftspartner

Im Menu links unter «Stammdaten › Geschäftspartner» pflegst du die Kunden und Lieferanten des Unternehmens in einer Liste. Pflegen dürfen Inhaber und Buchhalter; wer nur lesen darf, sieht die Liste und die Angaben ohne Schaltflächen.

- **Tabelle:** Je Partner siehst du Nummer, Name, Ort, Rolle (Kunde, Lieferant), UID, das Kennzeichen «bebucht» und den Status. Du suchst nach Nummer, Name, Ort, UID oder E-Mail und filterst nach Rolle und Status.
- **Partnernummer:** Rebell vergibt sie beim Anlegen, fortlaufend ab 1001. Sie lässt sich nicht wählen und nicht ändern.
- **Anlegen:** «Geschäftspartner anlegen» öffnet ein Fenster. Du wählst Firma oder Privatperson (mit Anrede und Vorname), gibst Adresse (Strasse und Hausnummer getrennt), E-Mail, Telefon, Website, UID und MWST-Nummer ein und hakst an, ob der Partner Kunde, Lieferant oder beides ist. Je Rolle wählst du Sammelkonto und Zahlungsbedingung. Pflicht ist nur der Name. Nach dem Anlegen bleibt der Partner offen, damit du Kontaktpersonen und eine Bankverbindung ergänzen kannst.
- **Bearbeiten:** Ein Klick auf die Zeile öffnet den Partner. Einen Knopf «Ändern» gibt es nicht.
- **Kontaktpersonen:** Beliebig viele je Partner mit Funktion, E-Mail und Telefon. Ein Klick auf den Namen öffnet die Kontaktperson; «Entfernen» löscht sie.
- **Bankverbindungen:** «Bankverbindung erfassen» nimmt eine IBAN und das Datum, ab dem sie gilt. Eine erfasste Bankverbindung lässt sich nicht mehr ändern; eine neue IBAN löst die bisherige ab ihrem Datum ab. Rebell zeigt, wer sie erfasst hat. Claude und API-Schlüssel können keine IBAN erfassen.
- **Schon vorhanden?** Hat ein anderer Partner denselben Namen und Ort, zeigt Rebell die Treffer und speichert erst nach «Trotzdem anlegen». Dieselbe UID kann im Unternehmen nur ein Partner tragen.
- **Sperren statt löschen:** Einen Partner kannst du nicht löschen, nur sperren. Ein gesperrter Partner lässt sich nicht ändern und nicht neu bebuchen, aber jederzeit wieder aktivieren.
- **Mehrere auf einmal:** Hake Partner an oder wähle mit «Partner von» und «bis» einen Bereich. «Sperren» und «Aktivieren» wirken auf alle angehakten; was nicht geht, überspringt Rebell und nennt den Grund.

Dasselbe geht mit Claude: «Suche den Geschäftspartner Keller», «Lege die Garage Keller GmbH in Winterthur als Kunde und Lieferant an», «Setze bei den Partnern 1001 bis 1020 die Zahlungsbedingung 30N». Sperren und aktivieren kannst du nur selbst in Rebell.

Jeder Partner gehört zu genau einem Unternehmen. Führst du mehrere Unternehmen, legst du einen Partner in jedem Unternehmen an, das ihn braucht.

**Menu:** Rebell zeigt im Menu nur, was dein Unternehmen führt. «Debitoren» und «Kreditoren» erscheinen, wenn sie aktiviert sind; «Mehrwertsteuer» und «Stammdaten › Mehrwertsteuer», wenn das Unternehmen MWST-pflichtig ist; «Stammdaten › Kostenstellen», wenn die Kostenstellen aktiviert sind. Alles stellst du unter «Einstellungen › Unternehmen» ein.

## 4d. Lieferantenrechnungen erfassen

Unter «Kreditoren › Buchung erfassen» erfasst du die Rechnungen deiner Lieferanten. Der Bereich «Kreditoren» erscheint, wenn er unter «Einstellungen › Unternehmen» aktiviert ist.

- **Hochladen:** Ziehe ein oder mehrere PDF auf die Seite oder wähle sie mit «Rechnungen hochladen». Je PDF eine Rechnung, höchstens 10 MB und 20 Seiten. Jedes PDF liegt sofort unveränderbar im Belegarchiv.
- **Eingangsliste:** Jede Rechnung hat einen Status: «wird gelesen», «bereit zur Prüfung», «erfasst» oder «Fehler» (mit Grund und «Nochmals lesen»). Du musst nicht warten; die Liste führt sich selbst nach.
- **Auslesen durch KI:** Wenn der Inhaber unter «Einstellungen › Unternehmen» das Kästchen «Rechnungen durch KI auslesen» anhakt, liest Rebell jede Rechnung aus: Lieferant, Rechnungsnummer, Datum, Beträge, MWST-Sätze, Zahlungsbedingung, IBAN und die Positionen. Dafür geht das PDF an die Anthropic API in den USA. Ohne Haken liest Rebell nur den QR-Code der QR-Rechnung (IBAN, Referenz, Betrag) auf dem eigenen Server, und du erfasst den Rest von Hand.
- **Prüfen:** Ein Klick auf die Rechnung öffnet die Maske, rechts daneben das PDF. Neben jedem gelesenen Feld steht, wie sicher der Wert ist (Tief, Mittel, Hoch, Sehr hoch). Klickst du in ein Feld, markiert Rebell die Stelle auf der Rechnung. «Sehr hoch» heisst: der Wert ist zusätzlich bestätigt, z. B. durch den QR-Code, die Prüfziffer oder deine Stammdaten.
- **Abgleich mit den Stammdaten:** Rebell erkennt den Lieferanten über UID oder MWST-Nummer, sonst über die IBAN, sonst über Name und PLZ. Ist er unbekannt, legst du ihn mit «Lieferant anlegen» mit den gelesenen Werten an. Weichen Adresse oder Name von den Stammdaten ab, schlägt Rebell vor, sie zu aktualisieren; du wählst je Feld.
- **Neue IBAN:** Steht auf der Rechnung eine IBAN, die beim Lieferanten nicht erfasst ist, warnt Rebell. Prüfe sie beim Lieferanten nach, bevor du sie übernimmst: Eine geänderte IBAN ist ein häufiges Betrugsmuster. Übernommen wird sie nur mit deinem ausdrücklichen Haken.
- **Kontierung:** Rebell schlägt eine Zeile je MWST-Satz vor; mit «Rechnungspositionen als Zeilen» wird jede Position eine Zeile. Das Gegenkonto wählst du. Du gibst Netto oder Brutto ein, den Rest rechnet Rebell.
- **Speichern:** «Als Entwurf speichern» legt die Rechnung und einen Buchungsentwurf an (Aufwand und Vorsteuer an Kreditoren). Gebucht ist er erst, wenn du ihn freigibst. Dieselbe Rechnungsnummer beim selben Lieferanten nimmt Rebell kein zweites Mal an.
- **Fremdwährung:** Rechnungen in EUR oder USD liest Rebell, buchen lassen sie sich noch nicht.
- **Verwerfen:** nimmt eine Rechnung aus der Liste. Das PDF bleibt im Belegarchiv.

Alle gelesenen Werte bleiben gespeichert, auch die, die die Maske nicht braucht («Alle gelesenen Werte»).

## 5. API für Entwickler

- REST: `https://<Umgebung>/v1`, Beschreibung als OpenAPI 3.1 unter `/v1/openapi.json`.
- GraphQL (nur lesend): `POST /v1/graphql`.
- Anmeldung mit API-Schlüssel: Kopf `Authorization: Bearer rbl_…`. API-Schlüssel stellt in Sprint 1 der Rebell-Support aus; ein neuer Schlüssel erzeugt standardmässig nur Entwürfe.
- Jeder schreibende Aufruf braucht den Kopf `Idempotency-Key` (8 bis 200 Zeichen). Derselbe Schlüssel ergibt immer dieselbe Buchung, nie zwei.
- Beträge immer als Zeichenkette mit zwei Nachkommastellen, z. B. `"120.50"`.
- Fehler kommen als Problem Details (RFC 9457) mit einem fachlichen `code`, z. B. `soll_ungleich_haben`.
