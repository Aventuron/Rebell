# Sprint 7: Kontenplan

Stand 12.12.2026 · Inhalt von Reto bestimmt (12.12.2026) · von Reto abgenommen am 12.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Unter «Einstellungen», direkt nach «Unternehmen», gibt es die Seite «Kontenplan». Sie zeigt alle Konten in einer Tabelle. Konten lassen sich anlegen, bearbeiten, sperren, wieder aktivieren und löschen, solange sie nicht bebucht sind. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in einzelnen Fragen; Vorschlag; Startfreigabe; Bau; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

Gebaut nach dem Grundsatz API-MCP-First:

- **REST:** `GET …/konten` liefert neu `mwst`, `bebucht` und `systemkonto`. Neu `POST …/konten` (anlegen), `DELETE …/konten/{nummer}` (löschen), `GET …/konten/vorlage` (fehlende Konten des KMU-Kontenrahmens), `GET /v1/kontengruppen`. `PATCH …/konten/{nummer}` nimmt neu auch Nummer, Bezeichnung, Art, Gruppe, MWST und MWST-Code an.
- **GraphQL (lesend):** `konten` mit `mwst`, `mwstCodeId`, `bebucht`, `systemkonto`.
- **MCP:** neu `konto_anlegen`, `konto_aendern` (auch sperren und aktivieren), `konto_loeschen`; `konto_abfragen` zeigt die neuen Felder.
- **Oberfläche:** Seite «Einstellungen › Kontenplan» (`/u/$u/kontenplan`) mit Suche, Statusfilter, Tabelle, Fenster zum Anlegen und Bearbeiten, Rückfrage vor dem Löschen und «Aus KMU-Kontenrahmen ergänzen». Menupunkt mit fester Kennung `einstellungen-kontenplan`, Stern für die Favoriten.
- **Datenbank:** Migration `0015_kontenplan.sql`. Keine neue Tabelle. Spalte `konto.mwst` (ja, nein, optional) ersetzt `konto.mwst_pflicht`; die Regeln unten sind als Trigger erzwungen.

Nicht in diesem Sprint: MWST-Codes verwalten, eigene Kontengruppen, Fremdwährungskonten, Kontenplan importieren oder exportieren, Bezeichnungen in weiteren Sprachen, Kontoblatt.

## Regeln

| Handlung | Regel | Fehlercode |
| --- | --- | --- |
| Anlegen | Nummer 3 bis 6 Ziffern, im Unternehmen eindeutig. Bezeichnung, Art und Gruppe Pflicht; die Gruppe stammt aus dem KMU-Kontenrahmen und passt zur Art. | `konto_nummer_vergeben`, `ungueltige_eingabe` |
| Bearbeiten | Unbebucht: alles änderbar. Bebucht: Nummer und Art fest; Bezeichnung, Gruppe, MWST, MWST-Code und Pflicht-Kostenstelle änderbar. | `konto_bebucht` |
| Sperren | Nicht für Sammelkonten und Konten hinter aktiven MWST-Codes. Saldo und Entwürfe hindern nicht. | `konto_systemkonto` |
| Gesperrtes Konto | Jede Änderung ausser «aktivieren» wird abgelehnt, ebenso Löschen, Buchen und neue Entwurfszeilen. | `konto_gesperrt` |
| Löschen | Nur unbebucht (keine Buchungszeile, auch kein Entwurf), nicht gesperrt, kein Systemkonto. | `konto_bebucht`, `konto_gesperrt`, `konto_systemkonto` |
| MWST beim Buchen | Ja: Zeile ohne MWST-Code abgelehnt. Nein: Zeile mit MWST-Code abgelehnt. Optional: beides. Nur bei Unternehmen mit MWST; Stornos ausgenommen. | `mwst_code_fehlt`, `mwst_code_nicht_erlaubt` |

Jede Änderung, auch das Löschen, steht mit Absender im Änderungsprotokoll.

## Entscheide

Von Reto (12.12.2026):

1. Die Seite steht unter Einstellungen nach «Unternehmen» und zeigt alle Konten mit den nötigen Angaben.
2. Konten haben den Status Aktiv oder Gesperrt. Gesperrte Konten lassen sich nicht ändern (ausser wieder aktivieren) und nicht bebuchen.
3. Eigene Konten anlegen und bestehende bearbeiten gehört in den Sprint.
4. Bebucht ist ein Konto, sobald eine Buchungszeile es nennt, auch im Entwurf oder storniert. Dann ist es nicht mehr löschbar.
5. Systemkonten sind geschützt: Sammelkonten Debitoren und Kreditoren und Konten hinter aktiven MWST-Codes lassen sich weder sperren noch löschen. Alle anderen lassen sich sperren, auch mit Saldo.
6. An einem bebuchten Konto bleiben Nummer und Art fest. Bezeichnung, Gruppe, MWST, MWST-Code und Pflicht-Kostenstelle bleiben änderbar, dazu Sperren und Aktivieren.
7. MWST je Konto hat drei Werte: Ja, Nein, Optional.

Festlegungen von Claude, mit dem Vorschlag von Reto freigegeben («Sonst passts», 12.12.2026):

1. Die Seite und alle Änderungen sind dem Inhaber vorbehalten; lesen dürfen wie bisher alle mit Zugriff auf das Unternehmen. Folge: Ein API-Schlüssel (Buchhalter) kann die Pflicht-Kostenstelle und die Sperre eines Kontos nicht mehr setzen; das ging bisher.
2. Auf ein gesperrtes Konto gibt es auch keine neuen Entwurfszeilen. Bestehende Entwürfe bleiben, lassen sich aber erst buchen, wenn das Konto wieder aktiv ist oder die Zeile geändert wurde.
3. Ein gesperrtes Konto wird vor dem Löschen zuerst aktiviert.
4. Beim Anlegen schlägt Rebell die Art aus der ersten Ziffer vor (1 Aktiv, 2 Passiv, 3 Ertrag, 4 bis 6 Aufwand). Die Gruppe wird aus den Gruppen des KMU-Kontenrahmens gewählt, die zur Art passen.
5. Ein Konto, auf das ein gesperrter MWST-Code zeigt, lässt sich sperren, aber nicht löschen.
6. Sammelkonten lassen sich nicht neu anlegen; das Kennzeichen ist nicht änderbar.
7. MWST «Nein» heisst: Ein MWST-Code auf dem Konto wird beim Buchen abgelehnt. Überführung: bisher MWST-Pflicht wird «Ja», alle anderen Konten «Optional».
8. Eine geänderte MWST-Einstellung gilt für Buchungen ab der Änderung. Gebuchtes bleibt, Stornos früherer Buchungen bleiben möglich.

Weitere Festlegungen von Claude beim Bauen, von Reto mit der Abnahme am 12.12.2026 bestätigt:

1. **MWST «Nein» entfernt den vorgeschlagenen MWST-Code des Kontos.** Beides zusammen lehnt die Datenbank ab.
2. **Steuerzeilen sind von «Nein» ausgenommen.** Eine Zeile, die als Steuer zu einer anderen Zeile gehört (Bezug MWST), trägt deren Code und wird nicht abgelehnt.
3. **Storno auf gesperrtem Konto:** Auch die Gegenbuchung ist eine neue Buchung auf dem Konto und wird abgelehnt, bis das Konto aktiviert ist.
4. **Gruppen ausserhalb des KMU-Kontenrahmens** (aus der Datenübernahme) bleiben an bestehenden Konten erhalten; neu wählbar sind nur Gruppen des Kontenrahmens.
5. **Der Fehlercode `konto_hat_bewegungen`** heisst für diese Fälle neu `konto_bebucht`; für ungültige Eingaben gilt der bestehende Code `ungueltige_eingabe` (im Vorschlag stand `eingabe_ungueltig`).
6. **Das Feld `mwstPflicht`** der API und `mwst_pflicht` der Kontenliste gibt es nicht mehr, an ihrer Stelle steht `mwst`.

Technologie-Stack unverändert: keine neue Bibliothek, kein neuer Dienst.

## Fachregeln und geprüfter Stand

- OR Art. 957a (Grundsätze ordnungsmässiger Buchführung, Nachprüfbarkeit): Bebuchte Konten bleiben bestehen, Nummer und Art bleiben fest. Das Löschen eines Kontos berührt nie eine Buchung. Der Wortlaut auf fedlex.admin.ch war aus der Entwicklungsumgebung nicht abrufbar; der Sprint stützt sich auf die Fachregeln des Projekts (Skill rebell-fachregeln-schweiz) und Retos Entscheide.
- Das OR schreibt keinen bestimmten Kontenplan vor; Grundlage bleibt der Schweizer KMU-Kontenrahmen, eigene Konten sind zulässig.
- MWST-Sätze und MWST-Codes sind von diesem Sprint nicht berührt.

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Seite im Menu nach «Unternehmen», Stern, Tabelle mit allen Spalten | `packages/web/e2e/sprint7.spec.ts`, `f6.spec.ts` (Menu) |
| AK2 Anlegen, vergebene Nummer | `packages/db/src/kontenplan.test.ts`, `packages/api/src/api.test.ts`, `sprint7.spec.ts` |
| AK3 Unbebucht alles änderbar | dieselben drei |
| AK4 Bebucht (Entwurf, gebucht, storniert): Nummer und Art fest | `kontenplan.test.ts` (auch direkt per SQL), `api.test.ts`, `sprint7.spec.ts` |
| AK4a MWST ja, nein, optional | `kontenplan.test.ts`, `api.test.ts`, `f10.test.ts` |
| AK5 Gesperrt: nur aktivieren | `kontenplan.test.ts` (auch direkt per SQL), `api.test.ts`, `sprint7.spec.ts` |
| AK6 Gesperrt: kein Buchen, keine Entwurfszeile, kein Vorschlag beim Erfassen | `kontenplan.test.ts`, `api.test.ts`, `sprint7.spec.ts` |
| AK7 Systemkonten geschützt | `kontenplan.test.ts` (auch direkt per SQL), `api.test.ts`, `sprint7.spec.ts` |
| AK8 Löschen nur unbebucht | `kontenplan.test.ts`, `api.test.ts`, `sprint7.spec.ts` |
| AK9 Änderungsprotokoll | `kontenplan.test.ts` |
| AK10 Mandantentrennung, nur Inhaber | `kontenplan.test.ts` (Row-Level Security direkt gegen PostgreSQL), `api.test.ts`, `mcp.test.ts` |
| AK11 REST, MCP, GraphQL | `api.test.ts`, `mcp.test.ts` |

Lokal grün am 12.12.2026, zusammen mit Sprint 6 (main b36e79e): Datenbank 105 Tests (davon 21 neu), API 100 Tests (davon 8 neu), Oberfläche 36 Abläufe im Browser (davon 8 neu). Bildschirmfotos: Projektdateien `phase3/sprint-07/`.

Auf der Testumgebung ausgerollt am 12.12.2026 (Commit e0e10b3, zusammen mit Sprint 6; Migration 0015 angewendet, Gesundheit ok).

Über MCP gilt dasselbe Recht wie über die API: Ein API-Schlüssel ist nie Inhaber und kann den Kontenplan nur lesen. Wer sich in Claude per OAuth als Inhaber anmeldet, kann Konten anlegen, ändern und löschen.

## Für das Ausrollen

1. Keine neuen Werte in der SOPS-Datei, kein neuer Dienst.
2. Die Migration `0015_kontenplan.sql` wendet der Container `api-test` beim Start selbst an. Sie überführt bestehende Konten (MWST-Pflicht wird «Ja», sonst «Optional») und entfernt die Spalte `mwst_pflicht`.
3. Sprint 6 (Migration `0014`) ist in diesem Zweig enthalten (main b36e79e eingebunden). Die Migrationen `0014` und `0015` sind voneinander unabhängig.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 12.12.2026 abgehakt (Entscheidungskarte «Ja, abnehmen und PR 28 mergen»).

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: `03-Datenmodell.md` (Zeile `konto`: MWST mit drei Werten, Regeln zu bebucht, gesperrt, Systemkonto), `05-API-und-MCP.md` (Endpunkte, GraphQL, drei neue MCP-Werkzeuge, neuer Abschnitt «Regeln zum Kontenplan»); `00-Grundlegendes.md`, `04-Admin-Panel.md`, `README.md` geprüft, keine Änderung nötig
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt «Kontenplan» neu geschrieben, MWST je Konto), `docs/support/wissensbasis.md` (Fehlercodes, neuer Abschnitt «Kontenplan»), `docs/InApp/einstellungen-kontenplan.md` (neu), `docs/InApp/README.md` (Dateiliste)
- [x] `sprints/`: dieses Dokument

## Offenes

- MWST-Codes lassen sich noch nicht in der Oberfläche verwalten (sperren, anlegen). Damit ist «Konto hinter einem gesperrten MWST-Code» heute nur über die Datenbank erreichbar.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
- Der Skill rebell-fachregeln-schweiz nennt beim Konto ein Kennzeichen «MWST-pflichtig»; neu sind es drei Werte (Ja, Nein, Optional). Anpassung Reto vorschlagen.
