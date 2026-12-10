# Datenmodell (Kern)

Stand 6.12.2026 · Entwurf Phase 1, fachliche Durchsicht durch Reto

Dieses Dokument beschreibt die Daten, die Rebell speichert, und die Regeln, die die Datenbank selbst durchsetzt. Feldlisten sind Beispiele und nicht abschliessend; Details entstehen mit den Intents. Die technischen Namen folgen im Repository.

## Grundsätze

1. **Jede Tabelle trägt die Mandanten-ID**, Row-Level Security lässt nur Zeilen des angemeldeten Mandanten zu. Buchhaltungsdaten tragen zusätzlich die Unternehmens-ID; die Berechtigung pro Unternehmen prüft die API.
2. **Gebuchtes ist unveränderbar.** Die Datenbank verweigert Änderungen und Löschungen an gebuchten Buchungen, Belegen und Protokollen. Korrektur nur durch Storno und Neubuchung.
3. **Soll gleich Haben** wird beim Buchen von der Datenbank geprüft (pro Buchung und pro Währung in der Buchhaltungswährung).
4. **Beträge als Dezimalzahlen** mit zwei Nachkommastellen, Kurse mit acht. Jeder Betrag hat eine Währung.
5. **Wer, wann, warum:** Jede Zeile weiss, wer sie erfasst hat (Benutzer, eigener Agent oder externer Agent über API-Schlüssel) und wer freigegeben hat.
6. **Gültigkeit über Zeit:** MWST-Sätze, Kurse und Saldosteuersätze haben ein "gültig ab"; alte Werte werden nie überschrieben.

## Übersicht

| Bereich | Objekte |
| --- | --- |
| Mandant und Zugang | Mandant, Unternehmen, Benutzer, Berechtigung, API-Schlüssel, Agenten-Einstellung, Lesezugang (Treuhänder, Revisor) |
| Stammdaten | Konto, MWST-Code mit Sätzen, Kostenstelle, Geschäftspartner, Bankverbindung, Leistung, Währungskurs |
| Perioden | Geschäftsjahr, Periode, MWST-Periode |
| Journal | Buchung (Kopf), Buchungszeile |
| Offene Posten | Offener Posten, Ausgleich |
| Rechnungen | Ausgangsrechnung mit Positionen, Mahnung |
| Bank | Bankkonto, Bankauszug, Bankbewegung, Zahlungsauftrag |
| MWST | MWST-Abrechnung mit Ziffern |
| Archiv | Beleg, Beleg-Verknüpfung, Ketteneintrag, Versiegelung |
| Agenten | Agenten-Handlung (Protokoll), Rückfrage, Begleiter-Gespräch |
| Protokoll | Änderung, Zugriff |
| Betrieb | Paket, Abo, Verbrauch, Support-Zugriff |

## Mandant und Zugang

| Objekt | Wichtige Angaben (Beispiele) | Regeln |
| --- | --- | --- |
| Mandant | Name, Paket, Status (Test, aktiv, gesperrt, gekündigt mit Datum), Schlüssel für Belege, Führung der Geschäftspartner (zentral oder dezentral) | Kündigung startet 90 Tage Exportfrist; danach Schlüssel löschen |
| Unternehmen | Name, Rechtsform (Einzelfirma, GmbH, AG), UID, MWST-Nummer, Buchhaltungswährung (CHF), Geschäftsjahr-Beginn, MWST-Methode (effektiv, Saldosteuersatz), Abrechnungsart (vereinbart, vereinnahmt), Periodizität (Quartal, Semester, Jahr), Saldosteuersätze mit Gültigkeit, Kursart für Fremdwährungen (Monatsmittel oder Tageskurs ESTV, Entscheid Reto, 6.12.2026) | Mehrere pro Mandant; erstes im Paket |
| Benutzer | Name, E-Mail, Zwei-Faktor | Gehört zu genau einem Mandanten; Treuhänder und Revisor als eigener Typ (gratis) |
| Berechtigung | Benutzer, Unternehmen, Rolle (Inhaber, Buchhalter, Lesend), erlaubte Agenten | Pro Unternehmen |
| Lesezugang | Treuhänder oder Revisor, Unternehmen, Perioden, gültig bis | Nur lesend, jeder Zugriff protokolliert |
| API-Schlüssel | Bezeichnung, Rechte, "direkt buchen" ja/nein, Agentenname und Avatar für externe Agenten | Standard: nur Entwürfe |
| Agenten-Einstellung | Unternehmen, Agent, Handlung, Stufe (Entwurf oder allein), Schwellen (z. B. Differenz bis CHF x) | Nur Handlungen, die laut KI-Rollen umstellbar sind |

## Stammdaten

| Objekt | Wichtige Angaben (Beispiele) | Regeln |
| --- | --- | --- |
| Konto | Nummer, Bezeichnung (mehrsprachig), Art (Aktiv, Passiv, Aufwand, Ertrag), Gruppe im KMU-Kontenrahmen, Währung, Standard-MWST-Code, Sammelkonto Debitoren/Kreditoren ja/nein, Kostenstelle Pflicht ja/nein, MWST-Pflicht ja/nein (F10) | Konto mit Bewegungen nicht löschbar, nur sperrbar |
| MWST-Code | Kürzel, Art (Umsatzsteuer, Vorsteuer Material/Dienstleistung, Vorsteuer Investitionen, Bezugsteuer, Privatanteil, Eigenverbrauch, steuerbefreit, ausgenommen), Ziffer im ESTV-Formular, Konto für die Steuer | Satz kommt aus der Satztabelle nach Datum |
| MWST-Satz | Satzart (Normal, reduziert, Beherbergung), Prozent, gültig ab | Aus den Angaben der ESTV; vor Umsetzung geprüft |
| Kostenstelle | Nummer, Bezeichnung, aktiv | Pro Unternehmen |
| Zahlungsbedingung | Kürzel, Bezeichnung, Tage netto, bis zwei Skontostufen (Tage, Prozent), Vorauszahlung, Raten (Prozent, Tage), aktiv | Pro Unternehmen; Skonto Stufe 2 später und mit kleinerem Satz; Raten zusammen 100 %; nie gelöscht, nur deaktiviert (F10, aus Retos Schema Buha, Entscheid Reto 10.12.2026) |
| Geschäftspartner, globaler Teil | Name, Adresse, UID, MWST-Nummer, Sprache, Bankverbindungen | Nur bei zentraler Führung, gilt für alle Unternehmen des Mandanten (Entscheid Reto, 6.12.2026, analog SAP) |
| Geschäftspartner, lokaler Teil | Unternehmen, Rolle Kunde und/oder Lieferant, Sammelkonto, Zahlungsbedingung als Kunde und als Lieferant, Mahnsperre, Standard-Konto, -MWST-Code und -Kostenstelle, Mahnverfahren | Immer pro Unternehmen; bei dezentraler Führung stehen hier auch die Angaben des globalen Teils |
| Bankverbindung | Partner, IBAN oder QR-IBAN, gültig ab | Änderung der IBAN ist Stufe C (nur Mensch) |
| Leistung | Bezeichnung, Preis, Einheit, MWST-Code, Ertragskonto | Für Ausgangsrechnungen |
| Währungskurs | Währung, Datum oder Monat, Kursart (Tag, Monatsmittel, Stichtag), Kurs, Quelle (ESTV oder manuell) | Nie überschrieben |
| Stichtagsbewertung | Unternehmen, Stichtag, bewertete Konten und offene Posten in Fremdwährung, Kurs, Kursdifferenz, erzeugte Buchung | Vorschlag durch den Hauptbuchbuchhalter als Entwurf, beim Monats- oder Jahresabschluss (Entscheid Reto, 6.12.2026) |

## Perioden

| Objekt | Regeln |
| --- | --- |
| Geschäftsjahr | Beginn, Ende, Status (offen, abgeschlossen); Eröffnung aus Vorjahr oder Datenübernahme |
| Periode | Monat, Status (offen, abgeschlossen); in abgeschlossener Periode wird nicht mehr gebucht |
| MWST-Periode | Nach Periodizität des Unternehmens; Status (offen, abgerechnet, eingereicht) |

## Journal

Die Oberfläche zeigt das Journal wie Banana als eine Zeile mit Soll, Haben und Betrag. Gespeichert wird jede Buchung als Kopf mit mindestens zwei Zeilen; damit sind auch Sammelbuchungen (eine Rechnung auf mehrere Konten oder MWST-Sätze) möglich.

| Objekt | Wichtige Angaben (Beispiele) | Regeln |
| --- | --- | --- |
| Buchung | Unternehmen, Datum (Buchungsdatum, bestimmt die Periode), Belegdatum, Steuerdatum (beide standardmässig gleich dem Buchungsdatum, F10), Belegnummer, Text, Status (Entwurf, gebucht, storniert), storniert durch, Storno von, Idempotenz-Schlüssel, erfasst von, freigegeben von und wann, Quelle (Oberfläche, API, Agent, Import) | Entwurf änderbar; gebucht unveränderbar; Idempotenz-Schlüssel eindeutig pro Unternehmen; Belegnummer lückenlos pro Unternehmen, vergeben erst beim Buchen, nicht schon beim Entwurf (Entscheid Reto, 6.12.2026); Storno standardmässig mit Datum der Originalbuchung, wählbar, nur in offener Periode (Entscheid Reto, 6.12.2026) |
| Buchungszeile | Konto, Soll oder Haben, Betrag in Buchhaltungswährung, Betrag und Kurs in Fremdwährung, MWST-Code, MWST-Betrag, Bezug MWST (Zeile, zu der die Steuer gehört), Kostenstelle, offener Posten | Summe Soll gleich Summe Haben; MWST gerundet pro Beleg und Steuersatz (Entscheid Reto, 6.12.2026) |

## Offene Posten, Rechnungen, Bank

| Objekt | Wichtige Angaben (Beispiele) | Regeln |
| --- | --- | --- |
| Offener Posten | Art (Debitor, Kreditor), Partner, Rechnungsnummer, Betrag, Währung, Fälligkeit, Skonto, Referenz (QR oder SCOR), Status | Entsteht aus einer gebuchten Rechnung; MWST-Anteil gespeichert für vereinnahmtes Entgelt |
| Ausgleich | Offener Posten, Zahlung (Bankbewegung oder Buchung), Betrag, Skonto, Differenz, Kursdifferenz | Teilzahlungen = mehrere Ausgleiche |
| Ausgangsrechnung | Kunde, Positionen, Sprache, Währung (QR nur CHF, EUR), QR-Daten, PDF im Archiv, Status (Entwurf, freigegeben, versendet) | Nummer lückenlos pro Unternehmen (Entscheid Reto, 6.12.2026) |
| Mahnung | Offener Posten, Stufe, Datum, Gebühr | Versand nach Freigabe |
| Bankkonto | IBAN, Konto im Kontenplan, Währung | |
| Bankauszug | Datei (camt), Zeitraum, Anfangs- und Endsaldo | Anfangssaldo = Endsaldo des Vorauszugs; Datei als Beleg im Archiv |
| Bankbewegung | Datum, Betrag, Gegenpartei, Referenz, Status (offen, zugeordnet, gebucht) | Doppelte Bewegungen erkannt |
| Zahlungsauftrag | Offene Posten, Ausführungsdatum, Datei (pain.001), Status | Freigabe immer durch Menschen |

## MWST

| Objekt | Regeln |
| --- | --- |
| MWST-Abrechnung | Unternehmen, MWST-Periode, Methode, Ziffern mit Beträgen, Abstimmung mit dem Hauptbuch (Differenzen müssen erklärt sein), XML nach eCH-0217, Status (Entwurf, abgeschlossen, eingereicht). Nach "abgeschlossen" sind Buchungen dieser Periode mit MWST gesperrt; Korrekturen fliessen in die nächste Abrechnung oder in eine Korrekturabrechnung aus der Abstimmung zum Jahresende (Entscheid Reto, 6.12.2026) |

## Archiv

| Objekt | Regeln |
| --- | --- |
| Beleg | Original und PDF/A im Objektspeicher (Pfad pro Mandant, verschlüsselt), SHA-256, Eingangskanal (Upload, Foto, E-Mail, API, MCP), Eingangszeitpunkt, erkannter Text, erkannte Felder; unveränderbar |
| Beleg-Verknüpfung | Beleg mit Buchung, offenem Posten, Partner, Periode; jede Änderung ist ein Ketteneintrag |
| Ketteneintrag | Laufnummer pro Mandant, Art (Beleg, Verknüpfung, Protokoll, Zugriff), Prüfwert des Inhalts, Prüfwert des Vorgängers |
| Versiegelung | Pro Tag: Prüfwert über alle Ketteneinträge des Tages, qualifizierter Zeitstempel |

## Agenten und Protokolle

| Objekt | Regeln |
| --- | --- |
| Agenten-Handlung | Agent, Micro-Agent, Zeitpunkt, Grundlage mit Fundstelle, Ergebnis, Sicherheitswert, Validierung (welche Regel grün oder rot), Begründung, Modell, Version der Anweisungen, Kosten, Freigabe oder Korrektur durch wen und wann. Unveränderbar, in der Kette, 10 Jahre mit der Buchung |
| Rückfrage | Agent, Gegenstand, Frage mit Begründung, Antwort, Status |
| Begleiter-Gespräch | Benutzer, Begleiter, Fragen und Antworten; nicht Teil der Buchhaltung; Aufbewahrung legt Reto mit den AGB fest |
| Änderung | Wer, was, wann, über welchen Weg (Oberfläche, API-Schlüssel, Agent), vorher und nachher; in der Kette |
| Zugriff | Lesezugriffe von Treuhänder, Revisor, Support und Betreiber |

## Betrieb (Admin-Panel)

| Objekt | Regeln |
| --- | --- |
| Paket, Abo | Paket, Preis, Rabatt, weitere Unternehmen, Testphase, Zahlungsstatus |
| Verbrauch | Pro Monat: Belege, Speicher, KI-Kosten, Fehler der Agenten |
| Support-Zugriff | Zustimmung des Kunden, Zweck, gültig bis; ohne gültige Zustimmung kein Zugriff, auch nicht für Reto |

## Fachfragen an Reto (alle entschieden am 6.12.2026)

1. ~~Belegnummern~~ Entschieden (Reto, 6.12.2026): lückenlos pro Unternehmen, für Journal und Ausgangsrechnungen.
2. ~~Storno-Datum~~ Entschieden (Reto, 6.12.2026): standardmässig das Datum der Originalbuchung, bei Bedarf ein anderes Datum. Ist die Periode der Originalbuchung abgeschlossen, muss ein Datum in einer offenen Periode gewählt werden.
3. ~~MWST-Rundung~~ Entschieden (Reto, 6.12.2026): pro Beleg und Steuersatz.
4. ~~Fremdwährungskurse~~ Entschieden (Reto, 6.12.2026): wählbar pro Unternehmen (Monatsmittelkurs oder Tageskurs der ESTV). Zusätzlich Bewertung zum Stichtagskurs an einem gewählten Stichtag (Monats- oder Jahresabschluss). Voreingestellt ist der Stichtagskurs: Kurs der ESTV am Datum des Geschäftsfalls, und die Stichtagsbewertung beim Abschluss ist eingeschaltet (Entscheid Reto, 6.12.2026, so gelesen).
5. ~~Korrektur eingereichter MWST-Abrechnungen~~ Entschieden (Reto, 6.12.2026): beides, Korrektur in der nächsten Abrechnung und Korrekturabrechnung aus der Abstimmung zum Jahresende.
6. ~~Geschäftspartner~~ Entschieden (Reto, 6.12.2026): analog SAP, pro Mandant einstellbar. Zentral: globaler Teil auf Mandantenebene plus lokaler Teil pro Unternehmen. Dezentral: nur lokale Stammdaten pro Unternehmen.
