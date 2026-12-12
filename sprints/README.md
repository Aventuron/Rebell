# Sprints

Gearbeitet wird nur in Sprints. Einen Projektplan, eine Roadmap und Intents gibt es nicht mehr (Entscheid Reto, 12.12.2026). Reto bestimmt vor jedem Sprint, was hineinkommt.

## Ablauf

1. Reto sagt, was er im Sprint will.
2. Claude macht einen Vorschlag (Plan, Entwurf).
3. Reto prüft und bringt Verbesserungen ein, in so vielen Runden wie nötig.
4. Vor der Abnahme geht Claude die Checkliste vor Abschluss durch und legt sie Reto vor.
5. Retos Ok schliesst den Sprint ab. Erst dann wird nach `main` gemergt.

## Während des Sprints: Technologie-Stack

Bei jedem Sprint wird geprüft, ob der Technologie-Stack angepasst oder erweitert werden muss (neue Bibliothek, neuer Dienst, neuer Anbieter, Wechsel eines Bausteins).

- Wenn ja: Claude zeigt Reto die Optionen mit Vor- und Nachteilen, Lizenz und Kosten und gibt eine Empfehlung ab. Eingebaut wird erst, was Reto bestätigt hat.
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

- [ ] Technologie-Stack: unverändert, oder Änderung von Reto bestätigt und nachgeführt (siehe «Während des Sprints»)
- [ ] `dokumentation/`: Alle Dateien geben den aktuellen Stand wieder
- [ ] `docs/`: Änderungen dokumentiert in `docs/kunden/`, `docs/support/` und `docs/InApp/`
- [ ] `sprints/`: Der aktuelle Sprint ist dokumentiert
