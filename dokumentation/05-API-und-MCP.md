# API und MCP-Werkzeuge

Stand 13.12.2026 · Beschreibt den gebauten Stand auf `main`. Wird mit jedem Sprint nachgeführt, der an der API oder an den MCP-Werkzeugen etwas ändert. Die vollständige Beschreibung mit allen Feldern liefert die API selbst unter `/v1/openapi.json`.

REST schreibt und liest, GraphQL liest nur, MCP bietet dieselben Funktionen als Werkzeuge an. Überall gelten dieselben Rechte.

## Regeln für alle Aufrufe

| Regel | Umsetzung |
| --- | --- |
| Version | Pfad `/v1/...` |
| Anmeldung | Sitzung (Weboberfläche), API-Schlüssel pro Mandant (`Authorization: Bearer rbl_…`), OAuth 2.1 (MCP) |
| Unternehmen | Jeder Aufruf für Buchhaltungsdaten nennt das Unternehmen: `/v1/unternehmen/{id}/...`; die Berechtigung wird pro Unternehmen geprüft |
| Schreiben | POST anlegen, buchen, stornieren; PATCH nur Entwürfe und Stammdaten; DELETE nur Entwürfe |
| Idempotenz | Schreibende Aufrufe tragen den Kopf `Idempotency-Key`; derselbe Schlüssel zweimal ergibt dasselbe Ergebnis, nie eine Doppelbuchung |
| Absender | Jede Änderung steht im Änderungsprotokoll mit Absender und Weg |
| Entwurf oder direkt | Standard ist Entwurf; direkt buchen nur, wenn der API-Schlüssel es erlaubt |
| Fehler | Einheitlich als Problem Details (`application/problem+json`) mit fachlichem Code, z. B. `keine_berechtigung`, `ungueltige_eingabe` |
| Listen | Buchungen seitenweise mit Cursor; Filter nach Status und Datum |
| Beträge | Als Zeichenkette mit zwei Nachkommastellen ("1234.50"), nie als Gleitkommazahl |

## REST

| Bereich | Pfad unter `/v1` | Aktionen |
| --- | --- | --- |
| System | `gesundheit`, `openapi.json` | Lesen, ohne Anmeldung |
| Anmeldung | `auth/*` | Anmelden, abmelden, Zwei-Faktor, Passwort vergessen, OAuth (Better Auth) |
| Registrierung | `registrierungen`, `…/bestaetigen`, `…/bestaetigung-neu`, `…/stand` | Registrieren, E-Mail bestätigen, Bestätigung neu senden, Stand abfragen |
| Super-Admin | `admin/ich`, `admin/registrierungen`, `…/{id}/genehmigen`, `…/{id}/ablehnen` | Nur Super-Admins |
| Unternehmen | `unternehmen`, `unternehmen/{id}`, `…/einrichten` | Auflisten, anlegen (mit Kontenplan und MWST-Codes), ändern (nur Inhaber: Name, Rechtsform, Adresse, UID, MWST-Nummer, MWST-Methode), nach der Registrierung einrichten |
| Profil | `profil`, `profil/email`, `profil/email/bestaetigen` | Vorname, Name, E-Mail, Ansicht und Dichte lesen; Vorname und Name sowie Ansicht und Dichte ändern; neue E-Mail-Adresse verlangen (mit Passwort, nur in der Oberfläche) und über den Link bestätigen (ohne Anmeldung) |
| Menu | `favoriten`, `favoriten/{punkt}` | Lesen, setzen, entfernen |
| Konten | `…/konten`, `…/konten/{nummer}`, `…/konten/{nummer}/saldo`, `…/konten/sammelaktion`, `…/konten/vorlage`, `…/konten/ergaenzen`, `kontengruppen` | Kontenplan lesen (mit MWST, Status, Sammelkonto, Standard und den Kennzeichen `bebucht` und `systemkonto`); Konto anlegen (`POST`), ändern, sperren, aktivieren (`PATCH`) und löschen (`DELETE`), nur Inhaber; Sammelaktion (`POST …/konten/sammelaktion`): mehrere Konten in einem Aufruf sperren, aktivieren, löschen oder MWST und Kostenstelle ändern; Saldo; fehlende Konten des KMU-Kontenrahmens anzeigen und ergänzen; Kontengruppen je Art |
| MWST | `…/mwst-codes`, `…/mwst-codes/{code}`, `…/mwst-codes/sammelaktion`, `…/mwst-codes/ergaenzen`, `mwst-saetze` | Steuercodes lesen (mit Satz, Typ, Betragsart, Umsatzsteuerkonto, Vorsteuerkonto, Ziffer 1 und 2, Gültigkeit, `gesperrt`, `verwendet`); Code anlegen (`POST`), ändern, sperren, aktivieren (`PATCH`) und löschen (`DELETE`), nur Inhaber; Sammelaktion: mehrere Codes sperren, aktivieren oder löschen; fehlende Codes der Vorgabe ergänzen; ESTV-Sätze lesen |
| Steuer-Vorschau | `…/buchungen/vorschau` | Rechnet für erfasste Zeilen die Steuer wie beim Erfassen und liefert alle Zeilen samt Steuerzeilen und die Summen; speichert nichts |
| Kostenstellen | `…/kostenstellen`, `…/kostenstellen/{nummer}`, `…/kostenstellen/sammelaktion` | Kostenstellen lesen (mit Gültigkeit, `aktiv` und dem Kennzeichen `bebucht`); Kostenstelle anlegen (`POST`), ändern, sperren, aktivieren (`PATCH`) und löschen (`DELETE`), nur Inhaber; Sammelaktion: mehrere Kostenstellen in einem Aufruf sperren, aktivieren, löschen oder die Gültigkeit ändern |
| Zahlungsbedingungen | `…/zahlungsbedingungen`, `…/zahlungsbedingungen/{id}` | Lesen, anlegen, ändern, deaktivieren |
| Geschäftspartner | `…/geschaeftspartner`, `…/geschaeftspartner/{id}`, `…/{id}/bankverbindungen` | Lesen, anlegen, ändern (mit Sammelkonto als Kunde und als Lieferant: `sammelkontoKunde`, `sammelkontoLieferant`, je eine Kontonummer); neue IBAN ab Datum (nur Menschen) |
| Perioden | `…/geschaeftsjahre`, `…/perioden`, `…/perioden/{beginn}/abschliessen` | Geschäftsjahr eröffnen, Perioden lesen, Periode abschliessen (nur Inhaber) |
| Journal | `…/buchungen`, `…/buchungen/{id}`, `…/{id}/buchen`, `…/{id}/stornieren`, `…/{id}/protokoll` | Entwurf anlegen, ändern, löschen; buchen; stornieren; Protokoll lesen |
| Berichte | `…/berichte/saldenliste`, `…/berichte/bilanz`, `…/berichte/erfolgsrechnung` | Als JSON, CSV oder PDF; Bilanz nach OR Art. 959a, Erfolgsrechnung nach OR Art. 959b |
| Belege | `…/belege`, `…/belege/{id}`, `…/belege/{id}/inhalt`, `…/belege/{id}/buchungen/{buchungId}` | Hochladen (PDF, JPEG, PNG, höchstens 20 MB), auflisten, Angaben und Original lesen, mit Buchung verknüpfen oder lösen |
| Archiv | `archiv/pruefung` | Prüfwert-Kette nachrechnen, das Siegel jedes Glieds prüfen, Glieder und Belege mit dem gesperrten Speicher vergleichen |
| Datenübernahme | `…/uebernahme/vorschau`, `…/uebernahme` | Banana-Export lesen und Zuordnung vorschlagen; Kontenplan und Saldovorträge übernehmen |

`…` steht für `unternehmen/{id}`.

### Belegarchiv: sofortige Versiegelung

- Hochladen, Abruf (Angaben und Inhalt), Verknüpfen und Lösen erzeugen je ein Glied der Prüfwert-Kette. Jedes Glied wird sofort signiert und im gesperrten Speicher abgelegt. Gelingt das nicht, antwortet der Aufruf mit `versiegelung_fehler` (503) und es ist nichts geschehen: kein Glied, kein Beleg, kein ausgelieferter Inhalt.
- Der Verlauf eines Belegs (`GET …/belege/{id}`) nennt je Glied `versiegeltAm` und `nachgetragen` (true bei Gliedern aus der Zeit vor der sofortigen Versiegelung).
- `GET /v1/archiv/pruefung` liefert unter `versiegelung` die Zahl der versiegelten Glieder, wie viele davon nachgetragen sind, den Zeitpunkt des jüngsten Siegels und (mit `inhalte=true`) wie viele Glieder mit dem Speicher verglichen wurden. `siegel` beschreibt die früheren Tagessiegel.
- Das Auflisten der Belege ist kein Glied der Kette.
- GraphQL führt das Belegarchiv nicht.

## GraphQL (nur lesend)

Endpunkt `/v1/graphql`, Abfragetiefe auf 7 begrenzt. Abfragen: `unternehmen` (mit Rechtsform, Adresse, UID, MWST-Nummer, `kostenstellenAktiv`, `debitorenAktiv`, `kreditorenAktiv`), `profil` (mit `ansicht` und `dichte`), `konten` (mit `mwst`, `kostenstelle`, `mwstCodeId`, `bebucht`, `systemkonto`, `sammelkonto`, `sammelkontoStandard`), `saldo`, `buchungen` (seitenweise), `buchung` (mit Zeilen und Protokoll; je Zeile `mwstCode`, `mwstBetrag`, `mwstGerechnet`, `erfassterBetrag`, `mwstBezugZeile`), `mwstCodes` (Steuercodes mit Satz, Typ, Betragsart, beiden Konten, Ziffern, Gültigkeit, `verwendet`), `kostenstellen` (mit `gueltigVon`, `gueltigBis`, `bebucht`), `zahlungsbedingungen`, `geschaeftspartner` (mit `sammelkontoKunde`, `sammelkontoLieferant`), `saldenliste`, `bilanz`, `erfolgsrechnung`.

## MCP-Werkzeuge

Endpunkt `/mcp` (Streamable HTTP), Anmeldung über OAuth 2.1 mit den Rechten `rebell:lesen` und `rebell:schreiben` oder über einen API-Schlüssel. Jedes Werkzeug arbeitet mit den Rechten des Aufrufers; schreibende Werkzeuge verlangen bei OAuth das Recht `rebell:schreiben`.

| Werkzeug | Was es tut | Liest/Schreibt |
| --- | --- | --- |
| `unternehmen_auflisten` | Unternehmen, auf die der Zugang berechtigt ist | Liest |
| `unternehmen_aendern` | Stammdaten eines Unternehmens ändern: Name, Rechtsform, Adresse, UID, MWST-Nummer, MWST-Methode, Kostenstellen, Debitoren und Kreditoren aktivieren (nur Inhaber) | Schreibt |
| `profil_abrufen` | Vorname, Name, E-Mail-Adresse, Ansicht und Dichte der angemeldeten Person (nur OAuth, nicht API-Schlüssel) | Liest |
| `profil_aendern` | Vorname und Name, Ansicht und Dichte der angemeldeten Person ändern (nur OAuth) | Schreibt |
| `konto_abfragen` | Saldo eines Kontos; ohne Kontonummer der ganze Kontenplan mit MWST, Status, Sammelkonto, Standard und den Kennzeichen bebucht und systemkonto | Liest |
| `konto_anlegen` | Eigenes Konto im Kontenplan anlegen, auch als Sammelkonto (nur Inhaber) | Schreibt |
| `konto_aendern` | Konto ändern, sperren oder aktivieren; Sammelkonto und Standard setzen (nur Inhaber) | Schreibt |
| `konto_loeschen` | Unbebuchtes Konto löschen (nur Inhaber) | Schreibt |
| `konten_sammelaktion` | Mehrere Konten in einem Aufruf sperren, aktivieren, löschen oder MWST und Kostenstelle ändern; Auswahl als Liste von Nummern oder als Bereich von/bis; mit `nurPruefen` ohne zu speichern (nur Inhaber) | Schreibt |
| `mwst_codes_auflisten` | Steuercodes des Unternehmens mit allen Angaben; die `id` gehört beim Buchen ins Feld `mwstCodeId` | Liest |
| `mwst_code_anlegen` | Steuercode mit festem Satz anlegen (nur Inhaber) | Schreibt |
| `mwst_code_aendern` | Steuercode ändern, sperren oder aktivieren (nur Inhaber) | Schreibt |
| `mwst_code_loeschen` | Unverwendeten Steuercode löschen (nur Inhaber) | Schreibt |
| `mwst_codes_sammelaktion` | Mehrere Steuercodes sperren, aktivieren oder löschen; mit `nurPruefen` ohne zu speichern (nur Inhaber) | Schreibt |
| `buchungen_auflisten` | Buchungen nach Status und Zeitraum | Liest |
| `buchung_protokoll` | Änderungsprotokoll einer Buchung | Liest |
| `buchung_erfassen` | Buchung als Entwurf oder direkt; mit `mwstCodeId` je Zeile rechnet Rebell die Steuer und ergänzt die Steuerzeilen, `mwstBetrag` überschreibt den gerechneten Betrag | Schreibt |
| `buchung_stornieren` | Storno einer gebuchten Buchung | Schreibt |
| `kostenstellen_auflisten` | Kostenstellen eines Unternehmens mit Gültigkeit, Status und Kennzeichen `bebucht` | Liest |
| `kostenstelle_anlegen` | Kostenstelle anlegen, auf Wunsch mit Gültig von und Gültig bis (nur Inhaber) | Schreibt |
| `kostenstelle_aendern` | Kostenstelle ändern, sperren oder aktivieren (nur Inhaber) | Schreibt |
| `kostenstelle_loeschen` | Unbebuchte Kostenstelle löschen (nur Inhaber) | Schreibt |
| `kostenstellen_sammelaktion` | Mehrere Kostenstellen sperren, aktivieren, löschen oder die Gültigkeit ändern; Auswahl als Liste von Nummern oder als Bereich von/bis; mit `nurPruefen` ohne zu speichern (nur Inhaber) | Schreibt |
| `zahlungsbedingungen_auflisten` | Zahlungsbedingungen eines Unternehmens | Liest |
| `zahlungsbedingung_anlegen` | Zahlungsbedingung anlegen | Schreibt |
| `geschaeftspartner_suchen` | Kunden und Lieferanten finden | Liest |
| `geschaeftspartner_anlegen` | Geschäftspartner anlegen, auf Wunsch mit eigenem Sammelkonto als Kunde und als Lieferant | Schreibt |
| `bericht_abrufen` | Saldenliste, Bilanz, Erfolgsrechnung | Liest |
| `belege_auflisten` | Archivierte Belege mit Prüfwert, Sperrfrist und Buchungen | Liest |
| `beleg_hochladen` | Beleg archivieren | Schreibt |
| `beleg_verknuepfen` | Beleg mit Buchung verknüpfen oder lösen | Schreibt |
| `archiv_pruefen` | Prüfwert-Kette, Siegel jedes Glieds, Glieder und Belege im gesperrten Speicher prüfen | Liest |
| `uebernahme_vorschau` | Banana-Export prüfen | Liest |
| `uebernahme_ausfuehren` | Kontenplan und Saldovorträge übernehmen | Schreibt |

## Regeln zu Unternehmen und Profil

Diese Regeln gelten für REST, MCP und die Oberfläche gleich. Auf der Seite «Einstellungen › Unternehmen» stehen sie auf Retos Wunsch nicht als Hinweistext (12.12.2026); sie stehen hier und in der In-App-Hilfe.

- **Wer ändern darf:** Die Angaben des Unternehmens ändert nur der Inhaber des Unternehmens. API-Schlüssel sind nie Inhaber.
- **Kostenstellen aktivieren** (`kostenstellenAktiv`, Entscheid Reto, 12.12.2026): Nur wenn das Unternehmen die Kostenstellen aktiviert hat, gilt beim Buchen die Einstellung Kostenstelle je Konto (siehe «Regeln zum Kontenplan»). Ohne Aktivierung ist eine Buchung mit Kostenstelle nicht erlaubt (`kostenstellen_nicht_aktiv`, 422); ein Entwurf darf sie tragen, ein Storno ist ausgenommen. Die Oberfläche blendet dann die Spalte und das Feld «Kostenstelle» im Kontenplan, das Feld beim Erfassen und den Menupunkt «Stammdaten › Kostenstellen» aus (siehe «Regeln zu Kostenstellen»). Beim Aktivieren setzt Rebell alle Konten der Erfolgsrechnung (Aufwand, Ertrag) auf `pflicht` und alle Bilanzkonten (Aktiv, Passiv) auf `nicht_erlaubt`; gesperrte Konten bleiben, wie sie sind. Neue Unternehmen starten ohne. Bei der Einführung wurden Unternehmen aktiviert, die schon eine aktive Kostenstelle hatten.
- **Debitoren und Kreditoren aktivieren** (`debitorenAktiv`, `kreditorenAktiv`, Entscheid Reto, 12.12.2026): Die Nebenbücher lassen sich je Unternehmen einzeln aktivieren. Ohne Aktivierung blendet die Oberfläche die Menugruppe «Debitoren» bzw. «Kreditoren» aus, ein Kunde bzw. Lieferant erhält kein Sammelkonto von selbst, und eine Buchung auf ein Sammelkonto der Art ist nicht erlaubt (`nebenbuch_nicht_aktiv`, 422; ein Entwurf bleibt möglich, ein Storno ist ausgenommen). Aktivieren geht nur, wenn mindestens ein Sammelkonto der Art definiert ist (`sammelkonto_fehlt`, 409); solange das Nebenbuch aktiv ist, gibt das letzte Sammelkonto der Art sein Kennzeichen nicht ab (`sammelkonto_fehlt`). Mit Aktivierung gelten die Regeln zum Sammelkonto je Kunde und Lieferant; beim Aktivieren erhalten Kunden bzw. Lieferanten ohne Sammelkonto das Standard-Sammelkonto. Deaktivieren lässt hinterlegte Sammelkonten stehen. Neue Unternehmen starten ohne; die bei der Einführung bestehenden Unternehmen wurden aktiviert. `GET /v1/unternehmen` liefert `kostenstellen_aktiv`, `debitoren_aktiv` und `kreditoren_aktiv`.
- **MWST-Methode:** Sie lässt sich nur wechseln, solange nichts mit MWST gebucht ist. Danach antwortet die API mit `stammdaten_unveraenderbar` (409).
- **Sichtbarkeit im Menu** (Entscheid Reto, 13.12.2026): Die Oberfläche zeigt Menupunkte nur, wenn das Unternehmen den Bereich führt. Die Gruppen «Debitoren» und «Kreditoren» und die Punkte «Debitorenbelege» und «Kreditorenbelege» unter «Belege» erscheinen nur mit aktiviertem Nebenbuch. Die Gruppe «Mehrwertsteuer» und der Punkt «Stammdaten › Mehrwertsteuer» erscheinen nur bei MWST-Methode `effektiv` oder `saldo`. Der Punkt «Stammdaten › Kostenstellen» erscheint nur mit aktivierten Kostenstellen. Eine Gruppe ohne sichtbaren Punkt fällt ganz weg. Ein ausgeblendeter Punkt erscheint auch nicht unter den Favoriten; der Favorit selbst bleibt gespeichert. Wer die Adresse einer ausgeblendeten Stammdaten-Seite direkt aufruft, sieht statt der Tabelle den Hinweis, wo der Bereich aktiviert wird. Die Regel betrifft nur die Oberfläche: REST, GraphQL und MCP antworten unverändert.
- **Rechtsform:** Jederzeit änderbar, auch nach Buchungen (Entscheid Reto, 12.12.2026). Am Kontenplan ändert sich dabei nichts: Es werden keine Konten ergänzt, gelöscht oder umbenannt. Die Bilanz richtet sich ab dem Wechsel nach der neuen Rechtsform.
- **Adresse:** Dieselben Prüfungen wie bei der Registrierung: Länder nach ISO 3166-1, PLZ in der Schweiz vier Ziffern.
- **E-Mail-Adresse:** Die neue Adresse muss in Rebell einzigartig sein und wird erneut bestätigt (Vorgabe Reto, 12.12.2026). Der Auftrag verlangt das aktuelle Passwort und geht nur in der Oberfläche, nicht über MCP oder API-Schlüssel; höchstens fünf Versuche in zehn Minuten. Der Link geht an die neue Adresse, gilt 24 Stunden und nur einmal. Bis zur Bestätigung gilt die alte Adresse. Ist die Adresse schon vergeben, meldet die API `email_vergeben` (409, «Diese E-Mail-Adresse ist bei Rebell bereits vergeben»; Entscheid Reto, 12.12.2026); das erfährt nur, wer angemeldet ist und sein Passwort eingegeben hat. Nach dem Wechsel geht ein Hinweis an die bisherige Adresse.
- **Ansicht und Dichte:** Jede Person wählt für sich die Ansicht (`system`, `hell`, `retro`) und die Dichte (`uebersichtlich`, `kompakt`). `system` heisst: Ein helles Gerät zeigt Hell, ein dunkles Gerät zeigt Retro. Die Wahl gehört zur Person und gilt auf jedem Gerät und für alle ihre Unternehmen. `PUT /v1/profil` und `profil_aendern` nehmen jedes Feld einzeln an; Vorname und Name gehören zusammen (nur beide oder keines), eine leere Eingabe und unbekannte Werte lehnt die API mit `ungueltige_eingabe` (400) ab. Ein API-Schlüssel hat kein Profil (`keine_berechtigung`).

## Regeln zur Mehrwertsteuer

Diese Regeln gelten für REST, MCP und die Oberfläche gleich (Entscheide Reto, 13.12.2026, Sprint 11). Die Datenbank erzwingt die Regeln zu den Codes (Migration `0021_mwst_stammdaten.sql`); die Steuer rechnet eine einzige Funktion (`steuerzeilenRechnen` in `packages/domain/src/steuer.ts`), die Erfassen, Entwurf ändern und Vorschau gemeinsam verwenden. Auf der Seite «Stammdaten › Mehrwertsteuer» stehen die Regeln nicht als Hinweistext, sondern hier und in der In-App-Hilfe.

- **Wer ändern darf:** Codes anlegen, ändern, sperren, aktivieren und löschen darf nur der Inhaber des Unternehmens. API-Schlüssel sind nie Inhaber. Lesen darf, wer das Unternehmen lesen darf.
- **Code:** 1 bis 10 Zeichen aus Grossbuchstaben, Ziffern und Bindestrich, im Unternehmen eindeutig (`mwst_code_vergeben`, 409). Satz 0 bis 100 mit höchstens zwei Nachkommastellen, fest am Code. Ändert ein Steuersatz, wird ein neuer Code angelegt und der alte mit «Gültig bis» begrenzt oder gesperrt.
- **Typ und Konten:** `umsatzsteuer` verlangt das Umsatzsteuerkonto und kein Vorsteuerkonto; `vorsteuer` das Vorsteuerkonto und kein Umsatzsteuerkonto; `bezugsteuer` das Umsatzsteuerkonto, das Vorsteuerkonto ist freiwillig; `andere` genau eines der beiden. Die Konten werden als Kontonummern angegeben und müssen aktiv sein. Auch Codes mit 0 % tragen ein Konto.
- **Ziffer 1 und Ziffer 2:** je drei Ziffern, freiwillig, ohne Prüfung gegen das Formular der ESTV. In der Regel steht in Ziffer 1 der Umsatz oder die Vorsteuer und in Ziffer 2 der Abzug oder die Steuerzeile; bei Bezugsteuer in Ziffer 1 die geschuldete Steuer (383) und in Ziffer 2 die Vorsteuer (405). Ausgewertet werden die Ziffern erst mit der MWST-Abrechnung.
- **Betragsart** (gilt beim Buchen, nicht übersteuerbar): `inklusive`: der erfasste Betrag enthält die Steuer; die Zeile wird netto gebucht, die Steuer geht auf das Steuerkonto. `exklusive`: die Steuer kommt zum erfassten Betrag dazu. `steuerbetrag`: die Zeile lautet direkt auf das Steuerkonto des Codes, der ganze Betrag ist Steuer (sonst `mwst_konto_falsch`, 422). `ohne`: es wird keine Steuer gerechnet (Saldosteuersatz und die früheren Codes).
- **Steuerzeilen:** Rebell ergänzt sie selbst, nach den erfassten Zeilen; deren Nummern bleiben gleich. Die Steuerzeile steht auf derselben Seite (Soll oder Haben) wie die Zeile mit dem Code; Skonto, Gutschriften und Korrekturen brauchen so keine Sonderregel. Sie trägt den Code und `mwstBezugZeile`. Wer über die API bucht, erfasst keine eigene Zeile für die Steuer.
- **Bezugsteuer:** Die Steuer wird auf den Nettobetrag gerechnet (immer `exklusive`). Die geschuldete Steuer steht auf der Gegenseite der Zeile im Umsatzsteuerkonto, die Vorsteuer auf der Seite der Zeile im Vorsteuerkonto. Ohne Vorsteuerkonto erhöht sich stattdessen der Betrag der Zeile um die Steuer (nicht abziehbare Bezugsteuer als Aufwand).
- **Rundung:** Je Buchung, Code und Seite werden die Beträge zuerst summiert, dann wird einmal auf den Rappen gerundet (Entscheid Reto, 6.12.2026). Bei mehreren Zeilen mit demselben Code trägt die letzte den Rundungsrest.
- **Steuerbetrag überschreiben:** `mwstBetrag` auf der Zeile ersetzt den gerechneten Betrag (zum Beispiel bei einer Rappendifferenz zum Beleg). Die Antwort nennt je Zeile `mwstBetrag` (gebucht), `mwstGerechnet` und `erfassterBetrag`; die Abweichung ist die Differenz der ersten beiden.
- **Gültigkeit und Sperre:** «Gültig von» und «Gültig bis» sind freiwillig; leer heisst unbefristet. Massgebend ist das Steuerdatum der Buchung (ohne eigene Angabe gleich dem Buchungsdatum). Ein gesperrter Code (`mwst_code_gesperrt`, 422) und ein Code ausserhalb seiner Gültigkeit (`mwst_code_nicht_gueltig`, 422) werden schon im Entwurf abgelehnt und beim Buchen nochmals von der Datenbank geprüft. Ein Storno ist ausgenommen und kehrt auch die Steuerzeilen um.
- **Verwendet:** Ein Code gilt als verwendet, sobald eine Buchungszeile ihn nennt, auch im Entwurf oder storniert (Feld `verwendet`). Dann bleiben Code, Satz, Typ und Betragsart fest und der Code ist nicht löschbar (`mwst_code_verwendet`, 409). Bezeichnung, Konten, Ziffern, Gültigkeit und Sperre bleiben änderbar. Ein Code, der an einem Konto als Vorschlag hinterlegt ist, lässt sich ebenfalls nicht löschen.
- **Sammelaktion:** `POST …/mwst-codes/sammelaktion` und `mwst_codes_sammelaktion` nehmen `aktion` (`sperren`, `aktivieren`, `loeschen`) und `codes` (höchstens 200). Jeder Code wird einzeln geprüft: Was geht, steht unter `erledigt`, der Rest mit Fehlercode unter `uebersprungen`. Mit `nurPruefen` wird nichts gespeichert.
- **Vorgabe:** Ein Unternehmen mit effektiver Methode erhält 25 Codes (Vorgabe Reto, `MWST_CODES_EFFEKTIV` in `packages/db/src/vorlagen.ts`), gültig ab 1.1.2024. Ein Unternehmen mit Saldosteuersatz erhält S1 und S2 (Ziffern 323 und 333, gesperrt, bis ein Satz eingetragen ist), B81 und die 0-%-Codes. `POST …/mwst-codes/ergaenzen` legt fehlende Codes der Vorgabe wieder an; bestehende bleiben unverändert. Ein Code, dessen Konto im Kontenplan fehlt, wird ausgelassen.
- **Überführung (Migration 0021):** Die 13 früheren Codes (UN, UR, …) sind ersetzt. Unbenutzte wurden gelöscht; benutzte bleiben gesperrt mit Betragsart `ohne` erhalten, ihre Buchungen sind unverändert. Vorschlagscodes an Konten zeigen auf den entsprechenden neuen Code (UN→V81, UR→V26, UB→V38, VN→MD81, VR→MD26, VB→MD38, IN→IB81, IR→IB26, BZ→B81, PA und EV→K81-B, EX→V0, AU→V0-N).
- **Vorschau:** `POST …/buchungen/vorschau` rechnet wie das Erfassen, speichert aber nichts. Die Oberfläche zeigt damit «So wird gebucht» und bestimmt in der einzeiligen Erfassung den Betrag der Gegenzeile.
- **Prüfung in der Oberfläche (Sprint 14):** Die Masken «Buchung erfassen einfach» und «Buchung erfassen erweitert» prüfen vor dem Speichern eines Entwurfs je Zeile, ob das Konto gesperrt ist, ob es einen MWST-Code verlangt (MWST «Ja») oder keinen erlaubt («Nein»), ob der Code am Buchungsdatum gilt und ob die Kostenstelle Pflicht oder nicht erlaubt ist. REST und MCP sind unverändert: Ein Entwurf wird auch ohne diese Angaben gespeichert; MWST «Ja/Nein» je Konto und die Kostenstellen-Regeln prüft die Datenbank beim Buchen. Die erweiterte Maske sendet dieselben Aufrufe wie jeder andere Client (`POST …/buchungen`, `PATCH …/buchungen/{id}`, `…/buchen`, `…/belege`).

## Regeln zu Kostenstellen

Diese Regeln gelten für REST, MCP und die Oberfläche gleich (Entscheide Reto, 13.12.2026). Die Datenbank erzwingt sie (Migration `0022_kostenstellen_stammdaten.sql`). Auf der Seite «Stammdaten › Kostenstellen» stehen sie nicht als Hinweistext, sondern hier und in der In-App-Hilfe.

- **Wer ändern darf:** Kostenstellen anlegen, ändern, sperren, aktivieren und löschen darf nur der Inhaber des Unternehmens (`keine_berechtigung`, 403). API-Schlüssel sind nie Inhaber. Lesen darf, wer das Unternehmen lesen darf. Bis Sprint 11 durfte jede Rolle mit Schreibrecht Kostenstellen anlegen.
- **Unabhängig vom Schalter:** Die Stammdaten lassen sich über REST und MCP auch pflegen, wenn «Kostenstellen aktivieren» nicht gesetzt ist; buchen lässt sich dann nicht darauf (`kostenstellen_nicht_aktiv`).
- **Anlegen:** Nummer mit 1 bis 20 Zeichen aus Buchstaben, Ziffern, Punkt, Bindestrich und Unterstrich, im Unternehmen eindeutig (`doppelt`, 409). Bezeichnung mit 1 bis 200 Zeichen. `gueltigVon` und `gueltigBis` sind freiwillig (Datum `JJJJ-MM-TT`); leer heisst unbefristet. `gueltigVon` darf nicht nach `gueltigBis` liegen (`ungueltige_eingabe`, 400).
- **Adressieren:** `PATCH` und `DELETE …/kostenstellen/{nummer}` nehmen die Nummer der Kostenstelle; die bisherige Adresse mit der `id` (UUID) wird weiterhin angenommen.
- **Bebucht:** Eine Kostenstelle gilt als bebucht, sobald eine Buchungszeile sie nennt, auch im Entwurf oder storniert (Feld `bebucht`). Dann bleibt die Nummer fest, und die Kostenstelle ist nicht löschbar (`kostenstelle_bebucht`, 409). Bezeichnung und Gültigkeit bleiben änderbar.
- **Gesperrt:** Eine gesperrte Kostenstelle (`aktiv: false`) lässt sich nicht ändern und nicht löschen, nur wieder aktivieren (`aktiv: true`, ohne weitere Felder; sonst `kostenstelle_gesperrt`, 409). Buchen auf eine gesperrte Kostenstelle wird abgelehnt (`kostenstelle_inaktiv`, 422). Sperren geht auch, wenn die Kostenstelle bebucht ist.
- **Gültigkeit:** Eine Buchung, deren Buchungsdatum vor `gueltigVon` oder nach `gueltigBis` der Kostenstelle liegt, wird abgelehnt (`kostenstelle_nicht_gueltig`, 422). Ein Entwurf darf sie tragen; geprüft wird beim Buchen. Ein Storno ist ausgenommen. Die Gültigkeit lässt sich auch nachträglich ändern; bestehende Buchungen bleiben unverändert.
- **Löschen:** Nur eine Kostenstelle, die nie bebucht wurde und nicht gesperrt ist. Das Änderungsprotokoll hält auch das Löschen fest.
- **Sammelaktion:** `POST …/kostenstellen/sammelaktion` und `kostenstellen_sammelaktion` nehmen `aktion` (`sperren`, `aktivieren`, `loeschen`, `aendern`) und die Auswahl entgegen: entweder `nummern` (höchstens 500) oder `von` und `bis`. Bei `aendern` kommen `gueltigVon` und/oder `gueltigBis` dazu; `null` leert das Feld, ein nicht genanntes Feld bleibt. Jede Kostenstelle wird einzeln nach den Regeln oben geprüft: Was geht, wird ausgeführt (`erledigt`); jede andere bleibt unverändert und steht mit Fehlercode und Meldung unter `uebersprungen`. Eine Kostenstelle, die schon im gewünschten Zustand ist, steht dort mit `unveraendert`. Mit `nurPruefen: true` wird nichts gespeichert; die Antwort zeigt, was geschehen würde. Der Aufruf selbst antwortet mit 200, auch wenn alle Kostenstellen übersprungen wurden.
- **Bereich von/bis:** Bestehen `von`, `bis` und die Nummer der Kostenstelle nur aus Ziffern, wird als Zahl verglichen (100 bis 199 umfasst 150, nicht 1500). Sonst wird alphabetisch ohne Rücksicht auf Gross- und Kleinschreibung verglichen. Das weicht bewusst vom Kontobereich ab, der Ziffernfolgen von links vergleicht.
- **Beim Erfassen:** Die Oberfläche schlägt im Feld «Kostenstelle» nur aktive Kostenstellen vor, die am Buchungsdatum gültig sind.

## Regeln zum Kontenplan

Diese Regeln gelten für REST, MCP und die Oberfläche gleich (Entscheide Reto, 12.12.2026). Die Datenbank erzwingt sie (Migrationen `0015_kontenplan.sql`, `0017_sammelkonten.sql`, `0018_kostenstelle.sql`, `0019_nebenbuecher.sql` und `0020_schalter_regeln.sql`). Auf der Seite «Einstellungen › Kontenplan» stehen sie nicht als Hinweistext, sondern hier und in der In-App-Hilfe.

- **Wer ändern darf:** Konten anlegen, ändern, sperren, aktivieren und löschen darf nur der Inhaber des Unternehmens. API-Schlüssel sind nie Inhaber. Lesen darf, wer das Unternehmen lesen darf.
- **Anlegen:** Nummer mit 3 bis 6 Ziffern, im Unternehmen eindeutig (`konto_nummer_vergeben`, 409). Bezeichnung, Art und Gruppe sind Pflicht. Die Gruppe stammt aus dem KMU-Kontenrahmen und muss zur Art passen (`GET /v1/kontengruppen`). Neue Konten sind in CHF.
- **Bebucht:** Ein Konto gilt als bebucht, sobald eine Buchungszeile es nennt, auch im Entwurf oder storniert (Feld `bebucht`). Dann bleiben Nummer, Art und das Kennzeichen Sammelkonto fest, und das Konto ist nicht löschbar (`konto_bebucht`, 409). Bezeichnung, Gruppe, MWST, MWST-Code und Kostenstelle bleiben änderbar.
- **Gesperrt:** Ein gesperrtes Konto lässt sich nicht ändern und nicht löschen, nur wieder aktivieren (`gesperrt: false`, ohne weitere Felder). Buchen und neue Entwurfszeilen auf das Konto werden abgelehnt (`konto_gesperrt`, 422). Bestehende Entwürfe bleiben; sie lassen sich erst buchen, wenn das Konto wieder aktiv ist oder die Zeile auf ein anderes Konto geändert wurde. Dasselbe gilt für das Storno einer Buchung auf einem gesperrten Konto. Sperren geht auch mit Saldo.
- **MWST-Konten:** Konten, auf die ein aktiver MWST-Code bucht (Feld `systemkonto`), lassen sich weder sperren noch löschen (`konto_systemkonto`, 409). Ein Konto hinter einem gesperrten MWST-Code lässt sich sperren, aber nicht löschen. Sammelkonten zählen seit Sprint 9 nicht mehr dazu; für sie gelten die folgenden Regeln.
- **Sammelkonten:** Ein Konto wird mit `sammelkonto` zum Sammelkonto Debitoren (nur Aktivkonto) oder Kreditoren (nur Passivkonto); `null` entfernt das Kennzeichen. Je Art sind mehrere möglich. Setzen und Entfernen geht nur, solange das Konto nicht bebucht ist (`konto_bebucht`, 409) und kein Kunde oder Lieferant darauf verweist (`sammelkonto_verwendet`, 409).
- **Standard-Sammelkonto:** Je Art ist höchstens ein Sammelkonto der Standard (`sammelkontoStandard`). Das erste Sammelkonto einer Art wird es von selbst; `sammelkontoStandard: true` an einem anderen löst den bisherigen ab. Der Standard lässt sich weder sperren noch löschen, und `sammelkontoStandard: false` wird abgelehnt (`sammelkonto_standard`, 409): zuerst ein anderes Sammelkonto zum Standard machen. Einzige Ausnahme: Das einzige Sammelkonto seiner Art darf das Kennzeichen abgeben, solange es unbebucht ist und niemand darauf verweist.
- **Sammelkonto je Kunde und Lieferant:** Jeder Kunde hat ein Sammelkonto Debitoren, jeder Lieferant ein Sammelkonto Kreditoren (`sammelkontoKunde`, `sammelkontoLieferant`, je eine Kontonummer des Unternehmens). Ohne Angabe gilt der Standard der Art, sofern das Unternehmen das Nebenbuch aktiviert hat (siehe «Regeln zu Unternehmen und Profil»); sonst bleibt das Feld leer. Ein Konto der falschen Art oder ohne Kennzeichen wird abgelehnt (`ungueltige_eingabe`, 400), ein gesperrtes Sammelkonto lässt sich nicht neu zuordnen (`konto_gesperrt`, 422). Ein Sammelkonto lässt sich nur sperren, wenn kein aktiver Kunde oder Lieferant darauf verweist, und nur löschen, wenn gar keiner darauf verweist (`sammelkonto_verwendet`, 409).
- **Sammelaktion:** `POST …/konten/sammelaktion` und `konten_sammelaktion` nehmen `aktion` (`sperren`, `aktivieren`, `loeschen`, `aendern`) und die Auswahl entgegen: entweder `nummern` (höchstens 500) oder `von` und `bis`. Bei `aendern` kommen `mwst` und/oder `kostenstelle` dazu. Jedes Konto wird einzeln nach den Regeln oben geprüft: Was geht, wird ausgeführt (`erledigt`); jedes andere bleibt unverändert und steht mit Fehlercode und Meldung unter `uebersprungen`. Ein Konto, das schon im gewünschten Zustand ist, steht dort mit `unveraendert`. Mit `nurPruefen: true` wird nichts gespeichert; die Antwort zeigt, was geschehen würde (so entsteht die Rückfrage vor dem Löschen in der Oberfläche). Der Aufruf selbst antwortet mit 200, auch wenn alle Konten übersprungen wurden.
- **Kontobereich von/bis:** Kontonummern werden als Ziffernfolgen von links verglichen, nicht als Zahlen. `von: "1000", bis: "1199"` umfasst darum auch 10001 und 11999; `bis: "65"` umfasst alle Konten, die mit 65 beginnen.
- **MWST je Konto:** `ja`: jede Buchungszeile auf dem Konto braucht einen MWST-Code (`mwst_code_fehlt`, 422). `nein`: ein MWST-Code auf dem Konto wird abgelehnt (`mwst_code_nicht_erlaubt`, 422); das Konto hat dann auch keinen vorgeschlagenen MWST-Code. `optional`: beides geht. Die Regel gilt nur für Unternehmen mit MWST, ab der Änderung, und nicht für Stornos. Das frühere Feld `mwstPflicht` gibt es nicht mehr: bisher Pflicht wurde `ja`, alles andere `optional`.
- **Kostenstelle je Konto** (Entscheid Reto, 12.12.2026): `pflicht`: jede Buchungszeile auf dem Konto braucht eine Kostenstelle (`kostenstelle_fehlt`, 422). `nicht_erlaubt`: eine Kostenstelle auf dem Konto wird abgelehnt (`kostenstelle_nicht_erlaubt`, 422). `optional`: beides geht. Ohne Angabe erhält ein neues Konto die Vorgabe nach seiner Art: Bilanzkonten (Aktiv, Passiv) `nicht_erlaubt`, Konten der Erfolgsrechnung (Aufwand, Ertrag) `pflicht`. Die Regel gilt nur, wenn das Unternehmen die Kostenstellen aktiviert hat (`kostenstellenAktiv`), ab der Änderung; ohne Aktivierung ist jede Buchung mit Kostenstelle abgelehnt (`kostenstellen_nicht_aktiv`); ein Storno ist von `nicht_erlaubt` ausgenommen. Das frühere Feld `kostenstellePflicht` gibt es nicht mehr: Bei der Umstellung wurde bisher Pflicht zu `pflicht`, die übrigen Konten erhielten die Vorgabe nach ihrer Art.
- **Löschen:** Nur ein Konto, das nie bebucht wurde, nicht gesperrt, kein MWST-Konto und kein Standard-Sammelkonto ist und auf das kein Kunde oder Lieferant verweist. Das Änderungsprotokoll hält auch das Löschen fest.
