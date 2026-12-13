# Sprint 12: Kostenstellenstammdaten

Stand 13.12.2026 · Inhalt von Reto bestimmt (13.12.2026) · von Reto abgenommen am 13.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Unter «Stammdaten › Kostenstellen» pflegt der Inhaber die Kostenstellen wie den Kontenplan, inklusive Massenänderung. Jede Kostenstelle trägt Nummer, Bezeichnung, Status und ihre Gültigkeit. Das Menu zeigt nur noch, was das Unternehmen führt. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in einzelnen Fragen; Vorschlag mit Bildschirmentwürfen; Startfreigabe (13.12.2026, «Passt»); Tests zuerst, dann Bau; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

- **Datenbank:** Migration `0022_kostenstellen_stammdaten.sql`. `rebell.kostenstelle` neu mit `gueltig_von` und `gueltig_bis` (Prüfung: von nicht nach bis). Funktion `rebell.kostenstelle_bebucht`. Trigger `kostenstelle_regeln`: an einer bebuchten Kostenstelle bleibt die Nummer fest und Löschen ist abgelehnt; eine gesperrte lässt sich nur aktivieren. Löschen ist neu erlaubt (Policy und Recht). `rebell.buchung_kostenstelle()` prüft beim Buchen zusätzlich die Gültigkeit am Buchungsdatum. Bestehende Kostenstellen bleiben unverändert und unbefristet.
- **Fachlogik:** `packages/db/src/kostenstellen.ts` (Liste, Anlegen, Ändern, Löschen, Sammelaktion); Bereichsvergleich `imKostenstellenbereich` in `packages/domain/src/stammdaten.ts`; neue Fehlercodes `kostenstelle_nicht_gueltig` (422), `kostenstelle_bebucht` (409), `kostenstelle_gesperrt` (409).
- **REST:** `GET/POST …/kostenstellen`, `PATCH/DELETE …/kostenstellen/{nummer}`, `POST …/kostenstellen/sammelaktion`.
- **MCP:** `kostenstellen_auflisten` und `kostenstelle_anlegen` erweitert; neu `kostenstelle_aendern`, `kostenstelle_loeschen`, `kostenstellen_sammelaktion`.
- **GraphQL (nur lesend):** `kostenstellen` mit `gueltigVon`, `gueltigBis`, `bebucht`.
- **Oberfläche:** Seite «Stammdaten › Kostenstellen» (`packages/web/src/seiten/Kostenstellen.tsx`, Menu-Schlüssel `stammdaten-kostenstellen`). Menu (`Menu.tsx`): Gruppen und Punkte folgen den Schaltern und der MWST-Methode. «Buchung erfassen» schlägt nur aktive, am Buchungsdatum gültige Kostenstellen vor. «Einstellungen › Unternehmen» weist nach dem Aktivieren ohne Kostenstelle auf die neue Seite hin. «Stammdaten › Mehrwertsteuer» zeigt ohne MWST-Pflicht nur einen Hinweis.
- **Technologie-Stack unverändert.**

Nicht in diesem Sprint: Auswertungen nach Kostenstelle; Gruppen, Hierarchien, Verantwortliche, Budgets; Aufteilen einer Zeile auf mehrere Kostenstellen, Umlagen, Kostenträger; Vorlage mit Standard-Kostenstellen; Import aus Banana.

## Entscheide von Reto (13.12.2026)

1. Pflege analog Kontenplan: Tabelle, Kästchen je Zeile, Klick auf die Zeile öffnet das Bearbeiten, oben Anlegen, Ändern, Sperren, Aktivieren, Löschen. Inklusive Massenänderung.
2. Felder der Kostenstelle: Nummer, Bezeichnung, Status (Aktiv/Gesperrt), Gültig von, Gültig bis. Buchungen ausserhalb der Gültigkeit werden abgelehnt. Die Massenänderung setzt die Gültigkeit für einen Bereich.
3. Der Menupunkt «Stammdaten › Kostenstellen» ist nur sichtbar, wenn unter «Einstellungen › Unternehmen» «Kostenstellen aktivieren» angehakt ist.
4. Die Menugruppen Debitoren, Kreditoren und Mehrwertsteuer sind nur sichtbar, wenn sie aktiviert sind bzw. das Unternehmen MWST-pflichtig ist. Dasselbe gilt für die Unterpunkte bei Stammdaten.

## Festlegungen von Claude

Nr. 1 bis 12 standen im Vorschlag und sind mit Retos Startfreigabe bestätigt. Nr. 13 bis 19 kamen beim Bauen dazu; sie wurden Reto zur Abnahme vorgelegt und sind mit der Abnahme vom 13.12.2026 bestätigt.

1. «Bebucht» heisst wie beim Kontenplan: jede Buchungszeile zählt, auch Entwurf und storniert.
2. Nummer wie bisher: 1 bis 20 Zeichen aus Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich; eindeutig je Unternehmen. Solange unbebucht, ist die Nummer änderbar.
3. «Kostenstelle von/bis» vergleicht reine Zahlen als Zahlen (90 liegt vor 100), Nummern mit Buchstaben alphabetisch.
4. Gültigkeit: beide Daten freiwillig, leer heisst unbefristet; massgebend ist das Buchungsdatum. «Gültig bis» darf nicht vor «Gültig von» liegen.
5. Eine gesperrte Kostenstelle lässt sich nur aktivieren, nicht ändern. Die Massenänderung überspringt gesperrte und meldet sie.
6. Die Massenänderung «Ändern» betrifft nur Gültig von und Gültig bis. Bezeichnungen ändert man einzeln.
7. Wird «Kostenstellen aktivieren» ausgeschaltet, bleiben die Kostenstellen erhalten. Über API und MCP bleiben sie auch ohne Schalter pflegbar.
8. Das Aktivieren verlangt keine vorhandene Kostenstelle. «Einstellungen › Unternehmen» weist nach dem Aktivieren darauf hin und verlinkt die Seite.
9. Favoriten auf ausgeblendete Menupunkte werden nicht angezeigt, bleiben aber gespeichert.
10. Im Bereich «Belege» folgen «Debitorenbelege» und «Kreditorenbelege» ebenfalls den Schaltern Debitoren und Kreditoren.
11. «Stammdaten › Mehrwertsteuer» zeigt ohne MWST-Pflicht beim direkten Aufruf nur den Hinweis, wo die MWST-Methode gewählt wird.
12. Die Seite hat keine Schaltfläche «Aus Vorgabe ergänzen»: für Kostenstellen gibt es keine Vorlage.
13. Eine gesperrte Kostenstelle lässt sich auch nicht löschen (wie ein gesperrtes Konto): zuerst aktivieren.
14. Kostenstellen anlegen darf neu nur noch der Inhaber. Bis Sprint 11 durften das auch Buchhalter und API-Schlüssel; das folgt aus «nur Inhaber pflegen Stammdaten», ändert aber bestehendes Verhalten.
15. Im Fenster «Kostenstelle bearbeiten» steht kein Erklärtext «bebucht, Nummer fest» wie im Entwurf. Das Feld ist grau; die Regel steht in der Hilfe und in `dokumentation/` (Retos Regel vom 12.12.2026: keine Regeltexte auf den Seiten).
16. Die Schaltfläche heisst «Bereich auswählen» wie im Kontenplan (im Entwurf «Auswählen»). Sie hakt nur angezeigte Kostenstellen an.
17. «Gültig am» ist auf der Seite anfangs leer (zeigt alle); bei den MWST-Codes ist heute vorgegeben. Kostenstellen sind meist wenige, und abgelaufene sollen sichtbar bleiben.
18. `PATCH` und `DELETE` nehmen die Nummer; die frühere Adresse mit der `id` wird weiterhin angenommen.
19. Die Gültigkeit wird beim Buchen geprüft, nicht beim Speichern eines Entwurfs (wie die übrigen Kostenstellen-Regeln).

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Seite mit Spalten, Suche und Filter | `packages/web/e2e/zz-kostenstellen.spec.ts` |
| AK2 Inhaber legt an, ändert, sperrt, aktiviert, löscht; doppelte Nummer abgelehnt | `packages/db/src/kostenstellen.test.ts`, `packages/api/src/api.test.ts`, `zz-kostenstellen.spec.ts` |
| AK3 Bebucht: Nummer fest, kein Löschen; Rest änderbar | `kostenstellen.test.ts`, `zz-kostenstellen.spec.ts` |
| AK4 Bereich von/bis; «Ändern» setzt und leert die Gültigkeit | `kostenstellen.test.ts` (auch der Bereichsvergleich), `zz-kostenstellen.spec.ts` |
| AK5 Sammelaktionen; Übersprungenes mit Grund; Rückfrage nur vor dem Löschen | `kostenstellen.test.ts`, `api.test.ts`, `packages/api/src/mcp.test.ts`, `zz-kostenstellen.spec.ts` |
| AK6 Gesperrt oder ausserhalb der Gültigkeit abgelehnt; Storno ausgenommen | `kostenstellen.test.ts` |
| AK7 «Buchung erfassen» bietet nur aktive, gültige Kostenstellen an | `zz-kostenstellen.spec.ts` |
| AK8 Menu folgt Schaltern und MWST-Pflicht, sofort nach dem Umstellen | `zz-kostenstellen.spec.ts`, `f6.spec.ts`, `stammdaten.spec.ts`. Der Fall «ohne MWST-Pflicht» läuft mit einer abgefangenen Antwort der API, weil sich die MWST-Methode nach Buchungen nicht mehr umstellen lässt. |
| AK9 Ausgeblendete Seite zeigt nur den Hinweis | `zz-kostenstellen.spec.ts` |
| AK10 Nur Inhaber ändern; Buchhalter und API-Schlüssel listen nur auf | `kostenstellen.test.ts`, `api.test.ts`, `mcp.test.ts` |
| AK11 REST und MCP vollständig, GraphQL liest; Mandantentrennung | `api.test.ts`, `mcp.test.ts`, `kostenstellen.test.ts` |
| AK12 Barrierefreiheit (axe) in Hell und Retro | `zz-kostenstellen.spec.ts` |

Lokal grün am 13.12.2026: Fachlogik 54 Tests, Datenbank 166, API 119, Gateway 4, Oberfläche 34 (zusammen 377) und 86 Abläufe im Browser (davon 11 neu), die Abläufe je einmal mit hellem und mit dunklem Gerät. GitHub Actions grün auf b03c3fb. Bildschirmfotos der Umsetzung: Projektdateien `phase3/sprint-12/umsetzung/`; die Entwürfe zum Vorschlag liegen in `phase3/sprint-12/`.

## Für das Ausrollen

1. Migration `0022_kostenstellen_stammdaten.sql` läuft beim Ausrollen. Sie ergänzt zwei leere Spalten und Regeln; bestehende Kostenstellen und Buchungen bleiben unverändert.
2. Keine neuen Werte in der SOPS-Datei, kein neuer Dienst.
3. Am 13.12.2026 wurde b03c3fb mit `infra/scripts/deploy.sh test` ausgerollt: Migration 0022 angewendet, `api-test` und `web-test` neu erstellt, Beta unberührt, Gesundheit ok.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 13.12.2026 abgehakt («Mergen»). Auf der Testumgebung geprüft wurde der Stand b03c3fb.

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: `03-Datenmodell.md` (Migrationen bis 0022, `kostenstelle`), `05-API-und-MCP.md` (Endpunkte, GraphQL, MCP-Werkzeuge, neuer Abschnitt «Regeln zu Kostenstellen», Sichtbarkeit im Menu)
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt 4b Kostenstellen, Menu, Claude-Tabelle), `docs/support/wissensbasis.md` (Fehlercodes, Abschnitt «Kostenstellen und Menu»), `docs/InApp/stammdaten-kostenstellen.md` (neu), `rahmen.md`, `einstellungen-unternehmen.md`, `erfassung.md`, `stammdaten-mwst.md`, `README.md`
- [x] `sprints/`: dieses Dokument

## Offenes

- Auswertungen nach Kostenstelle (Erfolgsrechnung je Kostenstelle, Kostenstellenblatt) sind ein eigener Sprint.
- Die Platzhalter-Seiten der Gruppen Debitoren, Kreditoren und Mehrwertsteuer zeigen beim direkten Aufruf der Adresse weiterhin den Platzhalter, auch wenn die Gruppe ausgeblendet ist; sie enthalten keine Daten.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
