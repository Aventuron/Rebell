# Sprint 11: Mehrwertsteuer

Stand 13.12.2026 · Inhalt von Reto bestimmt (13.12.2026) · von Reto abgenommen am 13.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Unter «Stammdaten › Mehrwertsteuer» pflegt der Inhaber die Steuercodes wie den Kontenplan. Jeder Code trägt Satz, Typ, Betragsart, Umsatzsteuer- und Vorsteuerkonto, die Ziffern des Abrechnungsformulars und seine Gültigkeit. Beim Buchen rechnet Rebell aus dem Code die Steuer und bucht sie auf das Konto des Codes. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in einzelnen Fragen; Vorschlag mit Bildschirmentwürfen; Startfreigabe (13.12.2026, «passt»); Tests zuerst, dann Bau; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

- **Datenbank:** Migration `0021_mwst_stammdaten.sql`. `rebell.mwst_code` neu mit `satz`, `typ`, `betragsart`, `umsatzsteuer_konto_id`, `vorsteuer_konto_id`, `ziffer_1`, `ziffer_2`, `gueltig_von`, `gueltig_bis`; die Spalten `art`, `satzart`, `saldo_satz_nr`, `ziffer`, `inklusive` entfallen. `rebell.buchungszeile` neu mit `mwst_eingabe` (erfasster Betrag) und `mwst_gerechnet`. Die Migration überführt die bisherigen 13 Codes (siehe Entscheid 4). Ein Trigger lehnt Buchungen mit gesperrtem oder nicht gültigem Code ab.
- **Fachlogik:** Die Steuerrechnung ist eine reine Funktion in `packages/domain/src/steuer.ts` (`steuerzeilenRechnen`). `buchungErfassen` und `entwurfAendern` rufen sie auf (`packages/db/src/mwst.ts`, `steuerAufloesen`).
- **REST:** `GET/POST …/mwst-codes`, `PATCH/DELETE …/mwst-codes/{code}`, `POST …/mwst-codes/sammelaktion`, `POST …/mwst-codes/ergaenzen`, `POST …/buchungen/vorschau`. Beim Erfassen und Ändern einer Buchung genügt der Code auf der Zeile; `mwstBetrag` überschreibt den gerechneten Wert.
- **MCP:** `mwst_codes_auflisten`, `mwst_code_anlegen`, `mwst_code_aendern`, `mwst_code_loeschen`, `mwst_codes_sammelaktion`; `buchung_erfassen` nimmt den Code je Zeile und liefert die gerechneten Steuerzeilen.
- **GraphQL (nur lesend):** `mwstCodes` mit allen Feldern; Buchungszeilen mit `mwstCode`, `mwstGerechnet`, `erfassterBetrag`, `mwstBezugZeile`.
- **Oberfläche:** Seite «Stammdaten › Mehrwertsteuer» (`packages/web/src/seiten/Mehrwertsteuer.tsx`) ersetzt den Platzhalter aus Sprint 10. «Buchung erfassen» und «Entwurf bearbeiten» mit den Feldern «MWST-Code» und «Steuer» und der Vorschau «So wird gebucht». Journal und Buchungsansicht mit Spalte «MWST» und gekennzeichneten Steuerzeilen.
- **Technologie-Stack unverändert.**

Nicht in diesem Sprint: MWST-Abrechnung, vergangene Abrechnungen und Umsatzabstimmung (Menugruppe «Mehrwertsteuer» bleibt Platzhalter); teilweiser Vorsteuerabzug; Steuer in Fremdwährung; Massenänderung von Codes (nur Sperren, Aktivieren, Löschen); Neuberechnung bei der Banana-Übernahme; Masken für Debitoren- und Kreditorenrechnungen.

## Entscheide von Reto (13.12.2026)

1. Die Seite zeigt je Code: Code, Bezeichnung, Satz, Typ, Betragsart, Umsatzsteuerkonto, Vorsteuerkonto, Ziffer 1, Ziffer 2, Gültig von, Gültig bis. Retos 25 Codes sind die Vorgabe (Projektdateien `phase3/sprint-11/MWST-Codes-Vorgabe-Reto.md`).
2. Volle Pflege wie beim Kontenplan: anlegen, bearbeiten, sperren, aktivieren, unbenutzte löschen.
3. Der Satz steht fest am Code. Ändert der Bund einen Satz, werden neue Codes angelegt und die alten gesperrt oder über «Gültig bis» beendet.
4. Die bisherigen 13 Codes (UN, UR, VN …) werden ersetzt. Alle Unternehmen erhalten die neuen Codes. Alte Codes ohne Buchung werden gelöscht, alte mit Buchung bleiben gesperrt erhalten. Bestehende Buchungen bleiben unverändert.
5. Unternehmen mit Saldosteuersatz erhalten eine eigene kleine Vorgabe: S1 und S2 (Ziffern 323, 333) mit selbst einzutragendem Satz, dazu Bezugsteuer und die 0%-Codes.
6. An einem in Buchungen verwendeten Code sind Code, Satz, Typ und Betragsart fest. Bezeichnung, Konten, Ziffern und Gültigkeit bleiben änderbar.
7. Rebell rechnet beim Buchen die Steuer aus Code und Satz und bucht sie. Das gehört in diesen Sprint.
8. Betragsart je Code: Inklusive, Exklusive, Steuerbetrag (für F1050 und F1055). Beim Buchen gilt die Vorgabe des Codes, sie lässt sich nicht übersteuern.
9. Der gerechnete Steuerbetrag ist ein Vorschlag und lässt sich überschreiben. Die Abweichung zum gerechneten Wert wird gespeichert und angezeigt.

Nach der Startfreigabe ergänzt (13.12.2026, 20:11 bis 20:15):

10. Vierter Typ «Bezugsteuer» (Code B81). Die Bezugsteuer wird als Umsatzsteuer geschuldet und kann zugleich als Vorsteuer zurückgefordert werden; bei diesem Typ gilt die besondere Buchungslogik.
11. Statt einem «Hauptbuchkonto» zwei Spalten: «Umsatzsteuerkonto» und «Vorsteuerkonto». Umsatzsteuer verlangt das erste, Vorsteuer das zweite, Bezugsteuer das Umsatzsteuerkonto und wahlweise das Vorsteuerkonto, Andere genau eines von beiden.
12. Bei der Bezugsteuer steht Ziffer 1 für die geschuldete Steuer (383) und Ziffer 2 für die Vorsteuer (405). Die Felder «Gegenkonto Vorsteuer» und «Ziffer Vorsteuer» aus dem Vorschlag entfallen.

## So wird gebucht

| Fall | Erfasst | Gebucht |
| --- | --- | --- |
| Inklusive, Vorsteuer (IB81) | 6500 an 1020, 108.10 | Soll 6500 100.00, Soll 1171 8.10, Haben 1020 108.10 |
| Inklusive, Umsatzsteuer (V81) | 1020 an 3400, 1081.00 | Soll 1020 1081.00, Haben 3400 1000.00, Haben 2200 81.00 |
| Skonto (VS81) | 3800 an 1100, 21.62 | Soll 3800 20.00, Soll 2200 1.62, Haben 1100 21.62 |
| Bezugsteuer mit Vorsteuerkonto (B81) | 4400 an 2000, 1000.00 | Soll 4400 1000.00, Haben 2000 1000.00, Soll 1171 81.00, Haben 2200 81.00 |
| Bezugsteuer ohne Vorsteuerkonto | 4400 an 2000, 1000.00 | Soll 4400 1081.00, Haben 2000 1000.00, Haben 2200 81.00 |
| Steuerbetrag (F1050) | 1171 an 2210, 250.00 | Soll 1171 250.00, Haben 2210 250.00; der ganze Betrag ist Steuer |
| Satz 0% (V0) | 1100 an 3400, 500.00 | keine Steuerzeile |

Die Zeile mit dem Code speichert den Nettobetrag, den Steuerbetrag, den erfassten Betrag und den gerechneten Steuerbetrag. Steuerzeilen stehen nach den erfassten Zeilen und tragen den Code und den Verweis auf ihre Ursprungszeile.

## Festlegungen von Claude

Mit dem Vorschlag vorgelegt und mit Retos Startfreigabe («passt») angenommen:

1. Pflegen dürfen nur Inhaber (wie Kontenplan).
2. Code: 1 bis 10 Zeichen aus Grossbuchstaben, Ziffern und Bindestrich, eindeutig je Unternehmen. Satz: 0 bis 100 mit höchstens zwei Nachkommastellen.
3. Ein Steuerkonto ist für jeden Code Pflicht, auch bei 0%. Konten hinter aktiven Codes sind vor Sperren und Löschen geschützt.
4. Ziffer 1 und Ziffer 2 sind freie dreistellige Zahlen ohne Prüfung gegen das Formular.
5. Gültigkeit: beide Daten freiwillig, leer heisst unbefristet. Die Vorgabe startet mit «Gültig von 01.01.2024».
6. Die Steuer wird je Buchung, Code und Seite einmal gerechnet: summieren, dann auf den Rappen runden.
7. Die Steuerzeile steht auf derselben Seite (Soll oder Haben) wie die Zeile mit dem Code. Skonto, Gutschriften und Vorsteuerkorrekturen brauchen damit keine Sonderregel.
8. Betragsart «Steuerbetrag»: Die Zeile lautet direkt auf das Steuerkonto des Codes, Rebell rechnet nichts.
9. Der Vorschlagscode des Kontos füllt das Feld «MWST-Code» vor. Die Regel MWST Ja/Nein/Optional je Konto gilt unverändert.
10. Überführung der Vorschlagscodes: UN→V81, UR→V26, UB→V38, VN→MD81, VR→MD26, VB→MD38, IN→IB81, IR→IB26, BZ→B81, PA und EV→K81-B, EX→V0, AU→V0-N.
11. Saldosteuersatz: S1 und S2 werden gesperrt angelegt, bis ein Satz eingetragen ist. Sie haben die vierte Betragsart «Ohne Steuerbuchung»: Der Umsatz bleibt brutto, die Steuer entsteht mit der Abrechnung.
12. Unternehmen ohne MWST: Die Seite zeigt keine Codes und einen Hinweis; die Codes entstehen beim Wechsel der MWST-Methode.
13. Betragsart der Vorgabe: 0%-Codes und B81 «Exklusive», F1050/F1055 «Steuerbetrag», alle übrigen «Inklusive». B81 hat Umsatzsteuerkonto 2200 und Vorsteuerkonto 1171.
14. Journal und Buchungsansicht zeigen den MWST-Code; Steuerzeilen sind als solche gekennzeichnet.
15. Die Tabelle der ESTV-Sätze nach Datum (`rebell.mwst_satz`) bleibt bestehen, wird beim Buchen aber nicht mehr verwendet.

Beim Bauen dazugekommen oder abweichend vom Vorschlag; Reto bei der Abnahme vorgelegt und mit der Abnahme angenommen:

16. **Buchhalter sehen die Seite nicht im Menu.** Der Vorschlag sagte «alle Benutzer sehen die Seite, nur Inhaber pflegen». Seit Sprint 10 sehen aber nur Inhaber die Menugruppe «Stammdaten» (Retos Entscheid dort). Die Seite liegt in dieser Gruppe und folgt ihr. Über REST, GraphQL und MCP lesen Buchhalter die Codes; beim Buchen wählen sie sie normal aus.
17. Massgebend für Gültigkeit und Sperre ist das Steuerdatum der Buchung. Ohne eigene Angabe ist das Steuerdatum gleich dem Buchungsdatum (im Vorschlag stand «Buchungsdatum»).
18. Ein Code, der als Vorschlag auf einem Konto steht, lässt sich nicht löschen (Meldung mit Grund), auch wenn er in keiner Buchung vorkommt.
19. Neuer Endpunkt `POST …/buchungen/vorschau`: rechnet wie das Buchen und speichert nichts. Die Oberfläche zeigt damit «So wird gebucht»; es gibt nur eine Stelle, die rechnet.
20. Neuer Endpunkt `POST …/mwst-codes/ergaenzen` und Knopf «Aus Vorgabe ergänzen»: legt Codes der Vorgabe wieder an, die im Unternehmen fehlen. Bestehende Codes bleiben unberührt.
21. Die Tabelle ist nach Typ (Umsatzsteuer, Bezugsteuer, Vorsteuer, Andere) und dann nach Code geordnet. «Gültig am» ist mit dem heutigen Tag vorbelegt.
22. Einzeilige Erfassung (Soll an Haben): Der Code gehört bei «Steuerbetrag» zur Zeile auf dem Steuerkonto; sonst zur Seite, deren Konto MWST verlangt oder erlaubt; dann zur Seite mit dem Erfolgskonto; sonst Vorsteuer, Bezugsteuer und Andere im Soll, Umsatzsteuer im Haben. Im Entwurf lässt sich der Code je Zeile setzen.
23. Neuer Fehlercode `mwst_konto_falsch`: Bei «Steuerbetrag» lautet die Zeile nicht auf das Steuerkonto des Codes.
24. Gesperrte Codes lassen sich weiterhin bearbeiten (nötig, um bei S1 und S2 den Satz einzutragen).

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Seite mit allen Spalten, Suche und Filter | `packages/web/e2e/steuer.spec.ts`, `packages/api/src/api.test.ts` |
| AK2 Inhaber legt an, ändert, sperrt, aktiviert, löscht; Buchhalter ändert nichts | `packages/db/src/mwst.test.ts`, `api.test.ts`, `steuer.spec.ts`. Abweichung: siehe Festlegung 16. |
| AK3 Verwendeter Code: Code, Satz, Typ, Betragsart fest, kein Löschen; Rest änderbar | `mwst.test.ts`, `api.test.ts`, `steuer.spec.ts` |
| AK4 Sammelaktionen; Übersprungenes mit Grund; Rückfrage nur vor dem Löschen | `mwst.test.ts`, `api.test.ts`, `packages/api/src/mcp.test.ts`, `steuer.spec.ts` |
| AK5 Gesperrter oder nicht gültiger Code wird abgelehnt; Storno ausgenommen | `mwst.test.ts`, `api.test.ts`, `steuer.spec.ts` |
| AK6 Jede Betragsart und Bezugsteuer mit und ohne Vorsteuerkonto; Soll gleich Haben | `packages/domain/src/steuer.test.ts`, `mwst.test.ts`, `api.test.ts`, `steuer.spec.ts` |
| AK7 Überschriebener Steuerbetrag gebucht; gerechneter Wert und Abweichung sichtbar | `steuer.test.ts`, `mwst.test.ts`, `api.test.ts`, `mcp.test.ts`, `steuer.spec.ts` |
| AK8 Vorgabe je MWST-Methode | `mwst.test.ts`, `api.test.ts` |
| AK9 Überführung der bisherigen Codes, Buchungen unverändert | `mwst.test.ts` (führt die Migration 0021 gegen Daten im alten Stand aus) |
| AK10 REST und MCP vollständig, GraphQL liest; Mandantentrennung | `api.test.ts`, `mcp.test.ts`, `mwst.test.ts` |
| AK11 Storno kehrt auch die Steuerzeilen um | `mwst.test.ts` |
| AK12 Barrierefreiheit (axe) in Hell und Retro | `steuer.spec.ts` |

Lokal grün am 13.12.2026: Fachlogik 54 Tests, Datenbank 148, API 115, Gateway 4, Oberfläche 34 (zusammen 355) und 75 Abläufe im Browser (davon 9 neu), die Abläufe je einmal mit hellem und mit dunklem Gerät. Bildschirmfotos der Umsetzung: Projektdateien `phase3/sprint-11/umsetzung/`; die Entwürfe zum Vorschlag liegen in `phase3/sprint-11/`.

## Für das Ausrollen

1. Migration `0021_mwst_stammdaten.sql` läuft beim Ausrollen. Sie ersetzt in jedem Unternehmen die bisherigen Codes (Entscheid 4) und stellt die Vorschlagscodes der Konten um (Festlegung 10).
2. Keine neuen Werte in der SOPS-Datei, kein neuer Dienst.
3. Am 13.12.2026 wurde b13032e mit `infra/scripts/deploy.sh test` ausgerollt: Migration 0021 angewendet, `api-test` und `web-test` neu erstellt, Beta unberührt, Gesundheit ok. Beide Unternehmen der Testumgebung haben danach die 25 Codes, von den bisherigen 13 ist keiner mehr vorhanden.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 13.12.2026 abgehakt («passt», auf Rückfrage «Abnehmen und mergen»). Auf der Testumgebung geprüft wurde der Stand b13032e.

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: `03-Datenmodell.md` (Migrationen bis 0021, `mwst_code`, `buchungszeile`), `05-API-und-MCP.md` (Endpunkte, MCP-Werkzeuge, Abschnitt «Regeln zur Mehrwertsteuer»)
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Buchen mit MWST, MWST-Codes), `docs/support/wissensbasis.md` (Fehlercodes, Fragen), `docs/InApp/stammdaten-mwst.md` (neu), `erfassung.md`, `journal.md`, `buchung.md`, `einstellungen-kontenplan.md`, `README.md`
- [x] `sprints/`: dieses Dokument

## Offenes

- V0-N heisst in der Vorgabe «Nicht steuerbare Leistungen (230)»; die Ziffer 230 des Formulars steht für von der Steuer ausgenommene Leistungen. Die Bezeichnung lässt sich auf der Seite anpassen.
- MWST-Abrechnung nach Ziffern (eigener Sprint); sie wertet Ziffer 1 und Ziffer 2 aus.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
