# Sprint 10: Menu anpassen

Stand 13.12.2026 · Inhalt von Reto bestimmt (13.12.2026) · von Reto abgenommen am 13.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Im Menu des Unternehmens (links) gibt es vor «Einstellungen» die Gruppe «Stammdaten». Der Kontenplan liegt neu dort, dazu kommt der Punkt «Mehrwertsteuer» als Platzhalter. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in einzelnen Fragen; Vorschlag mit Bildschirmentwürfen; Startfreigabe (13.12.2026, «Passt»); Bau; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

- **Oberfläche:** Menu des Unternehmens in `packages/web/src/seiten/Menu.tsx`. Neue Gruppe «Stammdaten» zwischen «Dokumentenarchiv» und «Einstellungen» mit «Kontenplan» und «Mehrwertsteuer». «Einstellungen» enthält noch «Unternehmen» und «Datenübernahme». «Mehrwertsteuer» führt auf eine Platzhalterseite (`/u/…/bald/stammdaten-mwst`).
- **REST, GraphQL, MCP, Datenbank:** unverändert. Keine Migration. Der Sprint bringt keine neue Funktion, nur eine andere Gliederung des Menus; der Grundsatz API-MCP-First ist nicht berührt.
- **Technologie-Stack unverändert.**

Nicht in diesem Sprint: Inhalt der Seite «Stammdaten › Mehrwertsteuer» (MWST-Codes anzeigen oder verwalten); Änderungen am Menu oben rechts; weitere Stammdaten (Kunden, Lieferanten, Kostenstellen, Zahlungsbedingungen).

## Menu des Unternehmens nach dem Sprint

| Gruppe | Punkte | Sichtbar für |
| --- | --- | --- |
| Home, Favoriten | | alle |
| Hauptbuch | Journal, Buchung erfassen | alle |
| Debitoren | Buchung erfassen, Offene Posten, Mahnlauf | alle, wenn aktiviert |
| Kreditoren | Buchung erfassen, Offene Posten | alle, wenn aktiviert |
| Bank & Kasse | Bankbelege erfassen | alle |
| Mehrwertsteuer | MwSt. Abrechnung, Vergangene MwSt. Abrechnungen, MwSt. Umsatzabstimmung | alle |
| Berichtswesen | Bilanz, Erfolgsrechnung, Saldenliste, Jahresrechnung | alle |
| Dokumentenarchiv | Hauptbuch-, Debitoren-, Kreditoren-, Bankbelege | alle |
| Stammdaten (neu) | Kontenplan, Mehrwertsteuer (Platzhalter) | nur Inhaber |
| Einstellungen | Unternehmen, Datenübernahme | nur Inhaber |

## Entscheide von Reto (13.12.2026)

1. Neue Menugruppe «Stammdaten» vor «Einstellungen».
2. «Kontenplan» wandert von «Einstellungen» nach «Stammdaten».
3. Neuer Punkt «Mehrwertsteuer» unter «Stammdaten», vorerst als Platzhalter (Entscheidungskarte).
4. «Stammdaten» sehen nur Inhaber des Unternehmens, wie «Einstellungen» (Entscheidungskarte).

## Festlegungen von Claude

Mit dem Vorschlag vorgelegt und mit Retos Startfreigabe («Passt») angenommen:

1. Die Adresse des Kontenplans bleibt `/u/…/kontenplan`.
2. Der feste Schlüssel des Menupunkts bleibt `einstellungen-kontenplan`. So behalten Benutzer ihren Favoriten «Kontenplan».
3. Der neue Punkt hat den Schlüssel `stammdaten-mwst`.
4. Die Gruppe «Mehrwertsteuer» (Abrechnung) bleibt unverändert. «Mehrwertsteuer» steht damit zweimal im Menu: als Gruppe für die Abrechnung und unter «Stammdaten» für die Grundlagen.
5. Die Kurzbefehle in der Ansicht Retro bleiben unverändert.

Abweichung vom Vorschlag, Reto bei der Abnahme vorgelegt und mit der Abnahme angenommen:

6. Der Vorschlag sah vor, die Hilfedatei `docs/InApp/einstellungen-kontenplan.md` in `stammdaten-kontenplan.md` umzubenennen. Das unterbleibt: Nach `docs/InApp/README.md` ist der Dateiname gleich dem Schlüssel des Menupunkts, und Kennungen werden nie geändert. Angepasst ist nur die Zeile `menu: Stammdaten › Kontenplan`. Für Kunden ist die Kennung nirgends sichtbar.
7. Der Favorit zum neuen Punkt heisst «Mehrwertsteuer» ohne Zusatz, weil kein zweiter Unterpunkt so heisst (die Gruppe «Mehrwertsteuer» ist kein Unterpunkt).

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 «Stammdaten» zwischen «Dokumentenarchiv» und «Einstellungen», mit «Kontenplan» und «Mehrwertsteuer» | `packages/web/e2e/stammdaten.spec.ts`, `f6.spec.ts`, `sprint7.spec.ts` |
| AK2 «Einstellungen» nur noch «Unternehmen» und «Datenübernahme» | `stammdaten.spec.ts`, `f6.spec.ts` |
| AK3 «Kontenplan» öffnet die bisherige Seite, Gruppe «Stammdaten» offen, Punkt markiert | `stammdaten.spec.ts` |
| AK4 Platzhalter «Mehrwertsteuer» mit Bereich «Stammdaten» | `stammdaten.spec.ts` |
| AK5 Wer nicht Inhaber ist, sieht «Stammdaten» nicht | `stammdaten.spec.ts`. Der Test lässt die API für das Unternehmen `inhaber: false` antworten; einen zweiten Benutzer ohne Inhaberrolle gibt es in den Abläufen im Browser nicht. Dass die Kontenplan-Endpunkte Nicht-Inhaber ablehnen, prüft seit Sprint 7 `packages/api/src/api.test.ts`. |
| AK6 Favorit «Kontenplan» bleibt gültig, beide Punkte mit Stern | `stammdaten.spec.ts` |
| AK7 Hell und Retro, beide Dichten, Tablet: kein Umbruch im Menutitel, axe ohne Befund | `stammdaten.spec.ts`, `sprint8.spec.ts` |

Lokal grün am 13.12.2026: Oberfläche 34 Tests und 66 Abläufe im Browser (davon 8 neu), die Abläufe je einmal mit hellem und mit dunklem Gerät. Datenbank und API sind nicht geändert und wurden lokal nicht neu geprüft; GitHub Actions prüft alles. Bildschirmfotos der Umsetzung: Projektdateien `phase3/sprint-10/umsetzung/`; die Entwürfe zum Vorschlag liegen in `phase3/sprint-10/`.

## Für das Ausrollen

1. Keine neuen Werte in der SOPS-Datei, kein neuer Dienst, keine Migration.
2. Geändert ist nur die Oberfläche. Beim Ausrollen von fc21f95 am 13.12.2026 mit `infra/scripts/deploy.sh test` wurden `web-test` und `api-test` neu erstellt (wenige Sekunden Neustart der Test-API); `pg-test` und alle Beta-Dienste blieben unverändert, Gesundheit ok.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 13.12.2026 abgehakt («ok» auf die vorgelegte Checkliste). Auf der Testumgebung geprüft wurde der Stand fc21f95.

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: alle Dateien geprüft, keine Änderung nötig (die Gliederung des Menus ist dort nicht beschrieben; API, MCP und Datenmodell sind unverändert)
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Weg zum Kontenplan), `docs/support/wissensbasis.md` (zwei Stellen «Stammdaten › Kontenplan»), `docs/InApp/einstellungen-kontenplan.md` (Zeile `menu`), `docs/InApp/rahmen.md` (Bereiche nur für Inhaber), `docs/InApp/README.md` (Verzeichnis, Platzhalter)
- [x] `sprints/`: dieses Dokument

## Offenes

- Inhalt der Seite «Stammdaten › Mehrwertsteuer» (MWST-Codes und Sätze).
- «Mehrwertsteuer» steht zweimal im Menu; Reto entscheidet, ob der Punkt unter «Stammdaten» einen anderen Namen bekommt.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
