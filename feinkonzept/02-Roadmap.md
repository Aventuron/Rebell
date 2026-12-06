# Roadmap: Funktionen auf Sprints und Releases

Stand 6.12.2026 · Entwurf Phase 1, Prioritäten von Reto bestätigt (6.12.2026), Freigabe an Gate G2

Grundlage: Grobkonzept (Produkt, Stufe 1) und Projektplan (8 Sprints à 2 Wochen vom 8.2. bis 28.5.2027, Beta 1 ab 31.5., Go-Live 12.7.2027). Termine und Umfang ändert nur Reto.

## Releases

| Release | Wann | Wer nutzt es | Inhalt |
| --- | --- | --- | --- |
| R0 Fundament | Ende Sprint 2 (19.3.2027) | nur Agenten, Testdaten | Mandanten, Benutzer, Journal, Kontenplan, Berichte, Archiv, API und MCP-Grundgerüst |
| R1 Beta 1 | Ende Sprint 8 (28.5.2027) | Reto mit der eigenen Buchhaltung | Alle Muss-Funktionen unten |
| R2 Beta 2 | ca. 14.6.2027 | 5 bis 10 fremde Kunden | R1 plus Korrekturen aus Beta 1, Zwei-Faktor und Verschlüsselung pro Mandant Pflicht |
| R3 Go-Live | 12.7.2027 | alle | R2 auf flow.swiss mit Bedrock EU, Abo-Abrechnung produktiv |
| Nach Go-Live | ab Juli 2027 | alle | Soll- und Kann-Punkte, die nicht in R1 kamen; Französisch |

## Prioritäten (von Reto bestätigt am 6.12.2026)

**Muss** heisst: ohne das kein Beta 1. **Soll** heisst: geplant für R1, darf aber auf R2 oder nach Go-Live rutschen, wenn Sprints länger dauern, ohne dass sich der Go-Live verschiebt. **Kann**: erst nach Go-Live.

| Bereich | Muss (R1) | Soll (R1, darf rutschen) | Kann (nach Go-Live) |
| --- | --- | --- | --- |
| Grundlagen | Mandant mit mehreren Unternehmen, Benutzer und Rollen pro Unternehmen, Zwei-Faktor, Änderungsprotokoll, Row-Level Security | | |
| Journal | Tabellen-Erfassung, KMU-Kontenrahmen, Eröffnung, Storno, wiederkehrende Buchungen, Kostenstellen, Periodenabschluss | Mehrwährung mit ESTV-Kursen | |
| MWST | Effektive Methode und Saldosteuersatz, vereinbart und vereinnahmt, alle Perioden, Privatanteile und Eigenverbrauch, Formular und XML (eCH-0217) | | Übrige Vorsteuerkorrekturen, Margenbesteuerung |
| Eingangsrechnungen | Hochladen, Foto, Mail-Eingang, Micro-Agents, Validierung, Bestätigungsliste | | |
| Ausgangsrechnungen | QR-Rechnung (CHF, EUR), Leistungsstamm, sofort offener Posten, Import fremder Rechnungen per CSV und API | Mahnwesen (Entwürfe, Versand nach Freigabe) | Offerten, eBill, Peppol |
| Bank | camt.053/054, Zuordnung zu offenen Posten mit Skonto, Teilzahlung, Differenzen | Zahlungslauf pain.001 | Direkte Bankanbindung |
| Archiv | Prüfwert, Kette, tägliche Versiegelung, Objektsperre, PDF/A, Verknüpfung mit Buchung | | Volltextsuche über Jahre |
| Abschluss | Monats- und Quartalsabschluss mit Checkliste; Jahresabschluss Einzelfirma, GmbH, AG mit Anhang-Entwurf | | Vergleich Vorjahr |
| Datenübernahme | Banana-Export (Excel/CSV), Excel/CSV, Abstimmung der Salden | | Banana-Datei direkt (.ac2, nach Lizenzprüfung), lokaler Assistent, bexio, CashCtrl |
| Löhne | Import Lohnjournal (CSV, PDF), Buchung durch Hauptbuchbuchhalter | | |
| Agenten | Vier Buchhalter-Agenten, Kontrolleur, Audit-Begleiter, Protokoll mit Begründung, "Was meine Agenten heute getan haben" | Steuer-Audit-Begleiter, Controller und CFO (einfach) | Controller und CFO voll (Stufe 2) |
| Zugänge | Treuhänder- und Revisorenzugang lesend, Datenpaket auf Knopfdruck | | |
| API und MCP | REST, GraphQL lesend, MCP-Werkzeuge der Muss-Abläufe, API-Schlüssel mit Entwurf/Direkt-Schalter | Webhooks | Konnektoren |
| Betreiber | Admin-Panel (Kunden eröffnen, sperren, Pakete), Datenexport pro Kunde | Übersicht KI-Kosten und Fehler pro Kunde | Auswertungen über alle Kunden |
| Abo und Support | | Abo-Abrechnung mit Mahnwesen, Support-Agent | |

Abo-Abrechnung und Support-Agent stehen unter Soll, weil sie für Beta 1 (nur Reto) nicht gebraucht werden. Spätestens zum Go-Live müssen sie laufen (G5: Zahlungsabwicklung getestet).

## Sprints (Vorschlag)

| Sprint | Zeitraum | Ziel | Kernabläufe |
| --- | --- | --- | --- |
| 1 | 8.2. bis 19.2. | Fundament: Mandanten, Benutzer, Rollen, Zwei-Faktor, Row-Level Security, Kontenplan, MWST-Codes, Buchen über die API (Entwurf, Buchen, Storno, Idempotenz), Protokoll, MCP- und Gateway-Grundgerüst | |
| 2 | 22.2. bis 5.3. | Journal im Raster, Geschäftspartner, Kostenstellen, Saldenliste, Bilanz, Erfolgsrechnung, Archiv mit Prüfwert-Kette, Datenübernahme | 8 Datenübernahme |
| 3 | 8.3. bis 19.3. | Kreditorenbuchhalter mit Micro-Agents, Mail-Eingang, Test mit 200 eigenen Belegen (Kosten pro Beleg) | 1 Eingangsrechnungen |
| 4 | 22.3. bis 2.4. | Debitorenbuchhalter, QR-Rechnung, offene Posten, Mahnentwürfe | 2 und 3 Ausgangsrechnungen |
| 5 | 5.4. bis 16.4. | Bankbuchhalter, camt-Import, Zuordnung, Zahlungslauf | 4 Zahlungen abgleichen |
| 6 | 19.4. bis 30.4. | MWST vollständig mit XML, Monats- und Quartalsabschluss, Lohnjournal, Mehrwährung | 5 Periodenabschluss, 6 MWST |
| 7 | 3.5. bis 14.5. | Jahresabschluss mit Anhang-Entwurf, Datenpaket, Lesezugänge, Kontrolleur | 7 Jahresabschluss |
| 8 | 17.5. bis 28.5. | Begleiter, Admin-Panel, Abo-Abrechnung, Support-Agent, Bereitschaft Beta 1 | |

Sprint 8 ist am vollsten; darum stehen dort die Soll-Punkte, die rutschen dürfen. Nach dem Test mit 200 Belegen (Sprint 3) bekommt Reto einen neuen Preisvorschlag, falls die KI-Kosten deutlich über der Schätzung liegen.

## Abhängigkeiten ausserhalb der Entwicklung

| Was | Bis wann | Wer |
| --- | --- | --- |
| Name gewählt, Marke angemeldet | Ende März 2027 | Reto |
| Beta-2-Kunden angesprochen | ab April 2027 | Reto |
| AGB, Beta-Vereinbarung, Datenschutz | vor G4 (28.5.2027) | Compliance-Agent, Reto |
| Anbieter Zahlungen, E-Mail, Zeitstempel gewählt | G2 | Reto |
| 200 eigene Belege von Retos GmbH für den Test | Sprint 3 (8.3.2027) | Reto |
