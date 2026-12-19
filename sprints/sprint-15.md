# Sprint 15: Kontoauszug

Stand 19.12.2026 · Inhalt von Reto bestimmt (19.12.2026) · von Reto abgenommen am 19.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Unter Berichtswesen gibt es den Menupunkt «Kontoauszug». Er zeigt für ein gewähltes Konto alle gebuchten Buchungen eines Zeitraums, mit Anfangssaldo, laufendem Saldo und Endsaldo. Von jeder Zeile gelangt man zur Buchung und ihren Belegen, und von den Kontonummern in den übrigen Berichten gelangt man zum Kontoauszug. |
| Ablauf | Reto sagt, was gemacht wird (Sprint-Idee «Kontoauszug»); Klärung in sechs einzelnen Fragen; Vorschlag mit Bildschirmentwürfen; Startfreigabe (19.12.2026, «passt»); Tests zuerst, dann Bau; Abnahme durch Reto am 19.12.2026 («passt»). |
| Daten | Nur Testdaten |

## Umfang

- **Fachlogik:** `kontoauszugErstellen` in `packages/domain/src/berichte.ts` rechnet aus Anfangssaldo und Bewegungen den laufenden Saldo, die Summen Soll und Haben, den Umsatz und den Endsaldo.
- **Datenbank:** `kontoauszug` in `packages/db/src/berichte.ts`. Keine Migration; alle Angaben stehen in Buchung und Buchungszeile.
- **REST:** neu `GET /v1/unternehmen/{id}/berichte/kontoauszug?konto=…&von=…&bis=…&format=json|csv|pdf` (`packages/api/src/app.ts`, Export in `kontoauszug-export.ts`).
- **GraphQL (nur lesend):** neu `kontoauszug(unternehmenId, konto, von, bis)`.
- **MCP:** `bericht_abrufen` kennt den Bericht `kontoauszug` mit dem Parameter `konto`. Kein neues Werkzeug.
- **Oberfläche, neu:** Seite «Berichtswesen › Kontoauszug» (`/u/$u/berichte/kontoauszug`, Menu-Schlüssel `kontoauszug`, `packages/web/src/seiten/Kontoauszug.tsx`). Konto und Zeitraum stehen in der Adresse.
- **Oberfläche, geändert:** Kontonummern in Saldenliste, Bilanz und Erfolgsrechnung (Detail nach Kontengruppen) sind Links zum Kontoauszug (`Berichte.tsx`). Im Kontenplan steht im Fenster eines Kontos der Link «Kontoauszug öffnen» (`Kontenplan.tsx`). Angaben in der Adresse werden als einfacher Text geschrieben (`router.tsx`).
- **Technologie-Stack unverändert** (PDF mit pdfkit wie bei den übrigen Berichten).

Nicht in diesem Sprint: Kontobereich (mehrere Konten in einem Auszug, Ausdruck aller Kontoblätter); Entwürfe im Auszug; Filter nach Text, Kostenstelle oder MWST-Code; Kontoauszug je Geschäftspartner (offene Posten) und je Kostenstelle; Abstimmen mit dem Bankauszug (camt), Abhaken von Zeilen.

## Entscheide von Reto (19.12.2026)

1. Unter Berichtswesen ein Submenupunkt «Kontoauszug»: alle Buchungen für das ausgewählte Konto.
2. Zeitraum Von/Bis frei wählbar, Vorgabe ist das laufende Geschäftsjahr. Oben der Anfangssaldo, je Buchung der laufende Saldo, unten der Endsaldo.
3. Nur gebuchte Buchungen. Stornierte Buchungen und ihre Stornobuchung erscheinen beide und sind gekennzeichnet. Entwürfe erscheinen nicht.
4. Spalten: Datum, Beleg-Nr., Text, Gegenkonto (bei mehreren «diverse»), MWST-Code, Kostenstelle, Soll, Haben, Saldo. MWST-Code und Kostenstelle nur, wenn im Unternehmen aktiv.
5. Ein Konto je Auszug, wählbar über ein Suchfeld (Nummer oder Name), mit Pfeilen zum vorherigen und nächsten Konto. Kein Kontobereich.
6. Export als PDF und CSV wie bei den übrigen Berichten.
7. Verknüpfung in beide Richtungen: Eine Zeile öffnet die Buchung. Kontonummern in Saldenliste, Bilanz, Erfolgsrechnung und Kontenplan öffnen den Kontoauszug mit gleichem Zeitraum.

## Festlegungen von Claude

Nr. 1 bis 9 standen im Vorschlag und sind mit Retos Startfreigabe bestätigt. Nr. 10 bis 16 kamen beim Bauen dazu; sie wurden Reto zur Abnahme vorgelegt und sind mit der Abnahme vom 19.12.2026 bestätigt.

1. Der Saldo wird wie in der Saldenliste als Soll minus Haben gezeigt. Ein Haben-Überschuss (üblich bei Passiven und Ertrag) erscheint mit Minuszeichen.
2. Steuerzeilen, die Rebell selbst ergänzt hat (zum Beispiel auf dem Vorsteuerkonto), erscheinen im Auszug des Steuerkontos wie jede andere Zeile, mit dem MWST-Code der Buchung.
3. Als Text steht der Zeilentext, wenn die Zeile einen hat, sonst der Buchungstext.
4. Hat eine Buchung mehrere Zeilen auf demselben Konto, erscheint jede Zeile einzeln.
5. Beim ersten Öffnen ohne gewähltes Konto zeigt die Seite nur die Kontowahl und den Hinweis «Konto wählen». Die Seite merkt sich das zuletzt gewählte Konto nicht.
6. Die Pfeile gehen durch alle Konten des Kontenplans, auch solche ohne Buchungen.
7. Das PDF ist im Hochformat A4; lange Texte und Gegenkonten werden umbrochen.
8. Der Abruf eines Kontoauszugs wird wie bei den übrigen Berichten nicht protokolliert (nur lesend).
9. Die Kurzbefehle in der Ansicht Retro bleiben unverändert; der Kontoauszug erhält keinen eigenen.
10. Abweichung zu Entscheid 7 und Kriterium AK12 beim Kontenplan: In der Tabelle des Kontenplans öffnet die Kontonummer weiterhin das Konto zum Bearbeiten. Zum Kontoauszug führt der Link «Kontoauszug öffnen» im Fenster des Kontos (zwei Klicks). Eine eigene Spalte «Auszug» hätte die Tabelle in der Ansicht Retro seitlich über den Bildschirm hinausgeschoben. Der Auszug öffnet sich für das laufende Geschäftsjahr bis heute, weil der Kontenplan keinen Zeitraum kennt.
11. `von` ist in REST, GraphQL und MCP freiwillig. Fehlt es, beginnt der Auszug am Beginn des Geschäftsjahres, in dem `bis` liegt. So rechnet die Vorgabe «laufendes Geschäftsjahr» an einer Stelle; die Oberfläche fragt ohne `von` an und zeigt das gelieferte Datum.
12. Die Antwort nennt mit `spalten.mwst` und `spalten.kostenstelle`, ob das Unternehmen mehrwertsteuerpflichtig ist und Kostenstellen führt, und mit `saldovortrag`, ob der Anfangssaldo der Saldovortrag ist (Bilanzkonto, `von` ist der Beginn des Geschäftsjahres).
13. Das CSV hat zusätzlich die Spalte «Hinweis» mit «storniert» oder «Storno». Im PDF steht der Hinweis in Klammern hinter dem Text.
14. Die Angaben in der Adresse der Oberfläche stehen als einfacher Text (`?konto=1020&von=2026-01-01&bis=2026-12-31`), damit sich ein Auszug als Lesezeichen ablegen und weitergeben lässt.
15. Im Suchfeld wählt eine vollständige Kontonummer das Konto sofort; ein Name wird mit der Eingabetaste übernommen, wenn er nur auf ein Konto passt.
16. Die Belegnummer ist der Link zur Buchung (nicht die ganze Zeile), damit sich Text aus dem Auszug markieren und kopieren lässt.

## Fachliche Hinweise

- Der Kontoauszug entspricht dem Kontoblatt des Hauptbuchs (OR Art. 957a, GeBüV Art. 1). Weil Stornos sichtbar bleiben, ist jede Bewegung nachvollziehbar.
- Bei Erfolgskonten beginnt der Saldo mit jedem Geschäftsjahr bei null. Ein Zeitraum über zwei Geschäftsjahre zeigt bei Erfolgskonten den Saldo ab Beginn des Geschäftsjahres von «von» und läuft über die Jahresgrenze weiter. Rebell hat noch keinen Jahresabschluss mit Abschlussbuchungen; sobald es ihn gibt, ist diese Regel zu prüfen.
- Der Saldovortrag eines Bilanzkontos ist gerechnet (Summe aller früheren Buchungen), nicht eine eigene Eröffnungsbuchung. Das stimmt mit der Bilanz überein.
- Rebell fasst die Steuer mehrerer Zeilen mit demselben MWST-Code in einer Steuerzeile zusammen. Im Auszug des Steuerkontos steht darum eine Zeile je Code und Buchung.

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Menupunkt nach «Saldenliste», als Favorit setzbar | `packages/web/e2e/zzzz-kontoauszug.spec.ts`, `f6.spec.ts` |
| AK2 Suchfeld nach Nummer oder Name, Pfeile, am Anfang und Ende gesperrt | `zzzz-kontoauszug.spec.ts` |
| AK3 Vorgabe laufendes Geschäftsjahr bis heute; «von» nach «bis» | `zzzz-kontoauszug.spec.ts`, `packages/db/src/kontoauszug.test.ts`, `packages/api/src/api.test.ts` |
| AK4 Gebuchte und stornierte Buchungen samt Stornobuchungen, keine Entwürfe | `kontoauszug.test.ts`, `api.test.ts`, `zzzz-kontoauszug.spec.ts` |
| AK5 Sortierung nach Datum und Belegnummer | `kontoauszug.test.ts` |
| AK6 Anfangssaldo für Bilanz- und Erfolgskonten, «Saldovortrag» | `kontoauszug.test.ts`, `zzzz-kontoauszug.spec.ts` |
| AK7 Laufender Saldo; Endsaldo = Anfangssaldo + Saldo der Saldenliste, für jedes bebuchte Konto | `packages/domain/src/berichte.test.ts`, `kontoauszug.test.ts`, `api.test.ts` |
| AK8 Gegenkonto oder «diverse» | `kontoauszug.test.ts`, `zzzz-kontoauszug.spec.ts` |
| AK9 Spalten MWST und Kostenstelle nur wenn aktiv; Code auch auf der Steuerzeile | `kontoauszug.test.ts` |
| AK10 Marken «storniert» und «Storno» | `kontoauszug.test.ts`, `zzzz-kontoauszug.spec.ts` |
| AK11 Belegnummer öffnet die Buchung; zurück zum selben Auszug | `zzzz-kontoauszug.spec.ts` |
| AK12 Links aus Saldenliste, Bilanz, Erfolgsrechnung; Kontenplan über das Fenster des Kontos (Festlegung 10) | `zzzz-kontoauszug.spec.ts` |
| AK13 Export PDF und CSV | `api.test.ts`, `zzzz-kontoauszug.spec.ts` |
| AK14 REST, GraphQL und MCP liefern denselben Auszug | `api.test.ts`, `packages/api/src/mcp.test.ts` |
| AK15 Berechtigung pro Unternehmen; Mandantentrennung (Row-Level Security direkt gegen die Datenbank) | `kontoauszug.test.ts`, `api.test.ts`, `mcp.test.ts` |
| AK16 Unbekanntes Konto, Konto ohne Buchungen | `kontoauszug.test.ts`, `api.test.ts`, `zzzz-kontoauszug.spec.ts` |
| AK17 Barrierefreiheit (axe) in Hell und Retro, Bedienung mit der Tastatur | `zzzz-kontoauszug.spec.ts`, `sprint8.spec.ts` |

Lokal grün am 19.12.2026: Typprüfung aller Pakete, Fachlogik 57 Tests, Datenbank 195, API 131, Gateway 4, Oberfläche 37 (zusammen 424) und 123 Abläufe im Browser (davon 11 aus diesem Sprint), je einmal mit hellem und mit dunklem Gerät. Nicht automatisch geprüft: das Aussehen des PDF (von Hand mit Musterdaten über zwei Seiten angesehen), ein Benutzer mit der Rolle «lesend» in der Oberfläche (die Berechtigung prüft die API wie bei den übrigen Berichten) und die Tablet-Breite. Bildschirmfotos der Umsetzung: Projektdateien `phase3/sprint-15/umsetzung/`; die Entwürfe zum Vorschlag liegen in `phase3/sprint-15/`.

## Für das Ausrollen

1. Keine Migration, keine neuen Werte in der SOPS-Datei, kein neuer Dienst. Geändert sind `api` und `web`.
2. Ausrollen auf die Testumgebung mit `infra/scripts/deploy.sh test`.
3. Am 19.12.2026 mit Retos Ja zur Abnahme auf die Testumgebung ausgerollt (Stand fe407f2): nur `api-test` und `web-test` neu erstellt, Gesundheitsprüfung in Ordnung, Beta unberührt. Nach dem Merge folgt die Testumgebung wieder `main`.

## Checkliste vor Abschluss

Bei der Abnahme mit Reto am 19.12.2026 abgehakt.

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: `05-API-und-MCP.md` (Endpunkt `berichte/kontoauszug`, GraphQL-Abfrage `kontoauszug`, Werkzeug `bericht_abrufen`); `00`, `03`, `04` und `README.md` geprüft, keine Änderung nötig (kein neues Datenmodell)
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitte 2 und 3), `docs/support/wissensbasis.md` (vier neue Fragen zum Kontoauszug), `docs/InApp/kontoauszug.md` (neu), `README.md`, `saldenliste.md`, `bilanz.md`, `erfolgsrechnung.md`, `einstellungen-kontenplan.md`
- [x] `sprints/`: dieses Dokument

## Offenes

- Saldo von Erfolgskonten über die Jahresgrenze: mit dem Jahresabschluss neu zu prüfen (siehe «Fachliche Hinweise»).
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
