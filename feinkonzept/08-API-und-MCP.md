# API-Beschreibung und MCP-Werkzeuge

Stand 6.12.2026 · Entwurf Phase 1, zur Kenntnis für Reto. Die vollständige OpenAPI-Beschreibung entsteht daraus im Repository (api/) und wird pro Intent ergänzt.

Grundlage: Grobkonzept, Abschnitt "API und MCP" (REST schreibt und liest, GraphQL nur lesend, MCP liest über GraphQL und schreibt über REST, gleiche Rechte überall).

## Regeln für alle Aufrufe

| Regel | Umsetzung |
| --- | --- |
| Version | Pfad `/v1/...`; Änderungen nur additiv; alte Versionen mindestens 24 Monate |
| Anmeldung | Sitzung (Weboberfläche), API-Schlüssel pro Mandant, OAuth 2.1 (MCP und externe Werkzeuge) |
| Unternehmen | Jeder Aufruf für Buchhaltungsdaten nennt das Unternehmen: `/v1/unternehmen/{id}/...`; die Berechtigung wird pro Unternehmen geprüft |
| Schreiben | POST anlegen, buchen, stornieren; PATCH nur Entwürfe und Stammdaten; DELETE nur Entwürfe |
| Idempotenz | Jeder schreibende Aufruf trägt den Kopf `Idempotency-Key`; derselbe Schlüssel zweimal ergibt dasselbe Ergebnis, nie eine Doppelbuchung |
| Absender | Jeder Aufruf steht im Änderungsprotokoll mit Absender (Benutzer, eigener Agent, API-Schlüssel) |
| Entwurf oder direkt | Standard ist Entwurf; direkt buchen nur, wenn der API-Schlüssel oder die Agenten-Einstellung es erlaubt |
| Fehler | Einheitlich nach RFC 9457 (Problem Details) mit fachlichem Code, z. B. `periode_abgeschlossen`, `soll_ungleich_haben`, `iban_abweichend` |
| Listen | Seitenweise mit Cursor; Filter nach Datum, Konto, Partner, Agent, Status |
| Beträge | Als Zeichenkette mit zwei Nachkommastellen ("1234.50") plus Währung, nie als Gleitkommazahl |
| Ereignisse | Webhooks: beleg.eingegangen, buchung.erstellt, rechnung.bezahlt, mwst_periode.abgeschlossen (Soll) |

## REST-Ressourcen (Übersicht)

| Bereich | Ressourcen und wichtigste Aktionen | Intent |
| --- | --- | --- |
| Zugang | mandant, unternehmen, benutzer, berechtigungen, api-schluessel, agenten-einstellungen, lesezugaenge | Fundament |
| Stammdaten | konten, mwst-codes, mwst-saetze (lesend), kostenstellen, partner (global und lokal), bankverbindungen, leistungen, kurse | Fundament |
| Perioden | geschaeftsjahre (eröffnen, abschliessen), perioden (abschliessen), mwst-perioden | K5, K7 |
| Journal | buchungen (Entwurf anlegen, ändern, buchen, stornieren), buchungen/{id}/protokoll | alle |
| Belege | belege (hochladen, lesen, verknüpfen), belege/{id}/erkennung, belege/{id}/original, belege/{id}/pdfa | K1 |
| Kreditoren | eingangsrechnungen (aus Beleg erzeugen, bestätigen), zahlungslaeufe (vorschlagen, Datei erzeugen nach Freigabe) | K1, K4 |
| Debitoren | ausgangsrechnungen (Entwurf, freigeben, versenden, Gutschrift), ausgangsrechnungen/import, mahnungen | K2, K3 |
| Offene Posten | offene-posten, ausgleiche | K3, K4 |
| Bank | bankkonten, bankauszuege (camt hochladen), bankbewegungen (zuordnen, buchen) | K4 |
| MWST | mwst-abrechnungen (erstellen, abstimmen, abschliessen, xml) | K6 |
| Abschluss | abschluss-checklisten, stichtagsbewertungen, jahresabschluesse (Bilanz, Erfolgsrechnung, Anhang-Entwurf), datenpakete | K5, K7 |
| Berichte | berichte/saldenliste, bilanz, erfolgsrechnung, kontoauszug, mwst, kostenstellen (PDF, Excel, JSON) | alle |
| Datenübernahme | uebernahmen (Datei hochladen, Zuordnung Konten, Abstimmung, produktiv setzen) | K8 |
| Löhne | lohnjournale (hochladen, verbuchen) | K5 |
| Agenten | rueckfragen (beantworten), agenten/aktivitaeten ("Was meine Agenten heute getan haben"), begleiter/gespraeche | alle |
| Archiv | archiv/kette (prüfen), archiv/versiegelungen, archiv/export | K7 |
| Admin (nur Betreiber) | admin/mandanten (eröffnen, sperren, schliessen), admin/abos, admin/rabatte, admin/exporte, admin/support-zugriffe, admin/verbrauch | Admin-Panel |

## GraphQL (nur lesend)

Ein Schema für alles Lesbare: Unternehmen, Konten mit Saldo und Bewegungen, Buchungen mit Zeilen, Belegen und Protokoll, Partner mit offenen Posten, MWST-Abrechnungen, Berichte. Begrenzung von Tiefe (z. B. 6 Ebenen) und Kosten pro Abfrage; Mandanten-ID setzt das System. Typische Abfrage eines Agenten: "Konto 1100 mit allen offenen Posten, je mit Beleg und letzter Mahnung".

## MCP-Werkzeuge

Jedes Werkzeug ruft die API mit den Rechten des Aufrufers auf. Schreibende Werkzeuge erzeugen standardmässig Entwürfe. Die Spalte "Autonomie" verweist auf 03-KI-Rollen.md.

| Werkzeug | Was es tut | Liest/Schreibt | Autonomie |
| --- | --- | --- | --- |
| beleg_hochladen | PDF oder Foto ins Archiv, Erkennung starten | Schreibt | A |
| beleg_lesen | Erkannte Felder mit Sicherheitswert und Fundstelle | Liest | A |
| buchung_vorschlagen | Konto, MWST-Code, Kostenstelle mit Begründung | Liest | A |
| buchung_erfassen | Buchung als Entwurf oder direkt, mit Beleg | Schreibt | B, A wenn erlaubt |
| buchung_stornieren | Storno einer gebuchten Buchung (Datum wählbar, nur offene Periode) | Schreibt | B |
| buchungen_freigeben | Mehrere Entwürfe nach Bestätigung buchen | Schreibt | B (Benutzer bestätigt) |
| partner_suchen | Kunde oder Lieferant finden, inkl. UID-Prüfung | Liest | A |
| partner_vorschlagen | Neuen Partner als Vorschlag anlegen | Schreibt | B |
| rechnung_erstellen | Ausgangsrechnung mit QR-Teil als Entwurf | Schreibt | A (Entwurf) |
| rechnung_versenden | Freigegebene Rechnung versenden | Schreibt | B, A wenn erlaubt |
| mahnung_vorschlagen | Mahnstufe und Termin vorschlagen | Schreibt | A (Entwurf); Versand Stufe 1 A wenn erlaubt |
| bank_einlesen | camt-Datei übernehmen | Schreibt | A |
| bank_abgleichen | Bewegungen den offenen Posten zuordnen | Schreibt | B, A für eindeutige Zuordnungen wenn erlaubt |
| zahlungslauf_vorschlagen | Fällige Rechnungen mit Skonto und Liquidität | Liest | A (Vorschlag); Datei nur nach Freigabe |
| konto_abfragen | Saldo, Bewegungen, offene Posten | Liest | A |
| bericht_erstellen | Bilanz, Erfolgsrechnung, MWST-Bericht, Kostenstellen | Liest | A |
| mwst_pruefen | Plausibilitätsprüfung mit Liste der Auffälligkeiten | Liest | A |
| mwst_abrechnung_erstellen | Formular und XML als Entwurf | Schreibt | A (Entwurf); Einreichen immer Mensch |
| abschluss_checkliste | Stand der Prüfpunkte einer Periode | Liest | A |
| periode_abschliessen | Periode abschliessen, wenn alle Prüfpunkte grün | Schreibt | B, A wenn erlaubt (frühestens x. Tag) |
| rueckfragen_auflisten | Offene Rückfragen der Agenten | Liest | A |
| rueckfrage_beantworten | Antwort des Benutzers an den Agenten | Schreibt | Benutzer |
| datenpaket_erstellen | Paket für Treuhänder oder Revisor | Liest | A |

Nicht als MCP-Werkzeug angeboten: Zahlungen auslösen, IBAN ändern, Geschäftsjahr abschliessen, MWST einreichen, Forderungen abschreiben, Admin-Funktionen.

## Nächste Schritte

- Pro Intent die OpenAPI-Pfade mit Feldern, Beispielen und Fehlercodes ausschreiben (im Repository, ab Bestätigung der Intents).
- MCP-Werkzeuge mit Ein- und Ausgabeschema beschreiben; die Beschreibungstexte der Werkzeuge sind zugleich Anweisungen für fremde KI-Assistenten und werden deshalb sorgfältig formuliert.
