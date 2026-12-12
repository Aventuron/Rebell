# Sprints

Gearbeitet wird nur in Sprints. Einen Projektplan, eine Roadmap und Intents gibt es nicht mehr (Entscheid Reto, 12.12.2026). Reto bestimmt vor jedem Sprint, was hineinkommt.

## Ablauf

1. Reto beschreibt grob, was er im Sprint will.
2. Claude analysiert die Anforderungen und befragt Reto zu Lücken, Klärungen und Ergänzungen (siehe «Vor dem Start»). In dieser Phase wird noch nichts codiert.
3. Claude fasst das Geklärte als Vorschlag zusammen (Plan, Entwurf). Soll der Technologie-Stack angepasst oder erweitert werden, gehören die Optionen dazu, und Reto bestätigt die Auswahl (siehe «Technologie-Stack»). Reto gibt den Start frei.
4. Claude baut. Reto prüft und bringt Verbesserungen ein, in so vielen Runden wie nötig.
5. Vor der Abnahme geht Claude die Checkliste vor Abschluss durch und legt sie Reto vor.
6. Retos Ok schliesst den Sprint ab. Erst dann wird nach `main` gemergt.

## Vor dem Start: Analyse und Klärung

Retos Beschreibung ist bewusst grob. Bevor Code entsteht, klärt Claude die Anforderungen mit Reto (Vorgabe Reto, 12.12.2026).

- Claude liest die Beschreibung gegen den gebauten Stand (`dokumentation/`, Code, frühere Sprints) und gegen die Grundsätze in `dokumentation/00-Grundlegendes.md`, besonders API-MCP-First.
- Claude befragt Reto zu allem, was offen ist:
  - Lücken: was die Beschreibung nicht regelt, zum Beispiel Sonderfälle, Berechtigungen, Fehlermeldungen, Verhalten bei bestehenden Daten.
  - Klärungen: was sich auf mehrere Arten verstehen lässt, und Fachfragen, die Reto als Treuhänder entscheidet.
  - Ergänzungen: was sinnvoll dazugehört oder ausdrücklich nicht in den Sprint soll.
- Claude stellt die Fragen einzeln, eine pro Nachricht, wo möglich mit einem Vorschlag.
- Zeichnet sich eine Änderung am Technologie-Stack ab, kommt sie schon hier zur Sprache (siehe «Technologie-Stack»).
- Solange Fragen offen sind, wird nichts codiert: kein Code, keine Migration, kein Zweig mit Umsetzung. Lesen, Analysieren und Entwürfe im Thread sind erlaubt.
- Zum Schluss fasst Claude Ziel, Umfang, Abgrenzung und Entscheide zusammen. Erst Retos ausdrückliche Freigabe startet die Umsetzung.
- Die geklärten Anforderungen und Entscheide stehen später im Sprint-Dokument `sprints/sprint-NN.md`.

## Technologie-Stack

Ob der Technologie-Stack angepasst oder erweitert werden muss (neue Bibliothek, neuer Dienst, neuer Anbieter, Wechsel eines Bausteins), klärt Claude vor dem Start und legt es Reto mit dem Vorschlag vor (Schritt 3 im Ablauf).

- Wenn ja: Claude zeigt Reto die Optionen mit Vor- und Nachteilen, Lizenz und Kosten und gibt eine Empfehlung ab. Eingebaut wird erst, was Reto bestätigt hat.
- Zeigt sich der Bedarf erst beim Bauen, gilt dasselbe: zuerst Reto fragen.
- Der bestätigte Entscheid wird im selben Sprint in `dokumentation/01-Technologie-Stack.md` nachgeführt, bei Servern und externen Diensten zusätzlich in `dokumentation/02-Infrastruktur.md`.
- Wenn nein: Im Sprint-Dokument steht ausdrücklich «Technologie-Stack unverändert».

## Definition of Done

Ein Sprint gilt als fertig, wenn alle Punkte erfüllt sind. Die Punkte stammen aus dem früheren Projektplan und wurden im Testbericht von Sprint 1 (`sprint-01-testbericht.md`) so angewendet.

| Punkt | Nachweis |
| --- | --- |
| Tests und Prüffälle grün | lokal und in GitHub Actions |
| Erreichbar über API und MCP | Test pro Endpunkt und Werkzeug |
| Mandantentrennung getestet | Row-Level Security, direkt gegen die Datenbank |
| Lizenzprüfung ohne Befund | CI-Job «Lizenzen und Stückliste» (kein AGPL, GPL, SSPL) |
| Auf der Testumgebung installiert | ausgerollt auf dem Testserver |
| Dokumentation für Kunden und Support-Agent | `docs/kunden/`, `docs/support/` |
| In-App-Hilfe für jede neue oder geänderte Seite | `docs/InApp/`: eine Datei pro Seite, jedes Feld mit fester Kennung (Format in `docs/InApp/README.md`) |
| Dokumentation nachgeführt | `dokumentation/`: jede Datei gegen den gebauten Stand geprüft und wo nötig angepasst, nichts Geplantes |
| Sprint dokumentiert | `sprints/sprint-NN.md`: Ziel, Umfang, Entscheide (auch zum Technologie-Stack), Nachweis, Hinweise für das Ausrollen, Offenes |
| Von Reto abgenommen | Retos Ok im Sprint-Thread, erst danach Merge |

## Checkliste vor Abschluss

Diese Punkte verlangt Reto bei jedem Sprint (12.12.2026). Sie sind Teil der Definition of Done oben und werden bei der Abnahme einzeln mit Reto abgehakt. Claude führt die ausgefüllte Checkliste im Sprint-Dokument auf, je Punkt mit den geänderten Dateien oder dem Vermerk «geprüft, keine Änderung nötig».

- [ ] `dokumentation/`: Alle Dateien geben den aktuellen Stand wieder, auch `01-Technologie-Stack.md` und `02-Infrastruktur.md` nach einer bestätigten Änderung; sonst steht im Sprint-Dokument «Technologie-Stack unverändert»
- [ ] `docs/`: Änderungen dokumentiert in `docs/kunden/`, `docs/support/` und `docs/InApp/`
- [ ] `sprints/`: Der aktuelle Sprint ist dokumentiert
