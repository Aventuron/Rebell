# Sprints

Gearbeitet wird nur in Sprints. Einen Projektplan, eine Roadmap und Intents gibt es nicht mehr (Entscheid Reto, 12.12.2026). Reto bestimmt vor jedem Sprint, was hineinkommt.

## Ablauf

1. Reto sagt, was er im Sprint will.
2. Claude macht einen Vorschlag (Plan, Entwurf).
3. Reto prüft und bringt Verbesserungen ein, in so vielen Runden wie nötig.
4. Retos Ok schliesst den Sprint ab. Erst dann wird nach `main` gemergt.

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
| Dokumentation nachgeführt | `dokumentation/` beschreibt den gebauten Stand, nichts Geplantes |
| Von Reto abgenommen | Retos Ok im Sprint-Thread, erst danach Merge |
