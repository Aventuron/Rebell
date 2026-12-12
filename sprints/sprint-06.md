# Sprint 6: Sofortige Versiegelung

Stand 12.12.2026 · Inhalt von Reto bestimmt (12.12.2026) · von Reto abgenommen am 12.12.2026

| | |
| --- | --- |
| Sprint-Ziel | Jedes Glied der Prüfwert-Kette des Belegarchivs (Eingang, Abruf, Verknüpfen, Lösen) wird im Augenblick des Eintrags versiegelt: mit Ed25519 signiert und als Objekt im Speicher mit Objektsperre (WORM) abgelegt. Das tägliche Siegel um 00:15 entfällt. |
| Ablauf | Reto sagt, was gemacht wird; Klärung in Fragen; Vorschlag (`Sprint-06-Vorschlag.md` in den Projektdateien); Retos «Passt»; Bau; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

- **Datenbank:** Migration `0014_sofortige_versiegelung.sql`. Neue Tabelle `archiv_anker` (Signatur, Schlüssel, Ablageort, Sperrfrist, Zeitpunkt, «nachgetragen»), unveränderbar, mit Row-Level Security. Die Kette merkt sich die Glieder der laufenden Transaktion; ein verzögerter Prüf-Trigger verweigert den Abschluss, wenn ein Glied keinen Anker hat. Die Funktion für das Tagessiegel ist entfernt.
- **Versiegelung:** `packages/db/src/versiegelung.ts`. Am Ende jeder Handlung (`Rebell.als`) werden die neuen Glieder signiert, im Speicher abgelegt und verankert. Fehler: `versiegelung_fehler` (503), der ganze Vorgang wird verworfen.
- **Speicher:** Glieder liegen unter `<Mandant>/kette/<Nummer>-<Prüfwert>.json`, Modus Compliance, Sperrfrist wie bei Belegen.
- **REST:** `GET /v1/archiv/pruefung` mit `versiegelung` (Glieder, nachgetragen, letztes Siegel, im Speicher verglichen); Verlauf eines Belegs mit `versiegeltAm` und `nachgetragen`; neuer Fehlercode `versiegelung_fehler`.
- **MCP:** `archiv_pruefen` liefert dieselben Angaben. Kein neues Werkzeug.
- **GraphQL:** führt das Belegarchiv nicht, darum keine Änderung (im Vorschlag irrtümlich als «dieselben Felder» aufgeführt).
- **Oberfläche:** Seite «Hauptbuchbelege»: Prüfergebnis nennt die mit dem Speicher verglichenen Glieder und das letzte Siegel; Text «wird täglich versiegelt» ersetzt. Einen Verlauf je Beleg zeigt die Oberfläche bisher nicht (nur API und MCP); das bleibt so.
- **Nachtragen:** Beim Start des Containers nach den Migrationen (`archiv-nachtragen-cli`); ein zweiter Lauf ändert nichts.
- **Nachtprüfung:** `archivpruefung-cli` und `infra/scripts/archivpruefung.sh`, Timer `rebell-archivpruefung@test` (00:15) ersetzt `rebell-versiegeln@test`.
- **Alarme:** `VersiegelungFehlgeschlagen`, `VersiegelungNichtBereit`, `ArchivpruefungAbweichung`, `ArchivpruefungZuAlt`, `ArchivpruefungFehlt`. Die API gibt dafür Kennzahlen unter `/kennzahlen` aus (nicht unter `/v1`, von aussen nicht erreichbar); `api-test` hängt neu am Netz `monitoring`.

## Entscheide

Von Reto (12.12.2026):

1. Kein externer qualifizierter Zeitstempel, der eigene reicht.
2. Das tägliche Siegel entfällt, es gibt nur noch die sofortige Versiegelung.
3. Schlägt das Versiegeln fehl, gilt «ganz oder gar nicht»: ohne Siegel kein Eintrag.
4. Ansatz: Verankerung jedes Glieds im WORM-Speicher, sofern die GeBüV erfüllt ist.
5. Jedes Glied trägt zusätzlich die Ed25519-Signatur («WORM mit Signatur»).
6. Die bisherigen Glieder werden einmalig nachgetragen und als nachgetragen gekennzeichnet.
7. Alarm: sofort bei fehlgeschlagenem Versiegeln, dazu eine Nachtprüfung aller Archive.

Festlegungen von Claude, von Reto am 12.12.2026 mit dem Vorschlag bestätigt («Passt»):

1. Sperrfrist der Glieder wie bei den Belegen (10 Jahre ab Ende des Geschäftsjahres des Eintrags; Test 365 Tage).
2. Ein Abruf, der nicht versiegelt werden kann, liefert den Beleg nicht aus.
3. Bricht ein Vorgang ganz am Schluss ab, nachdem das Objekt schon im Speicher liegt, bleibt ein gesperrtes Objekt ohne Eintrag in der Datenbank zurück. Die Prüfung meldet es als Abweichung zur Klärung von Hand.
4. Vorgänge am Archiv eines Mandanten laufen nacheinander und dauern je einen Schreibvorgang im Speicher länger.
5. Der Listenabruf der Belege bleibt kein Glied der Kette.

Festlegungen von Claude beim Bauen (Reto am 12.12.2026 mit der Checkliste vorgelegt, mit der Abnahme «mergen» ohne Einwand übernommen):

1. Scheitert das Nachtragen beim Start (z. B. Speicher nicht erreichbar), startet die API trotzdem; die Nachtprüfung meldet dann «Glied ohne Siegel».
2. Zusätzlicher Alarm `VersiegelungNichtBereit`, wenn die API nicht erreichbar ist oder Schlüssel bzw. Speicher fehlen.
3. Wer nicht alle Unternehmen eines Mandanten lesen darf, prüft mit «Archiv prüfen» nur die Glieder seiner Unternehmen; nach unbekannten Objekten im Speicher sucht dann nur die Nachtprüfung.
4. Die Prüfung meldet ein Glied, wenn der Zeitpunkt, den der Speicher für die Ablage führt, mehr als 5 Minuten vom Zeitpunkt des Siegels abweicht.

## Fachregeln

- OR Art. 958f: Aufbewahrung 10 Jahre.
- GeBüV Art. 3, 9 und 10. Geprüfte Quelle: KMU-Portal des Bundes, «Elektronische Aufbewahrung der Geschäftsbücher» (abgerufen 12.12.2026): Die Cloud gilt nicht als unveränderbarer Informationsträger; verlangt sind ein technisches Verfahren für die Integrität (Beispiel elektronische Signatur), ein unverfälschbar nachweisbarer Zeitpunkt der Speicherung (Beispiel Zeitstempel) und aufbewahrte Protokolle. Ein qualifizierter Zeitstempel wird dort nicht verlangt.
- Wortlaut der Verordnung auf fedlex.admin.ch nachgelesen am 12.12.2026, SR 221.431, Stand am 1. Januar 2013 (in Kraft):
  - Art. 3: Belege so aufbewahren, dass sie nicht geändert werden können, ohne dass sich dies feststellen lässt. Erfüllt durch Prüfwert je Beleg, Kette und Vergleich mit dem gesperrten Speicher.
  - Art. 8: Zugriffe sind aufzuzeichnen, mit derselben Aufbewahrungspflicht. Erfüllt: jeder Abruf ist ein Glied, gesperrt wie die Belege.
  - Art. 9 Abs. 1 Bst. b: veränderbare Informationsträger sind zulässig mit (1) technischen Verfahren für die Integrität, «z.B. digitale Signaturverfahren»: Ed25519-Signatur je Glied; (2) unverfälschbar nachweisbarem Zeitpunkt der Speicherung, «z. B. durch Zeitstempel»: Zeit im signierten Glied und Zeitpunkt des Objekts im gesperrten Speicher; (4) dokumentierten Verfahren und aufbewahrten Protokollen: dieses Dokument, `dokumentation/`, die Kette selbst.
  - Art. 10 Abs. 1: regelmässige Prüfung auf Integrität und Lesbarkeit. Erfüllt durch die Nachtprüfung.

## Technologie-Stack

Technologie-Stack unverändert. Speicher (Hetzner Object Storage über AWS SDK v3), Ed25519 aus Node.js und Prometheus waren schon im Einsatz. Keine neue Bibliothek, kein neuer Dienst.

## Nachweis

| Kriterium | Nachweis |
| --- | --- |
| AK1 sofort signiert und gesperrt abgelegt | `packages/db/src/archiv.test.ts` «AK1», `packages/api/src/archiv.test.ts` «AK1» |
| AK2 ganz oder gar nicht (auch kein Beleginhalt) | beide Dateien «AK2» |
| AK3 Datenbank verweigert Abschluss ohne Anker | `packages/db/src/archiv.test.ts` «AK3» |
| AK4 Abweichungen werden erkannt | beide Dateien «AK4» |
| AK5, AK6 alte Tagessiegel bleiben geprüft, Nachtragen einmalig | `packages/db/src/archiv.test.ts` «AK5/AK6» |
| AK7 Nachtprüfung aller Mandanten | `packages/db/src/archiv.test.ts` «AK7»; Testumgebung 12.12.2026: erster Lauf nach dem Ausrollen «ERGEBNIS 1 12 0» (1 Mandant, 12 Glieder, 0 Abweichungen), Prometheus-Ziel `rebell-api` «up» |
| AK8 Kennzahl für den Fehleralarm | `packages/api/src/archiv.test.ts` «AK8» |
| AK9 Mandantentrennung | `packages/db/src/archiv.test.ts` «AK9», `packages/api/src/archiv.test.ts` «AK4» (fremder Mandant) |
| AK10 Zeitpunkt des Speichers beim Zeitpunkt des Glieds | Dateispeicher: `packages/api/src/archiv.test.ts` «AK1»; am Bucket der Testumgebung prüft die Nachtprüfung bei jedem Glied, dass der Zeitpunkt des Speichers höchstens 5 Minuten vom Siegel abweicht (`packages/db/src/archiv.test.ts` «AK4») |

Lokal: 251 Tests und 28 Oberflächentests grün.

Testumgebung 12.12.2026 (Commit 42debd6): Migration 0014 angewendet, 12 alte Glieder nachgetragen (12 Glieder, 12 Anker, alle «nachgetragen»), Kennzahl `rebell_archiv_versiegelung_bereit 1`, `/kennzahlen` von aussen ohne Kennzahlen. Bild: `phase3/sprint-06/sprint-06-archiv-pruefen.png` in den Projektdateien.

Testumgebung 12.12.2026 (Commit 24cf15e, echter Bucket `rebell-belege-test`): 4 neue Glieder wurden sofort versiegelt (16 Glieder, 16 Anker, davon 12 nachgetragen). Archivprüfung «ERGEBNIS 1 16 0»: keine Abweichung, auch nicht beim Zeitpunkt der Ablage, den der Speicher von Hetzner führt (AK1, AK7, AK10). `deploy.sh` lief in 62 Sekunden durch.

## Hinweise für das Ausrollen

1. Zweig auf `/opt/rebell` auschecken, `infra/scripts/deploy.sh`. Migration 0014 und das Nachtragen laufen beim Start von `api-test` von selbst. Keine neuen Geheimnisse.
2. Timer umstellen:
   ```
   sudo systemctl disable --now rebell-versiegeln@test.timer
   sudo rm /etc/systemd/system/rebell-versiegeln@.service /etc/systemd/system/rebell-versiegeln@.timer
   sudo cp infra/systemd/rebell-archivpruefung@.* /etc/systemd/system/ && sudo systemctl daemon-reload
   sudo systemctl enable --now rebell-archivpruefung@test.timer
   sudo systemctl start rebell-archivpruefung@test.service   # erste Prüfung sofort
   ```
3. Prometheus lädt den neuen Abruf `rebell-api` und die neuen Alarmregeln am Ende von `deploy.sh` (SIGHUP, neu in diesem Sprint).

## Checkliste vor Abschluss

Reto am 12.12.2026 vorgelegt; Abnahme und Auftrag zum Merge mit «mergen».

- [x] Technologie-Stack: unverändert (siehe oben)
- [x] `dokumentation/`: `01-Technologie-Stack.md` (Zeile Belegarchiv), `02-Infrastruktur.md` (Netze, Timer, Alarme zum Belegarchiv, Bucket), `03-Datenmodell.md` (`archiv_anker`, sofortige Versiegelung), `05-API-und-MCP.md` (Abschnitt «Belegarchiv: sofortige Versiegelung»). `00-Grundlegendes.md`, `04-Admin-Panel.md`, `README.md`: geprüft, keine Änderung nötig.
- [x] `docs/`: `docs/kunden/erste-schritte.md`, `docs/support/wissensbasis.md` (Fehlercode, zwei Einträge), `docs/InApp/hauptbuchbelege.md`
- [x] `sprints/`: dieses Dokument

## Offenes

- Hetzner löscht bei Vertragsende alle Daten, auch gesperrte. Wie die Aufbewahrung über zehn Jahre dann gesichert ist, ist vor dem produktiven Betrieb zu klären.
- Beta-Umgebung hat noch keinen Beleg-Bucket.
- Schlüsselwechsel und Sicherung des Signaturschlüssels über den heutigen Stand hinaus.
- Qualifizierter Zeitstempel: von Reto nicht verlangt (Entscheid 1).
- Verlauf eines Belegs in der Oberfläche (heute nur über API und MCP).
- Skill `rebell-fachregeln-schweiz`, Abschnitt Archiv, nennt noch die tägliche Versiegelung; Anpassung durch Reto.
