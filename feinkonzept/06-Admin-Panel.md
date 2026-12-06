# Admin-Panel für den Betreiber

Stand 6.12.2026 · Entwurf Phase 1, Freigabe durch Reto

Grundlage: Grobkonzept, Abschnitt Produkt ("Admin-Panel für Reto"). Das Admin-Panel ist eine eigene Weboberfläche, die dieselbe API mit eigenen Admin-Rechten nutzt. Es ist nur mit Zwei-Faktor-Login erreichbar und hat keinen Zugang zu Buchhaltungsdaten ohne Zustimmung des Kunden.

## Benutzer des Admin-Panels

| Wer | Rechte |
| --- | --- |
| Reto | Alle Funktionen unten |
| Finanz-Agent (ab Go-Live) | Lesend: Abos, Zahlungen, Verbrauch; schreibend nur Rechnungen und Mahnstufe 1 und 2 |
| Betriebs-Agent | Lesend: Verbrauch, Fehler, technische Kennzahlen; keine Kundendaten |
| Support-Agent | Lesend: Paket und Status des Kunden, der anfragt; Mandant nur mit gültiger Zustimmung |

## Funktionen

| # | Funktion | Was genau | Priorität | Autonomie |
| --- | --- | --- | --- | --- |
| A1 | Kunden eröffnen | Mandant anlegen (Name, Paket, Testphase, erster Inhaber), Einladung per E-Mail; Selbstbedienung über die Anmeldung läuft über dieselbe Funktion | Muss | Selbstbedienung automatisch; manuell durch Reto |
| A2 | Kunden sperren und entsperren | Sperre mit Grund (z. B. Zahlungsverzug nach Mahnstufe 3, Missbrauch); gesperrt heisst lesen und exportieren ja, buchen nein | Muss | Nur Reto |
| A3 | Kunden schliessen | Kündigung erfassen, 90 Tage Exportfrist, zwei Erinnerungen vor Ablauf, danach Löschung durch Vernichten des Mandantenschlüssels, Löschprotokoll | Muss | Ablauf automatisch; Löschung erst nach Bestätigung durch Reto |
| A4 | Pakete und Obergrenzen | Paket (Start, Plus, Beta 2), weitere Unternehmen, Obergrenzen Belege und Speicher, Testphase verlängern | Muss | Nur Reto |
| A5 | Preise und Rabatte | Preis pro Kunde überschreiben, Rabatt mit Grund und Enddatum; Beta-2-Kunden: 3 Gratismonate ab Go-Live | Muss | Nur Reto (Rabatt über 20 % ohnehin Reto) |
| A6 | Datenexport pro Kunde | Ganzer Mandant als CSV, JSON, Belege original und PDF/A, Protokolle; Link mit Ablaufdatum an den Inhaber | Muss | Auf Anfrage des Kunden; Auslösen durch Reto |
| A7 | Übersicht pro Kunde | Belege pro Monat, Speicher, KI-Kosten, Abo-Zahlungen, Fehler der Agenten, letzte Anmeldung | Soll | Lesen |
| A8 | Support-Zugriff | Anfrage an den Kunden, Zustimmung mit Zweck und Dauer, Zugriff befristet und protokolliert; Kunde sieht im Protokoll, was angeschaut wurde | Muss | Nur mit Zustimmung des Kunden |
| A9 | Protokoll des Admin-Panels | Jede Handlung im Admin-Panel unveränderbar protokolliert (wer, was, wann, Grund) | Muss | Automatisch |
| A10 | Systemmeldungen | Mitteilung an alle oder einzelne Kunden (z. B. Wartung) | Kann | Nur Reto |

## Was das Admin-Panel bewusst nicht kann

- Buchhaltungsdaten eines Kunden ansehen oder ändern ohne gültige Zustimmung des Kunden (A8).
- Gebuchtes ändern oder löschen, auch nicht für Reto.
- Daten vor Ablauf der 90 Tage nach Kündigung löschen, ausser der Kunde verlangt es schriftlich.

## Offene Punkte

- Zahlungsanbieter (für A5 und die Abo-Abrechnung) wird in 07-Abklaerungen.md gewählt.
- Kennzahlen über alle Kunden (Auswertungen) sind laut Grobkonzept "später".
