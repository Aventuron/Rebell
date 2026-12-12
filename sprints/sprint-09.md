# Sprint 9: Kontoplan anpassen

Stand 12.12.2026 · Inhalt von Reto bestimmt (12.12.2026) · von Reto abgenommen am 12.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Die Seite «Einstellungen › Kontenplan» wird über Auswahl und Sammelaktionen bedient statt über Knöpfe je Zeile. Konten lassen sich als Sammelkonto Debitoren oder Kreditoren definieren, je Art gibt es einen Standard, und jeder Kunde und Lieferant hat sein Sammelkonto hinterlegt. MWST und Kostenstelle lassen sich für viele Konten auf einmal ändern. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in einzelnen Fragen; Vorschlag mit Bildschirmentwürfen; Startfreigabe (12.12.2026, «Ja, Start wie vorgeschlagen»); Bau; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

Gebaut nach dem Grundsatz API-MCP-First:

- **REST:** neu `POST …/konten/sammelaktion` mit `aktion` (`sperren`, `aktivieren`, `loeschen`, `aendern`) und entweder `nummern` (höchstens 500) oder `von` und `bis`; bei `aendern` dazu `mwst` und/oder `kostenstelle`; mit `nurPruefen` ohne zu speichern. Antwort: `erledigt` und `uebersprungen` (je Konto mit Fehlercode und Meldung). `POST` und `PATCH …/konten` nehmen neu `sammelkonto` (`debitoren`, `kreditoren`, `null`) und `sammelkontoStandard`. `GET …/konten` liefert `sammelkonto_standard`. Geschäftspartner: `sammelkontoKunde` und `sammelkontoLieferant` (Kontonummer) beim Anlegen, Ändern und Lesen.
- **Nach dem ersten Ausrollen dazu:** Konto-Feld `kostenstelle` (`pflicht`, `nicht_erlaubt`, `optional`) ersetzt `kostenstellePflicht` in REST, GraphQL und MCP; neuer Fehlercode `kostenstelle_nicht_erlaubt` (422). `PATCH /v1/unternehmen/{id}` und `unternehmen_aendern` nehmen `kostenstellenAktiv`, `debitorenAktiv`, `kreditorenAktiv`; `GET /v1/unternehmen` und GraphQL `Unternehmen` liefern sie. Seite «Einstellungen › Unternehmen» mit den drei Kästchen; Menugruppen «Debitoren» und «Kreditoren» nur bei aktiviertem Nebenbuch. Migrationen `0018_kostenstelle.sql`, `0019_nebenbuecher.sql` und `0020_schalter_regeln.sql`. Neue Fehlercodes `kostenstellen_nicht_aktiv` (422), `nebenbuch_nicht_aktiv` (422), `sammelkonto_fehlt` (409).
- **GraphQL (lesend):** `Konto.sammelkontoStandard`, `Geschaeftspartner.sammelkontoKunde` und `sammelkontoLieferant`.
- **MCP:** neu `konten_sammelaktion`. `konto_anlegen` und `konto_aendern` mit Sammelkonto und Standard. `geschaeftspartner_anlegen` mit Sammelkonto, `geschaeftspartner_suchen` zeigt es.
- **Oberfläche:** Seite «Einstellungen › Kontenplan»: Checkbox je Zeile und im Tabellenkopf, keine Knöpfe je Zeile, Klick auf die Zeile öffnet das Konto; «Konto von», «bis» und «Bereich auswählen»; «Ändern», «Sperren», «Aktivieren», «Löschen» neben «Aus KMU-Kontenrahmen ergänzen»; Zahl der ausgewählten Konten; Ergebnis mit Liste der übersprungenen Konten und Grund; Rückfrage vor dem Löschen mit beiden Listen; Fenster «N Konten ändern»; im Fenster «Konto bearbeiten» die Felder «Sammelkonto» und «Standard für Debitoren/Kreditoren»; gesperrte Konten öffnen sich nur zum Ansehen.
- **Datenbank:** Migration `0017_sammelkonten.sql`. Keine neue Tabelle. Neu `konto.sammelkonto_standard`, `geschaeftspartner_rolle.sammelkonto_kunde_id` und `sammelkonto_lieferant_id`; die Regeln unten sind als Trigger und Bedingungen erzwungen.

Nicht in diesem Sprint: Seite für Kunden und Lieferanten in der Oberfläche (das Sammelkonto je Kunde und Lieferant geht vorerst über API und MCP); Prüfung beim Buchen, dass eine Zeile auf einem Sammelkonto einen Kunden oder Lieferanten trägt; offene Posten und Abstimmung Sammelkonto gegen Nebenbuch; Massenänderung weiterer Felder (Gruppe, MWST-Code, Bezeichnung).

## Regeln

| Handlung | Regel | Fehlercode |
| --- | --- | --- |
| Sammelkonto setzen oder entfernen | Nur am unbebuchten Konto. Debitoren nur an Aktivkonten, Kreditoren nur an Passivkonten. Entfernen nur, wenn kein Kunde oder Lieferant darauf verweist. | `konto_bebucht`, `ungueltige_eingabe`, `sammelkonto_verwendet` |
| Standard | Je Art höchstens ein Standard; das erste Sammelkonto einer Art wird es von selbst. Ein neuer Standard löst den bisherigen ab, auch bei bebuchten Konten. Abwählen geht nicht, nur ablösen. | `sammelkonto_standard` |
| Sammelkonto sperren | Nicht der Standard, und kein aktiver Kunde oder Lieferant verweist darauf. | `sammelkonto_standard`, `sammelkonto_verwendet` |
| Sammelkonto löschen | Wie jedes Konto nur unbebucht und nicht gesperrt; nicht der Standard; kein Kunde oder Lieferant verweist darauf (auch kein inaktiver). | `konto_bebucht`, `konto_gesperrt`, `sammelkonto_standard`, `sammelkonto_verwendet` |
| Sammelkonto bei Kunde, Lieferant | Kunde braucht ein Sammelkonto Debitoren, Lieferant eines Kreditoren, im selben Unternehmen. Ohne Angabe gilt der Standard, sofern das Nebenbuch aktiviert ist. Ein gesperrtes lässt sich nicht neu zuordnen. | `ungueltige_eingabe`, `konto_gesperrt` |
| Kostenstelle je Konto | Pflicht: Buchung nur mit Kostenstelle. Nicht erlaubt: Buchung nur ohne. Optional: beides. Gilt nur, wenn das Unternehmen die Kostenstellen aktiviert hat. | `kostenstelle_fehlt`, `kostenstelle_nicht_erlaubt` |
| Kostenstellen nicht aktiviert | Eine Buchung mit Kostenstelle ist nicht erlaubt. Spalte und Feld «Kostenstelle» sind ausgeblendet. | `kostenstellen_nicht_aktiv` |
| Kostenstellen aktivieren | Setzt alle Konten der Erfolgsrechnung auf Pflicht und alle Bilanzkonten auf Nicht erlaubt. | |
| Nebenbuch nicht aktiviert | Eine Buchung auf ein Sammelkonto der Art ist nicht erlaubt. | `nebenbuch_nicht_aktiv` |
| Nebenbuch aktivieren | Nur mit mindestens einem Sammelkonto der Art. | `sammelkonto_fehlt` |
| Massenänderung | Ändert nur MWST und Kostenstelle; beides geht auch an bebuchten Konten. Gesperrte Konten werden übersprungen. MWST «Nein» entfernt den vorgeschlagenen MWST-Code des Kontos. | `konto_gesperrt` |
| Sammelaktion | Jedes Konto wird einzeln geprüft. Erlaubte werden ausgeführt, die übrigen mit Fehlercode gemeldet. Schon im Zielzustand: `unveraendert`. | je Konto |

Unverändert aus Sprint 7: Löschen nur unbebucht; gesperrte Konten nicht änderbar ausser aktivieren und nicht bebuchbar; Konten hinter aktiven MWST-Codes weder sperr- noch löschbar; nur der Inhaber ändert. Jede Änderung steht im Änderungsprotokoll. Die Regeln stehen in `dokumentation/05-API-und-MCP.md` («Regeln zum Kontenplan») und in der In-App-Hilfe, nicht als Hinweistext auf der Seite.

## Entscheide

Von Reto (12.12.2026):

1. Keine Knöpfe «Bearbeiten», «Sperren», «Löschen» je Zeile. Jede Zeile hat eine Checkbox. Ein Klick auf die Zeile öffnet das Bearbeiten wie bisher.
2. Neben «Aus KMU-Kontenrahmen ergänzen» stehen «Sperren», «Aktivieren» und «Löschen». Sie wirken auf die angehakten Konten.
3. Gemischte Auswahl: Was erlaubt ist, wird ausgeführt. Jedes übersprungene Konto wird mit Grund gemeldet.
4. Eine Rückfrage gibt es nur vor dem Löschen. Sie zeigt, welche Konten gelöscht und welche übersprungen werden. Sperren und Aktivieren wirken sofort und melden das Ergebnis.
5. Die Sammelaktion gibt es auch über API und MCP in einem Aufruf.
6. Ein Konto kann als Sammelkonto definiert werden. Mehrere Sammelkonten je Art (Debitoren, Kreditoren) sind möglich.
7. Das Kennzeichen Sammelkonto lässt sich nur setzen oder entfernen, solange das Konto unbebucht ist.
8. Je Sammelkonto lässt sich festlegen, ob es der Standard seiner Art ist.
9. Jeder Kunde und Lieferant hat ein Sammelkonto hinterlegt (Pflicht, mit Vorgabe). Das kommt in diesen Sprint.
10. Ein Sammelkonto lässt sich nur sperren, wenn kein aktives Nebenkonto (Kunde, Lieferant) darauf verweist.
11. Sammelkonten lassen sich sonst wie normale Konten sperren und löschen (löschen nur unbebucht).
12. Massenänderung: MWST und Kostenstelle lassen sich für einen Kontobereich auf einmal ändern.
13. Der Bereich wird über «Konto von» und «bis» gewählt; das hakt die Konten im Bereich an. «Ändern» wirkt auf alle angehakten Konten, auch auf einzeln gewählte.

Nach dem ersten Ausrollen (Reto, 12.12.2026):

14. Im Menu links heisst «Kundenrechnungen» neu «Debitoren» und «Lieferantenrechnungen» neu «Kreditoren». Die Kennungen der Menupunkte bleiben, Favoriten bleiben gültig.
15. Die Kostenstelle je Konto hat drei Werte wie die MWST: «Pflicht», «Nicht erlaubt», «Optional».
16. Bilanzkonten stehen generell auf «Nicht erlaubt», Konten der Erfolgsrechnung auf «Pflicht».
17. Unter «Einstellungen › Unternehmen» gibt es das Kästchen «Kostenstellen aktivieren». Nur wenn es angehakt ist, greift die Regel.
18. Gleich für die Nebenbücher: Kästchen «Debitoren aktivieren» und «Kreditoren aktivieren». Ohne Haken ist die Menugruppe ausgeblendet, und Kunden bzw. Lieferanten brauchen kein Sammelkonto. Mit Haken gelten die Regeln aus diesem Sprint (Auswahl Reto auf der Karte «Menu und Sammelkonto-Regeln»).

Nach dem zweiten Ausrollen (Reto, 12.12.2026):

19. Kostenstellen nicht aktiv: Die Spalte «Kostenstelle» im Kontenplan ist ausgeblendet, und Buchungen mit Kostenstelle sind nicht erlaubt.
20. Debitoren nicht aktiv: Eine Buchung auf Debitoren ist nicht erlaubt. Kreditoren nicht aktiv: Eine Buchung auf Kreditoren ist nicht erlaubt.
21. Ein Nebenbuch lässt sich nur aktivieren, wenn mindestens ein Sammelkonto der Art definiert ist.
22. Wird «Kostenstellen aktivieren» angehakt, werden alle Konten der Erfolgsrechnung auf «Pflicht» und alle Bilanzkonten auf «Nicht erlaubt» gesetzt.

Festlegungen von Claude, mit dem Vorschlag von Reto freigegeben (12.12.2026):

1. Die Checkbox im Tabellenkopf wählt alle angezeigten Konten (nach Suche und Filter), nicht den ganzen Kontenplan.
2. Die Kennzeichen «bebucht», «Sammelkonto» und «MWST-Konto» bleiben in der Tabelle sichtbar.
3. Ein gesperrtes Konto öffnet sich beim Klick zum Lesen, ohne «Speichern».
4. Ein gesperrtes Konto wird in der Sammelaktion «Löschen» übersprungen (zuerst aktivieren, wie seit Sprint 7).
5. Sammelkonto Debitoren nur an Aktivkonten, Kreditoren nur an Passivkonten.
6. Löschen und Zurücksetzen eines Sammelkontos sind auch durch inaktive Kunden und Lieferanten blockiert, Sperren nur durch aktive.
7. Der Standard muss aktiv sein. Wer den Standard sperren will, bestimmt zuerst ein anderes Sammelkonto zum Standard. Das erste Sammelkonto einer Art wird von selbst Standard.
8. Die Sammelaktion ist je Konto eigenständig: Ein Fehler bei einem Konto macht die anderen nicht rückgängig. Höchstens 500 Konten je Aufruf.
9. Die Datenübernahme ordnet Einzelkonten von Kunden und Lieferanten dem Standard-Sammelkonto zu.
10. Wird ein Kunde oder Lieferant wieder aktiviert, während sein Sammelkonto gesperrt ist, wird das abgelehnt.
11. «Bereich auswählen» ergänzt die Auswahl und wirkt auf die angezeigten Konten (nach Suche und Filter).
12. Die Massenänderung ändert nur MWST und Kostenstelle, nicht den MWST-Code. Das Fenster «N Konten ändern» ist die Bestätigung, eine zweite Rückfrage gibt es nicht.
13. Über API und MCP nimmt die Sammelaktion statt einer Liste auch `von` und `bis`.

Weitere Festlegungen von Claude beim Bauen, von Reto mit der Abnahme am 12.12.2026 bestätigt («jetzt passts», ohne Einwand zu den vorgelegten Festlegungen):

1. **Unternehmen ohne Sammelkonto einer Art:** Ein Kunde oder Lieferant lässt sich trotzdem anlegen; sein Sammelkonto bleibt leer und wird von selbst nachgetragen, sobald das erste Sammelkonto der Art entsteht. Mit «Pflicht» ist gemeint: Sobald es ein Sammelkonto gibt, hat jeder Kunde und Lieferant eines.
2. **Bereits im Zielzustand:** Ein Konto, das schon gesperrt ist (bei «Sperren»), schon aktiv ist (bei «Aktivieren») oder die Werte schon hat (bei «Ändern»), steht unter den übersprungenen mit dem Grund «bereits gesperrt», «bereits aktiv» oder «hat diese Werte schon» (Code `unveraendert`).
3. **Kontobereich:** Kontonummern werden als Ziffernfolgen von links verglichen, nicht als Zahlen. «1000 bis 1199» umfasst darum auch 10001; «6500 bis 65» alle Konten, die mit 65 beginnen.
4. **«Systemkonto» heisst nur noch MWST-Konto.** Sammelkonten zählen nicht mehr dazu; der Fehlercode `konto_systemkonto` gilt nur noch für Konten hinter aktiven MWST-Codes. Sammelkonten sind über `sammelkonto_standard` und `sammelkonto_verwendet` geschützt.
5. **Einziges Sammelkonto einer Art:** Es ist Standard, darf das Kennzeichen aber abgeben, solange es unbebucht ist und niemand darauf verweist. Danach gibt es in dieser Art kein Sammelkonto mehr. Im Vorschlag stand «je Art bleibt immer eines bestehen»; das gilt, sobald das Konto bebucht ist oder ein Kunde oder Lieferant darauf verweist.
6. **Wechsel der Art** (Debitoren zu Kreditoren) setzt den Standard am Konto zurück.
7. **Reihenfolge der Gründe beim Sperren:** MWST-Konto, dann Standard-Sammelkonto, dann Verweise. Gemeldet wird der erste zutreffende Grund.
8. **Meldungen der Seite:** Statt «Konto 6589 ist gesperrt.» steht neu «1 Konto gesperrt: 6589.», auch bei einem einzelnen Konto.
9. **«Nur Inhaber»** prüft wie bisher die Anwendung (REST, MCP), nicht die Datenbank; die Datenbank trennt die Mandanten.
10. **Gewählte Zeile in der Tabelle:** Die Kennzeichen tragen dort einen Rand statt einer eigenen Fläche, damit der Kontrast in der Ansicht Retro reicht. Die Tabelle des Kontenplans hat engere Spaltenabstände, damit die Spalte «Status» in Retro ganz sichtbar ist.
11. **Vorgabe Kostenstelle bei bestehenden Konten:** Die Umstellung setzt alle bestehenden Konten nach Entscheid 16: Aktiv und Passiv «Nicht erlaubt», Aufwand und Ertrag «Pflicht». Was bisher Pflicht war, bleibt Pflicht (auch an einem Bilanzkonto). Neue Konten ohne Angabe erhalten dieselbe Vorgabe; das Fenster «Konto anlegen» schlägt sie vor.
12. **«Kostenstellen aktivieren» bei bestehenden Unternehmen:** Aktiviert wurden nur Unternehmen, die schon eine aktive Kostenstelle hatten. Neue Unternehmen starten ohne Haken.
13. **Ohne «Kostenstellen aktivieren»** (ersetzt durch Entscheid 19): Eine Buchung mit Kostenstelle wird abgelehnt. Ein Entwurf darf eine Kostenstelle tragen, lässt sich so aber nicht freigeben. Mit den Kostenstellen verschwinden auch das Feld «Kostenstelle» im Fenster «Konto bearbeiten», in «Ändern» und beim Erfassen; beim Bearbeiten eines Entwurfs bleibt die Spalte sichtbar, wenn der Entwurf schon eine Kostenstelle trägt.
14. **Storno:** Ein Storno übernimmt die Kostenstellen der Originalbuchung und ist von «Nicht erlaubt» ausgenommen (wie bei der MWST), damit sich eine frühere Buchung nach einer geänderten Einstellung noch stornieren lässt.
15. **Erfassungsmaske:** Die Kostenstelle der Maske geht an jede Zeile, deren Konto «Pflicht» verlangt, sonst an die erste Zeile, deren Konto sie erlaubt.
16. **API:** Das Feld `kostenstellePflicht` gibt es nicht mehr; es heisst `kostenstelle` mit den drei Werten. Wer die API schon nutzt, muss das Feld umstellen.
17. **«Debitoren aktivieren», «Kreditoren aktivieren» bei bestehenden Unternehmen:** Alle bestehenden Unternehmen wurden aktiviert, damit sich für sie nichts ändert. Neue Unternehmen starten ohne Haken, gleich wie bei den Kostenstellen.
18. **Ohne aktiviertes Nebenbuch:** Ein Kunde bzw. Lieferant erhält kein Sammelkonto von selbst. Ein ausdrücklich angegebenes Sammelkonto wird weiterhin geprüft und übernommen. Beim Aktivieren erhalten alle Kunden bzw. Lieferanten ohne Sammelkonto den Standard. Deaktivieren lässt hinterlegte Sammelkonten stehen und blendet nur die Menugruppe aus; Favoriten aus der Gruppe erscheinen wieder, sobald sie aktiviert ist.
19. **Ausgeblendet wird nur die Menugruppe.** Die Punkte «Debitorenbelege» und «Kreditorenbelege» im Dokumentenarchiv und das Kennzeichen Sammelkonto im Kontenplan bleiben sichtbar.
20. **«Buchung auf Debitoren/Kreditoren»** heisst: eine Buchungszeile auf einem Konto mit dem Kennzeichen Sammelkonto der Art. Geprüft wird beim Buchen (Freigeben), nicht beim Entwurf. Ein Storno ist ausgenommen, wie bei den Kostenstellen, damit sich frühere Buchungen nach dem Deaktivieren noch stornieren lassen.
21. **Übernahme aus Banana:** Der Saldovortrag ist eine normale Buchung. Hat die Quelle Salden auf Debitoren oder Kreditoren und ist das Nebenbuch nicht aktiviert, wird die Übernahme mit `nebenbuch_nicht_aktiv` abgelehnt; zuerst aktivieren.
22. **Letztes Sammelkonto:** Solange ein Nebenbuch aktiv ist, gibt das letzte Sammelkonto der Art sein Kennzeichen nicht ab (`sammelkonto_fehlt`). Das ergänzt Festlegung 5.
23. **Kostenstellen aktivieren (Entscheid 22):** Gesetzt wird bei jedem Aktivieren, auch beim Wiederaktivieren; eigene Abweichungen je Konto gehen dabei verloren. Gesperrte Konten bleiben, wie sie sind, weil sich gesperrte Konten nicht ändern lassen.

Technologie-Stack unverändert: keine neue Bibliothek, kein neuer Dienst.

## Fachregeln und geprüfter Stand

- OR Art. 957a (Nachprüfbarkeit): Das Kennzeichen Sammelkonto bleibt am bebuchten Konto fest. So ist für jede Buchung eindeutig, ob sie auf ein Sammelkonto ging. Der Wortlaut auf fedlex.admin.ch war aus der Entwicklungsumgebung nicht abrufbar; der Sprint stützt sich auf die Fachregeln des Projekts (Skill rebell-fachregeln-schweiz) und Retos Entscheide.
- Abstimmung Hauptbuch und Nebenbuch: Ein Sammelkonto soll später mit den offenen Posten der Kunden oder Lieferanten übereinstimmen. Dieser Sprint legt die Zuordnung an; die Abstimmung selbst folgt mit den Rechnungen.
- Gebuchtes wird nie geändert oder gelöscht. Sammelaktionen berühren keine Buchung.

## Nachweis

| Kriterium | Test |
| --- | --- |
| AK1 Keine Knöpfe je Zeile, Checkbox je Zeile und im Kopf | `packages/web/e2e/sprint9.spec.ts`, `sprint7.spec.ts` |
| AK2 Klick auf die Zeile öffnet das Konto, auch mit der Tastatur; gesperrt nur zum Lesen | `sprint9.spec.ts`, `sprint7.spec.ts` |
| AK3 Aktionen neben «Aus KMU-Kontenrahmen ergänzen», ohne Auswahl nicht wählbar, Zahl der Auswahl | `sprint9.spec.ts` |
| AK4 Sperren und Aktivieren gemischt, Übersprungene mit Grund | `packages/db/src/sammelkonten.test.ts`, `packages/api/src/api.test.ts`, `sprint9.spec.ts` |
| AK5 Löschen mit Rückfrage und beiden Listen | `sammelkonten.test.ts` (`nurPruefen`), `api.test.ts`, `sprint9.spec.ts` |
| AK6 Auswahl nach der Aktion leer | `sprint9.spec.ts` |
| AK6a «Konto von/bis» hakt den Bereich an | `sammelkonten.test.ts` (Kontobereich), `sprint9.spec.ts` |
| AK6b «Ändern» setzt MWST und Kostenstelle, «Nicht ändern» bleibt | `sammelkonten.test.ts`, `api.test.ts`, `sprint9.spec.ts` |
| AK7 Sammelkonto setzen und zurücksetzen, am bebuchten Konto abgelehnt | `sammelkonten.test.ts`, `kontenplan.test.ts`, `api.test.ts`, `sprint9.spec.ts` |
| AK8 Genau ein Standard je Art, Ablösung | `sammelkonten.test.ts` (auch direkt per SQL), `api.test.ts`, `sprint9.spec.ts` |
| AK9 Standard weder sperr- noch löschbar | `sammelkonten.test.ts`, `api.test.ts`, `sprint9.spec.ts` |
| AK10 Sammelkonto mit aktivem Kunden oder Lieferanten nicht sperrbar | `sammelkonten.test.ts`, `api.test.ts` |
| AK11 Vorgabe Standard; falsche Art, kein Sammelkonto, unbekanntes Konto (auch eines anderen Unternehmens: gesucht wird nur im eigenen) und gesperrtes Konto abgelehnt | `sammelkonten.test.ts`, `api.test.ts` |
| AK12 1100 und 2000 sind Standard; Unternehmen, das sein erstes Sammelkonto nach den Partnern anlegt, trägt es nach | `sammelkonten.test.ts`. Die Überführung bestehender Daten durch die Migration ist nicht automatisch getestet (die Tests starten mit leerer Datenbank); sie wird nach dem Ausrollen auf der Testumgebung nachgesehen. |
| AK13 REST, MCP, GraphQL; Mandantentrennung; nur Inhaber | `api.test.ts`, `packages/api/src/mcp.test.ts`, `sammelkonten.test.ts` |
| Kostenstelle drei Werte, Vorgabe nach Art, «Nicht erlaubt» beim Buchen, Storno ausgenommen (Entscheide 15, 16) | `packages/db/src/stammdaten.test.ts`, `api.test.ts`, `sprint7.spec.ts`, `sprint9.spec.ts` |
| «Kostenstellen aktivieren»: Regel greift nur mit Haken; nur Inhaber (Entscheid 17) | `stammdaten.test.ts`, `api.test.ts` (REST, GraphQL), `sprint9.spec.ts` |
| «Debitoren aktivieren», «Kreditoren aktivieren»: Sammelkonto nur mit Haken von selbst, Nachtragen beim Aktivieren, Menugruppen folgen den Haken; nur Inhaber (Entscheid 18) | `sammelkonten.test.ts`, `api.test.ts` (REST, GraphQL), `mcp.test.ts`, `sprint9.spec.ts` |
| Kostenstellen nicht aktiv: Buchung mit Kostenstelle abgelehnt, Spalte und Felder ausgeblendet; Aktivieren setzt Erfolgsrechnung «Pflicht», Bilanz «Nicht erlaubt» (Entscheide 19, 22) | `stammdaten.test.ts`, `api.test.ts`, `sprint9.spec.ts` |
| Nebenbuch nicht aktiv: Buchung auf Sammelkonto abgelehnt; Aktivieren nur mit Sammelkonto; letztes Sammelkonto bleibt (Entscheide 20, 21) | `sammelkonten.test.ts`, `api.test.ts` |
| AK14 Barrierefreiheit (axe) in Hell und Retro: Seite mit Auswahl und Meldungen, Fenster «Ändern», Rückfrage, gesperrtes Konto | `sprint9.spec.ts`, `sprint8.spec.ts` |

Lokal grün am 12.12.2026: Datenbank 129 Tests (davon 23 neu), API 107 Tests, Oberfläche 34 Tests und 58 Abläufe im Browser (davon 9 neu), die Abläufe im Browser je einmal mit hellem und mit dunklem Gerät. Bildschirmfotos der Umsetzung: Projektdateien `phase3/sprint-09/umsetzung/`; die Entwürfe zum Vorschlag liegen in `phase3/sprint-09/`.

Beim Testen im Browser gefunden und behoben: `PATCH …/konten/{nummer}` lehnte `sammelkonto: null` ab (Schema); in der Ansicht Retro reichte der Kontrast der Kennzeichen in einer gewählten Zeile nicht, und die Spalte «Status» war abgeschnitten.

## Für das Ausrollen

1. Keine neuen Werte in der SOPS-Datei, kein neuer Dienst.
2. Die Migration `0017_sammelkonten.sql` wendet der Container `api-test` beim Start selbst an. Sie macht die bestehenden Sammelkonten (1100, 2000) zum Standard ihrer Art und trägt sie bei allen bestehenden Kunden und Lieferanten ein.
3. Die Migration `0018_kostenstelle.sql` ersetzt `konto.kostenstelle_pflicht` durch `konto.kostenstelle` und setzt alle bestehenden Konten nach ihrer Art (bisher Pflicht bleibt Pflicht). Sie aktiviert die Kostenstellen bei Unternehmen mit einer aktiven Kostenstelle. Bei diesen Unternehmen verlangen danach alle Aufwand- und Ertragskonten eine Kostenstelle.
4. Die Migration `0019_nebenbuecher.sql` aktiviert Debitoren und Kreditoren bei allen bestehenden Unternehmen.
5. Die Migration `0020_schalter_regeln.sql` ändert keine Daten; sie bringt die Regeln beim Buchen und beim Aktivieren.

## Checkliste vor Abschluss

Mit Retos Abnahme vom 12.12.2026 abgehakt (Entscheidungskarte «Ja, abschliessen und mergen»). Auf der Testumgebung geprüft wurde der Stand c2353ff.

- [x] Technologie-Stack: unverändert (`dokumentation/01-Technologie-Stack.md` und `02-Infrastruktur.md` geprüft, keine Änderung nötig)
- [x] `dokumentation/`: `03-Datenmodell.md` (Zeilen `unternehmen`, `konto`, `buchungszeile` und `geschaeftspartner_rolle`, Stand der Migrationen), `05-API-und-MCP.md` (Endpunkt Sammelaktion, Felder, GraphQL, MCP `konten_sammelaktion`, Abschnitt «Regeln zum Kontenplan» mit Sammelkonten, Standard, Sammelaktion, Kontobereich, Kostenstelle je Konto; Abschnitt «Regeln zu Unternehmen und Profil» mit den drei Schaltern); `00-Grundlegendes.md`, `04-Admin-Panel.md`, `README.md` geprüft, keine Änderung nötig
- [x] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt «Kontenplan»: Auswählen, mehrere Konten ändern, Sammelkonten; Kostenstelle; die drei Kästchen unter «Unternehmen»), `docs/support/wissensbasis.md` (Abschnitt «Kontenplan», neue Fehlercodes, fehlende Menugruppen), `docs/InApp/einstellungen-kontenplan.md` (neu geschrieben: Auswahl, Bereich, Sammelaktionen, Sammelkonto, Standard, Kostenstelle), `docs/InApp/einstellungen-unternehmen.md` (drei Kästchen), `docs/InApp/rahmen.md` und `README.md` (Menu), `docs/InApp/buchung.md` (Kostenstelle)
- [x] `sprints/`: dieses Dokument

## Offenes

- Eine Seite für Kunden und Lieferanten fehlt noch; das Sammelkonto je Kunde und Lieferant lässt sich heute nur über API und MCP ändern.
- Beim Buchen wird noch nicht geprüft, dass eine Zeile auf einem Sammelkonto einen Kunden oder Lieferanten trägt.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
- Der Skill rebell-fachregeln-schweiz: prüfen, ob er Sammelkonten noch als fest (1100, 2000) beschreibt; Anpassung Reto vorschlagen.
