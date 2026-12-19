# Wissensbasis für den Support (Mensch und Support-Agent)

Stand Sprint 1 (Dezember 2026). Grundsätze für Antworten: nie Daten anderer Kunden nennen; nie raten, ob eine Buchung fachlich richtig ist (das ist Sache des Kunden oder Treuhänders); bei Fragen zu Gesetz oder MWST auf den Treuhänder verweisen.

## Fehlercodes

Jeder Fehler der API und der MCP-Werkzeuge trägt einen fachlichen Code (REST: Feld `code` in den Problem Details; GraphQL: `extensions.code`; MCP: Text beginnt mit dem Code).

| Code | Status | Bedeutung | Antwort an den Kunden |
|---|---|---|---|
| soll_ungleich_haben | 422 | Summe Soll ≠ Summe Haben | Beträge der Zeilen prüfen; jede Buchung muss ausgeglichen sein. |
| zu_wenig_zeilen | 422 | weniger als zwei Zeilen | Mindestens eine Soll- und eine Haben-Zeile erfassen. |
| betrag_ungueltig | 422 | Betrag nicht als "123.45" oder ≤ 0 | Betrag als Zeichenkette mit zwei Nachkommastellen, grösser als null. |
| periode_abgeschlossen | 409 | Datum liegt in abgeschlossener Periode | Datum in einer offenen Periode wählen; beim Storno ein Datum angeben. |
| keine_periode | 422 | Für das Datum gibt es kein Geschäftsjahr | Geschäftsjahr eröffnen oder Datum prüfen. |
| buchung_unveraenderbar | 409 | Gebuchte Buchung soll geändert/gelöscht werden | Korrektur nur per Storno und neuer Buchung. |
| buchung_nicht_stornierbar | 409 | Entwurf oder bereits storniert | Entwürfe ändern oder löschen; Storni nicht erneut stornieren. |
| konto_gesperrt | 422 | Konto ist gesperrt: Buchung, neue Entwurfszeile oder Änderung am Konto | Anderes Konto verwenden, oder der Inhaber aktiviert das Konto unter «Stammdaten › Kontenplan». |
| konto_fremd / mwst_code_fremd | 422 | Konto/Code gehört zu anderem Unternehmen | IDs des richtigen Unternehmens verwenden. |
| konto_bebucht (früher konto_hat_bewegungen) | 409 | Bebuchtes Konto soll gelöscht werden, oder Nummer, Art oder das Kennzeichen Sammelkonto sollen ändern | Konto sperren statt löschen. Nummer und Art bleiben nach der ersten Buchung fest (auch ein Entwurf zählt). |
| idempotenz_konflikt | 409 | Gleicher Idempotency-Key mit anderem Inhalt | Für jede neue Buchung einen neuen Schlüssel verwenden. |
| idempotenz_schluessel_fehlt | 400 | Kopf Idempotency-Key fehlt | Bei schreibenden Aufrufen immer mitschicken. |
| keine_berechtigung | 403 | Rolle reicht nicht oder fremdes Unternehmen | Rolle beim Inhaber prüfen lassen; Lese-Zugänge können nicht schreiben; API-Schlüssel buchen standardmässig nur Entwürfe. |
| nicht_angemeldet | 401 | Kein oder ungültiger Zugang | Neu anmelden bzw. Konnektor neu verbinden; API-Schlüssel prüfen. |
| fremde_herkunft | 403 | Schreibender Aufruf mit Sitzung von einer fremden Seite | Nur über die Rebell-Oberfläche oder mit API-Schlüssel schreiben. |
| beleg_gesperrt | 409 | Belege sind während der Aufbewahrungsfrist gesperrt | Nicht möglich, auch nicht für den Support. Falsch verknüpft? Verknüpfung lösen und richtig verknüpfen. |
| archiv_unveraenderbar | 409 | Archiv und Kette sind unveränderbar | Nicht möglich (GeBüV). |
| beleg_ungueltig | 422 | Kein PDF, JPEG oder PNG | Datei als PDF speichern oder fotografieren (JPEG). |
| beleg_zu_gross | 413 | Mehr als 20 MB | Datei verkleinern (z. B. Scan mit tieferer Auflösung). |
| versiegelung_fehler | 503 | Ein Eintrag im Belegarchiv konnte nicht versiegelt werden; der Vorgang wurde abgelehnt | Später wiederholen. Der Betrieb ist alarmiert. Belege hochladen, öffnen und verknüpfen geht erst wieder, wenn die Versiegelung läuft. |
| speicher_fehler | 503 | Belegspeicher nicht erreichbar oder Inhalt weicht ab | Später wiederholen; bei «weicht vom Prüfwert ab» sofort an das Entwicklungsteam (möglicher Eingriff). |
| export_ungueltig | 422 | Datei ist kein lesbarer Banana-Export | In Banana als Excel-Datei (oder Text) exportieren, nicht die .ac2-Datei hochladen. Das Blatt «Konten» muss die Spalten Konto, BKlasse, Gr und Eröffnung enthalten. |
| uebernahme_rueckfrage | 422 | Unklare Kontozuordnung ohne Entscheid | Bei jeder markierten Zeile entscheiden: anlegen in einer Gruppe, zuordnen oder weglassen. |
| uebernahme_differenz | 422 | Eröffnung in Banana geht nicht auf oder Saldo weicht nach der Übernahme ab | Nichts wurde übernommen. In Banana prüfen, ob Aktiven gleich Passiven sind (Eröffnung); sonst an das Entwicklungsteam mit der Kontoliste aus der Meldung. |
| uebernahme_nicht_leer | 409 | Das Geschäftsjahr hat schon Buchungen | Saldovorträge nur in ein leeres Geschäftsjahr; anderes Geschäftsjahr wählen. Bei einer Wiederholung mit demselben Schlüssel kommt das erste Ergebnis. |
| konflikt | 409 | Gleichzeitige Änderung | Wiederholen. |
| kostenstelle_fehlt | 422 | Das Konto verlangt eine Kostenstelle (Kontenplan: Kostenstelle «Pflicht», Vorgabe bei Aufwand und Ertrag), und das Unternehmen hat die Kostenstellen aktiviert | Kostenstelle in der Zeile angeben (Oberfläche: Feld «Kostenstelle»). Oder der Inhaber stellt das Konto im Kontenplan auf «Optional» oder nimmt unter «Einstellungen › Unternehmen» den Haken «Kostenstellen aktivieren» weg. |
| kostenstellen_nicht_aktiv | 422 | Die Buchung trägt eine Kostenstelle, das Unternehmen hat die Kostenstellen aber nicht aktiviert | Kostenstelle aus der Zeile entfernen, oder der Inhaber hakt unter «Einstellungen › Unternehmen» «Kostenstellen aktivieren» an. |
| nebenbuch_nicht_aktiv | 422 | Die Buchung nennt ein Sammelkonto Debitoren oder Kreditoren, das Nebenbuch ist aber nicht aktiviert (neue Unternehmen starten ohne). Betrifft auch den Saldovortrag bei der Übernahme aus Banana | Der Inhaber hakt unter «Einstellungen › Unternehmen» «Debitoren aktivieren» bzw. «Kreditoren aktivieren» an; danach erneut buchen bzw. die Übernahme wiederholen. |
| sammelkonto_fehlt | 409 | Ein Nebenbuch soll aktiviert werden, aber im Kontenplan ist kein Sammelkonto der Art definiert; oder das letzte Sammelkonto eines aktivierten Nebenbuchs soll sein Kennzeichen abgeben | Zuerst im Kontenplan ein Sammelkonto der Art definieren, dann aktivieren. Bzw. zuerst das Nebenbuch deaktivieren oder ein anderes Sammelkonto definieren. |
| kostenstelle_nicht_erlaubt | 422 | Das Konto erlaubt keine Kostenstelle (Kontenplan: Kostenstelle «Nicht erlaubt», Vorgabe bei Aktiv und Passiv), und das Unternehmen hat die Kostenstellen aktiviert | Kostenstelle in der Zeile weglassen, oder der Inhaber stellt das Konto im Kontenplan auf «Optional». |
| mwst_code_fehlt | 422 | Das Konto hat MWST «Ja» und verlangt einen MWST-Code | MWST-Code in der Zeile angeben, oder der Inhaber stellt das Konto im Kontenplan auf «Optional». Gilt nur für Unternehmen mit MWST. |
| mwst_code_nicht_erlaubt | 422 | Das Konto hat MWST «Nein», die Zeile trägt aber einen MWST-Code | MWST-Code aus der Zeile entfernen, oder der Inhaber stellt das Konto im Kontenplan auf «Optional» oder «Ja». |
| mwst_code_gesperrt | 422 | Die Zeile nennt einen gesperrten MWST-Code | Anderen Code wählen, oder der Inhaber aktiviert den Code unter «Stammdaten › Mehrwertsteuer». Storno ist ausgenommen. |
| mwst_code_nicht_gueltig | 422 | Das Steuerdatum der Buchung (ohne eigene Angabe das Buchungsdatum) liegt ausserhalb von «Gültig von» und «Gültig bis» des Codes | Den Code wählen, der an diesem Datum gilt, oder der Inhaber passt die Gültigkeit an. |
| mwst_code_verwendet | 409 | Eine Buchung nennt den Code (auch ein Entwurf oder eine stornierte Buchung); Code, Satz, Typ oder Betragsart sollen geändert oder der Code soll gelöscht werden | Für andere Werte einen neuen Code anlegen und den alten sperren oder mit «Gültig bis» beenden. |
| mwst_code_vergeben | 409 | Den Code gibt es im Unternehmen schon | Einen anderen Code wählen. |
| mwst_konto_falsch | 422 | Der Code hat die Betragsart «Steuerbetrag», die Zeile lautet aber nicht auf das Steuerkonto des Codes | Die Zeile direkt auf das Steuerkonto des Codes buchen (z. B. 1171 bei F1050). |
| zahlungsbedingung_ungueltig | 422 | Zahlungsbedingung ungültig | Skonto: höchstens zwei Stufen, Stufe 2 später und mit kleinerem Satz, beide innerhalb der Zahlungsfrist, Satz über 0 und unter 100 %. Raten: zusammen genau 100 %, Fälligkeiten aufsteigend, höchstens 12. Vorauszahlung: 0 Tage, ohne Skonto. |
| kostenstelle_inaktiv | 422 | Die Kostenstelle ist gesperrt | Aktive Kostenstelle wählen, oder der Inhaber aktiviert sie unter «Stammdaten › Kostenstellen». |
| kostenstelle_nicht_gueltig | 422 | Das Buchungsdatum liegt vor «Gültig von» oder nach «Gültig bis» der Kostenstelle | Andere Kostenstelle wählen, das Datum prüfen, oder der Inhaber passt die Gültigkeit unter «Stammdaten › Kostenstellen» an. Ein Storno ist ausgenommen. |
| kostenstelle_bebucht | 409 | Die Kostenstelle kommt in einer Buchung vor (auch Entwurf oder storniert); ihre Nummer soll geändert oder sie soll gelöscht werden | Nummer bleibt fest. Statt löschen: sperren oder mit «Gültig bis» beenden. |
| kostenstelle_gesperrt | 409 | Eine gesperrte Kostenstelle soll geändert oder gelöscht werden | Zuerst aktivieren, dann ändern oder löschen. |
| partner_gesperrt | 409 | Ein gesperrter Geschäftspartner soll geändert oder in einer neuen Buchung verwendet werden | Unter «Stammdaten › Geschäftspartner» aktivieren (nur angemeldete Personen), dann ändern oder buchen. Storno geht immer. |
| partner_bebucht | 409 | Einem Partner, der in einer Buchung vorkommt (auch Entwurf oder storniert), soll die Rolle Kunde oder Lieferant weggenommen werden | Rolle bleibt. Wird der Partner nicht mehr gebraucht: sperren. |
| partner_dublette | 409 | Ein anderer Partner des Unternehmens hat denselben Namen und Ort; die Antwort nennt die Treffer (`treffer`) | Treffer prüfen. Ist es wirklich ein anderer Partner: in der Oberfläche «Trotzdem anlegen», über API und MCP `dublettenBestaetigt: true`. |
| uid_vergeben | 409 | Diese UID trägt im Unternehmen schon ein anderer Partner (auch ein gesperrter) | Bestehenden Partner verwenden oder die UID prüfen. |
| bezug_fremd | 422 | Kostenstelle oder Partner gehört zu einem anderen Unternehmen | Kostenstelle bzw. Partner des richtigen Unternehmens wählen. |
| uid_ungueltig | 422 | UID falsch geschrieben oder Prüfziffer falsch | Format CHE-123.456.789; im UID-Register (uid.admin.ch) nachschlagen. |
| iban_ungueltig | 422 | IBAN falsch (Prüfziffer, Länge) | IBAN von der Rechnung oder dem Einzahlungsschein abschreiben; CH-IBAN hat 21 Zeichen. |
| nur_mensch | 403 | IBAN ändern dürfen nur Menschen | In der Oberfläche oder per API mit eigener Anmeldung erfassen, nicht über einen Agenten, API-Schlüssel oder Claude. |
| doppelt | 409 | Nummer oder Kürzel gibt es schon | Andere Nummer bzw. anderes Kürzel wählen. |
| nicht_gefunden | 404 | Datensatz unbekannt oder nicht sichtbar | ID prüfen. Hinweis: aus Datenschutzgründen ist «fremd» und «gibt es nicht» bewusst nicht unterscheidbar. |
| ungueltige_eingabe | 400 | Formatfehler | Feld laut OpenAPI-Beschreibung prüfen. |
| beleg_kein_pdf | 422 | Rechnung ist kein PDF, beschädigt, mit Passwort geschützt, grösser als 10 MB oder länger als 20 Seiten | Als PDF ohne Passwort hochladen; grosse Scans mit tieferer Auflösung neu erzeugen. |
| rechnung_doppelt | 409 | Diese Rechnungsnummer ist bei diesem Lieferanten schon erfasst | Die bestehende Rechnung öffnen (die Maske verweist darauf). Ist es wirklich eine andere Rechnung, die Nummer prüfen. |
| rechnung_unvollstaendig | 422 | Lieferant, Rechnungsnummer, Datum oder eine Zeile (Gegenkonto, Netto, Brutto) fehlt | Die genannte Angabe ergänzen. |
| rechnung_fremdwaehrung | 422 | Rechnung nicht in CHF | Buchen in Fremdwährung gibt es noch nicht. Die Rechnung bleibt in der Liste. |
| rechnung_wird_gelesen | 409 | Die Rechnung wird gerade gelesen | Warten, bis der Status wechselt (in der Regel unter einer Minute). |
| rechnung_abgeschlossen | 409 | Die Rechnung ist erfasst oder verworfen | Änderungen an der Buchung im Entwurf vornehmen; Gebuchtes stornieren. |
| ki_auslesen_aus | 409 | «Rechnungen durch KI auslesen» ist ausgeschaltet | Der Inhaber schaltet es unter Einstellungen › Unternehmen ein. |

## Häufige Fälle

**«Ich kann kein Konto anlegen.»** Nur eingeladene E-Mail-Adressen können ein Konto anlegen (Gross-/Kleinschreibung spielt keine Rolle). Pro E-Mail gibt es ein Konto. Passwort mindestens 12 Zeichen.

**«Claude verbindet sich nicht.»** URL muss auf `/mcp` enden; Anmeldemethode OAuth, Client-ID und Secret leer. Nach dem Anmelden muss der Zugriff auf der Seite «Zugriff erlauben» bestätigt werden.

**«Claude hat gebucht, aber ich sehe keine Belegnummer.»** KI-Assistenten erfassen nur Entwürfe. Belegnummern entstehen erst beim Buchen.

**«Ich will eine gebuchte Buchung ändern.»** Geht nicht (Aufbewahrungspflicht). Storno und neue Buchung erfassen; beides steht im Änderungsprotokoll.

**«Wer hat das gebucht?»** Das Änderungsprotokoll jeder Buchung zeigt Absender (Benutzer, API-Schlüssel oder Agent), Weg (API, MCP) und Vorher/Nachher. Abrufbar über API, GraphQL und das Claude-Werkzeug «Protokoll einer Buchung».

**«Die Bilanz zeigt nicht dieselben Zahlen wie das Journal.»** Berichte zählen nur gebuchte Buchungen (und Stornos samt Gegenbuchung), keine Entwürfe. Erst freigeben, dann erscheint die Buchung im Bericht. Erscheint ein Hinweis «Nicht zugeordnete Konten», liegt ein Konto ausserhalb der Nummernbereiche des KMU-Kontenrahmens: an das Entwicklungsteam melden.

**«Der Saldo im Kontoauszug hat ein Minuszeichen.»** Der Kontoauszug zeigt den Saldo wie die Saldenliste als Soll minus Haben. Konten, die im Haben stehen (Passiven, Ertrag), haben darum einen negativen Saldo. Das ist kein Fehler.

**«Der Kontoauszug eines Aufwand- oder Ertragskontos beginnt bei null, obwohl es im Vorjahr Buchungen gab.»** Erfolgskonten beginnen mit jedem Geschäftsjahr bei null. Der Anfangssaldo zählt bei Aufwand und Ertrag nur die Buchungen seit Beginn des Geschäftsjahres, in dem «von» liegt; bei Bilanzkonten zählen alle früheren Buchungen (am ersten Tag des Geschäftsjahres heisst die Zeile «Saldovortrag»). Reicht der Zeitraum über zwei Geschäftsjahre, läuft der Saldo eines Erfolgskontos über die Jahresgrenze weiter.

**«Im Kontoauszug steht als Gegenkonto «diverse».»** Die Buchung nennt auf der Gegenseite mehrere Konten, zum Beispiel bei einer Sammelbuchung oder weil Rebell eine Steuerzeile ergänzt hat (Aufwand und Vorsteuer gegen Bank). Die Belegnummer öffnet die ganze Buchung.

**«Im Kontoauszug fehlt eine Buchung.»** Der Kontoauszug zeigt nur gebuchte Buchungen im gewählten Zeitraum. Entwürfe erscheinen erst nach dem Freigeben. Stornierte Buchungen und ihre Gegenbuchung erscheinen beide (Marken «storniert» und «Storno»). Der Umsatz im Zeitraum stimmt mit der Zeile des Kontos in der Saldenliste für denselben Zeitraum überein. Über API und MCP (`bericht_abrufen`, Bericht `kontoauszug`) kommt derselbe Auszug; ein unbekanntes Konto ergibt `nicht_gefunden`.

**«Archiv prüfen meldet Abweichungen.»** Das ist ein Sicherheitsvorfall: nichts ändern, Befunde (Glied-Nummer, Text) an das Entwicklungsteam. Die Prüfung rechnet jedes Glied der Prüfwert-Kette nach, prüft das Siegel jedes Glieds (Signatur), vergleicht jedes Glied mit seiner Kopie im gesperrten Speicher und jeden Beleg im Speicher mit seinem Prüfwert. Dieselbe Prüfung läuft jede Nacht von selbst für alle Kunden; bei einer Abweichung geht ein Alarm an den Betrieb. Sonderfall «Glied im Speicher ohne Eintrag in der Datenbank»: kann nach einem Abbruch ganz am Ende eines Vorgangs entstehen, sieht aber gleich aus wie die Spur eines Eingriffs, darum immer melden.

**«Das Belegarchiv ist im Moment nicht verfügbar.»** (`versiegelung_fehler`) Jeder Eintrag im Archiv wird sofort versiegelt. Geht das nicht (Speicher nicht erreichbar, Schlüssel fehlt), lehnt Rebell Hochladen, Abruf, Verknüpfen und Lösen ab, statt ohne Siegel weiterzuarbeiten. Es geht nichts verloren und es entsteht kein halber Eintrag. Der Betrieb wird automatisch alarmiert; später nochmals versuchen. Buchen und Berichte sind nicht betroffen.

**«Die Übernahme aus Banana zeigt Rückfragen.»** Rebell ordnet nur zu, was eindeutig ist (gleiche Nummer und Art, Einzelkonten auf Sammelkonten, neue Konten in einer passenden Gruppe). Alles andere entscheidet der Kunde oder sein Treuhänder, nicht der Support. Die Datei des Kunden nie anfordern: sie enthält seine ganze Buchhaltung.

**MWST-Sätze.** Die Satztabelle enthält 7.7/2.5/3.7 % bis 31.12.2023 und 8.1/2.6/3.8 % ab 1.1.2024 (ESTV, geprüft 6.12.2026). Sätze werden nie überschrieben, nur ergänzt. Seit Sprint 11 rechnet das Buchen nicht mehr mit dieser Tabelle, sondern mit dem festen Satz am MWST-Code.

**MWST-Codes und Steuerbuchung (seit Sprint 11).** Die Codes pflegt der Inhaber unter «Stammdaten › Mehrwertsteuer». Beim Buchen genügt der Code auf der Zeile: Rebell rechnet die Steuer und ergänzt die Steuerzeile selbst. Häufige Fragen:

| Frage oder Meldung | Ursache | Antwort |
| --- | --- | --- |
| «Die Buchung hat eine Zeile mehr, als ich erfasst habe.» | Rebell hat die Steuerzeile ergänzt (in der Buchung mit «Steuerzeile» gekennzeichnet) | Das ist richtig so. Bei Bezugsteuer sind es zwei Steuerzeilen. |
| «Der Betrag auf dem Aufwand- oder Ertragskonto ist kleiner als erfasst.» | Der Code hat die Betragsart «Inklusive»: der erfasste Betrag enthält die Steuer | Netto steht auf dem Konto, die Steuer auf dem Steuerkonto. Vor dem Erfassen zeigt «So wird gebucht» die Zeilen. |
| «Die Steuer stimmt um Rappen nicht mit der Rechnung überein.» | Rundung des Lieferanten | Im Feld «Steuer» den Betrag der Rechnung eintragen. Die Abweichung bleibt in der Buchung sichtbar. Ob die Abweichung fachlich in Ordnung ist, entscheidet der Kunde oder sein Treuhänder. |
| «Code, Satz, Typ und Betragsart sind beim Bearbeiten grau.» | Der Code ist verwendet | Neuen Code anlegen, alten sperren oder mit «Gültig bis» beenden. |
| «Meine alten Codes (UN, VN, …) sind gesperrt oder weg.» | Mit Sprint 11 wurden die früheren Codes durch die neue Vorgabe ersetzt; unbenutzte gelöscht, benutzte gesperrt | Bestehende Buchungen sind unverändert. Für neue Buchungen die neuen Codes verwenden (UN→V81, VN→MD81, IN→IB81 usw.). |
| «Der Steuersatz ändert sich. Was tun?» | Der Satz steht fest am Code | Neue Codes mit dem neuen Satz und «Gültig von» anlegen; bei den alten «Gültig bis» setzen. |
| «S1 und S2 lassen sich nicht aktivieren.» | Saldosteuersatz: der Satz ist noch 0 | Zuerst den bewilligten Satz am Code eintragen, dann aktivieren. Mit diesen Codes rechnet Rebell keine Steuerbuchung. |
| keine_berechtigung (403) beim Ändern eines Codes | Der Zugang ist nicht Inhaber (Buchhalter, Lesend oder API-Schlüssel) | Der Inhaber pflegt die Codes selbst. |

## Was der Support nicht kann

- Gebuchte Buchungen ändern oder löschen (auch technisch ausgeschlossen).
- Daten eines Kunden einem anderen zeigen (Row-Level Security in der Datenbank).
- Passwörter einsehen (nur als Hash gespeichert).

## Registrierung und Anmeldung (F11)

| Meldung oder Frage | Ursache | Lösung |
| --- | --- | --- |
| «E-Mail noch nicht bestätigt» bei der Anmeldung | Der Link aus der Bestätigungsmail wurde noch nicht geöffnet | Link öffnen. Mail nicht da: Spam-Ordner prüfen, sonst auf der Seite nach der Registrierung «E-Mail nochmals senden». |
| «Wartet auf Genehmigung» bei der Anmeldung | E-Mail ist bestätigt, der Betreiber hat noch nicht entschieden | Abwarten; nach dem Entscheid kommt eine E-Mail. |
| link_ungueltig (410) | Link älter als 24 Stunden, schon verwendet, oder es wurde ein neuerer Link angefordert | War der Link schon geöffnet, ist die Adresse bestätigt. Sonst neu registrieren oder die Mail neu anfordern. |
| Nach der Registrierung kommt keine Bestätigungsmail, sondern «Für diese E-Mail-Adresse gibt es schon ein Konto» | Die Adresse hat bereits ein Konto oder eine wartende Registrierung | Mit dem bestehenden Konto anmelden. Die Seite selbst verrät das absichtlich nicht. |
| zu_viele_anfragen (429) | Zu viele Versuche von derselben Adresse in 10 Minuten | Später nochmals versuchen. |
| post_fehler (503) | Der E-Mail-Versand ist ausgefallen | Später die Bestätigungsmail neu anfordern; die Angaben sind gespeichert. |
| nicht_eingerichtet (409) | Das Unternehmen hat noch keinen Kontenplan | In der Web-Oberfläche anmelden und das Unternehmen einrichten. |
| Passwort vergessen, aber es kommt keine E-Mail | Zur Adresse gibt es kein Konto (z. B. Registrierung noch nicht genehmigt), oder die Mail liegt im Spam | Spam-Ordner prüfen; bei offener Registrierung die Genehmigung abwarten. Die Seite verrät absichtlich nicht, ob es ein Konto gibt. |
| «Der Link ist ungültig, abgelaufen oder wurde schon verwendet» beim neuen Passwort | Link älter als eine Stunde oder schon benutzt | Unter «Passwort vergessen?» einen neuen Link anfordern. |
| zwei_faktor_noetig (403) | Die Super-Admin-Seite verlangt Zwei-Faktor | Unter «Sicherheit» einschalten. |

## Unternehmen, Profil und E-Mail-Adresse (Sprint 5)

| Meldung oder Frage | Ursache | Lösung |
| --- | --- | --- |
| «Wo ändere ich die Adresse oder die Rechtsform des Unternehmens?» | – | Menu links «Einstellungen › Unternehmen». Den Bereich sieht nur der Inhaber des Unternehmens. |
| keine_berechtigung (403) beim Ändern des Unternehmens | Der Zugang ist nicht Inhaber (Buchhalter, Lesend oder API-Schlüssel) | Der Inhaber ändert die Angaben selbst. |
| stammdaten_unveraenderbar (409) bei der MWST-Methode | Es gibt schon Buchungen mit MWST | Die Methode bleibt; ein Wechsel ist nur möglich, solange nichts mit MWST gebucht ist. |
| «Nach dem Wechsel der Rechtsform sind die Konten noch dieselben.» | Der Wechsel der Rechtsform ändert nichts am Kontenplan (keine Konten ergänzt, gelöscht oder umbenannt) | Der Kunde passt den Kontenplan selbst an (Konten ergänzen, sperren). Welche Konten zu verwenden sind, entscheidet der Kunde oder sein Treuhänder. |
| «PLZ: in der Schweiz vier Ziffern» | Land Schweiz mit anderer PLZ | PLZ korrigieren oder das richtige Land wählen. |
| «Wo ändere ich meinen Namen oder meine E-Mail-Adresse?» | – | Oben rechts unter dem eigenen Namen, «Profil». |
| passwort_falsch (403) beim Ändern der E-Mail-Adresse | Das aktuelle Passwort stimmt nicht | Richtiges Passwort eingeben; vergessen: abmelden und «Passwort vergessen?». |
| email_vergeben (409), «Diese E-Mail-Adresse ist bei Rebell bereits vergeben» | Die neue Adresse hat schon ein Konto oder eine wartende Registrierung | Eine andere Adresse verwenden. |
| Nach «E-Mail-Adresse ändern» kommt keine E-Mail | Spam-Ordner oder Tippfehler in der Adresse | Spam prüfen, Adresse prüfen, Änderung nochmals verlangen. |
| «Ich habe die Adresse geändert, kann mich aber nicht mit der neuen anmelden.» | Der Link in der E-Mail an die neue Adresse wurde noch nicht geöffnet; bis dahin gilt die alte | Mit der alten Adresse anmelden, Link öffnen. Im Profil steht «Wartet auf Bestätigung». |
| link_ungueltig (410) beim Bestätigen der neuen Adresse | Link älter als 24 Stunden, schon verwendet oder durch einen neueren ersetzt | Im Profil die Änderung nochmals verlangen. |
| email_vergeben (409) beim Bestätigen der neuen Adresse | Die Adresse wurde zwischen Auftrag und Bestätigung von jemand anderem belegt | Eine andere Adresse verwenden. |
| zu_viele_anfragen (429) beim Ändern der E-Mail-Adresse | Mehr als fünf Versuche in zehn Minuten | Zehn Minuten warten. |
| «Meine E-Mail-Adresse wurde geändert, aber nicht von mir.» (Hinweis an die bisherige Adresse) | Möglicher Missbrauch des Kontos | Sofort an das Entwicklungsteam melden. Der Support kann die Adresse nicht zurücksetzen. |

## Ansicht und Dichte (Sprint 8)

| Meldung oder Frage | Ursache | Lösung |
| --- | --- | --- |
| «Rebell ist plötzlich blau mit weisser Schrift.» | Ansicht Retro. Ohne eigene Wahl zeigt Rebell auf einem Gerät im dunklen Modus die Ansicht Retro | Oben rechts unter dem eigenen Namen bei «Ansicht» «Hell» wählen, oder auf der Seite «Profil». |
| «Wo stelle ich mehr Zeilen pro Bildschirm ein?» | – | Unter dem eigenen Namen bei «Dichte» «Kompakt» wählen. |
| «Auf dem anderen Gerät sieht Rebell anders aus.» | Ansicht steht auf «Wie mein Gerät», und die Geräte sind verschieden eingestellt | Fest «Hell» oder «Retro» wählen; die Wahl gilt dann auf jedem Gerät. |
| «Die Tasten F2, F4, F8, F9 tun nichts.» | Die Kurzbefehle gibt es nur in der Ansicht Retro; F9 nur für den Inhaber; einzelne Browser oder Tastaturen belegen Funktionstasten selbst | Ansicht prüfen; sonst auf den Kurzbefehl in der Leiste unten klicken oder das Menu benutzen. |
| «Auf dem Tablet fehlt das Menu links.» | Unter 900 Pixel Breite ist es eingeklappt | Knopf «Menu» oben links. |
| ungueltige_eingabe (400) bei `PUT /v1/profil` oder `profil_aendern` | Leere Eingabe, nur Vorname oder nur Name, oder unbekannter Wert für Ansicht oder Dichte | Erlaubt: Ansicht `system`, `hell`, `retro`; Dichte `uebersichtlich`, `kompakt`; Vorname und Name nur zusammen. |

Der Support-Agent ändert die Ansicht eines Kunden nicht; jede Person stellt sie selbst ein.

Der Support-Agent ändert weder Unternehmensangaben noch Profil oder E-Mail-Adresse eines Kunden; über MCP lässt sich die E-Mail-Adresse nicht ändern.

Der Support-Agent gibt keine Auskunft darüber, ob eine E-Mail-Adresse registriert ist, und kann Registrierungen weder genehmigen noch ablehnen.

## Kontenplan (Sprint 7 und 9)

| Meldung oder Frage | Ursache | Lösung |
| --- | --- | --- |
| «Wo sehe und ändere ich den Kontenplan?» | – | Menu links «Stammdaten › Kontenplan». Den Bereich sieht nur der Inhaber des Unternehmens. |
| keine_berechtigung (403) beim Anlegen, Ändern, Sperren oder Löschen eines Kontos | Der Zugang ist nicht Inhaber (Buchhalter, Lesend oder API-Schlüssel) | Der Inhaber ändert den Kontenplan selbst. |
| konto_nummer_vergeben (409) | Die Kontonummer gibt es im Unternehmen schon | Eine freie Nummer wählen. |
| Beim Löschen wird ein Konto übersprungen («bebucht»), oder konto_bebucht (409) | Eine Buchung nennt das Konto, auch nur ein Entwurf oder eine stornierte Buchung | Konto sperren. Soll es doch gelöscht werden: Entwürfe mit dem Konto zuerst ändern oder löschen. Gebuchtes und Storniertes bleibt, dann ist Löschen nie möglich. |
| «Nummer» und «Art» sind beim Bearbeiten grau | Das Konto ist bebucht | Nummer und Art bleiben fest. Für eine andere Nummer ein neues Konto anlegen und das alte sperren. |
| Ein Konto wird beim Sperren oder Löschen übersprungen («MWST-Konto»), oder konto_systemkonto (409) | Ein MWST-Code bucht auf das Konto | Diese Konten lassen sich weder sperren noch löschen. |
| «Ändern», «Sperren», «Aktivieren» und «Löschen» sind grau | Kein Konto ist angehakt | Konten mit dem Kästchen vor der Zeile anhaken, oder «Konto von» und «bis» ausfüllen und «Bereich auswählen» klicken. |
| «Wo sind die Schaltflächen Bearbeiten, Sperren, Löschen je Zeile?» | Seit Sprint 9 gibt es sie nicht mehr | Bearbeiten: auf die Zeile klicken. Sperren, Aktivieren, Löschen: Konten anhaken und die Schaltfläche über der Tabelle wählen. |
| Nach einer Aktion steht «N Konten übersprungen» mit einer Liste | Bei diesen Konten ist die Aktion nicht erlaubt; der Grund steht in Klammern (bebucht, gesperrt, MWST-Konto, Standard-Sammelkonto, Kunden oder Lieferanten verweisen darauf, bereits gesperrt, bereits aktiv) | Die übrigen Konten sind erledigt. Für die übersprungenen die Ursache beheben, falls gewünscht. |
| sammelkonto_standard (409), oder «Standard-Sammelkonto» in der Liste der übersprungenen | Das Konto ist das Standard-Sammelkonto seiner Art und soll gesperrt, gelöscht oder als Standard abgewählt werden | Zuerst ein anderes Sammelkonto derselben Art zum Standard machen (Konto öffnen, «Standard für …» anhaken). |
| sammelkonto_verwendet (409), oder «Kunden oder Lieferanten verweisen darauf» | Sperren: ein aktiver Kunde oder Lieferant hat dieses Sammelkonto hinterlegt. Löschen oder Kennzeichen entfernen: irgendein Kunde oder Lieferant verweist darauf | Den Kunden und Lieferanten zuerst ein anderes Sammelkonto zuordnen (heute über die API oder Claude; eine Seite für Kunden und Lieferanten gibt es noch nicht). |
| «Sammelkonto» ist beim Bearbeiten grau | Das Konto ist bebucht, oder es ist ein Aufwand- oder Ertragskonto | Das Kennzeichen lässt sich nur am unbebuchten Konto setzen und entfernen: Debitoren an Aktivkonten, Kreditoren an Passivkonten. |
| Die Bereiche «Debitoren» oder «Kreditoren» fehlen im Menu links | Das Nebenbuch ist für dieses Unternehmen nicht aktiviert (neue Unternehmen starten ohne) | Der Inhaber hakt unter «Einstellungen › Unternehmen» «Debitoren aktivieren» bzw. «Kreditoren aktivieren» an und speichert. |
| Ein neuer Kunde oder Lieferant hat kein Sammelkonto | Das Nebenbuch ist nicht aktiviert, oder es gibt noch kein Sammelkonto der Art | Nebenbuch aktivieren (das Standard-Sammelkonto wird dabei nachgetragen) bzw. ein Sammelkonto anlegen. |
| Nach «Kostenstellen aktivieren» stehen Konten wieder auf «Pflicht» oder «Nicht erlaubt» | Das Aktivieren setzt alle Konten der Erfolgsrechnung auf «Pflicht» und alle Bilanzkonten auf «Nicht erlaubt» (ausser gesperrte) | So gewollt. Abweichungen danach im Kontenplan je Konto oder über «Ändern» setzen. |
| Die Spalte «Kostenstelle» fehlt im Kontenplan, das Feld «Kostenstelle» fehlt beim Erfassen | «Kostenstellen aktivieren» ist nicht angehakt | Der Inhaber hakt es unter «Einstellungen › Unternehmen» an. |
| «Standard für …» ist angehakt und grau | Das Konto ist bereits der Standard seiner Art | Der Standard wechselt, indem ein anderes Sammelkonto zum Standard gemacht wird. |
| «Konto von/bis» hakt auch 10001 an, obwohl der Bereich 1000 bis 1199 lautet | Kontonummern werden als Ziffernfolgen von links verglichen, nicht als Zahlen | So gewollt: Der Bereich umfasst alle Konten, die mit 1000 bis 1199 beginnen. |
| ungueltige_eingabe beim Anlegen eines Kunden oder Lieferanten: «… ist kein Sammelkonto Debitoren/Kreditoren» | Das angegebene Konto trägt das Kennzeichen nicht oder ist von der anderen Art | Ein Sammelkonto der richtigen Art angeben, oder die Angabe weglassen: dann gilt der Standard. |
| Ein gesperrtes Konto öffnet sich nur zum Ansehen (alle Felder grau) | Gesperrte Konten lassen sich nicht ändern | Konto anhaken und «Aktivieren», dann ändern oder löschen. |
| Ein Entwurf lässt sich nicht freigeben: konto_gesperrt | Das Konto wurde gesperrt, nachdem der Entwurf entstand | Konto aktivieren oder im Entwurf ein anderes Konto wählen. |
| Ein Konto fehlt beim Erfassen in den Vorschlägen | Das Konto ist gesperrt | Der Inhaber aktiviert es im Kontenplan. |
| Die gewünschte Gruppe fehlt in der Auswahl | Die Auswahl zeigt nur die Gruppen des KMU-Kontenrahmens, die zur Art passen | Zuerst die richtige Art wählen. Eigene Gruppen gibt es nicht. |

## Geschäftspartner (Sprint 13)

| Meldung oder Frage | Ursache | Lösung |
| --- | --- | --- |
| «Wo pflege ich Kunden und Lieferanten?» | – | Menu links «Stammdaten › Geschäftspartner». Pflegen dürfen Inhaber und Buchhalter; Lesende sehen die Liste ohne Schaltflächen. |
| «Wo ist der Knopf Ändern?» | Entscheid Reto: bearbeitet wird durch Klick auf die Zeile | Auf den Partner klicken. Mehrere Partner auf einmal ändern (Zahlungsbedingung, Sammelkonto, Mahnsperre, Sprache) geht nur über Claude oder die API (`geschaeftspartner_sammelaktion`). |
| «Ich möchte die Partnernummer selbst vergeben oder ändern» | Die Nummer vergibt Rebell, fortlaufend und lückenlos ab 1001 | Geht nicht, auch nicht über API oder Support. |
| «Ich kann einen Partner nicht löschen» | Löschen gibt es nicht, damit die Nummernfolge lückenlos bleibt | Sperren. Ein Begehren, Personendaten zu löschen (DSG), an Reto weitergeben: dafür gibt es noch keine Funktion. |
| «Der Partner fehlt in meinem zweiten Unternehmen» | Seit Sprint 13 gehört jeder Partner genau einem Unternehmen; zentrale Partner gibt es nicht mehr | Im zweiten Unternehmen neu anlegen. Partner, die vor der Umstellung in mehreren Unternehmen geführt wurden, hat Rebell je Unternehmen kopiert. |
| «Rebell meldet, den Partner gebe es vielleicht schon» | Gleicher Name und Ort wie ein bestehender Partner (auch gesperrte, Gross- und Kleinschreibung egal) | Treffer prüfen; «Trotzdem anlegen» speichert. |
| «Claude kann den Partner nicht sperren» oder keine_berechtigung beim Sperren über die API | Sperren, Aktivieren und Sammelaktionen sind angemeldeten Personen vorbehalten | In Rebell unter «Stammdaten › Geschäftspartner» sperren. |
| nur_mensch beim Erfassen einer IBAN | Eine IBAN erfasst nur ein Mensch in der Oberfläche | Partner öffnen, «Bankverbindung erfassen». |
| «Die IBAN ist falsch, ich kann sie nicht korrigieren» | Bankverbindungen werden nie überschrieben | Richtige IBAN neu erfassen mit «Gültig ab»; die neueste gültige zählt, die alte steht als «abgelöst». |
| «Im Fenster fehlt das Sammelkonto» | Das Sammelkonto erscheint nur, wenn Debitoren bzw. Kreditoren unter «Einstellungen › Unternehmen» aktiviert sind | Schalter prüfen. |
| «In der Auswahl fehlt meine Zahlungsbedingung» | Die Auswahl zeigt nur aktive Zahlungsbedingungen; eine Seite zum Pflegen gibt es noch nicht | Über Claude anlegen («Lege die Zahlungsbedingung 30 Tage netto an»). |
| PLZ wird abgelehnt | In der Schweiz und in Liechtenstein vier Ziffern | PLZ korrigieren oder das richtige Land wählen. |

## Kostenstellen und Menu (Sprint 12)

| Meldung oder Frage | Ursache | Lösung |
| --- | --- | --- |
| «Wo pflege ich die Kostenstellen?» | – | Menu links «Stammdaten › Kostenstellen». Den Punkt sieht nur der Inhaber, und nur wenn «Kostenstellen aktivieren» angehakt ist. |
| «Stammdaten › Kostenstellen» fehlt im Menu | «Kostenstellen aktivieren» ist nicht angehakt, oder der Zugang ist nicht Inhaber | Der Inhaber hakt es unter «Einstellungen › Unternehmen» an und speichert. |
| Der Bereich «Mehrwertsteuer» und «Stammdaten › Mehrwertsteuer» fehlen im Menu | Die MWST-Methode des Unternehmens ist «nicht MWST-pflichtig» | So gewollt (seit Sprint 12). Wird das Unternehmen MWST-pflichtig, stellt der Inhaber die MWST-Methode unter «Einstellungen › Unternehmen» um. |
| Ein Favorit ist verschwunden | Der Menupunkt ist ausgeblendet, weil das Unternehmen den Bereich nicht führt | Der Favorit bleibt gespeichert und erscheint wieder, sobald der Bereich aktiviert ist. |
| keine_berechtigung (403) beim Anlegen einer Kostenstelle, auch mit API-Schlüssel oder über Claude als Buchhalter | Seit Sprint 12 pflegt nur der Inhaber die Kostenstellen; ein API-Schlüssel ist nie Inhaber | Der Inhaber legt die Kostenstelle an (Oberfläche oder Claude mit seinem Zugang). |
| doppelt (409) beim Anlegen oder Umbenennen | Die Nummer gibt es im Unternehmen schon | Eine freie Nummer wählen. |
| «Nummer» ist beim Bearbeiten grau | Die Kostenstelle ist bebucht | Die Nummer bleibt fest. Für eine andere Nummer eine neue Kostenstelle anlegen und die alte sperren oder mit «Gültig bis» beenden. |
| Eine Kostenstelle öffnet sich nur zum Ansehen, mit der Schaltfläche «Aktivieren» | Sie ist gesperrt | «Aktivieren» klicken, danach ändern. |
| Nach einer Aktion steht «N Kostenstellen übersprungen» mit einer Liste | Bei diesen ist die Aktion nicht erlaubt; der Grund steht in Klammern (bebucht, gesperrt, bereits gesperrt, bereits aktiv, bereits so) | Die übrigen sind erledigt. Bebuchte lassen sich sperren statt löschen. |
| Eine Kostenstelle fehlt beim Erfassen in den Vorschlägen | Sie ist gesperrt, oder das Buchungsdatum liegt ausserhalb ihrer Gültigkeit | Datum prüfen; sonst aktiviert der Inhaber sie oder passt die Gültigkeit an. |
| Ein Entwurf lässt sich nicht freigeben: kostenstelle_nicht_gueltig | Die Gültigkeit wird beim Buchen geprüft, nicht beim Speichern des Entwurfs | Kostenstelle oder Datum im Entwurf ändern, oder die Gültigkeit anpassen. |
| «Kostenstelle von/bis» 100 bis 199 hakt 1500 nicht an | Nummern nur aus Ziffern werden als Zahlen verglichen (anders als im Kontenplan); Nummern mit Buchstaben alphabetisch | So gewollt. |
| Nach «Kostenstellen aktivieren» erscheint der Hinweis, es gebe noch keine Kostenstelle | Konten der Erfolgsrechnung verlangen jetzt eine Kostenstelle, es ist aber noch keine angelegt | Dem Link im Hinweis folgen und die erste Kostenstelle anlegen. |

## Buchung erfassen, Journal und Belege (Sprint 14)

| Frage | Ursache | Antwort |
| --- | --- | --- |
| «Im Journal kann ich nichts mehr erfassen.» | Seit Sprint 14 zeigt das Journal nur noch die Buchungen | Erfassen unter «Hauptbuch › Buchung erfassen einfach» (Soll an Haben in einer Zeile) oder «Buchung erfassen erweitert» (beliebig viele Zeilen). Der frühere Punkt «Buchung erfassen» heisst jetzt «Buchung erfassen einfach»; Favoriten bleiben erhalten. |
| «Als Entwurf speichern ist grau.» | Soll und Haben sind nicht gleich, oder eine Zeile stimmt nicht | Der Grund steht neben der Schaltfläche, z. B. «Soll und Haben sind nicht gleich» oder «Zeile 2: Konto 6000 verlangt einen MWST-Code». Die Differenz und die Seite, auf der sie fehlt, stehen unter den Zeilen. Die Steuerzeilen zählen mit. |
| «Das Feld MWST-Code (oder Kostenstelle) ist gesperrt.» | Das Konto der Zeile erlaubt keinen MWST-Code (MWST «Nein») bzw. keine Kostenstelle («Nicht erlaubt») | Einstellung am Konto unter «Stammdaten › Kontenplan» prüfen (nur Inhaber). |
| «Konto … verlangt ebenfalls einen MWST-Code: bitte unter Buchung erfassen erweitert erfassen.» | In der einfachen Maske gibt es nur einen MWST-Code; beide Konten stehen auf MWST «Ja» | Die Buchung in der erweiterten Maske erfassen; dort trägt jede Zeile ihren Code. |
| «Ich kann eine gebuchte Buchung nicht ändern, die Felder sind grau.» | Jede Buchung öffnet sich in der erweiterten Maske; Gebuchtes und Storniertes ist dort nur lesbar | Stornieren und neu erfassen. |
| «Ich habe beim Erfassen einen Beleg hochgeladen und dann abgebrochen.» | Der Beleg liegt seit dem Hochladen im Archiv und lässt sich nicht löschen | Er steht im Belegarchiv ohne Buchung und lässt sich später mit «Bestehenden Beleg verknüpfen» wählen. |
| «Ich habe einen Beleg versehentlich gelöst.» | «Lösen» fragt seit Sprint 14 zuerst nach | Mit «Bestehenden Beleg verknüpfen» wieder verknüpfen. Lösen und Verknüpfen stehen in der Prüfwert-Kette. |

Die Prüfungen der Masken (MWST-Code erlaubt, verlangt, am Datum gültig; Kostenstelle Pflicht oder nicht erlaubt; gesperrtes Konto) laufen in der Oberfläche vor dem Speichern. Die API speichert einen Entwurf wie bisher auch ohne diese Angaben und prüft MWST «Ja/Nein» und die Kostenstelle beim Freigeben. Ein Entwurf aus Claude oder der API kann darum erst beim Freigeben abgelehnt werden.

## Lieferantenrechnungen (Sprint 16)

| Frage | Ursache | Antwort |
| --- | --- | --- |
| «Rebell liest meine Rechnung nicht aus, die Maske ist fast leer.» | «Rechnungen durch KI auslesen» ist ausgeschaltet (Vorgabe) | Der Inhaber schaltet es unter «Einstellungen › Unternehmen» ein. Ohne Schalter liest Rebell nur den QR-Code. Danach in der Eingangsliste «Nochmals lesen». |
| «Wohin gehen meine Rechnungen?» | Datenschutz | Nur mit eingeschaltetem Schalter geht das PDF an die Anthropic API in den USA, sonst nirgendwohin. Der QR-Code wird auf dem Server von Rebell gelesen. Das PDF liegt im Belegarchiv. |
| «Die Rechnung steht auf Fehler.» | PDF nicht lesbar, keine Rechnung erkannt (z. B. Offerte), Modell nicht erreichbar oder Monatslimit erreicht | Der Grund steht in der Liste. «Nochmals lesen» startet neu; sonst «Rechnung ohne PDF erfassen» oder die Maske von Hand füllen. «Monatslimit erreicht» an den Betrieb melden. |
| «Die Rechnung bleibt auf wird gelesen.» | Der Dienst wurde während des Lesens neu gestartet | Nach dem Neustart steht sie auf «Fehler»; «Nochmals lesen». |
| «Ein Wert ist falsch gelesen.» | Die Agents können sich irren, vor allem bei Scans | Den Wert in der Maske überschreiben. Die Confidence zeigt, wo genaues Hinsehen nötig ist; «Tief» heisst, eine Prüfung hat widersprochen. Der gelesene Wert bleibt unter «Alle gelesenen Werte» sichtbar. |
| «Was heisst Sehr hoch?» | Confidence | Der Wert ist zusätzlich bestätigt: Prüfziffer von IBAN oder UID, QR-Code, Summe (Netto plus MWST gleich Brutto) oder Übereinstimmung mit den Stammdaten. Der Agent allein vergibt höchstens «Hoch». |
| «Lieferant nicht erkannt, obwohl er in den Stammdaten steht.» | Weder UID oder MWST-Nummer noch IBAN noch Name und PLZ stimmen überein, oder der Partner hat die Rolle «Lieferant» nicht | Lieferant in der Maske wählen. Danach schlägt Rebell vor, die Stammdaten zu ergänzen (z. B. die UID). |
| «Rebell warnt vor einer neuen IBAN.» | Die IBAN der Rechnung ist beim Lieferanten nicht erfasst | Beim Lieferanten über einen bekannten Kanal nachfragen (nicht über die Angaben auf der Rechnung). Erst dann mit dem Haken übernehmen. Über Claude oder einen API-Schlüssel geht das nicht. |
| «Die Fundstelle wird nicht markiert.» | Gescanntes PDF ohne Text, oder der Wortlaut steht anders im PDF | Rebell zeigt dann Seite und Wortlaut unter dem PDF. |
| «Zeilen brutto weicht ab.» | Die Steuer wird je Zeile gerechnet; bei Positionen als Zeilen können Rappen abweichen | Den MWST-Betrag einer Zeile anpassen, bis die Summe stimmt, oder «Eine Zeile je MWST-Satz» wählen. Speichern geht auch mit Abweichung. |
| «Der MWST-Code ist leer.» | Zum Satz der Rechnung passen mehrere Vorsteuer-Codes | Gegenkonto wählen (dessen MWST-Code wird übernommen) oder den Code selbst wählen. |
| «Ich habe den Entwurf gelöscht, wo ist die Rechnung?» | Löschen des Buchungsentwurfs | Sie steht wieder als «bereit zur Prüfung» in der Eingangsliste. |
| «Ich kann eine erfasste Rechnung nicht ändern.» | Erfasste Rechnungen sind fest | Die Buchung im Entwurf ändern; Gebuchtes stornieren. Die Rechnungsnummer bleibt nach einem Storno belegt. |
