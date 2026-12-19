# Sprint 14: Buchungsmethodik

Stand 19.12.2026 · Inhalt von Reto bestimmt (19.12.2026) · von Reto abgenommen am 19.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Das Journal zeigt nur noch die Buchungen. Erfasst wird über «Buchung erfassen einfach» (Soll an Haben in einer Zeile) und neu «Buchung erfassen erweitert» (ein Beleg mit beliebig vielen Zeilen). Jede Buchung aus dem Journal öffnet sich in der erweiterten Maske. Belege lassen sich schon beim Erfassen mitgeben, bestehende Belege lassen sich verknüpfen, und «Lösen» fragt zuerst nach. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in einzelnen Fragen; Vorschlag mit Bildschirmentwürfen; Startfreigabe (19.12.2026, «Ja, passt.»); Tests zuerst, dann Bau; drei Nachträge von Reto während des Baus; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

- **Oberfläche, neu:** Seite «Hauptbuch › Buchung erfassen erweitert» (`/u/$u/buchung-erfassen-erweitert`, Menu-Schlüssel `buchung-erfassen-erweitert`, `packages/web/src/seiten/BuchungErweitert.tsx`). Die Maske `BuchungsMaske` hat drei Zustände: neue Buchung, Entwurf (ändern, freigeben, löschen) und nur lesen (gebucht, storniert).
- **Oberfläche, geändert:** Das Journal hat keine Erfassungszeile mehr (`Journal.tsx`). «Buchung erfassen» heisst «Buchung erfassen einfach» und nimmt Belege mit. Die Seite einer Buchung (`Buchung.tsx`) zeigt die erweiterte Maske statt des früheren Formulars mit den Spalten Soll und Haben. Abschnitt «Belege» (`Belege.tsx`): Rückfrage vor «Lösen», «Bestehenden Beleg verknüpfen» mit Auswahlfenster, Belege beim Erfassen.
- **Datenbank, REST, MCP, GraphQL:** unverändert, keine Migration. Buchungen mit beliebig vielen Zeilen, Entwurf, Freigeben, Belege hochladen, verknüpfen und lösen gab es über API und MCP schon (`buchung_erfassen`, `beleg_hochladen`, `beleg_verknuepfen`, `belege_auflisten`); der Sprint baut die Oberfläche darauf (API-MCP-First).
- **Technologie-Stack unverändert.**

Nicht in diesem Sprint: direktes Buchen ohne Entwurf, Buchungsvorlagen, wiederkehrende Buchungen; Geschäftspartner je Zeile und die Prüfung auf Sammelkonten; Pflicht-Beleg beim Freigeben, Belegvorschau neben der Erfassung, Belege per Ziehen und Ablegen.

## Entscheide von Reto (19.12.2026)

1. Im Journal entfällt der Erfassungsteil.
2. In der Belegansicht (Seite einer Buchung, Abschnitt «Belege») löst «Lösen» erst nach einer Rückfrage. Bestehende Belege lassen sich verknüpfen.
3. Neuer Menupunkt im Hauptbuch für die Erfassung mit mehreren Zeilen je Beleg: Kopf mit Datum, darunter beliebig viele Zeilen mit Konto, Soll/Haben (Auswahl), Betrag, MWST-Code, Steuer, Kostenstelle. Abschliessen geht nur, wenn Soll und Haben aufgehen.
4. Abschliessen speichert einen Entwurf; gebucht wird wie bisher mit «Freigeben».
5. Buchungstext im Kopf (für den ganzen Beleg), dazu ein freiwilliger Text je Zeile.
6. Beim Verknüpfen stehen alle Belege des Unternehmens zur Wahl, Belege ohne Buchung zuoberst. Ein Beleg darf zu mehreren Buchungen gehören.
7. Belege lassen sich schon beim Erfassen mitgeben, in beiden Masken.
8. Nachtrag: Die Menupunkte heissen «Buchung erfassen einfach» und «Buchung erfassen erweitert» (im Vorschlag noch «Buchung erfassen» und «Buchung erfassen mehrfach»).
9. Nachtrag: Beide Masken prüfen schon beim Erfassen, ob der MWST-Code erlaubt ist.
10. Nachtrag: Ein Klick auf eine Buchung im Journal zeigt immer die Maske «Buchung erfassen erweitert». Das ersetzt Festlegung 11 des Vorschlags («Das Bearbeiten eines bestehenden Entwurfs bleibt, wie es ist»).

## Festlegungen von Claude

Nr. 1 bis 11 standen im Vorschlag und sind mit Retos Startfreigabe bestätigt (die frühere Nr. 11 ist durch Entscheid 10 ersetzt). Nr. 12 bis 22 kamen beim Bauen dazu; sie wurden Reto zur Abnahme vorgelegt und sind mit der Abnahme vom 19.12.2026 bestätigt.

1. Die erweiterte Maske startet mit zwei Zeilen (Soll, Haben); eine Buchung braucht mindestens zwei. Eine neue Zeile schlägt die Seite vor, auf der die Differenz fehlt.
2. Der Betrag je Zeile versteht sich nach dem MWST-Code (inklusive oder exklusive). Die Steuerzeilen ergänzt Rebell; sie werden nicht von Hand erfasst.
3. Wird ein Konto gewählt, schlägt Rebell den am Konto hinterlegten MWST-Code vor. Bei Konten mit MWST «Nein» ist das Feld gesperrt, bei Kostenstelle «Nicht erlaubt» ebenso.
4. Die Spalten MWST-Code und Steuer erscheinen nur bei MWST-Pflicht, die Spalte Kostenstelle nur bei aktivierten Kostenstellen.
5. Ein unausgeglichener Zwischenstand lässt sich nicht speichern. Wer die Seite verlässt, verliert die Eingabe.
6. Nach dem Speichern wird die Maske geleert, das Datum bleibt stehen, und eine Meldung verlinkt den Entwurf und das Journal.
7. Ein hochgeladener Beleg liegt sofort im Archiv und lässt sich dort nicht mehr löschen (Aufbewahrungspflicht). Wird die Erfassung abgebrochen, bleibt er als Beleg ohne Buchung im Archiv und lässt sich später verknüpfen.
8. Im Auswahlfenster lassen sich mehrere Belege auf einmal wählen. Belege, die schon an der Buchung hängen, erscheinen nicht.
9. Die Rückfrage vor dem Lösen gilt bei Entwürfen und bei gebuchten Buchungen gleich.
10. Wer darf: wie bisher bei «Buchung erfassen», also Inhaber und Buchhalter.
11. Der Kurzbefehl F2 in der Ansicht Retro führt weiter zur einfachen Erfassung.
12. Zu Entscheid 9: «Erlaubt» umfasst drei Fälle. Das Konto erlaubt keinen Code (MWST «Nein»), das Konto verlangt einen Code (MWST «Ja») und er fehlt, oder der Code gilt am Buchungsdatum nicht. Die einfache Maske hat nur einen Code: Erlauben beide Konten keinen, lehnt sie ab; verlangen beide einen, verweist sie auf die erweiterte Maske.
13. Diese Prüfung und die Prüfung der Kostenstelle (Pflicht, nicht erlaubt) laufen in der Oberfläche vor dem Speichern. REST und MCP bleiben unverändert: Ein Entwurf wird dort weiterhin ohne diese Prüfung gespeichert, geprüft wird beim Freigeben. Ob die API einen solchen Entwurf schon beim Speichern ablehnen soll, ist offen (siehe «Offenes»).
14. Zu Entscheid 10: Ein Entwurf ist in der Maske änderbar. Eine gebuchte oder stornierte Buchung zeigt dieselbe Maske mit gesperrten Feldern; «Stornieren», die Belege und das Änderungsprotokoll stehen wie bisher darunter.
15. In einem Entwurf erscheint «Freigeben» nur ohne ungespeicherte Änderung und «Änderungen speichern» nur mit einer Änderung, die sich speichern lässt.
16. Der Grund, weshalb sich nicht speichern lässt, steht neben der Schaltfläche (zum Beispiel «Soll und Haben sind nicht gleich» oder «Zeile 2: Konto 6000 verlangt einen MWST-Code»).
17. Das Journal zeigt in den Spalten Soll und Haben die Kontonummer, wenn auf der Seite genau ein Konto steht, sonst die Anzahl («2 Konten»). Vorher stand bei einer Sammelbuchung mit einem Konto je Seite «1 Konten».
18. Die Adresse und der Menu-Schlüssel der einfachen Erfassung bleiben `buchung-erfassen`; bestehende Favoriten gelten weiter. Nur die Beschriftung wechselt.
19. Das Feld für den Upload in der Buchung heisst «Beleg hochladen (PDF, JPEG, PNG)» statt «Beleg hinzufügen», passend zur zweiten Schaltfläche «Bestehenden Beleg verknüpfen».
20. Das Auswahlfenster hat neben der Suche ein Kästchen «nur Belege ohne Buchung».
21. Die gewählten Belege werden in beiden Masken nach dem Speichern der Buchung verknüpft. Schlägt das Verknüpfen fehl, bleibt die Buchung gespeichert, die Maske wird geleert und nennt die Belege, die noch zu verknüpfen sind.
22. In-App-Hilfe: Die Maske und die Belegauswahl sind eigene Bausteine (`maske.md`, `belegauswahl.md`), weil sie auf mehreren Seiten vorkommen. Die Abschnitte der früheren Felder in `buchung.md` (Spalten Soll und Haben und weitere) fallen mit dem alten Formular weg.

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Journal ohne Erfassungszeile; Freigeben und Sprung zur Buchung wie bisher | `packages/web/e2e/zzz-buchungsmethodik.spec.ts`, `f6.spec.ts` |
| AK2 Menu Hauptbuch mit drei Punkten; neuer Punkt als Favorit | `zzz-buchungsmethodik.spec.ts`, `f6.spec.ts` |
| AK3 Zeilen hinzufügen und entfernen; Felder je Zeile | `zzz-buchungsmethodik.spec.ts` |
| AK4 Summen, Differenz, Speichern gesperrt mit Grund | `zzz-buchungsmethodik.spec.ts` |
| AK5 Steuer gerechnet, «So wird gebucht», Ausgleich samt Steuerzeilen, überschriebener Steuerbetrag | `zzz-buchungsmethodik.spec.ts`, `steuer.spec.ts` |
| AK6 Entwurf im Journal mit Kopftext, Zeilentexten; Freigeben vergibt die Belegnummer | `zzz-buchungsmethodik.spec.ts` |
| AK7 Bestehende Regeln: gesperrtes Konto, MWST Ja/Nein, Kostenstelle Pflicht/Nicht erlaubt, Gültigkeit des Codes | `zzz-buchungsmethodik.spec.ts` |
| AK8 Belege beim Erfassen in beiden Masken | `zzz-buchungsmethodik.spec.ts` |
| AK9 Auswahlfenster: alle Belege, unverknüpfte zuerst, Suche | `zzz-buchungsmethodik.spec.ts` |
| AK10 Rückfrage vor dem Lösen | `zzz-buchungsmethodik.spec.ts` |
| AK11 Verknüpfen und Lösen in der Prüfwert-Kette | `zzz-buchungsmethodik.spec.ts` (Archivprüfung), unverändert `packages/api/src/api.test.ts` |
| AK12 Mandantentrennung im Auswahlfenster | `zzz-buchungsmethodik.spec.ts`; Row-Level Security der Belege unverändert in `packages/db` getestet |
| AK13 Barrierefreiheit (axe) in Hell und Retro, Bedienung mit der Tastatur | `zzz-buchungsmethodik.spec.ts` |
| Festlegung 21 Verknüpfen schlägt fehl: Buchung bleibt, Meldung | `zzz-buchungsmethodik.spec.ts` |
| Entscheid 9 MWST-Code erlaubt, beide Masken | `zzz-buchungsmethodik.spec.ts` |
| Entscheid 10 Jede Buchung in der erweiterten Maske; Gebuchtes nur lesbar | `zzz-buchungsmethodik.spec.ts`, `f6.spec.ts`, `steuer.spec.ts` |

Lokal grün am 19.12.2026, zusammen mit Sprint 13 (Geschäftspartner, im Zweig aufgenommen): Typprüfung aller Pakete, Fachlogik 54 Tests, Datenbank 187, API 127, Gateway 4, Oberfläche 37 (zusammen 409) und 112 Abläufe im Browser (davon 16 aus diesem Sprint); die Abläufe dieses Sprints je einmal mit hellem und mit dunklem Gerät. Nicht automatisch geprüft: eine stornierte Buchung in der Lesemaske und die Tablet-Breite der erweiterten Maske. Bildschirmfotos der Umsetzung: Projektdateien `phase3/sprint-14/umsetzung/`; die Entwürfe zum Vorschlag liegen in `phase3/sprint-14/`.

## Für das Ausrollen

1. Dieser Sprint bringt keine Migration, keine neuen Werte in der SOPS-Datei und keinen neuen Dienst; er ändert nur die Oberfläche (`web`). Der Zweig enthält auf Retos Entscheid (19.12.2026) auch Sprint 13 mit Migration `0023_geschaeftspartner_stammdaten.sql`, damit beide zusammen auf der Testumgebung stehen.
2. Am 19.12.2026 wurde 06af035 mit `infra/scripts/deploy.sh test` ausgerollt: keine Migration gelaufen (0023 war mit Sprint 13 schon angewendet), `api-test` und `web-test` neu erstellt, Beta unberührt, Gesundheit ok.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 19.12.2026 abgehakt («passt»). Auf der Testumgebung geprüft wurde der Stand 06af035. GitHub Actions grün auf 06af035.

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: `05-API-und-MCP.md` (Regeln zur Mehrwertsteuer: Prüfung in der Oberfläche, API unverändert); `00`, `03`, `04` geprüft, keine Änderung nötig (kein neues Datenmodell, keine neuen Endpunkte)
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt 3), `docs/support/wissensbasis.md` (neuer Abschnitt «Buchung erfassen, Journal und Belege»), `docs/InApp/buchung-erfassen-erweitert.md`, `maske.md`, `belegauswahl.md` (neu), `journal.md`, `buchung-erfassen.md`, `buchung.md`, `erfassung.md`, `rahmen.md`, `README.md`
- [x] `sprints/`: dieses Dokument

## Offenes

- Die API speichert einen Entwurf weiterhin, auch wenn ein Konto einen MWST-Code oder eine Kostenstelle verlangt; geprüft wird beim Freigeben. Soll die API das schon beim Entwurf ablehnen, wäre das ein eigener Schritt (betrifft auch Claude über MCP).
- Keine Buchung ohne Beleg (OR Art. 957a): Die Belegauswahl beim Erfassen unterstützt das, erzwingt es aber nicht. Eine Pflicht «Freigeben nur mit Beleg» wäre ein möglicher späterer Schritt.
- Ein beim Erfassen hochgeladener Beleg bleibt nach einem Abbruch ohne Buchung im Archiv (Aufbewahrungspflicht).
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
