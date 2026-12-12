# Abklärungen aus Phase 0 und Betriebskosten

Stand 6.12.2026 · Entwurf Phase 1. Alle Kosten sind Schätzungen ohne Angebote. Anfragen an Anbieter und weitere Kostenschätzungen sind vorerst zurückgestellt (Reto, 6.12.2026).

## Stand der offenen Punkte (Befundliste Teil D)

| # | Punkt | Stand | Nächster Schritt | Wer |
| --- | --- | --- | --- | --- |
| D1 | **Bedrock EU: welche Claude-Modelle** | Laut AWS (Oktober 2025) sind ab Zürich mindestens Sonnet 4.5 und Haiku 4.5 über das EU-Profil verfügbar (Verarbeitung nur in EU-Regionen und Zürich). Eine Übersicht eines Dritten (Stand November 2026) zeigt in Zürich auch neuere Modelle (u. a. Haiku 5.5, Sonnet 5.5, Opus 5.5), aber nur über Inferenzprofile, ohne Angabe ob EU oder weltweit. AWS empfiehlt, die Zielregionen jedes Profils direkt abzufragen. | Mit einem AWS-Konto die EU-Profile der gewünschten Modelle abfragen (Phase 2, kostenlos). Bis dahin: Prüffälle so bauen, dass sie mit jedem Modell laufen. | Betriebs-Agent, AWS-Konto durch Reto |
| D2 | **Anthropic-API in den USA für Beta 2** | Der Vertrag zur Auftragsbearbeitung von Anthropic enthält einen Schweizer Zusatz (EDÖB als Aufsicht, Schweizer Recht und Gerichte). Zero Data Retention steht nicht darin, sondern muss bei Anthropic beantragt werden. | Zero Data Retention bei Anthropic anfragen; Bekanntgabe ins Ausland in der Beta-Vereinbarung offenlegen (G4). | Compliance-Agent bereitet vor, Reto stellt die Anfrage |
| D3 | **Zahlungsanbieter** | Payrexx (Schweiz) unterstützt wiederkehrende Zahlungen mit Karte und TWINT über gespeicherte Zahlungsmittel und API. Gebühren: Abo plus 0.25 % bis 1 % pro Transaktion zusätzlich zu den Gebühren der Zahlungsmittel; ob dies bei wiederkehrenden Zahlungen gleich gilt, ist offen. Alternative Stripe: verbreitet, TWINT-Abos zu prüfen. | Angebot Payrexx einholen, mit Stripe vergleichen, Reto entscheidet bis G2. | Finanz-Agent bereitet vor, Reto |
| D4 | **E-Mail-Versand und -Empfang** | Gebraucht wird Versand (Rechnungen, Mitteilungen) und Empfang (Belege per Mail, eigene Adresse pro Unternehmen). Schweizer Anbieter bevorzugt (z. B. Infomaniak), europäische Alternativen vorhanden. | Zwei bis drei Anbieter auf Empfang mit Weiterleitung an eine API, Standort und Preis prüfen. | Betriebs-Agent |
| D5 | **Qualifizierter Zeitstempel** | SwissSign ist anerkannte Anbieterin nach ZertES und bietet qualifizierte Zeitstempel über die Standardschnittstelle RFC 3161; nur der Prüfwert wird übermittelt, Daten in der Schweiz. Preis nur auf Offerte. Swisscom bietet qualifizierte Zeitstempel nur zusammen mit Siegeln auf eigenen Plattformen. | Offerte SwissSign für 1 Zeitstempel pro Tag und Mandant (bzw. 1 pro Tag gesamt, je nach Aufbau der Kette) einholen. | Reto (Anfrage an Anbieter) |
| D6 | **flow.swiss Object Lock** | Arbeitsannahme (Reto, 6.12.2026): flow.swiss bietet Object Lock. Keine Angabe in der Dokumentation. | Anfrage später; bis dahin wird mit Object Lock geplant. Prüfwert-Kette und Versiegelung bleiben unabhängig davon. | Reto, später |
| D7 | **Banana-Lizenz für .ac2-Direktimport** | Der Direktimport ist als "Kann" eingestuft (nach Go-Live). Für das MVP genügt der Export aus Banana als Excel/CSV. | Abklärung auf nach Go-Live verschieben. | Compliance-Agent, später |

## Betriebskosten nach Go-Live (vollständig, Schätzung)

Die Rechnung im Grobkonzept (50 Kunden, rund CHF 985 Umsatz, rund CHF 495 Gewinn) enthielt nur Hosting, Zahlungsgebühren und die KI im Produkt. Hier alle Posten pro Monat, CHF exkl. MWST.

| Posten | 20 Kunden | 50 Kunden | Grundlage |
| --- | --- | --- | --- |
| Hosting flow.swiss | 105 | 290 | Grobkonzept (Stufe Start bzw. Produktiv) |
| KI im Produkt (Agenten, Begleiter) | 20 bis 100 | 50 bis 250 | Grobkonzept; Messung im Test mit 200 Belegen |
| Zahlungsanbieter (Abo plus Gebühren) | 20 bis 40 | 30 bis 60 | Annahme; Angebot ausstehend |
| Firmen-Agenten in Claude (Wochenbericht, Marketing, Verkauf, Compliance, Betrieb, Support-Analyse) | 50 bis 150 | 50 bis 150 | Annahme, im Betrieb messen |
| E-Mail-Versand und -Empfang | 10 bis 30 | 10 bis 30 | Annahme |
| Qualifizierter Zeitstempel | 10 bis 50 | 10 bis 50 | Annahme; Offerte ausstehend |
| Versicherung (Haftpflicht Software, Cyber) | 50 bis 150 | 50 bis 150 | Annahme; Entscheid Reto nach der Beta |
| Marke, Domain, Kleines | 5 bis 10 | 5 bis 10 | Marke verteilt auf 10 Jahre |
| **Total** | **rund 270 bis 635** | **rund 495 bis 990** | |
| Umsatz (Durchschnitt rund CHF 20 pro Kunde) | rund 395 | rund 985 | Grobkonzept |
| **Ergebnis** | **rund -240 bis +125** | **rund 0 bis +490** | |

**Folgerung (zur Kenntnis für Reto, kein Entscheid nötig vor G2):**

- Mit den vollständigen Kosten sind die Kosten erst bei rund 25 bis 50 Kunden gedeckt (Mitte der Spanne rund 35), nicht bei 20. Ein Grund ist der Sprung beim Hosting von CHF 105 auf 290 ab rund 20 Kunden.
- Das erste Gewinnziel von CHF 500 pro Monat wird bei 50 Kunden nur im günstigsten Fall erreicht; in der Mitte der Spanne sind es rund 60 bis 80 Kunden.
- Die grössten Unsicherheiten sind die KI-Kosten (Test mit 200 Belegen im Sprint mit dem Kreditorenbuchhalter) und die Versicherung. Nach dem Test bekommt Reto wie vereinbart einen neuen Preisvorschlag, falls nötig.

Quellen: [AWS, Cross-Region Inference ab Zürich](https://aws.amazon.com/blogs/alps/unlocking-ai-flexibility-in-switzerland-a-guide-to-cross-region-inference-for-eu-data-processing-and-model-access/), [AWS, Inferenzprofile](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-support.html), [Bedrock-Modelle in eu-central-2 (Übersicht eines Dritten)](https://aws-bedrock-explorer.com/regions/eu-central-2), [Anthropic, Vertrag zur Auftragsbearbeitung](https://www.anthropic.com/legal/data-processing-addendum), [Payrexx, wiederkehrende Zahlungen](https://payrexx.com/en/content-hub/blog/receive-recurring-payments-with-twint-visa-mastercard-and-more), [Payrexx, Preise](https://payrexx.com/en/pricing), [SwissSign, Zeitstempel](https://www.swisssign.com/en/signaturen/zeitstempel-dienst), [Swisscom, Siegel](https://trustservices.swisscom.com/hubfs/Website%20Files/Documents/Factsheets/German/Fact_Sheet_Siegel-de.pdf)
