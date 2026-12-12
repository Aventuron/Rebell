# Sprint 8: UX

Stand 12.12.2026 · Inhalt von Reto bestimmt (12.12.2026) · von Reto abgenommen am 12.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Rebell hat ein einheitliches, zentral gesteuertes Erscheinungsbild für alle Seiten: zwei Ansichten (Hell und Retro) und zwei Dichten (Übersichtlich und Kompakt), je Person wählbar. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in einzelnen Fragen; vier klickbare Grunddesigns; Verfeinerung in Runden bis zum Entwurf «2c»; Vorschlag; Startfreigabe; Bau; erst Retos Ok schliesst den Sprint ab. |

## Umfang

Gebaut nach dem Grundsatz API-MCP-First:

- **Datenbank:** Migration `0016_darstellung.sql`. Keine neue Tabelle. Spalten `benutzer.ansicht` (system, hell, retro; Standard system) und `benutzer.dichte` (uebersichtlich, kompakt; Standard uebersichtlich). Funktion `rebell.darstellung_aendern`: Nur die angemeldete Person ändert ihre eigene Wahl.
- **REST:** `GET /v1/profil` liefert neu `ansicht` und `dichte`. `PUT /v1/profil` nimmt sie an, einzeln oder zusammen mit Vorname und Name.
- **GraphQL (lesend):** `profil` mit `ansicht` und `dichte`.
- **MCP:** `profil_abrufen` zeigt die beiden Felder, `profil_aendern` ändert sie.
- **Oberfläche:** Alle Seiten im neuen Design. Wahl von Ansicht und Dichte im Menu unter dem eigenen Namen und auf der Seite «Profil»; sie wirkt sofort. Wortmarke «rebell_» oben links. In Retro eine Leiste mit Kurzbefehlen am unteren Rand. Unter 900 Pixel Breite klappt das Menu links ein und öffnet über den Knopf «Menu». Breite Tabellen rollen in ihrem eigenen Bereich.
- **Zentrale Steuerung:** Alle Farben, Schriften, Abstände und Rundungen stehen als Variablen im Abschnitt «Marken» von `packages/web/src/stil.css`. Keine Seite enthält eigene Farbwerte. Eine neue Seite erbt das Design ohne Zutun.

Nicht in diesem Sprint: die KI-Eingabe «Frag Rebell» aus dem Entwurf (es gibt noch keinen Agenten), eine dritte Ansicht, Optimierung für das Handy, Einbinden der In-App-Hilfe, PDF-Berichte und E-Mails, neue Fachfunktionen.

## Die zwei Ansichten

| | Hell | Retro |
| --- | --- | --- |
| Idee | Kontor modern: ruhig, hell, sachlich | Blauschirm: weisse Schrift auf Blau, anstelle eines gewöhnlichen Dunkelmodus |
| Schriften | Geist, Beträge in Geist Mono | JetBrains Mono, Titel und Hauptmenupunkte in VT323 |
| Farben | Blau `#1A2BC4`, Gelb als Akzent | Grund `#2B3BB5`, Gelb `#FFE45C` für Aktives, Summen und Hauptknöpfe |
| Aktiver Menupunkt | zarte Tönung | « > » und gelbe Schrift, keine gelbe Fläche |
| Besonderes | Karten mit feinem Schatten | Doppelrahmen, Kurzbefehl-Leiste F2 Buchen, F4 Journal, F8 Bilanz, F9 Kontenplan |

«Wie mein Gerät» (Standard): Ein Gerät im hellen Modus zeigt Hell, eines im dunklen Modus zeigt Retro.

## Entscheide

Von Reto (12.12.2026):

1. Zielgruppe sind Profis und KMU-Inhaber: Standard ist «Übersichtlich», jede Person kann auf «Kompakt» umschalten.
2. Zwei Ansichten, umschaltbar. Aus den vier Grunddesigns (Blauschirm, Kontor, Konfetti, Raster) wählte Reto Kontor in modernisierter Form; die dunkle Version ersetzt der Retro-Stil («Jetzt passt. Darauf können wir bauen»).
3. Keine vorgegebenen Farben, kein Logo.
4. Eigene, freie Schriften.
5. Geräte: Desktop und Tablet.
6. Barrierefreiheit: WCAG 2.2 Stufe AA.
7. Menu links senkrecht je Unternehmen, oben waagrecht global, wie bisher. Aktive Menupunkte dezent. Unterpunkte sind nie grösser als die Hauptmenupunkte. Titel so klein, dass ein Titel immer auf eine Zeile passt. Das Blau des Retro-Grundes heller als im ersten Entwurf.
8. Menutitel (Rückmeldung nach dem ersten Ausrollen): «Debitorenbuchhaltung» heisst neu «Kundenrechnungen», «Kreditorenbuchhaltung» neu «Lieferantenrechnungen», «Bankbuchhaltung» neu «Bank & Kasse». Die festen Kennungen der Menupunkte bleiben, gespeicherte Favoriten gelten weiter.

Festlegungen von Claude, mit dem Vorschlag von Reto freigegeben (Entscheidungskarte «Ja, Start wie vorgeschlagen», 12.12.2026):

1. Retro ersetzt den Dunkelmodus; ein dunkles Gerät zeigt ohne eigene Wahl Retro.
2. Kurzbefehle in Retro: F2 Buchen, F4 Journal, F8 Bilanz, F9 Kontenplan.
3. Der aktive Menupunkt ist dezent markiert.
4. Die Wahl steht im Menu unter dem eigenen Namen und auf der Seite «Profil».
5. Die Seiten vor der Anmeldung folgen dem Gerät oder der zuletzt auf diesem Gerät gemerkten Wahl.
6. Wortmarke «rebell_».

Weitere Festlegungen von Claude beim Bauen, von Reto mit der Abnahme am 12.12.2026 bestätigt:

1. **`PUT /v1/profil` nimmt jedes Feld einzeln an.** Vorname und Name gehören zusammen (nur beide oder keines). Eine leere Eingabe ist `ungueltige_eingabe`. Bisher waren Vorname und Name Pflicht; wer beide sendet, merkt keinen Unterschied.
2. **F9 Kontenplan sieht nur der Inhaber**, weil die Seite dem Inhaber vorbehalten ist (Sprint 7).
3. **Die Wahl wird zusätzlich auf dem Gerät gemerkt** (im Browser), damit die Seite beim Laden nicht kurz in der falschen Ansicht erscheint und die Anmeldeseiten ihr folgen. Massgebend bleibt die Wahl am Benutzer.
4. **Kompakt lässt das Menu links gleich breit** (in der kleineren Schrift wirkt es trotzdem schmaler), damit «Lieferantenrechnungen» in beiden Ansichten sicher auf einer Zeile bleibt.
5. **Der Status im Journal** steht neu wie im Kontenplan als Marke mit Zeichen und Text (○ ◐ ●), nicht nur als Text.
6. **Die Seite «Zugriff erlauben» für Claude (OAuth)** kommt vom API-Server und hat ein eigenes, kleines Stylesheet. Sie hat die Farben der Ansicht Hell erhalten, folgt aber nicht der Wahl der Person.
7. **Die Oberflächentests laufen in GitHub Actions zweimal**, einmal mit hellem und einmal mit dunklem Gerät. So sind alle bestehenden Abläufe in beiden Ansichten geprüft.

## Technologie-Stack

Mit der Startfreigabe von Reto bestätigt (12.12.2026):

| Baustein | Zweck | Lizenz | Kosten |
| --- | --- | --- | --- |
| `@fontsource/geist`, `@fontsource/geist-mono` | Schriften der Ansicht Hell | SIL OFL 1.1 | keine |
| `@fontsource/jetbrains-mono`, `@fontsource/vt323` | Schriften der Ansicht Retro | SIL OFL 1.1 | keine |
| `@axe-core/playwright` | Prüfung auf WCAG 2.2 AA in den Oberflächentests; nicht im Produkt | MPL 2.0 | keine |

Die Lizenztexte sind an den eingebauten Paketen geprüft. Die Schriften liefert der eigene Server aus; die Oberfläche ruft keine Adresse ausserhalb von Rebell ab (Test AK11). Kein neuer Dienst, keine Änderung an der Infrastruktur.

## Fachregeln und geprüfter Stand

Der Sprint berührt keine Buchhaltungsregel. Beträge stehen weiterhin in Ziffern gleicher Breite rechtsbündig untereinander. Massstab für die Barrierefreiheit ist WCAG 2.2 Stufe AA; geprüft werden die Regeln, die axe-core automatisch prüfen kann (Kontraste, Beschriftungen, Rollen), dazu von Hand geschriebene Tests für Fokus und Status. Eine vollständige Prüfung nach WCAG verlangt zusätzlich eine Prüfung durch Menschen; die ist nicht erfolgt.

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Farben und Schriften nur an einer Stelle | `packages/web/src/darstellung.test.ts` (durchsucht die Seiten und das Stylesheet) |
| AK2 Jede Seite in Hell und Retro | `packages/web/e2e/sprint8.spec.ts`; alle bisherigen Abläufe (`f11`, `f6`, `sprint5`, `sprint7`) laufen mit hellem und mit dunklem Gerät |
| AK3 Umschalten sofort, bleibt nach neuer Anmeldung in anderem Browser | `sprint8.spec.ts` |
| AK4 Ohne Wahl wie das Gerät | `darstellung.test.ts`, `sprint8.spec.ts` |
| AK5 REST, GraphQL, MCP; ungültige Werte abgelehnt | `packages/api/src/api.test.ts`, `mcp.test.ts`, `packages/db/src/profil.test.ts` |
| AK6 Nur die eigene Wahl, auch über Mandanten hinweg | `profil.test.ts`, `api.test.ts`, `mcp.test.ts` (API-Schlüssel) |
| AK7 WCAG 2.2 AA ohne Befund, je Ansicht | `sprint8.spec.ts` (axe-core auf Journal, Kontenplan, Bilanz, Buchung erfassen, Profil, Anmelden) |
| AK8 Fokus sichtbar, Status nie nur als Farbe | `sprint8.spec.ts` |
| AK9 Tablet 820 Pixel: Menu eingeklappt, nichts läuft über | `sprint8.spec.ts` |
| AK10 Beträge in Ziffern gleicher Breite, rechtsbündig | `sprint8.spec.ts` |
| AK11 Nur die eigene Herkunft | `sprint8.spec.ts` |
| AK12 Kurzbefehle nur in Retro, Taste und Klick gleich | `sprint8.spec.ts` |

Lokal grün am 12.12.2026: Fachlogik 41, Datenbank 106 (davon 1 neu), Gateway 4, API 101 (davon 1 neu), Oberfläche 34 (davon 3 neu), dazu 49 Abläufe im Browser (davon 13 neu), je einmal mit hellem und mit dunklem Gerät.

Auf der Testumgebung ausgerollt am 12.12.2026 (Commit 732a074, Migration 0016 angewendet, Gesundheit ok). GitHub Actions grün.

Bildschirmfotos beider Ansichten: Projektdateien `phase3/sprint-08/umsetzung/`. Entwürfe: `phase3/sprint-08/`.

## Für das Ausrollen

1. Keine neuen Werte in der SOPS-Datei, kein neuer Dienst.
2. Die Migration `0016_darstellung.sql` wendet der Container `api-test` beim Start selbst an. Bestehende Benutzer erhalten «system» und «uebersichtlich».
3. Der Container `web-test` wird neu gebaut; die Schriften liegen danach unter `/assets/`.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 12.12.2026 abgehakt (Entscheidungskarte «Ja, abnehmen und PR 29 mergen»).

- [x] Technologie-Stack: `dokumentation/01-Technologie-Stack.md` (neue Zeilen «Erscheinungsbild» und «Schriften», Tests mit axe-core und zwei Läufen); `02-Infrastruktur.md` geprüft, keine Änderung nötig
- [x] `dokumentation/`: `03-Datenmodell.md` (Zeile `benutzer`: Ansicht und Dichte), `05-API-und-MCP.md` (Profil in REST, GraphQL, MCP; Regel «Ansicht und Dichte»); `00-Grundlegendes.md`, `04-Admin-Panel.md`, `README.md` geprüft, keine Änderung nötig
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt «Ansicht und Dichte wählen»), `docs/support/wissensbasis.md` (Abschnitt «Ansicht und Dichte»), `docs/InApp/rahmen.md` (Wortmarke, Menu-Knopf, Ansicht, Dichte, Kurzbefehle), `docs/InApp/profil.md` (Ansicht, Dichte), `docs/InApp/README.md` (Dateiliste)
- [x] `sprints/`: dieses Dokument

## Offenes

- Die KI-Eingabe «Frag Rebell» aus dem Entwurf folgt, sobald es einen Agenten gibt.
- PDF-Berichte und E-Mails haben noch das bisherige Aussehen.
- Für das Handy ist die Oberfläche nutzbar, aber nicht optimiert.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
- Einzelne Browser belegen Funktionstasten selbst (zum Beispiel F5, F11, F12); die gewählten Tasten F2, F4, F8, F9 sind in Chromium geprüft, nicht in Safari und Firefox.
