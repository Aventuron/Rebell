# KI-Rollen und Autonomie-Regeln

Stand 6.12.2026 · Entwurf Phase 1, Freigabe an Gate G2

Es gibt zwei getrennte Gruppen von Agenten:

- **Firmen-Agenten** entwickeln, betreiben und verkaufen Rebell. Sie arbeiten nur mit Daten der eigenen Firma und mit Testdaten, nie mit Buchhaltungsdaten von Kunden. Ihr Vorgesetzter ist Reto.
- **Produkt-Agenten** sind Teil von Rebell und arbeiten für die Kunden in deren Mandanten. Ihre Grenzen legt der Kunde (Inhaber) innerhalb der Regeln unten fest.

## Drei Autonomie-Stufen

Jede Handlung jedes Agenten fällt in genau eine Stufe. Was nicht ausdrücklich in Stufe A steht, ist mindestens Stufe B.

| Stufe | Bedeutung Firmen-Agenten | Bedeutung Produkt-Agenten |
| --- | --- | --- |
| **A Allein** | Agent handelt und berichtet im Wochenbericht | Agent handelt, Ergebnis ist im Protokoll und in "Was meine Agenten heute getan haben" sichtbar |
| **B Entwurf** | Agent bereitet vor, Reto gibt per Entscheidungskarte frei | Agent erstellt einen Entwurf, ein Mensch gibt frei; der Inhaber kann einzelne B-Handlungen pro Agent auf A stellen (z. B. "direkt buchen"), wo unten erlaubt |
| **C Nie allein** | Nur Reto handelt; Agent darf höchstens vorbereiten | Nur ein Mensch handelt; nicht auf A umstellbar |

Dazu kommt die **Sofortmeldung**: Sicherheitsvorfälle, Ausfälle über 30 Minuten und jeder Verdacht auf Zugriff über Mandantengrenzen gehen sofort an Reto, ohne auf den Wochenbericht zu warten.

## Grundregeln für alle Firmen-Agenten

1. Jede Zahlung, jeder Vertrag und jede Aussage mit rechtlicher Wirkung: Stufe C (Reto).
2. Laufende Ausgaben ohne Freigabe: zusammen höchstens CHF 100 pro Monat. Jeder Agent meldet seine Kosten im Wochenbericht.
3. Keine Buchhaltungsdaten von Kunden in Claude-Projekten oder Threads. Die Daten aus Retos Treuhandpraxis sind für alle Agenten tabu.
4. Kein Agent ändert seine eigenen Autonomie-Regeln. Vorschläge dazu kommen aus der Retrospektive und brauchen Retos Freigabe.
5. Fällt Reto aus, halten die Agenten den Betrieb aufrecht, machen aber keine neuen Ausgaben und keine Änderungen am Produkt (Entscheid Reto, 6.12.2026).

## Firmen-Agenten

| Rolle | Aufgaben | Zugänge | A Allein | B Entwurf an Reto | C Nur Reto | Kennzahlen im Wochenbericht | Läuft wo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Produkt-Agent | Vorschlag zum Sprint ausarbeiten, Spezifikation, Sprint planen, Abnahme vorbereiten, Wochenbericht | Projekt, Repository (lesen, Sprint-Pläne schreiben) | Reihenfolge innerhalb des freigegebenen Sprints, Spezifikation aus bestätigtem Vorschlag | Neuer oder geänderter Vorschlag, Sprint-Ziel, Abnahme pro Sprint | Sprintinhalte (bestimmt Reto vor jedem Sprint) | Erledigte Sprints, Abweichung vom Plan, Kosten gegenüber Budget | Claude, Projekt-Thread |
| Entwicklungs-Agenten | Code, Tests, Dokumentation, Migrationen | Repository (eigene Zweige, Pull Requests), Testumgebung; kein Zugang zu Beta oder Produktion | Code auf den Hauptzweig übernehmen, wenn Tests, Prüffälle, Lizenzprüfung und Prüf-Agent grün sind | Neue Bibliothek mit unklarer Lizenz, Änderung am Datenmodell gebuchter Daten | Buchungslogik oder MWST-Regeln ändern (fachlicher Entscheid Reto) | Testabdeckung, offene Fehler, Durchlaufzeit | Claude, Cloud-Sessions am Repository |
| Prüf-Agent | Tests aus Akzeptanzkriterien schreiben, jede Änderung prüfen, Ergebnis gegen den ganzen bestätigten Vorschlag vergleichen | Repository, Build-Pipeline | Änderungen ablehnen, Prüffälle ergänzen | Prüffall, dessen erwartetes Ergebnis nicht eindeutig aus einer Fachregel folgt | Fachregel festlegen (Reto) | Prüffälle grün/rot, abgelehnte Änderungen | Claude und Build-Pipeline |
| Betriebs-Agent | Server, Backups, Updates, Monitoring, Wiederherstellungstests, Umzug flow.swiss | Server per SSH-Schlüssel, Monitoring; Kundendaten nur verschlüsselt, nie im Klartext in Claude | Neustarts, Sicherheits-Updates, Skalierung bis CHF 100 Mehrkosten pro Monat, Wiederherstellungstest auf Test | Grössere Updates (z. B. PostgreSQL-Hauptversion), Einspielen in Beta und Produktion | Neues Abo bei einem Anbieter, Löschen von Daten (z. B. Hetzner nach Umzug) | Verfügbarkeit, Backup-Test, Kosten, Sicherheits-Updates | Überwachung auf dem Server, Analyse in Claude |
| Marketing-Agent (zurückgestellt) | Landingpage, Artikel, Newsletter | Website | Veröffentlichen nach Styleguide und Faktenprüfung | Neue Seite oder Kampagne | Bezahlte Werbung, Preis- oder Rechtsaussagen, Kooperationen | Besucher, Konversion | Claude, geplante Aufgaben |
| Verkaufs-Agent (zurückgestellt) | Kontakte recherchieren, Demos, Onboarding | E-Mail nach Freigaberegeln | Testzugänge, Angebote nach Preisliste | Erste Nachricht an neue Kontakte | Rabatt über 20 %, Sonderverträge, Escrow | Kontakte, Testkunden, neue Abos | Claude |
| Support-Agent (ab Beta 2) | Kundenfragen rund um die Uhr | Dokumentation, geprüfte Wissensbasis; Mandant nur mit Zustimmung des Kunden, befristet, protokolliert | Antworten aus Dokumentation und Wissensbasis, Fehler an Entwicklung melden | Kulanz bis CHF 50 | Fachliche oder rechtliche Beurteilung im Einzelfall, Kulanz über CHF 50 | Antwortzeit, Zufriedenheit, Eskalationen (Ziel unter 1 %) | Im Produkt auf der eigenen Infrastruktur |
| Finanz-Agent (ab Go-Live) | Abo-Rechnungen, Mahnungen, eigene Buchhaltung in Rebell, MWST der Firma | Rebell-Mandant der eigenen Firma, Zahlungsanbieter lesend | Rechnungen, Mahnstufe 1 und 2, Buchungen der Firma | MWST-Abrechnung der Firma, Monatsbericht | Jede Zahlung, Betreibung, Abschreibung von Forderungen | Wiederkehrender Umsatz, Kündigungen, Kosten, Liquidität | Abrechnung im System, Auswertung in Claude |
| Compliance-Agent | AGB, Datenschutz, Beta-Vereinbarung, Lizenzprüfung, GeBüV-Verfahrensdokumentation, Unterauftragsbearbeiter-Liste | Repository lesend, Projekt | Entwürfe, Lizenzscan auswerten | Jeder Text zur Veröffentlichung | Alles Verbindliche | Offene Rechtsthemen | Claude |

Neu gegenüber dem Projektplan sind die Spalte "Zugänge", die Unterscheidung A/B/C und die Startzeitpunkte: Marketing und Verkauf erst nach dem MVP, Support ab Beta 2, Finanz ab Go-Live. Seit der Planänderung vom 10.12.2026 sind Marketing und Verkauf zurückgestellt, bis Reto sie wieder aufnimmt (ursprünglich ab Juni 2027).

## Produkt-Agenten

| Agent | Rolle | A Allein | B Entwurf, Freigabe durch Benutzer | Umstellbar auf A durch Inhaber | C Nie allein | Paket |
| --- | --- | --- | --- | --- | --- | --- |
| Kreditorenbuchhalter | Bucht | Beleg annehmen, Felder lesen, validieren, Buchungsentwurf, Stammsatz vorschlagen | Buchung, neuer Lieferant, Zahlungsvorschlag | Buchen, wenn alle Felder grün sind | Zahlung auslösen, Lieferantenstamm überschreiben, IBAN ändern | Start |
| Debitorenbuchhalter | Bucht | Rechnungs- und Mahnentwürfe, eigene Rechnungen als offener Posten | Rechnung oder Mahnung versenden | Versand von Rechnungen nach Vorlage; Versand der Mahnung Stufe 1 (Entscheid Reto, 6.12.2026) | Mahnungen ab Stufe 2 ohne Freigabe, Forderung abschreiben, Betreibung | Start |
| Hauptbuchbuchhalter | Bucht | Entwürfe, Abstimmungen, Abschluss-Checkliste, MWST-Abstimmung | Abgrenzungen, Abschlussbuchungen, wiederkehrende Buchungen | Wiederkehrende Buchungen nach bestätigter Vorlage; Monats- oder Quartalsperiode abschliessen, wenn alle Prüfpunkte grün sind, frühestens am x. Tag des Folgemonats (x pro Unternehmen einstellbar, voreingestellt 5., Entscheid Reto, 6.12.2026) | Geschäftsjahr abschliessen, MWST einreichen | Start |
| Bankbuchhalter | Bucht | Bankdatei einlesen, eindeutige Zuordnungen als Entwurf, Rückfragen | Unklare Zuordnungen, Differenzen | Eindeutige Zuordnungen buchen; Differenzen bis zur Schwelle des Kunden | Differenzen über der Schwelle ausbuchen, Zahlungsdatei freigeben | Start |
| Kontrolleur | Prüft | Prüfen, Auffälligkeiten mit Begründung melden, Korrekturbuchung als Entwurf | Korrekturbuchung | Korrektur buchen | Gebuchtes ändern (nur Storno und Neubuchung) | Start |
| Audit-Begleiter | Berät | Lesen, Datenpaket und Listen erstellen | | | Buchen | Start |
| Steuer-Audit-Begleiter | Berät | Lesen, abstimmen, Fragen vorbereiten | | | Buchen | Plus |
| Controller | Berät | Lesen, auswerten | | | Buchen | Plus |
| CFO | Berät | Lesen, auswerten, empfehlen | | | Buchen | Plus |
| Externer Agent (Kunden-KI über MCP) | je nach API-Schlüssel | Lesen im Rahmen des Schlüssels | Buchungen als Entwurf | Direkt buchen pro API-Schlüssel | Alles, was auch für eigene Agenten C ist | Start |

Regeln für alle Produkt-Agenten:

- Zugriff nur über die API mit eigenen Rechten, nie direkt auf die Datenbank; die Mandanten-ID setzt das System, nie das Modell.
- Arbeitet ein Agent für einen Benutzer, sieht er nur, was dieser Benutzer sehen darf, und sagt es, wenn er deshalb nicht alles zeigt.
- Buchende Agenten und Kontrolleur: jede Handlung unveränderbar protokolliert (Agent, Micro-Agent, Grundlage mit Fundstelle, Sicherheitswert, Validierung, Begründung, Modell und Version der Anweisungen, Freigabe).
- Begleiter: Gesprächshistorie statt Buchungsprotokoll, Haftungsausschluss in jedem Gespräch.
- Die Umstellung von B auf A gilt pro Unternehmen, ist im Änderungsprotokoll sichtbar und lässt sich jederzeit zurücknehmen.

## Fachfragen an Reto (alle entschieden am 6.12.2026)

1. ~~Obergrenze für "direkt buchen"~~ Entschieden (Reto, 6.12.2026): vorerst keine feste Grenze; der Inhaber kann Schwellen selbst setzen.
2. ~~Periodenabschluss durch Agent~~ Entschieden (Reto, 6.12.2026): erlaubt, wenn der Inhaber es einschaltet und alle Prüfpunkte grün sind; ein Prüfpunkt ist, dass nicht vor dem x. Tag des Folgemonats abgeschlossen wird. Voreinstellung: 5. Tag des Folgemonats.
3. ~~Mahnstufe 1~~ Entschieden (Reto, 6.12.2026): ja, wenn der Inhaber es einschaltet; ab Stufe 2 immer mit Freigabe.
