# Intent-Katalog: die acht Kernabläufe

Stand 6.12.2026 · Entwurf Phase 1. Jeder Intent wird von Reto bestätigt; erst dann leiten die Agenten Spezifikation und Tests ab. Nach G2 liegt jeder Intent als eigene Datei im Repository (intents/).

Für alle Intents gelten die Definition of Done im Projektplan, das Datenmodell (04-Datenmodell.md) und die Autonomie-Regeln (03-KI-Rollen.md). Feldlisten sind Beispiele, nicht abschliessend. Gesetzes- und Normstände werden vor der Umsetzung an der offiziellen Quelle geprüft und im Intent vermerkt.

| # | Intent | Agent | Priorität | Paket (Vorschlag) | Status |
| --- | --- | --- | --- | --- | --- |
| K1 | Eingangsrechnungen verbuchen | Kreditorenbuchhalter | Muss | 3 | von Reto bestätigt (6.12.2026) |
| K2 | Ausgangsrechnungen erstellen | Debitorenbuchhalter | Muss | 4 | von Reto bestätigt (6.12.2026) |
| K3 | Ausgangsrechnungen verbuchen | Debitorenbuchhalter | Muss | 4 | von Reto bestätigt (6.12.2026) |
| K4 | Zahlungen abgleichen und verbuchen | Bankbuchhalter | Muss | 5 | von Reto bestätigt (6.12.2026) |
| K5 | Monats- oder Quartalsabschluss buchen | Hauptbuchbuchhalter | Muss | 6 | von Reto bestätigt (6.12.2026) |
| K6 | MWST-Abrechnung erstellen | Hauptbuchbuchhalter | Muss | 6 | von Reto bestätigt (6.12.2026) |
| K7 | Jahresabschluss ohne Treuhänder | Hauptbuchbuchhalter | Muss | 7 | von Reto bestätigt (6.12.2026) |
| K8 | Datenübernahme aus Drittsystemen | Hauptbuchbuchhalter | Muss | 2 | von Reto bestätigt (6.12.2026) |

Fundament-Intents (Sprint 1, Dateien in intents/F1 bis F5): F1 Mandant, Unternehmen, Benutzer und Rollen; F2 Kontenplan und MWST-Codes; F3 Buchen über die API; F4 Änderungsprotokoll; F5 MCP- und Modell-Gateway-Grundgerüst. Status: von Reto bestätigt (6.12.2026).

---

## K1 Eingangsrechnungen verbuchen

**Absicht.** Sandra und Leo wollen Lieferantenrechnungen nicht mehr abtippen. Sie fotografieren den Beleg, laden ihn hoch oder leiten die Mail weiter, und Rebell erledigt den Rest bis zur Bestätigung.

**Ergebnis.** Der Beleg liegt unveränderbar im Archiv. Daraus ist ein Buchungsentwurf mit Kreditor, Beträgen, MWST, Konto, Kostenstelle und offenem Posten entstanden. Unsichere Felder sind markiert und begründet. Sandra bestätigt in einer Liste, bei Freigabe "direkt buchen" bucht der Agent selbst, wenn alle Felder grün sind.

**Akzeptanzkriterien**
1. 20 Belege sind in unter 10 Minuten erfasst und bestätigt (vom Upload bis zur Buchung, gemessen mit Retos Testbelegen).
2. Als sicher markierte Felder sind in mindestens 98 % korrekt (Test mit 200 eigenen Belegen von Retos GmbH).
3. Mindestens 90 % der Buchungsvorschläge (Konto, MWST-Code, Kostenstelle) werden ohne Korrektur übernommen, sobald für den Lieferanten mindestens drei frühere Buchungen bestehen (Entscheid Reto, 6.12.2026).
4. Doppelt eingereichte Rechnungen (gleicher Lieferant, Nummer und Betrag) werden in 100 % der Prüffälle erkannt und nicht doppelt gebucht.
5. QR-Referenz, IBAN und QR-IBAN werden mit Prüfziffer validiert; eine IBAN, die vom Lieferantenstamm abweicht, erzeugt immer eine Rückfrage.
6. Belege in Deutsch, Französisch, Italienisch und Englisch werden gelesen.
7. Jede Handlung steht mit Begründung, Fundstelle, Modell und Freigabe im Protokoll.

**Grenzen.** Löst nie eine Zahlung aus. Überschreibt keine bestehenden Lieferanten-Stammdaten und ändert nie eine IBAN; neue Lieferanten nur als Vorschlag. Bucht nie in eine abgeschlossene Periode.

**Fachregeln.** MWST-Satz aus dem Beleg, sonst Vorschlag aus dem Lieferantenstamm; Vorsteuer nur bei Belegen, die die Anforderungen an Rechnungen nach MWSTG erfüllen (Merkmale vor Umsetzung bei der ESTV prüfen, fehlende Merkmale markieren). Rundung MWST pro Beleg und Steuersatz. Fremdwährung nach Kursart des Unternehmens. Bei vereinnahmtem Entgelt wird die Vorsteuer erst mit der Zahlung wirksam.

**Priorität.** Muss für R1.

## K2 Ausgangsrechnungen erstellen

**Absicht.** Sandra und Leo wollen eine korrekte QR-Rechnung in unter zwei Minuten, ohne Word-Vorlage und ohne Nummern von Hand.

**Ergebnis.** Der Debitorenbuchhalter erstellt aus Kunde, Leistungsstamm und Vorlage eine Rechnung mit QR-Teil als PDF/A. Nach Freigabe wird sie versendet und gleichzeitig verbucht (K3).

**Akzeptanzkriterien**
1. Eine Rechnung mit bis zu 10 Positionen ist in unter 2 Minuten erstellt und freigegeben.
2. Der QR-Teil besteht alle Prüfbeispiele der Swiss Payment Standards (geltende Version der Implementation Guidelines QR-Rechnung, vor Umsetzung prüfen); nur strukturierte Adressen.
3. QR-Teil nur in CHF und EUR; andere Währungen erhalten eine Rechnung ohne QR-Teil mit IBAN.
4. Rechnungsnummern laufen lückenlos pro Unternehmen; die Nummer wird bei der Freigabe vergeben.
5. MWST-Ausweis pro Satz; bei MWST-pflichtigen Unternehmen enthält die Rechnung die nötigen Angaben (MWST-Nummer usw.).
6. Rechnungen in Deutsch; Vorlage mehrsprachig vorbereitet.

**Grenzen.** Versand nur nach Freigabe (ausser der Inhaber schaltet den Versand nach Vorlage frei). Freigegebene Rechnungen werden nie geändert, nur durch Gutschrift korrigiert.

**Fachregeln.** QR-Referenz oder SCOR mit Prüfziffer; QR-IBAN nur mit QR-Referenz. MWST-Satz aus Leistungsstamm und Datum der Leistung.

**Priorität.** Muss für R1.

## K3 Ausgangsrechnungen verbuchen

**Absicht.** Jede Rechnung soll ohne Handarbeit als offener Posten in der Buchhaltung stehen, auch Rechnungen aus anderen Programmen.

**Ergebnis.** Eigene Rechnungen werden bei der Freigabe gebucht (Debitor an Ertrag und MWST). Rechnungen aus anderen Programmen kommen per CSV-Import oder API und werden gleich verbucht.

**Akzeptanzkriterien**
1. 100 % der in Rebell erstellten Rechnungen stehen sofort als offener Posten mit Buchung.
2. Ein CSV-Import mit 500 Rechnungen läuft in unter einer Minute; fehlerhafte Zeilen werden einzeln mit Grund gemeldet, der Rest wird übernommen.
3. Der gleiche Import zweimal erzeugt keine Doppelbuchungen (Idempotenz).
4. Gutschriften reduzieren den offenen Posten und die MWST korrekt.

**Grenzen.** Importierte Rechnungen werden nicht versendet. Keine Abschreibung von Forderungen durch den Agenten.

**Fachregeln.** Vereinbartes Entgelt: Umsatzsteuer mit der Rechnung; vereinnahmtes Entgelt: mit der Zahlung. Mehrwährung nach Kursart des Unternehmens.

**Priorität.** Muss für R1.

## K4 Zahlungen abgleichen und verbuchen

**Absicht.** Sandra will Zahlungen nicht mehr von Hand ausbuchen und den Kontoauszug abhaken.

**Ergebnis.** Der Bankbuchhalter liest camt.053/054 ein, ordnet ein- und ausgehende Zahlungen den offenen Posten zu, erkennt Skonto, Teilzahlungen, Gebühren und Kursdifferenzen und gibt den Rest an den Hauptbuchbuchhalter oder als Rückfrage weiter.

**Akzeptanzkriterien**
1. Mindestens 95 % der Zahlungen mit QR-Referenz oder SCOR werden automatisch richtig zugeordnet; insgesamt mindestens 85 % aller Bewegungen (in Beta 1 messen und Ziel bestätigen; Entscheid Reto, 6.12.2026).
2. Eine doppelt eingelesene Datei erzeugt keine doppelten Bewegungen.
3. Anfangssaldo jedes Auszugs stimmt mit dem Endsaldo des Vorauszugs; sonst Rückfrage.
4. Nach dem Abgleich stimmt der Saldo des Bankkontos in Rebell mit dem Endsaldo des Auszugs überein.
5. Differenzen über der Schwelle des Kunden werden nie automatisch ausgebucht.

**Grenzen.** Löst keine Zahlung aus. Ein Zahlungslauf (pain.001) braucht immer die Freigabe eines Menschen.

**Fachregeln.** Skonto mit MWST-Korrektur auf Umsatz bzw. Vorsteuer. Vereinnahmtes Entgelt: MWST entsteht mit der Zahlung. Kursdifferenzen bei Zahlungen in Fremdwährung.

**Priorität.** Muss für R1 (Zahlungslauf Soll).

## K5 Monats- oder Quartalsabschluss buchen

**Absicht.** Sandra soll Fehler nicht erst Ende Jahr finden. Der Abschluss jeder Periode soll in unter einer Stunde gehen.

**Ergebnis.** Der Hauptbuchbuchhalter führt eine Checkliste: wiederkehrende Buchungen, Abgrenzungen, Abschreibungen, Löhne aus dem Lohnjournal, Kontenabstimmung, Stichtagsbewertung der Fremdwährungen, MWST-Abstimmung. Sind alle Prüfpunkte grün, wird die Periode abgeschlossen.

**Akzeptanzkriterien**
1. Abschluss einer Monatsperiode in unter einer Stunde Zeit des Benutzers, alle Prüfpunkte grün.
2. Prüfpunkte (von Reto bestätigt, 6.12.2026): Zwischenkonten leer, Bank und offene Posten abgestimmt, Vorzeichen plausibel, wiederkehrende Buchungen gebucht, Lohnjournal gebucht, Stichtagsbewertung gebucht, frühestens am eingestellten Tag des Folgemonats (Voreinstellung 5.).
3. Nach dem Abschluss ist jede Buchung in diese Periode gesperrt.
4. Der Agent schliesst nur selbst ab, wenn der Inhaber das eingeschaltet hat und alle Prüfpunkte grün sind; sonst schlägt er vor.

**Grenzen.** Kein Abschluss des Geschäftsjahrs durch den Agenten. Abgrenzungen und Abschlussbuchungen bleiben Entwürfe bis zur Freigabe.

**Fachregeln.** Stichtagskurs als Voreinstellung (Entscheid Reto, 6.12.2026). Abschreibungen als Abschlussbuchung, keine Anlagenbuchhaltung.

**Priorität.** Muss für R1.

## K6 MWST-Abrechnung erstellen

**Absicht.** Sandra und Leo wollen die MWST-Abrechnung nicht mehr aus Banana ins ESTV-Formular übertragen. Sie soll in 15 Minuten fertig sein und keine Nachfragen der ESTV auslösen.

**Ergebnis.** Der Hauptbuchbuchhalter stimmt Umsätze und Vorsteuer gegen das Hauptbuch ab, erstellt Formular und XML für die ESTV und listet Auffälligkeiten. Der Benutzer reicht ein.

**Akzeptanzkriterien**
1. Abrechnung in unter 15 Minuten Zeit des Benutzers.
2. Alle Prüffälle aus den Beispielen der ESTV ergeben die richtigen Ziffern, für effektive Methode und Saldosteuersatz, vereinbartes und vereinnahmtes Entgelt, Quartal, Semester und Jahr.
3. Privatanteile und Eigenverbrauch als Standardbuchungen vorhanden und in den Prüffällen richtig abgerechnet.
4. Das XML ist gültig nach eCH-0217 (geltende Version vor Umsetzung prüfen) und wird vom ePortal der ESTV angenommen (Test in Beta 1 mit Retos GmbH).
5. Jede Differenz zwischen Hauptbuch und Abrechnung ist erklärt oder blockiert den Abschluss der Abrechnung.
6. Korrekturen nach dem Einreichen: in der nächsten Abrechnung oder als Korrekturabrechnung aus der Abstimmung zum Jahresende (Entscheid Reto, 6.12.2026).

**Grenzen.** Reicht nie selbst bei der ESTV ein. Keine Margenbesteuerung und keine übrigen Vorsteuerkorrekturen im MVP.

**Fachregeln.** Sätze nach Datum aus der Satztabelle (Satzänderungen sind politisch in Diskussion; vor Umsetzung bei der ESTV prüfen). Saldosteuersätze pro Unternehmen mit Gültigkeit.

**Priorität.** Muss für R1.

## K7 Jahresabschluss ohne Treuhänder

**Absicht.** Sandra und Leo wollen den Jahresabschluss ohne wochenlanges Warten und ohne Treuhänderrechnung, und Treuhänder und Revisor sollen alles auf Knopfdruck bekommen.

**Ergebnis.** Der Hauptbuchbuchhalter führt durch Abgrenzungen, Abschreibungen, Rückstellungen und Stichtagsbewertung, erstellt Bilanz und Erfolgsrechnung, für GmbH und AG einen Entwurf des Anhangs, und das Datenpaket für Treuhänder und Revisionsgesellschaft.

**Akzeptanzkriterien**
1. Abschluss in unter einem Tag Zeit des Benutzers, wenn die Perioden abgeschlossen sind.
2. Gliederung von Bilanz und Erfolgsrechnung nach OR (Mindestgliederung, vor Umsetzung prüfen); Anhang-Entwurf für GmbH und AG mit den Pflichtangaben nach OR Art. 959c für kleine Unternehmen (Entscheid Reto, 6.12.2026; Liste vor Umsetzung prüfen).
3. Datenpaket mit Journal, Hauptbuch, Saldenliste, Bilanz, Erfolgsrechnung, offenen Posten, MWST-Abrechnungen, Änderungsprotokoll, Privatanteilen, Abgrenzungen und Belegarchiv mit Prüfwert-Kette, als PDF/A und CSV.
4. Eröffnung des Folgejahrs mit Saldovorträgen, die mit der Schlussbilanz übereinstimmen.
5. Prüffälle für Einzelfirma, GmbH und AG grün; von Reto fachlich abgenommen.

**Grenzen.** Keine Steuererklärung, keine Revision, keine Beurteilung von Opting-out im Einzelfall (der Audit-Begleiter bereitet nur vor). Abschluss des Geschäftsjahrs nur durch einen Menschen.

**Fachregeln.** OR Art. 957 ff.; Abschreibungen als Abschlussbuchung.

**Priorität.** Muss für R1.

## K8 Datenübernahme aus Drittsystemen

**Absicht.** Wer von Banana oder Excel wechselt, soll in unter 10 Minuten produktiv sein, ohne neu zu erfassen.

**Ergebnis.** Der Hauptbuchbuchhalter übernimmt Kontenplan, Stammdaten, Saldovorträge und offene Posten aus Banana-Exporten (Excel/CSV) oder Excel und zeigt eine Abstimmung: Salden je Konto vorher und nachher. Erst wenn alles aufgeht, wird das Unternehmen produktiv.

**Akzeptanzkriterien**
1. Übernahme eines Banana-Exports in unter 10 Minuten Zeit des Benutzers.
2. Alle Kontosalden stimmen nach der Übernahme mit dem Quellsystem überein; jede Differenz ist markiert und blockiert den Produktivstart.
3. Konten aus fremden Kontenplänen werden dem KMU-Kontenrahmen zugeordnet; unklare Zuordnungen als Rückfrage.
4. Offene Posten mit Kunde bzw. Lieferant, Fälligkeit und Referenz übernommen.
5. Getestet mit mindestens drei echten Banana-Exporten (Retos GmbH und anonymisierte Testdaten).

**Grenzen.** Kein Direktimport der Banana-Datei (.ac2) bis die Lizenzprüfung vorliegt. Keine Daten aus Retos Treuhandpraxis.

**Fachregeln.** Saldovorträge zum Beginn des Geschäftsjahrs; MWST-Codes werden auf die Codes von Rebell abgebildet.

**Priorität.** Muss für R1.

---

## Fachfragen zum Katalog (alle entschieden am 6.12.2026)

1. ~~K1~~ Entschieden (Reto, 6.12.2026): 90 % ohne Korrektur gilt ab drei früheren Buchungen pro Lieferant.
2. ~~K4~~ Entschieden (Reto, 6.12.2026): 95 % bei Referenzzahlungen, 85 % insgesamt, in Beta 1 messen und bestätigen.
3. ~~K5~~ Entschieden (Reto, 6.12.2026): Liste wie oben, mit dem Prüfpunkt "x. Tag des Folgemonats erreicht".
4. ~~K7~~ Entschieden (Reto, 6.12.2026): Pflichtangaben nach OR Art. 959c für kleine Unternehmen.

Quellen: [ESTV, MWST-Steuersätze](https://www.estv.admin.ch/de/mwst-steuersaetze-schweiz), [SIX, Implementation Guidelines QR-Rechnung v2.4](https://www.six-group.com/dam/download/banking-services/standardization/qr-bill/ig-qr-bill-v2.4-de.pdf), [eCH-0217](https://www.ech.ch/sites/default/files/imce/eCH-Dossier/eCH-Dossier_PDF_Publikationen/Hauptdokument/STAN_d_REP_2024_02_09_eCH-0217_V1.0.1_E-MWST.pdf)
