# Intent F6: Web-Oberfläche und Journal

- Sprint 2 (Release R1)
- Status: Entwurf (6.12.2026), von Reto zu bestätigen
- Quelle: feinkonzept/02-Roadmap.md (Sprint 2), sprints/sprint-02.md

**Absicht.** Wer bucht, will die Buchungen sehen und Entwürfe freigeben können, ohne die API zu bedienen.

**Ergebnis.** Web-Oberfläche (React, gleiche Anmeldung wie heute) mit Unternehmenswahl, Journal im Raster (Tabellen-Erfassung mit Tastatur), Entwürfe prüfen, ändern, freigeben und stornieren; Seite zum Einschalten von Zwei-Faktor.

**Akzeptanzkriterien**
1. Eine Buchung mit zwei Zeilen lässt sich nur mit der Tastatur in unter 20 Sekunden erfassen.
2. Ein Entwurf aus Claude lässt sich in der Oberfläche mit einem Klick freigeben; danach hat er eine Belegnummer.
3. Die Oberfläche nutzt ausschliesslich die öffentliche API (keine eigenen Abkürzungen), geprüft durch Tests.
4. Zwei-Faktor lässt sich in der Oberfläche einschalten.

**Grenzen.** Kein eigenes Design-System über Radix hinaus; Deutsch only; keine mobile Optimierung.

**Fachregeln.** Wie F3 (Soll gleich Haben, Gebuchtes unveränderbar).

**Priorität.** Muss (R1).
