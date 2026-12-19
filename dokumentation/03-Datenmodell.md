# Datenmodell

Stand 19.12.2026 · Beschreibt die gebauten Tabellen und Regeln auf `main` (Migrationen `packages/db/migrations/0001` bis `0023`). Wird mit jedem Sprint nachgeführt, der am Datenmodell etwas ändert.

Alle Tabellen liegen im Schema `rebell`. Die Tabellen der Anmeldung (Better Auth) liegen im Schema `auth` und sind hier nicht einzeln aufgeführt.

## Grundsätze

1. **Jede Tabelle trägt die Mandanten-ID.** Row-Level Security lässt nur Zeilen des angemeldeten Mandanten zu. Buchhaltungsdaten tragen zusätzlich die Unternehmens-ID; die Datenbank prüft die Rolle pro Unternehmen (lesen, schreiben).
2. **Gebuchtes ist unveränderbar.** Die Datenbank verweigert Änderungen und Löschungen an gebuchten Buchungen, Belegen, Verknüpfungen, Protokollen und der Prüfwert-Kette. Korrektur nur durch Storno und Neubuchung.
3. **Soll gleich Haben** prüft die Datenbank beim Buchen.
4. **Beträge als Dezimalzahlen** mit zwei Nachkommastellen (`numeric(19,2)`), nie Gleitkomma.
5. **Wer, wann, über welchen Weg:** Jede Änderung steht im Änderungsprotokoll mit Absender (Benutzer, API-Schlüssel, Agent, System) und Weg (Oberfläche, API, MCP, Agent, Import, System), mit Vorher und Nachher.
6. **Gültigkeit über Zeit:** Bankverbindungen haben ein «gültig ab»; MWST-Codes tragen einen festen Satz und «Gültig von» und «Gültig bis». Ändert ein Steuersatz, entsteht ein neuer Code; der alte wird begrenzt oder gesperrt und nie überschrieben, sobald er verwendet ist.

## Mandant und Zugang

| Tabelle | Wichtige Angaben | Regeln |
| --- | --- | --- |
| `mandant` | Name, Status (Test, aktiv, gesperrt, gekündigt) | Die frühere Angabe «Führung der Geschäftspartner (zentral oder dezentral)» gibt es seit Sprint 13 nicht mehr |
| `unternehmen` | Name, Rechtsform (Einzelfirma, GmbH, AG, Andere), Adresse (Strasse, Nr., PLZ, Ort, Land), UID, MWST-Nummer, Währung, Beginn des Geschäftsjahrs (Monat), MWST-Methode (effektiv, Saldosteuersatz), Abrechnungsart (vereinbart, vereinnahmt), Periodizität (Quartal, Semester, Jahr), eingerichtet ja/nein, Kostenstellen aktiv, Debitoren aktiv, Kreditoren aktiv | Mehrere pro Mandant; UID im Format CHE-123.456.789; MWST-Methode nur änderbar, solange nichts mit MWST gebucht ist; ändern darf nur der Inhaber; Rechtsform jederzeit änderbar, auch nach Buchungen; am Kontenplan ändert sich dabei nichts; PLZ in der Schweiz vier Ziffern. Kostenstellen aktiv: Nur dann gilt beim Buchen die Einstellung Kostenstelle je Konto; ohne Aktivierung ist eine Buchung mit Kostenstelle nicht erlaubt; beim Aktivieren werden alle nicht gesperrten Konten der Erfolgsrechnung auf pflicht und alle Bilanzkonten auf nicht_erlaubt gesetzt (Migrationen 0018, 0020). Debitoren aktiv, Kreditoren aktiv: Nur dann ist eine Buchung auf ein Sammelkonto der Art erlaubt, und Kunden bzw. Lieferanten erhalten ohne Angabe das Standard-Sammelkonto; aktivieren geht nur mit mindestens einem Sammelkonto der Art, dabei wird der Standard nachgetragen; solange aktiv, gibt das letzte Sammelkonto der Art sein Kennzeichen nicht ab (Migrationen 0019, 0020). Neue Unternehmen starten mit allen drei Schaltern aus |
| `benutzer` | Anzeigename, Vorname, Name, E-Mail, Typ (Mitarbeiter, Treuhänder, Revisor), Zwei-Faktor, Verknüpfung zur Anmeldung, aktiv, Ansicht (system, hell, retro), Dichte (übersichtlich, kompakt) | Gehört zu genau einem Mandanten; E-Mail einzigartig über alle Mandanten; Vorname und Name ändert die Person selbst im Profil, der Anzeigename («Vorname Name») folgt; bei Konten ohne Registrierung sind Vorname und Name leer, bis die Person ihr Profil speichert; Ansicht und Dichte der Oberfläche wählt jede Person für sich (Standard: system und übersichtlich), ändern kann sie nur die Person selbst (Funktion `darstellung_aendern`) |
| `berechtigung` | Benutzer, Unternehmen, Rolle (Inhaber, Buchhalter, Lesend) | Pro Unternehmen |
| `api_schluessel` | Bezeichnung, Präfix, Hash, «direkt buchen» ja/nein, Agentenname, widerrufen am | Gespeichert wird nur der Hash; Standard: nur Entwürfe |
| `api_schluessel_berechtigung` | API-Schlüssel, Unternehmen, Rolle (Buchhalter, Lesend) | Pro Unternehmen |
| `benutzer_favorit` | Benutzer, Menupunkt | Favoriten im Menu, pro Benutzer |
| `email_wechsel` | Benutzer, neue E-Mail, Token (nur Hash) mit Ablauf | Höchstens ein offener Wechsel pro Benutzer; nur die Person selbst sieht ihn; die neue Adresse gilt erst nach der Bestätigung über den Link (24 Stunden, einmal verwendbar) und nur, wenn sie dann noch frei ist; bis dahin gilt die alte Adresse; der Wechsel steht im Änderungsprotokoll |

## Registrierung und Betreiber

| Tabelle | Wichtige Angaben | Regeln |
| --- | --- | --- |
| `registrierung` | Vorname, Name, E-Mail, Passwort (nur Hash), Unternehmen, Rechtsform, Adresse, Status (offen, bestätigt, genehmigt, abgelehnt), Token (nur Hash) mit Ablauf, Entscheid (wann, von wem, Begründung), entstandener Mandant | E-Mail muss bestätigt sein, bevor der Super-Admin entscheidet; Genehmigung legt Mandant, Unternehmen und Benutzer an |
| `super_admin` | Benutzer | Eintrag nur über ein Kommandozeilen-Werkzeug auf dem Server |
| `betreiber_protokoll` | Zeitpunkt, Benutzer, Handlung (Registrierung genehmigt oder abgelehnt, Super-Admin eingetragen), Grund | Unveränderbar |

## Stammdaten

| Tabelle | Wichtige Angaben | Regeln |
| --- | --- | --- |
| `konto` | Nummer (3 bis 6 Ziffern), Bezeichnung (mehrsprachig, Deutsch Pflicht), Art (Aktiv, Passiv, Aufwand, Ertrag), Gruppe im KMU-Kontenrahmen, Währung, Standard-MWST-Code, Sammelkonto (Debitoren, Kreditoren), Standard-Sammelkonto, Kostenstelle (pflicht, nicht_erlaubt, optional), MWST (ja, nein, optional), gesperrt | Kontenplan beim Anlegen vollständig oder schlank, danach anpassbar (eigene Konten anlegen, ändern, sperren, löschen; nur Inhaber). Bebucht ist ein Konto, sobald eine Buchungszeile es nennt, auch im Entwurf oder storniert: Nummer und Art bleiben fest, Löschen ist gesperrt. Gesperrt: keine Änderung ausser Aktivieren, kein Löschen, keine neue Buchungszeile. Konten hinter aktiven MWST-Codes weder sperr- noch löschbar. Sammelkonto: mehrere je Art möglich (Debitoren nur an Aktiv-, Kreditoren nur an Passivkonten), Kennzeichen nur am unbebuchten Konto änderbar; je Art höchstens ein Standard, das erste Sammelkonto einer Art wird es von selbst, ein neuer Standard löst den alten ab; der Standard ist weder sperr- noch löschbar; ein Sammelkonto mit aktiven Kunden oder Lieferanten ist nicht sperrbar, eines mit irgendeinem Verweis nicht löschbar (Migration 0017). MWST ja: MWST-Code beim Buchen Pflicht; nein: MWST-Code abgelehnt (nur bei Unternehmen mit MWST). Kostenstelle pflicht: Kostenstelle beim Buchen Pflicht; nicht_erlaubt: Kostenstelle abgelehnt; optional: beides geht (nur wenn das Unternehmen die Kostenstellen aktiviert hat; Storno von «nicht_erlaubt» ausgenommen). Vorgabe für neue Konten ohne Angabe: Aktiv und Passiv nicht_erlaubt, Aufwand und Ertrag pflicht (Migration 0018). Alles in der Datenbank erzwungen (Migrationen 0015, 0017 und 0018) |
| `mwst_code` | Code (Kürzel, 1 bis 10 Zeichen), Bezeichnung, Satz in Prozent (fest am Code), Typ (Umsatzsteuer, Vorsteuer, Bezugsteuer, Andere), Betragsart (inklusive, exklusive, Steuerbetrag, ohne Steuerbuchung), Umsatzsteuerkonto, Vorsteuerkonto, Ziffer 1 und Ziffer 2 des MWST-Abrechnungsformulars, Gültig von, Gültig bis, gesperrt | Seit Sprint 11 (Migration `0021_mwst_stammdaten.sql`). Konten je Typ: Umsatzsteuer nur Umsatzsteuerkonto, Vorsteuer nur Vorsteuerkonto, Bezugsteuer Umsatzsteuerkonto und freiwillig Vorsteuerkonto, Andere genau eines. Bezugsteuer ist immer «exklusive». Sobald eine Buchungszeile den Code nennt (auch im Entwurf), bleiben Code, Satz, Typ und Betragsart fest und der Code ist nicht löschbar. Gesperrte Codes und Codes ausserhalb ihrer Gültigkeit am Steuerdatum lassen sich nicht buchen (Storno ausgenommen) |
| `mwst_satz` | Satzart (normal, reduziert, Beherbergung), Prozent, gültig ab, Quelle | Unveränderbar; gilt für alle Mandanten. Nachschlagetabelle der ESTV-Sätze; beim Buchen gilt seit Sprint 11 der feste Satz am MWST-Code |
| `kostenstelle` | Nummer (1 bis 20 Zeichen), Bezeichnung, aktiv, Gültig von, Gültig bis | Pro Unternehmen, Nummer eindeutig. Seit Sprint 12 (Migration `0022_kostenstellen_stammdaten.sql`): Sobald eine Buchungszeile die Kostenstelle nennt (auch im Entwurf oder storniert), bleibt die Nummer fest und die Kostenstelle ist nicht löschbar. Eine gesperrte Kostenstelle (`aktiv = false`) lässt sich nur wieder aktivieren. Gesperrte Kostenstellen und Kostenstellen ausserhalb ihrer Gültigkeit am Buchungsdatum lassen sich nicht buchen (Storno ausgenommen) |
| `zahlungsbedingung` | Kürzel, Bezeichnung, Tage netto, bis zwei Skontostufen (Tage, Prozent), Vorauszahlung, aktiv | Skonto Stufe 2 später und mit kleinerem Satz; nur deaktivierbar |
| `zahlungsbedingung_rate` | Zahlungsbedingung, Nummer (1 bis 12), Prozent, Tage | Raten zusammen 100 % |
| `geschaeftspartner` | Unternehmen, Partnernummer, Art (Firma, Privatperson), Anrede, Vorname, Name, Zusatz, Strasse, Hausnummer, PLZ, Ort, Land (ISO-Code), E-Mail, Telefon, Website, Bemerkung, UID, MWST-Nummer, Sprache | Seit Sprint 13 (Migration `0023_geschaeftspartner_stammdaten.sql`, Entscheide Reto 19.12.2026): Jeder Partner gehört genau einem Unternehmen; die zentrale Führung je Mandant ist entfernt. Die Partnernummer vergibt die Datenbank beim Anlegen (fortlaufend und lückenlos je Unternehmen, ab 1001), sie lässt sich nie setzen oder ändern. Löschen ist nicht möglich, nur sperren (über die Rolle). Anrede und Vorname nur bei Privatpersonen. UID mit Prüfziffer geprüft und je Unternehmen eindeutig (`uid_vergeben`). PLZ in der Schweiz und in Liechtenstein vier Ziffern (für neue und geänderte Angaben). Ein gesperrter Partner lässt sich nur aktivieren, nicht ändern |
| `partner_nummer_zaehler` | Unternehmen, letzte vergebene Partnernummer | Nur die Datenbank schreibt (Trigger beim Anlegen eines Partners, in derselben Transaktion: scheitert das Anlegen, bleibt keine Lücke) |
| `geschaeftspartner_rolle` | Partner, Unternehmen, Kunde und/oder Lieferant, Zahlungsbedingung als Kunde und als Lieferant, Sammelkonto als Kunde und als Lieferant, Mahnsperre, aktiv | Genau eine Zeile je Partner (das Unternehmen des Partners). Mindestens Kunde oder Lieferant. Jeder Kunde hat ein Sammelkonto Debitoren, jeder Lieferant ein Sammelkonto Kreditoren desselben Unternehmens; ohne Angabe gilt der Standard der Art, sofern das Unternehmen das Nebenbuch aktiviert hat (Migration 0019). Ein gesperrtes Sammelkonto lässt sich nicht neu zuordnen. Hat das Unternehmen noch kein Sammelkonto der Art, bleibt das Feld leer und wird nachgetragen, sobald das erste entsteht (Migration 0017). `aktiv = false` heisst gesperrt: weder Partner noch Rolle, Kontaktpersonen oder Bankverbindungen lassen sich ändern (`partner_gesperrt`), nur wieder aktivieren. Ist der Partner bebucht (eine Buchungszeile nennt ihn, auch im Entwurf oder storniert), lässt sich die Rolle Kunde bzw. Lieferant nicht mehr wegnehmen (`partner_bebucht`) |
| `kontaktperson` | Partner, Anrede, Vorname, Name, Funktion, E-Mail, Telefon | Beliebig viele je Partner; lassen sich ändern und entfernen (im Änderungsprotokoll festgehalten); nicht an einem gesperrten Partner |
| `bankverbindung` | Partner, IBAN, gültig ab, erfasst von | IBAN wird mit Prüfziffer geprüft; nie überschrieben und nie gelöscht; neue IBAN nur durch Menschen, nicht durch Agenten oder API-Schlüssel. Die Datenbank hält den Namen der Person fest, die sie erfasst hat. Es gilt die Bankverbindung mit dem jüngsten «gültig ab», das nicht in der Zukunft liegt; ältere sind abgelöst |

## Perioden

| Tabelle | Regeln |
| --- | --- |
| `geschaeftsjahr` | Beginn, Ende, Status (offen, abgeschlossen); wird mit zwölf Monatsperioden eröffnet |
| `periode` | Monat, Status (offen, abgeschlossen); in abgeschlossener Periode wird nicht mehr gebucht; abschliessen darf nur der Inhaber; nicht löschbar |

## Journal

Gespeichert wird jede Buchung als Kopf mit mindestens zwei Zeilen; damit sind auch Sammelbuchungen möglich.

| Tabelle | Wichtige Angaben | Regeln |
| --- | --- | --- |
| `buchung` | Unternehmen, Datum (bestimmt die Periode), Belegdatum, Steuerdatum (beide standardmässig gleich dem Datum), Belegnummer, Text, Status (Entwurf, gebucht, storniert), Storno von, storniert durch, Idempotenz-Schlüssel, Quelle (Oberfläche, API, MCP, Agent, Import), erfasst von und wann, gebucht von und wann | Entwurf änderbar und löschbar; gebucht unveränderbar; Belegnummer lückenlos pro Unternehmen, vergeben erst beim Buchen; Idempotenz-Schlüssel eindeutig pro Unternehmen; Storno als Gegenbuchung, nur in offener Periode |
| `buchungszeile` | Konto, Seite (Soll oder Haben), Betrag, MWST-Code, MWST-Betrag (gebuchte Steuer der Zeile), gerechnete Steuer (`mwst_gerechnet`), erfasster Betrag vor der Steuerrechnung (`mwst_eingabe`), Bezug MWST (Zeile, zu der die Steuer gehört), Kostenstelle, Geschäftspartner, Text | Seit Sprint 11 ergänzt Rebell zu jeder Zeile mit MWST-Code die Steuerzeilen selbst (eigene Zeilen mit Code und Bezug auf die Ursprungszeile); weicht der gebuchte vom gerechneten Steuerbetrag ab, wurde er überschrieben. Summe Soll gleich Summe Haben; Konto mit Kostenstelle «pflicht» nur mit, Konto mit «nicht_erlaubt» nur ohne Kostenstelle buchbar (wenn das Unternehmen die Kostenstellen aktiviert hat; sonst gar keine Kostenstelle); Sammelkonto nur bei aktiviertem Nebenbuch buchbar; Konto mit MWST-Pflicht nur mit MWST-Code buchbar |
| `belegnummer_zaehler` | Letzte Belegnummer pro Unternehmen | |

## Belegarchiv

| Tabelle | Wichtige Angaben | Regeln |
| --- | --- | --- |
| `beleg` | Dateiname, Dateityp (PDF, JPEG, PNG), Grösse, SHA-256, Schlüssel im Objektspeicher, gesperrt bis, Eingangskanal, Absender, Eingangszeitpunkt | Unveränderbar; Inhalt liegt im Objektspeicher mit Objektsperre |
| `beleg_verknuepfung` | Beleg, Buchung, Aktion (verknüpfen, lösen), Zeitpunkt | Nur anfügen; der aktuelle Stand ergibt sich aus der letzten Aktion |
| `archiv_kette` | Laufnummer pro Mandant, Art (Beleg, Zugriff, verknüpfen, lösen, Siegel), Inhalt, Prüfwert des Vorgängers, eigener Prüfwert | Unveränderbar; jeder Eingang, jeder Abruf und jede Verknüpfung ist ein Glied. Glieder der Art Siegel stammen aus der täglichen Versiegelung bis Sprint 6; neue entstehen nicht mehr |
| `archiv_kopf` | Letzte Laufnummer und letzter Prüfwert pro Mandant | |
| `archiv_anker` | Je Glied: Signatur (Ed25519), Kennung des Schlüssels, Ablageort im Objektspeicher, gesperrt bis, Zeitpunkt der Versiegelung, Vermerk «nachgetragen» | Unveränderbar; die Datenbank schliesst keine Transaktion ab, die ein Glied ohne Anker hinterlässt |
| `siegel_schluessel` | Öffentlicher Schlüssel (Ed25519) | Unveränderbar |

**Sofortige Versiegelung.** Die Datenbank bildet jedes Glied selbst (Trigger). Vor dem Abschluss der Transaktion signiert die API das Glied (Mandant, Nummer, Prüfwert, Zeitpunkt der Versiegelung) mit Ed25519 und legt es als Objekt `<Mandant>/kette/<Nummer>-<Prüfwert>.json` im Speicher mit Objektsperre ab; der Anker hält Signatur und Ablageort fest. Fehlt der Anker, verweigert die Datenbank den Abschluss (`versiegelung_fehler`): ohne Siegel kein Glied, kein Beleg, kein Abruf. Die Sperrfrist der Glieder ist dieselbe wie bei Belegen (10 Jahre ab Ende des Geschäftsjahres des Eintrags).

## Lieferantenrechnungen (seit Sprint 16)

| Tabelle | Wichtige Angaben | Regeln |
| --- | --- | --- |
| `lieferantenrechnung` | Status (`wird_gelesen`, `bereit`, `erfasst`, `verworfen`, `fehler`), Beleg (das PDF), Lauf des Lesens, Grund eines Fehlers; Maske: Lieferant, Typ (Rechnung, Gutschrift), Kopftext, Rechnungsnummer, Rechnungsreferenz, Rechnungsdatum, Buchungsdatum, Währung, Netto, Brutto, Zahlungsbedingung, fällig am, IBAN, IBAN-Referenz, Kontierungszeilen; Buchung, erfasst von und am | Gleiche Rechnungsnummer beim gleichen Lieferanten nur einmal (eindeutiger Index, verworfene ausgenommen); ein Beleg gehört zu höchstens einer nicht verworfenen Rechnung; eine erfasste oder verworfene Rechnung ist nicht mehr änderbar; wird der Buchungsentwurf gelöscht, ist die Rechnung wieder `bereit`; beim Freigeben der Buchung wird das PDF in der Prüfwert-Kette mit ihr verknüpft |
| `rechnung_lesung` | Je gelesenem Wert: Rechnung, Lauf, Feld, Position (bei Positionsfeldern), laufende Nummer (bei mehreren IBAN oder MWST-Sätzen), Wert, Wortlaut, Seite, Quelle (`agent`, `qr`, `gerechnet`), Agent, Confidence des Agents, Confidence nach den Prüfungen von Rebell, Grund, «nicht gelesen», Verweis auf den Modellaufruf | Nur anlegen und lesen; Änderungen in der Maske überschreiben die Lesungen nicht; bei «Nochmals lesen» bleiben die Lesungen früherer Läufe erhalten |
| `unternehmen.ki_auslesen_aktiv` | Schalter «Rechnungen durch KI auslesen» | Vorgabe aus; nur der Inhaber ändert ihn |

Die Funktion `rebell.rechnungen_lesen_abgebrochen()` setzt nach einem Neustart des Dienstes Rechnungen, die noch auf `wird_gelesen` stehen, auf `fehler`.

## Protokolle

| Tabelle | Wichtige Angaben | Regeln |
| --- | --- | --- |
| `aenderung` | Tabelle, Datensatz, Aktion (anlegen, ändern, löschen), vorher, nachher, Absender, Weg, Zeitpunkt | Unveränderbar; wird von der Datenbank selbst geschrieben |
| `modell_aufruf` | Agent, Zweck, Modell, Version der Anweisungen, Tokens, Kosten in USD, Dauer, Ergebnis | Unveränderbar; Grundlage für das Monatslimit des Modell-Gateways |
