# Sprint 2: Journal, Berichte, Archiv

Stand 6.12.2026 · von Reto freigegeben (6.12.2026)

## Eckdaten

| | |
| --- | --- |
| Zeitraum | Montag 7.12. bis Freitag 18.12.2026 (zwei Wochen), im bisherigen Zeitfenster von Sprint 1. Sprint 1 ist inhaltlich am 6.12.2026 fertig geworden (Testbericht). Geplant war Sprint 2 vom 22.2. bis 5.3.2027. |
| Sprint-Ziel | Reto sieht in einer ersten Web-Oberfläche das Journal der Muster GmbH, erfasst und gibt Buchungen dort frei, zieht Saldenliste, Bilanz und Erfolgsrechnung und legt Belege revisionssicher ab: jeder Beleg mit Prüfwert in einer täglich versiegelten Kette, mit der Buchung verknüpft. |
| Grundlage | Roadmap Sprint 2 (feinkonzept/02-Roadmap.md), Datenmodell (04), API und MCP (08), Grenzen aus F3 und F4 |
| Kernabläufe | K8 Datenübernahme beginnt (Teil 1); K1 bis K7 bauen auf Journal, Berichten und Archiv auf |
| Daten | Testdaten; für K8 zusätzlich Banana-Exporte von Retos eigener GmbH, nie aus der Treuhandpraxis |
| Retos Aufwand | rund 3 Stunden: Intents bestätigen (45 Min.), Kontenliste und MWST-Codes durchsehen (45 Min.), Fachfragen (30 Min.), zwei bis drei Banana-Exporte bereitstellen (30 Min.), Abnahme (30 Min.) |
| Kosten | Anteil am Phasenbudget rund CHF 400 bis 900. Neue laufende Kosten nur, falls ein Zeitstempel-Anbieter gewählt wird (Offerte nötig, siehe Abklärungen). |

## Intents (von Reto bestätigt, 6.12.2026)

### F6 Web-Oberfläche und Journal

- **Absicht.** Wer bucht, will die Buchungen sehen und Entwürfe freigeben können, ohne die API zu bedienen.
- **Ergebnis.** Web-Oberfläche (React, gleiche Anmeldung wie heute) mit Unternehmenswahl, Journal im Raster (Tabellen-Erfassung mit Tastatur), Entwürfe prüfen, ändern, freigeben und stornieren; Seite zum Einschalten von Zwei-Faktor.
- **Akzeptanzkriterien.** (1) Eine Buchung mit zwei Zeilen lässt sich nur mit der Tastatur in unter 20 Sekunden erfassen. (2) Ein Entwurf aus Claude lässt sich in der Oberfläche mit einem Klick freigeben; danach hat er eine Belegnummer. (3) Die Oberfläche nutzt ausschliesslich die öffentliche API (keine eigenen Abkürzungen), geprüft durch Tests. (4) Zwei-Faktor lässt sich in der Oberfläche einschalten.
- **Grenzen.** Kein eigenes Design-System über Radix hinaus; Deutsch only; keine mobile Optimierung.
- **Fachregeln.** Wie F3 (Soll gleich Haben, Gebuchtes unveränderbar).
- **Priorität.** Muss (R1).

### F7 Geschäftspartner und Kostenstellen

- **Absicht.** Buchungen sollen Kunden, Lieferanten und Kostenstellen zugeordnet werden können, als Grundlage für offene Posten und Auswertungen.
- **Ergebnis.** Stammdaten Geschäftspartner (Kunde, Lieferant oder beides, Adresse, UID, IBAN) und Kostenstellen; Buchungszeilen können beide tragen; Pflicht-Kostenstelle pro Konto einstellbar.
- **Akzeptanzkriterien.** (1) UID im Format CHE-123.456.789 mit Prüfziffer, IBAN mit Prüfziffer geprüft. (2) Ein Konto mit Pflicht-Kostenstelle lässt sich ohne Kostenstelle nicht buchen (von der Datenbank erzwungen). (3) Über API, GraphQL und MCP erreichbar.
- **Grenzen.** Keine offenen Posten (Sprint 4), keine Dubletten-Erkennung.
- **Fachregeln.** UID nach UID-Register; IBAN nach ISO 13616.
- **Priorität.** Muss (R1).

### F8 Saldenliste, Bilanz und Erfolgsrechnung

- **Absicht.** Wer bucht, will jederzeit sehen, wo das Unternehmen steht.
- **Ergebnis.** Saldenliste, Bilanz und Erfolgsrechnung zu einem Stichtag bzw. Zeitraum, über API, GraphQL, MCP und Oberfläche; Export als PDF und CSV.
- **Akzeptanzkriterien.** (1) Bilanzsumme Aktiven gleich Passiven in 100 % der Prüffälle (Gewinn oder Verlust als Ausgleich). (2) Die Summe der Saldenliste ist null. (3) Gliederung nach OR Art. 959a und 959b, geprüft gegen Retos Vorgabe. (4) Antwort für ein Jahr mit 10 000 Buchungen in unter 2 Sekunden.
- **Grenzen.** Keine Vorjahresspalte (Kann), keine Kostenstellenrechnung.
- **Fachregeln.** OR Art. 959a (Bilanz), 959b (Erfolgsrechnung, Gesamtkostenverfahren); Retos Entscheid zur Gliederung.
- **Priorität.** Muss (R1).

### F9 Belegarchiv mit Prüfwert-Kette

- **Absicht.** Belege sollen zehn Jahre unverändert und nachweisbar aufbewahrt werden, ohne dass sich jemand darum kümmern muss.
- **Ergebnis.** Belege (PDF, Bild) hochladen, mit einer oder mehreren Buchungen verknüpfen; SHA-256 pro Beleg, Prüfwert-Kette pro Mandant inklusive Zugriffs- und Verknüpfungsprotokoll, tägliche Versiegelung; Ablage im Objektspeicher mit Objektsperre.
- **Akzeptanzkriterien.** (1) Jede Veränderung eines Belegs oder eines Kettenglieds wird von der Prüfung erkannt (Prüffälle mit absichtlicher Manipulation). (2) Jeder Zugriff und jede Verknüpfungsänderung steht im Protokoll und ist Teil der Kette. (3) Ein Beleg lässt sich während der Sperrfrist auch mit Administratorrechten nicht löschen. (4) Täglich versiegelt, Ausfall der Versiegelung löst einen Alarm aus.
- **Grenzen.** PDF/A-Umwandlung erst nach der Abklärung (siehe unten); qualifizierter Zeitstempel erst nach Wahl des Anbieters, bis dahin interne Versiegelung mit dem Server-Schlüssel.
- **Fachregeln.** GeBüV (Integrität, Nachvollziehbarkeit, Verfügbarkeit), OR Art. 958f (10 Jahre).
- **Priorität.** Muss (R1).

### K8 Datenübernahme, Teil 1

Bestätigter Intent K8. In diesem Sprint: Kontenplan und Saldovorträge aus einem Banana-Export (Excel/CSV) mit Zuordnung zum KMU-Kontenrahmen und Abstimmung der Salden (AK 2 und 3). Offene Posten (AK 4) folgen mit Sprint 4, sobald es offene Posten gibt.

## Weitere Arbeiten

| Arbeit | Inhalt |
| --- | --- |
| Abklärung PDF/A ohne AGPL | Aus Sprint 1 übernommen; Vorschlag an Reto bis Mitte Sprint |
| Zeitstempel | Qualifizierter Zeitstempel (SwissSign) zurückgestellt (Entscheid Reto, 6.12.2026); Versiegelung vorerst intern, nötig spätestens vor Beta 2 |
| Ausrollen | Testumgebung: Web-Oberfläche als Container hinter Caddy; Ausrollen automatisch bei jedem Stand auf dem Sprint-Zweig (heute braucht es jedes Mal dein Ja auf dem Laptop) |
| Abnahme | Testbericht pro Intent, Review am 18.12. |

## Fachfragen an Reto (im Sprint, einzeln im Chat)

1. Periodenabschluss (offen aus Sprint 1): darf ein Buchhalter eine Periode abschliessen, oder nur der Inhaber?
2. ~~Gliederung von Bilanz und Erfolgsrechnung~~ Entschieden (Reto, 6.12.2026): Mindestgliederung OR 959a/959b als Standard, Detail nach Kontengruppen umschaltbar.
3. Kostenstellen: Pflicht nur für Aufwandskonten, oder frei pro Konto einstellbar?

## Risiken

| Risiko | Gegenmassnahme |
| --- | --- |
| Erste Web-Oberfläche plus Archiv sind viel für zwei Wochen | F6 und F8 haben Vorrang; K8 Teil 1 darf in Sprint 3 rutschen |
| Banana-Exporte unterscheiden sich je nach Version | Mindestens zwei echte Exporte von Retos GmbH früh im Sprint |
| Ohne Zeitstempel-Anbieter kein qualifizierter Nachweis | Kette und Versiegelung jetzt, qualifizierter Zeitstempel als Ergänzung ohne Umbau |
| Festtage nach dem 18.12. | Sprint 3 starte ich erst nach Rücksprache (frühestens 4.1.2027) |
