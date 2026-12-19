# Sprint 16: Kreditoren & Agents

Stand 19.12.2026 · Inhalt von Reto bestimmt (19.12.2026) · zur Abnahme vorgelegt, noch nicht abgenommen

| | |
| --- | --- |
| Sprint-Ziel | Unter «Kreditoren › Buchung erfassen» lassen sich Lieferantenrechnungen als PDF hochladen. Atomic-Agents (je Feld ein eigener Modellaufruf) lesen Kopf und Positionen aus, jeder Wert trägt eine Confidence und seine Fundstelle. Rebell gleicht mit den Lieferantenstammdaten ab, füllt die Buchungsmaske vor und legt beim Speichern die Rechnung samt Buchungsentwurf an. |
| Ablauf | Reto sagt, was gemacht wird (Vorgabe im Thread, Felder des Kopfs, der Positionen und der Maske); Klärung in neun einzelnen Fragen; fünf Ergänzungen von Claude bestätigt («Ja, nimm die Punkte so auf»); Vorschlag mit Bildschirmentwürfen; Startfreigabe (19.12.2026, «Sonst passt es.», «ok»); Tests zuerst, dann Bau. |
| Daten | Nur Testdaten. Retos zehn echte Testrechnungen liegen im Projektordner, nicht im Repository. |

## Umfang

- **Fachlogik** (`packages/domain`): `qr-rechnung.ts` liest den Inhalt eines Swiss-QR-Codes samt Swico-Angaben (S1). `lieferantenrechnung.ts` prüft die Lesungen und korrigiert die Confidence (`lesungenPruefen`), gleicht den Lieferanten ab (`lieferantAbgleichen`: UID oder MWST-ID, dann IBAN, dann Name und PLZ), vergleicht die Zahlungsbedingung (`zahlungsbedingungAbgleichen`), schlägt die Kontierung vor (`kontierungVorschlagen`, je MWST-Satz oder je Position) und den MWST-Code (`mwstCodeVorschlagen`).
- **Datenbank** (`packages/db`): Migration `0024_lieferantenrechnung.sql` mit den Tabellen `lieferantenrechnung` und `rechnung_lesung`, dem Schalter `unternehmen.ki_auslesen_aktiv` und den Regeln dazu. Abfragen in `src/lieferantenrechnung.ts`.
- **Modell-Gateway** (`packages/gateway`): Aufrufe mit PDF, fester Antwortform (JSON-Schema) und Zwischenspeicher; `aufrufenMitProtokoll` liefert die Kennung des Protokolleintrags.
- **Lesen** (`packages/api`): `rechnung-pdf.ts` (PDF prüfen, QR-Code per Programm lesen), `rechnung-agents.ts` (34 Atomic-Agents: einer grenzt die Positionen ab, 22 lesen den Kopf, 11 die Positionen), `rechnung-lesen.ts` (Haupt-Agent: reiht ein, ruft die Agents auf, speichert).
- **REST:** neu `…/lieferantenrechnungen` (hochladen, Liste, einzelne Rechnung, Maske ändern, `erfassen`, `nochmals-lesen`, `verwerfen`, `stammdaten`). `PATCH unternehmen/{id}` kennt `kiAuslesenAktiv`.
- **GraphQL (nur lesend):** neu `lieferantenrechnungen` und `lieferantenrechnung`.
- **MCP:** fünf neue Werkzeuge (`lieferantenrechnung_hochladen`, `lieferantenrechnungen_auflisten`, `lieferantenrechnung_abrufen`, `lieferantenrechnung_erfassen`, `lieferantenrechnung_verwerfen`).
- **Oberfläche, neu:** «Kreditoren › Buchung erfassen» mit Eingangsliste (`/u/$u/kreditoren/rechnungen`, `Rechnungen.tsx`) und Prüfmaske (`/u/$u/kreditoren/rechnungen/$r`, `Rechnung.tsx`) mit dem PDF daneben (`PdfAnsicht.tsx`).
- **Oberfläche, geändert:** Einstellungen › Unternehmen mit dem Kästchen «Rechnungen durch KI auslesen» (nur Inhaber).
- **Messung** (AK28): `rechnung-messung.ts` (Vergleich mit dem Soll, Bericht), `messung-testsatz.ts` (sechs erfundene Rechnungen), `messung-cli.ts` (Lauf gegen eine Umgebung).
- **Technologie-Stack erweitert** (von Reto mit der Startfreigabe bestätigt): `pdfjs-dist` (Apache 2.0), `zxing-wasm` (MIT), `@napi-rs/canvas` (MIT); Modell Claude Haiku 5.5 für alle Atomic-Agents.

Nicht in diesem Sprint: Offene Posten und Zahlungen; Kontierungsvorschlag (Gegenkonto) aus dem gelesenen Inhalt; Buchen in Fremdwährung; Rechnungen per E-Mail empfangen; andere Formate als PDF (Foto, E-Rechnung als XML); mehrere Rechnungen in einem PDF.

## Entscheide von Reto (19.12.2026)

1. Start mit dem Hochladen von einem oder mehreren PDF, je PDF eine Rechnung.
2. Ein Agent mit Atomic-Agents, je Feld einer. Kopf: Lieferant Name, Strasse, Strassen-Nr., PLZ, Ort, Rechnungsnummer, Rechnungsreferenz, UID, MWST-ID, Rechnungsdatum, Währung, Netto, Brutto, MWST-Sätze (mehrere), Zahlungsbedingungen, IBAN (mehrere), BIC, Zahlungsreferenz. Positionen: Artikelnummer, Bezeichnung, Anzahl, Mengeneinheit, Preis exkl. und inkl. MWST, MWST-Satz, Netto, Brutto, MWST.
3. Zusätzlich «Rechnungsinhalt» (Kopf) und «Rechnungspositionsinhalt» (je Position), gespeichert für den späteren Kontierungsvorschlag.
4. Jeder Wert hat eine Confidence (Tief, Mittel, Hoch, Sehr hoch), und die Fundstelle auf der Rechnung ist ersichtlich.
5. Abgleich mit den Lieferantenstammdaten: Lieferant erkennen (sonst Meldung), IBAN gehört zum Lieferanten, UID und MWST-ID prüfen, Zahlungsbedingung abgleichen. Bei Übereinstimmung Werte und Kreditoren-ID vorabfüllen. Ist der Lieferant eindeutig erkannt, weichen aber Stammdaten ab, schlägt Rebell die Aktualisierung vor.
6. Maske. Kopf: Lieferanten-ID, Kopftext, Rechnungsnummer, Rechnungsreferenz, Rechnungsdatum, Buchungsdatum, Zahlungsbedingungen, IBAN, IBAN-Referenz, Typ Rechnung oder Gutschrift. Kontierungszeile: Gegenkonto, Positionstext, Netto, MWST-Code, MWST-Betrag, Brutto.
7. Alle gelesenen Werte bleiben gespeichert. Vorgabe ist eine Buchungszeile je Rechnung; die Positionen lassen sich als Zeilen übernehmen.
8. Speichern erzeugt die Rechnung und einen Buchungsentwurf (Aufwand und Vorsteuer an Kreditoren mit Lieferant); gebucht wird mit Freigeben. Offene Posten folgen später.
9. Ein Modellaufruf je Feld, alle gleichzeitig; der Haupt-Agent prüft die Stimmigkeit.
10. Auslesen über die Anthropic API (USA) nur mit Schalter je Unternehmen (Inhaber, Vorgabe aus, mit Hinweis); sonst Erfassung von Hand.
11. Der QR-Code der QR-Rechnung wird zusätzlich per Programm gelesen.
12. Fundstelle als Markierung im PDF neben der Maske; bei Scans ohne Text Seite und Wortlaut.
13. Unbekannter Lieferant oder unbekannte IBAN: Meldung und Anlegen per Klick, die Person bestätigt; Betrugswarnung bei neuer IBAN.
14. Abweichungen bei UID, MWST-ID und Zahlungsbedingung sind nur Warnungen. Gleiche Rechnungsnummer beim gleichen Lieferanten wird abgelehnt, dasselbe PDF gemeldet.
15. Eingangsliste mit Status; das Lesen läuft im Hintergrund.
16. Gebucht wird nur in CHF. Fremdwährung wird gelesen und gespeichert, mit Hinweis.
17. Von Claude vorgeschlagen und von Reto bestätigt: Positionen zweistufig (zuerst abgrenzen, dann je Feld lesen); Confidence durch harte Prüfungen korrigiert («Sehr hoch» nur mit Bestätigung); das eigene Unternehmen als Kontext für jeden Agent; Lieferantenabgleich per Programm; je MWST-Satz eine Buchungszeile als Vorschlag.

## Festlegungen von Claude

Nr. 1 bis 15 standen im Vorschlag und sind mit Retos Startfreigabe bestätigt. N1 bis N4 kamen aus Retos Testrechnungen dazu und wurden Reto vor dem Bau mitgeteilt («ok»). Nr. 16 bis 25 kamen beim Bauen dazu und sind Reto zur Abnahme vorzulegen.

1. Zwei zusätzliche Atomic-Agents: «Belegart» (Rechnung oder Gutschrift) und «Positionen abgrenzen».
2. UID und MWST-ID bleiben zwei Agents, obwohl es dieselbe Nummer ist; stimmen sie überein, stützt das die Confidence.
3. Nur PDF, höchstens 10 MB und 20 Seiten je Rechnung.
4. Das PDF geht beim Hochladen sofort ins unveränderbare Archiv, auch wenn die Rechnung später verworfen wird. Verworfenes bleibt als Beleg erhalten.
5. Maske zusätzlich mit «Fällig am» und Kostenstelle je Zeile (wenn im Unternehmen aktiviert).
6. Der Vorschlag für den Kopftext lautet «Lieferant, Rechnung Nummer».
7. Vorgabe Buchungsdatum: heute.
8. Speichern ist auch bei Warnungen möglich; gesperrt sind nur: doppelte Rechnungsnummer, fehlender Lieferant, Fremdwährung, unvollständige Zeilen.
9. Wird der Buchungsentwurf gelöscht, kehrt die Rechnung in den Status «bereit zur Prüfung» zurück; wird die Buchung storniert, bleibt die Rechnung «erfasst» und die Rechnungsnummer belegt.
10. Die Rolle «lesend» sieht Eingang und Rechnungen; API-Schlüssel mit Rolle Buchhalter dürfen hochladen, abrufen und erfassen, aber keine Stammdaten aus Rechnungen ändern und keine IBAN anlegen.
11. Der Schalter heisst «Rechnungen durch KI auslesen» und steht unter Einstellungen › Unternehmen; nur der Inhaber ändert ihn.
12. Die Warnung zur fehlenden MWST-Nummer (MWSTG) ist nur ein Hinweis.
13. Der Menupunkt bleibt «Kreditoren › Buchung erfassen» (Kennung `kreditoren-buchung` unverändert, Favoriten bleiben gültig). «Kreditoren › Offene Posten» bleibt Platzhalter.
14. Anweisungen und Antworten der Agents sind deutsch. Geändert nach Retos Testrechnungen: Deutsch und Englisch werden gemessen.
15. Die Lesungen bleiben dauerhaft gespeichert (auch nach dem Erfassen), als Grundlage für den späteren Kontierungsvorschlag und für die Messung.
- N1. Der QR-Code liefert auch die Swico-Angaben (Rechnungsnummer, Belegdatum, Kundenreferenz, UID, MWST-Sätze, Konditionen).
- N2. Eigener Atomic-Agent «Rundungsbetrag»; die Rundung geht in die Kontierung ein.
- N3. Eigener Atomic-Agent «Rechnungsempfänger»; passt er nicht zum eigenen Unternehmen, warnt die Maske. Lässt der Lieferant die Rechtsform weg («Muster» statt «Muster AG»), gilt das als passend.
- N4. «Zahlbar bis» wird in Tage netto umgerechnet und so mit den Zahlungsbedingungen abgeglichen.
16. Das PDF wird erst beim Freigeben der Buchung in der Prüfwert-Kette mit ihr verknüpft. Sonst liesse sich der Entwurf nie mehr löschen. Im Entwurf zeigt die Buchung das PDF über die Rechnung.
17. Das Lesen läuft im Dienst `api` direkt nach dem Hochladen, ohne eigenen Dienst: zwei Rechnungen gleichzeitig, je Rechnung höchstens zwölf Modellaufrufe gleichzeitig. Das PDF steht in jedem Aufruf an derselben Stelle; der erste Aufruf (Positionen abgrenzen) legt es in den Zwischenspeicher des Modells, die übrigen lesen es von dort. Die Anweisungen tragen eine Version (`s16-1`), die im Protokoll des Gateways steht. Nach einem Neustart setzt Rebell hängige Rechnungen auf «Fehler»; «Nochmals lesen» beginnt neu.
18. Steht dieselbe Nummer als UID und als MWST-ID auf der Rechnung, schlägt Rebell sie nicht als Ergänzung der Stammdaten vor.
19. Mehrfachwerte (IBAN, MWST-Sätze) sind eigene Lesungen mit laufender Nummer. Zusätzliche Felder: Fällig am, Tage netto, Skonto (Prozent, Tage), Zahlungsempfänger (QR-Code), MWST-Grundlage.
20. Ohne Schalter liest Rebell trotzdem den QR-Code per Programm (das bleibt im Haus) und füllt IBAN, Referenz und Betrag vor. Ein Modellaufruf findet nicht statt.
21. Der Schalter «Rechnungen durch KI auslesen» lässt sich nicht über das MCP-Werkzeug `unternehmen_aendern` setzen. Über REST setzt ihn nur der Inhaber.
22. Gibt es zum MWST-Satz der Rechnung mehrere passende Vorsteuer-Codes, schlägt Rebell keinen vor. Wählt die Person das Gegenkonto und hat dieses einen MWST-Code, übernimmt die Zeile ihn (wie in den Buchungsmasken).
23. Werden die Positionen als Zeilen übernommen, rechnet Rebell die Steuer je Zeile. Die Summe kann darum um Rappen vom Total der Rechnung abweichen; die Maske zeigt «weicht ab», und die Person passt den MWST-Betrag einer Zeile an.
24. Die Messung (AK28) läuft über die REST-Schnittstelle gegen eine laufende Umgebung und misst die gespeicherten Lesungen. So misst sie den Weg, den auch eine echte Rechnung nimmt. Der Vergleich übersieht Gross- und Kleinschreibung, Leerzeichen und Tausenderzeichen; freie Texte (Rechnungsinhalt) werden an einem Stichwort gemessen.
25. Die PDF-Ansicht lädt ihre Bibliothek erst, wenn eine Rechnung geöffnet wird, und kommt ohne Lockerung der Sicherheitsregeln des Browsers (Content Security Policy) aus.

## Fachliche Hinweise

- **Datenschutz:** Mit eingeschaltetem Schalter geht das ganze PDF an die Anthropic API in den USA (Bekanntgabe ins Ausland nach DSG Art. 16). Der Hinweis beim Schalter sagt das; die Vorgabe ist aus. Der QR-Code wird auf dem eigenen Server gelesen.
- **Vorsteuer:** Rebell bucht die Vorsteuer mit dem MWST-Code der Zeile wie in Sprint 11. Ob eine Rechnung die Angaben nach MWSTG Art. 26 trägt, prüft Rebell nicht; die Warnungen zu UID und MWST-ID helfen dabei.
- **Aufbewahrung:** Das PDF liegt ab dem Hochladen unveränderbar im Belegarchiv (GeBüV), auch wenn die Rechnung verworfen wird.
- **Bankverbindung:** Eine neue IBAN bei einem bekannten Lieferanten ist ein bekanntes Betrugsmuster. Rebell warnt und übernimmt sie nur mit ausdrücklichem Haken einer Person.
- **Confidence:** «Sehr hoch» vergibt nie der Agent, sondern nur Rebell nach einer Bestätigung (Prüfziffer, QR-Code, Summe, Stammdaten). Ein Widerspruch senkt die Confidence auf «Tief».

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Hochladen und Eingangsliste, mehrere PDF | `packages/web/e2e/zzzzz-rechnungen.spec.ts` |
| AK2 Beleg im Archiv, Status wechselt ohne Neuladen | `packages/db/src/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK3 Fehlerhaftes PDF, «Nochmals lesen» | `packages/api/src/rechnung-pdf.test.ts`, `packages/api/src/lieferantenrechnung.test.ts`, `db/…/lieferantenrechnung.test.ts` |
| AK4 Dasselbe PDF nochmals | `db/…/lieferantenrechnung.test.ts`, `api/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK5 Ohne Schalter kein Aufruf an die Anthropic API | `api/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK6 Ein Aufruf je Atomic-Agent, Protokoll im Gateway | `api/…/lieferantenrechnung.test.ts`, `packages/gateway/src/gateway.test.ts` |
| AK7 Werte mit Agent, Wortlaut, Seite, Confidence; Maske überschreibt nicht | `db/…/lieferantenrechnung.test.ts` |
| AK8 Je Position genau ein Wert | `packages/api/src/rechnung-agents.test.ts` |
| AK9 Regeln zur Confidence | `packages/domain/src/lieferantenrechnung.test.ts` |
| AK10 QR-Code, Quelle «QR», Widerspruch | `packages/domain/src/qr-rechnung.test.ts`, `rechnung-pdf.test.ts`, `db/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK11 Ausgefallener Agent, Monatslimit | `rechnung-agents.test.ts`, `api/…/lieferantenrechnung.test.ts`, `db/…/lieferantenrechnung.test.ts` |
| AK12 Abgleich mit den Lieferantenstammdaten | `domain/…/lieferantenrechnung.test.ts`, `db/…/lieferantenrechnung.test.ts` |
| AK13 Lieferant anlegen, IBAN nur mit Haken | `zzzzz-rechnungen.spec.ts`, `packages/db/src/partner.test.ts` (IBAN nur durch Menschen) |
| AK14 Stammdaten aktualisieren | `db/…/lieferantenrechnung.test.ts`, `api/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK15 Gleiche Rechnungsnummer abgelehnt | `db/…/lieferantenrechnung.test.ts`, `api/…/lieferantenrechnung.test.ts` |
| AK16 Maske mit allen Feldern, Confidence, Marke «QR» | `zzzzz-rechnungen.spec.ts` |
| AK17 Klick markiert die Fundstelle | `zzzzz-rechnungen.spec.ts`, `packages/web/src/rechnung.test.ts`; Scan ohne Text: von Hand |
| AK18 Zeile je MWST-Satz oder je Position | `domain/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK19 Netto, MWST und Brutto rechnen sich | `web/src/rechnung.test.ts`, `domain/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK20 Speichern legt Rechnung und Buchungsentwurf an | `db/…/lieferantenrechnung.test.ts`, `api/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK21 Fremdwährung | `db/…/lieferantenrechnung.test.ts` |
| AK22 Verwerfen | `db/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK23 «Alle gelesenen Werte» | `db/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK24 REST, MCP, GraphQL | `api/…/lieferantenrechnung.test.ts`, `packages/api/src/mcp.test.ts` |
| AK25 Rechte und Mandantentrennung | `db/…/lieferantenrechnung.test.ts`, `api/…/lieferantenrechnung.test.ts` |
| AK26 Text der Rechnung steuert die Agents nicht | `rechnung-agents.test.ts` (Aufbau der Anweisung); am echten Modell: Testrechnung `erfunden-6-mit-anweisungen.pdf` in der Messung |
| AK27 Schalter, Vorgabe aus, nur Inhaber, Hinweis | `db/…/lieferantenrechnung.test.ts`, `api/…/lieferantenrechnung.test.ts`, `zzzzz-rechnungen.spec.ts` |
| AK28 Messung | `packages/api/src/rechnung-messung.test.ts`, `messung-testsatz.test.ts`; der Bericht selbst: siehe «Offenes» |
| AK29 Barrierefreiheit (axe) in Hell und Retro | `zzzzz-rechnungen.spec.ts` |

Lokal grün am 19.12.2026: Typprüfung aller Pakete, Fachlogik 119 Tests, Datenbank 229, API 171, Gateway 5, Oberfläche 45 (zusammen 569) und 136 Abläufe im Browser (davon 13 aus diesem Sprint), je einmal mit hellem und mit dunklem Gerät.

Nicht automatisch geprüft: das Lesen mit dem echten Modell (in allen Tests ersetzt ein Drehbuch das Modell, kein Aufruf verlässt den Rechner); das Messskript im Lauf gegen eine Umgebung; die Fundstelle bei einem Scan ohne Text; Hineinziehen von Dateien mit der Maus.

## Messung (AK28)

Der Testsatz besteht aus Retos zehn echten Rechnungen (Deutsch und Englisch, mit QR-Teil; im Projektordner, je mit einer Datei `<Name>.soll.json`) und sechs erfundenen Rechnungen aus `messung-testsatz.ts` (Gutschrift, zwei MWST-Sätze, Fremdwährung EUR, ohne QR-Teil mit Skonto und Rundung, dieselbe als Scan ohne Text, Rechnung mit eingeschleusten Anweisungen).

```
REBELL_API_SCHLUESSEL=rbl_… pnpm --filter @rebell/api messung -- --url https://<Testumgebung> --unternehmen <id> --ordner <Ordner mit den echten Rechnungen> --bericht messbericht.md
```

Der Bericht weist die Trefferquote je Atomic-Agent aus, den Anteil richtiger Werte je Confidence und jede Abweichung einzeln. Die Sollwerte der echten Rechnungen hat Claude aus den PDF erstellt; sie nennen nur Felder, die auf der Rechnung eindeutig sind.

## Für das Ausrollen

1. Migration `0024_lieferantenrechnung.sql` (läuft beim Ausrollen von selbst).
2. Neue Werte in der SOPS-Datei für `api-test`: `ANTHROPIC_API_KEY` (Schlüssel des Workspace «Rebell») und `KI_MONATSLIMIT_USD_TEST` (Monatslimit in USD). Fehlt eines davon, startet der Dienst ohne Modell und liest nur den QR-Code.
3. Ausrollen auf die Testumgebung mit `infra/scripts/deploy.sh test`. Geändert sind `api` und `web`; das Image von `api` enthält neu `pdfjs-dist`, `zxing-wasm` und `@napi-rs/canvas`.
4. Danach im Testunternehmen unter Einstellungen › Unternehmen «Rechnungen durch KI auslesen» einschalten und die Messung laufen lassen.

Ausgerollt am 19.12.2026: zuerst Stand d80d178, danach mit `KI_MONATSLIMIT_USD_TEST=20` (Entscheid Reto: 20 USD pro Monat). Rückmeldung Reto nach dem ersten Ausrollen: Die Erkennung ging «extrem schnell» und las nichts; Ursache waren das fehlende Monatslimit und der ausgeschaltete Schalter. Daraus nachgebaut: Die Eingangsliste zeigt den ausgeschalteten Schalter als gelben Hinweis, und Eingangsliste und Einstellungen sagen, wenn auf dem Server kein Modell angebunden ist (`ki_modell_angebunden` in `GET /v1/unternehmen`).

## Checkliste vor Abschluss

Wird bei der Abnahme mit Reto abgehakt.

- [ ] Technologie-Stack und Infrastruktur: `dokumentation/01-Technologie-Stack.md` (PDF lesen und anzeigen, QR-Code, Modell-Gateway im Einsatz), `02-Infrastruktur.md` (Anthropic API, neue Werte für `api-test`)
- [ ] `dokumentation/`: `03-Datenmodell.md` (Lieferantenrechnungen, Lesungen, Schalter), `05-API-und-MCP.md` (REST, GraphQL, MCP, Regeln); `00`, `04` und `README.md` geprüft, keine Änderung nötig
- [ ] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt 4d), `docs/support/wissensbasis.md` (Fehlercodes, Abschnitt Sprint 16), `docs/InApp/kreditoren-buchung.md` und `kreditoren-rechnung.md` (neu), `einstellungen-unternehmen.md`, `README.md`
- [ ] `sprints/`: dieses Dokument

## Offenes

- **Messbericht (AK28):** Das Messskript und der Testsatz stehen. Der Lauf braucht die Testumgebung mit Schlüssel und Monatslimit; der Bericht wird nach dem Ausrollen erstellt und hier beigelegt. Erst er zeigt, ob Haiku 5.5 für alle Agents genügt.
- **Mehrere passende Vorsteuer-Codes** (Festlegung 22): Der Standard-Kontenplan hat zu 8.1 % zwei Vorsteuer-Codes (Material und Dienstleistung, Investition und Betriebsaufwand). Darum bleibt der MWST-Code meist leer, bis das Gegenkonto gewählt ist. Der Kontierungsvorschlag eines späteren Sprints löst das.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
