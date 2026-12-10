# Roadmap: Funktionen auf Sprints und Releases

Stand 6.12.2026 · Entwurf Phase 1, Prioritäten von Reto bestätigt (6.12.2026), Freigabe an Gate G2

Grundlage: Grobkonzept (Produkt, Stufe 1) und Projektplan. Termine und Umfang ändert nur Reto.

**Planänderung (Reto, 10.12.2026):** Die MVP-Entwicklung läuft dynamisch. Reto bestimmt vor jedem Sprint, was hineinkommt; die Sprint-Tabelle unten ist nur noch ein Vorschlag, wie sich die Arbeit bündeln lässt, ohne feste Reihenfolge und ohne Termine. Prioritäten (Muss, Soll, Kann) und Releases gelten weiter. Marketing und Erstkunden (Namenswahl, Beta-2-Kunden) sind zurückgestellt, bis Reto sie wieder aufnimmt. Auch Beta 2, Umzug auf flow.swiss und Go-Live haben keine festen Termine mehr (Entscheid Reto, 10.12.2026). Ursprünglich geplant waren 8 Sprints vom 8.2. bis 28.5.2027, Beta 1 ab 31.5., Umzug 3./4.7., Go-Live 12.7.2027.

## Releases

| Release | Wann | Wer nutzt es | Inhalt |
| --- | --- | --- | --- |
| R0 Fundament | mit Sprint 2 (Dezember 2026) | nur Agenten, Testdaten | Mandanten, Benutzer, Journal, Kontenplan, Berichte, Archiv, API und MCP-Grundgerüst |
| R1 Beta 1 | wenn alle Muss-Funktionen gebaut sind; offen, Reto entscheidet (bisher 28.5.2027) | Reto mit der eigenen Buchhaltung | Alle Muss-Funktionen unten |
| R2 Beta 2 | offen, hängt am zurückgestellten Erstkunden-Teil (bisher ca. 14.6.2027) | 5 bis 10 fremde Kunden | R1 plus Korrekturen aus Beta 1, Zwei-Faktor und Verschlüsselung pro Mandant Pflicht |
| R3 Go-Live | offen, Reto entscheidet (bisher 12.7.2027) | alle | R2 auf flow.swiss mit Bedrock EU, Abo-Abrechnung produktiv |
| Nach Go-Live | nach R3 | alle | Soll- und Kann-Punkte, die nicht in R1 kamen; Französisch |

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

## Mögliche Sprint-Inhalte (Vorschlag, keine feste Reihenfolge)

Reto wählt vor jedem Sprint aus diesen Paketen oder bestimmt etwas anderes. Die Nummern dienen nur als Bezug.

| Paket | Stand | Ziel | Kernabläufe |
| --- | --- | --- | --- |
| 1 | erledigt als Sprint 1 (abgenommen 6.12.2026) | Fundament: Mandanten, Benutzer, Rollen, Zwei-Faktor, Row-Level Security, Kontenplan, MWST-Codes, Buchen über die API (Entwurf, Buchen, Storno, Idempotenz), Protokoll, MCP- und Gateway-Grundgerüst | |
| 2 | läuft als Sprint 2 (ab 7.12.2026) | Journal im Raster, Geschäftspartner, Kostenstellen, Saldenliste, Bilanz, Erfolgsrechnung, Archiv mit Prüfwert-Kette, Datenübernahme | 8 Datenübernahme |
| 3 | offen | Kreditorenbuchhalter mit Micro-Agents, Mail-Eingang, Test mit 200 eigenen Belegen (Kosten pro Beleg) | 1 Eingangsrechnungen |
| 4 | offen | Debitorenbuchhalter, QR-Rechnung, offene Posten, Mahnentwürfe | 2 und 3 Ausgangsrechnungen |
| 5 | offen | Bankbuchhalter, camt-Import, Zuordnung, Zahlungslauf | 4 Zahlungen abgleichen |
| 6 | offen | MWST vollständig mit XML, Monats- und Quartalsabschluss, Lohnjournal, Mehrwährung | 5 Periodenabschluss, 6 MWST |
| 7 | offen | Jahresabschluss mit Anhang-Entwurf, Datenpaket, Lesezugänge, Kontrolleur | 7 Jahresabschluss |
| 8 | offen | Begleiter, Admin-Panel, Abo-Abrechnung, Support-Agent, Bereitschaft Beta 1 | |

Paket 8 ist am vollsten; darum stehen dort die Soll-Punkte, die rutschen dürfen. Nach dem Test mit 200 Belegen (Paket 3) bekommt Reto einen neuen Preisvorschlag, falls die KI-Kosten deutlich über der Schätzung liegen.

## Abhängigkeiten ausserhalb der Entwicklung

| Was | Bis wann | Wer |
| --- | --- | --- |
| Name gewählt, Marke angemeldet | zurückgestellt (bisher Ende März 2027) | Reto |
| Beta-2-Kunden angesprochen | zurückgestellt (bisher ab April 2027) | Reto |
| AGB, Beta-Vereinbarung, Datenschutz | vor G4 | Compliance-Agent, Reto |
| Anbieter Zahlungen, E-Mail, Zeitstempel gewählt | G2 | Reto |
| 200 eigene Belege von Retos GmbH für den Test | vor dem Sprint mit Paket 3 | Reto |
