# Intent F10: Ergänzungen aus Buha

- Kernablauf: Stammdaten und Journal (Grundlage für K1 bis K6)
- Zuständiger Agent: keiner (Stammdaten); genutzt von Kreditoren-, Debitoren- und Hauptbuchbuchhalter
- Priorität: Soll (R1)
- Status: von Reto bestätigt (10.12.2026)
- Geprüfte Fachstände: MWSTG Art. 40 (Entstehung der Steuerforderung); vor der Umsetzung der MWST-Abrechnung (K6) bei der ESTV erneut prüfen
- Quelle: Prüfung von Retos früherem Datenbankschema Buha (10.12.2026); Entscheid Reto: Rebell-Modell bleibt Basis, die Ideen aus Buha kommen dazu

## Absicht
Reto will die bewährten Ideen aus seinem früheren Schema Buha in Rebell haben, damit Fälligkeit, Skonto und die MWST-Zuordnung von Anfang an sauber sind.

## Ergebnis
- Eine Buchung hat neben dem Buchungsdatum ein Belegdatum und ein Steuerdatum. Beide entsprechen standardmässig dem Buchungsdatum.
- Zahlungsbedingungen werden als Stamm pro Unternehmen geführt: Tage netto, bis zu zwei Skontostufen, Vorauszahlung und Raten (als Untertabelle). Sie werden am Kunden und am Lieferanten hinterlegt.
- Der Kunde bekommt eine Mahnsperre.
- Konten bekommen das Flag «MWST-Pflicht».

## Akzeptanzkriterien
1. Bei Raten erzwingt die Datenbank, dass die Summe genau 100 % ergibt.
2. Die Skontotage der Stufe 2 sind grösser als die der Stufe 1. Der Satz liegt zwischen 0 und 100 %.
3. Eine Buchung auf ein Konto mit MWST-Pflicht ohne MWST-Code lehnt die Datenbank ab.
4. Nach dem Buchen sind Beleg- und Steuerdatum unveränderbar. Die Periode richtet sich weiter nach dem Buchungsdatum.
5. Alles ist über REST, MCP und GraphQL (lesend) erreichbar, und die Mandantentrennung ist getestet.

## Grenzen
Keine Fälligkeitsberechnung und keine offenen Posten (die kommen mit Sprint 4), kein Mahnlauf, keine Liefersperre, kein Konzernkontenplan.

## Fachregeln
Bei vereinbartem Entgelt bestimmt das Steuerdatum (Rechnungsdatum) die MWST-Periode (MWSTG Art. 40). Bei vereinnahmtem Entgelt bestimmt sie die Zahlung.

## Spezifikation (abgeleitet)

**Datenmodell (Migration 0008).**
- `buchung.belegdatum`, `buchung.steuerdatum` (Pflicht; Trigger setzt beim Anlegen das Buchungsdatum ein). Bestehende Buchungen erhalten beide gleich dem Buchungsdatum. Unveränderbar nach dem Buchen über die bestehende Regel für gebuchte Buchungen.
- Im Entwurf folgen Beleg- und Steuerdatum einer Änderung des Buchungsdatums, solange sie bisher gleich waren und nicht ausdrücklich angegeben werden.
- Storno: Belegdatum wie das Original; Steuerdatum wie das Original, ausser das Storno hat ein eigenes Datum (dann dieses, damit die Korrektur in die MWST-Periode des Stornos fällt).
- `zahlungsbedingung` (pro Unternehmen, Kürzel eindeutig) mit Checks: Stufe nur mit Tagen und Prozent, Stufe 2 nur mit Stufe 1, später und mit kleinerem Satz, Skonto innerhalb der Zahlungsfrist, Vorauszahlung mit 0 Tagen und ohne Skonto. Nie gelöscht, nur deaktiviert.
- `zahlungsbedingung_rate` (Nr. 1 bis 12, Prozent, Tage): Summe genau 100 %, lückenlos nummeriert, Fälligkeiten aufsteigend; geprüft am Ende der Transaktion (Constraint-Trigger), damit sich Raten als Ganzes ersetzen lassen.
- `geschaeftspartner_rolle.zahlungsbedingung_kunde_id`, `zahlungsbedingung_lieferant_id` (nur Bedingungen desselben Unternehmens), `mahnsperre`.
- `konto.mwst_pflicht`: beim Buchen muss jede Zeile auf einem solchen Konto einen MWST-Code tragen (Fehler `mwst_code_fehlt`). Gilt nur, wenn das Unternehmen mit MWST abrechnet; ein Storno ist ausgenommen (übernimmt die Codes des Originals).
- Row-Level Security und Änderungsprotokoll wie die übrigen Stammdaten.

**REST.** `GET/POST /v1/unternehmen/{id}/zahlungsbedingungen`, `GET/PATCH …/zahlungsbedingungen/{zb}`; `PATCH …/konten/{nummer}` mit `mwstPflicht`; Geschäftspartner mit `zahlungsbedingungKundeId`, `zahlungsbedingungLieferantId`, `mahnsperre`; Buchung mit `belegdatum`, `steuerdatum`. Neue Fehlercodes `mwst_code_fehlt`, `zahlungsbedingung_ungueltig`.

**GraphQL (lesend).** `zahlungsbedingungen`, `Konto.mwstPflicht`, Felder am Geschäftspartner, `Buchung.belegdatum/steuerdatum`.

**MCP.** `zahlungsbedingungen_auflisten`, `zahlungsbedingung_anlegen`; `buchung_erfassen` mit `belegdatum`, `steuerdatum` und `mwstCodeId` pro Zeile.

**Nicht in diesem Intent.** Felder in der Web-Oberfläche (folgen mit der Erfassung von Rechnungen, K1 bis K3).
