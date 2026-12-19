# Sprint 13: Geschäftspartner

Stand 19.12.2026 · Inhalt von Reto bestimmt (19.12.2026) · von Reto abgenommen am 19.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Unter «Stammdaten › Geschäftspartner» pflegen Inhaber und Buchhalter die Kunden und Lieferanten des Unternehmens in einer Liste: anlegen, durch Klick auf die Zeile bearbeiten, sperren, aktivieren, mit Kontaktpersonen und Bankverbindungen. Rebell vergibt die Partnernummer. Geschäftspartner gehören nur noch einem Unternehmen. Alles geht auch über API und MCP. |
| Ablauf | Reto sagt, was gemacht wird («Nächster Sprint - Geschäftspartner»); Klärung in zehn einzelnen Fragen; Vorschlag mit Bildschirmentwürfen; Startfreigabe (19.12.2026, «Bei Geschäftspartnerübersicht kein Button Ändern … Sonst passt es.»); Tests zuerst, dann Bau; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

- **Datenbank:** Migration `0023_geschaeftspartner_stammdaten.sql`. `rebell.geschaeftspartner` neu mit `nummer`, `art`, `anrede`, `vorname`, `hausnummer`, `email`, `telefon`, `website`, `bemerkung`; `unternehmen_id` ist Pflicht. Neue Tabellen `partner_nummer_zaehler` (lückenlose Nummer je Unternehmen) und `kontaktperson`. `bankverbindung.erfasst_von`. UID je Unternehmen eindeutig. Trigger: Nummer vergeben und unveränderbar, kein Löschen, gesperrt lässt sich nur aktivieren, Rolle eines bebuchten Partners bleibt, gesperrter Partner nicht neu bebuchbar (Storno ausgenommen). Die zentrale Führung ist entfernt: `mandant.partner_fuehrung` gibt es nicht mehr, die Policies gelten je Unternehmen.
- **Fachlogik:** `packages/db/src/partner.ts` (Liste, Lesen, Dubletten, Anlegen, Ändern, Kontaktpersonen, Bankverbindungen, Sammelaktion); neue Fehlercodes `partner_gesperrt`, `partner_bebucht`, `partner_dublette`, `uid_vergeben` (alle 409).
- **REST:** `GET/POST …/geschaeftspartner`, `GET/PATCH …/geschaeftspartner/{id}` (Kennung oder Partnernummer), `POST …/geschaeftspartner/sammelaktion`, `GET/POST …/{id}/kontaktpersonen`, `PATCH/DELETE …/{id}/kontaktpersonen/{kontaktId}`, `GET/POST …/{id}/bankverbindungen`. Kein `DELETE` für Partner. `GET /v1/unternehmen` liefert neu `schreiben`.
- **MCP:** `geschaeftspartner_suchen` und `geschaeftspartner_anlegen` erweitert; neu `geschaeftspartner_aendern` (auch Kontaktpersonen) und `geschaeftspartner_sammelaktion`.
- **GraphQL (nur lesend):** `geschaeftspartner` mit den neuen Feldern und `kontaktpersonen`; `zentral` entfällt.
- **Oberfläche:** Seite «Stammdaten › Geschäftspartner» (`packages/web/src/seiten/Geschaeftspartner.tsx`, Menu-Schlüssel `stammdaten-geschaeftspartner`, Hilfen in `packages/web/src/partner.ts`). Im Menu steht der Punkt zwischen Mehrwertsteuer und Kostenstellen.
- **Technologie-Stack unverändert.** Keine neue Abhängigkeit.

Nicht in diesem Sprint: Seite «Zahlungsbedingungen»; Prüfung beim Buchen, dass eine Zeile auf einem Sammelkonto einen Partner trägt; offene Posten, Kontoauszug je Partner, Abstimmung Sammelkonto gegen Nebenbuch; Abgleich mit dem UID-Register, Adressprüfung, Import von Partnern; abweichende Rechnungs- und Lieferadressen, Partnergruppen, Kreditlimiten; Personendaten unkenntlich machen.

## Entscheide von Reto (19.12.2026)

1. Volle Pflege wie beim Kontenplan: Liste, Anlegen, Ändern, Sperren, Aktivieren, Massenänderung, alles auch über API und MCP. Die Prüfung beim Buchen (Sammelkonto nur mit Partner) gehört nicht dazu.
2. Eine Liste unter Stammdaten › Geschäftspartner mit Kennzeichen Kunde und Lieferant und einem Filter danach. Keine getrennten Seiten für Kunden und Lieferanten.
3. Partnernummer: Rebell vergibt sie fortlaufend und lückenlos. Sie lässt sich nie ändern.
4. Neue Angaben: Hausnummer als eigenes Feld, E-Mail, Telefon, Website, Bemerkung; Art Firma oder Privatperson mit Anrede, Vorname und Name; je Partner beliebig viele Kontaktpersonen mit Funktion, E-Mail und Telefon.
5. Bankverbindungen (IBAN) werden auf der Seite angezeigt und erfasst. Wie bisher: nur durch angemeldete Personen, nie überschrieben, nicht durch Agenten oder API-Schlüssel.
6. Inhaber und Buchhalter dürfen alles, auch Sperren und Massenänderung. API-Schlüssel legen an und ändern.
7. Kein Löschen, nur Sperren. Die Nummernfolge bleibt lückenlos.
8. Geschäftspartner werden nur noch je Unternehmen geführt. Die zentrale Führung über alle Unternehmen eines Mandanten (Entscheid vom 6.12.2026, «analog SAP») ist aus Rebell entfernt.
9. Dubletten: Eine UID gibt es je Unternehmen nur einmal. Bei gleichem Namen und Ort warnt Rebell und speichert erst nach Rückfrage.
10. Zahlungsbedingung: Beim Partner wird aus den bestehenden ausgewählt. Die Seite «Zahlungsbedingungen» folgt in einem eigenen Sprint.
11. Zur Freigabe: Die Übersicht hat keinen Knopf «Ändern». Einen Partner ändert man mit Klick auf die Zeile. Lesart von Claude (Reto mitgeteilt): «Sperren» und «Aktivieren» bleiben für mehrere Partner; die Massenänderung von Feldern gibt es nicht auf der Seite, nur über API und MCP.

## Festlegungen von Claude

Nr. 1 bis 14 standen im Vorschlag und sind mit Retos Startfreigabe bestätigt. Nr. 15 bis 27 kamen beim Bauen dazu; sie wurden Reto zur Abnahme vorgelegt und sind mit der Abnahme vom 19.12.2026 bestätigt.

1. Die Nummern beginnen je Unternehmen bei 1001. Bestehende Partner erhielten Nummern in der Reihenfolge ihrer Erfassung.
2. Kunden und Lieferanten teilen sich eine Nummernfolge; es gibt keine getrennten Nummernkreise.
3. Weil es kein Löschen gibt, fragt die Seite vor dem ersten Speichern nicht zusätzlich nach; die Dubletten-Warnung weist darauf hin, dass sich ein Partner nur sperren lässt.
4. Dubletten-Vergleich: gleicher Name (bei Privatpersonen Name und Vorname) und gleicher Ort, ohne Rücksicht auf Gross- und Kleinschreibung und Leerzeichen; gesperrte Partner zählen mit.
5. Die Art (Firma, Privatperson) lässt sich nachträglich ändern. Bestehende Partner wurden «Firma».
6. Ein Partner muss Kunde oder Lieferant sein; beides zugleich ist möglich. Eine Rolle lässt sich nur wegnehmen, solange der Partner nicht bebucht ist.
7. «Bebucht» heisst wie beim Kontenplan: jede Buchungszeile zählt, auch Entwurf und storniert.
8. Die Massenänderung `aendern` (nur API und MCP) betrifft Zahlungsbedingung als Kunde und als Lieferant, Sammelkonto Debitoren und Kreditoren, Mahnsperre und Sprache.
9. Kontaktpersonen lassen sich entfernen; das Änderungsprotokoll hält sie fest. Sie haben keine eigene Anmeldung und keine eigene Adresse.
10. Bankverbindungen: Eine neue IBAN mit «Gültig ab» löst die bisherige ab; alte bleiben sichtbar als «abgelöst». Inhaber und Buchhalter dürfen erfassen.
11. Land als Auswahlliste (ISO-Ländercode, Vorgabe Schweiz); PLZ wird nur für die Schweiz und Liechtenstein auf vier Ziffern geprüft. Pflicht ist nur der Name.
12. Die Migration trennt «Strasse Nr.» nur, wenn die Hausnummer eindeutig am Ende steht; sonst bleibt alles im Feld Strasse.
13. Das Fenster zum Bearbeiten ist ein grosses Fenster mit Abschnitten, keine eigene Unterseite. Kontaktpersonen und Bankverbindungen erscheinen erst nach dem Anlegen.
14. Lesende sehen die Seite und die Partner, aber keine Aktionen.
15. Der Menupunkt «Stammdaten › Geschäftspartner» ist für alle Rollen sichtbar, auch für Lesende (sonst erreichen sie die Liste nicht). Kontenplan, Mehrwertsteuer und Kostenstellen bleiben beim Inhaber. Der Bereich «Stammdaten» erscheint damit auch für Buchhalter und Lesende.
16. `GET /v1/unternehmen` liefert neu `schreiben`. Die Oberfläche blendet damit für Lesende alle Aktionen aus; die Rechte prüft weiterhin jeder Aufruf.
17. Nach «Anlegen» bleibt der Partner im Fenster offen, damit Kontaktpersonen und Bankverbindung gleich ergänzt werden können.
18. Eine Kontaktperson ändert man mit Klick auf ihren Namen. «Entfernen» wirkt sofort, ohne Rückfrage. «Sperren» und «Aktivieren» wirken ebenfalls sofort (wie bei den Kostenstellen).
19. Das Sammelkonto erscheint im Fenster nur, wenn Debitoren bzw. Kreditoren aktiviert sind; vorgewählt ist das Standard-Sammelkonto.
20. REST nimmt als `{id}` die Kennung (UUID) oder die Partnernummer.
21. Auflösen der zentralen Partner in der Migration: Der Partner bleibt beim ersten Unternehmen, das ihn als Kunde oder Lieferant führte; jedes weitere Unternehmen erhält eine Kopie mit seiner Rolle, den Bankverbindungen und seinen Buchungszeilen. Partner, die kein Unternehmen als Kunde oder Lieferant führte, waren nirgends sichtbar und wurden entfernt.
22. Trugen zwei Partner eines Unternehmens dieselbe UID, behielt sie der zuerst erfasste; beim andern steht sie in der Bemerkung.
23. Die PLZ-Regel gilt für neue und geänderte Partner; bestehende Adressen bleiben, wie sie sind.
24. «Erfasst von» ist bei Bankverbindungen aus der Zeit vor Sprint 13 leer; der Name wird erst seit diesem Sprint festgehalten.
25. Ein Aufruf mit `aktiv: true` und weiteren Feldern aktiviert zuerst und speichert dann die Felder.
26. «Buchung erfassen» hat weiterhin kein Feld für den Partner; eine Zeile erhält ihren Partner über API und MCP. Daran ändert dieser Sprint nichts.
27. Nebenbei korrigiert: In einer angehakten Zeile hatte die graue Marke «bebucht» in der Ansicht Retro zu wenig Kontrast (betrifft auch Kontenplan und Kostenstellen).

## Fachliche und rechtliche Hinweise

- **Datenschutz (DSG):** Privatpersonen und Kontaktpersonen sind Personendaten. Weil sich ein Partner nicht löschen lässt, kann Rebell die Daten eines nie bebuchten Partners auf ein Löschbegehren hin nicht entfernen. Als Idee festgehalten: «Personendaten eines unbebuchten Partners unkenntlich machen» (Nummer bleibt, Inhalt wird geleert).
- **QR-Rechnung:** Strasse und Hausnummer sind getrennt, wie es die strukturierte Adresse verlangt.
- **Bankverbindungen:** Nur Menschen erfassen eine IBAN, nichts wird überschrieben, und die Seite zeigt, wer sie erfasst hat (Schutz vor Betrug mit geänderten Bankverbindungen).

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Liste mit Spalten, Suche und Filtern | `packages/web/e2e/zzz-geschaeftspartner.spec.ts`, `packages/web/src/partner.test.ts`, `packages/api/src/api.test.ts` |
| AK2 Nummer von Rebell, lückenlos (auch gleichzeitig und nach Fehler), nie setz- oder änderbar | `packages/db/src/partner.test.ts`, `api.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK3 Firma und Privatperson, Anzeigename | `partner.test.ts` (db), `zzz-geschaeftspartner.spec.ts` |
| AK4 Hausnummer getrennt; E-Mail, Telefon, Website, Bemerkung; ungültige E-Mail, UID, PLZ abgelehnt | `partner.test.ts` (db), `api.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK5 Kontaktpersonen hinzufügen, ändern, entfernen | `partner.test.ts` (db), `api.test.ts`, `packages/api/src/mcp.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK6 Bankverbindungen mit «Gültig ab» und «Erfasst von»; nur Menschen; nichts änderbar | `partner.test.ts` (db), `api.test.ts`, `mcp.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK7 Rollen, Sammelkonto, Zahlungsbedingung, Mahnsperre | `partner.test.ts` (db), `packages/db/src/sammelkonten.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK8 Sperren und Aktivieren, kein Löschen; gesperrt nur aktivieren, nicht neu bebuchbar | `partner.test.ts` (db), `api.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK9 «Partner von/bis»; Sammelaktionen mit Grund; kein Knopf «Ändern»; `aendern` über API und MCP | `partner.test.ts` (db), `api.test.ts`, `mcp.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK10 UID eindeutig; Dublettenwarnung mit Treffern und Bestätigung | `partner.test.ts` (db), `api.test.ts`, `mcp.test.ts`, `zzz-geschaeftspartner.spec.ts` |
| AK11 Inhaber und Buchhalter alles; Lesende ohne Aktionen; API-Schlüssel ohne Sperren und Sammelaktion | `partner.test.ts` (db), `api.test.ts`, `zzz-geschaeftspartner.spec.ts`. Die Ansicht für Lesende läuft im Browser mit einer abgefangenen Antwort der API, weil die Testreihe keine lesende Person kennt. |
| AK12 Zentrale Führung entfernt | `packages/db/src/stammdaten.test.ts`, `api.test.ts` |
| AK13 Menupunkt für Inhaber und Buchhalter | `zzz-geschaeftspartner.spec.ts`, `stammdaten.spec.ts`, `f6.spec.ts`, `sprint7.spec.ts`, `zz-kostenstellen.spec.ts` |
| AK14 REST und MCP vollständig, GraphQL liest; Mandantentrennung; Änderungsprotokoll | `api.test.ts`, `mcp.test.ts`, `partner.test.ts` (db) |
| AK15 Barrierefreiheit (axe) in Hell und Retro | `zzz-geschaeftspartner.spec.ts` |

Lokal grün am 19.12.2026: Fachlogik 54 Tests, Datenbank 187, API 127, Gateway 4, Oberfläche 37 (zusammen 409) und 96 Abläufe im Browser (davon 10 neu), die Abläufe je einmal mit hellem und mit dunklem Gerät. GitHub Actions grün auf 71e8ce9. Bildschirmfotos der Umsetzung: Projektdateien `phase3/sprint-13/umsetzung/`; die Entwürfe zum Vorschlag liegen in `phase3/sprint-13/`.

## Für das Ausrollen

1. Migration `0023_geschaeftspartner_stammdaten.sql` läuft beim Ausrollen. Sie verändert bestehende Daten und lässt sich nicht zurücknehmen: zentrale Partner werden je Unternehmen aufgeteilt (Festlegung 21), jeder Partner erhält seine Nummer, «Strasse Nr.» wird wo eindeutig getrennt, doppelte UID wandern in die Bemerkung (Festlegung 22). Vor dem Ausrollen auf Beta die übliche Sicherung prüfen.
2. Keine neuen Werte in der SOPS-Datei, kein neuer Dienst.
3. Am 19.12.2026 wurde 71e8ce9 mit `infra/scripts/deploy.sh test` ausgerollt: Migration 0023 angewendet, `api-test`, `web-test` und `pg-test` neu erstellt, Beta unberührt, Gesundheit ok.
4. Wer die API nutzt: `zentral` und `partnerId` beim Anlegen gibt es nicht mehr; unbekannte Felder lehnt die API ab.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 19.12.2026 abgehakt («Passt»). Auf der Testumgebung geprüft wurde der Stand 71e8ce9.

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: `03-Datenmodell.md` (Migrationen bis 0023; `mandant`, `geschaeftspartner`, `partner_nummer_zaehler`, `geschaeftspartner_rolle`, `kontaktperson`, `bankverbindung`), `05-API-und-MCP.md` (Endpunkte, GraphQL, MCP-Werkzeuge, neuer Abschnitt «Regeln zu Geschäftspartnern»)
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt 4c Geschäftspartner, Claude-Tabelle), `docs/support/wissensbasis.md` (Fehlercodes, Abschnitt «Geschäftspartner»), `docs/InApp/stammdaten-geschaeftspartner.md` (neu), `rahmen.md`, `README.md`
- [x] `sprints/`: dieses Dokument

## Offenes

- Seite «Zahlungsbedingungen» (anlegen, ändern, sperren) als eigener Sprint.
- Prüfung beim Buchen, dass eine Zeile auf einem Sammelkonto einen Kunden oder Lieferanten trägt (offen seit Sprint 9).
- Personendaten eines unbebuchten Partners unkenntlich machen (DSG, Löschbegehren).
- Feld für den Partner in «Buchung erfassen».
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
